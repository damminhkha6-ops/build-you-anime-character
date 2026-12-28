
/* =====================================================================================
   GACHA ARENA — PHASE 2B: BATTLE STATE SYSTEM
   -------------------------------------------------------------------------------------
   Extends the Phase 2A namespace with  GachaArena.BattleState  (no new globals).
   Scope  : STATE ONLY — match, teams, character battle instances, resources, status-effect
            storage, timeline storage, revive tracking, unique-mechanic runtime state, summons,
            battle log, result, snapshot/restore, validator, developer tests.
   NOT here (Phase 2C+): damage / healing / shield absorption maths, buff execution, SP use in
            combat, Ultimates, turn advancement or sorting, revive execution, passives, AI,
            PvP/PvE, Ban & Pick, combat UI, Firebase sync.
   Isolation: never reads/writes the Original Game, the DOM, Firebase or AyCNav. Character
            definitions are only READ (copies) from GachaArena.CharacterDB.
   Sections : 1 Utilities · 2 Constants · 3 Issue checkers (shared by validator + mutators) ·
              4 State validator · 5 Factories (team / character instance / state) ·
              6 Match controller (state-management API) · 7 Public module ·
              8 Developer tests · 9 Namespace export
   Conventions:
     • Every API call returns { ok:true, ... } or { ok:false, errors:[{code,field,message,text}], error }.
       Nothing throws on bad input.
     • Single source of truth: a character's `statusEffects` array is the ONLY store of effects
       (buffs / debuffs are derived views); `timeline.entries` is the ONLY store of timeline data
       (a character's `timelineState` is a derived view). Stats: `maxHP` is the only max-HP store
       (currentStats has no hp; getStats() reports hp = maxHP).
     • Nothing runs at page load except registering this module. No timers, no listeners, no DOM,
       no console output (except the manual developer tests).
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CharacterDB || base.BattleState) return; /* Phase 2A missing, or already extended */

  /* ============================== 1. UTILITIES ============================== */
  var hasOwn = Object.prototype.hasOwnProperty;
  var MAX_DEPTH = 16;
  function isForbiddenKey(k) { return k === "__proto__" || k === "constructor" || k === "prototype"; }
  function isPlain(v) { if (v === null || typeof v !== "object") return false; var p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
  function isBool(v) { return typeof v === "boolean"; }
  function oneOf(list, v) { return list.indexOf(v) !== -1; }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  /* JSON-only deep clone (callers validate with scanJson first when the input is untrusted). */
  function clone(v) {
    if (Array.isArray(v)) { var a = []; for (var i = 0; i < v.length; i++) a.push(v[i] === undefined ? null : clone(v[i])); return a; }
    if (isPlain(v)) { var o = {}, k; for (k in v) if (hasOwn.call(v, k) && !isForbiddenKey(k) && v[k] !== undefined) o[k] = clone(v[k]); return o; }
    if (typeof v === "function" || typeof v === "symbol") return null;
    return v;
  }
  /* Collects problems that would stop a value from being plain JSON (functions, DOM nodes, NaN, cycles...). */
  function scanJson(value, path, out, stack, depth) {
    var t = typeof value;
    if (value === null || t === "string" || t === "boolean") return;
    if (t === "number") { if (!isFinite(value)) out.push({ code: "NOT_JSON", field: path, message: "non-finite number (NaN/Infinity) is not allowed" }); return; }
    if (t === "undefined" || t === "function" || t === "symbol" || t === "bigint") { out.push({ code: "NOT_JSON", field: path, message: t + " is not allowed (JSON-compatible data only)" }); return; }
    if (depth > MAX_DEPTH) { out.push({ code: "NOT_JSON", field: path, message: "nesting deeper than " + MAX_DEPTH + " levels" }); return; }
    if (stack.indexOf(value) !== -1) { out.push({ code: "NOT_JSON", field: path, message: "circular reference" }); return; }
    var isArr = Array.isArray(value);
    if (!isArr && !isPlain(value)) { out.push({ code: "NOT_JSON", field: path, message: "only plain objects/arrays are allowed (no class instances, DOM nodes or built-ins)" }); return; }
    stack.push(value);
    if (isArr) for (var i = 0; i < value.length; i++) scanJson(value[i], path + "[" + i + "]", out, stack, depth + 1);
    else Object.keys(value).forEach(function (k) {
      if (isForbiddenKey(k)) out.push({ code: "NOT_JSON", field: path ? path + "." + k : k, message: "key '" + k + "' is not allowed" });
      else scanJson(value[k], path ? path + "." + k : k, out, stack, depth + 1);
    });
    stack.pop();
  }
  function jsonOk(value, field, out) { var n = out.length; scanJson(value, field, out, [], 0); return out.length === n; }

  function mkIssue(code, field, message) { return { code: code, field: field, message: message, text: field + ": " + message }; }
  function fail(code, field, message) { var i = mkIssue(code, field, message); return { ok: false, errors: [i], error: i.text }; }
  function failMany(issues) {
    var errs = issues.map(function (i) { return i.text ? i : mkIssue(i.code, i.field, i.message); });
    return { ok: false, errors: errs, error: errs.length ? errs[0].text : "unknown error" };
  }

  var ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:#\-]{0,127}$/;   /* instance / team / match / effect-instance ids */
  var SUB_RE = /^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,63}$/;    /* effectId, mechanic id, skill id, summon type */
  var KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/;          /* keys inside unique-mechanic state */
  var EVENT_RE = /^[A-Z][A-Z0-9_]{2,47}$/;
  function validId(v) { return typeof v === "string" && ID_RE.test(v) && !isForbiddenKey(v); }
  function validSub(v) { return typeof v === "string" && SUB_RE.test(v) && !isForbiddenKey(v); }

  var matchSeq = 0; /* module-level only to make generated matchIds unique within a page session */

  /* ============================== 2. CONSTANTS ============================== */
  var STATE_SCHEMA_VERSION = 1;
  var MATCH_STATUSES = ["initializing", "ready", "in_progress", "resolving", "finished", "cancelled"];
  var TRANSITIONS = { initializing: ["ready", "cancelled"], ready: ["in_progress", "cancelled"],
    in_progress: ["resolving", "finished", "cancelled"], resolving: ["in_progress", "finished", "cancelled"], finished: [], cancelled: [] };
  var MODES = ["duel", "free_for_all", "team_battle", "boss_raid", "survival_dungeon", "test"];
  var TEAM_STATUSES = ["active", "eliminated", "forfeited"];
  var EFFECT_TYPES = ["buff", "debuff", "shield", "damage_over_time", "crowd_control", "healing_over_time",
                      "damage_reduction", "damage_amplification", "revive_block", "custom"];
  var STACK_BEHAVIORS = base.Schema.STACK_MODES.slice();
  var TIMELINE_ACTION_TYPES = ["normal", "extra_turn"];
  var TIMELINE_MODIFIER_TYPES = ["advance_forward", "action_delay", "speed_change", "interrupt_request"];
  var SUMMON_STATUSES = ["active", "inactive", "defeated", "expired"];
  var RESULT_TYPES = ["elimination", "draw", "forfeit", "timeout", "cancelled", "custom"];
  var LOG_EVENT_TYPES = ["MATCH_CREATED", "MATCH_STARTED", "TURN_STARTED", "ACTION_USED", "DAMAGE_DEALT", "CHARACTER_HEALED",
                         "SHIELD_CREATED", "BUFF_APPLIED", "DEBUFF_APPLIED", "CHARACTER_DEFEATED", "CHARACTER_REVIVED", "MATCH_FINISHED"];
  var STAT_KEYS = ["atk", "def", "spd", "critRate", "critDmg"];       /* currentStats (hp lives in maxHP) */
  var RES = { hp: { cur: "currentHP", max: "maxHP" }, sp: { cur: "currentSP", max: "maxSP" }, energy: { cur: "currentEnergy", max: "maxEnergy" } };
  var DEFAULTS = Object.freeze({ teamSize: 4, minTeams: 2, maxTeams: 8, maxSP: 5, startSP: 3, maxRevives: 1, logLimit: 500,
                                 logLimitMin: 10, logLimitMax: 5000, maxEffectsPerCharacter: 64, maxSummons: 64, maxModifiersPerEntry: 32 });

  /* ============================== 3. ISSUE CHECKERS ==============================
     Pure functions: (value, fieldPrefix, out[]) → push issues. Shared by the whole-state
     validator AND by every mutator (patch → check → commit), so the rules live in one place. */
  function numCheck(out, p, f, v, min, max, exclusiveMin, code) {
    if (!isNum(v)) { out.push(mkIssue(code || "BAD_NUMBER", p + f, "must be a finite number (got " + String(v) + ")")); return false; }
    if (min != null && (exclusiveMin ? v <= min : v < min)) { out.push(mkIssue(code || "BAD_NUMBER", p + f, "must be " + (exclusiveMin ? "> " : ">= ") + min + " (got " + v + ")")); return false; }
    if (max != null && v > max) { out.push(mkIssue(code || "BAD_NUMBER", p + f, "must be <= " + max + " (got " + v + ")")); return false; }
    return true;
  }
  function intCheck(out, p, f, v, min, code) {
    if (!isInt(v) || (min != null && v < min)) { out.push(mkIssue(code || "BAD_INTEGER", p + f, "must be an integer" + (min != null ? " >= " + min : "") + " (got " + String(v) + ")")); return false; }
    return true;
  }
  function nullableInt(out, p, f, v, code) { return v === null || intCheck(out, p, f, v, 0, code); }

  function effectIssues(e, p, out, exists) {
    if (!isPlain(e)) { out.push(mkIssue("BAD_EFFECT", p, "must be an object")); return; }
    if (!validId(e.effectInstanceId)) out.push(mkIssue("BAD_EFFECT", p + ".effectInstanceId", "invalid effect instance id"));
    if (!validSub(e.effectId)) out.push(mkIssue("BAD_EFFECT", p + ".effectId", "required; letters/digits/_.:- only (max 64)"));
    if (!oneOf(EFFECT_TYPES, e.effectType)) out.push(mkIssue("BAD_EFFECT_TYPE", p + ".effectType", "must be one of " + EFFECT_TYPES.join(", ")));
    if (e.sourceInstanceId !== null && (!validId(e.sourceInstanceId) || (exists && !exists(e.sourceInstanceId)))) out.push(mkIssue("BAD_EFFECT_SOURCE", p + ".sourceInstanceId", "must be null or the id of an existing character/summon in this match"));
    if (!validId(e.targetInstanceId)) out.push(mkIssue("BAD_EFFECT", p + ".targetInstanceId", "invalid target instance id"));
    if (!(e.duration === null || e.duration === "permanent" || isInt(e.duration) && e.duration >= 0)) out.push(mkIssue("BAD_DURATION", p + ".duration", "must be null, 'permanent' or an integer >= 0"));
    if (e.remainingTurns !== null) intCheck(out, p, ".remainingTurns", e.remainingTurns, 0, "BAD_DURATION");
    if (intCheck(out, p, ".stackCount", e.stackCount, 1, "BAD_STACK") && intCheck(out, p, ".maxStacks", e.maxStacks, 1, "BAD_STACK") && e.stackCount > e.maxStacks)
      out.push(mkIssue("BAD_STACK", p + ".stackCount", "stackCount (" + e.stackCount + ") exceeds maxStacks (" + e.maxStacks + ")"));
    if (!oneOf(STACK_BEHAVIORS, e.stackBehavior)) out.push(mkIssue("BAD_STACK", p + ".stackBehavior", "must be one of " + STACK_BEHAVIORS.join(", ")));
    jsonOk(e.value, p + ".value", out);
    if (!isPlain(e.metadata)) out.push(mkIssue("BAD_METADATA", p + ".metadata", "must be a plain object")); else jsonOk(e.metadata, p + ".metadata", out);
  }

  function timelineEntryIssues(t, p, out, o) { /* o: { allowNullSpeed, exists } */
    o = o || {};
    if (!isPlain(t)) { out.push(mkIssue("BAD_TIMELINE", p, "must be an object")); return; }
    if (!validId(t.characterInstanceId)) out.push(mkIssue("BAD_TIMELINE", p + ".characterInstanceId", "invalid id"));
    else if (o.exists && !o.exists(t.characterInstanceId)) out.push(mkIssue("BAD_TIMELINE_REF", p + ".characterInstanceId", "references unknown instance '" + t.characterInstanceId + "'"));
    if (!isBool(t.active)) out.push(mkIssue("BAD_TIMELINE", p + ".active", "must be a boolean"));
    if (t.speed === null && o.allowNullSpeed) { /* summons may have no speed yet */ } else numCheck(out, p, ".speed", t.speed, 0, null, true, "BAD_SPEED");
    ["currentActionValue", "baseActionValue"].forEach(function (f) { if (t[f] !== null) numCheck(out, p, "." + f, t[f], 0, null, false, "BAD_ACTION_VALUE"); });
    if (t.position !== null) intCheck(out, p, ".position", t.position, 0, "BAD_POSITION");
    if (!oneOf(TIMELINE_ACTION_TYPES, t.actionType)) out.push(mkIssue("BAD_ACTION_TYPE", p + ".actionType", "must be one of " + TIMELINE_ACTION_TYPES.join(", ")));
    intCheck(out, p, ".pendingExtraTurns", t.pendingExtraTurns, 0, "BAD_EXTRA_TURNS");
    if (!Array.isArray(t.modifiers)) out.push(mkIssue("BAD_TIMELINE", p + ".modifiers", "must be an array"));
    else t.modifiers.forEach(function (m, i) {
      var q = p + ".modifiers[" + i + "]";
      if (!isPlain(m) || !validId(m.modifierId)) { out.push(mkIssue("BAD_MODIFIER", q, "must be an object with a valid modifierId")); return; }
      if (!oneOf(TIMELINE_MODIFIER_TYPES, m.type)) out.push(mkIssue("BAD_MODIFIER", q + ".type", "must be one of " + TIMELINE_MODIFIER_TYPES.join(", ")));
      if (m.value !== null) numCheck(out, q, ".value", m.value, null, null, false, "BAD_MODIFIER");
      if (m.sourceInstanceId !== null && !validId(m.sourceInstanceId)) out.push(mkIssue("BAD_MODIFIER", q + ".sourceInstanceId", "must be null or a valid id"));
      if (!isPlain(m.metadata)) out.push(mkIssue("BAD_METADATA", q + ".metadata", "must be a plain object")); else jsonOk(m.metadata, q + ".metadata", out);
    });
    if (!isPlain(t.metadata)) out.push(mkIssue("BAD_METADATA", p + ".metadata", "must be a plain object")); else jsonOk(t.metadata, p + ".metadata", out);
  }

  function reviveIssues(r, p, out) {
    if (!isPlain(r)) { out.push(mkIssue("BAD_REVIVE", p, "must be an object")); return; }
    var a = intCheck(out, p, ".reviveCount", r.reviveCount, 0, "BAD_REVIVE");
    var b = intCheck(out, p, ".maxRevives", r.maxRevives, 0, "BAD_REVIVE");
    if (a && b && r.reviveCount > r.maxRevives) out.push(mkIssue("BAD_REVIVE", p + ".reviveCount", "reviveCount (" + r.reviveCount + ") exceeds maxRevives (" + r.maxRevives + ")"));
    if (!isBool(r.canRevive)) out.push(mkIssue("BAD_REVIVE", p + ".canRevive", "must be a boolean"));
    if (!isBool(r.reviveBlocked)) out.push(mkIssue("BAD_REVIVE", p + ".reviveBlocked", "must be a boolean"));
    if (r.pendingRevive !== null) { if (!isPlain(r.pendingRevive)) out.push(mkIssue("BAD_REVIVE", p + ".pendingRevive", "must be null or a plain object")); else jsonOk(r.pendingRevive, p + ".pendingRevive", out); }
    if (!Array.isArray(r.reviveSources) || r.reviveSources.length > 16) out.push(mkIssue("BAD_REVIVE", p + ".reviveSources", "must be an array of at most 16 entries"));
    else r.reviveSources.forEach(function (s, i) {
      if (!isPlain(s) || !validId(s.sourceInstanceId)) out.push(mkIssue("BAD_REVIVE", p + ".reviveSources[" + i + "]", "must be an object with a valid sourceInstanceId")); else jsonOk(s, p + ".reviveSources[" + i + "]", out);
    });
    if (!isPlain(r.reviveMetadata)) out.push(mkIssue("BAD_METADATA", p + ".reviveMetadata", "must be a plain object")); else jsonOk(r.reviveMetadata, p + ".reviveMetadata", out);
  }

  function uniqueIssues(u, p, out) {
    if (!isPlain(u)) { out.push(mkIssue("BAD_UNIQUE_STATE", p, "must be an object")); return; }
    Object.keys(u).forEach(function (k) {
      var m = u[k], q = p + "." + k;
      if (!validSub(k)) out.push(mkIssue("BAD_UNIQUE_STATE", q, "mechanic key must match " + SUB_RE));
      if (!isPlain(m) || !isStr(m.type) || !isPlain(m.values)) { out.push(mkIssue("BAD_UNIQUE_STATE", q, "must be { type: string, values: object }")); return; }
      Object.keys(m.values).forEach(function (vk) { if (!KEY_RE.test(vk)) out.push(mkIssue("BAD_UNIQUE_STATE", q + ".values." + vk, "key must match " + KEY_RE)); });
      jsonOk(m.values, q + ".values", out);
    });
  }

  function charIssues(c, p, out, o) { /* o: { db, checkDb, exists } */
    o = o || {};
    function bad(code, f, m) { out.push(mkIssue(code, p + f, m)); }
    if (!isPlain(c)) { bad("BAD_CHARACTER", "", "must be an object"); return; }
    if (!validId(c.instanceId)) bad("BAD_INSTANCE_ID", "instanceId", "invalid battle instance id");
    if (!isStr(c.characterId)) bad("BAD_CHARACTER_REF", "characterId", "required non-empty string");
    else if (o.checkDb && o.db && !o.db.has(c.characterId)) bad("UNKNOWN_CHARACTER", "characterId", "character '" + c.characterId + "' is not in the Character Database");
    if (!validId(c.teamId)) bad("BAD_TEAM_REF", "teamId", "invalid team id");
    if (c.ownerId !== null && !isStr(c.ownerId)) bad("BAD_OWNER", "ownerId", "must be null or a non-empty string");
    if (!isStr(c.characterName)) bad("BAD_CHARACTER", "characterName", "required non-empty string");
    intCheck(out, p, "slot", c.slot, 0, "BAD_SLOT");
    /* stats */
    if (!isPlain(c.baseStats)) bad("BAD_STATS", "baseStats", "must be an object");
    else {
      numCheck(out, p + "baseStats.", "hp", c.baseStats.hp, 0, null, true, "BAD_STAT");
      numCheck(out, p + "baseStats.", "atk", c.baseStats.atk, 0, null, false, "BAD_STAT");
      numCheck(out, p + "baseStats.", "def", c.baseStats.def, 0, null, false, "BAD_STAT");
      numCheck(out, p + "baseStats.", "spd", c.baseStats.spd, 0, null, true, "BAD_STAT");
      numCheck(out, p + "baseStats.", "critRateCap", c.baseStats.critRateCap, 0, null, true, "BAD_STAT");
      numCheck(out, p + "baseStats.", "critRate", c.baseStats.critRate, 0, c.baseStats.critRateCap, false, "BAD_STAT");
      numCheck(out, p + "baseStats.", "critDmg", c.baseStats.critDmg, 0, null, false, "BAD_STAT");
    }
    if (!isPlain(c.currentStats)) bad("BAD_STATS", "currentStats", "must be an object");
    else {
      var cap = isPlain(c.baseStats) && isNum(c.baseStats.critRateCap) ? c.baseStats.critRateCap : 100;
      numCheck(out, p + "currentStats.", "atk", c.currentStats.atk, 0, null, false, "BAD_STAT");
      numCheck(out, p + "currentStats.", "def", c.currentStats.def, 0, null, false, "BAD_STAT");
      numCheck(out, p + "currentStats.", "spd", c.currentStats.spd, 0, null, true, "BAD_SPEED");
      numCheck(out, p + "currentStats.", "critRate", c.currentStats.critRate, 0, cap, false, "BAD_STAT");
      numCheck(out, p + "currentStats.", "critDmg", c.currentStats.critDmg, 0, null, false, "BAD_STAT"); /* may exceed 100 */
      if (hasOwn.call(c.currentStats, "hp")) bad("BAD_STATS", "currentStats.hp", "not stored here — maxHP is the single store for max HP");
    }
    if (!isPlain(c.statModifiers)) bad("BAD_STATS", "statModifiers", "must be an object");
    else Object.keys(c.statModifiers).forEach(function (k) {
      if (k !== "hp" && !oneOf(STAT_KEYS, k)) bad("BAD_STATS", "statModifiers." + k, "unknown stat");
      else numCheck(out, p + "statModifiers.", k, c.statModifiers[k], null, null, false, "BAD_STAT");
    });
    /* resources */
    if (numCheck(out, p, "maxHP", c.maxHP, 0, null, true, "BAD_HP")) numCheck(out, p, "currentHP", c.currentHP, 0, c.maxHP, false, "BAD_HP"); else if (!isNum(c.currentHP)) bad("BAD_HP", "currentHP", "must be a finite number");
    if (numCheck(out, p, "maxSP", c.maxSP, 0, null, false, "BAD_SP")) numCheck(out, p, "currentSP", c.currentSP, 0, c.maxSP, false, "BAD_SP"); else if (!isNum(c.currentSP)) bad("BAD_SP", "currentSP", "must be a finite number");
    if (numCheck(out, p, "maxEnergy", c.maxEnergy, 0, null, false, "BAD_ENERGY")) numCheck(out, p, "currentEnergy", c.currentEnergy, 0, c.maxEnergy, false, "BAD_ENERGY"); else if (!isNum(c.currentEnergy)) bad("BAD_ENERGY", "currentEnergy", "must be a finite number");
    if (c.ultimateEnergyCost !== null) numCheck(out, p, "ultimateEnergyCost", c.ultimateEnergyCost, 0, null, false, "BAD_ENERGY");
    if (!oneOf(["standard", "none", "custom"], c.energyMode)) bad("BAD_ENERGY", "energyMode", "must be standard, none or custom");
    if (!isPlain(c.energyConfig)) bad("BAD_ENERGY", "energyConfig", "must be a plain object"); else jsonOk(c.energyConfig, p + "energyConfig", out);
    numCheck(out, p, "shield", c.shield, 0, null, false, "BAD_SHIELD");
    if (!isBool(c.alive) || !isBool(c.defeated)) bad("BAD_ALIVE", "alive", "alive and defeated must be booleans");
    else {
      if (c.alive === c.defeated) bad("BAD_ALIVE", "alive", "alive and defeated must be opposites (got both " + c.alive + ")");
      if (c.defeated && c.currentHP !== 0) bad("BAD_ALIVE", "currentHP", "a defeated character must have currentHP 0 (got " + c.currentHP + ")");
    }
    /* effects */
    if (!Array.isArray(c.statusEffects)) bad("BAD_EFFECT", "statusEffects", "must be an array");
    else c.statusEffects.forEach(function (e, i) {
      effectIssues(e, p + "statusEffects[" + i + "]", out, o.exists);
      if (isPlain(e) && e.targetInstanceId !== c.instanceId) bad("BAD_EFFECT", "statusEffects[" + i + "].targetInstanceId", "must equal the owning character's instanceId");
    });
    if (!isPlain(c.cooldowns)) bad("BAD_COOLDOWN", "cooldowns", "must be an object");
    else Object.keys(c.cooldowns).forEach(function (k) { if (!validSub(k)) bad("BAD_COOLDOWN", "cooldowns." + k, "invalid skill id"); intCheck(out, p + "cooldowns.", k, c.cooldowns[k], 0, "BAD_COOLDOWN"); });
    reviveIssues(c.reviveState, p + "reviveState", out);
    uniqueIssues(c.uniqueState, p + "uniqueState", out);
    if (!isPlain(c.metadata)) bad("BAD_METADATA", "metadata", "must be a plain object"); else jsonOk(c.metadata, p + "metadata", out);
  }

  function summonIssues(s, p, out, o) { /* o: { exists } */
    o = o || {};
    if (!isPlain(s)) { out.push(mkIssue("BAD_SUMMON", p, "must be an object")); return; }
    if (!validId(s.summonInstanceId)) out.push(mkIssue("BAD_SUMMON", p + ".summonInstanceId", "invalid id"));
    if (!validSub(s.summonType)) out.push(mkIssue("BAD_SUMMON", p + ".summonType", "required; letters/digits/_.:- only"));
    if (!validId(s.ownerInstanceId)) out.push(mkIssue("BAD_SUMMON", p + ".ownerInstanceId", "invalid id"));
    if (!validId(s.teamId)) out.push(mkIssue("BAD_SUMMON", p + ".teamId", "invalid id"));
    if (numCheck(out, p, ".maxHP", s.maxHP, 0, null, true, "BAD_HP")) numCheck(out, p, ".currentHP", s.currentHP, 0, s.maxHP, false, "BAD_HP");
    if (!isPlain(s.stats)) out.push(mkIssue("BAD_SUMMON", p + ".stats", "must be an object of numbers"));
    else Object.keys(s.stats).forEach(function (k) { if (!KEY_RE.test(k)) out.push(mkIssue("BAD_SUMMON", p + ".stats." + k, "invalid stat key")); else numCheck(out, p + ".stats.", k, s.stats[k], null, null, false, "BAD_STAT"); });
    nullableInt(out, p, ".duration", s.duration, "BAD_DURATION");
    nullableInt(out, p, ".remainingActions", s.remainingActions, "BAD_DURATION");
    if (!oneOf(SUMMON_STATUSES, s.status)) out.push(mkIssue("BAD_SUMMON", p + ".status", "must be one of " + SUMMON_STATUSES.join(", ")));
    timelineEntryIssues(s.timelineState, p + ".timelineState", out, { allowNullSpeed: true });
    if (isPlain(s.timelineState) && s.timelineState.characterInstanceId !== s.summonInstanceId) out.push(mkIssue("BAD_TIMELINE_REF", p + ".timelineState.characterInstanceId", "must equal summonInstanceId"));
    if (!isPlain(s.metadata)) out.push(mkIssue("BAD_METADATA", p + ".metadata", "must be a plain object")); else jsonOk(s.metadata, p + ".metadata", out);
  }

  function resultIssues(r, teamIds, out) {
    var p = "result";
    if (!isPlain(r)) { out.push(mkIssue("BAD_RESULT", p, "must be null or an object")); return; }
    if (r.winnerTeamId !== null && !oneOf(teamIds, r.winnerTeamId)) out.push(mkIssue("BAD_RESULT", p + ".winnerTeamId", "must be null or an existing team id"));
    if (!Array.isArray(r.loserTeamIds)) out.push(mkIssue("BAD_RESULT", p + ".loserTeamIds", "must be an array"));
    else r.loserTeamIds.forEach(function (id, i) {
      if (!oneOf(teamIds, id)) out.push(mkIssue("BAD_RESULT", p + ".loserTeamIds[" + i + "]", "unknown team id '" + id + "'"));
      else if (id === r.winnerTeamId) out.push(mkIssue("BAD_RESULT", p + ".loserTeamIds[" + i + "]", "the winner cannot also be a loser"));
      else if (r.loserTeamIds.indexOf(id) !== i) out.push(mkIssue("BAD_RESULT", p + ".loserTeamIds[" + i + "]", "duplicate team id"));
    });
    if (!oneOf(RESULT_TYPES, r.resultType)) out.push(mkIssue("BAD_RESULT", p + ".resultType", "must be one of " + RESULT_TYPES.join(", ")));
    if (typeof r.reason !== "string" || r.reason.length > 200) out.push(mkIssue("BAD_RESULT", p + ".reason", "must be a string of at most 200 characters"));
    numCheck(out, p, ".completedAt", r.completedAt, 0, null, false, "BAD_RESULT");
    if (!isPlain(r.metadata)) out.push(mkIssue("BAD_METADATA", p + ".metadata", "must be a plain object")); else jsonOk(r.metadata, p + ".metadata", out);
  }

  /* ============================== 4. STATE VALIDATOR ==============================
     validateState(state, { db?, checkCharacterRefs? }) → { valid, errors[], warnings[] }
     Reports problems only — it never "repairs" a value. The Character Database is consulted with
     has() (cheap), never re-validated. */
  function validateState(state, o) {
    o = o || {};
    var out = [], warnings = [];
    if (!isPlain(state)) return { valid: false, errors: [mkIssue("BAD_SNAPSHOT", "(state)", "must be a plain object")], warnings: warnings };
    var scan = []; scanJson(state, "", scan, [], 0);
    if (scan.length) return { valid: false, errors: scan.slice(0, 20).map(function (i) { return mkIssue(i.code, i.field || "(state)", i.message); }), warnings: warnings };
    if (state.schemaVersion !== STATE_SCHEMA_VERSION) out.push(mkIssue("BAD_SCHEMA_VERSION", "schemaVersion", "expected " + STATE_SCHEMA_VERSION + ", got " + String(state.schemaVersion)));
    if (!validId(state.matchId)) out.push(mkIssue("BAD_MATCH_ID", "matchId", "invalid match id"));
    if (!oneOf(MODES, state.mode)) out.push(mkIssue("BAD_MODE", "mode", "must be one of " + MODES.join(", ")));
    if (!oneOf(MATCH_STATUSES, state.status)) out.push(mkIssue("BAD_STATUS", "status", "must be one of " + MATCH_STATUSES.join(", ")));
    numCheck(out, "", "createdAt", state.createdAt, 0, null, false, "BAD_TIMESTAMP");
    intCheck(out, "", "turnNumber", state.turnNumber, 0, "BAD_COUNTER");
    intCheck(out, "", "actionNumber", state.actionNumber, 0, "BAD_COUNTER");
    if (!isPlain(state.config)) out.push(mkIssue("BAD_CONFIG", "config", "must be an object"));
    else { intCheck(out, "config.", "teamSize", state.config.teamSize, 1, "BAD_CONFIG"); intCheck(out, "config.", "minTeams", state.config.minTeams, 1, "BAD_CONFIG"); }
    if (!isPlain(state.counters)) out.push(mkIssue("BAD_COUNTER", "counters", "must be an object"));
    else ["instance", "effect", "summon", "modifier"].forEach(function (k) { intCheck(out, "counters.", k, state.counters[k], 0, "BAD_COUNTER"); });
    if (!isPlain(state.metadata)) out.push(mkIssue("BAD_METADATA", "metadata", "must be a plain object"));

    var chars = isPlain(state.characters) ? state.characters : null, summons = isPlain(state.summons) ? state.summons : null;
    if (!chars) out.push(mkIssue("BAD_CHARACTERS", "characters", "must be an object keyed by battle instance id"));
    if (!summons) out.push(mkIssue("BAD_SUMMONS", "summons", "must be an object keyed by summon instance id"));
    function exists(id) { return !!((chars && hasOwn.call(chars, id)) || (summons && hasOwn.call(summons, id))); }
    if (state.currentActorId !== null && !(typeof state.currentActorId === "string" && exists(state.currentActorId))) out.push(mkIssue("BAD_ACTOR", "currentActorId", "must be null or an existing instance id"));

    /* teams */
    var teamIds = [], membership = {};
    if (!Array.isArray(state.teams) || !state.teams.length) out.push(mkIssue("MISSING_TEAMS", "teams", "at least one team is required"));
    else {
      if (isPlain(state.config) && isInt(state.config.minTeams) && state.teams.length < state.config.minTeams) out.push(mkIssue("MISSING_TEAMS", "teams", "need at least " + state.config.minTeams + " teams (got " + state.teams.length + ")"));
      state.teams.forEach(function (t, i) {
        var p = "teams[" + i + "]";
        if (!isPlain(t)) { out.push(mkIssue("BAD_TEAM", p, "must be an object")); return; }
        if (!validId(t.teamId)) out.push(mkIssue("BAD_TEAM", p + ".teamId", "invalid team id"));
        else if (teamIds.indexOf(t.teamId) !== -1) out.push(mkIssue("DUPLICATE_TEAM_ID", p + ".teamId", "duplicate team id '" + t.teamId + "'"));
        else teamIds.push(t.teamId);
        if (!isStr(t.teamName)) out.push(mkIssue("BAD_TEAM", p + ".teamName", "required non-empty string"));
        if (t.ownerId !== null && !isStr(t.ownerId)) out.push(mkIssue("BAD_OWNER", p + ".ownerId", "must be null or a non-empty string"));
        if (!oneOf(TEAM_STATUSES, t.teamStatus)) out.push(mkIssue("BAD_TEAM", p + ".teamStatus", "must be one of " + TEAM_STATUSES.join(", ")));
        if (!isPlain(t.metadata)) out.push(mkIssue("BAD_METADATA", p + ".metadata", "must be a plain object"));
        if (!Array.isArray(t.characterIds) || !t.characterIds.length) { out.push(mkIssue("BAD_TEAM", p + ".characterIds", "a team needs at least one character")); return; }
        if (isPlain(state.config) && isInt(state.config.teamSize) && t.characterIds.length > state.config.teamSize) out.push(mkIssue("BAD_TEAM", p + ".characterIds", "team has " + t.characterIds.length + " characters; maximum is " + state.config.teamSize));
        t.characterIds.forEach(function (id, j) {
          var q = p + ".characterIds[" + j + "]";
          if (!chars || !hasOwn.call(chars, id)) { out.push(mkIssue("BAD_TEAM_MEMBER", q, "unknown instance '" + id + "'")); return; }
          membership[id] = (membership[id] || 0) + 1;
          if (membership[id] > 1) out.push(mkIssue("BAD_TEAM_MEMBER", q, "instance '" + id + "' appears in more than one team slot"));
          if (chars[id] && chars[id].teamId !== t.teamId) out.push(mkIssue("BAD_TEAM_MEMBER", q, "instance '" + id + "' says it belongs to team '" + chars[id].teamId + "'"));
        });
      });
    }

    /* characters */
    var effectIds = {};
    if (chars) Object.keys(chars).forEach(function (id) {
      var c = chars[id], p = "characters." + id + ".";
      charIssues(c, p, out, { db: o.db, checkDb: o.checkCharacterRefs !== false, exists: exists });
      if (!isPlain(c)) return;
      if (c.instanceId !== id) out.push(mkIssue("DUPLICATE_INSTANCE_ID", p + "instanceId", "key '" + id + "' does not match instanceId '" + c.instanceId + "'"));
      if (!membership[id]) out.push(mkIssue("BAD_TEAM_MEMBER", p + "teamId", "character is not listed in any team"));
      if (!oneOf(teamIds, c.teamId)) out.push(mkIssue("BAD_TEAM_REF", p + "teamId", "unknown team '" + c.teamId + "'"));
      if (Array.isArray(c.statusEffects)) c.statusEffects.forEach(function (e, i) {
        if (isPlain(e) && typeof e.effectInstanceId === "string") { if (effectIds[e.effectInstanceId]) out.push(mkIssue("DUPLICATE_EFFECT_ID", p + "statusEffects[" + i + "].effectInstanceId", "duplicate effect instance id '" + e.effectInstanceId + "'")); effectIds[e.effectInstanceId] = 1; }
      });
    });

    /* timeline */
    if (!isPlain(state.timeline) || !Array.isArray(state.timeline.entries)) out.push(mkIssue("BAD_TIMELINE", "timeline", "must be { entries: [], metadata: {} }"));
    else {
      var seenT = {};
      state.timeline.entries.forEach(function (t, i) {
        var p = "timeline.entries[" + i + "]";
        timelineEntryIssues(t, p, out, { exists: function (id) { return !!(chars && hasOwn.call(chars, id)); } });
        if (!isPlain(t) || typeof t.characterInstanceId !== "string") return;
        if (seenT[t.characterInstanceId]) out.push(mkIssue("DUPLICATE_TIMELINE_ENTRY", p + ".characterInstanceId", "more than one timeline entry for '" + t.characterInstanceId + "'"));
        seenT[t.characterInstanceId] = 1;
        var c = chars && hasOwn.call(chars, t.characterInstanceId) ? chars[t.characterInstanceId] : null;
        if (c && c.defeated && t.active) out.push(mkIssue("BAD_TIMELINE", p + ".active", "a defeated character must have an inactive timeline entry"));
      });
      if (chars) Object.keys(chars).forEach(function (id) { if (!seenT[id]) out.push(mkIssue("MISSING_TIMELINE_ENTRY", "timeline.entries", "no timeline entry for character '" + id + "'")); });
    }

    /* summons */
    if (summons) Object.keys(summons).forEach(function (id) {
      var s = summons[id], p = "summons." + id;
      summonIssues(s, p, out);
      if (!isPlain(s)) return;
      if (s.summonInstanceId !== id) out.push(mkIssue("DUPLICATE_INSTANCE_ID", p + ".summonInstanceId", "key does not match summonInstanceId"));
      if (chars && hasOwn.call(chars, id)) out.push(mkIssue("DUPLICATE_INSTANCE_ID", p, "id is also used by a character"));
      if (!chars || !hasOwn.call(chars, s.ownerInstanceId)) out.push(mkIssue("BAD_SUMMON_OWNER", p + ".ownerInstanceId", "owner '" + s.ownerInstanceId + "' is not a character in this match"));
      else if (chars[s.ownerInstanceId].teamId !== s.teamId) out.push(mkIssue("BAD_SUMMON_OWNER", p + ".teamId", "must equal the owner's team"));
    });

    /* log */
    var lg = state.battleLog;
    if (!isPlain(lg) || !Array.isArray(lg.entries)) out.push(mkIssue("BAD_LOG", "battleLog", "must be { limit, nextSequence, dropped, entries[] }"));
    else {
      if (intCheck(out, "battleLog.", "limit", lg.limit, DEFAULTS.logLimitMin, "BAD_LOG") && lg.limit > DEFAULTS.logLimitMax) out.push(mkIssue("BAD_LOG", "battleLog.limit", "must be <= " + DEFAULTS.logLimitMax));
      intCheck(out, "battleLog.", "nextSequence", lg.nextSequence, 1, "BAD_LOG"); intCheck(out, "battleLog.", "dropped", lg.dropped, 0, "BAD_LOG");
      if (isInt(lg.limit) && lg.entries.length > lg.limit) out.push(mkIssue("BAD_LOG", "battleLog.entries", "has " + lg.entries.length + " entries; limit is " + lg.limit));
      var prev = 0;
      lg.entries.forEach(function (e, i) {
        var p = "battleLog.entries[" + i + "]";
        if (!isPlain(e)) { out.push(mkIssue("BAD_LOG", p, "must be an object")); return; }
        if (!isInt(e.sequenceNumber) || e.sequenceNumber <= prev) out.push(mkIssue("BAD_LOG_ORDER", p + ".sequenceNumber", "must be an integer greater than the previous entry's (" + prev + ")")); else prev = e.sequenceNumber;
        if (isInt(lg.nextSequence) && isInt(e.sequenceNumber) && e.sequenceNumber >= lg.nextSequence) out.push(mkIssue("BAD_LOG_ORDER", p + ".sequenceNumber", "must be < nextSequence (" + lg.nextSequence + ")"));
        if (!isStr(e.logId)) out.push(mkIssue("BAD_LOG", p + ".logId", "required"));
        if (typeof e.eventType !== "string" || !EVENT_RE.test(e.eventType)) out.push(mkIssue("BAD_LOG", p + ".eventType", "must match " + EVENT_RE));
        intCheck(out, p, ".turnNumber", e.turnNumber, 0, "BAD_LOG"); intCheck(out, p, ".actionNumber", e.actionNumber, 0, "BAD_LOG");
        if (e.sourceInstanceId !== null && typeof e.sourceInstanceId !== "string") out.push(mkIssue("BAD_LOG", p + ".sourceInstanceId", "must be null or a string"));
        if (!Array.isArray(e.targetInstanceIds) || !e.targetInstanceIds.every(function (x) { return typeof x === "string"; })) out.push(mkIssue("BAD_LOG", p + ".targetInstanceIds", "must be an array of strings"));
        if (typeof e.message !== "string") out.push(mkIssue("BAD_LOG", p + ".message", "must be a string"));
        if (!isPlain(e.data)) out.push(mkIssue("BAD_LOG", p + ".data", "must be a plain object"));
        numCheck(out, p, ".timestamp", e.timestamp, 0, null, false, "BAD_TIMESTAMP");
      });
    }

    /* result + status coupling */
    if (state.result !== null) resultIssues(state.result, teamIds, out);
    if (oneOf(MATCH_STATUSES, state.status)) {
      if (state.status === "finished" && state.result === null) out.push(mkIssue("BAD_RESULT", "result", "a finished match must have a result"));
      if (state.result !== null && (state.status === "initializing" || state.status === "ready" || state.status === "cancelled")) out.push(mkIssue("BAD_RESULT", "result", "a match in status '" + state.status + "' cannot have a result"));
    }
    return { valid: out.length === 0, errors: out, warnings: warnings };
  }

  /* ============================== 5. FACTORIES ============================== */
  function safeClone(v, field) { var issues = []; if (!jsonOk(v, field, issues)) return { issues: issues, value: null }; return { issues: [], value: clone(v) }; }
  function applyPatch(target, patch, allowed, out, prefix) {
    Object.keys(patch).forEach(function (k) {
      if (!oneOf(allowed, k)) { out.push(mkIssue("UNKNOWN_FIELD", (prefix || "") + k, "field cannot be changed here (allowed: " + allowed.join(", ") + ")")); return; }
      target[k] = patch[k];
    });
  }
  function makeTimelineEntry(subjectId, speed, active, position) {
    return { characterInstanceId: subjectId, active: !!active, currentActionValue: null, baseActionValue: null, speed: speed, position: position,
             actionType: "normal", pendingExtraTurns: 0, modifiers: [], metadata: {} };
  }
  function makeReviveState(maxRevives) {
    return { reviveCount: 0, maxRevives: maxRevives, canRevive: true, reviveBlocked: false, pendingRevive: null, reviveSources: [], reviveMetadata: {} };
  }
  function makeUniqueState(def) {
    var u = {}; /* runtime slots only — the mechanic CONFIG stays in the Character Database */
    (def.uniqueMechanics || []).forEach(function (m) { if (m && validSub(m.id) && isStr(m.type)) u[m.id] = { type: m.type, values: {} }; });
    return u;
  }
  function pickNum(a, b, c, d) { return a != null ? a : b != null ? b : c != null ? c : d; }

  /* Builds one character battle instance from a Character Database definition (a COPY). */
  function makeCharacterInstance(def, spec, ctx, errs, fieldPath) {
    var bs = def.baseStats, en = def.energy || { mode: "standard" }, dm = (def.metadata && isPlain(def.metadata.battle)) ? def.metadata.battle : {};
    var maxSP = pickNum(spec.maxSP, dm.maxSP, null, DEFAULTS.maxSP), startSP = pickNum(spec.startSP, dm.startSP, null, Math.min(DEFAULTS.startSP, maxSP));
    if (!isNum(maxSP) || maxSP < 0) errs.push(mkIssue("BAD_SP", fieldPath + ".maxSP", "must be a number >= 0"));
    else if (!isNum(startSP) || startSP < 0 || startSP > maxSP) errs.push(mkIssue("BAD_SP", fieldPath + ".startSP", "must be a number between 0 and maxSP (" + maxSP + "), got " + String(startSP)));
    var mode = en.mode || "standard";
    var maxE = mode === "none" ? 0 : (isNum(en.max) ? en.max : 0), curE = mode === "none" ? 0 : (isNum(en.start) ? en.start : 0);
    return {
      instanceId: ctx.instanceId, characterId: def.id, characterName: def.name, teamId: ctx.teamId, ownerId: ctx.ownerId, slot: ctx.slot,
      baseStats: { hp: bs.hp, atk: bs.atk, def: bs.def, spd: bs.spd, critRate: bs.critRate, critDmg: bs.critDmg, critRateCap: bs.critRateCap },
      statModifiers: {},
      currentStats: { atk: bs.atk, def: bs.def, spd: bs.spd, critRate: bs.critRate, critDmg: bs.critDmg },
      currentHP: bs.hp, maxHP: bs.hp, currentSP: startSP, maxSP: maxSP,
      currentEnergy: curE, maxEnergy: maxE, ultimateEnergyCost: mode === "none" ? null : (isNum(en.ultCost) ? en.ultCost : null),
      energyMode: mode, energyConfig: clone(en.config || {}),
      shield: 0, alive: true, defeated: false, statusEffects: [], cooldowns: {},
      reviveState: makeReviveState(isInt(spec.maxRevives) && spec.maxRevives >= 0 ? spec.maxRevives : DEFAULTS.maxRevives),
      uniqueState: makeUniqueState(def), metadata: spec.metadata ? clone(spec.metadata) : {}
    };
  }

  function pushLog(S, spec, now, exists) {
    if (!isPlain(spec)) return fail("BAD_LOG", "entry", "must be an object");
    var out = [];
    if (typeof spec.eventType !== "string" || !EVENT_RE.test(spec.eventType)) out.push(mkIssue("BAD_LOG", "eventType", "must match " + EVENT_RE + " (e.g. ACTION_USED)"));
    var msg = spec.message == null ? "" : spec.message;
    if (typeof msg !== "string" || msg.length > 500) out.push(mkIssue("BAD_LOG", "message", "must be a string of at most 500 characters"));
    var src = spec.sourceInstanceId == null ? null : spec.sourceInstanceId;
    if (src !== null && !(typeof src === "string" && exists(src))) out.push(mkIssue("BAD_LOG", "sourceInstanceId", "must be null or an existing instance id"));
    var tg = spec.targetInstanceIds == null ? [] : spec.targetInstanceIds;
    if (!Array.isArray(tg) || tg.length > 32 || !tg.every(function (x) { return typeof x === "string" && exists(x); })) out.push(mkIssue("BAD_LOG", "targetInstanceIds", "must be an array (max 32) of existing instance ids"));
    var sc = safeClone(spec.data == null ? {} : spec.data, "data");
    if (sc.issues.length) out = out.concat(sc.issues); else if (!isPlain(sc.value)) out.push(mkIssue("BAD_LOG", "data", "must be a plain object"));
    var turn = spec.turnNumber == null ? S.turnNumber : spec.turnNumber, act = spec.actionNumber == null ? S.actionNumber : spec.actionNumber;
    intCheck(out, "", "turnNumber", turn, 0, "BAD_LOG"); intCheck(out, "", "actionNumber", act, 0, "BAD_LOG");
    if (out.length) return failMany(out);
    var lg = S.battleLog, seq = lg.nextSequence, ts = now(); if (!isNum(ts) || ts < 0) ts = Date.now();
    lg.nextSequence = seq + 1;
    var entry = { logId: "log#" + seq, sequenceNumber: seq, turnNumber: turn, actionNumber: act, eventType: spec.eventType,
                  sourceInstanceId: src, targetInstanceIds: tg.slice(), message: msg, data: sc.value, timestamp: ts };
    lg.entries.push(entry);
    while (lg.entries.length > lg.limit) { lg.entries.shift(); lg.dropped++; }
    return { ok: true, entry: clone(entry) };
  }

  /* Builds a complete, self-consistent match state (or reports every problem found). */
  function buildState(options, db, now) {
    var errs = [];
    function e(code, f, m) { errs.push(mkIssue(code, f, m)); }
    var mode = options.mode == null ? "team_battle" : options.mode;
    if (!oneOf(MODES, mode)) e("BAD_MODE", "mode", "must be one of " + MODES.join(", "));
    var teamSize = options.teamSize == null ? DEFAULTS.teamSize : options.teamSize;
    if (!isInt(teamSize) || teamSize < 1 || teamSize > 8) e("BAD_CONFIG", "teamSize", "must be an integer 1–8");
    var minTeams = options.minTeams == null ? DEFAULTS.minTeams : options.minTeams;
    if (!isInt(minTeams) || minTeams < 1 || minTeams > DEFAULTS.maxTeams) e("BAD_CONFIG", "minTeams", "must be an integer 1–" + DEFAULTS.maxTeams);
    var logLimit = options.logLimit == null ? DEFAULTS.logLimit : options.logLimit;
    if (!isInt(logLimit) || logLimit < DEFAULTS.logLimitMin || logLimit > DEFAULTS.logLimitMax) e("BAD_CONFIG", "logLimit", "must be an integer " + DEFAULTS.logLimitMin + "–" + DEFAULTS.logLimitMax);
    var matchId = options.matchId;
    if (matchId == null) matchId = "match-" + Date.now().toString(36) + "-" + (++matchSeq).toString(36);
    else if (!validId(matchId)) e("BAD_MATCH_ID", "matchId", "invalid match id");
    var meta = safeClone(options.metadata == null ? {} : options.metadata, "metadata");
    if (meta.issues.length) errs = errs.concat(meta.issues); else if (!isPlain(meta.value)) e("BAD_METADATA", "metadata", "must be a plain object");
    var createdAt = now(); if (!isNum(createdAt) || createdAt < 0) createdAt = Date.now();

    var specs = options.teams;
    if (!Array.isArray(specs) || !specs.length) e("MISSING_TEAMS", "teams", "an array of team specs is required");
    else if (isInt(minTeams) && specs.length < minTeams) e("MISSING_TEAMS", "teams", "need at least " + minTeams + " teams (got " + specs.length + ")");
    else if (specs.length > DEFAULTS.maxTeams) e("BAD_TEAM", "teams", "at most " + DEFAULTS.maxTeams + " teams");
    if (errs.length || !Array.isArray(specs)) return { ok: false, issues: errs };

    /* pass 1 — validate team specs, look every character up, reserve explicitly given instance ids */
    var used = {}, teamIds = {}, plan = [];
    specs.forEach(function (ts, i) {
      var p = "teams[" + i + "]";
      if (!isPlain(ts)) { e("BAD_TEAM", p, "must be an object"); return; }
      var teamId = ts.teamId == null ? "team" + (i + 1) : ts.teamId;
      if (!validId(teamId)) e("BAD_TEAM", p + ".teamId", "invalid team id"); else if (teamIds[teamId]) e("DUPLICATE_TEAM_ID", p + ".teamId", "duplicate team id '" + teamId + "'"); else teamIds[teamId] = 1;
      var teamName = ts.teamName == null ? String(teamId) : ts.teamName; if (!isStr(teamName)) e("BAD_TEAM", p + ".teamName", "must be a non-empty string");
      var ownerId = ts.ownerId == null ? (ts.playerId == null ? null : ts.playerId) : ts.ownerId; if (ownerId !== null && !isStr(ownerId)) e("BAD_OWNER", p + ".ownerId", "must be null or a non-empty string");
      var tmeta = safeClone(ts.metadata == null ? {} : ts.metadata, p + ".metadata"); if (tmeta.issues.length) errs = errs.concat(tmeta.issues);
      var list = ts.characters;
      if (!Array.isArray(list) || !list.length) { e("BAD_TEAM", p + ".characters", "a team needs at least one character"); return; }
      if (isInt(teamSize) && list.length > teamSize) e("BAD_TEAM", p + ".characters", "team has " + list.length + " characters; maximum is " + teamSize);
      var members = [];
      list.forEach(function (m, j) {
        var q = p + ".characters[" + j + "]";
        var ms = typeof m === "string" ? { characterId: m } : m;
        if (!isPlain(ms) || !isStr(ms.characterId)) { e("BAD_TEAM_MEMBER", q, "must be a character id string or { characterId, ... }"); return; }
        var def = null; try { def = db.get(ms.characterId); } catch (ex) { def = null; }
        if (!def) { e("UNKNOWN_CHARACTER", q, "character '" + ms.characterId + "' is not in the Character Database"); return; }
        var mm = safeClone(ms.metadata == null ? {} : ms.metadata, q + ".metadata"); if (mm.issues.length) { errs = errs.concat(mm.issues); return; }
        if (ms.instanceId != null) {
          if (!validId(ms.instanceId)) { e("BAD_INSTANCE_ID", q + ".instanceId", "invalid battle instance id"); return; }
          if (used[ms.instanceId]) { e("DUPLICATE_INSTANCE_ID", q + ".instanceId", "instance id '" + ms.instanceId + "' is used more than once"); return; }
          used[ms.instanceId] = 1;
        }
        members.push({ spec: ms, def: def, field: q, ownerId: ms.ownerId == null ? ownerId : ms.ownerId, metadata: mm.value });
      });
      plan.push({ teamId: teamId, teamName: teamName, ownerId: ownerId, metadata: tmeta.value || {}, members: members });
    });
    if (errs.length) return { ok: false, issues: errs };

    /* pass 2 — instantiate. SP is one pool per team: currentSP / maxSP of every member mirror it. */
    var counters = { instance: 0, effect: 0, summon: 0, modifier: 0 };
    var teams = [], characters = {}, entries = [], pos = 0;
    plan.forEach(function (tp) {
      var ids = [];
      tp.members.forEach(function (mem, slot) {
        var id = mem.spec.instanceId;
        if (id == null) {
          do { counters.instance++; id = tp.teamId + ":" + mem.def.id + "#" + counters.instance; if (!validId(id)) id = "ci#" + counters.instance; } while (used[id]);
          used[id] = 1;
        }
        var spec = Object.assign({}, mem.spec, { metadata: mem.metadata });
        var c = makeCharacterInstance(mem.def, spec, { instanceId: id, teamId: tp.teamId, ownerId: mem.ownerId, slot: slot }, errs, mem.field);
        characters[id] = c; ids.push(id);
        entries.push(makeTimelineEntry(id, c.currentStats.spd, true, pos++));
      });
      var lead = characters[ids[0]];
      /* A team with Sparkle starts with 1 extra SP (once, at creation; max SP unchanged). */
      if (lead && tp.members.some(function (m) { return m.def.id === "hsr.sparkle"; })) lead.currentSP = Math.min(lead.maxSP, lead.currentSP + 2);
      if (lead) ids.forEach(function (id) { characters[id].maxSP = lead.maxSP; characters[id].currentSP = lead.currentSP; });
      teams.push({ teamId: tp.teamId, teamName: tp.teamName, ownerId: tp.ownerId, characterIds: ids, teamStatus: "active", metadata: tp.metadata });
    });
    if (errs.length) return { ok: false, issues: errs };

    var state = { schemaVersion: STATE_SCHEMA_VERSION, matchId: matchId, mode: mode, status: "initializing", createdAt: createdAt,
      turnNumber: 0, actionNumber: 0, currentActorId: null, config: { teamSize: teamSize, minTeams: minTeams }, counters: counters,
      teams: teams, characters: characters, timeline: { entries: entries, metadata: {} }, summons: {},
      battleLog: { limit: logLimit, nextSequence: 1, dropped: 0, entries: [] }, result: null, metadata: meta.value };
    pushLog(state, { eventType: "MATCH_CREATED", message: "Match created", data: { mode: mode, teams: teams.length } }, now, function (id) { return hasOwn.call(characters, id); });
    var chk = validateState(state, { db: db });
    if (!chk.valid) return { ok: false, issues: chk.errors };
    return { ok: true, state: state };
  }

  /* ============================== 6. MATCH CONTROLLER (state-management API) ==============================
     One controller owns one private state object. The state never leaves the closure except as deep
     copies (views / snapshots). Mutators: gate → patch a COPY → run the shared checkers → commit.
     Readers return copies (or null / [] when nothing matches or after dispose()). */
  var TL_FIELDS = ["active", "currentActionValue", "baseActionValue", "speed", "position", "actionType", "pendingExtraTurns", "metadata"];
  var REVIVE_FIELDS = ["reviveCount", "maxRevives", "canRevive", "reviveBlocked", "pendingRevive", "reviveSources", "reviveMetadata"];
  var EFFECT_FIELDS = ["duration", "remainingTurns", "stackCount", "maxStacks", "value", "stackBehavior", "metadata"];
  var SUMMON_FIELDS = ["currentHP", "maxHP", "stats", "duration", "remainingActions", "status", "timelineState", "metadata"];

  function createController(initial, db, now) {
    var S = initial, disposed = false;
    /* A successful SP change on any member is copied to the whole team (the shared pool). */
    function shareSP(id, name, result) {
      if (name === "sp" && result && result.ok) {
        var src = S.characters[id];
        Object.keys(S.characters).forEach(function (k) { var m = S.characters[k]; if (m.teamId === src.teamId) { m.maxSP = src.maxSP; m.currentSP = src.currentSP; } });
      }
      return result;
    }
    function ok(extra) { var r = { ok: true }; if (extra) for (var k in extra) if (hasOwn.call(extra, k)) r[k] = extra[k]; return r; }
    function dead() { return disposed ? fail("DISPOSED", "(battle)", "this battle state has been disposed") : null; }
    function gate() {
      var d = dead(); if (d) return d;
      if (S.status === "finished" || S.status === "cancelled") return fail("MATCH_TERMINAL", "status", "match is '" + S.status + "' and no longer accepts state changes");
      return null;
    }
    function getChar(id) { return typeof id === "string" && hasOwn.call(S.characters, id) ? S.characters[id] : null; }
    function getSum(id) { return typeof id === "string" && hasOwn.call(S.summons, id) ? S.summons[id] : null; }
    function exists(id) { return !!(getChar(id) || getSum(id)); }
    function entryIndex(id) { var a = S.timeline.entries; for (var i = 0; i < a.length; i++) if (a[i].characterInstanceId === id) return i; return -1; }
    function unknownChar(id) { return fail("UNKNOWN_CHARACTER", "instanceId", "no character with instance id '" + String(id) + "' in this match"); }
    function view(c) {
      var v = clone(c), i = entryIndex(c.instanceId);
      v.buffs = v.statusEffects.filter(function (x) { return x.effectType === "buff"; });
      v.debuffs = v.statusEffects.filter(function (x) { return x.effectType === "debuff"; });
      v.timelineState = i >= 0 ? clone(S.timeline.entries[i]) : null;
      return v;
    }
    /* patch a copy of one character, validate it, then commit atomically */
    function mutateChar(id, fn) {
      var g = gate(); if (g) return g;
      var c0 = getChar(id); if (!c0) return unknownChar(id);
      var c = clone(c0), info = {}, r = fn(c, info);
      if (r && r.err) return r.err;
      var issues = []; charIssues(c, "characters." + id + ".", issues, { exists: exists });
      if (issues.length) return failMany(issues);
      S.characters[id] = c;
      return ok(info);
    }
    function mutateEntry(id, fn) {
      var g = gate(); if (g) return g;
      var c = getChar(id); if (!c) return unknownChar(id);
      var idx = entryIndex(id); if (idx < 0) return fail("MISSING_TIMELINE_ENTRY", "timeline", "no timeline entry for '" + id + "'");
      var t = clone(S.timeline.entries[idx]), r = fn(t, c);
      if (r && r.err) return r.err;
      var issues = []; timelineEntryIssues(t, "timeline.entries[" + idx + "]", issues, { exists: function (x) { return !!getChar(x); } });
      if (c.defeated && t.active) issues.push(mkIssue("DEFEATED_CHARACTER", "timeline.entries[" + idx + "].active", "a defeated character's timeline entry must stay inactive"));
      if (issues.length) return failMany(issues);
      S.timeline.entries[idx] = t;
      return ok({ entry: clone(t) });
    }
    function patchOf(patch, allowed, name) {
      if (!isPlain(patch)) return { err: fail("BAD_PATCH", name, "must be an object") };
      var sc = safeClone(patch, name); if (sc.issues.length) return { err: failMany(sc.issues) };
      return { patch: sc.value };
    }
    function resName(name) { return typeof name === "string" && (name === "shield" || hasOwn.call(RES, name)); }

    function setCurrentValue(c, name, value, info) {
      if (!isNum(value)) return { err: fail("BAD_VALUE", name, "must be a finite number (got " + String(value) + ")") };
      if (name === "shield") { c.shield = Math.max(0, Math.min(1000, value)); info.value = c.shield; info.clamped = c.shield !== value; return null; }
      var v = clamp(value, 0, c[RES[name].max]);
      if (name === "hp" && c.defeated && v > 0) return { err: fail("DEFEATED_CHARACTER", "currentHP", "character is defeated; use markAlive(id, { hp }) first") };
      c[RES[name].cur] = v; info.value = v; info.clamped = v !== value; return null;
    }
    function findEffectOwner(effectInstanceId) {
      var ids = Object.keys(S.characters);
      for (var i = 0; i < ids.length; i++) {
        var list = S.characters[ids[i]].statusEffects;
        for (var j = 0; j < list.length; j++) if (list[j].effectInstanceId === effectInstanceId) return { c: S.characters[ids[i]], index: j };
      }
      return null;
    }
    function freshId(prefix, counterKey, taken) {
      var id; do { S.counters[counterKey]++; id = prefix + "#" + S.counters[counterKey]; } while (taken(id));
      return id;
    }
    function listByTeam(teamId, pred) {
      var out = [];
      S.teams.forEach(function (t) { if (teamId != null && t.teamId !== teamId) return; t.characterIds.forEach(function (id) { var c = S.characters[id]; if (pred(c)) out.push(view(c)); }); });
      return out;
    }
    function R(fn, empty) { return function () { if (disposed) return empty; return fn.apply(null, arguments); }; }

    var api = {
      /* ---------- match / turn / status ---------- */
      getInfo: R(function () {
        return { matchId: S.matchId, mode: S.mode, status: S.status, createdAt: S.createdAt, turnNumber: S.turnNumber, actionNumber: S.actionNumber,
                 currentActorId: S.currentActorId, config: clone(S.config), metadata: clone(S.metadata), schemaVersion: S.schemaVersion,
                 teamCount: S.teams.length, characterCount: Object.keys(S.characters).length, summonCount: Object.keys(S.summons).length };
      }, null),
      getStatus: R(function () { return S.status; }, null),
      setStatus: function (next) {
        var g = dead() || null; if (g) return g;
        if (!oneOf(MATCH_STATUSES, next)) return fail("BAD_STATUS", "status", "must be one of " + MATCH_STATUSES.join(", "));
        if (!oneOf(TRANSITIONS[S.status], next)) return fail("INVALID_TRANSITION", "status", "cannot change '" + S.status + "' → '" + next + "' (allowed from '" + S.status + "': " + (TRANSITIONS[S.status].join(", ") || "nothing — terminal") + ")");
        if (next === "finished" && S.result === null) return fail("RESULT_REQUIRED", "result", "set the match result (setResult) before finishing");
        var from = S.status; S.status = next; return ok({ from: from, to: next });
      },
      setTurnInfo: function (patch) {
        var g = gate(); if (g) return g;
        var p = patchOf(patch, null, "turnInfo"); if (p.err) return p.err; patch = p.patch;
        var out = [], next = { turnNumber: S.turnNumber, actionNumber: S.actionNumber, currentActorId: S.currentActorId };
        Object.keys(patch).forEach(function (k) {
          if (!oneOf(["turnNumber", "actionNumber", "currentActorId"], k)) { out.push(mkIssue("UNKNOWN_FIELD", k, "allowed: turnNumber, actionNumber, currentActorId")); return; }
          next[k] = patch[k];
        });
        if (intCheck(out, "", "turnNumber", next.turnNumber, 0, "BAD_COUNTER") && next.turnNumber < S.turnNumber) out.push(mkIssue("BAD_COUNTER", "turnNumber", "cannot go backwards (" + S.turnNumber + " → " + next.turnNumber + ")"));
        if (intCheck(out, "", "actionNumber", next.actionNumber, 0, "BAD_COUNTER") && next.actionNumber < S.actionNumber) out.push(mkIssue("BAD_COUNTER", "actionNumber", "cannot go backwards (" + S.actionNumber + " → " + next.actionNumber + ")"));
        if (next.currentActorId !== null && !(typeof next.currentActorId === "string" && exists(next.currentActorId))) out.push(mkIssue("BAD_ACTOR", "currentActorId", "must be null or an existing instance id"));
        if (out.length) return failMany(out);
        S.turnNumber = next.turnNumber; S.actionNumber = next.actionNumber; S.currentActorId = next.currentActorId;
        return ok({ turnNumber: S.turnNumber, actionNumber: S.actionNumber, currentActorId: S.currentActorId });
      },

      /* ---------- teams & characters (read) ---------- */
      getTeam: R(function (teamId) { for (var i = 0; i < S.teams.length; i++) if (S.teams[i].teamId === teamId) return clone(S.teams[i]); return null; }, null),
      getTeams: R(function () { return clone(S.teams); }, []),
      getTeamCharacters: R(function (teamId) { return listByTeam(teamId, function () { return true; }); }, []),
      getCharacter: R(function (id) { var c = getChar(id); return c ? view(c) : null; }, null),
      getCharacters: R(function () { return listByTeam(null, function () { return true; }); }, []),
      getActiveCharacters: R(function (teamId) { return listByTeam(teamId, function (c) { return c.alive && !c.defeated; }); }, []),
      getDefeatedCharacters: R(function (teamId) { return listByTeam(teamId, function (c) { return c.defeated; }); }, []),
      setTeamStatus: function (teamId, status) {
        var g = gate(); if (g) return g;
        if (!oneOf(TEAM_STATUSES, status)) return fail("BAD_TEAM", "teamStatus", "must be one of " + TEAM_STATUSES.join(", "));
        for (var i = 0; i < S.teams.length; i++) if (S.teams[i].teamId === teamId) { S.teams[i].teamStatus = status; return ok({ teamId: teamId, teamStatus: status }); }
        return fail("UNKNOWN_TEAM", "teamId", "no team '" + String(teamId) + "' in this match");
      },

      /* ---------- resources ---------- */
      setResource: function (id, name, value) {
        if (!resName(name)) return fail("UNKNOWN_RESOURCE", "resource", "must be one of hp, sp, energy, shield");
        return shareSP(id, name, mutateChar(id, function (c, info) { return setCurrentValue(c, name, value, info); }));
      },
      adjustResource: function (id, name, delta) {
        if (!resName(name)) return fail("UNKNOWN_RESOURCE", "resource", "must be one of hp, sp, energy, shield");
        if (!isNum(delta)) return fail("BAD_VALUE", "delta", "must be a finite number (got " + String(delta) + ")");
        return shareSP(id, name, mutateChar(id, function (c, info) { return setCurrentValue(c, name, (name === "shield" ? c.shield : c[RES[name].cur]) + delta, info); }));
      },
      setResourceMax: function (id, name, value) {
        if (typeof name !== "string" || !hasOwn.call(RES, name)) return fail("UNKNOWN_RESOURCE", "resource", "must be one of hp, sp, energy");
        if (!isNum(value) || (name === "hp" ? value <= 0 : value < 0)) return fail("BAD_VALUE", name, "max " + name + " must be a finite number " + (name === "hp" ? "> 0" : ">= 0") + " (got " + String(value) + ")");
        return shareSP(id, name, mutateChar(id, function (c, info) {
          var r = RES[name]; c[r.max] = value;
          if (c[r.cur] > value) { c[r.cur] = value; info.clamped = true; }
          info.max = value; info.current = c[r.cur];
        }));
      },

      /* ---------- stats (state only — no buff maths) ---------- */
      getStats: R(function (id) {
        var c = getChar(id); if (!c) return null;
        return { base: clone(c.baseStats), modifiers: clone(c.statModifiers),
                 current: { hp: c.maxHP, atk: c.currentStats.atk, def: c.currentStats.def, spd: c.currentStats.spd, critRate: c.currentStats.critRate, critDmg: c.currentStats.critDmg } };
      }, null),
      setCurrentStat: function (id, stat, value) {
        if (stat === "hp") return api.setResourceMax(id, "hp", value);
        if (!oneOf(STAT_KEYS, stat)) return fail("UNKNOWN_STAT", "stat", "must be one of hp, " + STAT_KEYS.join(", "));
        if (!isNum(value)) return fail("BAD_VALUE", stat, "must be a finite number (got " + String(value) + ")");
        return mutateChar(id, function (c, info) { c.currentStats[stat] = value; info.value = value; }); /* range rules (spd > 0, critRate <= cap) are enforced by the shared checker */
      },
      setStatModifier: function (id, stat, value) {
        if (stat !== "hp" && !oneOf(STAT_KEYS, stat)) return fail("UNKNOWN_STAT", "stat", "must be one of hp, " + STAT_KEYS.join(", "));
        if (value !== null && !isNum(value)) return fail("BAD_VALUE", stat, "must be a finite number or null (null removes the modifier)");
        return mutateChar(id, function (c, info) { if (value === null) delete c.statModifiers[stat]; else c.statModifiers[stat] = value; info.value = value; });
      },

      /* ---------- defeated / alive (raw state flags; validity of a revive is Phase 2C's call) ---------- */
      transform: function (id, def) {
        return mutateChar(id, function (c) {
          var b = def.baseStats;
          c.characterId = def.id; c.characterName = def.name;
          c.baseStats = { hp: b.hp, atk: b.atk, def: b.def, spd: b.spd, critRate: b.critRate, critDmg: b.critDmg, critRateCap: c.baseStats.critRateCap };
          c.statModifiers = {}; c.currentStats = { atk: b.atk, def: b.def, spd: b.spd, critRate: b.critRate, critDmg: b.critDmg };
          c.maxHP = c.currentHP = b.hp; c.maxEnergy = 120; c.currentEnergy = 0; c.ultimateEnergyCost = 120;
          c.shield = 0; c.cooldowns = {}; c.uniqueState = {}; c.metadata = Object.assign({}, c.metadata, { maho: { hits: {}, pts: 0, mark: 0 } });
        });
      },
      setName: function (id, name) { return mutateChar(id, function (c) { c.characterName = name; }); },
      setMeta: function (id, patch) { return mutateChar(id, function (c) { c.metadata = Object.assign({}, c.metadata, patch); }); },
      markDefeated: function (id) {
        var g = gate(); if (g) return g;
        var c0 = getChar(id); if (!c0) return unknownChar(id);
        if (c0.defeated) return ok({ changed: false });
        var r = mutateChar(id, function (c) { c.alive = false; c.defeated = true; c.currentHP = 0; });
        if (!r.ok) return r;
        var i = entryIndex(id); if (i >= 0) S.timeline.entries[i].active = false;
        return ok({ changed: true });
      },
      markAlive: function (id, opts) {
        var g = gate(); if (g) return g;
        var c0 = getChar(id); if (!c0) return unknownChar(id);
        if (!c0.defeated) return ok({ changed: false });
        var hp = opts && opts.hp;
        if (!isNum(hp) || hp <= 0 || hp > c0.maxHP) return fail("BAD_VALUE", "hp", "markAlive needs an explicit hp > 0 and <= maxHP (" + c0.maxHP + "); HP is never restored automatically");
        var r = mutateChar(id, function (c) { c.alive = true; c.defeated = false; c.currentHP = hp; });
        return r.ok ? ok({ changed: true, note: "timeline entry stays inactive until resetTimelineEntry()/setTimelineEntry()" }) : r;
      },
      setCooldown: function (id, skillId, turns) {
        if (!validSub(skillId)) return fail("BAD_COOLDOWN", "skillId", "invalid skill id");
        if (!isInt(turns) || turns < 0) return fail("BAD_COOLDOWN", "turns", "must be an integer >= 0 (0 clears the cooldown)");
        return mutateChar(id, function (c) { if (turns === 0) delete c.cooldowns[skillId]; else c.cooldowns[skillId] = turns; });
      },

      /* ---------- status effects (storage only — nothing is executed) ---------- */
      addEffect: function (targetId, spec) {
        if (!isPlain(spec)) return fail("BAD_EFFECT", "effect", "must be an object");
        var v = safeClone(spec.value === undefined ? null : spec.value, "value"), m = safeClone(spec.metadata === undefined ? {} : spec.metadata, "metadata");
        if (v.issues.length || m.issues.length) return failMany(v.issues.concat(m.issues));
        var dur = spec.duration === undefined ? null : spec.duration;
        var eff = { effectInstanceId: null, effectId: spec.effectId, effectType: spec.effectType,
                    sourceInstanceId: spec.sourceInstanceId == null ? null : spec.sourceInstanceId, targetInstanceId: targetId, duration: dur,
                    remainingTurns: spec.remainingTurns === undefined ? (isInt(dur) ? dur : null) : spec.remainingTurns,
                    stackCount: spec.stackCount === undefined ? 1 : spec.stackCount, maxStacks: spec.maxStacks === undefined ? 1 : spec.maxStacks,
                    value: v.value, stackBehavior: spec.stackBehavior === undefined ? "none" : spec.stackBehavior, metadata: m.value };
        var d0 = dead(); if (d0) return d0;
        var pre = getChar(targetId);
        if (pre && pre.statusEffects.length >= DEFAULTS.maxEffectsPerCharacter) return fail("TOO_MANY_EFFECTS", "statusEffects", "a character can hold at most " + DEFAULTS.maxEffectsPerCharacter + " effects");
        var fx = null;
        var r = mutateChar(targetId, function (c, info) {
          fx = freshId("fx", "effect", function (id) { return !!findEffectOwner(id); });
          eff.effectInstanceId = fx; c.statusEffects.push(eff); info.effect = clone(eff);
        });
        if (!r.ok && fx) S.counters.effect--; /* nothing committed: give the id back */
        return r;
      },
      removeEffect: function (effectInstanceId) {
        var g = gate(); if (g) return g;
        var f = findEffectOwner(effectInstanceId); if (!f) return fail("UNKNOWN_EFFECT", "effectInstanceId", "no effect '" + String(effectInstanceId) + "' in this match");
        return mutateChar(f.c.instanceId, function (c, info) { info.removed = clone(c.statusEffects.splice(f.index, 1)[0]); info.targetInstanceId = c.instanceId; });
      },
      updateEffect: function (effectInstanceId, patch) {
        var g = gate(); if (g) return g;
        var f = findEffectOwner(effectInstanceId); if (!f) return fail("UNKNOWN_EFFECT", "effectInstanceId", "no effect '" + String(effectInstanceId) + "' in this match");
        var p = patchOf(patch, EFFECT_FIELDS, "effectPatch"); if (p.err) return p.err;
        return mutateChar(f.c.instanceId, function (c, info) {
          var issues = []; applyPatch(c.statusEffects[f.index], p.patch, EFFECT_FIELDS, issues);
          if (issues.length) return { err: failMany(issues) };
          info.effect = clone(c.statusEffects[f.index]);
        });
      },
      findEffect: R(function (effectInstanceId) { var f = findEffectOwner(effectInstanceId); return f ? clone(f.c.statusEffects[f.index]) : null; }, null),
      getEffects: R(function (targetId) { var c = getChar(targetId); return c ? clone(c.statusEffects) : []; }, []),
      findEffectsByType: R(function (effectType, targetId) {
        var out = []; Object.keys(S.characters).forEach(function (id) { if (targetId != null && id !== targetId) return; S.characters[id].statusEffects.forEach(function (e) { if (e.effectType === effectType) out.push(clone(e)); }); }); return out;
      }, []),
      findEffectsBySource: R(function (sourceInstanceId, targetId) {
        var out = []; Object.keys(S.characters).forEach(function (id) { if (targetId != null && id !== targetId) return; S.characters[id].statusEffects.forEach(function (e) { if (e.sourceInstanceId === sourceInstanceId) out.push(clone(e)); }); }); return out;
      }, []),
      /* Removes effects whose remainingTurns reached 0. Never called automatically. */
      removeExpiredEffects: function (targetId) {
        var g = gate(); if (g) return g;
        var removed = [], ids = targetId == null ? Object.keys(S.characters) : [targetId];
        if (targetId != null && !getChar(targetId)) return unknownChar(targetId);
        for (var i = 0; i < ids.length; i++) {
          var c0 = S.characters[ids[i]];
          if (!c0.statusEffects.some(function (e) { return e.remainingTurns !== null && e.remainingTurns <= 0 && e.duration !== "permanent"; })) continue;
          var r = mutateChar(ids[i], function (c) {
            c.statusEffects = c.statusEffects.filter(function (e) { var gone = e.remainingTurns !== null && e.remainingTurns <= 0 && e.duration !== "permanent"; if (gone) removed.push(clone(e)); return !gone; });
          });
          if (!r.ok) return r;
        }
        return ok({ removed: removed });
      },

      /* ---------- timeline (storage only — never sorts or advances) ---------- */
      getTimeline: R(function () { return clone(S.timeline.entries); }, []),
      getTimelineEntry: R(function (id) { var i = entryIndex(id); return i >= 0 ? clone(S.timeline.entries[i]) : null; }, null),
      setTimelineEntry: function (id, patch) {
        var p = patchOf(patch, TL_FIELDS, "timelinePatch"); if (p.err) return p.err;
        return mutateEntry(id, function (t) { var issues = []; applyPatch(t, p.patch, TL_FIELDS, issues); if (issues.length) return { err: failMany(issues) }; });
      },
      /* Gives a (e.g. revived) character a brand-new timeline entry based on its CURRENT speed; AVs start empty (Phase 2C fills them). */
      resetTimelineEntry: function (id, patch) {
        var p = patchOf(patch == null ? {} : patch, TL_FIELDS, "timelinePatch"); if (p.err) return p.err;
        return mutateEntry(id, function (t, c) {
          var fresh = makeTimelineEntry(id, c.currentStats.spd, c.alive, t.position), issues = [];
          Object.keys(fresh).forEach(function (k) { t[k] = fresh[k]; });
          applyPatch(t, p.patch, TL_FIELDS, issues); if (issues.length) return { err: failMany(issues) };
        });
      },
      addTimelineModifier: function (id, spec) {
        var p = patchOf(spec, null, "modifier"); if (p.err) return p.err; spec = p.patch;
        var mid = null;
        var r = mutateEntry(id, function (t) {
          if (t.modifiers.length >= DEFAULTS.maxModifiersPerEntry) return { err: fail("TOO_MANY_MODIFIERS", "modifiers", "at most " + DEFAULTS.maxModifiersPerEntry + " modifiers per entry") };
          var used = {}; Object.keys(S.timeline.entries).forEach(function (k) { S.timeline.entries[k].modifiers.forEach(function (m) { used[m.modifierId] = 1; }); });
          do { S.counters.modifier++; mid = "tm#" + S.counters.modifier; } while (used[mid]);
          t.modifiers.push({ modifierId: mid, type: spec.type, value: spec.value === undefined ? null : spec.value,
                             sourceInstanceId: spec.sourceInstanceId == null ? null : spec.sourceInstanceId, metadata: spec.metadata === undefined ? {} : spec.metadata });
        });
        if (!r.ok && mid) S.counters.modifier--;
        return r.ok ? ok({ modifierId: mid, entry: r.entry }) : r;
      },
      removeTimelineModifier: function (id, modifierId) {
        var found = false;
        var r = mutateEntry(id, function (t) { var n = t.modifiers.length; t.modifiers = t.modifiers.filter(function (m) { return m.modifierId !== modifierId; }); found = t.modifiers.length !== n; });
        return r.ok && !found ? fail("UNKNOWN_MODIFIER", "modifierId", "no modifier '" + String(modifierId) + "' on this entry") : r;
      },
      clearTimelineModifiers: function (id) { return mutateEntry(id, function (t) { t.modifiers = []; }); },

      /* ---------- revive tracking ---------- */
      getReviveState: R(function (id) { var c = getChar(id); return c ? clone(c.reviveState) : null; }, null),
      updateReviveState: function (id, patch) {
        var p = patchOf(patch, REVIVE_FIELDS, "revivePatch"); if (p.err) return p.err;
        return mutateChar(id, function (c, info) {
          var issues = []; applyPatch(c.reviveState, p.patch, REVIVE_FIELDS, issues); if (issues.length) return { err: failMany(issues) };
          info.reviveState = clone(c.reviveState);
        });
      },

      /* ---------- unique-mechanic runtime state ---------- */
      getUniqueState: R(function (id, mechId) {
        var c = getChar(id); if (!c) return null;
        if (mechId == null) return clone(c.uniqueState);
        return hasOwn.call(c.uniqueState, mechId) ? clone(c.uniqueState[mechId]) : null;
      }, null),
      addUniqueMechanic: function (id, mechId, type) {
        if (!validSub(mechId)) return fail("BAD_UNIQUE_STATE", "mechanicId", "invalid mechanic id");
        if (!isStr(type)) return fail("BAD_UNIQUE_STATE", "type", "required non-empty string");
        return mutateChar(id, function (c) {
          if (hasOwn.call(c.uniqueState, mechId)) return { err: fail("DUPLICATE_MECHANIC", "mechanicId", "mechanic state '" + mechId + "' already exists on this character") };
          c.uniqueState[mechId] = { type: type, values: {} };
        });
      },
      setUniqueValue: function (id, mechId, key, value) {
        if (typeof key !== "string" || !KEY_RE.test(key)) return fail("BAD_UNIQUE_STATE", "key", "must match " + KEY_RE);
        var v = safeClone(value, "value"); if (v.issues.length) return failMany(v.issues);
        return mutateChar(id, function (c, info) {
          if (!(typeof mechId === "string" && hasOwn.call(c.uniqueState, mechId))) return { err: fail("UNKNOWN_MECHANIC", "mechanicId", "no mechanic state '" + String(mechId) + "' (use addUniqueMechanic first)") };
          c.uniqueState[mechId].values[key] = v.value; info.value = clone(v.value);
        });
      },
      removeUniqueValue: function (id, mechId, key) {
        return mutateChar(id, function (c) {
          if (!(typeof mechId === "string" && hasOwn.call(c.uniqueState, mechId))) return { err: fail("UNKNOWN_MECHANIC", "mechanicId", "no mechanic state '" + String(mechId) + "'") };
          delete c.uniqueState[mechId].values[key];
        });
      },
      adjustUniqueCounter: function (id, mechId, key, delta, bounds) {
        if (typeof key !== "string" || !KEY_RE.test(key)) return fail("BAD_UNIQUE_STATE", "key", "must match " + KEY_RE);
        if (!isNum(delta)) return fail("BAD_VALUE", "delta", "must be a finite number");
        bounds = isPlain(bounds) ? bounds : {};
        return mutateChar(id, function (c, info) {
          if (!(typeof mechId === "string" && hasOwn.call(c.uniqueState, mechId))) return { err: fail("UNKNOWN_MECHANIC", "mechanicId", "no mechanic state '" + String(mechId) + "'") };
          var cur = c.uniqueState[mechId].values[key]; if (cur === undefined) cur = 0;
          if (!isNum(cur)) return { err: fail("BAD_UNIQUE_STATE", key, "current value is not a number") };
          var n = cur + delta; if (isNum(bounds.min)) n = Math.max(n, bounds.min); if (isNum(bounds.max)) n = Math.min(n, bounds.max);
          c.uniqueState[mechId].values[key] = n; info.value = n;
        });
      },

      /* ---------- summons (stored separately from the four team slots) ---------- */
      addSummon: function (spec) {
        var g = gate(); if (g) return g;
        var p = patchOf(spec, null, "summon"); if (p.err) return p.err; spec = p.patch;
        var owner = getChar(spec.ownerInstanceId);
        if (!owner) return fail("BAD_SUMMON_OWNER", "ownerInstanceId", "owner '" + String(spec.ownerInstanceId) + "' is not a character in this match");
        if (Object.keys(S.summons).length >= DEFAULTS.maxSummons) return fail("TOO_MANY_SUMMONS", "summons", "at most " + DEFAULTS.maxSummons + " summons per match");
        var stats = spec.stats === undefined ? {} : spec.stats, status = spec.status === undefined ? "active" : spec.status;
        var id = freshId("sm", "summon", function (x) { return exists(x); });
        var maxHP = spec.maxHP, tl = makeTimelineEntry(id, isPlain(stats) && isNum(stats.spd) ? stats.spd : null, status === "active", null);
        var s = { summonInstanceId: id, summonType: spec.summonType, ownerInstanceId: owner.instanceId, teamId: owner.teamId, currentHP: spec.currentHP === undefined ? maxHP : spec.currentHP, maxHP: maxHP,
                  stats: stats, duration: spec.duration === undefined ? null : spec.duration, remainingActions: spec.remainingActions === undefined ? null : spec.remainingActions,
                  status: status, timelineState: tl, metadata: spec.metadata === undefined ? {} : spec.metadata };
        var issues = []; summonIssues(s, "summon", issues);
        if (issues.length) { S.counters.summon--; return failMany(issues); }
        S.summons[id] = s;
        return ok({ summon: clone(s) });
      },
      getSummon: R(function (id) { var s = getSum(id); return s ? clone(s) : null; }, null),
      getSummons: R(function (ownerInstanceId) { return Object.keys(S.summons).filter(function (k) { return ownerInstanceId == null || S.summons[k].ownerInstanceId === ownerInstanceId; }).map(function (k) { return clone(S.summons[k]); }); }, []),
      updateSummon: function (id, patch) {
        var g = gate(); if (g) return g;
        var s0 = getSum(id); if (!s0) return fail("UNKNOWN_SUMMON", "summonInstanceId", "no summon '" + String(id) + "' in this match");
        var p = patchOf(patch, SUMMON_FIELDS, "summonPatch"); if (p.err) return p.err;
        var s = clone(s0), issues = [];
        Object.keys(p.patch).forEach(function (k) {
          if (!oneOf(SUMMON_FIELDS, k)) { issues.push(mkIssue("UNKNOWN_FIELD", k, "allowed: " + SUMMON_FIELDS.join(", "))); return; }
          if (k === "timelineState") { if (!isPlain(p.patch[k])) issues.push(mkIssue("BAD_TIMELINE", "timelineState", "must be an object")); else applyPatch(s.timelineState, p.patch[k], TL_FIELDS, issues, "timelineState."); }
          else s[k] = p.patch[k];
        });
        if (!issues.length) summonIssues(s, "summon", issues);
        if (issues.length) return failMany(issues);
        S.summons[id] = s; return ok({ summon: clone(s) });
      },
      removeSummon: function (id) {
        var g = gate(); if (g) return g;
        if (!getSum(id)) return fail("UNKNOWN_SUMMON", "summonInstanceId", "no summon '" + String(id) + "' in this match");
        var inUse = S.currentActorId === id || Object.keys(S.characters).some(function (k) { return S.characters[k].statusEffects.some(function (e) { return e.sourceInstanceId === id; }); });
        if (inUse) return fail("SUMMON_IN_USE", "summonInstanceId", "summon is the current actor or the source of a status effect; set its status to 'expired'/'defeated' instead, or remove those first");
        delete S.summons[id]; return ok({ removed: id });
      },

      /* ---------- battle log ---------- */
      appendLog: function (spec) { var d = dead(); if (d) return d; return pushLog(S, spec, now, exists); }, /* allowed even after finish/cancel (e.g. MATCH_FINISHED) */
      getLog: R(function (opts) {
        opts = isPlain(opts) ? opts : {};
        var list = S.battleLog.entries.filter(function (e) {
          return (opts.sinceSequence == null || e.sequenceNumber > opts.sinceSequence) && (opts.eventType == null || e.eventType === opts.eventType) && (opts.sourceInstanceId == null || e.sourceInstanceId === opts.sourceInstanceId);
        });
        if (isInt(opts.limit) && opts.limit >= 0 && list.length > opts.limit) list = list.slice(list.length - opts.limit);
        return clone(list);
      }, []),
      getLogInfo: R(function () { var l = S.battleLog; return { limit: l.limit, size: l.entries.length, dropped: l.dropped, nextSequence: l.nextSequence }; }, null),

      /* ---------- result (recorded, never computed) ---------- */
      setResult: function (spec) {
        var g = gate(); if (g) return g;
        if (S.status !== "in_progress" && S.status !== "resolving") return fail("BAD_STATUS", "status", "a result can only be recorded while the match is in_progress or resolving (is '" + S.status + "')");
        var p = patchOf(spec, null, "result"); if (p.err) return p.err; spec = p.patch;
        var r = { winnerTeamId: spec.winnerTeamId === undefined ? null : spec.winnerTeamId, loserTeamIds: spec.loserTeamIds === undefined ? [] : spec.loserTeamIds,
                  resultType: spec.resultType, reason: spec.reason === undefined ? "" : spec.reason, completedAt: now(), metadata: spec.metadata === undefined ? {} : spec.metadata };
        if (!isNum(r.completedAt) || r.completedAt < 0) r.completedAt = Date.now();
        var issues = []; resultIssues(r, S.teams.map(function (t) { return t.teamId; }), issues);
        if (issues.length) return failMany(issues);
        S.result = r; return ok({ result: clone(r) });
      },
      getResult: R(function () { return S.result === null ? null : clone(S.result); }, null),
      clearResult: function () { var g = gate(); if (g) return g; S.result = null; return ok(); },

      /* ---------- snapshot / restore / validate / dispose ---------- */
      getSnapshot: R(function () { return clone(S); }, null),
      restoreSnapshot: function (snapshot) {
        var d = dead(); if (d) return d;
        var chk = validateState(snapshot, { db: db });
        if (!chk.valid) return failMany(chk.errors);
        S = clone(snapshot); return ok({ matchId: S.matchId, status: S.status });
      },
      validate: R(function () { return validateState(S, { db: db }); }, { valid: false, errors: [mkIssue("DISPOSED", "(battle)", "this battle state has been disposed")], warnings: [] }),
      dispose: function () { if (!disposed) { disposed = true; S = null; } return { ok: true }; },
      isDisposed: function () { return disposed; }
    };
    return Object.freeze(api);
  }

  /* ============================== 7. PUBLIC MODULE ============================== */
  function resolveDb(options) {
    var db = options.characterDB || base.CharacterDB;
    return db && typeof db.get === "function" && typeof db.has === "function" ? db : null;
  }
  /* create({ mode?, matchId?, teams:[{ teamId?, teamName?, ownerId?, characters:[id | {characterId, instanceId?, maxSP?, startSP?, maxRevives?, ownerId?, metadata?}], metadata? }],
              teamSize?, minTeams?, logLimit?, metadata?, characterDB?, now? })  →  { ok, battle, matchId } | { ok:false, errors, error } */
  function create(options) {
    try {
      options = options == null ? {} : options;
      if (!isPlain(options)) return fail("BAD_OPTIONS", "options", "must be an object");
      var db = resolveDb(options); if (!db) return fail("NO_CHARACTER_DB", "characterDB", "a Character Database with get() and has() is required");
      var now = typeof options.now === "function" ? options.now : Date.now;
      var b = buildState(options, db, now);
      if (!b.ok) return failMany(b.issues);
      return { ok: true, battle: createController(b.state, db, now), matchId: b.state.matchId };
    } catch (ex) { return fail("INTERNAL_ERROR", "(create)", String(ex && ex.message || ex)); }
  }
  /* restore(snapshot, { characterDB?, checkCharacterRefs?, now? }) → a NEW independent battle; the snapshot object is only read. */
  function restore(snapshot, options) {
    try {
      options = isPlain(options) ? options : {};
      var db = resolveDb(options); if (!db) return fail("NO_CHARACTER_DB", "characterDB", "a Character Database with get() and has() is required");
      var chk = validateState(snapshot, { db: db, checkCharacterRefs: options.checkCharacterRefs });
      if (!chk.valid) return failMany(chk.errors);
      var state = clone(snapshot);
      return { ok: true, battle: createController(state, db, typeof options.now === "function" ? options.now : Date.now), matchId: state.matchId };
    } catch (ex) { return fail("INTERNAL_ERROR", "(restore)", String(ex && ex.message || ex)); }
  }
  function validateSnapshot(snapshot, options) {
    options = isPlain(options) ? options : {};
    try { return validateState(snapshot, { db: resolveDb(options), checkCharacterRefs: options.checkCharacterRefs }); }
    catch (ex) { return { valid: false, errors: [mkIssue("INTERNAL_ERROR", "(validate)", String(ex && ex.message || ex))], warnings: [] }; }
  }
  function frozenList(a) { return Object.freeze(a.slice()); }
  var BattleState = Object.freeze({
    version: "2B.1", STATE_SCHEMA_VERSION: STATE_SCHEMA_VERSION, DEFAULTS: DEFAULTS,
    MATCH_STATUSES: frozenList(MATCH_STATUSES), MODES: frozenList(MODES), TEAM_STATUSES: frozenList(TEAM_STATUSES), EFFECT_TYPES: frozenList(EFFECT_TYPES),
    STACK_BEHAVIORS: frozenList(STACK_BEHAVIORS), TIMELINE_ACTION_TYPES: frozenList(TIMELINE_ACTION_TYPES), TIMELINE_MODIFIER_TYPES: frozenList(TIMELINE_MODIFIER_TYPES),
    SUMMON_STATUSES: frozenList(SUMMON_STATUSES), RESULT_TYPES: frozenList(RESULT_TYPES), LOG_EVENT_TYPES: frozenList(LOG_EVENT_TYPES),
    create: create, restore: restore, validateSnapshot: validateSnapshot,
    canTransition: function (from, to) { return hasOwn.call(TRANSITIONS, from) && oneOf(TRANSITIONS[from], to); }
  });

  /* ============================== 8. DEVELOPER TESTS (manual only) ==============================
     Run from the browser console:  GachaArena.DevTests.runBattleState()   (or .runAll() for 2A + 2B)
     Uses throw-away battles over the shared Character Database (read-only). Never touches the DOM,
     the network, the Original Game or any visible UI. Never invoked automatically. */
  function runBattleStateTests() {
    var results = [];
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + JSON.stringify(a) + ", wanted " + JSON.stringify(b) + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function has(res, code) { return !!res && res.ok === false && res.errors.some(function (x) { return x.code === code; }); }
    var IDS = ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"];
    function teams() { return [{ teamId: "A", teamName: "Team A", ownerId: "p1", characters: IDS.slice() }, { teamId: "B", teamName: "Team B", ownerId: "p2", characters: IDS.slice() }]; }
    function legacyDb() { return base.createCharacterDB({ registries: base.createRegistries(), seed: base.TestData.characters() }); } /* Phase 3A: the generic placeholder fixture (identical to the pre-3A shared seed) */
    function make(extra) { var r = create(Object.assign({ mode: "test", characterDB: legacyDb(), teams: teams() }, extra || {})); yes(r.ok, r.error); return r.battle; }
    function tid(b, team) { return b.getTeam(team).characterIds; }
    function dbJson() { return JSON.stringify(base.CharacterDB.getAll()); }
    function toPlay(b) { yes(b.setStatus("ready").ok); yes(b.setStatus("in_progress").ok); }

    t("1. Battle State module initializes", function () {
      var bs = root.GachaArena.BattleState; yes(bs && typeof bs.create === "function" && typeof bs.restore === "function");
      eq(bs.STATE_SCHEMA_VERSION, 1); eq(bs.MATCH_STATUSES.length, 6); yes(Object.isFrozen(bs) && Object.isFrozen(bs.MATCH_STATUSES));
    });
    t("2. A new match can be created", function () {
      var b = make(), i = b.getInfo(); eq(i.status, "initializing"); yes(typeof i.matchId === "string" && i.matchId.length > 0); eq(i.turnNumber, 0); eq(i.actionNumber, 0); eq(i.currentActorId, null);
      eq(b.getLog()[0].eventType, "MATCH_CREATED"); eq(b.getResult(), null); yes(b.validate().valid, JSON.stringify(b.validate().errors));
    });
    t("3. Two teams can be created", function () {
      var b = make(); eq(b.getTeams().length, 2); eq(b.getTeam("A").teamName, "Team A"); eq(b.getTeam("B").ownerId, "p2"); eq(b.getTeam("Z"), null);
      b.getTeam("A").teamName = "HACKED"; eq(b.getTeam("A").teamName, "Team A", "getTeam must return a copy");
      yes(has(create({ teams: [teams()[0]] }), "MISSING_TEAMS"), "a single team must be rejected by default");
    });
    t("4. Four characters per team are supported (and the limit is enforced)", function () {
      var b = make(); eq(b.getTeamCharacters("A").length, 4); eq(b.getTeamCharacters("B").length, 4);
      var five = teams(); five[0].characters.push("hsr.acheron"); yes(has(create({ teams: five }), "BAD_TEAM"), "5 characters must be rejected");
      var empty = teams(); empty[0].characters = []; yes(has(create({ teams: empty }), "BAD_TEAM"));
    });
    t("5. Character instances use unique IDs (separate from Character Database IDs)", function () {
      var b = make(), all = b.getCharacters(), seen = {};
      eq(all.length, 8); all.forEach(function (c) { yes(!seen[c.instanceId], "duplicate " + c.instanceId); seen[c.instanceId] = 1; yes(IDS.indexOf(c.characterId) !== -1); yes(c.instanceId !== c.characterId); });
    });
    t("6. Invalid character IDs are rejected (no crash)", function () {
      var tm = teams(); tm[0].characters[1] = "hsr.does-not-exist";
      var r = create({ teams: tm }); yes(has(r, "UNKNOWN_CHARACTER")); yes(/teams\[0\]\.characters\[1\]/.test(r.errors[0].field), r.errors[0].field); yes(!r.battle);
      yes(has(create({ teams: "nope" }), "MISSING_TEAMS")); yes(create(42).ok === false); yes(create({ teams: [null, null] }).ok === false);
    });
    t("7. Duplicate instance IDs are rejected", function () {
      var tm = teams(); tm[0].characters = [{ characterId: "hsr.acheron", instanceId: "dup" }, { characterId: "hsr.firefly", instanceId: "dup" }];
      yes(has(create({ teams: tm }), "DUPLICATE_INSTANCE_ID"));
      var tm2 = teams(); tm2[0].characters[0] = { characterId: "hsr.acheron", instanceId: "same" }; tm2[1].characters[0] = { characterId: "hsr.acheron", instanceId: "same" };
      yes(has(create({ teams: tm2 }), "DUPLICATE_INSTANCE_ID"), "duplicates across teams must be rejected too");
      var ok1 = teams(); ok1[0].characters[0] = { characterId: "hsr.acheron", instanceId: "custom-1" }; eq(create({ teams: ok1 }).battle.getCharacter("custom-1").characterId, "hsr.acheron");
    });
    t("8. HP state is independent", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B");
      eq(b.setResource(a[0], "hp", 400).value, 400); eq(b.getCharacter(a[0]).currentHP, 400); eq(b.getCharacter(a[1]).currentHP, 1000); eq(b.getCharacter(c[0]).currentHP, 1000);
    });
    t("9. SP state is independent (default max 5, start 3)", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B"); eq(b.getCharacter(a[0]).maxSP, 5); eq(b.getCharacter(a[0]).currentSP, 3);
      eq(b.adjustResource(a[0], "sp", 1).value, 4); eq(b.getCharacter(a[1]).currentSP, 4); eq(b.getCharacter(c[0]).currentSP, 3);
      var tm = teams(); tm[0].characters[0] = { characterId: "hsr.acheron", maxSP: 5, startSP: 4 }; var b2 = create({ teams: tm }).battle;
      eq(b2.getCharacter(tid(b2, "A")[0]).maxSP, 5); eq(b2.getCharacter(tid(b2, "A")[0]).currentSP, 4);
      var bad = teams(); bad[0].characters[0] = { characterId: "hsr.acheron", maxSP: 2, startSP: 3 }; yes(has(create({ teams: bad }), "BAD_SP"));
    });
    t("10. Energy state is independent (separate from SPD)", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B"), ch = b.getCharacter(a[0]);
      eq(ch.currentEnergy, 0); eq(ch.maxEnergy, 100); eq(ch.ultimateEnergyCost, 100); eq(ch.energyMode, "standard");
      b.setResource(a[0], "energy", 40); eq(b.getCharacter(a[0]).currentEnergy, 40); eq(b.getCharacter(a[1]).currentEnergy, 0); eq(b.getCharacter(c[0]).currentEnergy, 0); eq(b.getCharacter(a[0]).currentStats.spd, 100, "energy must not change SPD");
    });
    t("11. Resource and stat boundaries are enforced", function () {
      var b = make(), a = tid(b, "A")[0], r;
      r = b.setResource(a, "hp", -5); yes(r.ok && r.value === 0 && r.clamped); r = b.setResource(a, "hp", 1e9); yes(r.ok && r.value === 1000 && r.clamped);
      r = b.setResource(a, "sp", -1); eq(r.value, 0); r = b.setResource(a, "sp", 99); eq(r.value, 3); r = b.setResource(a, "energy", 500); eq(r.value, 100); r = b.setResource(a, "shield", -3); eq(r.value, 0);
      yes(has(b.setResource(a, "hp", NaN), "BAD_VALUE")); yes(has(b.setResource(a, "hp", Infinity), "BAD_VALUE")); yes(has(b.setResource(a, "hp", "5"), "BAD_VALUE")); yes(has(b.adjustResource(a, "sp", NaN), "BAD_VALUE")); yes(has(b.setResource(a, "mana", 1), "UNKNOWN_RESOURCE"));
      yes(!b.setCurrentStat(a, "spd", 0).ok, "SPD 0 must be rejected"); yes(!b.setCurrentStat(a, "spd", -5).ok); yes(b.setCurrentStat(a, "spd", 120).ok); eq(b.getStats(a).current.spd, 120);
      yes(!b.setCurrentStat(a, "critRate", 150).ok, "crit rate above 100% must be rejected"); yes(b.setCurrentStat(a, "critRate", 100).ok); yes(b.setCurrentStat(a, "critDmg", 250).ok, "crit dmg above 100 must be allowed");
      yes(has(b.setResourceMax(a, "hp", 0), "BAD_VALUE")); r = b.setResourceMax(a, "hp", 500); yes(r.ok && r.clamped); eq(b.getCharacter(a).currentHP, 500); eq(b.getStats(a).current.hp, 500);
      yes(b.validate().valid, JSON.stringify(b.validate().errors));
    });
    t("12. Status effects can be added (stored, never executed)", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B"), hp0 = b.getCharacter(a[0]).currentHP;
      var r = b.addEffect(a[0], { effectId: "burn", effectType: "damage_over_time", sourceInstanceId: c[0], duration: 2, value: { amount: 10 }, metadata: { note: "x" } });
      yes(r.ok, r.error); eq(r.effect.remainingTurns, 2); eq(r.effect.stackCount, 1); eq(r.effect.targetInstanceId, a[0]); eq(b.getCharacter(a[0]).currentHP, hp0, "storing Burn must not deal damage");
      eq(b.findEffect(r.effect.effectInstanceId).effectId, "burn"); eq(b.findEffectsByType("damage_over_time").length, 1); eq(b.findEffectsByType("buff").length, 0); eq(b.findEffectsBySource(c[0]).length, 1); eq(b.findEffectsBySource(a[1]).length, 0);
      yes(has(b.addEffect(a[0], { effectId: "x", effectType: "laser" }), "BAD_EFFECT_TYPE")); yes(has(b.addEffect(a[0], { effectId: "x", effectType: "buff", sourceInstanceId: "ghost" }), "BAD_EFFECT_SOURCE"));
      yes(has(b.addEffect(a[0], { effectId: "x", effectType: "buff", stackCount: 5, maxStacks: 2 }), "BAD_STACK")); yes(has(b.addEffect("ghost", { effectId: "x", effectType: "buff" }), "UNKNOWN_CHARACTER"));
      yes(!b.addEffect(a[0], { effectId: "x", effectType: "buff", value: { f: function () {} } }).ok, "functions in values must be rejected");
      yes(b.updateEffect(r.effect.effectInstanceId, { remainingTurns: 1, stackCount: 1 }).ok); eq(b.findEffect(r.effect.effectInstanceId).remainingTurns, 1); yes(has(b.updateEffect(r.effect.effectInstanceId, { effectId: "other" }), "UNKNOWN_FIELD"));
    });
    t("13. Status effects can be removed (and expired ones swept on request)", function () {
      var b = make(), a = tid(b, "A"), e1 = b.addEffect(a[0], { effectId: "shieldy", effectType: "shield", duration: 3 }).effect;
      yes(b.removeEffect(e1.effectInstanceId).ok); eq(b.getEffects(a[0]).length, 0); eq(b.findEffect(e1.effectInstanceId), null); yes(has(b.removeEffect(e1.effectInstanceId), "UNKNOWN_EFFECT"));
      b.addEffect(a[1], { effectId: "stun", effectType: "crowd_control", duration: 1, remainingTurns: 0 }); b.addEffect(a[1], { effectId: "aura", effectType: "buff", duration: "permanent" }); b.addEffect(a[1], { effectId: "slow", effectType: "debuff", duration: 2 });
      var r = b.removeExpiredEffects(); yes(r.ok); eq(r.removed.length, 1); eq(r.removed[0].effectId, "stun"); eq(b.getEffects(a[1]).length, 2);
    });
    t("14. Status effects remain independent", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B");
      var x = b.addEffect(a[0], { effectId: "atk_up", effectType: "buff", duration: 2 }).effect, y = b.addEffect(c[0], { effectId: "atk_up", effectType: "debuff", duration: 2 }).effect;
      yes(x.effectInstanceId !== y.effectInstanceId); eq(b.getEffects(a[1]).length, 0); eq(b.getEffects(c[1]).length, 0); eq(b.getCharacter(a[0]).buffs.length, 1); eq(b.getCharacter(a[0]).debuffs.length, 0); eq(b.getCharacter(c[0]).debuffs.length, 1);
      var copy = b.getEffects(a[0]); copy[0].remainingTurns = 99; copy.length = 0; eq(b.getEffects(a[0])[0].remainingTurns, 2, "returned effects must be copies");
      yes(b.updateEffect(x.effectInstanceId, { remainingTurns: 1 }).ok); eq(b.findEffect(y.effectInstanceId).remainingTurns, 2);
    });
    t("15. Timeline entries can be stored (no automatic sorting or advancing)", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B"), order = a.concat(c), tl = b.getTimeline();
      eq(tl.length, 8); eq(tl.map(function (e) { return e.characterInstanceId; }).join(), order.join()); tl.forEach(function (e, i) { eq(e.speed, 100); eq(e.position, i); eq(e.active, true); eq(e.currentActionValue, null); eq(e.actionType, "normal"); });
      yes(b.setTimelineEntry(a[2], { currentActionValue: 55.5, baseActionValue: 100, pendingExtraTurns: 1, actionType: "extra_turn" }).ok);
      var m = b.addTimelineModifier(a[2], { type: "advance_forward", value: 0.3, sourceInstanceId: a[0] }); yes(m.ok, m.error); eq(b.getTimelineEntry(a[2]).modifiers.length, 1);
      yes(b.addTimelineModifier(c[1], { type: "interrupt_request", sourceInstanceId: a[0] }).ok); yes(b.addTimelineModifier(c[1], { type: "speed_change", value: 20 }).ok);
      yes(b.removeTimelineModifier(a[2], m.modifierId).ok); eq(b.getTimelineEntry(a[2]).modifiers.length, 0); yes(b.clearTimelineModifiers(c[1]).ok); eq(b.getTimelineEntry(c[1]).modifiers.length, 0);
      eq(b.getTimeline().map(function (e) { return e.characterInstanceId; }).join(), order.join(), "order must not change automatically");
      yes(!b.setTimelineEntry(a[0], { speed: 0 }).ok); yes(!b.setTimelineEntry(a[0], { actionType: "warp" }).ok); yes(has(b.setTimelineEntry(a[0], { characterInstanceId: "x" }), "UNKNOWN_FIELD")); yes(!b.addTimelineModifier(a[0], { type: "explode" }).ok);
      eq(b.getTimelineEntry(a[0]).speed, 100); eq(b.getTimelineEntry(c[0]).currentActionValue, null);
    });
    t("16. Defeated characters can be marked inactive (and given a new timeline state later)", function () {
      var b = make(), a = tid(b, "A"); yes(b.markDefeated(a[0]).ok);
      var ch = b.getCharacter(a[0]); eq(ch.alive, false); eq(ch.defeated, true); eq(ch.currentHP, 0); eq(ch.timelineState.active, false);
      eq(b.getActiveCharacters("A").length, 3); eq(b.getDefeatedCharacters("A").length, 1); eq(b.getDefeatedCharacters("B").length, 0); eq(b.getActiveCharacters().length, 7); eq(b.getTimeline().length, 8, "entry is kept, only inactive");
      yes(!b.setTimelineEntry(a[0], { active: true }).ok); yes(has(b.setResource(a[0], "hp", 5), "DEFEATED_CHARACTER")); yes(has(b.markAlive(a[0], {}), "BAD_VALUE"));
      yes(b.markAlive(a[0], { hp: 300 }).ok); eq(b.getCharacter(a[0]).currentHP, 300); eq(b.getTimelineEntry(a[0]).active, false, "no automatic timeline entry");
      yes(b.resetTimelineEntry(a[0]).ok); eq(b.getTimelineEntry(a[0]).active, true); eq(b.getTimelineEntry(a[0]).position, 0); yes(b.validate().valid, JSON.stringify(b.validate().errors));
    });
    t("17. Revive tracking can be stored (nothing is executed)", function () {
      var b = make(), a = tid(b, "A"), rs = b.getReviveState(a[0]);
      eq(rs.reviveCount, 0); eq(rs.maxRevives, 1); eq(rs.canRevive, true); eq(rs.reviveBlocked, false); eq(rs.pendingRevive, null); eq(rs.reviveSources.length, 0);
      b.markDefeated(a[0]);
      yes(b.updateReviveState(a[0], { pendingRevive: { sourceInstanceId: a[1], hpRatio: 0.5 }, reviveSources: [{ sourceInstanceId: a[1], effectId: "x" }], reviveBlocked: true, reviveMetadata: { k: 1 } }).ok);
      yes(b.updateReviveState(a[0], { reviveCount: 1 }).ok); eq(b.getCharacter(a[0]).currentHP, 0, "no automatic HP restore"); eq(b.getCharacter(a[0]).defeated, true); eq(b.getTimelineEntry(a[0]).active, false, "no automatic extra turn / timeline entry");
      yes(has(b.updateReviveState(a[0], { reviveCount: 2 }), "BAD_REVIVE")); yes(has(b.updateReviveState(a[0], { bogus: 1 }), "UNKNOWN_FIELD")); eq(b.getReviveState(a[1]).reviveCount, 0); eq(b.getReviveState(tid(b, "B")[0]).reviveCount, 0);
      yes(b.updateReviveState(a[0], { maxRevives: 3 }).ok);
    });
    t("18. Unique mechanic state is independent", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B"), before = dbJson();
      eq(b.getUniqueState(a[0], "stacks").type, "stacking_counter"); eq(Object.keys(b.getUniqueState(a[3])).length, 0, "Jinhsi test entry has no mechanics"); eq(b.getUniqueState(a[1], "state").type, "alternate_state"); eq(b.getUniqueState(a[2], "companion").type, "summon_companion");
      yes(b.setUniqueValue(a[0], "stacks", "count", 3).ok); yes(b.setUniqueValue(a[0], "stacks", "summonIds", ["sm#1"]).ok); yes(b.adjustUniqueCounter(a[0], "stacks", "count", 2, { max: 4 }).value === 4);
      eq(b.getUniqueState(a[0], "stacks").values.count, 4); eq(b.getUniqueState(c[0], "stacks").values.count, undefined, "same character on the other team must be independent"); eq(Object.keys(b.getUniqueState(a[1], "state").values).length, 0);
      yes(has(b.setUniqueValue(a[0], "ghost", "k", 1), "UNKNOWN_MECHANIC")); yes(!b.setUniqueValue(a[0], "stacks", "bad key", 1).ok); yes(!b.setUniqueValue(a[0], "stacks", "f", function () {}).ok); yes(b.addUniqueMechanic(a[3], "custom_res", "custom").ok); yes(b.setUniqueValue(a[3], "custom_res", "points", 7).ok);
      var u = b.getUniqueState(a[0]); u.stacks.values.count = 99; eq(b.getUniqueState(a[0], "stacks").values.count, 4, "copy only"); eq(dbJson(), before, "Character Database must be unchanged");
    });
    t("19. Summon state can be stored (outside the four team slots)", function () {
      var b = make(), a = tid(b, "A"), r = b.addSummon({ summonType: "test_summon", ownerInstanceId: a[2], maxHP: 50, stats: { spd: 60 }, duration: 3, remainingActions: 3 });
      yes(r.ok, r.error); eq(r.summon.teamId, "A"); eq(r.summon.currentHP, 50); eq(r.summon.timelineState.speed, 60); eq(r.summon.timelineState.characterInstanceId, r.summon.summonInstanceId);
      eq(b.getTeam("A").characterIds.length, 4); eq(b.getCharacters().length, 8); eq(b.getTimeline().length, 8, "summon timeline stays inside the summon"); eq(b.getSummons(a[2]).length, 1); eq(b.getSummons(a[0]).length, 0);
      yes(has(b.addSummon({ summonType: "x", ownerInstanceId: "ghost", maxHP: 5 }), "BAD_SUMMON_OWNER")); yes(!b.addSummon({ summonType: "x", ownerInstanceId: a[0], maxHP: -1 }).ok);
      yes(b.updateSummon(r.summon.summonInstanceId, { currentHP: 10, remainingActions: 2 }).ok); yes(!b.updateSummon(r.summon.summonInstanceId, { currentHP: 999 }).ok); yes(has(b.updateSummon(r.summon.summonInstanceId, { teamId: "B" }), "UNKNOWN_FIELD"));
      yes(b.removeSummon(r.summon.summonInstanceId).ok); eq(b.getSummon(r.summon.summonInstanceId), null); yes(b.validate().valid, JSON.stringify(b.validate().errors));
    });
    t("20. Battle logs preserve event order and respect the size limit", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B");
      ["TURN_STARTED", "ACTION_USED", "CHARACTER_DEFEATED"].forEach(function (ev, i) { yes(b.appendLog({ eventType: ev, sourceInstanceId: a[0], targetInstanceIds: [c[0]], message: "m" + i, data: { i: i } }).ok); });
      var lg = b.getLog(); eq(lg.length, 4); eq(lg.map(function (e) { return e.sequenceNumber; }).join(), "1,2,3,4"); eq(lg[3].eventType, "CHARACTER_DEFEATED"); eq(b.getLog({ sinceSequence: 2 }).length, 2); eq(b.getLog({ eventType: "ACTION_USED" })[0].data.i, 1); eq(b.getLog({ limit: 1 })[0].sequenceNumber, 4);
      yes(!b.appendLog({ eventType: "bad type" }).ok); yes(!b.appendLog({ eventType: "ACTION_USED", sourceInstanceId: "ghost" }).ok); yes(!b.appendLog({ eventType: "ACTION_USED", data: { f: function () {} } }).ok); eq(b.getLog().length, 4, "rejected entries must not be stored");
      var s = make({ logLimit: 10 }); for (var i = 0; i < 15; i++) s.appendLog({ eventType: "ACTION_USED", message: "n" + i });
      var info = s.getLogInfo(); eq(info.size, 10); eq(info.dropped, 6); eq(s.getLog()[0].sequenceNumber, 7); eq(s.getLog()[9].sequenceNumber, 16); yes(has(create({ teams: teams(), logLimit: 3 }), "BAD_CONFIG"));
    });
    t("21. Match status transitions are validated", function () {
      var b = make(); yes(has(b.setStatus("in_progress"), "INVALID_TRANSITION")); yes(has(b.setStatus("banana"), "BAD_STATUS")); yes(has(b.setStatus("initializing"), "INVALID_TRANSITION"));
      toPlay(b); yes(b.setStatus("resolving").ok); yes(b.setStatus("in_progress").ok); yes(has(b.setStatus("finished"), "RESULT_REQUIRED"));
      yes(has(b.setResult({ winnerTeamId: "Z", resultType: "elimination" }), "BAD_RESULT")); yes(b.setResult({ winnerTeamId: "A", loserTeamIds: ["B"], resultType: "elimination", reason: "test" }).ok); eq(b.getResult().winnerTeamId, "A");
      yes(b.setStatus("finished").ok); yes(has(b.setStatus("in_progress"), "INVALID_TRANSITION")); yes(has(b.setStatus("cancelled"), "INVALID_TRANSITION")); yes(has(b.setResource(tid(b, "A")[0], "hp", 1), "MATCH_TERMINAL")); yes(b.appendLog({ eventType: "MATCH_FINISHED" }).ok, "logging after finish is allowed");
      var c = make(); yes(c.setStatus("ready").ok); yes(c.setStatus("cancelled").ok); yes(has(c.setStatus("in_progress"), "INVALID_TRANSITION")); yes(has(c.addEffect(tid(c, "A")[0], { effectId: "x", effectType: "buff" }), "MATCH_TERMINAL")); yes(has(c.setTurnInfo({ turnNumber: 1 }), "MATCH_TERMINAL"));
      yes(has(make().setResult({ resultType: "draw" }), "BAD_STATUS"), "no result before the match starts");
      yes(BattleState.canTransition("ready", "in_progress") && !BattleState.canTransition("finished", "in_progress"));
      var d = make(); toPlay(d); yes(d.setTurnInfo({ turnNumber: 1, actionNumber: 1, currentActorId: tid(d, "A")[0] }).ok); yes(has(d.setTurnInfo({ turnNumber: 0 }), "BAD_COUNTER")); yes(has(d.setTurnInfo({ currentActorId: "ghost" }), "BAD_ACTOR"));
    });
    t("22. State snapshots can be created (JSON-compatible)", function () {
      var b = make(), a = tid(b, "A"); b.addEffect(a[0], { effectId: "e", effectType: "buff", duration: 1 }); b.setUniqueValue(a[0], "stacks", "count", 1); b.addSummon({ summonType: "s", ownerInstanceId: a[2], maxHP: 9 });
      var s = b.getSnapshot(), bad = []; scanJson(s, "", bad, [], 0); eq(bad.length, 0, "snapshot must be plain JSON"); eq(s.schemaVersion, 1); eq(JSON.stringify(JSON.parse(JSON.stringify(s))), JSON.stringify(s)); yes(BattleState.validateSnapshot(s).valid, JSON.stringify(BattleState.validateSnapshot(s).errors));
      yes(typeof s.matchId === "string" && s.teams.length === 2 && Object.keys(s.characters).length === 8 && s.timeline.entries.length === 8 && Object.keys(s.summons).length === 1);
    });
    t("23. Snapshots can be restored", function () {
      var b = make(), a = tid(b, "A"); b.setResource(a[0], "hp", 123); b.addEffect(a[1], { effectId: "e", effectType: "debuff", duration: 2 }); toPlay(b); var s = b.getSnapshot();
      var r = BattleState.restore(s); yes(r.ok, r.error); eq(JSON.stringify(r.battle.getSnapshot()), JSON.stringify(s)); eq(r.battle.getCharacter(a[0]).currentHP, 123); eq(r.battle.getInfo().status, "in_progress"); eq(r.battle.getEffects(a[1]).length, 1);
      b.setResource(a[0], "hp", 1); b.markDefeated(a[2]); yes(b.restoreSnapshot(s).ok); eq(b.getCharacter(a[0]).currentHP, 123); eq(b.getCharacter(a[2]).defeated, false); eq(JSON.stringify(b.getSnapshot()), JSON.stringify(s));
      yes(r.battle.setResource(a[0], "hp", 5).ok); eq(b.getCharacter(a[0]).currentHP, 123, "restored battle must be independent of its source");
    });
    t("24. Invalid snapshots are rejected with useful errors", function () {
      var b = make(), a = tid(b, "A"), c = tid(b, "B"); b.addEffect(a[0], { effectId: "e", effectType: "buff", duration: 1 }); b.addEffect(c[0], { effectId: "e", effectType: "buff", duration: 1 });
      var good = b.getSnapshot();
      function bad(label, mut, code, fieldPart) {
        var s = JSON.parse(JSON.stringify(good)); mut(s); var r = BattleState.restore(s);
        yes(r.ok === false && r.errors && r.errors.length > 0, label + ": should be rejected"); if (code) yes(r.errors.some(function (e) { return e.code === code; }), label + ": expected " + code + " got " + r.errors.map(function (e) { return e.code; }).join()); if (fieldPart) yes(r.errors.some(function (e) { return e.field.indexOf(fieldPart) !== -1; }), label + ": field should mention " + fieldPart);
      }
      [null, undefined, 5, "x", [], {}].forEach(function (v) { var r = BattleState.restore(v); yes(r.ok === false && r.error, "non-snapshot value must fail safely"); });
      bad("version", function (s) { s.schemaVersion = 99; }, "BAD_SCHEMA_VERSION", "schemaVersion");
      bad("status", function (s) { s.status = "banana"; }, "BAD_STATUS", "status");
      bad("hp NaN", function (s) { s.characters[a[0]].currentHP = NaN; }, "NOT_JSON", "currentHP");
      bad("hp > max", function (s) { s.characters[a[0]].currentHP = 5000; }, "BAD_HP", "currentHP");
      bad("sp < 0", function (s) { s.characters[a[0]].currentSP = -1; }, "BAD_SP", "currentSP");
      bad("energy > max", function (s) { s.characters[a[0]].currentEnergy = 101; }, "BAD_ENERGY", "currentEnergy");
      bad("spd 0", function (s) { s.characters[a[0]].currentStats.spd = 0; }, "BAD_SPEED", "currentStats.spd");
      bad("no teams", function (s) { s.teams = []; }, "MISSING_TEAMS", "teams");
      bad("team member unknown", function (s) { s.teams[0].characterIds[0] = "ghost"; }, "BAD_TEAM_MEMBER", "teams[0]");
      bad("duplicate instance id", function (s) { s.characters[a[1]].instanceId = a[0]; }, "DUPLICATE_INSTANCE_ID", "instanceId");
      bad("duplicate effect id", function (s) { s.characters[c[0]].statusEffects[0].effectInstanceId = s.characters[a[0]].statusEffects[0].effectInstanceId; }, "DUPLICATE_EFFECT_ID", "effectInstanceId");
      bad("effect source", function (s) { s.characters[a[0]].statusEffects[0].sourceInstanceId = "ghost"; }, "BAD_EFFECT_SOURCE", "sourceInstanceId");
      bad("effect type", function (s) { s.characters[a[0]].statusEffects[0].effectType = "laser"; }, "BAD_EFFECT_TYPE", "effectType");
      bad("timeline ref", function (s) { s.timeline.entries[0].characterInstanceId = "ghost"; }, "BAD_TIMELINE_REF", "timeline");
      bad("timeline missing", function (s) { s.timeline.entries.pop(); }, "MISSING_TIMELINE_ENTRY", "timeline");
      bad("revive count", function (s) { s.characters[a[0]].reviveState.reviveCount = 5; }, "BAD_REVIVE", "reviveState");
      bad("unknown character", function (s) { s.characters[a[0]].characterId = "hsr.nope"; }, "UNKNOWN_CHARACTER", "characterId");
      bad("defeated with HP", function (s) { s.characters[a[0]].defeated = true; s.characters[a[0]].alive = false; }, "BAD_ALIVE", "currentHP");
      bad("finished w/o result", function (s) { s.status = "finished"; }, "BAD_RESULT", "result");
      bad("log order", function (s) { s.battleLog.entries.push(JSON.parse(JSON.stringify(s.battleLog.entries[0]))); }, "BAD_LOG_ORDER", "battleLog");
      bad("function-free check", function (s) { s.metadata = { x: [Infinity] }; }, "NOT_JSON", "metadata");
      yes(BattleState.restore(good, { characterDB: { has: function () { return false; }, get: function () { return null; } } }).ok === false, "restore must honour an injected database");
    });
    t("25. Snapshot modification does not mutate the original state", function () {
      var b = make(), a = tid(b, "A"), s = b.getSnapshot(), frozenCopy = JSON.stringify(s);
      s.characters[a[0]].currentHP = 1; s.characters[a[0]].statusEffects.push({ x: 1 }); s.teams[0].characterIds.length = 0; s.battleLog.entries.length = 0; s.metadata.hacked = true;
      eq(b.getCharacter(a[0]).currentHP, 1000); eq(b.getTeam("A").characterIds.length, 4); eq(b.getLog().length, 1); yes(b.validate().valid);
      var s2 = b.getSnapshot(); b.setResource(a[0], "hp", 10); eq(s2.characters[a[0]].currentHP, 1000, "an old snapshot must not follow later changes");
      var input = JSON.parse(frozenCopy), before = JSON.stringify(input), r = BattleState.restore(input); yes(r.ok); eq(JSON.stringify(input), before, "restore must not modify its input");
      input.characters[a[0]].currentHP = 3; eq(r.battle.getCharacter(a[0]).currentHP, 1000, "restored battle must not alias the input");
      var view = r.battle.getCharacter(a[0]); view.currentHP = 1; view.statusEffects.push({}); eq(r.battle.getCharacter(a[0]).currentHP, 1000, "views are copies");
    });
    t("26. Battle State modification does not mutate the Character Database", function () {
      var before = dbJson(), b = make(), a = tid(b, "A");
      b.setResource(a[0], "hp", 1); b.setResourceMax(a[0], "hp", 50); b.setCurrentStat(a[0], "atk", 9999); b.setStatModifier(a[0], "atk", 50); b.addEffect(a[0], { effectId: "e", effectType: "buff", duration: 1 }); b.setUniqueValue(a[0], "stacks", "count", 9); b.markDefeated(a[1]);
      var v = b.getCharacter(a[0]); v.baseStats.hp = 1; v.uniqueState.stacks.values.x = 1; var snap = b.getSnapshot(); snap.characters[a[0]].baseStats.atk = 1; BattleState.restore(snap).battle.setCurrentStat(a[0], "atk", 5);
      eq(dbJson(), before); var acheronBefore = JSON.parse(before).filter(function (x) { return x.id === "hsr.acheron"; })[0]; eq(base.CharacterDB.get("hsr.acheron").baseStats.atk, acheronBefore.baseStats.atk); eq(base.CharacterDB.get("hsr.acheron").baseStats.hp, acheronBefore.baseStats.hp);
    });
    t("27. Multiple matches do not share mutable state", function () {
      var b1 = make(), b2 = make(), a1 = tid(b1, "A"), a2 = tid(b2, "A"); yes(b1.getInfo().matchId !== b2.getInfo().matchId);
      b1.setResource(a1[0], "hp", 7); b1.addEffect(a1[0], { effectId: "e", effectType: "buff", duration: 1 }); b1.setUniqueValue(a1[0], "stacks", "count", 5); b1.setTimelineEntry(a1[0], { currentActionValue: 9 }); b1.appendLog({ eventType: "ACTION_USED" }); b1.markDefeated(a1[1]); b1.setStatus("ready");
      eq(b2.getCharacter(a2[0]).currentHP, 1000); eq(b2.getEffects(a2[0]).length, 0); eq(b2.getUniqueState(a2[0], "stacks").values.count, undefined); eq(b2.getTimelineEntry(a2[0]).currentActionValue, null); eq(b2.getLog().length, 1); eq(b2.getCharacter(a2[1]).defeated, false); eq(b2.getInfo().status, "initializing");
      var custom = make({ matchId: "fixed-id" }); eq(custom.getInfo().matchId, "fixed-id"); yes(has(create({ teams: teams(), matchId: "bad id!" }), "BAD_MATCH_ID"));
    });
    t("28. Existing Phase 2A tests still pass", function () {
      var r = base.DevTests.run(); eq(r.total, 25, "Phase 2A should still run 25 tests"); eq(r.failed, 0, r.results.filter(function (x) { return !x.pass; }).map(function (x) { return x.name; }).join("; "));
    });
    t("29. Dispose releases the state safely", function () {
      var b = make(), a = tid(b, "A")[0]; yes(b.dispose().ok); eq(b.isDisposed(), true); eq(b.getCharacter(a), null); eq(b.getSnapshot(), null); eq(b.getTeams().length, 0); yes(has(b.setResource(a, "hp", 1), "DISPOSED")); yes(has(b.addEffect(a, { effectId: "x", effectType: "buff" }), "DISPOSED")); yes(has(b.appendLog({ eventType: "ACTION_USED" }), "DISPOSED")); yes(b.dispose().ok); eq(b.validate().valid, false);
    });
    t("30. Validator and misc safety (prototype keys, injected DB, custom instance ids)", function () {
      var b = make(), a = tid(b, "A")[0]; yes(b.validate().valid);
      yes(!b.addEffect(a, { effectId: "x", effectType: "buff", metadata: JSON.parse('{"__proto__":{"p":1}}') }).ok, "prototype keys must be rejected"); eq({}.p, undefined);
      yes(!create({ teams: [{ characters: [{ characterId: "hsr.acheron", instanceId: "constructor" }] }, { characters: ["hsr.firefly"] }] }).ok, "reserved key as instance id");
      var tiny = { get: function (id) { return id === "x.y" ? Object.assign(base.CharacterDB.get("hsr.acheron"), { id: "x.y" }) : null; }, has: function (id) { return id === "x.y"; } };
      var r = create({ characterDB: tiny, teams: [{ characters: ["x.y"] }, { characters: ["x.y"] }] }); yes(r.ok, r.error); eq(r.battle.getCharacters().length, 2); eq(create({ characterDB: {}, teams: teams() }).errors[0].code, "NO_CHARACTER_DB");
      var solo = create({ minTeams: 1, mode: "boss_raid", teams: [{ characters: ["hsr.acheron"] }] }); yes(solo.ok, solo.error);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 2B diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAllTests() {
    var a = base.DevTests.run(), b = runBattleStateTests();
    return { passed: a.passed + b.passed, failed: a.failed + b.failed, total: a.total + b.total, phase2A: a, phase2B: b };
  }

  /* ============================== 9. NAMESPACE EXPORT ==============================
     The Phase 2A namespace object is frozen, so it is re-published as a new frozen object that carries
     every original member unchanged plus BattleState and the extended DevTests (run = Phase 2A, as before). */
  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "2B.1";
  ns.BattleState = BattleState;
  ns.DevTests = Object.freeze({ run: base.DevTests.run, runBattleState: runBattleStateTests, runAll: runAllTests });
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: leave Phase 2A untouched */ }
})(window);
