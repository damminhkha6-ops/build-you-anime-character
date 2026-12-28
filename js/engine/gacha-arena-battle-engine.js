
/* =====================================================================================
   GACHA ARENA — PHASE 2C + 2D: BATTLE ENGINE (foundation + advanced combat mechanics)
   -------------------------------------------------------------------------------------
   Extends the namespace with  GachaArena.BattleEngine  (no new globals).
   Scope  : deterministic core execution on top of an existing BattleState controller —
            start a battle, speed-based next-actor selection, validate + execute one action
            (Basic Attack / Skill / Ultimate, damage only), shield-then-HP damage, defeat
            detection, battle-log events, elimination victory, result + finished status.
   Phase 2D (same engine, same API, no second engine) adds, all through the public BattleState API:
            * status effects (ATK / DEF / SPD / crit rate / crit dmg / damage dealt / damage received / healing received),
              stacking modes none|refresh|stack|replace|independent, durations counted in the TARGET'S OWN turns
              (an effect put on the acting unit during its own turn does not lose a turn immediately). currentStats =
              baseline + net effect delta (kept in statModifiers) — baseStats are never written and expiry restores exactly.
            * healing (flat / % of target max HP / caster-stat scaling, team healing, healing-received modifier, never above max HP)
              and revival (configurable HP %, maxRevives respected, at most once per operation, cleared effects, fresh timeline entry).
            * resource recovery: gainResource / drainResource, plus opt-in automatic rules (attack, being hit, kill, heal) via
              attach(battle, { resourceRules: "standard" | {...} }); default "none" keeps Phase 2C behaviour. Each reward is paid once per operation.
            * crowd control: stun, freeze (no actions), silence (no skill/ultimate), skill_lock, ultimate_lock, damage over time
              (ticks at the START of the affected unit's regular turn), damage_immunity, status_immunity. A disabled actor's turn is
              ended with skipTurn().
            * timeline: advanceAction / delayAction (% of base action value; aimed at the acting unit they are queued until its action
              value resets), SPD changes keep the remaining distance, grantExtraAction (extra turns: no AV reset, no ticking, capped chains).
            * passive trigger foundation: on(event, handler, opts) for 14 events (see TRIGGER_EVENTS). Events are queued and delivered
              breadth-first; a handler can never re-enter itself (provenance chain), plus depth and per-operation budget limits.
            * skill data: effects of type heal, buff, debuff, energy_mod, sp_mod, advance_forward, action_delay, revive now execute;
              targetTypes single_ally, all_allies, self, dead_ally were added. Unsupported effect types are still reported in skippedEffects.
   Phase 3C (same engine, no second engine): SUMMON SUPPORT. Summons stored in BattleState (addSummon) take part in the SAME speed-based
            timeline: a summon whose type has a registered handler (registerSummonHandler) is scheduled by its own timelineState (SPD / action value),
            and when its turn comes startTurn() resolves it automatically (before handing the turn to the next CHARACTER) through the handler.
            Summons never take a team slot, are never targets, never block victory, spend no SP and give no Energy. They cannot act while their owner
            is defeated or action-disabled (stun / freeze), and they are retired (status "expired") when the battle finishes.
            Handlers receive a small tool kit (enemies / pickRandomEnemy / hit / flush / log): every hit goes through the normal damage pipeline
            (owner's ATK, crit, DEF, damage modifiers, shield, defeat handling, triggers) and the engine's RNG.
   NOT here: UI, Ban & Pick, Firebase, PvP/PvE, AI, character-specific passives and unique mechanics (Step 3),
            transform / follow-up / counter / shield-creation effects, elemental/break/penetration maths,
            chance-based status application, Energy-regeneration-rate stats.
   Rules  : * Every state change goes through the public BattleState API (never internal objects).
              Character definitions are only READ from the Character Database.
            * Every call returns { ok:true, ... } or { ok:false, errors:[{code,field,message,text}], error }.
              Nothing throws on bad input. A failed action leaves the state byte-identical:
              validation happens before any mutation, and if a mutation fails midway the engine
              rolls back with battle.restoreSnapshot().
            * No timers, no DOM, no network, nothing runs at page load except registering this module.
   Formulas (all isolated in the Damage / Timeline objects so they can be replaced later):
     Damage   base       = attacker.ATK × ability multiplier
              crit       : critRate is a PERCENT (50 = 50 %). A hit crits when rng()×100 < critRate.
                           critDmg is BONUS percent points (default 100 = +100 %), so the crit multiplier
                           is TOTAL = 1 + critDmg/100 (50 → ×1.5, 100 → ×2). It is applied exactly once.
              mitigation = damage × 100 / (100 + defender.DEF)
              final      = max(0, value) rounded to an integer (Damage.calculate({round:false}) skips rounding)
     Timeline Action Value (AV) = 10000 / speed. startTurn() picks the entry with the lowest AV, subtracts
              that AV from every eligible entry, and after the action the actor's AV resets to 10000/speed.
              Tie-break (stable, total order): lower AV → higher speed → lower timeline position → instanceId.
   Ability data: skill.effects[type "damage"].value is read as a multiplier of ATK:
              number 1.5 = 150 % · { scaling:{ stat:"atk", ratio:1.5 } } · { kind:"percent", amount:150 }.
              A skill/ultimate whose multiplier is missing (null) is rejected (INCOMPLETE_SKILL_DATA) — nothing
              is invented. Only for the BASIC attack a missing multiplier falls back to the engine option
              basicAttackMultiplier (default 1.0), reported as multiplierSource "engine_default".
   Supported targetType: "single_enemy" / "single_ally" / "dead_ally" (need targetId), "all_enemies" / "all_allies" / "self".
              At most one damage effect per skill (a skill may also have none, e.g. a heal); unsupported effect types are not
              executed and are reported in result.skippedEffects.
   Turns  : startTurn() begins a turn (turnNumber +1, currentActorId set); executeAction() performs the action
              (actionNumber +1) and ends the turn. Costs: skill.spCost from the actor's OWN SP, skill.energyCost
              (ultimates fall back to the character's ultimateEnergyCost) from the actor's OWN energy.
              skill.cooldown N: unusable for the actor's next N turns.
   Log    : existing types MATCH_STARTED, TURN_STARTED, ACTION_USED, DAMAGE_DEALT, CHARACTER_DEFEATED,
              MATCH_FINISHED + two engine-defined types accepted by the existing log API:
              CRITICAL_HIT and SHIELD_ABSORBED (BattleState.LOG_EVENT_TYPES is untouched).
   Sections: 1 Utilities · 2 Constants · 3 Damage · 4 Timeline · 5 RNG · 6 Engine · 7 Public module ·
             8 Developer tests · 9 Namespace export
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CharacterDB || !base.BattleState || !base.DevTests || base.BattleEngine) return; /* Phase 2A/2B missing, or already extended */

  /* ============================== 1. UTILITIES ============================== */
  function isPlain(v) { if (v === null || typeof v !== "object") return false; var p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
  function oneOf(list, v) { return list.indexOf(v) !== -1; }
  function round6(x) { return Math.round(x * 1e6) / 1e6; }
  function cut(s) { s = String(s); return s.length > 480 ? s.slice(0, 480) : s; }
  function mkIssue(code, field, message) { return { code: code, field: field, message: message, text: field + ": " + message }; }
  function fail(code, field, message) { var i = mkIssue(code, field, message); return { ok: false, errors: [i], error: i.text }; }
  function failMany(issues) { return { ok: false, errors: issues, error: issues.length ? issues[0].text : "unknown error" }; }

  /* ============================== 2. CONSTANTS ============================== */
  var AV_CONSTANT = 10000;
  var ACTION_TYPES = ["basic", "skill", "ultimate"];              /* = Schema skill types that can be executed */
  var ENEMY_TARGETS = ["single_enemy", "all_enemies"];
  var SUPPORTED_TARGETS = ["single_enemy", "all_enemies", "single_ally", "all_allies", "self", "dead_ally"];
  var SUPPORTED_EFFECT_TYPES = ["damage", "heal", "buff", "debuff", "energy_mod", "sp_mod", "advance_forward", "action_delay", "revive"];
  var ENGINE_EVENT_TYPES = ["SUPER_BREAK", "CRITICAL_HIT", "SHIELD_ABSORBED", "RM_BREAK_EN",                                   /* Phase 2C */
    "EFFECT_EXPIRED", "EFFECT_REMOVED", "EFFECT_BLOCKED", "TURN_SKIPPED", "RESOURCE_GAINED", "RESOURCE_DRAINED",   /* Phase 2D */
    "TIMELINE_ADVANCED", "TIMELINE_DELAYED", "EXTRA_ACTION_GRANTED", "TRIGGER_SUPPRESSED", "TRIGGER_ERROR",
    "SUMMON_CREATED", "SUMMON_ATTACK", "SUMMON_ACTION_SKIPPED", "SUMMON_HIT_COUNT_CHANGED", "SUMMON_RESET", "SUMMON_DEACTIVATED", "SUMMON_REACTIVATED", "SUMMON_EXPIRED"]; /* Phase 3C */
  var SUMMON_TURN_CAP = 256;          /* hard stop for summon turns resolved inside one startTurn() call */
  var SUMMON_TYPE_RE = /^[a-z][a-z0-9_]{1,47}$/;
  var DEFAULTS = Object.freeze({ basicAttackMultiplier: 1 });
  /* Loop guards (all overridable through attach(battle, { limits })). */
  var LIMITS = Object.freeze({ maxExtraChain: 2, maxPendingExtraTurns: 3, maxTriggerDepth: 3, maxTriggersPerWindow: 64 });
  var MIN_SPEED = 1;
  var STAT_LIST = ["atk", "def", "spd", "critRate", "critDmg"];
  var BATTLE_METHODS = ["getInfo", "getStatus", "setStatus", "setTurnInfo", "getTeam", "getTeams", "getCharacter", "getCharacters", "getActiveCharacters",
    "setTeamStatus", "setResource", "adjustResource", "markDefeated", "setCooldown", "getTimeline", "getTimelineEntry", "setTimelineEntry",
    "appendLog", "getLog", "setResult", "getResult", "getSnapshot", "restoreSnapshot", "validate", "isDisposed",
    /* Phase 2D additionally uses: */
    "addEffect", "removeEffect", "updateEffect", "findEffect", "getEffects", "setCurrentStat", "setStatModifier", "markAlive", "resetTimelineEntry",
    "addTimelineModifier", "clearTimelineModifiers", "updateReviveState", "getReviveState"];

  /* ---- Trigger events (Phase 2D). subject = whose side the event "belongs to" by default (used by the relation filter). ---- */
  var EVENT_DEFS = Object.freeze({
    BATTLE_START: { subject: null }, TURN_START: { subject: "source" }, TURN_END: { subject: "source" },
    BEFORE_ATTACK: { subject: "source" }, AFTER_ATTACK: { subject: "source" },
    AFTER_DEAL_DAMAGE: { subject: "source" }, AFTER_RECEIVE_DAMAGE: { subject: "target" }, AFTER_CRITICAL_HIT: { subject: "source" },
    AFTER_HEAL: { subject: "source" }, AFTER_DEFEAT_ENEMY: { subject: "source" }, AFTER_ALLY_DEFEAT: { subject: "target" },
    AFTER_REVIVE: { subject: "target" }, AFTER_SKILL: { subject: "source" }, AFTER_ULTIMATE: { subject: "source" }, SP_SPENT: { subject: "source" }
  });
  var TRIGGER_EVENTS = Object.freeze(Object.keys(EVENT_DEFS));

  /* ---- Resource-gain rules. Default is "none" so Phase 2C behaviour is unchanged; "standard" is an opt-in preset. ---- */
  var RESOURCE_PRESETS = Object.freeze({
    none: { onAction: {}, onDamaged: {}, onDefeatEnemy: {}, onHeal: {} },
    standard: { onAction: { basic: { sp: 1, energy: 20 }, skill: { energy: 30 }, ultimate: { energy: 5 } },
                onDamaged: { energy: 10 }, onDefeatEnemy: { energy: 10 }, onHeal: { energy: 5 } }
  });

  /* ---- Status-effect catalogue ---- */
  var STAT_KINDS = Object.freeze({ atk: "atk", def: "def", spd: "spd", crit_rate: "critRate", crit_dmg: "critDmg" });
  var MULTIPLIER_KINDS = ["damage_dealt", "damage_received", "healing_received"];
  var CONTROL_KINDS = Object.freeze({
    stun: { blocks: ["basic", "skill", "ultimate"] }, freeze: { blocks: ["basic", "skill", "ultimate"] },
    silence: { blocks: ["skill", "ultimate"] }, skill_lock: { blocks: ["skill"] }, ultimate_lock: { blocks: ["ultimate"] } });
  var IMMUNITY_KINDS = ["damage_immunity", "status_immunity"];
  var DOT_KIND = "damage_over_time";
  var EFFECT_KINDS = Object.freeze(Object.keys(STAT_KINDS).concat(MULTIPLIER_KINDS, Object.keys(CONTROL_KINDS), IMMUNITY_KINDS, [DOT_KIND]));
  var STACK_MODES = ["none", "refresh", "stack", "replace", "independent"];
  var EFFECT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,63}$/;
  var RESERVED_META = ["kind", "category", "positive", "appliedTurn", "appliedAction", "skipTickTurn"];

  function kindCategory(k) {
    if (STAT_KINDS[k]) return "stat";
    if (oneOf(MULTIPLIER_KINDS, k)) return "multiplier";
    if (CONTROL_KINDS[k]) return "control";
    if (oneOf(IMMUNITY_KINDS, k)) return "immunity";
    if (k === DOT_KIND) return "dot";
    return null;
  }
  function jsonCopy(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return undefined; } }

  /* Pure helpers over STORED effects (as kept in BattleState.statusEffects). Never touch state. */
  var Effects = Object.freeze({
    KINDS: EFFECT_KINDS, STAT_KINDS: STAT_KINDS, MULTIPLIER_KINDS: MULTIPLIER_KINDS, CONTROL_KINDS: Object.keys(CONTROL_KINDS), IMMUNITY_KINDS: IMMUNITY_KINDS,
    DOT_KIND: DOT_KIND, STACK_MODES: STACK_MODES,
    category: kindCategory,
    /* Validates a spec (without target/source) and returns { ok, def } with the exact data to store. */
    build: function (spec) {
      if (!isPlain(spec)) return fail("BAD_EFFECT_SPEC", "effect", "must be an object");
      var kind = spec.kind;
      if (!oneOf(EFFECT_KINDS, kind)) return fail("UNKNOWN_EFFECT_KIND", "kind", "must be one of " + EFFECT_KINDS.join(", ") + " (got " + String(kind) + ")");
      var cat = kindCategory(kind), d = spec.duration, perm = d === "permanent" || d === null;
      if (!perm && !(isInt(d) && d >= 1)) return fail("BAD_DURATION", "duration", "required: an integer >= 1 (the target's own turns) or 'permanent' (got " + String(d) + ")");
      var value, positive, effectType;
      if (cat === "stat" || cat === "multiplier") {
        if (!isNum(spec.amount) || spec.amount === 0) return fail("BAD_AMOUNT", "amount", "must be a finite, non-zero number (got " + String(spec.amount) + ")");
        var crit = kind === "crit_rate" || kind === "crit_dmg";
        var mode = spec.mode == null ? (crit ? "flat" : "percent") : spec.mode;
        if (!oneOf(["percent", "flat"], mode)) return fail("BAD_MODE", "mode", "must be 'percent' or 'flat'");
        if (crit && mode !== "flat") return fail("BAD_MODE", "mode", "'" + kind + "' is expressed in percentage points: use mode 'flat'");
        if (cat === "multiplier" && mode !== "percent") return fail("BAD_MODE", "mode", "'" + kind + "' only supports 'percent'");
        value = { kind: kind, mode: mode, amount: spec.amount };
        positive = kind === "damage_received" ? spec.amount < 0 : spec.amount > 0;
      } else if (cat === "dot") {
        var ratio = spec.atkRatio == null ? 0 : spec.atkRatio, flat = spec.flat == null ? 0 : spec.flat;
        if (!isNum(ratio) || ratio < 0 || !isNum(flat) || flat < 0 || ratio + flat <= 0) return fail("BAD_AMOUNT", "atkRatio", "damage over time needs atkRatio >= 0 and/or flat >= 0 with a positive total");
        if (spec.atkSnapshot != null && (!isNum(spec.atkSnapshot) || spec.atkSnapshot < 0)) return fail("BAD_AMOUNT", "atkSnapshot", "must be a number >= 0");
        value = { kind: DOT_KIND, atkRatio: ratio, flat: flat, atkSnapshot: spec.atkSnapshot == null ? null : spec.atkSnapshot };
        positive = false;
      } else { value = { kind: kind }; positive = cat === "immunity"; }
      if (spec.positive != null) {
        if (typeof spec.positive !== "boolean") return fail("BAD_POSITIVE", "positive", "must be a boolean");
        if ((cat === "control" || cat === "dot" || cat === "immunity") && spec.positive !== positive) return fail("BAD_POSITIVE", "positive", "'" + kind + "' is always " + (positive ? "positive" : "negative"));
        positive = spec.positive;
      }
      var effectId = spec.effectId;
      if (effectId == null) effectId = (cat === "stat" || cat === "multiplier") ? kind + (spec.amount > 0 ? "_up" : "_down") : (cat === "dot" ? "dot" : kind);
      if (typeof effectId !== "string" || !EFFECT_ID_RE.test(effectId)) return fail("BAD_EFFECT_ID", "effectId", "letters/digits/_.:- only (max 64)");
      var behavior = spec.stackBehavior == null ? "refresh" : spec.stackBehavior;
      if (!oneOf(STACK_MODES, behavior)) return fail("BAD_STACK", "stackBehavior", "must be one of " + STACK_MODES.join(", "));
      var maxStacks = spec.maxStacks == null ? 1 : spec.maxStacks;
      if (!isInt(maxStacks) || maxStacks < 1) return fail("BAD_STACK", "maxStacks", "must be an integer >= 1");
      var meta = {};
      if (spec.metadata != null) {
        var mc = isPlain(spec.metadata) ? jsonCopy(spec.metadata) : undefined;
        if (!isPlain(mc)) return fail("BAD_METADATA", "metadata", "must be a plain JSON object");
        Object.keys(mc).forEach(function (k) { if (!oneOf(RESERVED_META, k)) meta[k] = mc[k]; });
      }
      meta.kind = kind; meta.category = cat; meta.positive = positive;
      effectType = cat === "control" ? "crowd_control" : cat === "dot" ? "damage_over_time" : positive ? "buff" : "debuff";
      return { ok: true, def: { effectId: effectId, effectType: effectType, kind: kind, category: cat, positive: positive, value: value,
        duration: perm ? "permanent" : d, remainingTurns: perm ? null : d, stackBehavior: behavior, maxStacks: maxStacks, metadata: meta } };
    },
    /* Net change of every currentStats key produced by the given stored effects (percent amounts are % of BASE stats). */
    statDeltas: function (effects, baseStats) {
      var out = { atk: 0, def: 0, spd: 0, critRate: 0, critDmg: 0 };
      (effects || []).forEach(function (e) {
        var v = e && e.value; if (!isPlain(v) || !STAT_KINDS[v.kind] || !isNum(v.amount)) return;
        var key = STAT_KINDS[v.kind], n = isInt(e.stackCount) ? e.stackCount : 1;
        out[key] += (v.mode === "percent" ? (baseStats[key] || 0) * v.amount / 100 : v.amount) * n;
      });
      STAT_LIST.forEach(function (k) { out[k] = round6(out[k]); });
      return out;
    },
    /* Sum (in percentage points) of damage_dealt / damage_received / healing_received effects. */
    multiplierPct: function (effects, kind) {
      var s = 0; (effects || []).forEach(function (e) { var v = e && e.value; if (isPlain(v) && v.kind === kind && isNum(v.amount)) s += v.amount * (isInt(e.stackCount) ? e.stackCount : 1); });
      return round6(s);
    },
    /* Which action types are blocked by crowd control. */
    restrictions: function (effects) {
      var r = { disabled: false, disabledBy: null, blocked: { basic: false, skill: false, ultimate: false }, blockedBy: { basic: null, skill: null, ultimate: null }, kinds: [] };
      (effects || []).forEach(function (e) {
        if (!e || e.effectType !== "crowd_control" || !isPlain(e.value)) return;
        var def = CONTROL_KINDS[e.value.kind]; if (!def) return;
        r.kinds.push(e.value.kind);
        def.blocks.forEach(function (t) { if (!r.blocked[t]) { r.blocked[t] = true; r.blockedBy[t] = e.value.kind; } });
      });
      r.disabled = r.blocked.basic; r.disabledBy = r.blockedBy.basic;
      return r;
    },
    hasKind: function (effects, kind) { return (effects || []).some(function (e) { return e && isPlain(e.value) && e.value.kind === kind; }); }
  });

  /* ============================== 3. DAMAGE PIPELINE (pure) ============================== */
  var Damage = Object.freeze({
    DEF_CONSTANT: 100,
    /* critDmg = bonus percent points → TOTAL multiplier. 50 → 1.5, 100 → 2.0. */
    critMultiplier: function (critDmg) { return 1 + (isNum(critDmg) && critDmg > 0 ? critDmg : 0) / 100; },
    /* One RNG draw per hit. Crit when roll×100 < critRate (critRate 0 never crits, 100 always). */
    rollCrit: function (critRate, rng) {
      if (!isNum(critRate)) return fail("BAD_STAT", "critRate", "must be a finite number (got " + String(critRate) + ")");
      var roll;
      try { roll = rng(); } catch (ex) { return fail("RNG_ERROR", "rng", "the random number generator threw: " + String(ex && ex.message || ex)); }
      if (!isNum(roll) || roll < 0 || roll >= 1) return fail("RNG_ERROR", "rng", "must return a number in [0, 1) (got " + String(roll) + ")");
      return { ok: true, roll: roll, isCrit: roll * 100 < critRate };
    },
    /* calculate({ atk, def, multiplier, isCrit?, critDmg?, round? }) → { ok, baseDamage, isCrit, critMultiplier, afterCrit, afterDefense, damage } */
    calculate: function (p) {
      if (!isPlain(p)) return fail("BAD_INPUT", "input", "must be an object { atk, def, multiplier, isCrit?, critDmg?, round? }");
      var bad = [], isCrit = p.isCrit === true;
      ["atk", "def", "multiplier"].forEach(function (k) { if (!isNum(p[k])) bad.push(mkIssue("BAD_INPUT", k, "must be a finite number (got " + String(p[k]) + ")")); });
      if (isCrit && !isNum(p.critDmg)) bad.push(mkIssue("BAD_INPUT", "critDmg", "must be a finite number when isCrit is true"));
      ["dealtPct", "receivedPct"].forEach(function (k) { if (p[k] != null && !isNum(p[k])) bad.push(mkIssue("BAD_INPUT", k, "must be a finite number when given (got " + String(p[k]) + ")")); });
      if (isNum(p.def) && p.def <= -Damage.DEF_CONSTANT) bad.push(mkIssue("BAD_INPUT", "def", "must be greater than -" + Damage.DEF_CONSTANT));
      if (bad.length) return failMany(bad);
      var baseDamage = p.atk * p.multiplier;
      var cm = isCrit ? Damage.critMultiplier(p.critDmg) : 1;
      var afterCrit = baseDamage * cm;
      var afterDefense = afterCrit * Damage.DEF_CONSTANT / (Damage.DEF_CONSTANT + p.def);
      /* Phase 2D: damage dealt / damage received modifiers (percentage points, from status effects) apply after defense. */
      var dealtF = isNum(p.dealtPct) ? Math.max(0, 1 + p.dealtPct / 100) : 1, recvF = isNum(p.receivedPct) ? Math.max(0, 1 + p.receivedPct / 100) : 1;
      var afterModifiers = afterDefense * dealtF * recvF;
      var clamped = afterModifiers > 0 ? afterModifiers : 0;
      return { ok: true, baseDamage: baseDamage, isCrit: isCrit, critMultiplier: cm, afterCrit: afterCrit, afterDefense: afterDefense, afterModifiers: afterModifiers,
               damage: p.round === false ? clamped : Math.round(clamped) };
    }
  });

  /* ============================== 4. TIMELINE CALCULATION (pure — never touches state) ============================== */
  var Timeline = Object.freeze({
    AV_CONSTANT: AV_CONSTANT,
    baseActionValue: function (speed) { return isNum(speed) && speed > 0 ? round6(AV_CONSTANT / speed) : null; },
    /* entries need { characterInstanceId, currentActionValue, speed, position } */
    compare: function (a, b) {
      if (a.currentActionValue !== b.currentActionValue) return a.currentActionValue < b.currentActionValue ? -1 : 1;
      if (a.speed !== b.speed) return a.speed > b.speed ? -1 : 1;
      var pa = isInt(a.position) ? a.position : Infinity, pb = isInt(b.position) ? b.position : Infinity;
      if (pa !== pb) return pa < pb ? -1 : 1;
      return a.characterInstanceId < b.characterInstanceId ? -1 : a.characterInstanceId > b.characterInstanceId ? 1 : 0;
    },
    sort: function (entries) { return entries.slice().sort(Timeline.compare); },
    /* Who acts next, and the new AV of every entry once that actor's AV has elapsed. */
    planNext: function (entries) {
      if (!Array.isArray(entries) || !entries.length) return fail("NO_ELIGIBLE_ACTOR", "timeline", "no active, living character is available to act");
      for (var i = 0; i < entries.length; i++)
        if (!isNum(entries[i].currentActionValue) || !isNum(entries[i].speed)) return fail("TIMELINE_NOT_INITIALIZED", "timeline", "entry '" + entries[i].characterInstanceId + "' has no action value (start the battle first)");
      var actor = Timeline.sort(entries)[0], elapsed = actor.currentActionValue;
      return { ok: true, actorId: actor.characterInstanceId, elapsed: elapsed,
               updates: entries.map(function (e) { return { characterInstanceId: e.characterInstanceId, currentActionValue: round6(Math.max(0, e.currentActionValue - elapsed)) }; }) };
    },
    afterAction: function (speed) { var b = Timeline.baseActionValue(speed); return b === null ? null : { speed: speed, baseActionValue: b, currentActionValue: b }; }
  });

  /* ============================== 5. RANDOM NUMBERS ============================== */
  function defaultRng() { return Math.random(); } /* the ONLY use of Math.random in the engine */
  /* createSeededRng(seed: finite number | non-empty string) → { ok, rng } — mulberry32, reproducible. */
  function createSeededRng(seed) {
    var a;
    if (isNum(seed)) a = Math.floor(seed) >>> 0;
    else if (isStr(seed)) { a = 2166136261; for (var i = 0; i < seed.length; i++) { a ^= seed.charCodeAt(i); a = Math.imul(a, 16777619) >>> 0; } }
    else return fail("BAD_SEED", "seed", "must be a finite number or a non-empty string");
    return { ok: true, rng: function () {
      a = (a + 0x6D2B79F5) >>> 0; var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    } };
  }

  /* ============================== 6. ENGINE ============================== */
  function resolveMultiplier(v) {
    if (v === null || v === undefined) return { missing: true };
    var m;
    if (isNum(v)) m = v;
    else if (isPlain(v) && isPlain(v.scaling)) {
      if (v.scaling.stat !== "atk") return { err: fail("UNSUPPORTED_SCALING", "effect.value.scaling.stat", "only 'atk' scaling is supported in Phase 2C (got '" + String(v.scaling.stat) + "')") };
      m = v.scaling.ratio;
    } else if (isPlain(v) && v.kind === "percent" && isNum(v.amount)) m = v.amount / 100;
    else return { err: fail("UNSUPPORTED_VALUE", "effect.value", "supported: a number, { scaling:{stat:'atk',ratio} } or { kind:'percent', amount } (flat damage is not supported yet)") };
    if (!isNum(m) || m < 0) return { err: fail("INVALID_MULTIPLIER", "effect.value", "the ability multiplier must be a finite number >= 0 (got " + String(m) + ")") };
    return { multiplier: m };
  }

  /* ---- Phase 2D value parsers (pure) ---- */
  /* heal value: number = flat HP · { kind:"flat"|"percent", amount } (percent of the TARGET's max HP) · { scaling:{ stat:"atk"|"def"|"spd"|"maxHp", ratio } } (caster stat × ratio) */
  var HEAL_STATS = ["atk", "def", "spd", "maxHp"];
  function parseHealValue(v) {
    var h = { flat: 0, pct: 0, ratio: 0, stat: null };
    if (v === null || v === undefined) return { missing: true };
    if (isNum(v)) { if (v < 0) return { err: fail("INVALID_HEAL", "effect.value", "heal amount must be >= 0") }; h.flat = v; return { heal: h }; }
    if (isPlain(v) && isPlain(v.scaling)) {
      if (!oneOf(HEAL_STATS, v.scaling.stat) || !isNum(v.scaling.ratio) || v.scaling.ratio < 0) return { err: fail("UNSUPPORTED_SCALING", "effect.value.scaling", "supported: { stat: " + HEAL_STATS.join("|") + ", ratio >= 0 } (got " + JSON.stringify(v.scaling) + ")") };
      h.stat = v.scaling.stat; h.ratio = v.scaling.ratio; return { heal: h };
    }
    if (isPlain(v) && isNum(v.amount) && v.amount >= 0 && (v.kind === "flat" || v.kind === "percent")) { if (v.kind === "flat") h.flat = v.amount; else h.pct = v.amount; return { heal: h }; }
    return { err: fail("UNSUPPORTED_VALUE", "effect.value", "heal value: a number (flat HP), { kind:'flat'|'percent', amount } (percent of the target's max HP) or { scaling:{ stat, ratio } }") };
  }
  function healRaw(src, t, h) {
    var s = 0; if (h.stat && src) s = h.stat === "maxHp" ? src.maxHP : src.currentStats[h.stat];
    return h.flat + t.maxHP * h.pct / 100 + s * h.ratio;
  }
  /* public heal({ amount?, percentMaxHp?, scaling? }) → same internal shape (amounts are summed) */
  function healFromSpec(spec, needsSource) {
    var h = { flat: 0, pct: 0, ratio: 0, stat: null }, any = false;
    if (spec.amount != null) { if (!isNum(spec.amount) || spec.amount < 0) return { err: fail("INVALID_HEAL", "amount", "must be a number >= 0") }; h.flat = spec.amount; any = true; }
    if (spec.percentMaxHp != null) { if (!isNum(spec.percentMaxHp) || spec.percentMaxHp < 0) return { err: fail("INVALID_HEAL", "percentMaxHp", "must be a number >= 0 (percent of the target's max HP)") }; h.pct = spec.percentMaxHp; any = true; }
    if (spec.scaling != null) {
      if (!isPlain(spec.scaling) || !oneOf(HEAL_STATS, spec.scaling.stat) || !isNum(spec.scaling.ratio) || spec.scaling.ratio < 0) return { err: fail("INVALID_HEAL", "scaling", "must be { stat: " + HEAL_STATS.join("|") + ", ratio >= 0 }") };
      if (!needsSource) return { err: fail("MISSING_SOURCE", "sourceId", "caster-based healing needs a sourceId") };
      h.stat = spec.scaling.stat; h.ratio = spec.scaling.ratio; any = true;
    }
    if (!any) return { err: fail("INVALID_HEAL", "amount", "give at least one of amount, percentMaxHp or scaling") };
    return { heal: h };
  }
  function normalizeRules(r) {
    if (r === null || r === undefined) r = "none";
    if (typeof r === "string") { if (!Object.prototype.hasOwnProperty.call(RESOURCE_PRESETS, r)) return fail("BAD_OPTIONS", "resourceRules", "unknown preset '" + r + "' (known: " + Object.keys(RESOURCE_PRESETS).join(", ") + ")"); r = RESOURCE_PRESETS[r]; }
    if (!isPlain(r)) return fail("BAD_OPTIONS", "resourceRules", "must be a preset name or { onAction, onDamaged, onDefeatEnemy, onHeal }");
    var errs = [];
    function pair(src, path) {
      var o = { sp: 0, energy: 0 }; if (src == null) return o;
      if (!isPlain(src)) { errs.push(mkIssue("BAD_OPTIONS", "resourceRules." + path, "must be { sp?, energy? }")); return o; }
      ["sp", "energy"].forEach(function (k) { var v = src[k] == null ? 0 : src[k]; if (!isNum(v) || v < 0) errs.push(mkIssue("BAD_OPTIONS", "resourceRules." + path + "." + k, "must be a number >= 0")); else o[k] = v; });
      return o;
    }
    var oa = isPlain(r.onAction) ? r.onAction : {};
    var out = { onAction: { basic: pair(oa.basic, "onAction.basic"), skill: pair(oa.skill, "onAction.skill"), ultimate: pair(oa.ultimate, "onAction.ultimate") },
                onDamaged: pair(r.onDamaged, "onDamaged"), onDefeatEnemy: pair(r.onDefeatEnemy, "onDefeatEnemy"), onHeal: pair(r.onHeal, "onHeal") };
    return errs.length ? failMany(errs) : { ok: true, rules: out };
  }

  function attach(battle, options) {
    try {
      if (!battle || typeof battle !== "object") return fail("BAD_BATTLE", "battle", "a BattleState controller (from BattleState.create/restore) is required");
      var missing = BATTLE_METHODS.filter(function (m) { return typeof battle[m] !== "function"; });
      if (missing.length) return fail("BAD_BATTLE", "battle", "not a BattleState controller (missing: " + missing.join(", ") + ")");
      if (battle.isDisposed()) return fail("DISPOSED", "battle", "this battle state has been disposed");
      options = options == null ? {} : options;
      if (!isPlain(options)) return fail("BAD_OPTIONS", "options", "must be an object { rng?, characterDB?, basicAttackMultiplier?, resourceRules?, limits? }");
      var rng = options.rng == null ? defaultRng : options.rng;
      if (typeof rng !== "function") return fail("BAD_RNG", "rng", "must be a function returning a number in [0, 1)");
      var db = options.characterDB || base.CharacterDB;
      if (!db || typeof db.get !== "function") return fail("NO_CHARACTER_DB", "characterDB", "a Character Database with get() is required");
      var basicMult = options.basicAttackMultiplier == null ? DEFAULTS.basicAttackMultiplier : options.basicAttackMultiplier;
      if (!isNum(basicMult) || basicMult < 0) return fail("BAD_OPTIONS", "basicAttackMultiplier", "must be a finite number >= 0");
      var nr = normalizeRules(options.resourceRules); if (!nr.ok) return nr;
      var limits = Object.assign({}, LIMITS);
      if (options.limits != null) {
        if (!isPlain(options.limits)) return fail("BAD_OPTIONS", "limits", "must be an object");
        var bad = null;
        Object.keys(options.limits).forEach(function (k) {
          if (!Object.prototype.hasOwnProperty.call(LIMITS, k)) bad = bad || fail("BAD_OPTIONS", "limits." + k, "unknown limit (known: " + Object.keys(LIMITS).join(", ") + ")");
          else if (!isInt(options.limits[k]) || options.limits[k] < 0) bad = bad || fail("BAD_OPTIONS", "limits." + k, "must be an integer >= 0");
          else limits[k] = options.limits[k];
        });
        if (bad) return bad;
      }
      var v = battle.validate();
      if (!v || v.valid !== true) {
        var errs = v && Array.isArray(v.errors) ? v.errors.slice(0, 20) : [];
        var head = mkIssue("INVALID_BATTLE_STATE", "battle", "the battle state failed validation" + (errs.length ? " — first problem: " + (errs[0].text || errs[0].message) : ""));
        return failMany([head].concat(errs));
      }
      return { ok: true, engine: createEngine(battle, db, rng, basicMult, { rules: nr.rules, limits: Object.freeze(limits) }) };
    } catch (ex) { return fail("INTERNAL_ERROR", "(attach)", String(ex && ex.message || ex)); }
  }

  function createEngine(battle, db, rng, basicMult, cfg) {
    var handlers = [], handlerSeq = 0, win = null, facade = null, rules = cfg.rules, limits = cfg.limits;
    var gates = []; /* Phase 3A: ability gates (see registerAbilityGate) */

    /* A rejected BattleState update aborts the surrounding transaction (and rolls it back). */
    function M(r) { if (!r || r.ok !== true) { var ex = new Error("battle state rejected an engine update: " + (r && r.error || "no result")); ex.engineResult = r; throw ex; } return r; }
    function bail(r) { var ex = new Error(r && r.error || "engine operation failed"); ex.engineResult = r; throw ex; }
    function gone() { return battle.isDisposed() ? fail("DISPOSED", "battle", "this battle state has been disposed") : null; }
    function running() {
      var st = battle.getStatus();
      return st === "in_progress" ? null : fail("BATTLE_NOT_IN_PROGRESS", "status", "the battle is '" + String(st) + "'; it must be in_progress (call start() first)");
    }
    function newWindow() { return { queue: [], depth: 0, chain: [], flushing: false, invocations: 0, rewards: {}, revived: {}, suppressed: {}, defeated: false }; }
    /* snapshot → run → on failure after the first mutation, restore the snapshot.
       Re-entrant: operations started from a trigger handler run as nested transactions inside the same "window"
       (one window = one top-level public call; it owns the event queue, trigger budget and reward ledger). */
    function transact(fn) {
      var snap = battle.getSnapshot();
      if (!snap) return fail("DISPOSED", "battle", "this battle state has been disposed");
      var owner = win === null, nested = null;
      if (owner) win = newWindow();
      else nested = { q: win.queue.length, rewards: JSON.stringify(win.rewards), revived: JSON.stringify(win.revived), inv: win.invocations, def: win.defeated };
      try {
        var ctx = { touched: false }, res;
        try { res = fn(ctx); }
        catch (ex) { res = (ex && ex.engineResult && ex.engineResult.ok === false && Array.isArray(ex.engineResult.errors)) ? ex.engineResult : fail("INTERNAL_ERROR", "(engine)", String(ex && ex.message || ex)); }
        if (res && res.ok === true) return res;
        if (!res || res.ok !== false || !Array.isArray(res.errors)) res = fail("INTERNAL_ERROR", "(engine)", "the operation produced no result");
        if (nested) { win.queue.length = Math.min(win.queue.length, nested.q); win.rewards = JSON.parse(nested.rewards); win.revived = JSON.parse(nested.revived); win.defeated = nested.def; }
        if (!ctx.touched) return res;
        var rb = battle.restoreSnapshot(snap);
        if (!rb || rb.ok !== true) return failMany(res.errors.concat([mkIssue("ROLLBACK_FAILED", "(engine)", "could not restore the state after a failed update: " + (rb && rb.error || "no result"))]));
        return Object.assign({}, res, { rolledBack: true });
      } finally { if (owner) win = null; }
    }
    function eligibleEntries() {
      var team = {}; battle.getTeams().forEach(function (t) { team[t.teamId] = t.teamStatus; });
      return battle.getTimeline().filter(function (e) {
        if (!e.active) return false;
        var c = battle.getCharacter(e.characterInstanceId);
        return !!c && c.alive && !c.defeated && team[c.teamId] === "active";
      });
    }
    function log(type, source, targets, message, data) {
      return M(battle.appendLog({ eventType: type, sourceInstanceId: source, targetInstanceIds: targets, message: cut(message), data: data }));
    }
    function getC(id) { return typeof id === "string" ? battle.getCharacter(id) : null; }
    function alive(c) { return !!c && c.alive === true && c.defeated === false; }
    function pctOf(c, kind) { return Effects.multiplierPct(c.statusEffects, kind); }
    function factor(pct) { var f = 1 + pct / 100; return f < 0 ? 0 : f; }
    function standingCount() { return battle.getTeams().filter(function (t) { return t.teamStatus === "active" && battle.getActiveCharacters(t.teamId).length > 0; }).length; }

    /* Eliminates empty teams; when fewer than two teams remain, records the result and finishes the match. */
    function settle() {
      var teams = battle.getTeams();
      teams.forEach(function (t) {
        if (t.teamStatus === "active" && battle.getActiveCharacters(t.teamId).length === 0) { M(battle.setTeamStatus(t.teamId, "eliminated")); t.teamStatus = "eliminated"; }
      });
      var standing = teams.filter(function (t) { return t.teamStatus === "active"; });
      if (standing.length >= 2) return { finished: false };
      if (battle.getInfo().currentActorId !== null) M(battle.setTurnInfo({ currentActorId: null }));
      retireSummons("battle_finished");
      var winner = standing.length === 1 ? standing[0].teamId : null, type = winner ? "elimination" : "draw", info = battle.getInfo();
      var losers = winner ? teams.filter(function (t) { return t.teamId !== winner; }).map(function (t) { return t.teamId; }) : [];
      M(battle.setResult({ winnerTeamId: winner, loserTeamIds: losers, resultType: type,
        reason: winner ? "all opposing characters were defeated" : "no team has a surviving character", metadata: { turnNumber: info.turnNumber, actionNumber: info.actionNumber } }));
      M(battle.setStatus("finished"));
      log("MATCH_FINISHED", null, [], winner ? "Battle finished — team " + winner + " wins" : "Battle finished — draw",
          { winnerTeamId: winner, resultType: type, turnNumber: info.turnNumber, actionNumber: info.actionNumber });
      return { finished: true, result: battle.getResult() };
    }
    /* After a public operation that is not a turn: deliver queued events, then re-check victory if somebody fell. */
    function afterOp(res) {
      flush();
      if (win.defeated && battle.getStatus() === "in_progress" && battle.getInfo().currentActorId === null) {
        var s = settle(); res.battleFinished = s.finished; if (s.finished) res.result = s.result;
      }
      return res;
    }

    /* ============================== SUMMONS (Phase 3C) ==============================
       Summons live in BattleState (addSummon / updateSummon). The engine only schedules and resolves their turns; WHAT a summon does is decided by
       a handler registered per summonType (registerSummonHandler). A summon without a handler is simply not on the timeline (Phase 2C-2D behaviour). */
    var summonHandlers = Object.create(null); /* summonType -> { fn, refs } */
    function summonCapable() { return typeof battle.getSummons === "function" && typeof battle.updateSummon === "function"; }
    function summonLabel(sm) { return sm && sm.metadata && isStr(sm.metadata.label) ? sm.metadata.label : sm ? sm.summonType : "summon"; }
    function summonOwner(sm) {
      var o = getC(sm.ownerInstanceId); if (!alive(o)) return null;
      var t = battle.getTeam(o.teamId); return t && t.teamStatus === "active" ? o : null;
    }
    /* Summons that are on the timeline right now: active, handled, owner alive and on an active team, with a numeric action value. */
    function summonEntries() {
      if (!summonCapable()) return [];
      var out = [];
      battle.getSummons().forEach(function (sm) {
        var ts = sm.timelineState;
        if (sm.status !== "active" || !ts || !ts.active || !summonHandlers[sm.summonType]) return;
        if (!isNum(ts.currentActionValue) || !isNum(ts.speed) || ts.speed <= 0) return;
        var o = summonOwner(sm); if (!o) return;
        var oe = battle.getTimelineEntry(o.instanceId);
        out.push({ characterInstanceId: sm.summonInstanceId, currentActionValue: ts.currentActionValue, speed: ts.speed, position: oe ? oe.position : null, summon: true, ownerId: o.instanceId });
      });
      return out;
    }
    function isSummonEntry(id, sEs) { for (var i = 0; i < sEs.length; i++) if (sEs[i].characterInstanceId === id) return true; return false; }
    function applyAvUpdates(updates, sEs) {
      updates.forEach(function (u) {
        if (sEs.length && isSummonEntry(u.characterInstanceId, sEs)) M(battle.updateSummon(u.characterInstanceId, { timelineState: { currentActionValue: u.currentActionValue } }));
        else M(battle.setTimelineEntry(u.characterInstanceId, { currentActionValue: u.currentActionValue }));
      });
    }
    function drawRoll() {
      var roll; try { roll = rng(); } catch (ex) { bail(fail("RNG_ERROR", "rng", "the random number generator threw: " + String(ex && ex.message || ex))); }
      if (!isNum(roll) || roll < 0 || roll >= 1) bail(fail("RNG_ERROR", "rng", "must return a number in [0, 1) (got " + String(roll) + ")"));
      return roll;
    }
    function livingEnemiesOf(teamId) { return battle.getActiveCharacters().filter(function (c) { return c.teamId !== teamId; }); }
    /* The tool kit a summon handler works with. Every hit goes through the same damage maths as a normal attack. */
    function summonContext(sm, owner, tc) {
      var id = sm.summonInstanceId, label = summonLabel(sm);
      return {
        summonId: id, summon: sm, ownerId: owner.instanceId, owner: owner, battle: battle, label: label,
        ownerCanAct: function () { var o = getC(owner.instanceId); return alive(o) && !Effects.restrictions(o.statusEffects).disabled; },
        enemies: function () { return livingEnemiesOf(getC(owner.instanceId) ? getC(owner.instanceId).teamId : owner.teamId); },
        /* One RNG draw; picks uniformly among the living enemies in their battle order (null when there are none). */
        pickRandomEnemy: function (list) {
          var l = list || this.enemies(); if (!l.length) return null;
          var i = Math.min(l.length - 1, Math.floor(drawRoll() * l.length)); return l[i];
        },
        /* hit({ targetId, multiplier, canCrit?, label?, skillId? }) — the owner's ATK / crit / damage modifiers vs the target's DEF and modifiers. */
        hit: function (spec) {
          if (!isPlain(spec) || !isNum(spec.multiplier) || spec.multiplier < 0) bail(fail("BAD_INPUT", "hit.multiplier", "must be a number >= 0"));
          var now = getC(owner.instanceId), t = getC(spec.targetId);
          if (!alive(now)) return { skipped: "owner_defeated", targetId: spec.targetId };
          if (!t || !alive(t) || t.teamId === now.teamId) return { skipped: "target_unavailable", targetId: spec.targetId };
          var roll = { isCrit: false }, lordCrit = sm.summonType === "lightning_lord" ? 35 : now.currentStats.critRate; /* Lightning-Lord: fixed CRIT Rate */
          if (spec.canCrit !== false) { roll = Damage.rollCrit(lordCrit, rng); if (!roll.ok) bail(roll); }
          var calc = Damage.calculate({ atk: now.currentStats.atk, def: t.currentStats.def, multiplier: spec.multiplier, isCrit: roll.isCrit, critDmg: now.currentStats.critDmg + (spec.critDmgBonus || 0),
                                        dealtPct: pctOf(now, "damage_dealt") + (sm.summonType === "lightning_lord" && now.metadata.lpFua > 0 ? root.GA_LP_CFG.fuaBuff : 0), receivedPct: pctOf(t, "damage_received") });
          if (!calc.ok) bail(calc);
          var hit = applyDamage(now.instanceId, t.instanceId, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: calc.isCrit, critMultiplier: calc.critMultiplier,
            critRate: lordCrit, critDmg: now.currentStats.critDmg, skillId: isStr(spec.skillId) ? spec.skillId : sm.summonType + ".attack",
            sourceLabel: label + " (" + now.characterName + ")", summonId: id, label: spec.label }, tc);
          return hit;
        },
        flush: function () { flush(); },
        log: function (type, message, data, targets) { return log(type, owner.instanceId, targets || [], message, Object.assign({ summonId: id, summonType: sm.summonType }, data || {})); }
      };
    }
    /* ===== Pet summons: Netherwing / Evey / Little Ica ===== */
    var tc0 = null;
    var PETS = { "hsr.lingsha": ["fuyuan", "Fuyuan", 90, "lsF"], "hsr.castorice": ["netherwing", "Netherwing", 100, "caNW"], "hsr.evernight": ["evey", "Evey", 105, "evOn"], "hsr.hyacine": ["little_ica", "Little Ica", 110, "hyI"], "wuwa.phrolova": ["hecate", "Hecate", 104, "phOn"] };
    function gaSyncPets() {
      if (!summonCapable()) return;
      battle.getActiveCharacters().forEach(function (o) {
        var p = PETS[o.characterId]; if (!p || !alive(o) || !o.metadata[p[3]]) return;
        if (!summonHandlers[p[0]]) summonHandlers[p[0]] = { fn: petTurn, refs: 1 };
        if (battle.getSummons().some(function (x) { return x.ownerInstanceId === o.instanceId && x.summonType === p[0]; })) return;
        var r = M(battle.addSummon({ summonType: p[0], ownerInstanceId: o.instanceId, maxHP: Math.round(o.maxHP * 0.5), stats: { spd: p[2] }, status: "active", metadata: { label: p[1] } }));
        var av = Timeline.afterAction(p[2]);
        M(battle.updateSummon(r.summon.summonInstanceId, { timelineState: { active: true, speed: av.speed, baseActionValue: av.baseActionValue, currentActionValue: av.currentActionValue } }));
        log("SUMMON_CREATED", o.instanceId, [], p[1] + " was summoned by " + o.characterName, { summonId: r.summon.summonInstanceId, summonType: p[0] });
      });
    }
    function lsCue(oid,k,t,cr){var m=getC(oid).metadata,n=(m.lsN||0)+1;M(battle.setMeta(oid,{lsN:n,lsFx:(m.lsFx||[]).slice(-9).concat([{n:n,k:k,t:t||[],c:cr||[]}])}));}
    function lsTeam(o){return battle.getActiveCharacters(o.teamId).filter(alive);}
    function lsHeal(oid,h,cleanse,tc){var o=getC(oid);lsTeam(o).forEach(function(a){healCore(oid,a.instanceId,Math.round(o.currentStats.atk*h[0]+h[1]),"lingsha",tc);if(cleanse){var b=getC(a.instanceId).statusEffects.length;cleanseCore(a.instanceId,{count:1},tc);if(getC(a.instanceId).statusEffects.length<b)lsCue(oid,"cl",[a.instanceId]);}});}
    function lsPet(oid){return battle.getSummons().filter(function(x){return x.ownerInstanceId===oid&&x.summonType==="fuyuan";})[0];}
    function lsPush(oid,p){var sm=lsPet(oid);if(!sm)return;var t=sm.timelineState,av=Math.max(0,t.currentActionValue-t.baseActionValue*p);if(!(av<t.currentActionValue))return;M(battle.updateSummon(sm.summonInstanceId,{timelineState:{currentActionValue:av}}));lsCue(oid,"push",[]);}
    function lsFuyuan(x,foes){
      var oid=x.ownerId,K=root.GA_LS_CFG,o=getC(oid),left=Math.max(0,(o.metadata.lsF||0)-1);
      var crit=[];
      log("SUMMON_ATTACK",oid,foes.map(function(f){return f.instanceId;}),"Fuyuan attacks ("+left+" left)",{summonId:x.summonId,summonType:"fuyuan",hits:foes.length,healId:null});
      foes.forEach(function(f){
        var a=getC(oid),t=getC(f.instanceId);if(!alive(a)||!alive(t))return;
        toughen(oid,t.instanceId,10,0,"lingsha.fuyuan",tc0);t=getC(f.instanceId);if(!alive(t))return;
        var roll=Damage.rollCrit(a.currentStats.critRate,rng);if(!roll.ok)bail(roll);if(roll.isCrit)crit.push(t.instanceId);
        var c=Damage.calculate({atk:a.currentStats.atk,def:t.currentStats.def,multiplier:K.fyHit,isCrit:roll.isCrit,critDmg:a.currentStats.critDmg,dealtPct:pctOf(a,"damage_dealt"),receivedPct:pctOf(t,"damage_received")});if(!c.ok)bail(c);
        applyDamage(oid,t.instanceId,c.damage,{baseDamage:c.baseDamage,afterDefense:c.afterDefense,isCrit:c.isCrit,critMultiplier:c.critMultiplier,skillId:"lingsha.fuyuan",sourceLabel:"Fuyuan",summonId:x.summonId,label:"Fuyuan",critRate:a.currentStats.critRate,critDmg:a.currentStats.critDmg},tc0);
      });
      lsCue(oid,"fy",foes.map(function(f){return f.instanceId;}),crit);lsHeal(oid,K.fyHeal,true,tc0);M(battle.setMeta(oid,{lsF:left}));
      if(!left){lsCue(oid,"gone",[]);M(battle.removeSummon(x.summonId));}
      return {hitsResolved:foes.length};
    }
    function lsAfter(actorId,skill,tids,ctx){
      var K=root.GA_LS_CFG;
      battle.getCharacters().filter(function(c){return c.characterId==="hsr.lingsha";}).forEach(function(c){
        var id=c.instanceId;
        if(!alive(c)){var d=lsPet(id);if(d){M(battle.removeSummon(d.summonInstanceId));M(battle.setMeta(id,{lsF:0}));}return;}
        var me=actorId===id;
        if(me){
          var kind=skill.id.slice(8);M(battle.setMeta(id,{lsCd:Math.max(0,(c.metadata.lsCd||0)-1)}));
          if(kind==="basic")lsCue(id,"basic",[tids[0]]);
          if(kind==="skill"){lsHeal(id,K.skillHeal,true,ctx);M(battle.setMeta(id,{lsF:Math.min(K.fyMax,(c.metadata.lsF||0)+K.fyAdd)}));var had=!!lsPet(id);gaSyncPets();if(had)lsPush(id,0.2);else lsCue(id,"summon",[]);lsCue(id,"skill",lsTeam(c).map(function(a){return a.instanceId;}));}
          if(kind==="ult"){var foes=battle.getActiveCharacters().filter(function(f){return f.teamId!==c.teamId&&alive(f);});
            foes.forEach(function(f){var r=applyEffectCore({targetId:f.instanceId,sourceId:id,effectId:"ls_befog",kind:"healing_received",amount:0.001,mode:"percent",duration:K.befogTurns,stackBehavior:"refresh",metadata:{label:"🏮 Befog · Break DMG +35%"}},ctx);if(!r.ok)bail(r);});
            lsHeal(id,K.ultHeal,false,ctx);lsPush(id,1);lsCue(id,"ult",foes.map(function(f){return f.instanceId;}));}
        }
        c=getC(id);
        var low=lsTeam(c).filter(function(a){return a.currentHP/a.maxHP<K.saveAt;});
        if(low.length&&lsPet(id)&&!(c.metadata.lsCd>0)){lsHeal(id,K.saveHeal,true,ctx);M(battle.setMeta(id,{lsCd:K.saveCd}));lsCue(id,"save",low.map(function(a){return a.instanceId;}));log("LS_RESCUE",id,low.map(function(a){return a.instanceId;}),"🏮 Fuyuan cứu viện khẩn cấp",{});}
      });
    }
    function petTurn(x) {
      var oid = x.ownerId, type = x.summon.summonType, o = getC(oid), m = o.metadata, foes = x.enemies();
      if (!foes.length) return {};
      foes = foes.slice().sort(function (a, b) { return a.currentHP - b.currentHP; });
      if (type === "fuyuan") return lsFuyuan(x, foes);
      if (type === "hecate") { phStrike(oid, foes[0].instanceId, m.phE > 0, false, tc0); return { hitsResolved: 1 }; }
      var list = type === "netherwing" ? foes : [foes[0]];
      var mult = type === "netherwing" ? 0.075 : type === "evey" ? 0.2 : 0.2;
      var team = battle.getActiveCharacters(o.teamId).filter(alive).sort(function (a, b) { return a.currentHP / a.maxHP - b.currentHP / b.maxHP; });
      var verb = { netherwing: "Dragon Attack", evey: "Jellyfish Pulse", little_ica: "Sunny Breeze" }[type];
      log("SUMMON_ATTACK", oid, list.map(function (f) { return f.instanceId; }), x.label + " attacks with " + verb, { summonId: x.summonId, summonType: type, hits: list.length, healId: type === "little_ica" && team[0] ? team[0].instanceId : null });
      list.forEach(function (f) {
        var a = getC(oid), t = getC(f.instanceId); if (!alive(a) || !alive(t)) return;
        var crit = false, bonus = 0;
        if (type !== "little_ica") { var roll = Damage.rollCrit(a.currentStats.critRate + (type === "netherwing" && m.caDE > 0 ? 15 : 0), rng); if (!roll.ok) bail(roll); crit = roll.isCrit; }
        if (type === "evey") bonus = (m.evN > 0 ? 20 : 0) + (m.evS > 0 ? 15 : 0);
        if (type === "netherwing") bonus = globalThis.gaCa(a);
        var c = Damage.calculate({ atk: a.maxHP, def: t.currentStats.def, multiplier: mult, isCrit: crit, critDmg: a.currentStats.critDmg, dealtPct: pctOf(a, "damage_dealt") + bonus, receivedPct: pctOf(t, "damage_received") }); if (!c.ok) bail(c);
        applyDamage(oid, t.instanceId, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: c.isCrit, critMultiplier: c.critMultiplier, skillId: type + ".attack", sourceLabel: x.label, summonId: x.summonId, label: x.label, critRate: a.currentStats.critRate, critDmg: a.currentStats.critDmg }, tc0);
      });
      if (type === "little_ica" && team[0]) {
        var hb = m.hyB || 0, h = healCore(oid, team[0].instanceId, Math.round(getC(oid).maxHP * 0.1 * (1 + hb * 0.05)), "hyacine", tc0);
        if (h.healed > 0) M(battle.setMeta(oid, { hyB: Math.min(3, hb + 1), hyT: 2, hyFx: (m.hyFx || 0) + 1 }));
      }
      if (type !== "netherwing") gainCore(oid, "energy", 10, { sourceId: oid, reason: type + ".attack" }, tc0);
      return { hitsResolved: list.length };
    }
    /* ===== Phrolova: Hecate + Melody ===== */
    function phFoes(oid) { var t = getC(oid).teamId; return battle.getActiveCharacters().filter(function (c) { return c.teamId !== t && alive(c); }); }
    function phHit(oid, tid, mult, label, bonus, ctx) {
      var a = getC(oid), t = getC(tid); if (!alive(a) || !t || !alive(t)) return;
      var roll = Damage.rollCrit(a.currentStats.critRate, rng); if (!roll.ok) bail(roll);
      var c = Damage.calculate({ atk: a.currentStats.atk, def: t.currentStats.def, multiplier: mult, isCrit: roll.isCrit, critDmg: a.currentStats.critDmg, dealtPct: pctOf(a, "damage_dealt") + bonus, receivedPct: pctOf(t, "damage_received") }); if (!c.ok) bail(c);
      applyDamage(oid, tid, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: c.isCrit, critMultiplier: c.critMultiplier, skillId: null, sourceLabel: label, label: label, critRate: a.currentStats.critRate, critDmg: a.currentStats.critDmg }, ctx);
    }
    function phMelody(oid, n, ctx) {
      var v = Math.min(100, (getC(oid).metadata.phM || 0) + n), full = v >= 100 && phFoes(oid).length > 0;
      M(battle.setMeta(oid, { phM: full ? 0 : v }));
      if (!full) return;
      var list = phFoes(oid);
      log("PH_FINALE", oid, list.map(function (c) { return c.instanceId; }), "Grand Finale!", {});
      list.forEach(function (f) { phHit(oid, f.instanceId, 0.9, "Grand Finale", 0, ctx); });
    }
    function phStrike(oid, tid, emp, follow, ctx) {
      var foes = phFoes(oid); if (!foes.length) return;
      var main = foes.filter(function (c) { return c.instanceId === tid; })[0] || foes[0], bonus = (getC(oid).metadata.phM || 0) * 0.3;
      var list = emp ? foes : [main];
      log("PH_HECATE", oid, list.map(function (c) { return c.instanceId; }), follow ? "Hecate follows up" : "Hecate plays her movement", { emp: emp });
      list.forEach(function (f) { phHit(oid, f.instanceId, f.instanceId !== main.instanceId ? 0.2 : follow ? (emp ? 0.55 : 0.35) : (emp ? 0.7 : 0.45), "Hecate", bonus, ctx); });
      phMelody(oid, 10, ctx);
    }
    function ctAfter(oid, skill, tids, hits) {
      if (!/^cartethyia\./.test(skill.id) || !alive(getC(oid))) return;
      var id = skill.id.slice(11), add = id === "skill" ? 2 : id === "finisher" ? 0 : 1, me = getC(oid), m = me.metadata;
      var seen = {};
      (hits.length ? hits.map(function (h) { return h.targetId; }) : tids).forEach(function (tid) {
        var f = getC(tid); if (!f || seen[tid] || f.teamId === me.teamId) return; seen[tid] = 1;
        M(battle.setMeta(tid, { aeE: id === "finisher" ? 0 : Math.min(5, (f.metadata.aeE || 0) + add) }));
      });
      if (add) battle.getActiveCharacters(me.teamId).forEach(function (a) {
        if (a.instanceId !== oid && a.characterId === "wuwa.cartethyia" && alive(a) && (a.metadata.ctA || 0) < 3) M(battle.setMeta(a.instanceId, { ctA: (a.metadata.ctA || 0) + 1, ctR: Math.min(100, (a.metadata.ctR || 0) + 5) }));
      });
      var gain = { basic: 10, skill: 30, basic_enhanced: 15, skill_enhanced: 30 }[id] || 0;
      var form = id === "ult" ? 3 : Math.max(0, (m.ctF || 0) - 1);
      M(battle.setMeta(oid, { ctA: 0, ctF: form, ctR: id === "finisher" ? 0 : Math.min(100, (m.ctR || 0) + gain), ctU: id === "ult" ? false : id === "finisher" || !!m.ctU }));
      var was = (m.ctF || 0) > 0, now = form > 0;
      if (was !== now) { var nm = now ? "Fleurdelys" : "Cartethyia"; M(battle.setName(oid, nm)); log("CT_FORM", oid, [oid], (now ? "⚜ Cartethyia → " : "🌪 Fleurdelys → ") + nm, {}); }
    }
    function cyAfter(oid,skill,tids,extra,ctx){
      var actor=getC(oid); if(!actor) return;
      var rewound=extra&&actor.metadata.cyX; if(rewound) M(battle.setMeta(oid,{cyX:false}));
      battle.getActiveCharacters().filter(function(c){return c.characterId==="hsr.cyrene"&&alive(c);}).forEach(function(c){
        var me=c.instanceId,m=c.metadata,mem=m.cyMem||0,self=oid===me;
        var mates=function(){return battle.getActiveCharacters(c.teamId).filter(alive);};
        function buff(t,id,kind,amt,label){var r=applyEffectCore({targetId:t,sourceId:me,effectId:id,kind:kind,amount:amt,mode:kind==="crit_dmg"?"flat":"percent",duration:2,stackBehavior:"replace",metadata:{label:label}},ctx);if(!r.ok)bail(r);}
        function push(t,p){var r=timelineOp("advance_forward",{targetId:t,sourceId:me,percent:p},ctx);if(!r.ok)bail(r);}
        var rc=mates().reduce(function(n,x){return n+((x.reviveState&&x.reviveState.reviveCount)||0);},0),seen=m.cyRv||0,got=m.cyRg||0;
        if(rc>seen){var g=Math.min(rc-seen,2-got);if(g>0){mem+=3*g;got+=g;}seen=rc;}
        if(!self&&actor.teamId===c.teamId&&!rewound) mem+=skill.type==="ultimate"?4:skill.type==="skill"?2:0;
        var patch={cyRv:seen,cyRg:got};
        if(self){
          var n=(m.cyN||0)+1;patch.cyN=n;
          if(skill.id==="cyrene.basic") mem+=1;
          if(skill.id==="cyrene.skill"){
            var t=getC(tids[0]);mem+=3;
            if(t&&alive(t)){var tid=t.instanceId;buff(tid,"cy_dmg","damage_dealt",25,"🌸 Memory of Tomorrow");buff(tid,"cy_cd","crit_dmg",24,"🌸 Crit DMG");patch.cyMark=tid;
              var last=t.metadata.cyAdv;if(t.characterId!=="hsr.cyrene"&&!(last&&last.by===me&&n-last.n<2)){push(tid,30);M(battle.setMeta(tid,{cyAdv:{by:me,n:n}}));}}
          }
          if(skill.id==="cyrene.ult"){
            var use=Math.min(6,mem);mem-=use;
            mates().forEach(function(x){var id=x.instanceId;buff(id,"cy_ult","damage_dealt",20+2*use,"✨ Eternal Remembrance");if(id===m.cyMark)buff(id,"cy_ultcd","crit_dmg",20,"✨ Remembered");
              if(x.characterId!=="hsr.cyrene"){gainCore(id,"energy",10,{sourceId:me,reason:"action"},ctx);push(id,10);}});
          }
          if(skill.id==="cyrene.rewrite"){
            var ok=function(x){return x&&alive(x)&&x.teamId===c.teamId&&x.characterId!=="hsr.cyrene"&&!battle.getTimelineEntry(x.instanceId).pendingExtraTurns;};
            var a=getC(tids[0]);if(!ok(a))a=mates().filter(ok)[0];
            if(a){mem-=12;patch.cyUse=(m.cyUse||0)+1;M(battle.setTimelineEntry(a.instanceId,{pendingExtraTurns:1}));M(battle.setMeta(a.instanceId,{cyX:true}));
              log("EXTRA_ACTION_GRANTED",me,[a.instanceId],"⏳ Rewrite the Moment → "+a.characterName,{pending:1});}
          }
        }
        patch.cyMem=Math.max(0,Math.min(24,mem));M(battle.setMeta(me,patch));ctx.touched=true;
      });
    }
    function phAfter(oid, skill, tids, ctx) {
      if (!/^phrolova\./.test(skill.id) || !alive(getC(oid))) return;
      var m = getC(oid).metadata, id = skill.id.slice(9), emp = id === "ult" || m.phE > 0;
      M(battle.setMeta(oid, { phE: id === "ult" ? 3 : Math.max(0, (m.phE || 0) - 1) }));
      if (m.phOn) phStrike(oid, tids[0], emp, true, ctx);
      if (id !== "basic") M(battle.setMeta(oid, { phOn: true }));
      phMelody(oid, id === "basic" ? 10 : 25, ctx);
      gaSyncPets();
    }
    /* Resolves ONE summon turn (its action value already reached 0). Never touches SP, Energy, cooldowns or the owner's turn. */
    function runSummonTurn(id, tc) {
      var sm = battle.getSummon(id), owner = getC(sm.ownerInstanceId), h = summonHandlers[sm.summonType], rec = { summonId: id, summonType: sm.summonType, ownerId: owner.instanceId, skipped: false };
      tc.touched = true;
      var rs = Effects.restrictions(owner.statusEffects);
      if (rs.disabled) {
        rec.skipped = true; rec.reason = rs.disabledBy;
        log("SUMMON_ACTION_SKIPPED", owner.instanceId, [], summonLabel(sm) + " could not act: " + owner.characterName + " is under " + rs.disabledBy, { summonId: id, summonType: sm.summonType, reason: rs.disabledBy });
      } else {
        tc0 = tc; petHits = {}; var res = h.fn(summonContext(sm, owner, tc));
        if (res && res.ok === false) bail(res);
        rec.result = res && typeof res === "object" ? res : {};
        flush();
        petCounters(owner.instanceId);
        flush();
      }
      var fresh = battle.getSummon(id); if (!fresh) return rec; var after = Timeline.afterAction(fresh.timelineState.speed);
      if (after) M(battle.updateSummon(id, { timelineState: { speed: after.speed, baseActionValue: after.baseActionValue, currentActionValue: after.currentActionValue } }));
      return rec;
    }
    /* Called once, right before the battle is marked finished: no summon stays "active" in a finished match. */
    function retireSummons(reason) {
      if (!summonCapable()) return;
      battle.getSummons().forEach(function (sm) {
        if (sm.status === "expired") return;
        M(battle.updateSummon(sm.summonInstanceId, { status: "expired", timelineState: { active: false, currentActionValue: null } }));
        log("SUMMON_EXPIRED", sm.ownerInstanceId, [], summonLabel(sm) + " dissolved — the battle is over", { summonId: sm.summonInstanceId, summonType: sm.summonType, reason: reason });
      });
    }

    /* ============================== TRIGGERS ============================== */
    function queueEvent(event, data) { win.queue.push({ event: event, data: data, depth: win.depth, chain: win.chain.slice() }); }
    function suppress(reason, h, event, depth) {
      var key = reason + ":" + (h ? h.id : "-") + ":" + event; if (win.suppressed[key]) return; win.suppressed[key] = 1;
      log("TRIGGER_SUPPRESSED", null, [], "Trigger " + (h ? "'" + h.id + "' " : "") + "on " + event + " suppressed (" + reason + ")", { event: event, handlerId: h ? h.id : null, reason: reason, depth: depth });
    }
    function relationOf(ownerId, subjectId) {
      if (ownerId === subjectId) return "self";
      var a = battle.getCharacter(ownerId), b = battle.getCharacter(subjectId);
      return a && b && a.teamId === b.teamId ? "ally" : "enemy";
    }
    function dispatch(item) {
      var list = handlers.filter(function (h) { return h.event === item.event && h.enabled; });
      if (!list.length) return;
      list.sort(function (a, b) { return b.priority !== a.priority ? b.priority - a.priority : a.order - b.order; });
      list.forEach(function (h) {
        if (!h.enabled) return;
        var d = item.data, owner = null;
        if (h.ownerId !== null) { owner = battle.getCharacter(h.ownerId); if (!owner || (!alive(owner) && !h.whileDefeated)) return; }
        if (h.relation !== "any") {
          var sid = (h.subject || EVENT_DEFS[item.event].subject) === "target" ? d.targetId : d.sourceId;
          if (h.ownerId === null || sid == null) return;
          var rel = relationOf(h.ownerId, sid);
          if (!(rel === h.relation || (h.relation === "self_or_ally" && (rel === "self" || rel === "ally")))) return;
        }
        if (item.chain.indexOf(h.id) !== -1) { suppress("recursion", h, item.event, item.depth); return; }
        if (item.depth > limits.maxTriggerDepth) { suppress("depth", h, item.event, item.depth); return; }
        if (win.invocations >= limits.maxTriggersPerWindow) { suppress("budget", h, item.event, item.depth); return; }
        var turn = battle.getInfo().turnNumber;
        if (h.limitPerBattle !== null && h.fired >= h.limitPerBattle) return;
        if (h.limitPerTurn !== null && (h.perTurn[turn] || 0) >= h.limitPerTurn) return;
        var ctxObj = { event: item.event, handlerId: h.id, ownerId: h.ownerId, sourceId: d.sourceId == null ? null : d.sourceId, targetId: d.targetId == null ? null : d.targetId,
                       targetIds: Array.isArray(d.targetIds) ? d.targetIds.slice() : [], data: jsonCopy(d), depth: item.depth, api: facade,
                       getCharacter: battle.getCharacter, getActiveCharacters: battle.getActiveCharacters, getInfo: battle.getInfo };
        if (typeof h.when === "function") { var okw = false; try { okw = !!h.when(ctxObj); } catch (e1) { okw = false; } if (!okw) return; }
        win.invocations++; h.fired++; h.perTurn[turn] = (h.perTurn[turn] || 0) + 1;
        var prevDepth = win.depth, prevChain = win.chain;
        win.depth = item.depth + 1; win.chain = item.chain.concat(h.id);
        try { h.fn(ctxObj); }
        catch (ex) { win.depth = prevDepth; win.chain = prevChain; log("TRIGGER_ERROR", null, [], "Trigger '" + h.id + "' on " + item.event + " threw: " + String(ex && ex.message || ex), { event: item.event, handlerId: h.id }); }
        finally { win.depth = prevDepth; win.chain = prevChain; }
        if (h.once) h.enabled = false;
      });
    }
    /* Breadth-first, non-reentrant: events queued by handlers run after the current event, one level deeper. */
    function flush() {
      if (!win || win.flushing) return;
      win.flushing = true;
      try { while (win.queue.length) dispatch(win.queue.shift()); } finally { win.flushing = false; }
    }

    /* ============================== STATS / EFFECTS ============================== */
    function syncSpeed(id, oldSpd, newSpd) {
      var e = battle.getTimelineEntry(id); if (!e) return;
      var patch = { speed: newSpd };
      if (e.baseActionValue !== null) patch.baseActionValue = Timeline.baseActionValue(newSpd);
      if (e.active && isNum(e.currentActionValue) && e.currentActionValue > 0 && isNum(oldSpd) && oldSpd > 0) patch.currentActionValue = round6(e.currentActionValue * oldSpd / newSpd); /* remaining distance is preserved */
      M(battle.setTimelineEntry(id, patch));
    }
    /* currentStats = baseline + (net effect delta, clamped). The applied delta is kept in statModifiers, so removing
       every effect restores the baseline exactly and baseStats are never written. */
    function refreshStats(id) {
      var c = getC(id); if (!c) return [];
      var base = c.baseStats, cap = isNum(base.critRateCap) ? base.critRateCap : 100, oldSpd = c.currentStats.spd, changed = [];
      var deltas = Effects.statDeltas(c.statusEffects, base);
      STAT_LIST.forEach(function (k) {
        var applied = isNum(c.statModifiers[k]) ? c.statModifiers[k] : 0;
        var baseline = round6(c.currentStats[k] - applied);
        var want = c.characterId === "hsr.firefly" && (k === "critRate" || k === "critDmg") ? 0 : round6(Math.min(k === "critRate" ? cap : Infinity, Math.max(k === "spd" ? MIN_SPEED : 0, baseline + deltas[k])));
        var newApplied = round6(want - baseline);
        if (want !== c.currentStats[k]) { M(battle.setCurrentStat(id, k, want)); changed.push(k); }
        if (newApplied !== applied) M(battle.setStatModifier(id, k, newApplied === 0 ? null : newApplied));
      });
      if (changed.indexOf("spd") !== -1) syncSpeed(id, oldSpd, getC(id).currentStats.spd);
      return changed;
    }
    /* A teammate's debuff on an enemy feeds counters that declare allyDebuffGain: at most once per source per action.
       The stamp lives in uniqueState, so rollback, snapshots and lockstep (PvP/Online) stay in sync. */
    function allyDebuffGain(sourceId, targetId) {
      var src = getC(sourceId), tgt = getC(targetId);
      if (!src || !tgt || src.teamId === tgt.teamId) return;
      var info = battle.getInfo(), stamp = info.turnNumber + ":" + info.actionNumber + ":" + info.currentActorId;
      battle.getActiveCharacters(src.teamId).forEach(function (a) {
        if (a.instanceId === sourceId || !alive(a)) return;
        Object.keys(a.uniqueState || {}).forEach(function (mid) {
          var v = a.uniqueState[mid].values || {};
          if (!isNum(v.allyDebuffGain) || !isNum(v.stacks) || !isNum(v.maxStacks)) return;
          var seen = typeof v.allyDebuffSeen === "string" && v.allyDebuffSeen.indexOf(stamp + "|") === 0 ? v.allyDebuffSeen : stamp + "|";
          if (seen.indexOf("|" + sourceId + "|") !== -1) return;
          M(battle.setUniqueValue(a.instanceId, mid, "allyDebuffSeen", seen + sourceId + "|"));
          var before = v.stacks, after = M(battle.adjustUniqueCounter(a.instanceId, mid, "stacks", v.allyDebuffGain, { min: 0, max: v.maxStacks })).value;
          if (after === before) return;
          var label = v.resource === "slashed_dream" ? "Slashed Dream" : mid;
          log("UNIQUE_RESOURCE_GAINED", a.instanceId, [a.instanceId], a.characterName + " gained " + (after - before) + " " + label + " (" + after + "/" + v.maxStacks + ")",
              { mechanicId: mid, key: "stacks", resource: v.resource || null, amount: after - before, requested: v.allyDebuffGain, before: before, after: after, max: v.maxStacks, reason: "ally_debuff" });
        });
      });
    }
    function dodgedFrom(sid, tid) {
      if (!win || !win.dodged || !win.dodged[tid] || sid == null) return false;
      var a = getC(sid), b = getC(tid); return !!a && !!b && a.teamId !== b.teamId;
    }
    /* ===== Hiyuki: engine hooks ===== */
function hyRustN(a) { return a.characterId === "hsr.hiyuki" ? Math.min(3, globalThis.gaHy(a).r.length) : 0; }
function hyRustAdd(sid, tid) {
  var src = getC(sid), t = getC(tid); if (!src || !t || src.teamId === t.teamId) return;
  battle.getActiveCharacters(src.teamId).forEach(function (c) {
    if (c.characterId !== "hsr.hiyuki" || c.instanceId === sid) return;
    var h = globalThis.gaHy(c); if (h.r.length >= 3 || h.r.indexOf(sid) >= 0) return;
    h.r = h.r.concat(sid); M(battle.setMeta(c.instanceId, { hy: h })); log("HY_RUST", c.instanceId, [c.instanceId], "Snow Rust " + h.r.length + "/3", { n: h.r.length });
  });
}
/* ===== Suisui: engine hooks (state in metadata.su, so snapshots/online stay in step) ===== */
function suHas(c, id) { return c.statusEffects.some(function (e) { return e.effectId === id; }); }
function suMate(teamId) { return battle.getActiveCharacters(teamId).filter(function (c) { return c.characterId === "hsr.hiyuki" && alive(c); })[0]; }
function suSt(c) { var has = battle.getActiveCharacters(c.teamId).some(function (x) { return x.characterId === "hsr.hiyuki"; }); return Object.assign({ r: has ? 2 : 1 }, c.metadata.su); }
function suOn(srcId, type, tc) {
  var src = srcId && getC(srcId); if (!src) return;
  var i = battle.getInfo(), key = i.turnNumber + ":" + i.actionNumber;
  battle.getActiveCharacters(src.teamId).forEach(function (c) {
    if (c.characterId !== "hsr.suisui" || !alive(c) || i.currentActorId === c.instanceId) return;
    var s = suSt(c); if (s[type] === key) return; s[type] = key;
    if (type === "st") s.r = Math.min(3, s.r + 1);
    M(battle.setMeta(c.instanceId, { su: s })); tc.touched = true;
    if (type === "fz") gainCore(c.instanceId, "energy", 5, { sourceId: c.instanceId, reason: "suisui_passive" }, tc);
  });
}
function suBuff(src, tid, id, kind, amount, label, meta, tc) {
  var r = applyEffectCore({ targetId: tid, sourceId: src, kind: kind, amount: amount, mode: kind === "crit_dmg" ? "flat" : "percent", duration: 2, effectId: id, stackBehavior: "refresh", metadata: Object.assign({ label: label }, meta) }, tc); if (!r.ok) bail(r);
}
function suAfter(actorId, skill, tids, tc) {
  var a = getC(actorId); if (!a || a.characterId !== "hsr.suisui" || !alive(a)) return;
  var k = skill.id.slice(7), hy = suMate(a.teamId), s = suSt(a), enh = k === "skill" && s.r >= 3, all = battle.getActiveCharacters();
  var foes = all.filter(function (c) { return c.teamId !== a.teamId && alive(c); }).map(function (c) { return c.instanceId; });
  log("SU_CAST", actorId, k === "ult" ? foes.length ? foes : tids : tids, enh ? "Eternal Snow Blessing" : "Suisui", { k: enh ? "enh" : k });
  if (k === "basic" && hy) hyChafe(hy.instanceId, tids[0], 1, tc, true);
  if (k === "skill") {
    if (enh) { s.r = 0; M(battle.setMeta(actorId, { su: s })); }
    var t = getC(tids[0]); if (!t || !alive(t)) return;
    var isHy = t.characterId === "hsr.hiyuki";
    suBuff(actorId, t.instanceId, "su_dmg", "damage_dealt", enh ? 30 : 20, "Snow Blessing", {}, tc);
    if (enh) suBuff(actorId, t.instanceId, "su_cd", "crit_dmg", 20, "Eternal Snow CRIT DMG", {}, tc);
    if (isHy) {
      suBuff(actorId, t.instanceId, "su_ult", "damage_dealt", 0.001, "Snow Blessing: Ultimate DMG", { ultDealtPct: enh ? 30 : 25 }, tc);
      M(battle.setMeta(t.instanceId, { suNext: true }));
      if (enh) foes.forEach(function (id) { hyChafe(t.instanceId, id, 2, tc, true); });
    } else if (!enh) gainCore(t.instanceId, "energy", 15, { sourceId: actorId, reason: "suisui.skill" }, tc);
  }
  if (k === "ult") {
    foes.forEach(function (id) {
      if (hy) hyChafe(hy.instanceId, id, 2, tc, true);
      if (alive(getC(id))) { var f = applyEffectCore({ targetId: id, sourceId: actorId, effectId: "suisui_freeze", kind: "freeze", duration: 1 }, tc); if (!f.ok) bail(f); }
    });
    gainCore(actorId, "sp", 1, { sourceId: actorId, reason: "suisui.ult" }, tc);
    all.forEach(function (c) { if (c.teamId === a.teamId && alive(c)) suBuff(actorId, c.instanceId, "su_song", "damage_dealt", 15, "Sacred Melody", {}, tc); });
    if (hy) { var h = globalThis.gaHy(getC(hy.instanceId)); if (h.f > 0) { h.s = Math.min(3, h.s + 1); M(battle.setMeta(hy.instanceId, { hy: h })); } }
  }
  tc.touched = true;
}
/* ===== Lucilla (state in metadata.lu) ===== */
function luKey() { var i = battle.getInfo(); return i.turnNumber + ":" + i.actionNumber; }
function luTeam(teamId) { return battle.getActiveCharacters(teamId).filter(function (c) { return c.characterId === "hsr.lucilla" && alive(c); }); }
function luBuffed(a) { return a.statusEffects.some(function (e) { return /^lu_(dmg|team|dom)/.test(e.effectId); }); }
/* once per action for each key: st = Covenant stack, en = crit Energy, br = Chafe burst */
function luOnce(c, slot, tc) {
  var v = Object.assign({ n: 0 }, getC(c.instanceId).metadata.lu), k = luKey(); if (v[slot] === k) return false;
  v[slot] = k; if (slot === "st") v.n = Math.min(3, v.n + 1);
  M(battle.setMeta(c.instanceId, { lu: v })); tc.touched = true; return true;
}
function luHit(a, isUlt, isCrit, tc) {
  if (!luBuffed(a)) return;
  luTeam(a.teamId).forEach(function (c) {
    if (isUlt) luOnce(c, "st", tc);
    if (isCrit && luOnce(c, "en", tc)) gainCore(c.instanceId, "energy", 5, { sourceId: c.instanceId, reason: "lucilla_passive" }, tc);
  });
}
function luFx(src, tid, id, kind, amount, label, meta, tc) {
  var r = applyEffectCore({ targetId: tid, sourceId: src, kind: kind, amount: amount, mode: /^crit/.test(kind) ? "flat" : "percent", duration: 2, effectId: id, stackBehavior: "replace", metadata: Object.assign({ label: label }, meta) }, tc); if (!r.ok) bail(r);
}
function saraAfter(actorId, skill, tids, tc) {
  var actor=getC(actorId); if(!actor) return;
  var all=function(){return battle.getActiveCharacters();};
  function fx(src,tid,id,kind,amt,label,dur){
    var t=getC(tid); if(!t||!alive(t)) return;
    var old=t.statusEffects.filter(function(e){return e.effectId===id;})[0];
    if(old) amt=Math.max(amt,old.metadata.amt||0);
    var r=applyEffectCore({targetId:tid,sourceId:src,effectId:id,kind:kind,amount:amt,mode:kind==="crit_dmg"?"flat":"percent",duration:dur||2,stackBehavior:"replace",metadata:{label:label,amt:amt}},tc); if(!r.ok) bail(r);
  }
  function elec(x){var def=db.get(x.characterId);return !!def&&def.element==="electro";}
  function drop(c,id){c.statusEffects.forEach(function(e){if(e.effectId===id) M(battle.removeEffect(e.effectInstanceId));});}
  function stacks(id,n){M(battle.setMeta(id,{sara:{n:n}})); if(n) fx(id,id,"sara_stack","atk",5*n,"Tengu’s Blessing ×"+n,"permanent"); else drop(getC(id),"sara_stack"); tc.touched=true;}
  all().filter(function(c){return c.characterId==="genshin.sara"&&alive(c);}).forEach(function(c){
    var id=c.instanceId,n=(c.metadata.sara||{}).n||0;
    var mates=all().filter(function(x){return x.teamId===c.teamId;});
    function find(re){return mates.filter(function(x){return re.test(x.characterId)&&alive(x);})[0];}
    var rai=find(/raiden/i),yae=find(/genshin\.yae/);
    if(actorId!==id){
      if(actor.teamId===c.teamId&&skill.type==="ultimate"&&elec(actor)&&n<3){stacks(id,n+1);log("SARA_STACK",id,[id],"Tengu’s Blessing "+(n+1)+"/3",{n:n+1,allies:mates.filter(alive).map(function(x){return x.instanceId;})});}
    } else if(skill.id==="sara.skill"){
      var t=getC(tids[0]); if(!t||!alive(t)) return;
      fx(id,t.instanceId,"sara_atk","atk",35,"Crowfeather Cover");
      if(elec(t)) fx(id,t.instanceId,"sara_edmg","damage_dealt",15,"Crowfeather Electro DMG");
      if(rai&&t.instanceId===rai.instanceId) gainCore(t.instanceId,"energy",10,{sourceId:id,reason:"action"},tc);
      if(yae&&t.instanceId===yae.instanceId) gainCore(t.instanceId,"sp",1,{sourceId:id,reason:"action"},tc);
      log("SARA_SKILL",id,[t.instanceId],"Crowfeather Cover → "+t.characterName,{ally:t.characterId});
    } else if(skill.id==="sara.ult"){
      var foes=all().filter(function(x){return x.teamId!==c.teamId;});
      log("SARA_ULT",id,foes.filter(alive).map(function(x){return x.instanceId;}),"Koukou Sendou",{n:n,allies:mates.filter(alive).map(function(x){return x.instanceId;})});
      for(var w=0;w<4;w++) foes.forEach(function(f0){
        var y=getC(id),f=getC(f0.instanceId); if(!alive(f)) return;
        var roll=Damage.rollCrit(y.currentStats.critRate,rng); if(!roll.ok) bail(roll);
        var d=Damage.calculate({atk:y.currentStats.atk,def:f.currentStats.def,multiplier:0.35,isCrit:roll.isCrit,critDmg:y.currentStats.critDmg,dealtPct:pctOf(y,"damage_dealt"),receivedPct:pctOf(f,"damage_received")}); if(!d.ok) bail(d);
        applyDamage(id,f.instanceId,d.damage,{baseDamage:d.baseDamage,afterDefense:d.afterDefense,isCrit:roll.isCrit,critMultiplier:d.critMultiplier,critRate:y.currentStats.critRate,critDmg:y.currentStats.critDmg,skillId:"sara.ult",label:"sét phụ "+(w+1)},tc);
      });
      mates.forEach(function(m){
        fx(id,m.instanceId,"sara_atk","atk",25,"Tengu ATK");
        if(elec(m)){fx(id,m.instanceId,"sara_cd","crit_dmg",30+5*n,"Tengu CRIT DMG");fx(id,m.instanceId,"sara_edmg","damage_dealt",15,"Tengu Electro DMG");}
      });
      if(rai){var rm=getC(rai.instanceId).metadata; if(typeof rm.resolve==="number") M(battle.setMeta(rai.instanceId,{resolve:rm.resolve+1}));}
      if(yae) getC(yae.instanceId).statusEffects.forEach(function(e){if(e.effectId==="yae_sk") M(battle.updateEffect(e.effectInstanceId,{metadata:{t:e.metadata.t.map(function(){return 3;})}}));});
      stacks(id,0);
    }
    var trio=[c,find(/raiden/i),find(/genshin\.yae/)],on=!!(trio[1]&&trio[2]),fresh=false;
    mates.forEach(function(m){
      var cur=getC(m.instanceId),has=cur.statusEffects.some(function(e){return e.effectId==="sara_trinity";});
      var want=on&&trio.some(function(x){return x.instanceId===m.instanceId;});
      if(want&&!has){fx(id,m.instanceId,"sara_trinity","damage_dealt",10,"Electro Trinity","permanent");fresh=true;}
      else if(!want&&has) drop(cur,"sara_trinity");
    });
    if(fresh) log("SARA_TRINITY",id,trio.map(function(x){return x.instanceId;}),"⚡ ELECTRO TRINITY",{});
  });
}
function rnMark(c) { var e = c && c.statusEffects.filter(function (x) { return x.effectId === "rn_mark"; })[0]; return e ? e.metadata.n : 0; }
function rnClear(id) { getC(id).statusEffects.filter(function (e) { return e.effectId === "rn_mark"; }).forEach(function (e) { M(battle.removeEffect(e.effectInstanceId)); }); }
function rnCalc(now, t, skill, isCrit, mainId) {
  var n = rnMark(t), hp = t.currentHP / t.maxHP, ult = skill.id === "ronova.ult", mult = ult ? 2.4 : skill.id === "ronova.basic" ? 1 : t.instanceId === mainId ? 1.55 + (n >= 5 ? 0.4 : 0) : 0.75;
  var bonus = 4 * n + (ult ? 5 * n + (hp < 0.25 ? 15 : 0) + metaSum(now, "ultDealtPct") : 0) + (hp < 0.5 ? 10 : 0) + (skill.type === "skill" ? metaSum(now, "skillDealtPct") : 0) + clResonance(now);
  var r = Damage.calculate({ atk: now.currentStats.atk, def: t.currentStats.def * (1 - metaSum(now, "defIgn") / 100), multiplier: mult, isCrit: isCrit, critDmg: now.currentStats.critDmg, dealtPct: pctOf(now, "damage_dealt") + bonus, receivedPct: pctOf(t, "damage_received") });
  if (!r.ok) bail(r); return r;
}
function rnAfter(actorId, skill, tids, hits, tc) {
  if (!/^ronova\./.test(skill.id)) return;
  if (skill.id === "ronova.ult") { battle.getActiveCharacters().forEach(function (c) { if (c.teamId !== getC(actorId).teamId) rnClear(c.instanceId); }); return; }
  hits.forEach(function (h) {
    var t = getC(h.targetId); if (!t || !alive(t) || !(h.damage > 0)) return;
    var main = h.targetId === tids[0], n = Math.min(5, rnMark(t) + (skill.id === "ronova.skill" && main ? 2 : 1));
    rnClear(h.targetId); toughMark(h.targetId, actorId, "rn_mark", 3, { n: n, label: "Mark of Death " + n + "/5" });
    if (!main) toughen(actorId, h.targetId, 5, 0, skill.id, tc);
  });
}
function rnOnDefeat(tid, tc) {
  var v = getC(tid);
  battle.getActiveCharacters().forEach(function (c) {
    var k = c.metadata.rnK || 0;
    if (c.characterId !== "genshin.ronova" || c.teamId === v.teamId || !alive(c) || k >= 2) return;
    M(battle.setMeta(c.instanceId, { rnK: k + 1 })); gainCore(c.instanceId, "energy", 10, { sourceId: c.instanceId, reason: "ronova.passive" }, tc);
  });
}
function yaeAfter(actorId, skill, tc) {
  var actor = getC(actorId); if (!actor) return;
  function foesOf(y) { return battle.getActiveCharacters().filter(function (c) { return c.teamId !== y.teamId && alive(c); }); }
  function eff(y, k) { return y.statusEffects.filter(function (e) { return e.effectId === k; })[0]; }
  function strike(yid, t, mult, sid) {
    var y = getC(yid), foe = getC(t.instanceId); if (!y || !alive(y) || !foe || !alive(foe)) return;
    var roll = Damage.rollCrit(y.currentStats.critRate, rng); if (!roll.ok) bail(roll);
    var c = Damage.calculate({ atk: y.currentStats.atk, def: foe.currentStats.def, multiplier: mult, isCrit: roll.isCrit, critDmg: y.currentStats.critDmg, dealtPct: pctOf(y, "damage_dealt"), receivedPct: pctOf(foe, "damage_received") });
    if (!c.ok) bail(c);
    applyDamage(yid, foe.instanceId, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: roll.isCrit, critMultiplier: c.critMultiplier, critRate: y.currentStats.critRate, critDmg: y.currentStats.critDmg, skillId: sid, label: "follow-up" }, tc);
  }
  battle.getActiveCharacters().concat([actor]).filter(function (c, i, a) { return c.characterId === "genshin.yae" && a.map(function (x) { return x.instanceId; }).indexOf(c.instanceId) === i; }).forEach(function (y0) {
    var id = y0.instanceId, y = getC(id), m = eff(y, "yae_sk"), t = m ? m.metadata.t.slice() : [], own = actorId === id;
    function save() {
      var cur = getC(id), e = eff(cur, "yae_sk"), d = eff(cur, "yae_dmg");
      if (e) { if (t.length) M(battle.updateEffect(e.effectInstanceId, { metadata: { t: t.slice() } })); else M(battle.removeEffect(e.effectInstanceId)); }
      else if (t.length) toughMark(id, id, "yae_sk", "permanent", { t: t.slice() });
      if (d) M(battle.removeEffect(d.effectInstanceId));
      if (t.length) { var b = Effects.build({ kind: "damage_dealt", amount: 5 * t.length, effectId: "yae_dmg", duration: "permanent", metadata: { label: "Sacred Shade" } }); if (!b.ok) bail(b); var f = b.def;
        M(battle.addEffect(id, { effectId: f.effectId, effectType: f.effectType, sourceInstanceId: id, duration: f.duration, remainingTurns: f.remainingTurns, stackCount: 1, maxStacks: 1, value: f.value, stackBehavior: f.stackBehavior, metadata: f.metadata })); }
    }
    if (!alive(y)) { if (t.length) { t = []; save(); } return; }
    if (own) {
      if (skill.id === "yae.ult") {
        var n = t.length;
        log("YAE_ULT", id, foesOf(y).map(function (c) { return c.instanceId; }), "Tenko Kenshin · " + n + " đợt sét bổ sung", { n: n });
        for (var w = 0; w < n; w++) foesOf(getC(id)).forEach(function (f) { strike(id, f, 0.9, "yae.ult"); });
        t = t.map(function () { return 3; }); save(); return;
      }
      t = t.map(function (v) { return v - 1; }).filter(function (v) { return v > 0; });
      if (skill.id === "yae.skill") {
        if (t.length < 3) t.push(3); else t[t.indexOf(Math.min.apply(null, t))] = 3;
        log("YAE_SKILL", id, [id], "🌸 Sesshou Sakura " + t.length + "/3", { n: t.length });
      }
      save(); return;
    }
    if (actor.teamId !== y.teamId) return;
    if (skill.type === "ultimate" && /raiden/i.test(actor.characterId)) gainCore(id, "energy", 20, { reason: "action" }, tc);
    var list = foesOf(y); if (!t.length || !list.length) return;
    var tgt = list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
    log("YAE_SAKURA", id, [tgt.instanceId], "⚡ Sesshou Sakura → " + tgt.characterName, { n: t.length });
    strike(id, tgt, [0.7, 0.85, 1][t.length - 1], "yae.sakura");
    gainCore(id, "energy", 5, { reason: "action" }, tc);
  });
}
function luAfter(actorId, skill, tids, tc) {
  var a = getC(actorId); if (!a || !alive(a)) return;
  var all = battle.getActiveCharacters(), foes = all.filter(function (c) { return c.teamId !== a.teamId && alive(c); });
  if (skill.id === "hiyuki.liberation" && a.statusEffects.some(function (e) { return e.effectId === "lu_dom_u"; })) {
    foes.forEach(function (t) {
      var now = getC(actorId), roll = Damage.rollCrit(now.currentStats.critRate, rng); if (!roll.ok) bail(roll);
      var c = Damage.calculate({ atk: now.currentStats.atk, def: t.currentStats.def * (1 - metaSum(now, "defIgn") / 100) * (1 - 0.08 * hyRustN(now)), multiplier: 0.8, isCrit: roll.isCrit, critDmg: now.currentStats.critDmg, dealtPct: pctOf(now, "damage_dealt") + metaSum(now, "ultDealtPct"), receivedPct: pctOf(t, "damage_received") + metaSum(t, "ultTakenPct") });
      if (!c.ok) bail(c);
      applyDamage(actorId, t.instanceId, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: roll.isCrit, critMultiplier: roll.isCrit ? 1 + now.currentStats.critDmg / 100 : 1, effectId: "lucilla_dominion", skillId: skill.id }, tc);
      luHit(now, true, roll.isCrit, tc);
    });
  }
  if (skill.id === "hiyuki.liberation" && a.statusEffects.some(function (e) { return e.effectId === "lu_dom_u"; }) && foes.length) {
    var lc = all.filter(function (z) { return z.teamId === a.teamId && z.characterId === "hsr.lucilla"; })[0];
    if (lc) log("LU_CAST", lc.instanceId, foes.map(function (z) { return z.instanceId; }), "Moonlit Dominion", { k: "dom", hy: actorId });
  }
  if (a.characterId !== "hsr.lucilla") return;
  var k = skill.id.slice(8), v = Object.assign({ n: 0 }, a.metadata.lu), enh = k === "skill" && v.n >= 3;
  log("LU_CAST", actorId, k === "ult" ? foes.map(function (c) { return c.instanceId; }) : tids, enh ? "Silver Moon Covenant" : "Lucilla", { k: enh ? "enh" : k });
  if (k === "basic" && alive(getC(tids[0]))) luFx(actorId, tids[0], "lu_def_basic", "def", -10, "Moonlit DEF Down", {}, tc);
  if (k === "skill") {
    var t = getC(tids[0]); if (!t || !alive(t)) return;
    var hy = t.characterId === "hsr.hiyuki", id = t.instanceId;
    if (enh) { v.n = 0; M(battle.setMeta(actorId, { lu: v })); }
    luFx(actorId, id, "lu_cd", "crit_dmg", enh ? 35 : 25, "Lunar CRIT DMG", {}, tc);
    luFx(actorId, id, "lu_dmg", "damage_dealt", enh ? 25 : 20, "Lunar DMG", {}, tc);
    luFx(actorId, id, "lu_dmg_u", "damage_dealt", 0.001, "Lunar Ultimate DMG / DEF Ignore", { ultDealtPct: (enh ? 30 : 15) + (hy ? 15 : 0), defIgn: (enh ? 15 : 0) + (hy && !enh ? 10 : 0) }, tc);
    /* a new cast replaces the old buff, including its Hiyuki-only CRIT Rate */
    if (hy) {
      luFx(actorId, id, "lu_cr", "crit_rate", 10, "Lunar CRIT Rate", {}, tc);
      if (enh) { var h = globalThis.gaHy(getC(id)); h.d = Math.min(3, h.d + 1); M(battle.setMeta(id, { hy: h })); }
    }
  }
  if (k === "ult") {
    foes.forEach(function (f) { if (alive(getC(f.instanceId))) luFx(actorId, f.instanceId, "lu_def_ult", "def", -20, "Moonlit Dominion DEF Down", {}, tc); });
    all.forEach(function (c) {
      if (c.teamId !== a.teamId || !alive(c)) return;
      luFx(actorId, c.instanceId, "lu_team", "damage_dealt", 20, "Moonlit Dominion", {}, tc);
      if (c.characterId === "hsr.hiyuki") {
        luFx(actorId, c.instanceId, "lu_dom", "crit_dmg", 20, "Moonlit Dominion CRIT DMG", {}, tc);
        luFx(actorId, c.instanceId, "lu_dom_u", "damage_dealt", 0.001, "Moonlit Dominion: Ultimate DMG", { ultDealtPct: 25 }, tc);
      }
    });
    gainCore(actorId, "sp", 1, { sourceId: actorId, reason: "lucilla.ult" }, tc);
  }
  tc.touched = true;
}
function hyHit(srcId, tid, mult, effectId, tc) {
  var a = getC(srcId), t = getC(tid);
  var c = Damage.calculate({ atk: a.currentStats.atk, def: t.currentStats.def * (1 - 0.08 * hyRustN(a)), multiplier: mult, dealtPct: pctOf(a, "damage_dealt"), receivedPct: pctOf(t, "damage_received") });
  if (!c.ok) bail(c);
  applyDamage(srcId, tid, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: false, critMultiplier: 1, dot: true, effectId: effectId, skillId: null }, tc);
  suOn(srcId, "st", tc);
}
function hyChafe(srcId, tid, add, tc, fromSu) {
  var t = getC(tid); if (!t || !alive(t)) return;
  var n = Math.min(6, ((t.metadata.gc && t.metadata.gc.n) || 0) + add);
  var su = !!(fromSu || (t.metadata.gc && t.metadata.gc.su));
  M(battle.setMeta(tid, { gc: { n: n % 6, src: srcId, su: n < 6 && su } }));
  if (n < 6) return;
  log("HY_BURST", srcId, [tid], "Glacio Chafe detonates", {});
  luTeam(getC(srcId).teamId).forEach(function (c) {
    if (getC(srcId).characterId !== "hsr.hiyuki" || !luOnce(c, "br", tc)) return;
    gainCore(c.instanceId, "energy", 5, { sourceId: c.instanceId, reason: "lucilla_passive" }, tc);
    if (alive(getC(tid))) luFx(c.instanceId, tid, "lu_def_chafe", "def", -10, "Keeper of the Moon", {}, tc);
  });
  hyHit(srcId, tid, su ? 1.44 : 1.2, "glacio_chafe_burst", tc);
  if (alive(getC(tid))) { var f = applyEffectCore({ targetId: tid, sourceId: srcId, effectId: "hiyuki_freeze", kind: "freeze", duration: 1 }, tc); if (!f.ok) bail(f); }
}
function hyAfter(actorId, skill, tids, extra, tc) {
  var a = getC(actorId); if (!a || a.characterId !== "hsr.hiyuki") return;
  var h = globalThis.gaHy(a), k = skill.id.slice(7), stacks = { basic: 1, basic_enhanced: 2, skill: 2, quickdraw: 1, jade: 2, ult: 2 }[k] || 0;
  if (k === "basic") h.d = Math.min(3, h.d + 2);
  if (k === "skill") h.d = Math.min(3, h.d + 3);
  if (k === "basic_enhanced") { h.d = 0; h.v = true; }
  if (k === "quickdraw" || k === "jade") h.s = Math.min(3, h.s + (k === "jade" ? 2 : 1));
  if (k === "ult") { h.v = false; h.f = 3; h.x = true; }
  else if (k === "liberation") { h.s = 0; h.f = 0; }
  else if (h.f > 0 && (!extra || h.x)) { h.x = false; h.f -= 1; if (!h.f) h.s = 0; }
  M(battle.setMeta(actorId, { hy: h }));
  if (stacks && a.metadata.suNext) { if (suHas(a, "su_ult")) stacks += 1; M(battle.setMeta(actorId, { suNext: false })); }
  if (stacks) (k === "ult" ? tids : tids.slice(0, 1)).forEach(function (id) { hyChafe(actorId, id, stacks, tc); });
}
function applyEffectCore(spec, tc) {
      var b = Effects.build(spec); if (!b.ok) return b;
      var def = b.def, tid = spec.targetId;
      if (typeof tid !== "string") return fail("BAD_TARGET", "targetId", "must be a string instance id");
      var t = getC(tid); if (!t) return fail("UNKNOWN_TARGET", "targetId", "no character '" + tid + "' in this battle");
      if (!alive(t)) return fail("TARGET_DEFEATED", "targetId", "'" + tid + "' is defeated; effects cannot be applied to it");
      var sid = spec.sourceId == null ? null : spec.sourceId, src = null;
      if (sid !== null) { src = getC(sid); if (!src) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle"); }
      var info = battle.getInfo(), sName = src ? src.characterName : null;
      if (dodgedFrom(sid, tid)) return { ok: true, applied: false, action: "blocked", reason: "dodged", effectInstanceId: null };
      if (!def.positive && Effects.hasKind(t.statusEffects, "status_immunity")) {
        tc.touched = true;
        log("EFFECT_BLOCKED", sid, [tid], t.characterName + " is immune to status effects — " + def.effectId + " was blocked", { effectId: def.effectId, kind: def.kind, reason: "status_immunity" });
        return { ok: true, applied: false, action: "blocked", reason: "status_immunity", effectInstanceId: null };
      }
      if (!def.positive && t.statusEffects.some(function (e) { return e.effectId === "tm_spd" || e.effectId === "tm_uspd"; }) && rng() < 0.1) { tc.touched = true; log("EFFECT_BLOCKED", sid, [tid], t.characterName + " resisted " + def.effectId + " (Kairos)", { effectId: def.effectId, kind: def.kind, reason: "effect_res" }); return { ok: true, applied: false, action: "blocked", reason: "effect_res", effectInstanceId: null }; }
      if (!def.positive && t.statusEffects.some(function (e) { return e.effectId === "nb_res"; }) && rng() < 0.2) { tc.touched = true; log("EFFECT_BLOCKED", sid, [tid], t.characterName + " resisted " + def.effectId + " (Genesis)", { effectId: def.effectId, kind: def.kind, reason: "effect_res" }); return { ok: true, applied: false, action: "blocked", reason: "effect_res", effectInstanceId: null }; }
      if (!def.positive && src && src.teamId !== t.teamId) {
        var gSer = t.characterId === "boss.hourglass-seraph", gLev = t.characterId === "boss.tarpit-leviathan";
        if (gSer || (gLev && def.kind !== DOT_KIND)) {
          tc.touched = true;
          if (gSer && def.kind !== DOT_KIND) M(battle.setMeta(tid, { gawR: (t.metadata.gawR || 0) + 1 }));
          log("EFFECT_BLOCKED", sid, [tid], t.characterName + " is immune — " + def.effectId + " was blocked" + (gSer && def.kind !== DOT_KIND ? " (Reversal " + Math.min(3, (t.metadata.gawR || 0) + 1) + "/3)" : ""), { effectId: def.effectId, kind: def.kind, reason: "status_immunity" });
          return { ok: true, applied: false, action: "blocked", reason: "status_immunity", effectInstanceId: null };
        }
        if (/^boss\.ooze/.test(t.characterId) && (def.kind === "stun" || def.kind === "freeze")) M(battle.setMeta(tid, { gawW: Math.min(5, (t.metadata.gawW || 0) + 1) }));
      }
      if (def.kind === DOT_KIND && def.value.atkSnapshot === null) def.value.atkSnapshot = src ? src.currentStats.atk : 0;
      var meta = def.metadata; meta.appliedTurn = info.turnNumber; meta.appliedAction = info.actionNumber;
      if (info.currentActorId === tid) meta.skipTickTurn = info.turnNumber; /* an effect put on the acting unit during its own turn does not lose a turn immediately */
      var same = t.statusEffects.filter(function (e) { return e.effectId === def.effectId; }), ex = same[0] || null, action, instId, stackCount = 1, replaced = null, atMax = false;
      function add() {
        var r = M(battle.addEffect(tid, { effectId: def.effectId, effectType: def.effectType, sourceInstanceId: sid, duration: def.duration, remainingTurns: def.remainingTurns,
                                          stackCount: 1, maxStacks: def.maxStacks, value: def.value, stackBehavior: def.stackBehavior, metadata: meta }));
        return r.effect.effectInstanceId;
      }
      function longer(oldRem, newRem) { return oldRem === null || newRem === null ? null : Math.max(oldRem, newRem); }
      if (spec.kind === "freeze") { suOn(sid, "fz", tc); if (src && src.teamId !== t.teamId) luTeam(src.teamId).forEach(function (c) { luOnce(c, "st", tc); }); }
      tc.touched = true;
      if (def.stackBehavior === "independent") {
        if (same.length >= def.maxStacks) return { ok: true, applied: false, action: "max_reached", reason: "max_stacks", effectInstanceId: null };
        instId = add(); action = "added"; stackCount = same.length + 1;
      } else if (!ex) { instId = add(); action = "added"; }
      else if (def.stackBehavior === "none") return { ok: true, applied: false, action: "ignored", reason: "already_present", effectInstanceId: ex.effectInstanceId };
      else if (def.stackBehavior === "replace") { replaced = ex.effectInstanceId; M(battle.removeEffect(ex.effectInstanceId)); instId = add(); action = "replaced"; }
      else {
        var rem = longer(ex.remainingTurns, def.remainingTurns), n = ex.stackCount;
        if (def.stackBehavior === "stack") { if (ex.stackCount < ex.maxStacks) n = ex.stackCount + 1; else atMax = true; }
        stackCount = n; instId = ex.effectInstanceId; action = def.stackBehavior === "stack" && n > ex.stackCount ? "stacked" : "refreshed";
        M(battle.updateEffect(instId, { remainingTurns: rem, duration: rem === null ? "permanent" : Math.max(isInt(ex.duration) ? ex.duration : 0, def.duration === "permanent" ? 0 : def.duration), stackCount: n, value: def.value,
                                         metadata: Object.assign({}, ex.metadata, { appliedTurn: meta.appliedTurn, appliedAction: meta.appliedAction }, meta.skipTickTurn !== undefined ? { skipTickTurn: meta.skipTickTurn } : {}) }));
      }
      if (def.category === "stat") refreshStats(tid);
      var cur = battle.findEffect(instId);
      log(def.positive ? "BUFF_APPLIED" : "DEBUFF_APPLIED", sid, [tid], (sName ? sName + " applied " : "") + def.effectId + (sName ? " to " : " on ") + t.characterName + (action === "stacked" ? " (x" + stackCount + ")" : action === "refreshed" ? " (refreshed)" : ""),
          { effectId: def.effectId, kind: def.kind, action: action, stackCount: stackCount, remainingTurns: cur.remainingTurns, duration: cur.duration, positive: def.positive, amount: def.value.amount === undefined ? null : def.value.amount, mode: def.value.mode || null, atMaxStacks: atMax });
      if (!def.positive && sid !== null) { allyDebuffGain(sid, tid); hyRustAdd(sid, tid); }
      return { ok: true, applied: true, action: action, effectInstanceId: instId, replacedInstanceId: replaced, stackCount: stackCount, effect: cur, positive: def.positive };
    }
    function removeEffectCore(effectInstanceId, reason, tc) {
      var e = battle.findEffect(effectInstanceId); if (!e) return fail("UNKNOWN_EFFECT", "effectInstanceId", "no effect '" + String(effectInstanceId) + "' in this match");
      tc.touched = true;
      M(battle.removeEffect(effectInstanceId));
      if (e.effectId === "av_wager" && e.metadata.pool > 0) { var holder = getC(e.targetInstanceId); if (holder) M(battle.setResource(holder.instanceId, "shield", Math.max(0, holder.shield - e.metadata.pool))); }
      var cat = isPlain(e.metadata) ? e.metadata.category : null;
      if (cat === "stat" || cat === null) refreshStats(e.targetInstanceId);
      var t = getC(e.targetInstanceId);
      log(reason === "expired" ? "EFFECT_EXPIRED" : "EFFECT_REMOVED", e.sourceInstanceId, [e.targetInstanceId], e.effectId + (reason === "expired" ? " expired on " : " was removed from ") + (t ? t.characterName : e.targetInstanceId),
          { effectId: e.effectId, reason: reason, effectInstanceId: effectInstanceId });
      return { ok: true, removed: e };
    }
    /* End of the target's turn: every timed effect loses one turn; effects reaching 0 are removed and stats restored. */
    /* ===== Asmoday: Cubes live in metadata/status effects, so snapshots and online sync carry them ===== */
    function asHeld(c) { return c.statusEffects.some(function (e) { return e.effectId === "as_restrict_spd"; }); }
    function asAmp(src, t, dmg, meta) {
      var m = 1, n = t.metadata.asC || 0;
      if (src.characterId === "genshin.asmoday" && !meta.dot) {
        if (asHeld(t)) m *= 1.15;
        if (meta.skillId === "asmoday.ult") m *= 1 + 0.1 * n;
        if (meta.skillId === "asmoday.skill" && n >= 2) m *= 1.6 / 1.25;
      }
      if (t.characterId === "genshin.asmoday" && !meta.dot && src.teamId !== t.teamId) m *= 0.9;
      return Math.round(dmg * m);
    }
    function asDebuff(src, tid, id, kind, amount, turns, label, tc) {
      var r = applyEffectCore({ targetId: tid, sourceId: src, kind: kind, amount: amount, mode: "percent", duration: turns, effectId: id, stackBehavior: "refresh", metadata: { label: label } }, tc); if (!r.ok) bail(r);
    }
    function asAfter(actorId, skill, hits, tc) {
      if (!/^asmoday\./.test(skill.id)) return;
      var held = false;
      hits.forEach(function (h) {
        var t = getC(h.targetId); if (!(h.damage > 0) || !alive(t)) return;
        var was = asHeld(t); held = held || was;
        if (skill.id === "asmoday.ult") { M(battle.setMeta(h.targetId, { asC: 0 })); asDebuff(actorId, h.targetId, "as_decree", "damage_dealt", -15, 2, "Decree: DMG -15%", tc); return; }
        var n = Math.min(3, (t.metadata.asC || 0) + 1); M(battle.setMeta(h.targetId, { asC: n }));
        if (n === 3 && !was && !t.metadata.asCd) {
          asDebuff(actorId, h.targetId, "as_restrict_spd", "spd", -10, 1, "Spatial Restriction: SPD -10%", tc);
          asDebuff(actorId, h.targetId, "as_restrict_dmg", "damage_dealt", -10, 1, "Spatial Restriction: DMG -10%", tc);
        }
      });
      if (held && alive(getC(actorId))) gainCore(actorId, "energy", 5, { sourceId: actorId, reason: "asmoday_passive" }, tc);
    }
    function tickEffects(id) {
      var pre = getC(id); if (!pre) return [];
      var was = asHeld(pre), out = asTick(id);
      if (was && !asHeld(getC(id))) M(battle.setMeta(id, { asC: 0, asCd: 1 })); else if (pre.metadata.asCd) M(battle.setMeta(id, { asCd: 0 }));
      return out;
    }
    function asTick(id) {
      var c = getC(id); if (!c) return [];
      var turn = battle.getInfo().turnNumber, expired = [];
      c.statusEffects.forEach(function (e) {
        if (e.remainingTurns === null || e.duration === "permanent") return;
        if (isPlain(e.metadata) && e.metadata.skipTickTurn === turn) return;
        if (e.remainingTurns - 1 <= 0) expired.push(e.effectInstanceId); else M(battle.updateEffect(e.effectInstanceId, { remainingTurns: e.remainingTurns - 1 }));
      });
      var wasMad = globalThis.gaMgMad(c);
expired.forEach(function (eid) { removeEffectCore(eid, "expired", { touched: true }); });
if (wasMad && !globalThis.gaMgMad(getC(id))) M(battle.setResource(id, "energy", 0));
      return expired;
    }
    function cleanseCore(tid, o, tc) {
      var t = getC(tid); if (!t) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(tid) + "' in this battle");
      var wantPositive = o.positive === true, kinds = Array.isArray(o.kinds) ? o.kinds : null, left = isInt(o.count) && o.count >= 0 ? o.count : Infinity, removed = [];
      t.statusEffects.forEach(function (e) {
        if (left <= 0) return;
        var pos = isPlain(e.metadata) && typeof e.metadata.positive === "boolean" ? e.metadata.positive : e.effectType === "buff";
        if (pos !== wantPositive) return;
        if (kinds && !(isPlain(e.value) && kinds.indexOf(e.value.kind) !== -1) && kinds.indexOf(e.effectId) === -1) return;
        var r = removeEffectCore(e.effectInstanceId, "cleansed", tc); if (r.ok) { removed.push(e.effectId); left--; }
      });
      return { ok: true, removed: removed };
    }

    /* ============================== DAMAGE / DEFEAT ============================== */
    function processDefeat(tid, srcId, overkill, tc) {
      if (getC(tid).metadata.asC || getC(tid).metadata.asCd) M(battle.setMeta(tid, { asC: 0, asCd: 0 }));
if (globalThis.gaMgMad(getC(tid))) M(battle.setResource(tid, "energy", 0));
      tc.touched = true;
      var victim = getC(tid), srcName = srcId ? (getC(srcId) || {}).characterName : null;
      M(battle.markDefeated(tid));
      var c = getC(tid);
      c.statusEffects.forEach(function (e) { removeEffectCore(e.effectInstanceId, "defeated", tc); });
      var en = battle.getTimelineEntry(tid);
      if (en && (en.pendingExtraTurns > 0 || en.actionType !== "normal")) M(battle.setTimelineEntry(tid, { pendingExtraTurns: 0, actionType: "normal" }));
      if (en && en.modifiers.length) M(battle.clearTimelineModifiers(tid));
      win.defeated = true;
      log("CHARACTER_DEFEATED", srcId, [tid], victim.characterName + " was defeated", { overkill: overkill, byActionNumber: battle.getInfo().actionNumber });
      if (srcId && srcId !== tid) { var sc = getC(srcId); if (sc && sc.teamId !== victim.teamId) queueEvent("AFTER_DEFEAT_ENEMY", { sourceId: srcId, targetId: tid, overkill: overkill }); }
      queueEvent("AFTER_ALLY_DEFEAT", { sourceId: srcId, targetId: tid, overkill: overkill });
      rnOnDefeat(tid, tc);
    }
    function mgAfter(skill, actorId, tids, tc, hits) {
      var me = getC(actorId), atk = me.currentStats.atk;
      function put(tid, spec) { var r = applyEffectCore(Object.assign({ targetId: tid, sourceId: actorId }, spec), tc); if (!r.ok) bail(r); }
      if (skill.id === "megumi.skill") log("MG_NUE", actorId, tids, "Nue!", {});
      if (skill.id === "megumi.elephant") log("MG_ELEPHANT", actorId, tids, "Max Elephant!", {});
      if (skill.id === "maho.basic") hits.forEach(function (h) {
        if (h.damage <= 0 || !alive(getC(h.targetId))) return;
        put(h.targetId, { kind: "healing_received", amount: -70, mode: "percent", duration: 3, effectId: "maho_hemo", stackBehavior: "refresh", metadata: { label: "Hemorrhage" } });
        log("MAHO_HEMO", actorId, [h.targetId], "Hemorrhage: healing -70%", {});
      });
      if (skill.id === "maho.skill") {
        log("MAHO_QUAKE", actorId, tids, "Earthquake!", {});
        tids.forEach(function (id) { var t = getC(id); if (!alive(t) || dodgedFrom(actorId, id) || t.metadata.quaked || Effects.hasKind(t.statusEffects, "status_immunity")) return;
          put(id, { kind: "spd", amount: -10, mode: "percent", duration: 2, effectId: "maho_slow", stackBehavior: "refresh" }); M(battle.setMeta(id, { quaked: true })); });
      }
      if (skill.id === "maho.ult") {
                log("MAHO_SLASH", actorId, tids, "World-Cutting Slash!", {});
        tids.forEach(function (id) { var t = getC(id); if (alive(t)) put(id, { kind: "damage_over_time", atkRatio: 0, flat: Math.round(t.maxHP * 0.05), duration: 2, effectId: "maho_bleed", stackBehavior: "stack", maxStacks: 2, metadata: { label: "Bleed" } }); });
      }
      if (skill.id === "megumi.mahoraga") {
        battle.getCharacters().filter(function (c) { return c.teamId === me.teamId; }).forEach(function (c) {
          getC(c.instanceId).statusEffects.forEach(function (e) { removeEffectCore(e.effectInstanceId, "sacrifice", tc); });
          M(battle.updateReviveState(c.instanceId, { canRevive: false, reviveBlocked: true }));
          if (c.instanceId !== actorId && !c.defeated) M(battle.markDefeated(c.instanceId));
        });
        M(battle.transform(actorId, db.get("jjk.mahoraga"))); syncSpeed(actorId, me.currentStats.spd, 109);
        log("MAHO_SUMMON", actorId, [actorId], "The team was sacrificed. Mahoraga has been summoned!", {});
      }
    }
    /* ===== CITLALI: state lives in metadata + status effects, so snapshots and online sync carry it ===== */
    function ciUp(c) { return !!c && c.alive && !c.defeated; }
    function ciMark(tid, sid, id, dur, label, tc) {
      var r = applyEffectCore({ targetId: tid, sourceId: sid, kind: "healing_received", amount: 0.001, effectId: id, duration: dur, stackBehavior: "refresh", metadata: { label: label } }, tc); if (!r.ok) bail(r);
    }
    function ciDrop(tid, id, tc) { getC(tid).statusEffects.forEach(function (e) { if (e.effectId === id) removeEffectCore(e.effectInstanceId, "consumed", tc); }); }
    function ciAura(sid, tid, tc) {
      var t = getC(tid); if (!ciUp(t) || dodgedFrom(sid, tid) || Effects.hasKind(t.statusEffects, "status_immunity")) return;
      ciMark(tid, sid, "ci_cryo", root.GA_CI_CFG.auraTurns, "Cryo Aura", tc);
    }
    /* Called once per damage instance. The Pyro vulnerability added by this Melt never applies to this same hit. */
    function ciMelt(src, tid, dmg, tc) {
      var K = root.GA_CI_CFG, t = getC(tid), def = db.get(src.characterId);
      if (!def || def.element !== "pyro" || src.teamId === t.teamId) return dmg;
      function fx(id) { return t.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      var aura = fx("ci_cryo"); if (fx("ci_pyres")) dmg = Math.round(dmg * (1 + K.pyroShred / 100));
      var used = win && (win.melted || (win.melted = {}));
      if (!aura || (used && used[tid])) return dmg;
      if (used) used[tid] = 1;
      var owner = aura.sourceInstanceId;
      dmg = Math.round(dmg * K.melt);
      ciDrop(tid, "ci_cryo", tc);
      log("CI_MELT", owner, [tid], "❄ MELT: " + t.characterName, {});
      var ci = battle.getActiveCharacters(src.teamId).filter(function (c) { return c.characterId === "genshin.citlali" && ciUp(c) && c.metadata.ciIz > 0; })[0];
      if (ci) {
        if (!Effects.hasKind(t.statusEffects, "status_immunity")) ciMark(tid, ci.instanceId, "ci_pyres", 2, "Pyro RES -20%", tc);
        if (!ci.metadata.ciGain) M(battle.setMeta(ci.instanceId, { ciGain: true, ciNS: Math.min(K.nsMax, (ci.metadata.ciNS || 0) + K.meltNs) }));
      }
      return dmg;
    }
    function ciShields(sid, tc) {
      var K = root.GA_CI_CFG, me = getC(sid), v = Math.round(me.maxHP * K.shieldPct + K.shieldFlat);
      battle.getActiveCharacters(me.teamId).filter(ciUp).forEach(function (a) {
        ciMark(a.instanceId, sid, "ci_shield", K.shieldTurns, "Opal Shield", tc);
        var cur = getC(a.instanceId), old = Math.min(cur.metadata.ciShield || 0, cur.shield);
        M(battle.setResource(a.instanceId, "shield", cur.shield - old + v));
        M(battle.setMeta(a.instanceId, { ciShield: v, ciFull: v, ciSrc: sid }));
        log("SHIELD_CREATED", sid, [a.instanceId], a.characterName + " gained an Opal Shield (" + v + ")", { amount: v });
      });
    }
    function ciAbsorb(tid, absorbed, tc) {
      var c = getC(tid), v = c.metadata.ciShield || 0; if (!v) return;
      var left = Math.max(0, v - absorbed);
      M(battle.setMeta(tid, { ciShield: left }));
      log(left ? "CI_CRACK" : "CI_SHATTER", c.metadata.ciSrc || tid, [tid], c.characterName + (left ? "'s Opal Shield cracked" : "'s Opal Shield shattered"), {});
      if (!left) ciDrop(tid, "ci_shield", tc);
    }
    function ciExpire() {
      battle.getActiveCharacters().forEach(function (c) {
        var v = c.metadata.ciShield || 0;
        if (!v || c.statusEffects.some(function (e) { return e.effectId === "ci_shield"; })) return;
        M(battle.setResource(c.instanceId, "shield", Math.max(0, c.shield - v)));
        M(battle.setMeta(c.instanceId, { ciShield: 0 }));
      });
    }
    /* Shield first, then HP. meta: { baseDamage, afterDefense, isCrit, critMultiplier, critRate, critDmg, skillId, dot, effectId, label } */
    var petHits = null; /* enemies hit during the current pet turn */
    function logPetCounter(by, owner, hit) {
      log("PET_COUNTER", by, [owner], "🔁 Counter Redirected / Chuyển phản đòn → " + getC(owner).characterName, { damage: hit.hpDamage, shieldAbsorbed: hit.shieldAbsorbed });
    }
    /* Guard-type counters (Zani): the pet's owner takes the hit. counter:true stops any counter chain. */
    function petCounters(oid) {
      var hits = petHits; petHits = null;
      Object.keys(hits).forEach(function (zid) {
        var z = getC(zid), o = getC(oid);
        if (!z.metadata.zGuard || !alive(z) || !alive(o) || Effects.restrictions(z.statusEffects).disabled) return;
        M(battle.setMeta(zid, { zGuard: z.metadata.zGuard - 1 }));
        var a = getC(zid), roll = Damage.rollCrit(a.currentStats.critRate, rng); if (!roll.ok) bail(roll);
        var c = Damage.calculate({ atk: a.currentStats.atk, def: o.currentStats.def, multiplier: 0.8, isCrit: roll.isCrit, critDmg: a.currentStats.critDmg,
          dealtPct: pctOf(a, "damage_dealt") + clResonance(a), receivedPct: pctOf(o, "damage_received") }); if (!c.ok) bail(c);
        var h = applyDamage(zid, oid, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: c.isCrit, critMultiplier: c.critMultiplier, skillId: null, label: "zani-counter", counter: true }, tc0);
        logPetCounter(zid, oid, h);
      });
    }
    /* ---- weekly bosses ---- */
    function gawUp(c) { return !!c && c.alive && !c.defeated; }
    function gawAdds(boss) { return battle.getCharacters().filter(function (c) { return c.teamId === boss.teamId && c.instanceId !== boss.instanceId && gawUp(c); }); }
    function gawMod(cur, dmg) {
      if (cur.characterId === "boss.tarpit-leviathan" && gawAdds(cur).length) return Math.round(dmg * 0.6);
      if (cur.characterId === "boss.hourglass-seraph") return Math.round(dmg * 1.45 * (1 - 0.15 * Math.min(3, cur.metadata.gawR || 0)));
      if (/^boss\.fate-pillar/.test(cur.characterId)) return Math.ceil(cur.maxHP / 6);
      if (/^boss\.ooze/.test(cur.characterId)) return Math.round(dmg * (1 + 0.06 * (cur.metadata.gawW || 0)));
      return dmg;
    }
    function gawAfter(cur, hpDamage, dead, srcId, tc) {
      if (/^boss\.ooze/.test(cur.characterId)) {
        var b = battle.getCharacters().filter(function (c) { return c.characterId === "boss.tarpit-leviathan" && gawUp(c); })[0];
        if (dead) M(battle.setMeta(cur.instanceId, { gawDown: battle.getInfo().turnNumber }));
        if (!b || (!hpDamage && !dead)) return;
        var share = Math.min(b.currentHP, Math.round(hpDamage * 0.8) + (dead ? 5000 : 0));
        M(battle.setResource(b.instanceId, "hp", b.currentHP - share));
        log("DAMAGE_DEALT", srcId, [b.instanceId], (dead ? "Ooze destroyed! " : "") + "Ooze link dealt " + share + " damage to " + b.characterName, { damage: share, label: "Ooze link" });
        if (share >= b.currentHP) { processDefeat(b.instanceId, srcId, 0, tc); gawCollapse(b, srcId, tc); }
      } else if (dead && (cur.characterId === "boss.tarpit-leviathan" || cur.characterId === "boss.hourglass-seraph")) gawCollapse(cur, srcId, tc);
    }
    /* Leviathan re-summons every ooze that died on an earlier turn, at full HP */
    function gawResummon(boss, tc) {
      var now = battle.getInfo().turnNumber;
      battle.getCharacters().filter(function (c) { return c.teamId === boss.teamId && /^boss\.ooze/.test(c.characterId) && c.defeated && c.metadata.gawDown < now; }).forEach(function (c) {
        var id = c.instanceId;
        M(battle.markAlive(id, { hp: c.maxHP }));
        M(battle.setMeta(id, { gawW: 0 }));
        M(battle.resetTimelineEntry(id));
        var spd = getC(id).currentStats.spd, bav = Timeline.baseActionValue(spd);
        M(battle.setTimelineEntry(id, { speed: spd, baseActionValue: bav, currentActionValue: bav }));
        tc.touched = true;
        log("CHARACTER_REVIVED", boss.instanceId, [id], boss.characterName + " summoned " + c.characterName + " back", { hp: c.maxHP });
      });
    }
    function gawCollapse(boss, srcId, tc) {
      gawAdds(boss).forEach(function (a) { M(battle.setResource(a.instanceId, "hp", 0)); processDefeat(a.instanceId, srcId, 0, tc); });
    }
    function applyDamage(srcId, tid, dmg, meta, tc) {
      var cur = getC(tid), src = srcId ? getC(srcId) : null, immune = !meta.pierce && Effects.hasKind(cur.statusEffects, "damage_immunity");
      if (immune) dmg = 0; else if (src && metaSum(src, "resPen")) dmg = Math.round(dmg * (1 + metaSum(src, "resPen") / 100));
      if (dmg > 0 && src && src.characterId === "jjk.mahoraga" && src.metadata.maho) dmg = Math.round(dmg * (1 + 0.15 * (src.metadata.maho.off || 0)));
      if (dmg > 0 && src && meta.label !== "team-fua" && TRIO_IDS.indexOf(src.characterId) >= 0) { var fcb = fcBrant(src.teamId); if (fcb && fcb.metadata.fc >= root.GA_BR_CFG.comboMax) dmg = Math.round(dmg * root.GA_BR_CFG.comboBonus); }
      /* Requested balance: +20% outgoing damage for these seven characters.
       Applied once per damage instance, including their attributed summons and DoT. */
      if (dmg > 0 && src && src.teamId !== cur.teamId &&
          ["genshin.ronova", "wuwa.augusta", "wuwa.iuno", "hsr.sparxie",
           "hsr.aha", "original.loico", "genshin.yae"].indexOf(src.characterId) !== -1) {
        dmg = Math.round(dmg * 1.20);
      }
      /* Balance: +10% outgoing damage (stacks multiplicatively with the +20% above). original.loico = Raiden Shogun. */
      if (dmg > 0 && src && src.teamId !== cur.teamId &&
          ["genshin.ronova", "wuwa.augusta", "wuwa.iuno", "hsr.sparxie", "hsr.aha",
           "original.loico", "genshin.yae", "wuwa.phrolova", "hsr.cyrene", "wuwa.cartethyia"].indexOf(src.characterId) !== -1) {
        dmg = Math.round(dmg * 1.10);
      }
      /* Balance: one multiplier per damage instance (crit already included). */
if (dmg > 0 && src) {
if (meta.label === "team-fua") dmg = Math.round(dmg * 0.75); /* Changli / Lupa / Brant follow-ups */
if (src.characterId === "hsr.castorice") dmg = Math.round(dmg * (meta.skillId === "castorice.basic" ? 0.8 : 0.768)); /* -20% nerf on all DMG (non-basic was 0.96) */
if (src.characterId === "hsr.evernight" && meta.skillId !== "evernight.basic") dmg = Math.round(dmg * 0.64); /* 0.8 base x 0.8 nerf */
if (src.characterId === "wuwa.zani") dmg = Math.round(dmg * 1.2);
/* Elation trio balance: one multiplier per hit (Break excluded). Tune here. */
var elBal = { "hsr.aha": 0.6, "hsr.sparxie": 0.6, "hsr.yaoguang": 0.75 }[src.characterId]; if (elBal && meta.label !== "Break") dmg = Math.round(dmg * elBal);
if (meta.skillId === "mavuika.ult" && meta.label !== "Break") dmg = Math.round(dmg * 0.75);
}
if (dmg > 0 && src) dmg = Math.round(dmg * iuHeavy(src, meta));
if (dmg > 0 && src) dmg = asAmp(src, cur, dmg, meta);
      if (dmg > 0 && src && !immune) dmg = spxTeamMods(src, cur, dmg, meta);
      if (dmg > 0 && src && !immune && src.teamId !== cur.teamId) dmg = Math.round(dmg * (src.metadata.ygRP > 0 ? 1.2 : 1) * (cur.metadata.ygWW > 0 ? 1.16 : 1));
      var am = root.gaAdv && root.gaAdv.get(battle); if (am && dmg > 0 && src) dmg = am(src, cur, dmg, meta); /* Adventure Mode only */
      var gb = root.gaBoost && root.gaBoost.get(battle); if (gb && dmg > 0 && src && src.teamId !== cur.teamId) dmg = Math.round(dmg * (src.teamId === "A" ? 1 + gb.dmg : cur.teamId === "A" ? 1 - gb.def : 1));
      if (dmg > 0 && src && !immune && src.teamId !== cur.teamId) dmg = fgShred(src, cur, dmg);
      var fgSb = dmg > 0 && !!src && src.teamId !== cur.teamId && meta.label !== "Break" && !!meta.skillId && fgHas(src, "fg_pray", "fg_sb") && (fgHas(cur, "ga_broken") || !!(win && win.superBreak && win.superBreak[cur.instanceId] === src.instanceId));
      var sbHit = fgSb || (dmg > 0 && isSuperBreak(src, cur)); if (sbHit) dmg = Math.round(dmg * (fgSb ? fgSbMul(src) : 1.75)); /* Firefly Super Break: +75%, applied once per damage instance */
/* The Dahlia: partner enables Super Break (never a second copy of it); Firefly gets x1.2 on hers. */
      if (dmg > 0 && src && !immune && src.teamId !== cur.teamId) {
        if (meta.label !== "Break" && meta.skillId && fgHas(src, "dl_partner")) {
          if (!sbHit && (fgHas(cur, "ga_broken") || !!(win && win.superBreak && win.superBreak[cur.instanceId] === src.instanceId))) { sbHit = true; dmg = Math.round(dmg * fgSbMul(src)); }
          if (sbHit && src.characterId === "hsr.firefly") dmg = Math.round(dmg * 1.2);
        }
        if (fgHas(getC(cur.instanceId), "dl_wilt")) {
          if (sbHit) dmg = Math.round(dmg * 1.3);
          if (!fgHas(getC(cur.instanceId), "fg_def")) { var dd = cur.currentStats.def; dmg = Math.round(dmg * (100 + dd) / (100 + dd * 0.82)); }
        }
      }
if (dmg > 0 && (sbHit || meta.label === "Break") && fgHas(getC(cur.instanceId), "ls_befog")) dmg = Math.round(dmg * root.GA_LS_CFG.befog); /* Befog: once per damage instance */
if (sbHit && src && battle.getActiveCharacters(src.teamId).some(function (x) { return x.characterId === "hsr.lingsha" && alive(x); })) M(battle.setMeta(cur.instanceId, { lsSB: (getC(cur.instanceId).metadata.lsSB || 0) + 1, lsSBby: src.characterId }));
if (sbHit && meta.label !== "Break") dmg = Math.round(dmg * rmBreakMul(src)); /* Break hits already got the Ruan Mei bonus in breakHit */
      if (dmg > 0 && src && !immune && src.teamId !== cur.teamId) dmg = gawMod(cur, dmg);
      /* Boss balance: bosses deal 20% less damage and take 35% more (applies to direct hits and DoT) */
      if (dmg > 0 && src && src.teamId !== cur.teamId) {
        var bossRe = /^boss\.(tarpit-leviathan|hourglass-seraph|ultimate-dummy)$/;
        if (bossRe.test(src.characterId)) dmg = Math.round(dmg * 0.8);
        if (bossRe.test(cur.characterId)) dmg = Math.round(dmg * 1.35);
      }
      tc.touched = true;
      if (petHits && meta.summonId && src && src.teamId !== cur.teamId) petHits[tid] = 1;
      var dodged = false, adapted = false;
      var lastStand = !immune && dmg > 0 && !meta.dot && !!src && src.teamId !== cur.teamId && cur.characterId === "jjk.mahoraga" && cur.statusEffects.some(function (e) { return e.effectId === "mg_laststand"; });
      if (lastStand) dmg = Math.round(dmg * 0.5);
      if (!immune && dmg > 0 && !meta.dot && !meta.pierce && src && src.teamId !== cur.teamId) {
        if (cur.characterId === "jjk.megumi" && alive(cur) && !meta.counter && drawRoll() < (cur.statusEffects.some(function (e) { return e.effectId === "mg_chimera_atk"; }) ? 0.3 : 0.2)) {
          dodged = true; dmg = 0; if (win) (win.dodged || (win.dodged = {}))[tid] = true;
        } else if (cur.characterId === "jjk.mahoraga") {
          var ms = cur.metadata.maho, key = src.instanceId + "|" + (meta.skillId || meta.summonId || meta.label || "attack"), act = battle.getInfo().actionNumber;
          var rec = ms.hits[key] || { n: 0, act: -1 }, fresh = rec.act !== act, n = fresh ? rec.n + 1 : rec.n;
          dmg = Math.round(dmg * (1 - [0, 25, 50, 75][Math.min(n, 4) - 1] / 100));
          if (fresh && dmg > 0) {
            var hs = Object.assign({}, ms.hits); hs[key] = { n: n, act: act }; adapted = n >= 2 && n <= 4;
            M(battle.setMeta(tid, { maho: Object.assign({}, ms, { hits: hs, pts: ms.pts + (adapted ? 1 : 0) }) }));
          }
        }
      }
      if (!dodged && !meta.dot && dmg > 0 && src && src.teamId !== cur.teamId && win && win.dodged) delete win.dodged[tid]; /* a later hit that lands applies its effects normally */
      if (!immune && !dodged && !meta.dot && dmg > 0 && src) dmg = ciMelt(src, tid, dmg, tc);
      if (!immune && !dodged && dmg > 0 && src && src.teamId !== getC(tid).teamId) dmg = xlDmg(src, getC(tid), dmg);
      var shieldBefore = cur.shield, hpBefore = cur.currentHP;
      if (!immune && !dodged && !meta.moon && dmg >= hpBefore + (meta.pierce ? 0 : shieldBefore)) {
        var turnNo = battle.getInfo().turnNumber, keeper = battle.getCharacters().filter(function (c) { return c.characterId === "hsr.castorice" && c.teamId === cur.teamId && c.alive && !c.defeated && (c.metadata.caMoonAt == null || c.metadata.caMoonAt === turnNo); })[0];
        if (cur.metadata.caMoon || keeper) {
          dmg = Math.max(0, hpBefore - 1) + (meta.pierce ? 0 : shieldBefore);
          if (!cur.metadata.caMoon) { M(battle.setMeta(keeper.instanceId, { caMoonAt: turnNo })); M(battle.setMeta(tid, { caMoon: 1 })); }
        }
      }
      var nbSave = false, nbS = cur.statusEffects.filter(function (e) { return e.effectId === "nb_seed"; })[0];
      if (!immune && !dodged && nbS && nbS.metadata.n >= 3 && !cur.metadata.nbSaved && !cur.defeated && !(cur.reviveState && cur.reviveState.reviveCount) && dmg >= hpBefore + (meta.pierce ? 0 : shieldBefore)) { nbSave = true; dmg = Math.max(0, hpBefore - 1) + (meta.pierce ? 0 : shieldBefore); }
      var absorbed = meta.pierce ? 0 : Math.min(shieldBefore, dmg), remaining = dmg - absorbed, hpDamage = Math.min(remaining, hpBefore), overkill = remaining - hpDamage;
      if (absorbed > 0) M(battle.setResource(tid, "shield", shieldBefore - absorbed));
      if (absorbed > 0) ciAbsorb(tid, absorbed, tc);
      var wg = absorbed > 0 && cur.statusEffects.filter(function (e) { return e.effectId === "av_wager" && e.metadata.pool > 0; })[0];
      if (wg) M(battle.updateEffect(wg.effectInstanceId, { metadata: Object.assign({}, wg.metadata, { pool: Math.max(0, wg.metadata.pool - absorbed) }) }));
      if (hpDamage > 0) M(battle.setResource(tid, "hp", hpBefore - hpDamage));
      if (hpDamage > 0 && src && src.teamId !== cur.teamId && ahaOf(src.teamId)) M(battle.setMeta(tid, { ahaD: Math.min(Math.round(cur.maxHP * 0.1), (cur.metadata.ahaD || 0) + Math.round(hpDamage * 0.25)) }));
      var hpAfter = hpBefore - hpDamage, dead = hpAfter <= 0 && !immune;
      if (dead && (cur.characterId === "hsr.yaoguang" || cur.metadata.ygRP || cur.metadata.ygWW)) ahaSet(tid, cur.characterId === "hsr.yaoguang" ? { ygZ: 0, ygRP: 0, ygWW: 0, ahaCB: null } : { ygRP: 0, ygWW: 0 });
      if (src && src.characterId === "hsr.firefly") meta.isCrit = false;
        var hit = { superBreak: sbHit && !dodged && !immune && dmg > 0, targetId: tid, damage: dmg, baseDamage: meta.baseDamage != null ? meta.baseDamage : dmg, isCrit: !!meta.isCrit, critMultiplier: meta.critMultiplier != null ? meta.critMultiplier : 1, afterDefense: meta.afterDefense != null ? meta.afterDefense : dmg,
                  shieldAbsorbed: absorbed, hpDamage: hpDamage, overkill: overkill, shieldBefore: shieldBefore, shieldAfter: shieldBefore - absorbed, hpBefore: hpBefore, hpAfter: dead ? 0 : hpAfter, defeated: dead };
      var data = { skillId: meta.skillId, damage: dmg, shieldAbsorbed: absorbed, hpDamage: hpDamage, overkill: overkill, isCrit: hit.isCrit, hpBefore: hpBefore, hpAfter: hit.hpAfter };
      if (meta.dot) { data.dot = true; data.effectId = meta.effectId; }
      if (immune) data.immune = true;
        if (hit.superBreak) data.superBreak = true;
      if (meta.label) data.label = meta.label;
      if (meta.summonId) data.summonId = meta.summonId;
      var msg = immune ? cur.characterName + " is immune to damage" : meta.dot ? cur.characterName + " took " + dmg + " damage from " + meta.effectId : (meta.sourceLabel || (src ? src.characterName : "Something")) + " dealt " + dmg + " damage to " + cur.characterName;
      log("DAMAGE_DEALT", srcId, [tid], msg, data);
      nbAfterHit(srcId, tid, nbSave, !dodged && !meta.dot && !!src && src.teamId !== cur.teamId, tc);
        if (hit.superBreak) {
          log("SUPER_BREAK", srcId, [tid], "🔥 SUPER BREAK: " + cur.characterName, { damage: dmg });
          var bk = getC(tid).statusEffects.filter(function (e) { return e.effectId === "ga_broken"; })[0];
          if (bk && !(bk.metadata && bk.metadata.superBy)) M(battle.updateEffect(bk.effectInstanceId, { metadata: Object.assign({}, bk.metadata, { superBy: srcId }) }));
        }
      if (hit.isCrit) log("CRITICAL_HIT", srcId, [tid], "Critical hit on " + cur.characterName, { critMultiplier: hit.critMultiplier, critRate: meta.critRate != null ? meta.critRate : (src ? src.currentStats.critRate : 0), critDmg: meta.critDmg != null ? meta.critDmg : (src ? src.currentStats.critDmg : 0) }); /* follow-up hits may omit crit info; undefined here aborted the whole action */
      if (absorbed > 0) log("SHIELD_ABSORBED", srcId, [tid], cur.characterName + "'s shield absorbed " + absorbed + " damage", { absorbed: absorbed, shieldBefore: shieldBefore, shieldAfter: hit.shieldAfter, overflow: remaining });
      if (dmg > 0) {
        var ev = { sourceId: srcId, targetId: tid, damage: dmg, isCrit: hit.isCrit, skillId: meta.skillId === undefined ? null : meta.skillId, dot: !!meta.dot };
        if (srcId) queueEvent("AFTER_DEAL_DAMAGE", ev);
        queueEvent("AFTER_RECEIVE_DAMAGE", ev);
        if (hit.isCrit && srcId) queueEvent("AFTER_CRITICAL_HIT", ev);
      }
      if (dead && graceSave(tid, tc)) { dead = false; hit.defeated = false; hit.hpAfter = getC(tid).currentHP; }
      if (dead && skSave(tid, tc)) { dead = false; hit.defeated = false; hit.hpAfter = getC(tid).currentHP; }
      if (dead) processDefeat(tid, srcId, overkill, tc);
      gawAfter(cur, hpDamage, dead, srcId, tc);
      if (dead && getC(tid).characterId === "wuwa.shorekeeper") skSync(tc);
      if (adapted && alive(getC(tid))) { log("MAHO_ADAPT", tid, [tid], "☸ Mahoraga adapted", {}); healCore(tid, tid, Math.round(getC(tid).maxHP * 0.05), "adaptation", tc); }
      if (lastStand && alive(getC(tid))) healCore(tid, tid, Math.round(getC(tid).maxHP * 0.02), "last stand", tc);
      var lsNow = getC(tid);
      if (lsNow.characterId === "jjk.mahoraga" && alive(lsNow) && lsNow.currentHP < 1500 && lsNow.metadata.maho && !lsNow.metadata.maho.ls) {
        M(battle.setMeta(tid, { maho: Object.assign({}, lsNow.metadata.maho, { ls: true }) }));
        applyEffectCore({ targetId: tid, sourceId: tid, kind: "healing_received", amount: 0.000001, duration: 1, effectId: "mg_laststand", metadata: { label: "Last Stand" } }, tc || { touched: true });
      }
      if (dodged && alive(getC(srcId))) {
        log("MG_DODGE", tid, [srcId], "Shadow Evasion! Megumi dodged and countered", {});
        var back = Damage.calculate({ atk: getC(tid).currentStats.atk, def: getC(srcId).currentStats.def, multiplier: 1, dealtPct: pctOf(getC(tid), "damage_dealt"), receivedPct: pctOf(getC(srcId), "damage_received") });
        var ch = applyDamage(tid, srcId, back.damage, { baseDamage: back.baseDamage, afterDefense: back.afterDefense, critMultiplier: 1, skillId: "megumi.evasion", counter: true }, tc);
        if (meta.summonId) logPetCounter(tid, srcId, ch);
        gainCore(tid, "energy", 20, { sourceId: tid, reason: "evasion" }, tc);
        if (ch.defeated) reward("onDefeatEnemy", tid, srcId, rules.onDefeatEnemy, tc);
      }
      return hit;
    }
    /* Toughness & Break: kept as status effects, so snapshots / restore / online sync carry them. ga_broken lasts the target's next turn. */
    function toughMark(tid, sid, id, dur, meta) {
      var b = Effects.build({ kind: "healing_received", amount: 0.001, effectId: id, duration: dur, metadata: meta }); if (!b.ok) bail(b);
      var d = b.def; M(battle.addEffect(tid, { effectId: d.effectId, effectType: d.effectType, sourceInstanceId: sid, duration: d.duration, remainingTurns: d.remainingTurns, stackCount: 1, maxStacks: 1, value: d.value, stackBehavior: d.stackBehavior, metadata: d.metadata }));
    }
    /* Ruan Mei's Break buff (battle-start or Skill Break Effect): x1.3 Toughness, Break and Super Break damage. Never stacks. */
    function rmBreakMul(c) { return c && c.statusEffects.some(function (e) { return e.effectId === "rm_open" || e.effectId === "rm_be"; }) ? 1.3 : 1; }
    function breakHit(sid, tid, ratio, skillId, tc) {
      var st = getC(sid).currentStats, dmg = Math.round(st.atk * ratio * (1 + ((st.breakEffect || 0) + metaSum(getC(sid), "breakPct")) / 100) * (1 + metaSum(getC(tid), "breakTakenPct") / 100) * rmBreakMul(getC(sid)));
      applyDamage(sid, tid, dmg, { baseDamage: dmg, skillId: skillId, label: "Break" }, tc);
      var me = getC(sid), n = battle.getInfo().actionNumber;
      if (alive(me) && battle.getActiveCharacters().some(function (c) { return c.characterId === "hsr.ruanmei" && c.teamId === me.teamId && alive(c); }) && !battle.getLog({ eventType: "RM_BREAK_EN" }).some(function (l) { return l.sourceInstanceId === sid && l.data && l.data.n === n; })) {
        gainCore(sid, "energy", 5, { sourceId: sid, reason: "rm_break" }, tc);
        log("RM_BREAK_EN", sid, [sid], me.characterName + " +5 Energy (Ruan Mei)", { n: n });
      }
    }
    /* Firefly Super Break. The mark lives on the target's ga_broken effect (superBy), so it ends with the Break and travels with snapshots / online sync.
       win.superBreak covers the hit that causes the Break: toughness is only removed after the damage, so it is predicted here for this action only. */
    function isSuperBreak(src, t) {
        if (!src || src.characterId !== "hsr.firefly" || src.teamId === t.teamId) return false;
        if (win && win.superBreak && win.superBreak[t.instanceId] === src.instanceId) return true; /* the hit that causes the Break */
        return t.statusEffects.some(function (e) { return e.effectId === "ga_broken"; }); /* broken by anyone */
      }
      function predictSuperBreak(actorId, primaryId, md) {
      var me = getC(actorId); if (me.characterId !== "hsr.firefly") return;
      battle.getActiveCharacters().forEach(function (c) {
        if (c.teamId === me.teamId || !alive(c)) return;
        var amount = c.instanceId === primaryId ? md.toughness : md.toughnessOthers;
        if (!amount || c.statusEffects.some(function (e) { return e.effectId === "ga_broken"; })) return;
        amount = Math.round(amount * rmBreakMul(me) * fgTough(me));
        var m = c.statusEffects.filter(function (e) { return e.effectId === "ga_toughness"; })[0];
        if ((m ? m.metadata.left : 80) <= amount) (win.superBreak || (win.superBreak = {}))[c.instanceId] = actorId;
      });
    }
    function fgHas(c, a, b) { return !!c && c.statusEffects.some(function (e) { return e.effectId === a || e.effectId === b; }); }
    function fgTough(c) { return fgHas(c, "fg_pray") ? 1.5 : fgHas(c, "dl_partner") ? 1.25 : 1; }
    /* DEF -40% while the fg_def debuff is on the target; applied by the first hit of a Prayer holder. */
    function fgShred(src, cur, dmg) {
      if (fgHas(src, "fg_pray") && !fgHas(cur, "fg_def")) toughMark(cur.instanceId, src.instanceId, "fg_def", 2, { label: "DEF -40%" });
      if (!fgHas(getC(cur.instanceId), "fg_def")) return dmg;
      var d = cur.currentStats.def; return Math.round(dmg * (100 + d) / (100 + d * 0.6));
    }
    function fgSbMul(src) {
      var be = (src.currentStats.breakEffect || 0) + metaSum(src, "breakPct");
      return (src.characterId === "hsr.firefly" ? 1.75 : 1.4) + Math.min(be, 200) / 400;
    }
    function toughen(sid, tid, amount, bonus, skillId, tc) {
      var t = getC(tid); if (!alive(t) || dodgedFrom(sid, tid)) return;
      function get(id) { return t.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      if (get("ga_broken")) { if (bonus) breakHit(sid, tid, bonus / 100, skillId, tc);
        var cl = get("fg_cloud");
        if (cl && amount && cl.metadata.left > 0) {
          var rest = cl.metadata.left - Math.round(amount * rmBreakMul(getC(sid)) * fgTough(getC(sid)));
          M(battle.updateEffect(cl.effectInstanceId, { metadata: { left: Math.max(0, rest), max: 20, label: "Cloudflame" } }));
          if (rest <= 0 && alive(getC(tid))) breakHit(sid, tid, 1.2, "fugue.cloudflame", tc);
        }
        return; }
      if (!amount) return;
      amount = Math.round(amount * rmBreakMul(getC(sid)) * fgTough(getC(sid)));
      var m = get("ga_toughness"), left = (m ? m.metadata.left : 80) - amount, meta = { left: left > 0 ? left : 80 };
      if (m) M(battle.updateEffect(m.effectInstanceId, { metadata: meta })); else toughMark(tid, sid, "ga_toughness", "permanent", meta);
      if (left <= 0) { var ext = getC(sid).statusEffects.some(function (e) { return e.effectId === "rm_res"; }); var bm = ext ? { rmExt: 1 } : {};
        if (getC(sid).characterId === "hsr.firefly") { bm.superBy = sid; }
        toughMark(tid, sid, "ga_broken", ext ? 2 : 1, bm);
        if (battle.getActiveCharacters().some(function (c) { return c.characterId === "hsr.fugue" && c.teamId === getC(sid).teamId && alive(c); })) {
          var old = get("fg_cloud"), cm = { left: 20, max: 20, label: "Cloudflame" };
          if (old) M(battle.updateEffect(old.effectInstanceId, { metadata: cm })); else toughMark(tid, sid, "fg_cloud", ext ? 2 : 1, cm);
        }
        breakHit(sid, tid, 1, skillId, tc); }
    }
    /* Verina's Grace of Life: once per Verina per battle (read from the log, so snapshots and online stay in step). */
    /* ---- The Shorekeeper. State lives in her metadata and normal status effects, so snapshots/online stay in step. ---- */
    /* Iuno. State in metadata so snapshots/online stay in step. Heavy Attack = an ally's Skill. */
    function iuHeavy(src, meta) {
      var b = src && src.metadata.iu; if (!b || !/\.skill$/.test(meta.skillId || "")) return 1;
      var aug = src.characterId === "wuwa.augusta", p = (b.t > 0 ? 30 + (aug ? 10 : 0) : 0) + (b.tide > 0 ? 20 : 0) + (b.ult > 0 ? 20 : 0);
      if (src.shield > 0) p += 10 + (aug ? (b.t > 0 ? 20 : 10) : 0);
      return 1 + p / 100;
    }
    function iuAct(actorId, skill, tids, tc) {
      var all = battle.getActiveCharacters().filter(function (c) { return c.alive && !c.defeated; });
      all.filter(function (c) { return c.characterId === "wuwa.iuno"; }).forEach(function (k0) {
        var id = k0.instanceId, k = getC(id), st = Object.assign({ moon: 2, used: 0, init: 0 }, k.metadata.iuno);
        var team = all.filter(function (c) { return c.teamId === k.teamId; });
        var best = team.filter(function (c) { return c.instanceId !== id; }).sort(function (a, b) { return (b.characterId === "wuwa.augusta") - (a.characterId === "wuwa.augusta") || b.currentStats.atk - a.currentStats.atk; })[0] || k;
        function fx(kind, to) { log("IU_FX", id, to, "🌙 " + kind + " · Moonlight " + st.moon + "/6 · Coordination " + (2 - st.used), { k: kind }); tc.touched = true; }
        function buff(tid, set, pct) {
          var c = getC(tid), b = Object.assign({ t: 0, tide: 0, ult: 0, sh: 0, left: 0 }, c.metadata.iu), v = pct ? Math.round(k.maxHP * pct) : 0;
          if (v) { M(battle.setResource(tid, "shield", c.shield - Math.min(c.shield, b.sh) + v)); b.sh = v; b.left = 2; }
          M(battle.setMeta(tid, { iu: Object.assign(b, set) }));
        }
        function hit(t, mult, label) {
          var me = getC(id), f = getC(t); if (!f || !f.alive || f.defeated) return;
          var roll = Damage.rollCrit(me.currentStats.critRate, rng); if (!roll.ok) bail(roll);
          var d = Damage.calculate({ atk: me.currentStats.atk, def: f.currentStats.def, multiplier: mult, isCrit: roll.isCrit, critDmg: me.currentStats.critDmg }); if (!d.ok) bail(d);
          applyDamage(id, t, d.damage, { baseDamage: d.baseDamage, afterDefense: d.afterDefense, isCrit: roll.isCrit, label: label, skillId: "iuno.follow" }, tc);
        }
        if (!st.init) { st.init = 1; buff(best.instanceId, {}, 0.10); }
        var act = getC(actorId), b = act && act.metadata.iu;
        if (actorId === id) {
          st.used = 0;
          if (skill.id === "iuno.basic") st.moon += 1;
          if (skill.id === "iuno.skill") { st.moon += 2; buff(best.instanceId, { t: 2 }, 0.15); var r = applyEffectCore({ targetId: best.instanceId, sourceId: id, kind: "atk", amount: 15, mode: "percent", duration: 2, effectId: "iu_atk", stackBehavior: "refresh", metadata: { label: "Blessing of the Moon" } }, tc); if (!r.ok) bail(r); }
          if (skill.id === "iuno.ult") { st.moon += 3; team.forEach(function (c) { buff(c.instanceId, { ult: 2 }, 0.12); }); if (best.characterId === "wuwa.augusta") gainCore(best.instanceId, "energy", 20, { sourceId: id, reason: "iuno_ult" }, tc); tids.forEach(function (t) { toughen(id, t, 35, 0, skill.id, tc); }); }
          fx(skill.type, skill.type === "ultimate" ? tids : tids.concat(best.instanceId));
        } else if (act && act.teamId === k.teamId && b && b.t > 0 && skill.type === "skill" && st.used < 2 && tids[0]) {
          var aug = act.characterId === "wuwa.augusta";
          st.used++; if (aug) st.moon++;
          hit(tids[0], aug ? 1.1 : 0.8, "iu-coord"); toughen(id, tids[0], 10, 0, "iuno.follow", tc);
          if (aug) [actorId, id].forEach(function (x) { gainCore(x, "energy", 10, { sourceId: id, reason: "resonance" }, tc); });
          fx(aug ? "resonance" : "coord", [tids[0], actorId]);
        }
        st.moon = Math.min(6, st.moon);
        if (actorId === id && st.moon >= 6 && tids[0]) {
          st.moon = 0;
          all.filter(function (c) { return c.teamId !== k.teamId; }).forEach(function (f) { hit(f.instanceId, f.instanceId === tids[0] ? 2.8 : 1, "Lunar Tide"); });
          toughen(id, tids[0], 30, 0, "iuno.follow", tc);
          buff(best.instanceId, { tide: 1 }, 0.15); gainCore(id, "energy", 25, { sourceId: id, reason: "lunar_tide" }, tc);
          fx("tide", [tids[0], best.instanceId]);
        }
        M(battle.setMeta(id, { iuno: st }));
      });
      /* durations tick after the buffed ally's own action */
      var a = getC(actorId), x = a && a.metadata.iu;
      if (x && a.characterId !== "wuwa.iuno") {
        var n = { t: Math.max(0, x.t - 1), tide: Math.max(0, x.tide - 1), ult: Math.max(0, x.ult - 1), sh: x.sh, left: Math.max(0, x.left - 1) };
        if (!n.left && n.sh) { M(battle.setResource(actorId, "shield", Math.max(0, a.shield - n.sh))); n.sh = 0; }
        M(battle.setMeta(actorId, { iu: n }));
      }
    }
    function skUp(c) { return !!c && c.alive && !c.defeated; }
    function skSync(tc) {
      var K = root.GA_SK_CFG, all = battle.getActiveCharacters();
      all.forEach(function (a) {
        var keepers = all.filter(function (k) { return k.characterId === "wuwa.shorekeeper" && k.teamId === a.teamId && skUp(k) && k.metadata.skLeft > 0; });
        var src = keepers[0], evo = keepers.some(function (k) { return k.metadata.skEvo; });
        [["sk_cr", "crit_rate", K.cr, !!src, "Stellarealm CRIT Rate"], ["sk_cd", "crit_dmg", K.cd, evo, "Stellarealm CRIT DMG"]].forEach(function (b) {
          var cur = getC(a.instanceId), has = cur.statusEffects.filter(function (e) { return e.effectId === b[0]; });
          var want = b[3] && skUp(cur) && cur.characterId !== "hsr.firefly"; /* Firefly never crits: keep her mechanic intact */
          if (!want) has.forEach(function (e) { M(battle.removeEffect(e.effectInstanceId)); tc.touched = true; });
          else if (!has.length) { var r = applyEffectCore({ targetId: a.instanceId, sourceId: src.instanceId, kind: b[1], amount: b[2], mode: "flat", duration: 99, effectId: b[0], stackBehavior: "refresh", metadata: { label: b[4] } }, tc); if (!r.ok) bail(r); }
        });
      });
    }
    function skSave(tid, tc) {
      var t = getC(tid);
      if (battle.getLog({ eventType: "SHORE_SAVE" }).some(function (l) { return l.targetInstanceIds.indexOf(tid) >= 0; })) return false;
      var k = battle.getActiveCharacters().filter(function (c) { return c.characterId === "wuwa.shorekeeper" && c.teamId === t.teamId && c.instanceId !== tid && skUp(c) && c.metadata.skLeft > 0; })[0];
      if (!k) return false;
      M(battle.setResource(tid, "hp", Math.max(1, Math.round(t.maxHP * root.GA_SK_CFG.save / 100 * HEAL_BUFF))));
      tc.touched = true;
      log("SHORE_SAVE", k.instanceId, [tid], "🦋 Superstring Theory saved " + t.characterName, {});
      return true;
    }
    function skAct(actorId, skill, tc) {
      var K = root.GA_SK_CFG, actor = getC(actorId); if (!actor) return;
      function team() { return battle.getActiveCharacters().filter(function (c) { return c.teamId === actor.teamId && skUp(c); }); }
      if (skill.id === "shorekeeper.ult") team().forEach(function (c) { var sh = Math.round(c.maxHP * 0.1); if (c.shield < sh) M(battle.setResource(c.instanceId, "shield", sh)); });
      if (skill.id === "shorekeeper.skill") {
        var low = team().sort(function (a, b) { return a.currentHP / a.maxHP - b.currentHP / b.maxHP; })[0];
        if (low) healCore(actorId, low.instanceId, low.maxHP * K.bonusHeal / 100, "skill:shorekeeper.bonus", tc);
      }
      team().forEach(function (k) {
        if (k.characterId !== "wuwa.shorekeeper") return;
        var m = getC(k.instanceId).metadata, left = m.skLeft || 0, casts = m.skCasts || 0, evo = !!m.skEvo;
        if (k.instanceId === actorId && skill.id === "shorekeeper.ult") { M(battle.setMeta(actorId, { skLeft: K.turns, skCasts: 0, skEvo: false })); tc.touched = true; return; }
        if (left <= 0) return;
        if ((skill.type === "skill" || skill.type === "ultimate") && skill.id !== "phoebe.switch") {
          casts++;
          if (!evo && casts >= K.need) { evo = true; log("SHORE_EVOLVE", k.instanceId, [k.instanceId], "✦ Stellarealm evolved", {}); }
        }
        if (k.instanceId === actorId) { left--; if (!left) { casts = 0; evo = false; log("SHORE_END", k.instanceId, [k.instanceId], "Stellarealm faded", {}); } }
        M(battle.setMeta(k.instanceId, { skLeft: left, skCasts: casts, skEvo: evo })); tc.touched = true;
      });
      skSync(tc);
    }
    /* Tidal Return. skSeen = enemies that finished a normal turn this round; skSkip = the current round is the cooldown round. */
    function skRound(actorId, tc) {
      var K = root.GA_SK_CFG;
      battle.getActiveCharacters().forEach(function (k0) {
        if (k0.characterId !== "wuwa.shorekeeper") return;
        var k = getC(k0.instanceId), foes = battle.getActiveCharacters().filter(function (c) { return c.teamId !== k.teamId && skUp(c); });
        if (!foes.length) return;
        var seen = (k.metadata.skSeen || []).slice(), actor = getC(actorId);
        if (actor && actor.teamId !== k.teamId && seen.indexOf(actorId) < 0) seen.push(actorId);
        tc.touched = true;
        if (!foes.every(function (f) { return seen.indexOf(f.instanceId) >= 0; })) { M(battle.setMeta(k.instanceId, { skSeen: seen })); return; }
        if (k.metadata.skSkip) { M(battle.setMeta(k.instanceId, { skSeen: [], skSkip: false })); return; }
        if (!skUp(k)) { M(battle.setMeta(k.instanceId, { skSeen: [] })); return; }
        M(battle.setMeta(k.instanceId, { skSeen: [], skSkip: true }));
        var team = battle.getActiveCharacters(k.teamId).filter(skUp);
        log("SHORE_TIDE", k.instanceId, team.map(function (c) { return c.instanceId; }), "🌊 Tidal Return", {});
        team.forEach(function (c) {
          var miss = c.maxHP - c.currentHP;
          if (miss > 0) healCore(k.instanceId, c.instanceId, miss * (c.slot === 0 ? K.tideLead : K.tideRest) / 100, "passive:shorekeeper.tide", tc);
        });
      });
    }
    function graceSave(tid, tc) {
      var t = getC(tid), used = battle.getLog({ eventType: "VERINA_SAVE" });
      var v = battle.getActiveCharacters().filter(function (c) { return c.characterId === "wuwa.verina" && c.teamId === t.teamId && c.instanceId !== tid && alive(c) && !used.some(function (l) { return l.sourceInstanceId === c.instanceId; }); })[0];
      if (!v) return false;
      var K = root.GA_VR_CFG;
      M(battle.setResource(tid, "hp", Math.max(1, Math.round(t.maxHP * K.saveHeal / 100 * HEAL_BUFF))));
      M(battle.setResource(tid, "shield", getC(tid).shield + Math.round(t.maxHP * K.saveShield / 100)));
      tc.touched = true;
      log("VERINA_SAVE", v.instanceId, [tid], "🌸 Grace of Life saved " + t.characterName, {});
      return true;
    }
    function metaSum(c, key) { return c.statusEffects.reduce(function (s, x) { return s + (x.metadata && isNum(x.metadata[key]) ? x.metadata[key] : 0); }, 0); }
    /* A field effect may answer each DoT instance with one direct hit. It is not a DoT and raises no DoT, so it cannot loop. */
    function dotEcho(id, tc) {
      var t = getC(id); if (!alive(t)) return;
      t.statusEffects.forEach(function (z) {
        var m = z.metadata || {}, spec = m.echo, cur = getC(id); if (!spec || !alive(cur)) return;
        var src = getC(z.sourceInstanceId), used = m.echoUsed || 0; if (!alive(src) || used >= spec.cap) return;
        var calc = Damage.calculate({ atk: src.currentStats.atk, def: cur.currentStats.def, multiplier: spec.ratio, dealtPct: pctOf(src, "damage_dealt"), receivedPct: pctOf(cur, "damage_received") }); if (!calc.ok) bail(calc);
        M(battle.updateEffect(z.effectInstanceId, { metadata: Object.assign({}, m, { echoUsed: used + 1 }) }));
        applyDamage(src.instanceId, id, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: false, critMultiplier: 1, skillId: null, label: "echo" }, tc);
        if (spec.energy) gainCore(src.instanceId, "energy", spec.energy, { sourceId: src.instanceId, reason: "echo" }, tc);
      });
    }
    function dotCalc(e, t) {
      var v = e.value, atk = isNum(v.atkSnapshot) ? v.atkSnapshot : 0, per = (atk * (v.atkRatio || 0) + (v.flat || 0)) * (isInt(e.stackCount) ? e.stackCount : 1);
      var src = e.sourceInstanceId ? getC(e.sourceInstanceId) : null;
      return Damage.calculate({ atk: per, def: e.effectId === "maho_bleed" ? 0 : t.currentStats.def, multiplier: 1, dealtPct: (src && alive(src) ? pctOf(src, "damage_dealt") + metaSum(src, "dotDealtPct") : 0), receivedPct: pctOf(t, "damage_received") + metaSum(t, "dotTakenPct") });
    }
    /* Damage over time activates at the START of the affected character's own (regular) turn, in the order it was applied. */
    function processDots(id, tc) {
      var gc = getC(id).metadata.gc; if (gc && gc.n > 0 && alive(getC(id))) hyHit(gc.src, id, 0.25 * gc.n, "glacio_chafe", tc);
var dots = getC(id).statusEffects.filter(function (e) { return e.effectType === "damage_over_time"; });
      for (var i = 0; i < dots.length; i++) {
        var cur = getC(id); if (!alive(cur)) break;
        var calc = dotCalc(dots[i], cur); if (!calc.ok) bail(calc);
        applyDamage(dots[i].sourceInstanceId, id, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: false, critMultiplier: 1, dot: true, effectId: dots[i].effectId, skillId: null }, tc);
        var ds = dots[i].sourceInstanceId && getC(dots[i].sourceInstanceId), de = ds && root.GachaArena.CharacterDB.get(ds.characterId); if (de && /^(ice|glacio|cryo)$/.test(de.element)) suOn(ds.instanceId, "st", tc);
        dotEcho(id, tc);
      }
      var fz = getC(id);
if (alive(fz) && fz.metadata.frz && fz.metadata.frzSrc) { var ph = getC(fz.metadata.frzSrc); if (ph && alive(ph)) {
var fc = Damage.calculate({ atk: ph.currentStats.atk, def: fz.currentStats.def, multiplier: 0.12 * fz.metadata.frz * ((ph.metadata.phAmpUntil || 0) > (ph.metadata.phTurns || 0) ? 1.3 : 1), dealtPct: pctOf(ph, "damage_dealt"), receivedPct: pctOf(fz, "damage_received") }); if (!fc.ok) bail(fc);
applyDamage(ph.instanceId, id, fc.damage, { baseDamage: fc.baseDamage, afterDefense: fc.afterDefense, isCrit: false, critMultiplier: 1, dot: true, effectId: "spectro_frazzle", skillId: null }, tc); } }
var now = getC(id), a = alive(now) && now.statusEffects.filter(function (e) { return e.effectId === "bs_arcana"; })[0];
      if (a) {
        var n = a.stackCount, gain = Math.min(3, dots.filter(function (e) { return e.effectId !== "bs_arcana"; }).length);
        if (!now.statusEffects.some(function (e) { return e.effectId === "bs_epiphany"; })) n -= Math.floor(n / 2);
        M(battle.updateEffect(a.effectInstanceId, { stackCount: Math.min(root.GA_BS_CFG.max, n + gain) }));
      }
    }

    /* ============================== HEALING / REVIVAL ============================== */
    /* Healing buff: Verina, Gallagher and Shorekeeper restore 30% more. Applied only here (Photosynthesis has no source, so it is matched by reason). */
    var HEAL_BUFF = 1.3, HEAL_BUFFED = ["wuwa.verina", "hsr.gallagher", "wuwa.shorekeeper"];
    function healCore(srcId, tid, raw, reason, tc) {
      var t = getC(tid), src = srcId ? getC(srcId) : null, recv = pctOf(t, "healing_received");
      if (reason === "photosynthesis" || (src && HEAL_BUFFED.indexOf(src.characterId) >= 0)) raw *= HEAL_BUFF;
      var hb = root.gaBoost && root.gaBoost.get(battle); if (hb && t.teamId === "A") raw *= 1 + hb.heal;
      var amount = Math.round(Math.max(0, raw * factor(recv))), healed = Math.min(amount, Math.max(0, t.maxHP - (t.metadata.ahaD || 0) - t.currentHP)), overheal = amount - healed;
      tc.touched = true;
      if (healed > 0) M(battle.setResource(tid, "hp", t.currentHP + healed));
      var hpAfter = getC(tid).currentHP;
      log("CHARACTER_HEALED", srcId, [tid], (src ? src.characterName + " healed " + t.characterName + " for " : t.characterName + " recovered ") + healed + " HP" + (overheal > 0 ? " (" + overheal + " overheal)" : ""),
          { amount: amount, healed: healed, overheal: overheal, rawAmount: round6(raw), healingReceivedPct: recv, hpBefore: t.currentHP, hpAfter: hpAfter, reason: reason || null });
      if (healed > 0) queueEvent("AFTER_HEAL", { sourceId: srcId, targetId: tid, amount: healed, overheal: overheal });
      return { targetId: tid, amount: amount, healed: healed, overheal: overheal, hpBefore: t.currentHP, hpAfter: hpAfter };
    }
    function reviveCheck(t, srcId) {
      if (!t) return fail("UNKNOWN_TARGET", "targetId", "no such character in this battle");
      if (!t.defeated) return fail("REVIVE_TARGET_ALIVE", "targetId", "'" + t.instanceId + "' is not defeated");
      var team = battle.getTeam(t.teamId); if (!team || team.teamStatus !== "active") return fail("REVIVE_TEAM_ELIMINATED", "targetId", "the character's team is no longer active");
      var rs = t.reviveState;
      if (rs.reviveBlocked || !rs.canRevive) return fail("REVIVE_BLOCKED", "targetId", "'" + t.instanceId + "' cannot be revived");
      if (rs.reviveCount >= rs.maxRevives) return fail("REVIVE_LIMIT_REACHED", "targetId", "'" + t.instanceId + "' was already revived " + rs.reviveCount + "/" + rs.maxRevives + " time(s)");
      if (win && win.revived[t.instanceId]) return fail("REVIVE_ALREADY_APPLIED", "targetId", "'" + t.instanceId + "' was already revived by this action");
      return null;
    }
    function reviveCore(srcId, tid, hpPercent, advancePct, tc) {
      if (battle.getCharacter(tid).characterId === "hsr.castorice") M(battle.setMeta(tid, { caNB: 0, caNW: false, caDE: 0 }));
      if (battle.getCharacter(tid).characterId === "hsr.evernight") M(battle.setMeta(tid, { evM: 2, evE: 0, evOn: false, evN: 0, evS: 0 }));
      var t = getC(tid), bad = reviveCheck(t, srcId); if (bad) return bad;
      var hp = Math.min(t.maxHP, Math.max(1, Math.round(t.maxHP * hpPercent / 100))), src = srcId ? getC(srcId) : null;
      tc.touched = true;
      win.revived[tid] = 1;
      M(battle.markAlive(tid, { hp: hp }));
      var rs = t.reviveState, info = battle.getInfo();
      M(battle.updateReviveState(tid, { reviveCount: rs.reviveCount + 1, reviveSources: rs.reviveSources.concat([{ sourceInstanceId: srcId || tid, turnNumber: info.turnNumber, actionNumber: info.actionNumber }]).slice(-16) }));
      M(battle.resetTimelineEntry(tid));
      var spd = getC(tid).currentStats.spd, bav = Timeline.baseActionValue(spd), adv = isNum(advancePct) ? advancePct : 0;
      M(battle.setTimelineEntry(tid, { speed: spd, baseActionValue: bav, currentActionValue: round6(Math.max(0, bav * (1 - adv / 100))) }));
      log("CHARACTER_REVIVED", srcId, [tid], (src ? src.characterName + " revived " : "") + t.characterName + (src ? "" : " was revived") + " with " + hp + " HP", { hp: hp, hpPercent: hpPercent, reviveCount: rs.reviveCount + 1 });
      queueEvent("AFTER_REVIVE", { sourceId: srcId, targetId: tid, hp: hp });
      skSync(tc);
      return { ok: true, targetId: tid, hp: hp, reviveCount: rs.reviveCount + 1 };
    }

    /* ============================== RESOURCES ============================== */
    function gainCore(id, res, amount, meta, tc) {
      var c = getC(id); if (!alive(c)) return { gained: 0, skipped: "defeated" };
      if (res === "energy" && c.energyMode === "none") return { gained: 0, skipped: "no_energy" };
      if (res === "energy" && c.characterId === "genshin.mavuika" && !(meta && meta.fs)) return { gained: 0, skipped: "fighting_spirit" };
      var cur = res === "sp" ? c.currentSP : c.currentEnergy, max = res === "sp" ? c.maxSP : c.maxEnergy;
      var actual = round6(amount >= 0 ? Math.min(amount, Math.max(0, max - cur)) : -Math.min(-amount, cur));
      if (actual === 0) return { gained: 0, before: cur, after: cur };
      tc.touched = true;
      M(battle.adjustResource(id, res, actual));
      var label = res === "sp" ? "SP" : "Energy";
      log(actual > 0 ? "RESOURCE_GAINED" : "RESOURCE_DRAINED", meta && meta.sourceId || null, [id], c.characterName + (actual > 0 ? " gained " : " lost ") + Math.abs(actual) + " " + label,
          { resource: res, amount: actual, requested: amount, before: cur, after: round6(cur + actual), reason: meta && meta.reason || null });
      return { gained: actual, before: cur, after: round6(cur + actual) };
    }
    /* Automatic rewards: each (kind, recipient, key) is paid at most once per top-level operation. */
    function reward(kind, recipient, key, spec, tc) {
      if (!spec || !(spec.sp > 0 || spec.energy > 0)) return [];
      var k = kind + ":" + recipient + ":" + key; if (win.rewards[k]) return []; win.rewards[k] = 1;
      var out = [];
      ["sp", "energy"].forEach(function (r) { if (spec[r] > 0) { var g = gainCore(recipient, r, spec[r], { reason: kind }, tc); if (g.gained > 0) out.push({ recipientId: recipient, resource: r, gained: g.gained, reason: kind }); } });
      return out;
    }

    /* ============================== TIMELINE ============================== */
    function shiftAV(id, type, pct, srcId, deferred, tc) {
      var en = battle.getTimelineEntry(id), c = getC(id);
      var base = Timeline.baseActionValue(c.currentStats.spd), before = en.currentActionValue;
      var after = round6(type === "advance_forward" ? Math.max(0, before - base * pct / 100) : before + base * pct / 100);
      tc.touched = true;
      M(battle.setTimelineEntry(id, { currentActionValue: after }));
      log(type === "advance_forward" ? "TIMELINE_ADVANCED" : "TIMELINE_DELAYED", srcId, [id], c.characterName + "'s action " + (type === "advance_forward" ? "advanced " : "delayed ") + pct + "%",
          { percent: pct, before: before, after: after, deferred: !!deferred });
      return { ok: true, targetId: id, percent: pct, before: before, after: after, deferred: !!deferred };
    }
    function timelineOp(type, spec, tc) {
      if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object { targetId, percent, sourceId? }");
      if (!isNum(spec.percent) || spec.percent <= 0 || spec.percent > 1000) return fail("BAD_PERCENT", "percent", "must be a number > 0 and <= 1000 (percent of the target's base action value)");
      var c = getC(spec.targetId); if (!c) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(spec.targetId) + "' in this battle");
      if (!alive(c)) return fail("TARGET_DEFEATED", "targetId", "'" + c.instanceId + "' is defeated and has no timeline position");
      var en = battle.getTimelineEntry(c.instanceId); if (!en || !en.active || !isNum(en.currentActionValue)) return fail("NOT_ON_TIMELINE", "targetId", "'" + c.instanceId + "' is not on the active timeline");
      var sid = spec.sourceId == null ? null : spec.sourceId; if (sid !== null && !getC(sid)) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
      if (dodgedFrom(sid, c.instanceId)) return { ok: true, targetId: c.instanceId, percent: spec.percent, deferred: false };
      /* The acting unit's own action value is reset when its turn ends, so a shift aimed at it is queued and applied right after that reset. */
      if (battle.getInfo().currentActorId === c.instanceId) {
        tc.touched = true; M(battle.addTimelineModifier(c.instanceId, { type: type, value: spec.percent, sourceInstanceId: sid }));
        return { ok: true, targetId: c.instanceId, percent: spec.percent, deferred: true };
      }
      return shiftAV(c.instanceId, type, spec.percent, sid, false, tc);
    }
    function pickExtra() {
      var list = eligibleEntries().filter(function (e) { return e.pendingExtraTurns > 0; });
      return list.length ? Timeline.sort(list)[0].characterInstanceId : null;
    }
    /* ---- Sunday pull (Action Advance 100% with priority) ----
       State lives in character metadata (avPull), so transactions / snapshots cover it. phase "owner": that ally takes the very next turn;
       phase "summon": the summons recorded at pull time act right after the ally's turn, before the normal order resumes. */
    function pullsIn(phase) {
      return eligibleEntries().filter(function (e) { var c = getC(e.characterInstanceId); return !!(c.metadata.avPull && c.metadata.avPull.phase === phase); });
    }
    function pickPull() { var l = pullsIn("owner"); return l.length ? Timeline.sort(l)[0].characterInstanceId : null; }
    /* Summons of one pulled ally that may still act: recorded at pull time, still on the timeline, and not already activated since the pull. */
    function pulledSummons(ownerId) {
      var pull = getC(ownerId).metadata.avPull, sEs = summonEntries();
      if (!pull) return [];
      return pull.summons.filter(function (r) {
        if (!isSummonEntry(r.id, sEs)) return false;
        var sm = battle.getSummon(r.id);
        return sm.ownerInstanceId === ownerId && (sm.metadata.attackCount || 0) === r.n && !Effects.restrictions(getC(ownerId).statusEffects).disabled;
      }).map(function (r) { return r.id; });
    }
    /* Pulled allies whose turn (and Extra Actions) are over: their summons are due now. */
    function duePulls() {
      return Timeline.sort(pullsIn("summon")).filter(function (e) { return !(e.pendingExtraTurns > 0); }).map(function (e) { return e.characterInstanceId; });
    }
    function dropPull(id) { if (getC(id).metadata.avPull) M(battle.setMeta(id, { avPull: null })); }
    function pullOp(spec, tc) {
      if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object { targetId, sourceId }");
      if (spec.targetId === spec.sourceId || spec.targetId === battle.getInfo().currentActorId) return fail("BAD_TARGET", "targetId", "a unit cannot pull itself");
      var op = timelineOp("advance_forward", { targetId: spec.targetId, sourceId: spec.sourceId, percent: 100 }, tc); if (!op.ok) return op;
      var list = (summonCapable() ? summonEntries() : []).filter(function (e) { return e.ownerId === spec.targetId; }).map(function (e) {
        var sm = battle.getSummon(e.characterInstanceId); return { id: sm.summonInstanceId, n: sm.metadata.attackCount || 0 };
      });
      tc.touched = true;
      M(battle.setMeta(spec.targetId, { avPull: { phase: "owner", summons: list } }));
      return { ok: true, targetId: spec.targetId, summons: list.map(function (r) { return r.id; }) };
    }

    /* Ends the actor's turn: cooldowns, effect durations, action-value reset, queued shifts, TURN_END. Extra turns only close themselves. */
    /* ===== Istaroth (state: metadata.tm = sand, tmLock, tmE) ===== */
    function tmGain(id,n){var c=getC(id);M(battle.setMeta(id,{tm:Math.min(6,(c.metadata.tm||0)+n)}));}
    function tmBuff(src,tid,eid,kind,amt,label,tc){getC(tid).statusEffects.filter(function(e){return e.effectId===eid;}).forEach(function(e){removeEffectCore(e.effectInstanceId,"replaced",tc);});suBuff(src,tid,eid,kind,amt,label,{},tc);}
    /* Never advances Istaroth herself, so she cannot loop her own turns. */
    function tmPush(src,tid,pct,tc){var t=getC(tid);if(tid===src||!alive(t)||t.metadata.tmLock>0)return false;
      timelineOp("advance_forward",{targetId:tid,sourceId:src,percent:pct},tc);
      var got=getC(src).metadata.tmE||[];if(got.indexOf(tid)<0){gainCore(tid,"energy",5,{sourceId:src,reason:"istaroth.kairos"},tc);M(battle.setMeta(src,{tmE:got.concat(tid)}));}return true;}
    function tmAct(id,skill,tids,tc){
      var me=getC(id);
      if(skill.id==="istaroth.ult"){
        battle.getActiveCharacters(me.teamId).forEach(function(c){if(!alive(c))return;var t=c.instanceId;tmBuff(id,t,"tm_udmg","damage_dealt",20,"Thousand Winds DMG",tc);tmBuff(id,t,"tm_uspd","spd",10,"Thousand Winds SPD",tc);tmPush(id,t,15,tc);});
        gainCore(id,"sp",2,{sourceId:id,reason:"istaroth.ult"},tc);tmGain(id,2);return;
      }
      var tid=tids[0],t=getC(tid);if(!t||!alive(t))return;
      if((me.metadata.tm||0)>=6){
        M(battle.setMeta(id,{tm:0}));
        healCore(id,tid,Math.round(t.maxHP*0.15),"istaroth.rewind",tc);
        tmBuff(id,tid,"tm_dmg","damage_dealt",25,"Rewind DMG",tc);
        if(tmPush(id,tid,1000,tc))M(battle.setMeta(tid,{tmLock:2}));
        log("TM_REWIND",id,[tid],"Rewind the Moment!",{});
      }else{
        tmBuff(id,tid,"tm_spd","spd",15,"Chrono SPD",tc);tmBuff(id,tid,"tm_dmg","damage_dealt",20,"Chrono DMG",tc);
        tmPush(id,tid,25,tc);tmGain(id,1);
      }
      tc.touched=true;
    }
    /* ===== Naberius: seeds = effect "nb_seed"; Guardian = metadata.nbG (never a unit, so no turn and no targeting) ===== */
    function nbKey(){var i=battle.getInfo();return i.turnNumber+":"+i.actionNumber;}
    function nbSeedOf(t){return t.statusEffects.filter(function(e){return e.effectId==="nb_seed";})[0];}
    function nbClear(t){t.statusEffects.filter(function(e){return e.effectId==="nb_seed";}).forEach(function(e){removeEffectCore(e.effectInstanceId,"replaced",tc0);});}
    var tc0;
    function nbSeed(src,tid,add,tc){var t=getC(tid),old=nbSeedOf(t),n=Math.min(3,(old?old.metadata.n:0)+add);tc0=tc;nbClear(t);
      var r=applyEffectCore({targetId:tid,sourceId:src,kind:"healing_received",amount:3*n,mode:"percent",duration:3,effectId:"nb_seed",stackBehavior:"refresh",metadata:{label:"Life Seed ×"+n,n:n}},tc);if(!r.ok)bail(r);}
    function nbHeal(src,tid,raw,reason,tc){var me=getC(src),t=getC(tid);if(!t||!alive(t))return;
      var p=me.metadata.nbP,key=nbKey(),ids=p&&p.key===key?p.ids:[];
      if(t.currentHP<t.maxHP*0.5&&ids.indexOf(tid)<0){raw*=1.15;M(battle.setMeta(src,{nbP:{key:key,ids:ids.concat(tid)}}));}
      healCore(src,tid,Math.round(raw),reason,tc);}
    function nbAct(id,skill,tids,tc){
      var me=getC(id),ult=skill.id==="naberius.ult";
      battle.getActiveCharacters(me.teamId).forEach(function(c){if(!alive(c))return;var t=c.instanceId;
        nbHeal(id,t,me.maxHP*(ult?0.2:0.15)+(ult?200:150),skill.id,tc);nbSeed(id,t,ult?2:1,tc);
        if(ult){cleanseCore(t,{count:1},tc);tmBuff(id,t,"nb_dmg","damage_dealt",15,"Genesis DMG",tc);tmBuff(id,t,"nb_res","healing_received",0.001,"Genesis Effect RES +20%",tc);}
        else tmBuff(id,t,"nb_def","def",20,"Flower of Life DEF",tc);});
      if(ult)M(battle.setMeta(id,{nbG:2,nbGNew:battle.getInfo().currentActorId===id}));
      tc.touched=true;
    }
    function nbBasic(id,tc){var me=getC(id);if(!alive(me))return;
      var low=battle.getActiveCharacters(me.teamId).filter(alive).sort(function(a,b){return a.currentHP/a.maxHP-b.currentHP/b.maxHP;})[0];
      if(low){nbHeal(id,low.instanceId,me.maxHP*0.05,"naberius.basic",tc);log("NB_HEAL",id,[low.instanceId],"Primordial Alchemy",{});}}
    /* Called after a hit resolves: seed rescue first, then the Guardian. Healing is not damage, so neither can retrigger. */
    function nbAfterHit(src,tid,save,hostile,tc){
      var t=getC(tid);if(!t||!alive(t))return;
      if(save){tc0=tc;nbClear(t);M(battle.setMeta(tid,{nbSaved:true}));
        var owner=nbSeedOwner(t.teamId);
        healCore(owner?owner.instanceId:null,tid,Math.round(t.maxHP*0.15),"naberius.rescue",tc);
        if(owner)gainCore(owner.instanceId,"energy",10,{sourceId:owner.instanceId,reason:"naberius.rescue"},tc);
        log("NB_SAVE",owner?owner.instanceId:tid,[tid],"Life Seed saved "+t.characterName,{});}
      if(!hostile)return;
      var g=nbSeedOwner(t.teamId);
      if(g&&g.metadata.nbG>0&&g.metadata.nbGKey!==nbKey()){M(battle.setMeta(g.instanceId,{nbGKey:nbKey()}));nbHeal(g.instanceId,tid,g.maxHP*0.06,"naberius.guardian",tc);log("NB_GUARD",g.instanceId,[tid],"Alchemical Guardian",{});}
    }
    function nbSeedOwner(team){return battle.getActiveCharacters(team).filter(function(c){return c.characterId==="genshin.naberius"&&alive(c);})[0];}
    function tmEndTurn(actorId,o){
      var nb=getC(actorId);if(nb&&nb.metadata.nbG>0&&!o.extra)M(battle.setMeta(actorId,nb.metadata.nbGNew?{nbGNew:false}:{nbG:nb.metadata.nbG-1}));
      var a=getC(actorId);if(!a)return;
      if(a.metadata.tmLock>0&&!o.extra)M(battle.setMeta(actorId,{tmLock:a.metadata.tmLock-1}));
      if(a.characterId==="genshin.istaroth")M(battle.setMeta(actorId,{tmE:[]}));
      if(!o.extra&&!o.skipped)battle.getActiveCharacters(a.teamId).forEach(function(c){if(c.characterId==="genshin.istaroth"&&c.instanceId!==actorId&&alive(c))tmGain(c.instanceId,1);});
    }
    function finishTurn(actorId, o, tc) {
      var fresh = getC(actorId);
      if (fresh.metadata.spxL) { M(battle.setMeta(actorId, { spxL: 0, spxS: 0 })); fresh = getC(actorId); }
      if (fresh.metadata.phSwitched) { M(battle.setMeta(actorId, { phSwitched: false })); fresh = getC(actorId); }
       if (fresh.metadata.jhExtra) { M(battle.setMeta(actorId, { jhExtra: false })); fresh = getC(actorId); }
      /* World-Cutting Slash cooldown counts every turn Mahoraga really acts in (extra turns too), never a skipped one. */
      var wcs = fresh.cooldowns["maho.ult"];
      if (wcs > 0 && !o.skipped && o.cdKey !== "maho.ult") M(battle.setCooldown(actorId, "maho.ult", wcs - 1));
      if (!o.extra) {
        Object.keys(fresh.cooldowns).forEach(function (k) { if (k !== "maho.ult" && k !== o.cdKey && fresh.cooldowns[k] > 0) M(battle.setCooldown(actorId, k, fresh.cooldowns[k] - 1)); });
        if (alive(fresh)) { tickEffects(actorId); fresh = getC(actorId); }
        if (alive(fresh)) {
          var after = Timeline.afterAction(fresh.currentStats.spd);
          if (after) M(battle.setTimelineEntry(actorId, after));
          var en = battle.getTimelineEntry(actorId);
          if (en.modifiers.length) {
            en.modifiers.forEach(function (m) { if (m.type === "advance_forward" || m.type === "action_delay") shiftAV(actorId, m.type, m.value, m.sourceInstanceId, true, tc); });
            M(battle.clearTimelineModifiers(actorId));
          }
          if (isPlain(en.metadata) && en.metadata.extraChain > 0) { var md = Object.assign({}, en.metadata); delete md.extraChain; M(battle.setTimelineEntry(actorId, { metadata: md })); }
        }
      } else if (alive(fresh)) M(battle.setTimelineEntry(actorId, { actionType: "normal" }));
      tmEndTurn(actorId, o);
      ciExpire();
      M(battle.setTurnInfo({ currentActorId: null }));
      if (standingCount() >= 2) { queueEvent("TURN_END", { sourceId: actorId, extraTurn: !!o.extra }); flush(); if (!o.extra && standingCount() >= 2) { skRound(actorId, tc); flush(); } }
    }

    /* Lôi Cổ: chạy đúng 1 lần cho mỗi action trực tiếp; summon/DoT không đi qua đây nên không tạo chuỗi. */
    function lcAfter(actorId, skill, tids, extra, attacked, tc) {
      var a = getC(actorId); if (!a) return;
      battle.getActiveCharacters(a.teamId).forEach(function (o) {
        if (o.characterId !== "original.loico" || !alive(o)) return;
        var id = o.instanceId, md = o.metadata, n = md.lcN || 0, d = md.lcD || 0, lv = md.lcLv || 0;
        if (id !== actorId) {
          if (skill.type === "ultimate" && n < 6) {
            M(battle.setMeta(id, { lcN: Math.min(6, n + 2) }));
            log("LC_GAIN", id, [actorId], o.characterName + " nhận Nhịp Sấm", {});
            if (n + 2 >= 6) log("LC_MAX", id, [id], o.characterName + ": Nhịp Sấm tối đa!", {});
          }
          if (!attacked || d <= 0) return;
          var t = tids[0] && getC(tids[0]);
          if (!t || !alive(t) || t.teamId === o.teamId) t = battle.getActiveCharacters().filter(function (x) { return x.teamId !== o.teamId && alive(x); })[0];
          if (!t) return;
          var roll = Damage.rollCrit(o.currentStats.critRate, rng); if (!roll.ok) bail(roll);
          var c = Damage.calculate({ atk: o.currentStats.atk, def: t.currentStats.def, multiplier: 0.6, isCrit: roll.isCrit, critDmg: o.currentStats.critDmg, dealtPct: pctOf(o, "damage_dealt"), receivedPct: pctOf(t, "damage_received") });
          if (!c.ok) bail(c);
          log("LC_DRUM", id, [t.instanceId], "Trống Sấm đánh phối hợp!", {});
          applyDamage(id, t.instanceId, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: roll.isCrit, critMultiplier: roll.isCrit ? 1 + o.currentStats.critDmg / 100 : 1, effectId: "lc_drum", skillId: "loico.drum" }, tc);
          return;
        }
        if (skill.id === "loico.basic" && lv > 0) log("LC_FEED", id, battle.getActiveCharacters(o.teamId).filter(function (x) { return x.instanceId !== id && alive(x); }).map(function (x) { return x.instanceId; }), "Lôi Vũ truyền Energy", {});
        if (skill.id === "loico.basic" && lv > 0) battle.getActiveCharacters(o.teamId).forEach(function (x) { if (x.instanceId !== id && alive(x)) gainCore(x.instanceId, "energy", 10, { sourceId: id, reason: "loico.loivu" }, tc); });
        if (skill.type === "ultimate") M(battle.setMeta(id, { lcN: 0, lcLv: 2 }));
        else if (!extra) M(battle.setMeta(id, { lcD: skill.id === "loico.skill" ? 3 : Math.max(0, d - 1), lcLv: Math.max(0, lv - 1) }));
        else if (skill.id === "loico.skill") M(battle.setMeta(id, { lcD: 3 }));
      });
    }

    /* ============================== SKILL DATA ============================== */
    /* Phase 3B (generic): when no skillId is given and a character owns SEVERAL abilities of the requested type (e.g. a normal and an enhanced
       Basic Attack), the first one whose ability gates currently pass is used. With one candidate, or when no gate is registered, the behaviour is
       exactly what it was before (the first ability of that type). An explicit skillId is never re-routed. */
    function pickSkill(def, actionType, skillId, actor) {
      var list = Array.isArray(def.skills) ? def.skills : [], s = null, i;
      if (skillId != null) {
        if (typeof skillId !== "string") return { err: fail("BAD_ACTION", "skillId", "must be a string") };
        for (i = 0; i < list.length; i++) if (list[i].id === skillId && !(actor && globalThis.gaMgHidden(actor, skillId))) s = list[i];
        if (!s) return { err: fail("UNKNOWN_SKILL", "skillId", "character '" + def.id + "' has no skill '" + skillId + "'") };
        if (s.type !== actionType) return { err: fail("SKILL_TYPE_MISMATCH", "skillId", "skill '" + skillId + "' is a '" + s.type + "' skill, not '" + actionType + "'") };
        return { skill: s };
      }
      var cands = list.filter(function (x) { return !(actor && globalThis.gaMgHidden(actor, x.id)) && x.type === actionType; });
      if (cands.length > 1 && actor && gates.length) {
        for (i = 0; i < cands.length; i++) {
          var probe = { actorId: actor.instanceId, actionType: actionType, skillId: cands[i].id, skill: cands[i], actor: actor, targetIds: [], battle: battle };
          if (!runGateChecks(probe)) return { skill: cands[i] };
        }
      }
      if (cands.length) return { skill: cands[0] };
      return { err: fail("INCOMPLETE_SKILL_DATA", "skills", "character '" + def.id + "' defines no '" + actionType + "' skill") };
    }
    function pickTargets(actor, targetType, action) {
      if (targetType === "self" || targetType === "all_allies" || targetType === "all_enemies") {
        if (action.targetId != null) return { err: fail("TARGET_NOT_ALLOWED", "targetId", "'" + targetType + "' abilities choose their targets automatically; do not pass targetId") };
        var list = targetType === "self" ? [actor] : targetType === "all_allies" ? battle.getActiveCharacters(actor.teamId) : battle.getActiveCharacters().filter(function (c) { return c.teamId !== actor.teamId; });
        return list.length ? { targets: list } : { err: fail("NO_VALID_TARGET", "targetId", "there is no valid target") };
      }
      var tid = action.targetId;
      if (tid === undefined || tid === null) return { err: fail("MISSING_TARGET", "targetId", "a target instance id is required") };
      if (typeof tid !== "string") return { err: fail("BAD_TARGET", "targetId", "must be a string instance id (got " + typeof tid + ")") };
      var t = battle.getCharacter(tid);
      if (!t) return { err: fail("UNKNOWN_TARGET", "targetId", "no character '" + tid + "' in this battle") };
      if (targetType === "single_enemy") {
        if (t.teamId === actor.teamId) return { err: fail("FRIENDLY_FIRE", "targetId", "offensive abilities cannot target an ally or the user ('" + tid + "')") };
        if (t.defeated || !t.alive) return { err: fail("TARGET_DEFEATED", "targetId", "'" + tid + "' is already defeated") };
        return { targets: [t] };
      }
      if (t.teamId !== actor.teamId) return { err: fail("NOT_AN_ALLY", "targetId", "'" + tid + "' is not an ally") };
      if (targetType === "single_ally") { if (t.defeated || !t.alive) return { err: fail("TARGET_DEFEATED", "targetId", "'" + tid + "' is defeated (use a revive ability)") }; return { targets: [t] }; }
      if (!t.defeated) return { err: fail("TARGET_NOT_DEFEATED", "targetId", "'" + tid + "' is not defeated") };
      return { targets: [t] };
    }
    /* Parses + validates one skill effect BEFORE anything is spent or changed. */
    function planEffect(fx, tt, skill, actionType) {
      var kind = fx.target == null ? tt : fx.target, T = fx.type, p = { fx: fx, type: T, target: kind };
      if (!oneOf(SUPPORTED_TARGETS, kind)) return { err: fail("UNSUPPORTED_SKILL", "effect.target", "effect '" + fx.id + "' targets '" + kind + "', which is not supported yet") };
      if (kind !== tt && kind !== "self" && kind !== "all_allies" && kind !== "all_enemies") return { err: fail("UNSUPPORTED_SKILL", "effect.target", "effect '" + fx.id + "' needs its own '" + kind + "' choice; only the skill's targetType ('" + tt + "') can be chosen") };
      if (T === "damage") {
        if (!oneOf(ENEMY_TARGETS, kind) && kind !== "all_enemies") return { err: fail("UNSUPPORTED_SKILL", "effect.target", "damage effects must target enemies (got '" + kind + "')") };
        var mr = resolveMultiplier(fx.value); if (mr.err) return { err: mr.err };
        if (mr.missing) {
          if (actionType !== "basic") return { err: fail("INCOMPLETE_SKILL_DATA", "skill.effects", "'" + skill.id + "' has no damage multiplier (value is null) — it cannot be executed") };
          p.mult = basicMult; p.multSource = "engine_default";
        } else { p.mult = mr.multiplier; p.multSource = "skill_data"; }
      } else if (T === "heal") {
        if (kind !== "self" && kind !== "single_ally" && kind !== "all_allies") return { err: fail("UNSUPPORTED_SKILL", "effect.target", "heal effects must target allies (got '" + kind + "')") };
        var hv = parseHealValue(fx.value);
        if (hv.err) return { err: hv.err };
        if (hv.missing) return { err: fail("INCOMPLETE_SKILL_DATA", "skill.effects", "heal effect '" + fx.id + "' has no value") };
        p.heal = hv.heal;
      } else if (T === "buff" || T === "debuff") {
        var cfg2 = isPlain(fx.config) ? fx.config : {};
        if (cfg2.kind == null) return { err: fail("INCOMPLETE_SKILL_DATA", "effect.config.kind", T + " effect '" + fx.id + "' needs config.kind (one of " + EFFECT_KINDS.join(", ") + ")") };
        var cat = kindCategory(cfg2.kind);
        if ((cat === "stat" || cat === "multiplier") && !isNum(fx.value)) return { err: fail("INCOMPLETE_SKILL_DATA", "skill.effects", T + " effect '" + fx.id + "' has no numeric value") };
        if (fx.duration == null) return { err: fail("INCOMPLETE_SKILL_DATA", "effect.duration", T + " effect '" + fx.id + "' has no duration") };
        var spec = { kind: cfg2.kind, duration: fx.duration, mode: cfg2.mode, effectId: cfg2.effectId, metadata: cfg2.metadata, stackBehavior: fx.stack && fx.stack.mode, maxStacks: fx.stack && fx.stack.max };
        if (cat === "stat" || cat === "multiplier") { spec.amount = fx.value; spec.positive = T === "buff"; }
        else if (cat === "dot") { if (isNum(fx.value)) spec.atkRatio = fx.value; else if (isPlain(fx.value)) { spec.atkRatio = fx.value.atkRatio; spec.flat = fx.value.flat; } else { spec.atkRatio = cfg2.atkRatio; spec.flat = cfg2.flat; } }
        var b = Effects.build(spec); if (!b.ok) return { err: b };
        if (b.def.positive !== (T === "buff")) return { err: fail("UNSUPPORTED_SKILL", "effect.type", "effect '" + fx.id + "' is a " + T + " but '" + cfg2.kind + "' is " + (b.def.positive ? "positive" : "negative")) };
        p.spec = spec;
      } else if (T === "energy_mod" || T === "sp_mod") {
        if (!isNum(fx.value) || fx.value === 0) return { err: fail("INCOMPLETE_SKILL_DATA", "skill.effects", T + " effect '" + fx.id + "' needs a non-zero numeric value (negative drains)") };
        p.amount = fx.value; p.resource = T === "sp_mod" ? "sp" : "energy";
      } else if (T === "advance_forward" || T === "action_delay") {
        if (!isNum(fx.value) || fx.value <= 0) return { err: fail("INCOMPLETE_SKILL_DATA", "skill.effects", T + " effect '" + fx.id + "' needs a percent value > 0") };
        p.percent = fx.value;
      } else if (T === "revive") {
        if (kind !== "dead_ally" || tt !== "dead_ally") return { err: fail("UNSUPPORTED_SKILL", "effect.target", "revive effects need a 'dead_ally' skill") };
        if (!isNum(fx.value) || fx.value <= 0 || fx.value > 100) return { err: fail("INCOMPLETE_SKILL_DATA", "skill.effects", "revive effect '" + fx.id + "' needs an HP percent in (0, 100]") };
        p.percent = fx.value;
      }
      return { p: p };
    }

    function getTimelineOrder() {
      var g = gone(); if (g) return g;
      var es = eligibleEntries();
      for (var i = 0; i < es.length; i++) if (!isNum(es[i].currentActionValue)) return fail("TIMELINE_NOT_INITIALIZED", "timeline", "entry '" + es[i].characterInstanceId + "' has no action value (start the battle first)");
      var sEs = summonEntries();
      /* Sunday pull: show pulled allies and their summons first, in the order they will really act. */
      var head = [];
      duePulls().forEach(function (id) { head = head.concat(pulledSummons(id)); });
      pullsIn("summon").forEach(function (e) { if (e.pendingExtraTurns > 0) head = head.concat(pulledSummons(e.characterInstanceId)); });
      Timeline.sort(pullsIn("owner")).forEach(function (e) { head = head.concat(e.characterInstanceId, pulledSummons(e.characterInstanceId)); });
      var all = Timeline.sort(es.concat(sEs));
      function rank(e) { var i = head.indexOf(e.characterInstanceId); return i < 0 ? head.length : i; }
      if (head.length) all = all.map(function (e, i) { return { e: e, i: i }; }).sort(function (a, b) { return rank(a.e) - rank(b.e) || a.i - b.i; }).map(function (x) { return x.e; });
      return { ok: true, order: all.map(function (e) {
        var row = { instanceId: e.characterInstanceId, actionValue: rank(e) < head.length ? 0 : e.currentActionValue, speed: e.speed, position: e.position };
        if (e.summon) { row.summon = true; row.ownerId = e.ownerId; }
        return row; }) };
    }
    /* ---- Phase 3A: ability gates ----
       A gate lets character-specific data add an extra REQUIREMENT (check) and an extra COST (commit) to an action without the
       engine knowing anything about the character. check(ctx) runs after the normal SP / Energy / cooldown checks and before any
       mutation; it returns null/undefined (allowed) or { code, message, field? } (rejected, state untouched). commit(ctx) runs inside the
       same transaction right after SP / Energy are spent, so a later failure rolls it back. ctx = { actorId, actionType, skillId, skill,
       actor (copy), targetIds, battle (the BattleState controller) }. */
    function mgMissing(a) { return globalThis.gaMgMissing(a, battle.getCharacters()); }
    function ahaOf(team) { return battle.getActiveCharacters().filter(function (c) { return c.characterId === "hsr.aha" && c.teamId === team && c.alive && !c.defeated; })[0]; }
    function ahaSet(id, o) { M(battle.setMeta(id, o)); }
    function ahaGain(id, wish, punch) {
      var a = getC(id), m = a.metadata, p = Math.min(40, (m.ahaP || 0) + punch), w = Math.min(10, (m.ahaW || 0) + wish), o = { ahaP: p };
      if (p >= 40 && !m.ahaFull) { o.ahaFull = 1; w = Math.min(10, w + 1); battle.getActiveCharacters().forEach(function (c) { if (c.teamId === a.teamId) ahaSet(c.instanceId, { ahaCD: 3 }); }); }
      o.ahaW = w; ahaSet(id, o);
    }
    function ahaFx(id, kind, n, to) { var m = getC(id).metadata, o = m.ahaFx || {}, seq = (o.s || 0) + 1, me = getC(id);
      var t = to || battle.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId && c.alive && !c.defeated; }).map(function (c) { return c.instanceId; });
      ahaSet(id, { ahaFx: { s: seq, q: (o.q || []).slice(-3).concat({ k: kind, n: n || 0, s: seq, t: t }) } }); }
    /* ---- Sparxie. All state is in character metadata (spx*), all randomness is the battle's seeded rng, so online replays match. ---- */
    var SPXK = root.GA_SPX_CFG;
    /* ---- Yao Guang: state in metadata (yg*), seeded rng only ---- */
    function ygMates(team){return battle.getActiveCharacters().filter(function(c){return c.characterId==="hsr.yaoguang"&&c.teamId===team&&spxUp(c);});}
    function ygOwn(y){var sp=y.currentStats.spd;return(sp>=120?0.3+Math.min(0.3,Math.floor(sp-120)*0.01):0)+metaSum(y,"elationPct")/100;}
    function ygShare(c){var y=ygMates(c.teamId).filter(function(v){return v.metadata.ygZ>0;})[0];return y?0.2*ygOwn(y):0;}
    function ygEl(c){return c.characterId==="hsr.sparxie"?spxElation(c):(c.characterId==="hsr.yaoguang"?ygOwn(c):metaSum(c,"elationPct")/100)+ygShare(c);}
    function ygFx(id,k,to){var o=getC(id).metadata.ygFx||{},n=(o.s||0)+1;ahaSet(id,{ygFx:{s:n,q:(o.q||[]).slice(-12).concat({k:k,s:n,t:to||spxFoes(getC(id).teamId).map(function(c){return c.instanceId;})})}});}
    function ygHit(id,tid,mult,el,punch,label,ctx){
      var a=getC(id),t=getC(tid);if(!spxUp(a)||!spxUp(t))return;
      var cd=a.currentStats.critDmg+(a.characterId==="hsr.yaoguang"?60:0),roll=Damage.rollCrit(a.currentStats.critRate,rng);if(!roll.ok)bail(roll);
      var calc=Damage.calculate({atk:a.currentStats.atk,def:t.currentStats.def,multiplier:mult*(el===null?1:(1+el)*(1+punch*0.01)),isCrit:roll.isCrit,critDmg:cd,dealtPct:el===null?globalThis.gaCa(a)+pctOf(a,"damage_dealt"):0,receivedPct:pctOf(t,"damage_received")});if(!calc.ok)bail(calc);
      var h=applyDamage(id,tid,calc.damage,{baseDamage:calc.baseDamage,afterDefense:calc.afterDefense,isCrit:calc.isCrit,critMultiplier:calc.critMultiplier,critRate:a.currentStats.critRate,critDmg:cd,skillId:null,label:label},ctx);
      if(h.defeated)reward("onDefeatEnemy",id,tid,rules.onDefeatEnemy,ctx);
    }
    function ygInstant(team,punch,ctx){
      ygMates(team).forEach(function(y){var id=y.instanceId,foes=spxFoes(team);
        ygFx(id,"elation");foes.forEach(function(f){ahaSet(f.instanceId,{ygWW:3});});
        foes.forEach(function(f){ygHit(id,f.instanceId,1,ygOwn(getC(id)),punch,"Elation",ctx);});
        for(var i=0;i<5;i++){var l=spxFoes(team);if(!l.length)break;ygHit(id,l[Math.floor(rng()*l.length)].instanceId,0.2,ygOwn(getC(id)),punch,"Elation",ctx);}
        gainCore(id,"sp",1,{sourceId:id,reason:"yaoguang.trace"},ctx);
        ahaSet(id,{ahaCB:{v:punch,n:3}});flush();});
    }
    function ygAct(id,skill,tids,ctx){
      var me=getC(id),team=me.teamId,K=skill.id.slice(9);
      if(K==="basic"){
        var row=battle.getCharacters().filter(function(c){return c.teamId!==team&&(spxUp(c)||c.instanceId===tids[0]);}).map(function(c){return c.instanceId;}),at=row.indexOf(tids[0]),adj=[row[at-1],row[at+1]].filter(Boolean);
        ygFx(id,"basic",[tids[0]].concat(adj));
        ygHit(id,tids[0],0.9,null,0,"Physical",ctx);adj.forEach(function(t){ygHit(id,t,0.3,null,0,"Physical",ctx);});
        toughen(id,tids[0],10,0,skill.id,ctx);adj.forEach(function(t){toughen(id,t,5,0,skill.id,ctx);});
        spxGainPunch(team,3);
      }else if(K==="skill"){ahaSet(id,{ygZ:3,ygZf:1});spxGainPunch(team,3);ygFx(id,"skill",battle.getActiveCharacters().filter(function(c){return c.teamId===team&&spxUp(c);}).map(function(c){return c.instanceId;}));}
      else if(K==="ult"){
        var faces=spxFaces(team),a=ahaOf(team);
        spxGainPunch(team,5+(faces?10:0));ygFx(id,"ult",battle.getActiveCharacters().filter(function(c){return c.teamId===team&&spxUp(c);}).map(function(c){return c.instanceId;}));
        battle.getActiveCharacters().forEach(function(c){if(c.teamId===team&&spxUp(c))ahaSet(c.instanceId,{ygRP:3,ygRPf:c.instanceId===id?1:0});});
        if(a){ahaFx(a.instanceId,"instant",20);ahaHits(a.instanceId,1.5,5,0.3,true,ctx,20);}
        spxInstant(team,20,ctx);ygInstant(team,20,ctx);
        if(a)ahaSet(a.instanceId,{ahaCB:{v:20,n:2}});
        ahaSet(id,{ygFresh:1});
        if(faces)gainCore(id,"energy",12,{sourceId:id,reason:"yaoguang.faces"},ctx);
      }
      flush();
    }
    function ygBoon(id,skill,tids,attacked,ctx){
      var c=getC(id);if(!spxUp(c)||!(attacked||skill.id==="yaoguang.basic"||skill.id==="aha.ult"||skill.id==="aha.basic"))return;
      var y=ygMates(c.teamId).filter(function(v){return v.metadata.ahaCB;})[0];if(!y)return;
      var n=skill.spCost>0?2:1,faces=spxFaces(c.teamId);
      for(var i=0;i<n;i++){var l=spxFoes(c.teamId),t=l.filter(function(f){return f.instanceId===tids[0];})[0]||l[0];if(!t)break;
        ygFx(y.instanceId,"boon",[t.instanceId]);
        ygHit(id,t.instanceId,0.2*(faces?1.2:1),Math.max(ygEl(getC(id)),ygOwn(getC(y.instanceId))),spxPunch(c.teamId),"Elation",ctx);
        log("YG_BOON",id,[t.instanceId],"Great Boon ("+getC(id).characterName+")",{});}
      flush();
    }
    function ygTick(id){var m=getC(id).metadata,o={};
      if(m.ygZ>0){if(m.ygZf)o.ygZf=0;else o.ygZ=m.ygZ-1;}
      if(m.ygRP>0){if(m.ygRPf)o.ygRPf=0;else o.ygRP=m.ygRP-1;}
      if(m.ygWW>0)o.ygWW=m.ygWW-1;
      if(Object.keys(o).length)ahaSet(id,o);
    }
    function spxUp(c) { return !!c && c.alive && !c.defeated; }
    function spxMates(team) { return battle.getActiveCharacters().filter(function (c) { return c.characterId === "hsr.sparxie" && c.teamId === team && spxUp(c); }); }
    function spxFoes(team) { return battle.getCharacters().filter(function (c) { return c.teamId !== team && spxUp(c); }); }
    function spxPunch(team) { var a = ahaOf(team); if (a) return a.metadata.ahaP || 0; var s = spxMates(team)[0] || ygMates(team)[0]; return s ? s.metadata.spxP || 0 : 0; }
    function spxGainPunch(team, n) {
      if (!(n > 0)) return;
      var a = ahaOf(team); if (a) { ahaGain(a.instanceId, 0, n); return; }
      var s = spxMates(team)[0] || ygMates(team)[0]; if (s) ahaSet(s.instanceId, { spxP: Math.min(SPXK.punchMax, (s.metadata.spxP || 0) + n) });
    }
    function spxFx(id, kind, n, to, extra) {
      var me = getC(id), o = me.metadata.spxFx || {}, seq = (o.s || 0) + 1;
      var t = to || spxFoes(me.teamId).map(function (c) { return c.instanceId; });
      ahaSet(id, { spxFx: { s: seq, q: (o.q || []).slice(-24).concat({ k: kind, n: n || 0, s: seq, t: t, x: extra || null }) } });
    }
    function spxFaces(team) { var a = ahaOf(team); return !!(a && a.metadata.ahaF > 0); }
    function spxElation(c) {
      var atk = c.currentStats.atk, tr = Math.min(SPXK.elMax, Math.max(0, Math.floor((atk - SPXK.elBase) / SPXK.elStep)) * SPXK.elPer);
      return tr + (c.metadata.ahaEm ? 0.2 : 0) + metaSum(c, "elationPct") / 100 + ygShare(c);
    }
    function spxHit(id, tid, mult, elation, punch, label, ctx) {
      var a = getC(id), t = getC(tid); if (!spxUp(a) || !spxUp(t)) return;
      var roll = Damage.rollCrit(a.currentStats.critRate, rng); if (!roll.ok) bail(roll);
      var calc = Damage.calculate({ atk: a.currentStats.atk, def: t.currentStats.def, multiplier: mult * (elation ? (1 + spxElation(a)) * (1 + punch * 0.01) : 1), isCrit: roll.isCrit, critDmg: a.currentStats.critDmg,
        dealtPct: elation ? 0 : globalThis.gaCa(a) + pctOf(a, "damage_dealt"), receivedPct: pctOf(t, "damage_received") });
      if (!calc.ok) bail(calc);
      var h = applyDamage(id, tid, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: calc.isCrit, critMultiplier: calc.critMultiplier, critRate: a.currentStats.critRate, critDmg: a.currentStats.critDmg, skillId: null, label: label }, ctx);
      if (h.defeated) reward("onDefeatEnemy", id, tid, rules.onDefeatEnemy, ctx); else if (h.damage > 0) reward("onDamaged", tid, "hit", rules.onDamaged, ctx);
    }
    function spxRandom(id, count, mult, punch, pool, ctx) {
      for (var i = 0; i < count; i++) {
        var me = getC(id); if (!spxUp(me)) return;
        var l = spxFoes(me.teamId).filter(function (f) { return !pool || pool.indexOf(f.instanceId) >= 0; }); if (!l.length) return;
        spxHit(id, l[Math.floor(rng() * l.length)].instanceId, mult, true, punch, "Elation", ctx);
      }
    }
    /* Elation Skill: called once per Aha Instant, for every living Sparxie of that team. */
    function spxInstant(team, punch, ctx) {
      spxMates(team).forEach(function (s) {
        var id = s.instanceId, k = spxFaces(team) ? SPXK.facesMult : 1;
        ahaSet(id, { ahaCB: { v: punch, n: 2 } });
        spxFx(id, "elation", punch);
        log("SPX_SIGNAL", id, spxFoes(team).map(function (c) { return c.instanceId; }), "Sparxie: Signal Overflow!", {});
        spxFoes(team).forEach(function (f) { spxHit(id, f.instanceId, 0.5 * k, true, punch, "Elation", ctx); });
        spxRandom(id, 20, 0.25 * k, punch, null, ctx);
        ahaSet(id, { spxT: (getC(id).metadata.spxT || 0) + 2 });
        flush();
      });
    }
    /* Free action: one Engagement Farming step. */
    function spxFarm(id, ctx) {
      var me = getC(id), m = me.metadata, team = me.teamId, thrill = m.spxT > 0;
      if (thrill) ahaSet(id, { spxT: m.spxT - 1 });
      else M(battle.adjustResource(id, "sp", -1));
      queueEvent("SP_SPENT", { sourceId: id, targetId: null, amount: 1 });
      var straight = rng() < SPXK.straight, n = (m.spxS || 0) + 1, bliss = 0;
      ahaSet(id, { spxS: n, spxLast: straight ? "straight" : "unreal" });
      spxGainPunch(team, straight ? 2 : 1);
      if (straight) {
        gainCore(id, "sp", 2, { sourceId: id, reason: "sparxie.straight" }, ctx);
        if (spxFaces(team)) {
          var trick = (getC(id).metadata.ahaCB || ahaOf(team).metadata.ahaCB || {}).v || 0, used = getC(id).metadata.spxBl || 0;
          bliss = Math.max(0, Math.min(Math.floor(trick / 10), SPXK.blissMax - used));
          if (bliss) { ahaSet(id, { spxBl: used + bliss }); spxGainPunch(team, bliss); }
        }
      }
      spxFx(id, "gift", n, [id], { g: straight ? 1 : 0, th: thrill ? 1 : 0, b: bliss });
      log("SPX_FARM", id, [id], me.characterName + ": " + (straight ? "Straight Fire! +2 Punchline, +2 SP" : "Unreal Banger +1 Punchline") + (bliss ? " +" + bliss + " Bliss" : "") + " (" + n + "/20)", {});
    }
    function spxAct(id, skill, tids, ctx) {
      var me = getC(id), team = me.teamId, K = skill.id.slice(8), cb = me.metadata.ahaCB, punch = cb ? cb.v : 0;
      if (K === "basic") {
        spxFx(id, "basic", 0, tids);
        spxHit(id, tids[0], 1, false, 0, "Fire", ctx);
        toughen(id, tids[0], 10, 0, skill.id, ctx);
      } else if (K === "basic_enhanced") {
        var n = me.metadata.spxS || 0, row = battle.getCharacters().filter(function (c) { return c.teamId !== team && (spxUp(c) || c.instanceId === tids[0]); }).map(function (c) { return c.instanceId; });
        var at = row.indexOf(tids[0]), adj = [row[at - 1], row[at + 1]].filter(Boolean), area = [tids[0]].concat(adj);
        spxFx(id, "bloom", n, area);
        spxHit(id, tids[0], 1 + 0.2 * n, false, 0, "Fire", ctx);
        adj.forEach(function (t) { spxHit(id, t, 0.5 + 0.1 * n, false, 0, "Fire", ctx); });
        if (cb) {
          spxHit(id, tids[0], 0.4, true, punch, "Elation", ctx);
          adj.forEach(function (t) { spxHit(id, t, 0.2, true, punch, "Elation", ctx); });
          spxRandom(id, n, 0.2, punch, area, ctx);
        }
        toughen(id, tids[0], 10, 0, skill.id, ctx);
        adj.forEach(function (t) { toughen(id, t, 5, 0, skill.id, ctx); });
        ahaSet(id, { spxL: 0, spxS: 0 });
        gainCore(id, "energy", 40, { sourceId: id, reason: skill.id }, ctx);
      } else if (K === "ult") {
        var el = battle.getActiveCharacters().filter(function (c) { return c.teamId === team && spxUp(c) && (/^hsr\.(sparxie|aha|yaoguang)$/.test(c.characterId) || (db.get(c.characterId) || {}).path === "elation"); }).length;
        var extraP = el >= 3 ? 8 : el === 2 ? 4 : 2, extraT = el >= 3 ? 4 : 1;
        spxFx(id, "ult", 0);
        spxGainPunch(team, 2 + extraP);
        ahaSet(id, { spxT: (getC(id).metadata.spxT || 0) + extraT });
        spxFoes(team).forEach(function (f) { spxHit(id, f.instanceId, 1.8, false, 0, "Fire", ctx); });
        if (cb) spxFoes(team).forEach(function (f) { spxHit(id, f.instanceId, 0.48, true, punch, "Elation", ctx); });
        spxFoes(team).forEach(function (f) { toughen(id, f.instanceId, 20, 0, skill.id, ctx); });
      }
      flush();
    }
    /* Team passives that need one place only: +CRIT DMG per Punchline and Faces of Elation DEF Ignore. */
    function spxTeamMods(src, cur, dmg, meta) {
      if (src.teamId === cur.teamId || !spxMates(src.teamId).length) return dmg;
      if (meta.isCrit && meta.critMultiplier > 1) {
        var b = Math.min(SPXK.critMax, spxPunch(src.teamId) * SPXK.critPer);
        dmg = Math.round(dmg * (meta.critMultiplier + b / 100) / meta.critMultiplier);
      }
      if (!meta.dot && !meta.pierce && src.characterId !== "hsr.aha" && spxFaces(src.teamId)) {
        var d = cur.currentStats.def; dmg = Math.round(dmg * (100 + d) / (100 + d * (1 - SPXK.defIgnore)));
      }
      return dmg;
    }
    /* elation=true: ignores DMG% bonuses, scales with Elation and Punchline (max x1.4) */
    function ahaHits(id, mult, rnd, rndMult, elation, ctx, fixP) {
      function foes() { var me = getC(id); return battle.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId && c.alive && !c.defeated; }); }
      function one(tid, mv) {
        var a = getC(id), t = getC(tid), f = a.metadata.ahaF > 0; if (!a.alive || !t.alive || t.defeated) return;
        var rate = a.currentStats.critRate + (f ? 12 : 0), cd = a.currentStats.critDmg + (a.metadata.ahaCD > 0 ? 40 : 0), roll = Damage.rollCrit(rate, rng); if (!roll.ok) bail(roll);
        var punch = fixP || Math.max(a.metadata.ahaP || 0, (a.metadata.ahaCB || {}).v || 0);
        var calc = Damage.calculate({ atk: a.currentStats.atk, def: t.currentStats.def * (f ? 0.7 : 1), multiplier: mv * (elation ? (1 + punch * 0.01) * (1 + ygShare(a)) : 1), isCrit: roll.isCrit, critDmg: cd }); if (!calc.ok) bail(calc);
        applyDamage(id, tid, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: calc.isCrit, critMultiplier: calc.critMultiplier, critRate: rate, critDmg: cd, skillId: null, label: elation ? "Elation" : "Follow-up" }, ctx);
      }
      foes().forEach(function (t) { one(t.instanceId, mult); });
      for (var i = 0; i < rnd; i++) { var l = foes(); if (!l.length) break; one(l[Math.floor(rng() * l.length)].instanceId, rndMult); }
      flush();
    }
    function ahaInstant(id, free, ctx) {
      var m = getC(id).metadata, p = m.ahaP || 0;
      ahaFx(id, "instant", p);
      ahaHits(id, 1.5, 5, 0.3, true, ctx);
      spxInstant(getC(id).teamId, p, ctx);
      ygInstant(getC(id).teamId, p, ctx);
      ahaSet(id, { ahaCB: { v: p, n: 2 }, ahaW: Math.min(10, (getC(id).metadata.ahaW || 0) + 1) });
      if (!free) ahaSet(id, { ahaP: m.ahaF > 0 ? Math.floor(p * 0.1) : 0, ahaFull: 0 });
    }
    function ahaTurn(id, ctx) {
      var c = getC(id), m = c.metadata;
      if (c.characterId === "hsr.aha") {
        ahaInstant(id, false, ctx);
        var n = getC(id).metadata;
        ahaSet(id, { ahaF: Math.max(0, (n.ahaF || 0) - 1) });
        return;
      }
      var a = ahaOf(c.teamId);
      if (m.ahaEm && a && a.instanceId === m.ahaEm) { ahaGain(a.instanceId, 2, 0); ahaFx(a.instanceId, "fua"); ahaHits(a.instanceId, 0.8, 0, 0, false, ctx); }
    }
    function ahaAct(id, skill, tids, ctx) {
      var me = getC(id), a = ahaOf(me.teamId); if (!a) return;
      if (me.characterId !== "hsr.aha") { ahaGain(a.instanceId, 0, 2); return; }
      if (skill.id === "aha.basic") { ahaGain(id, 1, 3); ahaFx(id, "basic", 0, tids); }
      if (skill.id === "aha.skill") {
        if (tids[0] === id) tids = [(battle.getActiveCharacters().filter(function (c) { return c.teamId === me.teamId && c.instanceId !== id && c.alive && !c.defeated; })[0] || {}).instanceId];
        battle.getCharacters().forEach(function (c) { if (c.teamId === me.teamId) ahaSet(c.instanceId, { ahaEm: c.instanceId === tids[0] ? id : 0 }); });
        ahaGain(id, 1, 5); ahaFx(id, "skill", 0, [tids[0]]);
      }
      if (skill.id === "aha.ult") {
        ahaSet(id, { ahaW: Math.max(0, (me.metadata.ahaW || 0) - 8), ahaF: 3 }); ahaFx(id, "ult");
        spxMates(me.teamId).forEach(function (s) { ahaSet(s.instanceId, { spxBl: 0 }); });
        ahaHits(id, 2, 5, 0.6, true, ctx); ahaInstant(id, true, ctx);
      }
    }
    /* Abilities whose whole behaviour lives in a custom handler (effects: []). Only these skip the "no executable effect" check. */
    function customAbility(actor, skill) {
      var run = actor.characterId === "hsr.aha" && (skill.id === "aha.skill" || skill.id === "aha.ult") ? ahaAct : actor.characterId === "hsr.sparxie" ? spxAct : actor.characterId === "hsr.yaoguang" ? ygAct : actor.characterId === "genshin.istaroth" ? tmAct : actor.characterId === "genshin.naberius" ? nbAct : actor.characterId === "hsr.cyrene" && /^cyrene\.(skill|ult|rewrite)$/.test(skill.id) ? function () {} /* effects run in cyAfter */ : null;
      return run && Array.isArray(skill.effects) && !skill.effects.length ? run : null;
    }
    function runGateChecks(gc) {
      var me = getC(gc.actorId);
      if (gc.skillId === "cartethyia.finisher" && ((me.metadata.ctR || 0) < 60 || me.metadata.ctU)) return fail("INSUFFICIENT_UNIQUE_RESOURCE", "ability", me.metadata.ctU ? "Đã dùng trong lần biến hình này" : "Cần 60 Resolve, đang có " + (me.metadata.ctR || 0));
      if (gc.skillId === "cyrene.rewrite" && ((me.metadata.cyMem || 0) < 12 || (me.metadata.cyUse || 0) >= 2)) return fail("INSUFFICIENT_UNIQUE_RESOURCE", "ability", "Memories " + (me.metadata.cyMem || 0) + "/12 · đã dùng " + (me.metadata.cyUse || 0) + "/2");
      if (gc.skillId === "megumi.mahoraga") { var miss = mgMissing(me); if (miss.length) return fail("MAHORAGA_LOCKED", "ability", "Needs " + miss.join(", ")); }
      if (gc.skillId === "aha.ult" && !((me.metadata.ahaW|0) >= 8)) return fail("NEEDS_WISHPOWER", "ability", "Wishpower " + (me.metadata.ahaW|0) + "/8");
      if (gc.skillId === "maho.ult") { var have = me.metadata.maho.pts; if (have < 6) return fail("NEEDS_ADAPTATION", "ability", "Adaptation " + have + "/6"); }
      var spxR = globalThis.gaSpxReason(me, gc.skillId); if (spxR) return fail("SPARXIE_REQUIREMENT", "ability", spxR);
      for (var i = 0; i < gates.length; i++) {
        var g = gates[i]; if (g.ownerId !== null && g.ownerId !== gc.actorId) continue;
        if (typeof g.check !== "function") continue;
        var res;
        try { res = g.check(gc); } catch (ex) { return fail("ABILITY_GATE_ERROR", "gate:" + g.id, "ability gate '" + g.id + "' threw: " + String(ex && ex.message || ex)); }
        if (res) return fail(isStr(res.code) ? res.code : "ABILITY_REQUIREMENT_NOT_MET", isStr(res.field) ? res.field : "ability", isStr(res.message) ? res.message : "an ability requirement is not met");
      }
      return null;
    }
    function runGateCommits(gc) {
      for (var i = 0; i < gates.length; i++) {
        var g = gates[i]; if (g.ownerId !== null && g.ownerId !== gc.actorId) continue;
        if (typeof g.commit !== "function") continue;
        var r = g.commit(gc); /* a throw aborts + rolls back the surrounding transaction */
        if (r && r.ok === false) bail(r);
      }
    }
    var BLOCK_CODES = { stun: "ACTOR_STUNNED", freeze: "ACTOR_FROZEN", silence: "ACTION_SILENCED", skill_lock: "SKILL_LOCKED", ultimate_lock: "ULTIMATE_LOCKED" };

    /* ===== TEAM FOLLOW-UP (Changli / Lupa / Brant). Later phases register GA_TRIO["wuwa.lupa"|"wuwa.brant"] = { mult }. ===== */
    var TRIO_IDS = ["wuwa.changli", "wuwa.lupa", "wuwa.brant"];
    var TRIO = root.GA_TRIO;
    function clResonance(c) {
      var need = { "wuwa.changli": ["wuwa.lupa", "wuwa.brant"], "wuwa.lupa": ["wuwa.changli", "wuwa.brant"] }[c.characterId];
      if (!need) return 0;
      var up = battle.getActiveCharacters(c.teamId).filter(function (x) { return x.alive; }).map(function (x) { return x.characterId; });
      return need.every(function (id) { return up.indexOf(id) >= 0; }) ? root.GA_CL_CFG.resonance : 0;
    }
    /* Brant, only while the whole trio is alive (Fusion Combo). */
    function fcBrant(teamId) {
      var up = battle.getActiveCharacters(teamId).filter(function (x) { return x.alive && !x.defeated; });
      if (!TRIO_IDS.every(function (id) { return up.some(function (x) { return x.characterId === id; }); })) return null;
      return up.filter(function (x) { return x.characterId === "wuwa.brant"; })[0];
    }
    function brSupport(brId, healPct, shieldPct, ctx) {
      var B = root.GA_BR_CFG, br = getC(brId); if (!br || !br.alive) return;
      var team = battle.getActiveCharacters(br.teamId).filter(function (x) { return x.alive && !x.defeated; });
      var k = ["wuwa.changli", "wuwa.lupa"].every(function (id) { return team.some(function (x) { return x.characterId === id; }); }) ? B.res : 1;
      team.forEach(function (m) {
        if (healPct) healCore(brId, m.instanceId, Math.round(m.maxHP * healPct * k), "brant", ctx);
        if (!shieldPct) return;
        var v = Math.round(br.maxHP * shieldPct * k), cur = getC(m.instanceId);
        var a = applyEffectCore({ targetId: m.instanceId, sourceId: brId, kind: "healing_received", amount: 0.001, effectId: "br_shield", duration: B.turns, stackBehavior: "refresh" }, ctx); if (!a.ok) bail(a);
        /* same source never stacks: keep the larger value */
        var old = cur.metadata.brShield || 0, add = Math.max(0, v - Math.min(old, cur.shield));
        M(battle.setResource(m.instanceId, "shield", cur.shield + add));
        M(battle.setMeta(m.instanceId, { brShield: Math.max(v, Math.min(old, cur.shield)) }));
      });
    }
    function brExpire() {
      battle.getActiveCharacters().forEach(function (c) {
        var v = c.metadata.brShield || 0;
        if (!v || c.statusEffects.some(function (e) { return e.effectId === "br_shield"; })) return;
        M(battle.setResource(c.instanceId, "shield", Math.max(0, c.shield - v)));
        M(battle.setMeta(c.instanceId, { brShield: 0 }));
      });
    }
    /* Hook: any future Nightsoul user (Citlali, Xilonen) calls mvNightsoul(id, amount, ctx) once when it spends. */
    function mvNightsoul(id, n, ctx) {
      var who = getC(id); if (!who || n <= 0) return;
      battle.getActiveCharacters(who.teamId).forEach(function (m) {
        if (m.characterId !== "genshin.mavuika" || !m.alive || m.defeated) return;
        gainCore(m.instanceId, "energy", n, { fs: true, sourceId: id, reason: "nightsoul" }, ctx);
        var a = applyEffectCore({ kind: "atk", amount: 10, duration: 2, targetId: m.instanceId, sourceId: m.instanceId, effectId: "mv_atk", stackBehavior: "refresh" }, ctx); if (!a.ok) bail(a);
      });
    }
    function xlSamples(me){var a=[];battle.getActiveCharacters(me.teamId).forEach(function(c){if(c.instanceId!==me.instanceId&&a.length<3&&/^(pyro|hydro|cryo|electro)$/.test(xlEl(c)))a.push(xlEl(c));});var n=a.length;while(a.length<3)a.push("geo");return{list:a,n:n};}
    function xlEl(c){return String((db.get(c.characterId)||{}).element||"");}
    function xlDef(id,ctx){var a=applyEffectCore({kind:"def",amount:20,duration:3,targetId:id,sourceId:id,effectId:"xl_def",stackBehavior:"refresh"},ctx);if(!a.ok)bail(a);log("XL_DEF",id,[id],"DEF +20%",{});}
    function xlHeal(id,ctx){var me=getC(id),t=battle.getActiveCharacters(me.teamId).filter(function(c){return c.alive&&!c.defeated;}).sort(function(a,b){return a.currentHP/a.maxHP-b.currentHP/b.maxHP;})[0];if(!t)return;var h=healCore(id,t.instanceId,Math.round(me.currentStats.def*1.2+200),"xl_rhythm",ctx);log("XL_HEAL",id,[t.instanceId],"♫ +"+h.healed+" HP",{healed:h.healed});}
    function xlDmg(a,t,d){var el=xlEl(a),on=t.statusEffects.some(function(e){return e.effectId==="xl_res_"+el;})||(el==="geo"&&battle.getActiveCharacters(a.teamId).some(function(c){return c.characterId==="genshin.xilonen"&&!c.defeated&&c.metadata.xlB;}));return on?Math.round(d*1.3):d;}
    function xilonen(actorId,skill,ctx){
      var actor=getC(actorId);
      /* shared Nightsoul Burst: once per action, so it cannot recurse or multi-proc */
      if(/^(mavuika\.(skill|bike|ult)|citlali\.(skill|ult))$/.test(skill.id))battle.getActiveCharacters(actor.teamId).forEach(function(c){if(c.characterId==="genshin.xilonen"&&!c.defeated)xlDef(c.instanceId,ctx);});
      if(actor.characterId!=="genshin.xilonen"||actor.defeated)return;
      var m=actor.metadata,ns=m.xlNS||0,on=!!m.xlB,t=m.xlT||0,r=m.xlR||0,S=xlSamples(actor),sup=S.n>=2;
      function foes(){return battle.getActiveCharacters().filter(function(c){return c.teamId!==actor.teamId&&!c.defeated;});}
      if(r>0&&skill.id!=="xilonen.ult"){xlHeal(actorId,ctx);r--;}
      if(skill.id==="xilonen.skill"){on=true;t=2;ns=Math.min(90,ns+45);}
      else if(on){
        if(skill.id==="xilonen.basic"&&sup)ns=Math.min(90,ns+35);
        t--;
      }
      if(ns>=90){ns=0;on=false;t=0;xlDef(actorId,ctx);
        if(sup){foes().forEach(function(f){S.list.forEach(function(el){var a=applyEffectCore({kind:"damage_received",amount:0.001,duration:3,targetId:f.instanceId,sourceId:actorId,effectId:"xl_res_"+el,stackBehavior:"refresh"},ctx);if(!a.ok)bail(a);});});
          log("XL_SHRED",actorId,foes().map(function(f){return f.instanceId;}),"RES SHRED ACTIVATED",{els:S.list});}}
      if(t<=0){if(on)ns=0;on=false;}
      if(skill.id==="xilonen.ult"){
        if(sup){r=3;xlHeal(actorId,ctx);}
        else{r=0;[1,2].forEach(function(beat){log("XL_BEAT",actorId,foes().map(function(f){return f.instanceId;}),"♫ Beat "+beat,{beat:beat});
          foes().forEach(function(f){var a=getC(actorId),roll=Damage.rollCrit(a.currentStats.critRate,rng),c=Damage.calculate({atk:a.currentStats.def,def:f.currentStats.def,multiplier:1.5,isCrit:roll.isCrit,critDmg:a.currentStats.critDmg,dealtPct:pctOf(a,"damage_dealt"),receivedPct:pctOf(f,"damage_received")});if(!c.ok)bail(c);
            applyDamage(actorId,f.instanceId,c.damage,{baseDamage:c.baseDamage,afterDefense:c.afterDefense,isCrit:c.isCrit,critMultiplier:c.critMultiplier,skillId:null,label:"beat",critRate:a.currentStats.critRate,critDmg:a.currentStats.critDmg},ctx);});});}
      }
      M(battle.setMeta(actorId,{xlNS:ns,xlB:on,xlT:t,xlR:r,xlS:S.list,xlSup:sup}));
    }
    function gawTurn(actorId, skill, tids, ctx) {
      var me = getC(actorId), id = me.characterId;
      if (id !== "boss.tarpit-leviathan" && id !== "boss.hourglass-seraph") return;
      function foes() { return battle.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId && gawUp(c); }); }
      function pct(t, p, label) { if (!gawUp(getC(t.instanceId))) return; var v = Math.round(t.maxHP * p); applyDamage(actorId, t.instanceId, v, { baseDamage: v, skillId: skill.id, label: label }, ctx); }
      function put(t, spec) { if (gawUp(getC(t.instanceId))) { var a = applyEffectCore(Object.assign({ targetId: t.instanceId, sourceId: actorId }, spec), ctx); if (!a.ok) bail(a); } }
      function say(text) { log("GAW_SKILL", actorId, foes().map(function (f) { return f.instanceId; }), me.characterName + ": " + text, {}); }
      var n = me.metadata.gawN || 0; M(battle.setMeta(actorId, { gawN: n + 1 }));
      var target = getC(tids[0]), others = foes().filter(function (f) { return f.instanceId !== tids[0]; });
      if (id === "boss.tarpit-leviathan") {
        gawResummon(me, ctx);
        var step = n % 5;
        if (step === 0) { say("Tar Claws"); others.forEach(function (f) { pct(f, 0.1, "Tar Claws"); }); }
        if (step === 1) { say("Sludge Volley"); [target].concat(others.slice(0, 2)).forEach(function (f) { put(f, { kind: "damage_over_time", flat: Math.round(f.maxHP * 0.06), duration: 2, effectId: "gaw_sludge" }); put(f, { kind: "spd", amount: -30, duration: 2, effectId: "gaw_slow" }); }); }
        if (step === 2) { say("Sticky Venom"); [target].concat(others.slice(0, 1)).forEach(function (f) { put(f, { kind: "stun", duration: 1, effectId: "gaw_stun" }); }); }
        if (step === 3) { var big = foes().sort(function (a, b) { return b.maxHP - a.maxHP; })[0]; if (big) { say("Devour " + big.characterName); pct(big, 0.3, "Devour"); put(big, { kind: "stun", duration: 1, effectId: "gaw_devour" }); } }
        if (step === 4) { say("Miasma Breath"); foes().forEach(function (f) { pct(f, 0.1, "Miasma Breath"); put(f, { kind: "damage_over_time", flat: Math.round(f.maxHP * 0.05), duration: 2, effectId: "gaw_rot" }); put(f, { kind: "healing_received", amount: -30, duration: 2, effectId: "gaw_noheal" }); }); }
        return;
      }
      if ((me.metadata.gawR || 0) >= 3) { say("REVERSAL!"); foes().forEach(function (f) { pct(f, 0.5, "Reversal"); put(f, { kind: "stun", duration: 1, effectId: "gaw_reversal" }); }); M(battle.setMeta(actorId, { gawR: 0 })); }
      var doomed = me.metadata.gawD;
      if (doomed) { var d = getC(doomed); M(battle.setMeta(actorId, { gawD: null })); if (gawUp(d)) { say("Doom falls on " + d.characterName); pct(d, 1, "Doom"); } }
      var k = n % 4;
      if (k === 0) { say("Judgement"); [target].concat(others.slice(0, 1)).forEach(function (f) { pct(f, 0.2, "Judgement"); }); put(target, { kind: "stun", duration: 1, effectId: "gaw_judge" }); }
      if (k === 1) { say("Wings of Silence"); foes().forEach(function (f) { pct(f, 0.2, "Wings of Silence"); put(f, { kind: "silence", duration: 1, effectId: "gaw_silence" }); }); }
      if (k === 2) {
        var pillars = gawAdds(me).length; if (pillars) { say("Pillarfall x" + pillars); foes().forEach(function (f) { pct(f, 0.06 * pillars, "Pillarfall"); }); }
        var mark = foes().sort(function (a, b) { return a.slot - b.slot; })[0];
        if (mark) { M(battle.setMeta(actorId, { gawD: mark.instanceId })); say("⚠ " + mark.characterName + " is marked for Doom — shield them!"); }
      }
      if (k === 3) { say("Column of Light"); foes().forEach(function (f) { put(f, { kind: "damage_over_time", flat: Math.round(f.maxHP * 0.1), duration: 2, effectId: "gaw_burn" }); put(f, { kind: "spd", amount: -50, duration: 1, effectId: "gaw_light" }); }); }
    }
    function teamChain(actorId, skill, tids, ctx, onlyHyacine) {
      var K = root.GA_CL_CFG, actor = getC(actorId); if (!actor) return;
if (/^gaw\./.test(skill.id)) { gawTurn(actorId, skill, tids, ctx); return; }
if (actor.characterId === "boss.ultimate-dummy") {
  var foeList = battle.getActiveCharacters().filter(function (c) { return c.teamId !== actor.teamId && c.alive && !c.defeated; });
  if (skill.id === "dummy.skill") { var at = getC(tids[0]).slot; foeList.forEach(function (f) { if (Math.abs(f.slot - at) === 1) strike(actorId, f.instanceId, 1, 0, 0, "Shockwave"); }); }
  if (skill.id === "dummy.ult") {
    if (!actor.metadata.dumC) { M(battle.setMeta(actorId, { dumC: 1 })); gainCore(actorId, "energy", 100, { sourceId: actorId, reason: "dummy.charge" }, ctx); }
    else { M(battle.setMeta(actorId, { dumC: 0 })); foeList.forEach(function (f) { strike(actorId, f.instanceId, 3, 0, 0, "Ultimate Impact");
      if (getC(f.instanceId).alive) applyEffectCore({ targetId: f.instanceId, sourceId: actorId, kind: "damage_dealt", amount: -15, mode: "percent", duration: 2, effectId: "dum_weak", stackBehavior: "refresh", metadata: { label: "Ultimate Impact: DMG -15%" } }, ctx); }); }
  }
  return;
}
      function up(c) { return !!c && c.alive && !c.defeated; }
      if (onlyHyacine) { hyacine(); return; }
      function foes() { return battle.getActiveCharacters().filter(function (c) { return c.teamId !== actor.teamId && up(c); }); }
      function stack(id) {
        var c = getC(id); if (!up(c)) return;
        var res = c.uniqueState.enflamement ? "enflamement" : c.uniqueState.wolflame ? "wolflame" : c.uniqueState.bravo ? "bravo" : null; if (!res) return;
        var before = c.uniqueState[res].values.stacks || 0; if (before >= K.max) return;
        M(battle.adjustUniqueCounter(id, res, "stacks", 1, { min: 0, max: K.max }));
        log("UNIQUE_RESOURCE_GAINED", id, [id], c.characterName + " gained 1 " + (res === "wolflame" ? "Wolflame" : res === "bravo" ? "Bravo" : "Enflamement") + " (" + (before + 1) + "/" + K.max + ")", { mechanicId: res, key: "stacks", resource: res, amount: 1 });
      }
      function mavuika() {
        if (actor.characterId !== "genshin.mavuika") {
          if (skill.type === "basic") battle.getActiveCharacters(actor.teamId).forEach(function (m) { if (m.characterId === "genshin.mavuika" && up(m)) gainCore(m.instanceId, "energy", 15, { fs: true, sourceId: actorId, reason: "ally_basic" }, ctx); });
          return;
        }
        var me = getC(actorId); if (!up(me)) return;
        var m = me.metadata, ns = m.mvNS || 0, form = m.mvF || "", c = m.mvC || 0, b = m.mvB || 0;
        function spend() { var n = Math.min(20, ns); ns -= n; mvNightsoul(actorId, n, ctx); if (!ns) form = ""; }
        if (skill.id === "mavuika.skill") { ns = 80; form = "ring"; }
        if (skill.id === "mavuika.bike") { ns = 80; form = "bike"; }
        if (skill.id === "mavuika.basic" && form === "bike" && !c) spend();
        if (form === "ring") {
          log("MV_RING", actorId, [actorId], "Ring of Searing Radiance", {});
          foes().forEach(function (f) { strike(actorId, f.instanceId, 0.4, 0, b, "ring"); }); spend();
        }
        if (skill.id === "mavuika.ult") { c = 2; b /= 2; }
        else if (c > 0) { c--; b = c ? b / 2 : 0; }
        M(battle.setMeta(actorId, { mvNS: ns, mvF: form, mvC: c, mvB: b }));
      }
      /* Citlali's turn: resources first, then Itzpapa's end-of-turn volley (no SP, no new turn, cannot retrigger). */
      function citlali() {
        var K = root.GA_CI_CFG, me = getC(actorId); if (!up(me)) return;
        var ns = me.metadata.ciNS || 0, iz = me.metadata.ciIz || 0;
        tids.forEach(function (id) { ciAura(actorId, id, ctx); });
        if (skill.id === "citlali.skill") { ns = Math.min(K.nsMax, ns + K.nsGain); iz = K.turns; }
        if (skill.id === "citlali.ult") { ns = Math.min(K.nsMax, ns + K.nsGain); if (iz > 0) iz = K.turns; }
        if (skill.id !== "citlali.basic") ciShields(actorId, ctx);
        if (iz > 0 && ns >= K.nsCost) {
          log("CI_ITZ", actorId, foes().map(function (f) { return f.instanceId; }), "✦ Itzpapa", {});
          foes().forEach(function (f) { if (strike(actorId, f.instanceId, K.itz, 0, 0, "itzpapa")) ciAura(actorId, f.instanceId, ctx); });
          ns -= K.nsCost; iz--; mvNightsoul(actorId, K.nsCost, ctx);
        } else if (iz > 0) iz--;
        if (ns < K.nsCost) iz = 0;
        M(battle.setMeta(actorId, { ciNS: ns, ciIz: iz, ciGain: false }));
      }
      if (actor.characterId === "genshin.citlali") citlali();
      function strike(srcId, tid, mult, ignore, bonus, label) {
        var a = getC(srcId), t = getC(tid); if (!up(a) || !up(t)) return false;
        var roll = Damage.rollCrit(a.currentStats.critRate, rng); if (!roll.ok) bail(roll);
        var calc = Damage.calculate({ atk: a.currentStats.atk, def: t.currentStats.def * (1 - ignore), multiplier: mult * (label === "team-fua" || skill.id === "changli.skill_enhanced" ? 1 : /^wuwa\.(changli|brant|lupa)$/.test(a.characterId) ? 0.9 : 1), isCrit: roll.isCrit, critDmg: a.currentStats.critDmg,
          dealtPct: pctOf(a, "damage_dealt") + clResonance(a) + bonus, receivedPct: pctOf(t, "damage_received") });
        if (!calc.ok) bail(calc);
        applyDamage(srcId, tid, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: calc.isCrit, critMultiplier: calc.critMultiplier, skillId: null, label: label, critRate: a.currentStats.critRate, critDmg: a.currentStats.critDmg }, ctx);
        return true;
      }
      if (skill.id === "changli.skill_enhanced") foes().forEach(function (f) { if (f.instanceId !== tids[0]) strike(actorId, f.instanceId, K.splash, K.defIgnore, 0, "splash"); });
      /* The +30% buff is granted after the ultimate so it lasts Changli's next 2 turns. */
      if (skill.id === "changli.ult" && up(getC(actorId))) M(battle.setMeta(actorId, { clFuaUntil: (getC(actorId).metadata.clTurns || 0) + K.fuaTurns + 1 }));
      if (actor.characterId === "wuwa.changli") M(battle.setMeta(actorId, { clTurns: (getC(actorId).metadata.clTurns || 0) + 1 }));
      hyacine();
      function hyacine() {
        battle.getActiveCharacters().filter(function (c) { return c.characterId === "hsr.hyacine" && up(c); }).forEach(function (o) {
          var oid = o.instanceId, m = o.metadata, ally = o.teamId === actor.teamId, id = oid === actorId ? skill.id.slice(8) : "";
          var on = !!m.hyI || id === "skill" || id === "ult", ch = m.hyC || 0, hb = m.hyB || 0, t = m.hyT || 0, healed = false;
          if (id) { t = Math.max(0, t - 1); if (!t) hb = 0; }
          function team() { return battle.getActiveCharacters().filter(function (c) { return c.teamId === o.teamId && up(c); }); }
          function low() { return team().sort(function (a, b) { return a.currentHP / a.maxHP - b.currentHP / b.maxHP; })[0]; }
          function heal(c, pct, flat) {
            if (!c) return;
            var amt = Math.round((getC(oid).maxHP * pct + (flat || 0)) * (1 + hb * 0.05)), h = healCore(oid, c.instanceId, amt, "hyacine", ctx), n = getC(c.instanceId);
            if (h.healed > 0) healed = true;
            var over = n.currentHP >= n.maxHP ? amt - (h.healed || 0) : 0, sh = Math.max(n.shield, Math.min(n.shield + over, Math.round(n.maxHP * 0.15)));
            if (sh > n.shield) M(battle.setResource(n.instanceId, "shield", sh));
          }
          if (id === "basic") heal(low(), 0.05);
          if (id === "skill") { team().forEach(function (c) { heal(c, 0.15, 150); }); heal(low(), 0.05); }
          if (id === "ult") { team().forEach(function (c) { cleanseCore(c.instanceId, { count: 1 }, ctx); heal(c, 0.2, 250); }); heal(low(), 0.1); }
          var hurt = ally ? !!(skill.metadata && skill.metadata.hpCost) : (skill.effects || []).some(function (e) { return e.type === "damage"; });
          if (on && hurt && ++ch >= 3) { ch = 0; team().forEach(function (c) { heal(c, c.currentHP < c.maxHP * 0.4 ? 0.2 : 0.12); }); gainCore(oid, "energy", 10, { sourceId: oid, reason: "hyacine.followup" }, ctx); }
          if (healed) { hb = Math.min(3, hb + 1); t = 2; }
          var fx = m.hyFx || 0; if (healed) fx++;
          M(battle.setMeta(oid, { hyI: on, hyC: ch, hyB: hb, hyT: t, hyFx: fx }));
        });
      }
      evernight();
      function evernight() {
        var used = !!(skill.metadata && skill.metadata.hpCost);
        battle.getActiveCharacters().filter(function (c) { return c.characterId === "hsr.evernight" && c.teamId === actor.teamId && up(c); }).forEach(function (owner) {
          var oid = owner.instanceId, self = oid === actorId, m = owner.metadata, id = self ? skill.id.slice(10) : "";
          var mem = m.evM == null ? 2 : m.evM, echo = m.evE || 0, on = !!m.evOn || id === "skill" || id === "ult", night = m.evN || 0, sum = m.evS || 0;
          if (self) { night = Math.max(0, night - 1); sum = id === "ult" ? 2 : Math.max(0, sum - 1); }
          function foes() { return battle.getActiveCharacters().filter(function (c) { return c.teamId !== owner.teamId && up(c); }); }
          function buff(tid, amt, turns, eid, label) { var r = applyEffectCore({ targetId: tid, sourceId: oid, kind: "damage_dealt", amount: amt, mode: "percent", duration: turns, effectId: eid, stackBehavior: "refresh", metadata: { label: label } }, ctx); if (!r.ok) bail(r); }
          function hit(f, mult, label) {
            var a = getC(oid), t = getC(f.instanceId); if (!up(a) || !up(t)) return;
            var roll = Damage.rollCrit(a.currentStats.critRate, rng); if (!roll.ok) bail(roll);
            var c = Damage.calculate({ atk: a.maxHP, def: t.currentStats.def, multiplier: mult, isCrit: roll.isCrit, critDmg: a.currentStats.critDmg, dealtPct: pctOf(a, "damage_dealt") + (night > 0 ? 20 : 0) + (sum > 0 ? 15 : 0), receivedPct: pctOf(t, "damage_received") }); if (!c.ok) bail(c);
            applyDamage(oid, t.instanceId, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: c.isCrit, critMultiplier: c.critMultiplier, skillId: null, label: label, critRate: a.currentStats.critRate, critDmg: a.currentStats.critDmg }, ctx);
          }
          if (id === "ult") {
            foes().forEach(function (f) { hit(f, 0.12, "Evey"); });
            battle.getActiveCharacters().filter(function (c) { return c.teamId === owner.teamId && up(c); }).forEach(function (c) { buff(c.instanceId, 20, 2, "ev_ult", "Night Without Tomorrow"); });
            mem += 3;
          }
          if (id === "skill") mem += 2;
          if (self && /^(basic|skill|ult)$/.test(id)) mem += 1;
          if (used) {
            mem += 1; if (on) echo += 1;
            if (night > 0 && up(getC(actorId))) buff(actorId, 15, 1, "ev_blood", "Eternal Night: HP spent");
          }
          if (echo >= 3) {
            echo = 0;
            foes().forEach(function (f) { hit(f, 0.15, "Crimson Tide"); });
            var heal = Math.round(getC(oid).maxHP * 0.05);
            battle.getActiveCharacters().filter(function (c) { return c.teamId === owner.teamId && up(c); }).forEach(function (c) { healCore(oid, c.instanceId, heal, "crimson_tide", ctx); });
            gainCore(oid, "energy", 15, { sourceId: oid, reason: "evernight.tide" }, ctx);
          }
          mem = Math.min(6, mem);
          if (mem >= 6 && night === 0) { mem = 0; night = 2; buff(oid, 25, 2, "ev_night", "Eternal Night"); }
          M(battle.setMeta(oid, { evM: mem, evE: echo, evOn: on, evN: night, evS: sum }));
        });
      }
      if (actor.characterId === "hsr.castorice") castorice();
      ahaAct(actorId, skill, tids, ctx);
      gaSyncPets();
      function castorice() {
        var me = getC(actorId), id = skill.id.slice(10), de = me.metadata.caDE > 0;
        function living() { return battle.getActiveCharacters().filter(function (c) { return c.teamId !== actor.teamId && up(c); }); }
        function hit(f, mult, label) {
          var a = getC(actorId), t = getC(f.instanceId); if (!up(a) || !up(t)) return;
          var rate = a.currentStats.critRate + (de ? 15 : 0), roll = Damage.rollCrit(rate, rng); if (!roll.ok) bail(roll);
          var c = Damage.calculate({ atk: a.maxHP, def: t.currentStats.def, multiplier: mult, isCrit: roll.isCrit, critDmg: a.currentStats.critDmg, dealtPct: globalThis.gaCa(a) + pctOf(a, "damage_dealt"), receivedPct: pctOf(t, "damage_received") }); if (!c.ok) bail(c);
          applyDamage(actorId, t.instanceId, c.damage, { baseDamage: c.baseDamage, afterDefense: c.afterDefense, isCrit: c.isCrit, critMultiplier: c.critMultiplier, skillId: null, label: label, critRate: rate, critDmg: a.currentStats.critDmg }, ctx);
        }
        if (id === "skill_enhanced") living().forEach(function (f) { hit(f, f.instanceId === tids[0] ? 0.15 : 0.075, "Netherwing"); });
        if (id === "ult") living().forEach(function (f) { hit(f, 0.075, "Netherwing"); });
        if ((id === "skill" || id === "ult") && me.metadata.caNW) living().forEach(function (f) { hit(f, id === "ult" ? 0.075 : (de ? 0.3 : 0.25), "Netherwing follow-up"); });
        gainCore(actorId, "energy", 10, { sourceId: actorId, reason: "castorice.passive" }, ctx);
        M(battle.setMeta(actorId, { caDE: id === "ult" ? 2 : Math.max(0, (me.metadata.caDE || 0) - 1), caFx: { n: ((me.metadata.caFx || {}).n || 0) + 1, k: id } }));
      }
      mavuika();
      zani();
      if (actor.characterId === "wuwa.phoebe") phoebe();
      function phoebe(){
        var me=getC(actorId), m=me.metadata, abs=me.uniqueState.state.values.state==="absolution", id=skill.id, turns=m.phTurns||0, o={phTurns:turns+1};
                var list=id==="phoebe.ult"?foes():tids.map(getC).filter(up), add=id==="phoebe.skill"?(abs?1:2):id==="phoebe.ult"?(abs?1:3):0, total=0;
        list.forEach(function(t){
          var tid=t.instanceId;
          if(abs) strike(actorId,tid,skill.effects[0].value*((m.phAbsUntil||0)>turns?0.7:0.4),0,0,"phoebe-absolution");
          t=getC(tid); if(!add||!up(t)) return;
          var f=t.metadata.frz||0, n=Math.min(5,f+add); total+=n-f;
          M(battle.setMeta(tid,{frz:n,frzSrc:actorId}));
          if(id==="phoebe.skill"&&!t.metadata.phDazzled&&!Effects.hasKind(t.statusEffects,"status_immunity")){
            var r=applyEffectCore({targetId:tid,sourceId:actorId,kind:"spd",amount:-10,mode:"percent",duration:2,effectId:"ph_dazzle",stackBehavior:"refresh",metadata:{label:"Mirror Dazzle"}},ctx); if(!r.ok) bail(r);
            M(battle.setMeta(tid,{phDazzled:true}));
          }
        });
        /* direct metadata write: no events, so no trigger loop */
        if(total) battle.getActiveCharacters(actor.teamId).forEach(function(z){ if(z.characterId==="wuwa.zani"&&up(z)) M(battle.setMeta(z.instanceId,{zBlaze:Math.min(100,(z.metadata.zBlaze||0)+total*5)})); });
        if(id==="phoebe.ult") o[abs?"phAbsUntil":"phAmpUntil"]=turns+3;
        M(battle.setMeta(actorId,o));
      }
      function zani(){
        var tid=tids[0];
        battle.getActiveCharacters().forEach(function(z){
          if(z.teamId===actor.teamId||!up(z)||!z.metadata.zGuard||tids.indexOf(z.instanceId)<0||Effects.restrictions(z.statusEffects).disabled)return;
          M(battle.setMeta(z.instanceId,{zGuard:z.metadata.zGuard-1}));
          log("TEAM_FOLLOW_UP",z.instanceId,[actorId],"🛡 "+z.characterName+" counter → "+actor.characterName,{kind:"counter"});
          strike(z.instanceId,actorId,0.8,0,0,"zani-counter");
        });
        if(actor.characterId!=="wuwa.zani")return;
        var Z=root.GA_ZN_CFG, m=getC(actorId).metadata, blaze=m.zBlaze||0, hits=m.zHits||0, id=skill.id;
        function meta(o){M(battle.setMeta(actorId,o));}
        var sh=m.zShield||0; if(sh){M(battle.setResource(actorId,"shield",Math.max(0,getC(actorId).shield-sh)));meta({zShield:0,zGuard:0});}
        var t=getC(tid), inf=/_enhanced$/.test(id);
        if(inf&&!hits)blaze=Math.min(100,blaze+Z.ultBlaze); /* Rekindle Blaze, granted on the first Inferno attack */
        /* bonus damage from Blaze held before this attack */
        var pct=blaze/100*0.3+(inf?0.4:0), base=skill.effects[0].value;
        if(pct>0)(id==="zani.skill_enhanced"?tids:[tid]).forEach(function(x){strike(actorId,x,base*pct,0,0,"zani-blaze");});
        if(id==="zani.basic"){ if(up(getC(tid)))M(battle.setMeta(tid,{frz:Math.min(Z.frzMax,(getC(tid).metadata.frz||0)+1)})); blaze+=Z.gain; }
        if(id==="zani.skill"){
          var f=t?(t.metadata.frz||0):0, n=Math.ceil(f/2); if(n){M(battle.setMeta(tid,{frz:f-n}));blaze+=n*Z.per;}
          var add=Math.round(getC(actorId).currentStats.atk*0.6); M(battle.setResource(actorId,"shield",getC(actorId).shield+add)); var G=Z.guardMax; meta({zShield:add,zGuard:Math.min(G,(getC(actorId).metadata.zGuard||0)+Z.guardSelf)});
          battle.getActiveCharacters(actor.teamId).forEach(function(a){ if(a.instanceId!==actorId&&up(a)) M(battle.setMeta(a.instanceId,{zGuard:Math.min(G,(a.metadata.zGuard||0)+Z.guardTeam)})); });
        }
        blaze=Math.min(100,blaze);
        if(inf){
          blaze=Math.max(0,blaze-(id==="zani.basic_enhanced"?Z.cost:Z.skCost)); hits++;
          if(blaze<=0){
            var alive=foes(), last=alive.filter(function(x){return x.instanceId===tid;})[0]||alive[0];
            if(hits>=2&&last){log("TEAM_FOLLOW_UP",actorId,[last.instanceId],"☀ The Last Stand!",{kind:"last_stand"});strike(actorId,last.instanceId,Z.last,0,0,"zani-last");}
            (battle.getCharacter(actorId).statusEffects||[]).forEach(function(e){if(e.metadata&&e.metadata.stateMechanicId==="state")M(battle.removeEffect(e.effectInstanceId));});
            M(battle.setUniqueValue(actorId,"state","state","normal")); M(battle.setUniqueValue(actorId,"state","remaining",0)); hits=0;
          }
        }
        meta({zBlaze:blaze,zHits:hits});
      }
      
      var LP = root.GA_LP_CFG;
      if (skill.id === "lupa.skill_enhanced") foes().forEach(function (f) { if (f.instanceId !== tids[0]) strike(actorId, f.instanceId, LP.splash, 0, 0, "splash"); });
      if (actor.characterId === "hsr.jing-yuan" && getC(actorId).metadata.lpFua > 0) M(battle.setMeta(actorId, { lpFua: getC(actorId).metadata.lpFua - 1 }));
       if (TRIO_IDS.indexOf(actor.characterId) < 0) return;
      var BR = root.GA_BR_CFG, fb = fcBrant(actor.teamId), boosted = !!fb && (fb.metadata.fc || 0) >= BR.comboMax;
      if (boosted) { M(battle.setMeta(fb.instanceId, { fc: 0 })); log("FUSION_COMBO", actorId, tids, "🔥 Fusion Combo! " + actor.characterName + " +50% DMG", {}); }
      if (skill.id === "brant.skill") brSupport(actorId, 0, BR.skillShield, ctx);
      if (skill.id === "brant.skill_enhanced") brSupport(actorId, BR.enhHeal, BR.enhShield, ctx);
      if (skill.id === "brant.ult") brSupport(actorId, BR.ultHeal, BR.ultShield, ctx);
      /* lpFua = remaining own turns of Lupa's follow-up buff. */
      var left = getC(actorId).metadata.lpFua || 0; if (left > 0) M(battle.setMeta(actorId, { lpFua: left - 1 }));
      if (skill.id === "lupa.ult") battle.getActiveCharacters(actor.teamId).filter(up).forEach(function (c) { M(battle.setMeta(c.instanceId, { lpFua: LP.buffTurns })); });
      var allies = 0;
      battle.getActiveCharacters(actor.teamId).filter(function (c) { return c.instanceId !== actorId && TRIO_IDS.indexOf(c.characterId) >= 0; })
        .sort(function (a, b) { return TRIO_IDS.indexOf(a.characterId) - TRIO_IDS.indexOf(b.characterId); }).slice(0, 2).forEach(function (m) {
          var cur = getC(m.instanceId), cfg = TRIO[m.characterId];
          if (!cfg || !up(cur) || Effects.restrictions(cur.statusEffects).disabled) return;
          var list = foes(); if (!list.length) return;
          var t = list.filter(function (f) { return f.instanceId === tids[0]; })[0] || list.sort(function (a, b) { return a.currentHP - b.currentHP; })[0];
          var cl = m.characterId === "wuwa.changli", buff = cl && (cur.metadata.clTurns || 0) < (cur.metadata.clFuaUntil || 0) ? K.fuaBuff : 0;
          log("TEAM_FOLLOW_UP", m.instanceId, [t.instanceId], "⚔ " + m.characterName + " follow-up → " + t.characterName, { actionNumber: battle.getInfo().actionNumber });
          buff += (getC(m.instanceId).metadata.lpFua > 0 ? LP.fuaBuff : 0) + (skill.id === "lupa.skill_enhanced" ? LP.chainBuff : 0);
          if (!strike(m.instanceId, t.instanceId, cfg.mult, 0, buff, "team-fua")) return;
          allies++; stack(m.instanceId);
          if (m.characterId === "wuwa.brant") brSupport(m.instanceId, BR.fuaHeal, 0, ctx);
        });
      if (allies === 2) {
        var f2 = fcBrant(actor.teamId);
        if (f2 && !boosted) M(battle.setMeta(f2.instanceId, { fc: Math.min(BR.comboMax, (f2.metadata.fc || 0) + 1) }));
      }
    }

    var api = {
      getInfo: function () {
        var i = battle.getInfo(); if (!i) return fail("DISPOSED", "battle", "this battle state has been disposed");
        return { ok: true, matchId: i.matchId, status: i.status, turnNumber: i.turnNumber, actionNumber: i.actionNumber, currentActorId: i.currentActorId, basicAttackMultiplier: basicMult,
                 resourceRules: jsonCopy(rules), limits: Object.assign({}, limits) };
      },
      getTimelineOrder: getTimelineOrder,
      peekNextActor: function () {
        var g = gone(); if (g) return g;
        var due = duePulls();
        for (var d = 0; d < due.length; d++) { var ds = pulledSummons(due[d]); if (ds.length) return { ok: true, actorId: ds[0], actionValue: 0, summon: true }; }
        var pulled = pickPull(); if (pulled) return { ok: true, actorId: pulled, actionValue: 0 };
        var ex = pickExtra(); if (ex) return { ok: true, actorId: ex, actionValue: 0, extraTurn: true };
        var sEs = summonEntries(), p = Timeline.planNext(sEs.length ? eligibleEntries().concat(sEs) : eligibleEntries()); if (!p.ok) return p;
        var pk = { ok: true, actorId: p.actorId, actionValue: p.elapsed };
        if (isSummonEntry(p.actorId, sEs)) pk.summon = true;
        return pk;
      },

      start: function () {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var st = battle.getStatus();
          if (st !== "initializing" && st !== "ready") return fail("INVALID_STATE", "status", "a battle can only be started from 'initializing' or 'ready' (is '" + String(st) + "')");
          var v = battle.validate();
          if (!v || !v.valid) return failMany([mkIssue("INVALID_BATTLE_STATE", "battle", "the battle state failed validation")].concat(v && v.errors || []));
          var teams = battle.getTeams();
          if (teams.length < 2) return fail("NOT_ENOUGH_TEAMS", "teams", "at least two teams are required (got " + teams.length + ")");
          var live = teams.filter(function (t) { return t.teamStatus === "active" && battle.getActiveCharacters(t.teamId).length > 0; });
          if (live.length < 2) return fail("NOT_ENOUGH_TEAMS", "teams", "at least two active teams with a living character are required (got " + live.length + ")");
          ctx.touched = true;
          if (st === "initializing") M(battle.setStatus("ready"));
          M(battle.setStatus("in_progress"));
          var chars = battle.getCharacters();
          chars.forEach(function (c) {
            var b = Timeline.baseActionValue(c.currentStats.spd);
            M(battle.setTimelineEntry(c.instanceId, { speed: c.currentStats.spd, baseActionValue: b, currentActionValue: c.alive ? b : null }));
          });
          if (summonCapable()) battle.getSummons().forEach(function (sm) {
            if (sm.status !== "active" || !summonHandlers[sm.summonType] || !isNum(sm.timelineState.speed)) return;
            var sb = Timeline.baseActionValue(sm.timelineState.speed);
            if (sb !== null) M(battle.updateSummon(sm.summonInstanceId, { timelineState: { baseActionValue: sb, currentActionValue: sb } }));
          });
          chars.forEach(function (c) {
            if (["hsr.castorice", "hsr.evernight", "hsr.hyacine"].indexOf(c.characterId) < 0) return;
            if (!chars.some(function (h) { return h.characterId === "hsr.hyacine" && h.teamId === c.teamId; })) return;
            M(battle.setResourceMax(c.instanceId, "hp", c.maxHP + 500));
            M(battle.setResource(c.instanceId, "hp", c.currentHP + 500));
          });
          log("MATCH_STARTED", null, [], "Battle started", { teams: teams.length, characters: chars.length });
          queueEvent("BATTLE_START", { sourceId: null, targetId: null });
          battle.getActiveCharacters().forEach(function (c) { if (c.characterId === "hsr.lingsha") M(battle.setMeta(c.instanceId, { lsF: root.GA_LS_CFG.fyStart, lsN: 1, lsFx: [{ n: 1, k: "summon", t: [] }] })); }); gaSyncPets();
          flush();
          return { ok: true, status: "in_progress", order: getTimelineOrder().order };
        });
      },

      startTurn: function () {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          var info = battle.getInfo();
          if (info.currentActorId !== null) return fail("TURN_IN_PROGRESS", "currentActorId", "'" + info.currentActorId + "' is already acting; call executeAction() first");
          if (standingCount() < 2) return fail("BATTLE_DECIDED", "teams", "fewer than two teams have a surviving character; call checkVictory() to finish the battle");
          /* a fallen ally loses its pull (nothing may be left over for a later revival) */
          battle.getCharacters().forEach(function (c) { if (c.metadata.avPull && !alive(c)) { ctx.touched = true; dropPull(c.instanceId); } });
          var summonLog = [], due = duePulls();
          for (var di = 0; di < due.length; di++) {
            var ids = pulledSummons(due[di]);
            ctx.touched = true; dropPull(due[di]); /* cleared first: one pull can never activate twice */
            for (var si = 0; si < ids.length; si++) {
              if (!isSummonEntry(ids[si], summonEntries())) continue;
              summonLog.push(runSummonTurn(ids[si], ctx));
              if (win.defeated) {
                var pfin = settle();
                if (pfin.finished) return { ok: true, actorId: null, elapsed: 0, turnNumber: info.turnNumber, extraTurn: false, canAct: false, mustSkip: false, restrictions: null,
                                            defeatedAtTurnStart: false, battleFinished: true, result: pfin.result, summonActions: summonLog };
              }
            }
          }
          var pulledId = pickPull(), extraId = pulledId === null ? pickExtra() : null, extra = extraId !== null, plan, sEs = [];
          if (pulledId !== null) {
            plan = { ok: true, actorId: pulledId, elapsed: 0, updates: [] };
            ctx.touched = true;
            M(battle.setMeta(pulledId, { avPull: { phase: "summon", summons: getC(pulledId).metadata.avPull.summons } }));
          } else if (extra) plan = { ok: true, actorId: extraId, elapsed: 0, updates: [] };
          else {
            /* Phase 3C: summons share the timeline. Any summon that comes before the next character is resolved right here. */
            for (var guard = 0; ; guard++) {
              sEs = summonEntries();
              plan = Timeline.planNext(sEs.length ? eligibleEntries().concat(sEs) : eligibleEntries()); if (!plan.ok) return plan;
              if (!sEs.length || !isSummonEntry(plan.actorId, sEs)) break;
              if (guard >= SUMMON_TURN_CAP) return fail("SUMMON_LOOP", "summons", "more than " + SUMMON_TURN_CAP + " summon turns in a row without a character turn");
              ctx.touched = true;
              applyAvUpdates(plan.updates, sEs);
              summonLog.push(runSummonTurn(plan.actorId, ctx));
              if (win.defeated) {
                var sfin = settle();
                if (sfin.finished) return { ok: true, actorId: null, elapsed: plan.elapsed, turnNumber: info.turnNumber, extraTurn: false, canAct: false, mustSkip: false, restrictions: null,
                                            defeatedAtTurnStart: false, battleFinished: true, result: sfin.result, summonActions: summonLog };
              }
            }
          }
          ctx.touched = true;
          applyAvUpdates(plan.updates, sEs);
          if (extra) {
            var ee = battle.getTimelineEntry(plan.actorId), md = Object.assign({}, ee.metadata, { extraChain: (ee.metadata.extraChain || 0) + 1 });
            M(battle.setTimelineEntry(plan.actorId, { pendingExtraTurns: ee.pendingExtraTurns - 1, actionType: "extra_turn", metadata: md }));
          }
          M(battle.setTurnInfo({ turnNumber: info.turnNumber + 1, currentActorId: plan.actorId }));
          var actor = battle.getCharacter(plan.actorId);
          log("TURN_STARTED", plan.actorId, [], actor.characterName + "'s turn" + (extra ? " (extra action)" : ""), extra ? { elapsedActionValue: 0, extraTurn: true } : { elapsedActionValue: plan.elapsed });
          var fell = false;
          if (!extra) { processDots(plan.actorId, ctx); flush(); if (!alive(getC(plan.actorId))) fell = true; }
      if (!fell && !extra) {
        var am = getC(plan.actorId).metadata;
        if (am.ahaCD > 0) ahaSet(plan.actorId, { ahaCD: am.ahaCD - 1 });
        ygTick(plan.actorId);
        if (am.ahaCB && am.ygFresh) ahaSet(plan.actorId, { ygFresh: 0 });
        else if (am.ahaCB) ahaSet(plan.actorId, { ahaCB: am.ahaCB.n > 1 ? { v: am.ahaCB.v, n: am.ahaCB.n - 1 } : null });
        ahaTurn(plan.actorId, ctx);
      }
           var moon = getC(plan.actorId);
           if (!fell && !extra && moon.metadata.caMoon) {
             if (moon.currentHP > 1 || moon.shield > 0) M(battle.setMeta(plan.actorId, { caMoon: 0 }));
             else if (moon.metadata.caMoon === 1) M(battle.setMeta(plan.actorId, { caMoon: 2 }));
             else { M(battle.setMeta(plan.actorId, { caMoon: 0 })); applyDamage(null, plan.actorId, moon.currentHP, { moon: true, pierce: true, label: "Mooncocoon", skillId: null }, ctx); flush(); if (!alive(getC(plan.actorId))) fell = true; }
           }
          if (!fell) { queueEvent("TURN_START", { sourceId: plan.actorId, targetId: null, extraTurn: extra }); flush(); if (!alive(getC(plan.actorId))) fell = true; }
          var turnNo = info.turnNumber + 1;
          if (fell) {
            dropPull(plan.actorId);
            if (battle.getTimelineEntry(plan.actorId).actionType !== "normal") M(battle.setTimelineEntry(plan.actorId, { actionType: "normal" }));
            M(battle.setTurnInfo({ currentActorId: null }));
            if (!extra && standingCount() >= 2) { skRound(plan.actorId, ctx); flush(); } /* an enemy felled at turn start may close the round */
            var fin = settle();
            return withSummons({ ok: true, actorId: plan.actorId, elapsed: plan.elapsed, turnNumber: turnNo, extraTurn: extra, canAct: false, mustSkip: false, defeatedAtTurnStart: true, restrictions: null, battleFinished: fin.finished, result: fin.finished ? fin.result : null });
          }
          var rs = Effects.restrictions(getC(plan.actorId).statusEffects);
          if (getC(plan.actorId).characterId === "test.dummy") rs = Object.assign({}, rs, { disabled: true, disabledBy: "dummy" }); /* Test Mode dummy never acts */
          return withSummons({ ok: true, actorId: plan.actorId, elapsed: plan.elapsed, turnNumber: turnNo, extraTurn: extra, canAct: !rs.disabled, mustSkip: rs.disabled, restrictions: rs, defeatedAtTurnStart: false, battleFinished: false, result: null });
          function withSummons(r) { if (summonLog.length) r.summonActions = summonLog; return r; }
        });
      },

      /* Ends the current turn of an actor that cannot act (stunned / frozen). */
      skipTurn: function () {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          var info = battle.getInfo();
          if (info.currentActorId === null) return fail("NO_ACTIVE_TURN", "currentActorId", "no turn is in progress; call startTurn() first");
          var actor = getC(info.currentActorId), rs = Effects.restrictions(actor.statusEffects);
          if (!rs.disabled && actor.characterId !== "test.dummy" && !actor.metadata.outOfActions) return fail("TURN_NOT_SKIPPABLE", "currentActorId", "'" + actor.instanceId + "' can act; only stunned or frozen characters skip their turn");
          ctx.touched = true;
          var extra = battle.getTimelineEntry(actor.instanceId).actionType === "extra_turn";
          log("TURN_SKIPPED", actor.instanceId, [], actor.characterName + "'s turn was skipped (" + (rs.disabledBy || "dummy") + ")", { reason: rs.disabledBy || "dummy", extraTurn: extra });
          dropPull(actor.instanceId); /* a skipped ally did not act, so its summon is not pulled either */
          finishTurn(actor.instanceId, { cdKey: null, extra: extra, skipped: true }, ctx);
          var fin = settle(), now = battle.getInfo();
          return { ok: true, actorId: actor.instanceId, skipped: true, reason: rs.disabledBy, turnNumber: now.turnNumber, actionNumber: now.actionNumber, battleFinished: fin.finished, result: fin.finished ? fin.result : null };
        });
      },

      /* executeAction({ type:"basic"|"skill"|"ultimate", targetId?, skillId?, actorId? }) — actorId defaults to the current actor. */
      executeAction: function (action) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(action)) return fail("BAD_ACTION", "action", "must be an object { type, targetId?, skillId?, actorId? }");
          if (!oneOf(ACTION_TYPES, action.type)) return fail("BAD_ACTION_TYPE", "type", "must be one of " + ACTION_TYPES.join(", ") + " (got " + String(action.type) + ")");
          var info = battle.getInfo();
          if (info.currentActorId === null) return fail("NO_ACTIVE_TURN", "currentActorId", "no turn is in progress; call startTurn() first");
          var actorId = action.actorId == null ? info.currentActorId : action.actorId;
          if (typeof actorId !== "string") return fail("BAD_ACTOR", "actorId", "must be a string instance id");
          var actor = battle.getCharacter(actorId);
          if (!actor) return fail("UNKNOWN_ACTOR", "actorId", "no character '" + actorId + "' in this battle");
          if (actor.defeated || !actor.alive) return fail("ACTOR_DEFEATED", "actorId", "'" + actorId + "' is defeated and cannot act");
          if (actorId !== info.currentActorId) return fail("NOT_CURRENT_ACTOR", "actorId", "it is '" + info.currentActorId + "'s turn, not '" + actorId + "'s");
          var team = battle.getTeam(actor.teamId);
          if (!team || team.teamStatus !== "active") return fail("TEAM_NOT_ACTIVE", "actorId", "the actor's team is not active");

          /* --- crowd control --- */
          var rs = Effects.restrictions(actor.statusEffects);
          if (rs.blocked[action.type]) {
            var by = rs.blockedBy[action.type];
            return fail(BLOCK_CODES[by] || "ACTION_RESTRICTED", "type", "'" + actorId + "' cannot use a " + action.type + " action while under '" + by + "'");
          }

          /* --- ability data --- */
          var def = db.get(actor.characterId);
          if (!def) return fail("UNKNOWN_CHARACTER_DEFINITION", "characterId", "'" + actor.characterId + "' is not in the Character Database");
          var ps = pickSkill(def, action.type, action.skillId, actor); if (ps.err) return ps.err;
          var skill = ps.skill, tt = skill.targetType;
          if (tt == null) return fail("INCOMPLETE_SKILL_DATA", "skill.targetType", "skill '" + skill.id + "' has no targetType");
          if (!oneOf(SUPPORTED_TARGETS, tt)) return fail("UNSUPPORTED_TARGET_TYPE", "skill.targetType", "targetType '" + tt + "' is not supported yet (supported: " + SUPPORTED_TARGETS.join(", ") + ")");
          var effects = Array.isArray(skill.effects) ? skill.effects : [];
          var dmgFx = effects.filter(function (e) { return e && e.type === "damage"; });
          if (actor.characterId === "hsr.sparxie" && globalThis.gaMgHidden(actor, skill.id)) return fail("SKILL_NOT_AVAILABLE", "skillId", "not available right now");
          if (dmgFx.length > 1) return fail("UNSUPPORTED_SKILL", "skill.effects", "an ability executes at most one 'damage' effect ('" + skill.id + "' has " + dmgFx.length + ")");
          var execFx = effects.filter(function (e) { return e && oneOf(SUPPORTED_EFFECT_TYPES, e.type); });
          var skipped = effects.filter(function (e) { return !(e && oneOf(SUPPORTED_EFFECT_TYPES, e.type)); }).map(function (e) { return { id: String(e && e.id), type: String(e && e.type) }; });
          var custom = customAbility(actor, skill);
          if (!execFx.length && !custom) return fail("INCOMPLETE_SKILL_DATA", "skill.effects", "'" + skill.id + "' has no executable effect yet (supported: " + SUPPORTED_EFFECT_TYPES.join(", ") + "; skipped: " + (skipped.map(function (x) { return x.type; }).join(", ") || "none") + ")");
          var planned = [], dmgPlan = null;
          for (var pi = 0; pi < execFx.length; pi++) {
            var pr = planEffect(execFx[pi], tt, skill, action.type); if (pr.err) return pr.err;
            planned.push(pr.p); if (pr.p.type === "damage") dmgPlan = pr.p;
          }

          /* --- targets --- */
          var pt = pickTargets(actor, tt, action); if (pt.err) return pt.err;
          if (skill.id === "megumi.skill" || skill.id === "megumi.serpent" || skill.id === "jinhsi.skill" || skill.id === "jinhsi.skill_enhanced") pt = { targets: pt.targets.concat(livingEnemiesOf(actor.teamId).filter(function (c) { return c.instanceId !== pt.targets[0].instanceId; }).sort(function (a, b) { return a.currentHP - b.currentHP; }).slice(0, 1)) };
          if (skill.id === "hiyuki.skill" || skill.id === "hiyuki.jade" || skill.id === "hiyuki.liberation") { var hyL = livingEnemiesOf(actor.teamId), hyI = hyL.map(function (c) { return c.instanceId; }).indexOf(pt.targets[0].instanceId); pt = { targets: pt.targets.concat([hyL[hyI - 1], hyL[hyI + 1]].filter(Boolean)) }; }
if (skill.id === "aha.skill" && pt.targets[0].instanceId === actorId) return fail("BAD_TARGET", "targetId", "Aha must choose another ally");
if (tt === "dead_ally") { var rv = reviveCheck(pt.targets[0], actorId); if (rv) return rv; }

          /* --- cooldown + resources (the actor's OWN SP / Energy) --- */
          if (!globalThis.GA_T && (actor.cooldowns[skill.id] || 0) > 0) return fail("SKILL_ON_COOLDOWN", "skillId", "'" + skill.id + "' is on cooldown for " + actor.cooldowns[skill.id] + " more turn(s)");
          var spCost = skill.spCost == null ? 0 : skill.spCost, energyCost = skill.energyCost;
          if (energyCost == null) energyCost = action.type === "ultimate" ? actor.ultimateEnergyCost : 0;
          if (skill.id === "megumi.mahoraga") energyCost = globalThis.gaMgCost(actor);
          if (skill.id === "mavuika.ult") energyCost = Math.max(100, actor.currentEnergy);
          if (globalThis.GA_T) spCost = energyCost = 0;
      if (!isNum(spCost) || spCost < 0) return fail("INCOMPLETE_SKILL_DATA", "skill.spCost", "invalid spCost");
          if (energyCost == null) return fail("INCOMPLETE_SKILL_DATA", "skill.energyCost", "this ultimate has no energy cost");
          if (!isNum(energyCost) || energyCost < 0) return fail("INCOMPLETE_SKILL_DATA", "skill.energyCost", "invalid energyCost");
          if (energyCost > 0 && actor.energyMode === "none") return fail("ENERGY_UNAVAILABLE", "energy", "this character does not use energy");
          if (actor.currentSP < spCost) return fail("INSUFFICIENT_SP", "sp", "needs " + spCost + " SP, has " + actor.currentSP);
          if (actor.currentEnergy < energyCost) return fail("INSUFFICIENT_ENERGY", "energy", "needs " + energyCost + " energy, has " + actor.currentEnergy);
          /* --- Phase 3A: ability gates (character-specific requirements, still before ANY mutation) --- */
          var gateCtx = { actorId: actorId, actionType: action.type, skillId: skill.id, skill: skill, actor: actor, targetIds: pt.targets.map(function (c) { return c.instanceId; }), battle: battle };
          var gateErr = globalThis.GA_T ? null : runGateChecks(gateCtx); if (gateErr) return gateErr;

          /* --- Jinhsi: the extra action after her Ultimate is a Basic Attack or a Skill only --- */
           if (actor.metadata.jhExtra && action.type === "ultimate") return fail("BONUS_ACTION_NO_ULTIMATE", "type", "the extra action must be a Basic Attack or a Skill");

           /* --- Phoebe: after Turn of Faith only one Basic Attack or Skill is left this turn --- */
          if (actor.metadata.phSwitched) {
            if (skill.id === "phoebe.switch") return fail("SWITCH_ALREADY_USED", "skillId", "Turn of Faith can only be used once per turn");
            if (action.type === "ultimate") return fail("BONUS_ACTION_NO_ULTIMATE", "type", "the bonus action must be a Basic Attack or a Skill");
          }
          /* Megumi: Madness and Chimera keep the turn and grant no Energy. */
if (skill.id === "megumi.ult" || skill.id === "megumi.chimera") {
  ctx.touched = true;
  var mgPut = function (tid, spec) { var r = applyEffectCore(Object.assign({ targetId: tid, sourceId: actorId }, spec), ctx); if (!r.ok) bail(r); };
  M(battle.setTurnInfo({ actionNumber: info.actionNumber + 1 }));
  var mgHits = [], mgDown = [];
  if (skill.id === "megumi.ult") {
    M(battle.adjustResource(actorId, "energy", -energyCost));
    M(battle.setResource(actorId, "energy", 30));
    M(battle.setResource(actorId, "hp", Math.max(1, actor.currentHP - Math.round(actor.maxHP * 0.15))));
    /* Not ticked on the casting turn, so 2 = this action plus two more turns. */
    mgPut(actorId, { kind: "healing_received", amount: 0.000001, duration: 2, effectId: "mg_madness", metadata: { label: "Madness" } });
  } else {
    getC(actorId).statusEffects.filter(function (e) { return e.effectId === "mg_madness"; }).forEach(function (e) { removeEffectCore(e.effectInstanceId, "consumed", ctx); });
    M(battle.setResource(actorId, "energy", 0));
    livingEnemiesOf(actor.teamId).forEach(function (c) {
      mgPut(c.instanceId, { kind: "spd", amount: -5, duration: 2, effectId: "mg_chimera_spd" });
      mgPut(c.instanceId, { kind: "def", amount: -10, duration: 2, effectId: "mg_chimera_def" });
      syncSpeed(c.instanceId, c.currentStats.spd, getC(c.instanceId).currentStats.spd);
    });
    livingEnemiesOf(actor.teamId).forEach(function (c) {
      var now = getC(actorId), t = getC(c.instanceId); if (!alive(now) || !alive(t)) return;
      var roll = Damage.rollCrit(now.currentStats.critRate, rng); if (!roll.ok) bail(roll);
      var calc = Damage.calculate({ atk: now.currentStats.atk, def: t.currentStats.def, multiplier: 2.0, isCrit: roll.isCrit, critDmg: now.currentStats.critDmg, dealtPct: pctOf(now, "damage_dealt"), receivedPct: pctOf(t, "damage_received") });
      if (!calc.ok) bail(calc);
      var hit = applyDamage(actorId, c.instanceId, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: calc.isCrit, critMultiplier: calc.critMultiplier, critRate: now.currentStats.critRate, critDmg: now.currentStats.critDmg, skillId: skill.id }, ctx);
      mgHits.push(hit);
      if (hit.defeated) { mgDown.push(c.instanceId); reward("onDefeatEnemy", actorId, c.instanceId, rules.onDefeatEnemy, ctx); }
      else if (hit.damage > 0) reward("onDamaged", c.instanceId, "hit", rules.onDamaged, ctx);
    });
    /* A kill must not refill the Energy that ending Madness just cleared. */
    M(battle.setResource(actorId, "energy", 0));
    mgPut(actorId, { kind: "atk", amount: 20, duration: 2, effectId: "mg_chimera_atk" });
    mgPut(actorId, { kind: "crit_rate", amount: 10, duration: 2, effectId: "mg_chimera_crit" });
  }
  log("ACTION_USED", actorId, [actorId], actor.characterName + " used " + skill.name, { actionType: "special", skillId: skill.id, skillName: skill.name, spCost: 0, energyCost: energyCost, multiplier: null, multiplierSource: "none", targetCount: 1, skippedEffects: [] });
  flush();
  var mgFin = settle();
  var mgNow = battle.getInfo();
  return { ok: true, actorId: actorId, actionType: action.type, skillId: skill.id, skillName: skill.name, turnNumber: mgNow.turnNumber, actionNumber: mgNow.actionNumber, costs: { sp: 0, energy: energyCost }, multiplier: null, multiplierSource: "none", hits: mgHits, defeated: mgDown, skippedEffects: [], effectResults: [], resourceGains: [], extraTurn: false, turnContinues: !mgFin.finished, battleFinished: !!mgFin.finished, result: mgFin.finished ? battle.getResult() : null };
}
/* Sparxie: opening the livestream and farming are free actions: no action triggers, no end of turn. */
          if (skill.id === "sparxie.skill" || skill.id === "sparxie.farm") {
            ctx.touched = true;
            M(battle.setTurnInfo({ actionNumber: info.actionNumber + 1 }));
            log("ACTION_USED", actorId, [actorId], actor.characterName + " used " + skill.name,
                { actionType: "special", skillId: skill.id, skillName: skill.name, spCost: 0, energyCost: 0, multiplier: null, multiplierSource: "none", targetCount: 1, skippedEffects: [] });
            if (skill.id === "sparxie.skill") { ahaSet(actorId, { spxL: 1, spxS: 0, spxLast: null }); spxFx(actorId, "open", 0, [actorId]); }
            else spxFarm(actorId, ctx);
            flush();
            var nowS = battle.getInfo();
            return { ok: true, actorId: actorId, actionType: action.type, skillId: skill.id, skillName: skill.name, turnNumber: nowS.turnNumber, actionNumber: nowS.actionNumber,
                     costs: { sp: 0, energy: 0 }, multiplier: null, multiplierSource: "none", hits: [], defeated: [], skippedEffects: [],
                     effectResults: [], resourceGains: [], extraTurn: false, turnContinues: true, battleFinished: false, result: null };
          }
/* Free action: no cost, no reward, no action triggers, no end of turn. */
          if (skill.id === "phoebe.switch") {
            ctx.touched = true;
            var form = actor.uniqueState.state.values.state === "absolution" ? "confession" : "absolution";
            M(battle.setTurnInfo({ actionNumber: info.actionNumber + 1 }));
            M(battle.setUniqueValue(actorId, "state", "state", form));
            M(battle.setMeta(actorId, { phSwitched: true }));
            /* actionType "special" keeps it out of Ultimate statistics and the Ultimate cut-in */
            log("ACTION_USED", actorId, [actorId], actor.characterName + " used " + skill.name,
                { actionType: "special", skillId: skill.id, skillName: skill.name, spCost: 0, energyCost: 0, multiplier: null, multiplierSource: "none", targetCount: 1, skippedEffects: [] });
            var now0 = battle.getInfo();
            return { ok: true, actorId: actorId, actionType: action.type, skillId: skill.id, skillName: skill.name, turnNumber: now0.turnNumber, actionNumber: now0.actionNumber,
                     costs: { sp: 0, energy: 0 }, multiplier: null, multiplierSource: "none", hits: [], defeated: [], skippedEffects: [],
                     effectResults: [], resourceGains: [], extraTurn: false, turnContinues: true, form: form, battleFinished: false, result: null };
          }

          /* --- commit --- */
          ctx.touched = true;
          var extraTurn = battle.getTimelineEntry(actorId).actionType === "extra_turn";
          M(battle.setTurnInfo({ actionNumber: info.actionNumber + 1 }));
          if (spCost > 0) { M(battle.adjustResource(actorId, "sp", -spCost)); queueEvent("SP_SPENT", { sourceId: actorId, targetId: null, amount: spCost }); }
          if (energyCost > 0) M(battle.adjustResource(actorId, "energy", -energyCost));
          runGateCommits(gateCtx);
          var mvEmp = skill.id === "mavuika.basic" && (actor.metadata.mvC > 0 || actor.metadata.mvF === "bike");
          if (skill.id === "mavuika.ult") M(battle.setMeta(actorId, { mvFS: energyCost, mvB: Math.min(40, energyCost * 0.2) }));
          var cdKey = isInt(skill.cooldown) && skill.cooldown > 0 ? skill.id : null;
          if (cdKey) M(battle.setCooldown(actorId, cdKey, skill.cooldown));
          if (actor.characterId === "genshin.ronova") M(battle.setMeta(actorId, { rnK: 0 }));
          if (skill.id === "ronova.skill") { var rnL = livingEnemiesOf(actor.teamId), rnI = rnL.map(function (c) { return c.instanceId; }).indexOf(pt.targets[0].instanceId); pt = { targets: pt.targets.concat([rnL[rnI - 1], rnL[rnI + 1]].filter(Boolean)) }; }
          var tids = pt.targets.map(function (c) { return c.instanceId; });
          var mult = dmgPlan ? dmgPlan.mult : null, multSource = dmgPlan ? dmgPlan.multSource : "none";
          log("ACTION_USED", actorId, tids, actor.characterName + " used " + skill.name,
              { emp: mvEmp, hyS: (actor.metadata.hy && actor.metadata.hy.s) || 0, hyT: Math.round(actor.currentStats.atk * 0.6), actionType: action.type, skillId: skill.id, skillName: skill.name, spCost: spCost, energyCost: energyCost, multiplier: mult, multiplierSource: multSource, targetCount: tids.length, skippedEffects: skipped });
          if (dmgPlan) { queueEvent("BEFORE_ATTACK", { sourceId: actorId, targetId: tids[0] || null, targetIds: tids, skillId: skill.id, actionType: action.type }); flush(); }

          var hits = [], defeatedIds = [], effectResults = [], gains = [], healedAny = false;
          function targetsFor(p) {
            var list;
            if (p.target === tt) list = pt.targets.map(function (c) { return getC(c.instanceId); });
            else if (p.target === "self") list = [getC(actorId)];
            else if (p.target === "all_allies") list = battle.getActiveCharacters(actor.teamId);
            else list = battle.getActiveCharacters().filter(function (c) { return c.teamId !== actor.teamId; });
            return list.filter(function (c) { return !!c && (p.type === "revive" ? c.defeated : alive(c)); });
          }
          if (skill.id === "castorice.ult") M(battle.setMeta(actorId, { caDE: 2, caNW: true, caNB: 6 }));
          predictSuperBreak(actorId, tids[0], skill.metadata || {});
          planned.forEach(function (p) {
            var now = getC(actorId), list = targetsFor(p);
            if (p.type === "damage" && skill.id === "loico.basic" && actor.metadata.lcLv > 0) p = Object.assign({}, p, { mult: 1.8 });
            if (p.type === "damage") {
              var plan = [];
              list.forEach(function (t) {
                var roll = Damage.rollCrit(now.currentStats.critRate + (now.metadata.caDE > 0 && now.characterId === "hsr.castorice" ? 15 : 0), rng); if (!roll.ok) bail(roll);
                var hyS = /^hiyuki\./.test(skill.id) && skill.id !== "hiyuki.ult" && t.instanceId !== tids[0] ? (skill.id === "hiyuki.jade" ? 0.6 : 0.5) : 1;
var calc = Damage.calculate({ atk: now.characterId === "hsr.castorice" || now.characterId === "hsr.evernight" || now.characterId === "hsr.hyacine" || now.characterId === "wuwa.cartethyia" ? now.maxHP : now.currentStats[skill.id === "xilonen.basic" && now.metadata.xlB ? "def" : (skill.metadata && skill.metadata.scaleStat) || "atk"], def: t.currentStats.def * (1 - metaSum(now, "defIgn") / 100) * (skill.id === "changli.skill_enhanced" ? 1 - root.GA_CL_CFG.defIgnore : 1 - 0.08 * hyRustN(now) - (skill.id === "hiyuki.jade" ? 0.15 : skill.id === "hiyuki.skill" ? 0.1 : 0)), multiplier: globalThis.gaCtMul(now, t, skill) * hyS * (skill.id === "hiyuki.liberation" ? (3.2 + 1.1 * globalThis.gaHy(now).s) / p.mult : 1) * (skill.type !== "basic" && skill.id !== "changli.skill_enhanced" && /^wuwa\.(changli|brant|lupa)$/.test(now.characterId) ? 0.9 : 1) * (skill.id === "mavuika.ult" ? 3 + energyCost * 0.01 : mvEmp ? 1.5 + (now.metadata.mvC > 0 ? now.metadata.mvFS * 0.005 : 0) : p.mult), isCrit: roll.isCrit, critDmg: now.currentStats.critDmg + (now.metadata.ahaCD > 0 ? 40 : 0) + (now.characterId === "hsr.lucilla" && now.metadata.lu ? 5 * now.metadata.lu.n : 0) + 15 * hyRustN(now),
                                              dealtPct: globalThis.gaCa(now) + pctOf(now, "damage_dealt") + (skill.type === "ultimate" || (skill.metadata && skill.metadata.asUlt) ? metaSum(now, "ultDealtPct") : 0) + (skill.id === "xilonen.basic" && now.metadata.xlB && !now.metadata.xlSup ? 30 : 0) + (now.metadata.mvB || 0) + (skill.id === "loico.ult" ? 8 * (now.metadata.lcN || 0) : 0) + clResonance(now) + (skill.type === "skill" ? metaSum(now, "skillDealtPct") : 0), receivedPct: pctOf(t, "damage_received") + (skill.type === "ultimate" || (skill.metadata && skill.metadata.asUlt) ? metaSum(t, "ultTakenPct") : 0) });
if (skill.id === "hiyuki.liberation") calc = Object.assign({}, calc, { damage: calc.damage + Math.round(now.currentStats.atk * 1.0 * hyS) }); /* True DMG: no DEF, no crit */
                if (!calc.ok) bail(calc);
                luHit(now, skill.type === "ultimate" || !!(skill.metadata && skill.metadata.asUlt), roll.isCrit, ctx);
                var atk = now.currentStats.atk, pierce = skill.id === "maho.ult";
                if (skill.id === "maho.basic" && t.shield > 0) calc = Damage.calculate({ atk: atk, def: t.currentStats.def, multiplier: p.mult + 1, isCrit: roll.isCrit, critDmg: now.currentStats.critDmg, dealtPct: pctOf(now, "damage_dealt"), receivedPct: pctOf(t, "damage_received") });
                if (skill.id === "maho.skill") calc = Damage.calculate({ atk: atk * (t.shield > 0 ? 1.3 : 0.5) + t.maxHP * 0.15, def: t.currentStats.def, multiplier: 1, dealtPct: pctOf(now, "damage_dealt"), receivedPct: pctOf(t, "damage_received") });
                if (pierce) { var raw = Math.round(t.maxHP * 0.45); calc = { damage: raw, baseDamage: raw, afterDefense: raw, isCrit: false, critMultiplier: 1 }; }
                if (/^ronova\./.test(skill.id)) calc = rnCalc(now, t, skill, roll.isCrit, tids[0]);
                plan.push({ targetId: t.instanceId, calc: calc, pierce: pierce });
              });
              plan.forEach(function (pl) {
                if (!alive(getC(pl.targetId))) return; /* already felled by an earlier reaction */
                var hit = applyDamage(actorId, pl.targetId, pl.calc.damage, { baseDamage: pl.calc.baseDamage, afterDefense: pl.calc.afterDefense, isCrit: pl.calc.isCrit, critMultiplier: pl.calc.critMultiplier,
                                                                              critRate: now.currentStats.critRate, critDmg: now.currentStats.critDmg, skillId: skill.id, pierce: pl.pierce }, ctx);
                hits.push(hit);
                if (hit.defeated) { defeatedIds.push(pl.targetId); if (defeatedIds.length === 1 || !/^jinhsi\.skill/.test(skill.id)) gains = gains.concat(reward("onDefeatEnemy", actorId, pl.targetId, rules.onDefeatEnemy, ctx)); /* Jinhsi E: kill Energy once per use */ }
                else if (hit.damage > 0) gains = gains.concat(reward("onDamaged", pl.targetId, "hit", rules.onDamaged, ctx));
              });
            } else if (p.type === "heal") {
              list.forEach(function (t) {
                var h = healCore(actorId, t.instanceId, healRaw(now, t, p.heal), "skill:" + skill.id, ctx);
                effectResults.push({ type: "heal", effectId: p.fx.id, targetId: t.instanceId, amount: h.amount, healed: h.healed, overheal: h.overheal });
                if (h.healed > 0) healedAny = true;
              });
            } else if (p.type === "buff" || p.type === "debuff") {
              list.forEach(function (t) {
                var a = applyEffectCore(Object.assign({}, p.spec, { targetId: t.instanceId, sourceId: actorId }), ctx); if (!a.ok) bail(a);
                effectResults.push({ type: p.type, effectId: p.fx.id, targetId: t.instanceId, applied: a.applied, action: a.action, effectInstanceId: a.effectInstanceId });
              });
            } else if (p.type === "energy_mod" || p.type === "sp_mod") {
              list.forEach(function (t) {
                var gg = gainCore(t.instanceId, p.resource, p.amount, { sourceId: actorId, reason: skill.id }, ctx);
                effectResults.push({ type: p.type, effectId: p.fx.id, targetId: t.instanceId, resource: p.resource, change: gg.gained });
              });
            } else if (p.type === "advance_forward" || p.type === "action_delay") {
              list.forEach(function (t) {
                var o = timelineOp(p.type, { targetId: t.instanceId, percent: p.percent, sourceId: actorId }, ctx);
                effectResults.push(o.ok ? { type: p.type, effectId: p.fx.id, targetId: t.instanceId, percent: p.percent, deferred: !!o.deferred } : { type: p.type, effectId: p.fx.id, targetId: t.instanceId, skipped: o.error });
              });
            } else if (p.type === "revive") {
              list.forEach(function (t) {
                var o = reviveCore(actorId, t.instanceId, p.percent, 0, ctx); if (!o.ok) bail(o);
                effectResults.push({ type: "revive", effectId: p.fx.id, targetId: t.instanceId, hp: o.hp });
              });
            }
            flush();
          });
          mgAfter(skill, actorId, tids, ctx, hits); flush();
          if (dmgPlan) queueEvent("AFTER_ATTACK", { sourceId: actorId, targetId: hits.length ? hits[0].targetId : null, targetIds: hits.map(function (h) { return h.targetId; }), skillId: skill.id, actionType: action.type, damage: hits.reduce(function (s, h) { return s + h.damage; }, 0) });
          if (action.type === "skill") queueEvent("AFTER_SKILL", { sourceId: actorId, targetId: tids[0] || null, targetIds: tids, skillId: skill.id, actionType: "skill" });
          if (action.type === "ultimate") queueEvent("AFTER_ULTIMATE", { sourceId: actorId, targetId: tids[0] || null, targetIds: tids, skillId: skill.id, actionType: "ultimate" });
          flush();
          var md = skill.metadata || {};
          if (md.toughness || md.breakBonus) {
            if (tids[0]) toughen(actorId, tids[0], md.toughness, md.breakBonus, skill.id, ctx);
            if (md.toughnessOthers) battle.getActiveCharacters().forEach(function (c) { if (c.teamId !== actor.teamId && c.instanceId !== tids[0]) toughen(actorId, c.instanceId, md.toughnessOthers, 0, skill.id, ctx); });
            flush();
          }
          win.superBreak = null;
          /* The Dahlia talent: direct hits (not a skill action), so it cannot re-trigger itself. */
          if (hits.length && fgHas(getC(actorId), "dl_partner")) {
            var dl = battle.getActiveCharacters(actor.teamId).filter(function (c) { return c.characterId === "hsr.dahlia" && alive(c); })[0];
            for (var di = 0; dl && di < 3; di++) {
              var df = battle.getActiveCharacters().filter(function (c) { return c.teamId !== actor.teamId && alive(c); });
              if (!df.length) break;
              var dt = df[Math.floor(drawRoll() * df.length) % df.length], dc = Damage.calculate({ atk: getC(dl.instanceId).currentStats.atk, def: dt.currentStats.def, multiplier: 0.35 });
              var dh = applyDamage(dl.instanceId, dt.instanceId, dc.damage, { baseDamage: dc.baseDamage, afterDefense: dc.afterDefense, critMultiplier: 1, skillId: "dahlia.follow", label: "Follow-up" }, ctx);
              hits.push(dh);
              if (dh.defeated) { defeatedIds.push(dt.instanceId); reward("onDefeatEnemy", dl.instanceId, dt.instanceId, rules.onDefeatEnemy, ctx); }
              else toughen(dl.instanceId, dt.instanceId, 5, 0, "dahlia.follow", ctx);
            }
            flush();
          }
          if (skill.id !== "sparxie.basic_enhanced" && skill.id !== "megumi.mahoraga" && skill.id !== "evernight.ult" && !/^(hyacine|loico)\./.test(skill.id)) {
            gains = gains.concat(reward("onAction", actorId, "action", skill.id === "megumi.skill" && rules.onAction.skill ? Object.assign({}, rules.onAction.skill, { energy: 40 }) : skill.id === "castorice.skill_enhanced" ? Object.assign({}, rules.onAction.skill, { energy: 25 }) : rules.onAction[action.type], ctx));
            var self = getC(actorId);
            if (self.characterId === "jjk.mahoraga" && alive(self)) {
              var mh = self.metadata.maho; M(battle.setMeta(actorId, { maho: Object.assign({}, mh, { off: (mh.off || 0) + 1 }) }));
              log("MAHO_POWER", actorId, [actorId], "☸ Offensive Adaptation ×" + ((mh.off || 0) + 1), {});
              healCore(actorId, actorId, Math.round(self.maxHP * 0.2), "regeneration", ctx);
            }
          }
          if (dmgPlan) teamChain(actorId, skill, tids, ctx);
          else if (custom === spxAct) { spxAct(actorId, skill, tids, ctx); queueEvent("AFTER_ATTACK", { sourceId: actorId, targetId: tids[0] || null, targetIds: tids, skillId: skill.id, actionType: action.type, damage: 0 }); flush(); teamChain(actorId, skill, tids, ctx); flush(); gaSyncPets(); }
          else if (custom) { custom(actorId, skill, tids, ctx); flush(); gaSyncPets(); }
          else { if (/^(hyacine\.|dummy\.ult)/.test(skill.id)) teamChain(actorId, skill, tids, ctx, true); gaSyncPets(); }
          ygBoon(actorId, skill, tids, !!dmgPlan || custom === spxAct, ctx);
          xilonen(actorId, skill, ctx);
        if (healedAny && !(skill.metadata && skill.metadata.noHealEnergy)) gains = gains.concat(reward("onHeal", actorId, "heal", rules.onHeal, ctx));

          lcAfter(actorId, skill, tids, extraTurn, !!dmgPlan || custom === spxAct, ctx); flush();
          skAct(actorId, skill, ctx); flush();
    iuAct(actorId, skill, tids, ctx); flush();
hyAfter(actorId, skill, tids, extraTurn, ctx); flush();
suAfter(actorId, skill, tids, ctx); flush();
luAfter(actorId, skill, tids, ctx); flush();
saraAfter(actorId, skill, tids, ctx); flush();
asAfter(actorId, skill, hits, ctx); flush();
yaeAfter(actorId, skill, ctx); flush();
rnAfter(actorId, skill, tids, hits, ctx); flush();
phAfter(actorId, skill, tids, ctx); flush();
ctAfter(actorId, skill, tids, hits); flush();
cyAfter(actorId, skill, tids, extraTurn, ctx); flush();
lsAfter(actorId, skill, tids, ctx); flush();
if (skill.id === "naberius.basic") { nbBasic(actorId, ctx); flush(); }
if (skill.id === "istaroth.basic" && alive(getC(actorId))) tmGain(actorId, 1);
          /* --- end of the actor's turn --- */
          if (!md.keepsTurn) finishTurn(actorId, { cdKey: cdKey, extra: extraTurn }, ctx);
           /* Ability data flag extraAction: one extra action, queued after this turn has closed. It cannot use an Ultimate, so it never chains. */
           if (md.extraAction && alive(getC(actorId)) && standingCount() >= 2) {
             var pend = battle.getTimelineEntry(actorId).pendingExtraTurns;
             M(battle.setTimelineEntry(actorId, { pendingExtraTurns: pend + 1 }));
             M(battle.setMeta(actorId, { jhExtra: true }));
             log("EXTRA_ACTION_GRANTED", actorId, [actorId], getC(actorId).characterName + " gains an Extra Action (Basic or Skill)", { pending: pend + 1 });
           }
          brExpire();
          if (skill.id === "hiyuki.ult" && alive(getC(actorId)) && standingCount() >= 2) { var hyP = battle.getTimelineEntry(actorId).pendingExtraTurns + 1; M(battle.setTimelineEntry(actorId, { pendingExtraTurns: hyP })); log("EXTRA_ACTION_GRANTED", actorId, [actorId], getC(actorId).characterName + " acts again (Inward Vision)", { pending: hyP }); }
var fin = settle(), now2 = battle.getInfo();
          return { ok: true, actorId: actorId, actionType: action.type, skillId: skill.id, skillName: skill.name, turnNumber: now2.turnNumber, actionNumber: now2.actionNumber,
                   costs: { sp: spCost, energy: energyCost }, multiplier: mult, multiplierSource: multSource, hits: hits, defeated: defeatedIds, skippedEffects: skipped,
                   effectResults: effectResults, resourceGains: gains, extraTurn: extraTurn, turnContinues: !!md.keepsTurn, battleFinished: fin.finished, result: fin.finished ? fin.result : null };
        });
      },

      /* Re-evaluates elimination (e.g. after characters were defeated by other means) and finishes the battle if decided. */
      checkVictory: function () {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var st = battle.getStatus();
          if (st !== "in_progress") return { ok: true, checked: false, finished: st === "finished", result: battle.getResult() };
          ctx.touched = true;
          var s = settle();
          return { ok: true, checked: true, finished: s.finished, result: s.finished ? s.result : null };
        });
      },

      /* ---------------------------- Phase 2D: status effects ---------------------------- */
      /* applyEffect({ kind, targetId, sourceId?, duration, amount?, mode?, atkRatio?, flat?, effectId?, stackBehavior?, maxStacks?, positive?, metadata? }) */
      applyEffect: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_EFFECT_SPEC", "effect", "must be an object");
          var res = applyEffectCore(spec, ctx); if (!res.ok) return res;
          return afterOp(res);
        });
      },
      removeEffect: function (effectInstanceId) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) { var r = running(); if (r) return r; var res = removeEffectCore(effectInstanceId, "removed", ctx); return res.ok ? afterOp(res) : res; });
      },
      /* cleanse({ targetId, positive?: false, kinds?: [...], count? }) — positive:true dispels buffs instead of removing debuffs. */
      cleanse: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object { targetId, positive?, kinds?, count? }");
          var res = cleanseCore(spec.targetId, spec, ctx); return res.ok ? afterOp(res) : res;
        });
      },
      recalculateStats: function (id) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!getC(id)) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(id) + "' in this battle");
          ctx.touched = true; var ch = refreshStats(id); return { ok: true, changed: ch, stats: battle.getStats ? battle.getStats(id) : null };
        });
      },
      getCombatState: function (id) {
        var g = gone(); if (g) return g;
        var c = getC(id); if (!c) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(id) + "' in this battle");
        return { ok: true, effects: c.statusEffects, restrictions: Effects.restrictions(c.statusEffects),
                 immunities: { damage: Effects.hasKind(c.statusEffects, "damage_immunity"), status: Effects.hasKind(c.statusEffects, "status_immunity") },
                 modifiers: { damageDealtPct: pctOf(c, "damage_dealt"), damageReceivedPct: pctOf(c, "damage_received"), healingReceivedPct: pctOf(c, "healing_received") },
                 stats: { base: c.baseStats, current: c.currentStats, applied: c.statModifiers } };
      },

      /* ---------------------------- Phase 2D: damage, healing, revival ---------------------------- */
      /* dealDamage({ targetId, sourceId?, multiplier? (× source ATK, mitigated by DEF) | amount? (flat, ignores DEF), ignoreDefense?, label? }) — never crits, never draws random numbers. */
      /* Phase 8B: deal part of one tick of every DoT now. Effects and durations are left untouched. */
      detonateDots: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          var t = spec && getC(spec.targetId), total = 0, count = 0;
          if (!t || !isNum(spec.ratio) || spec.ratio <= 0) return fail("BAD_INPUT", "spec", "needs targetId and a ratio > 0");
          t.statusEffects.filter(function (e) { return e.effectType === "damage_over_time"; }).forEach(function (e) {
            var cur = getC(spec.targetId); if (!alive(cur)) return;
            var calc = dotCalc(e, cur); if (!calc.ok) bail(calc);
            var dmg = Math.round(calc.damage * spec.ratio * (1 + metaSum(cur, "detonatePct") / 100)); ctx.touched = true;
            applyDamage(e.sourceInstanceId, cur.instanceId, dmg, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: false, critMultiplier: 1, dot: true, detonation: true, effectId: e.effectId, skillId: null, label: "detonation" }, ctx);
            dotEcho(cur.instanceId, ctx);
            total += dmg; count++;
          });
          return afterOp({ ok: true, count: count, total: total });
        });
      },
      dealDamage: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object");
          var t = getC(spec.targetId); if (!t) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(spec.targetId) + "' in this battle");
          if (!alive(t)) return fail("TARGET_DEFEATED", "targetId", "'" + t.instanceId + "' is already defeated");
          var sid = spec.sourceId == null ? null : spec.sourceId, src = sid ? getC(sid) : null;
          if (sid !== null && !src) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
          if ((spec.multiplier == null) === (spec.amount == null)) return fail("BAD_INPUT", "amount", "give exactly one of multiplier or amount");
          if (spec.multiplier != null && (!src || !isNum(spec.multiplier) || spec.multiplier < 0)) return fail("BAD_INPUT", "multiplier", "a multiplier >= 0 and a sourceId are required together");
          if (spec.amount != null && (!isNum(spec.amount) || spec.amount < 0)) return fail("BAD_INPUT", "amount", "must be a number >= 0");
          var flat = spec.amount != null, ignore = flat || spec.ignoreDefense === true;
          var calc = Damage.calculate({ atk: flat ? spec.amount : src.currentStats[spec.scaleStat || "atk"], def: ignore ? 0 : t.currentStats.def, multiplier: flat ? 1 : spec.multiplier,
                                        dealtPct: src ? pctOf(src, "damage_dealt") : 0, receivedPct: pctOf(t, "damage_received") });
          if (!calc.ok) return calc;
          ctx.touched = true;
          var hit = applyDamage(sid, t.instanceId, calc.damage, { baseDamage: calc.baseDamage, afterDefense: calc.afterDefense, isCrit: false, critMultiplier: 1, skillId: null, label: spec.label }, ctx);
          return afterOp({ ok: true, hit: hit });
        });
      },
      /* heal({ targetId, sourceId?, amount?, percentMaxHp?, scaling?: { stat:"atk"|"def"|"spd"|"maxHp", ratio } }) — the parts are summed. */
      heal: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object");
          var t = getC(spec.targetId); if (!t) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(spec.targetId) + "' in this battle");
          if (!alive(t)) return fail("TARGET_DEFEATED", "targetId", "'" + t.instanceId + "' is defeated; use revive() first");
          var sid = spec.sourceId == null ? null : spec.sourceId, src = sid ? getC(sid) : null;
          if (sid !== null && !src) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
          var hs = healFromSpec(spec, !!src); if (hs.err) return hs.err;
          var h = healCore(sid, t.instanceId, healRaw(src, t, hs.heal), spec.reason, ctx), gains = [];
          if (h.healed > 0 && sid) gains = reward("onHeal", sid, "heal", rules.onHeal, ctx);
          return afterOp({ ok: true, heal: h, resourceGains: gains });
        });
      },
      /* healTeam({ sourceId?, teamId?, includeSelf?, ...same amount options as heal }) — each living member is healed individually. */
      healTeam: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object");
          var sid = spec.sourceId == null ? null : spec.sourceId, src = sid ? getC(sid) : null;
          if (sid !== null && !src) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
          var teamId = spec.teamId != null ? spec.teamId : (src ? src.teamId : null);
          if (teamId === null || !battle.getTeam(teamId)) return fail("UNKNOWN_TEAM", "teamId", "give a valid teamId or a sourceId");
          var hs = healFromSpec(spec, !!src); if (hs.err) return hs.err;
          var list = battle.getActiveCharacters(teamId).filter(function (c) { return spec.includeSelf !== false || c.instanceId !== sid; });
          var results = [], total = 0, any = false;
          list.forEach(function (t) { var h = healCore(sid, t.instanceId, healRaw(src, t, hs.heal), spec.reason, ctx); results.push(h); total += h.healed; if (h.healed > 0) any = true; });
          var gains = any && sid ? reward("onHeal", sid, "heal", rules.onHeal, ctx) : [];
          return afterOp({ ok: true, results: results, totalHealed: total, resourceGains: gains });
        });
      },
      /* revive({ targetId, sourceId?, hpPercent? (default 50, of max HP) | hp?, advancePercent? }) */
      revive: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object");
          var t = getC(spec.targetId); if (!t) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(spec.targetId) + "' in this battle");
          var sid = spec.sourceId == null ? null : spec.sourceId; if (sid !== null && !getC(sid)) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
          if (spec.hpPercent != null && spec.hp != null) return fail("BAD_INPUT", "hp", "give hpPercent or hp, not both");
          var pct = spec.hpPercent != null ? spec.hpPercent : spec.hp != null ? (isNum(spec.hp) ? spec.hp / t.maxHP * 100 : NaN) : 50;
          if (!isNum(pct) || pct <= 0 || pct > 100) return fail("BAD_INPUT", "hpPercent", "must be a number in (0, 100] (percent of max HP)");
          if (spec.advancePercent != null && (!isNum(spec.advancePercent) || spec.advancePercent < 0 || spec.advancePercent > 100)) return fail("BAD_INPUT", "advancePercent", "must be 0..100");
          var res = reviveCore(sid, t.instanceId, pct, spec.advancePercent, ctx); if (!res.ok) return res;
          return afterOp(res);
        });
      },

      /* ---------------------------- Phase 2D: resources ---------------------------- */
      gainResource: function (spec) { return resourceOp(spec, 1); },
      drainResource: function (spec) { return resourceOp(spec, -1); },

      /* ---------------------------- Phase 2D: timeline ---------------------------- */
      advanceAction: function (spec) { return timelineApi("advance_forward", spec); },
      /* pullAction({ targetId, sourceId }): the ally (then its summons) act right after the current turn. */
      pullAction: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) { var r = running(); if (r) return r; var res = pullOp(spec, ctx); return res.ok ? afterOp(res) : res; });
      },
      /* One draw from the battle's seeded RNG, for chance-based passives. */
      randomRoll: function () {
        var g = gone(); if (g) return g;
        return transact(function () { var r = running(); if (r) return r; return { ok: true, value: drawRoll() }; });
      },
      delayAction: function (spec) { return timelineApi("action_delay", spec); },
      /* grantExtraAction({ targetId, sourceId? }) — the character acts next (before the normal order), without changing the others' action values. */
      grantExtraAction: function (spec) {
        var g = gone(); if (g) return g;
        return transact(function (ctx) {
          var r = running(); if (r) return r;
          if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object { targetId, sourceId? }");
          var c = getC(spec.targetId); if (!c) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(spec.targetId) + "' in this battle");
          if (!alive(c)) return fail("TARGET_DEFEATED", "targetId", "'" + c.instanceId + "' is defeated and cannot take an extra action");
          var sid = spec.sourceId == null ? null : spec.sourceId; if (sid !== null && !getC(sid)) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
          var en = battle.getTimelineEntry(c.instanceId); if (!en || !en.active) return fail("NOT_ON_TIMELINE", "targetId", "'" + c.instanceId + "' is not on the active timeline");
          var chain = (en.metadata && en.metadata.extraChain) || 0;
          if (en.pendingExtraTurns >= limits.maxPendingExtraTurns || en.pendingExtraTurns + chain >= limits.maxExtraChain) return fail("EXTRA_ACTION_LIMIT", "targetId", "'" + c.instanceId + "' reached the extra-action limit (" + limits.maxExtraChain + " in a row without a normal turn)");
          ctx.touched = true;
          M(battle.setTimelineEntry(c.instanceId, { pendingExtraTurns: en.pendingExtraTurns + 1 }));
          log("EXTRA_ACTION_GRANTED", sid, [c.instanceId], c.characterName + " gains an extra action", { pending: en.pendingExtraTurns + 1 });
          return afterOp({ ok: true, targetId: c.instanceId, pending: en.pendingExtraTurns + 1 });
        });
      },

      /* ---------------------------- Phase 2D: passive trigger foundation ---------------------------- */
      /* on(event, handler, { id?, ownerId?, relation?: "any"|"self"|"ally"|"enemy"|"self_or_ally", subject?: "source"|"target", priority?, once?, limitPerTurn?, limitPerBattle?, whileDefeated?, when? })
         handler(ctx) receives { event, sourceId, targetId, targetIds, data, depth, ownerId, api (restricted engine API), getCharacter, getActiveCharacters, getInfo }. */
      on: function (event, fn, opts) {
        var g = gone(); if (g) return g;
        if (!oneOf(TRIGGER_EVENTS, event)) return fail("UNKNOWN_EVENT", "event", "must be one of " + TRIGGER_EVENTS.join(", "));
        if (typeof fn !== "function") return fail("BAD_HANDLER", "handler", "must be a function");
        opts = opts == null ? {} : opts; if (!isPlain(opts)) return fail("BAD_OPTIONS", "options", "must be an object");
        var id = opts.id == null ? "trigger#" + (++handlerSeq) : opts.id;
        if (typeof id !== "string" || !EFFECT_ID_RE.test(id.replace("#", "_"))) return fail("BAD_OPTIONS", "id", "invalid handler id");
        if (handlers.some(function (h) { return h.id === id; })) return fail("DUPLICATE_HANDLER", "id", "a handler '" + id + "' is already registered");
        var owner = opts.ownerId == null ? null : opts.ownerId;
        if (owner !== null && !getC(owner)) return fail("UNKNOWN_OWNER", "ownerId", "no character '" + String(owner) + "' in this battle");
        var relation = opts.relation == null ? "any" : opts.relation;
        if (!oneOf(["any", "self", "ally", "enemy", "self_or_ally"], relation)) return fail("BAD_OPTIONS", "relation", "must be any, self, ally, enemy or self_or_ally");
        if (opts.subject != null && !oneOf(["source", "target"], opts.subject)) return fail("BAD_OPTIONS", "subject", "must be 'source' or 'target'");
        if (opts.priority != null && !isNum(opts.priority)) return fail("BAD_OPTIONS", "priority", "must be a number");
        var lpt = opts.limitPerTurn == null ? null : opts.limitPerTurn, lpb = opts.limitPerBattle == null ? null : opts.limitPerBattle;
        if (lpt !== null && !(isInt(lpt) && lpt >= 1)) return fail("BAD_OPTIONS", "limitPerTurn", "must be an integer >= 1");
        if (lpb !== null && !(isInt(lpb) && lpb >= 1)) return fail("BAD_OPTIONS", "limitPerBattle", "must be an integer >= 1");
        if (opts.when != null && typeof opts.when !== "function") return fail("BAD_OPTIONS", "when", "must be a function");
        handlers.push({ id: id, event: event, fn: fn, ownerId: owner, relation: relation, subject: opts.subject || null, priority: opts.priority || 0, order: ++handlerSeq,
                        once: opts.once === true, limitPerTurn: lpt, limitPerBattle: lpb,
                        whileDefeated: opts.whileDefeated === true, when: opts.when || null, enabled: true, fired: 0, perTurn: {} });
        return { ok: true, id: id };
      },
      off: function (id) {
        var n = handlers.length; handlers = handlers.filter(function (h) { return h.id !== id; });
        return handlers.length < n ? { ok: true, removed: id } : fail("UNKNOWN_HANDLER", "id", "no handler '" + String(id) + "'");
      },
      getTriggers: function () { return handlers.map(function (h) { return { id: h.id, event: h.event, ownerId: h.ownerId, relation: h.relation, priority: h.priority, enabled: h.enabled, fired: h.fired }; }); },

      /* Phase 3C: registerSummonHandler(summonType, fn) — fn(ctx) resolves one summon turn (see summonContext). Registering the same fn again only counts a reference. */
      registerSummonHandler: function (type, fn) {
        if (typeof type !== "string" || !SUMMON_TYPE_RE.test(type)) return fail("BAD_SUMMON_TYPE", "summonType", "must match " + SUMMON_TYPE_RE);
        if (typeof fn !== "function") return fail("BAD_HANDLER", "handler", "must be a function");
        var cur = summonHandlers[type];
        if (cur && cur.fn !== fn) return fail("DUPLICATE_SUMMON_HANDLER", "summonType", "a different handler is already registered for '" + type + "'");
        if (cur) cur.refs++; else summonHandlers[type] = { fn: fn, refs: 1 };
        return { ok: true, summonType: type, refs: summonHandlers[type].refs };
      },
      unregisterSummonHandler: function (type) {
        var cur = typeof type === "string" ? summonHandlers[type] : null;
        if (!cur) return fail("UNKNOWN_SUMMON_HANDLER", "summonType", "no handler registered for '" + String(type) + "'");
        cur.refs--; if (cur.refs <= 0) delete summonHandlers[type];
        return { ok: true, summonType: type, refs: Math.max(0, cur.refs) };
      },
      getSummonHandlers: function () { return Object.keys(summonHandlers).map(function (k) { return { summonType: k, refs: summonHandlers[k].refs }; }); },
      /* Phase 3A: registerAbilityGate({ id, ownerId?, check?, commit? }) — see the block above runGateChecks. ownerId limits the gate to one actor. */
      registerAbilityGate: function (spec) {
        var g = gone(); if (g) return g;
        if (!isPlain(spec)) return fail("BAD_OPTIONS", "gate", "must be an object { id, ownerId?, check?, commit? }");
        if (typeof spec.id !== "string" || !EFFECT_ID_RE.test(spec.id)) return fail("BAD_OPTIONS", "id", "invalid gate id");
        if (gates.some(function (x) { return x.id === spec.id; })) return fail("DUPLICATE_GATE", "id", "an ability gate '" + spec.id + "' is already registered");
        var owner = spec.ownerId == null ? null : spec.ownerId;
        if (owner !== null && !getC(owner)) return fail("UNKNOWN_OWNER", "ownerId", "no character '" + String(owner) + "' in this battle");
        if (spec.check != null && typeof spec.check !== "function") return fail("BAD_OPTIONS", "check", "must be a function");
        if (spec.commit != null && typeof spec.commit !== "function") return fail("BAD_OPTIONS", "commit", "must be a function");
        if (spec.check == null && spec.commit == null) return fail("BAD_OPTIONS", "gate", "give a check and/or a commit function");
        gates.push({ id: spec.id, ownerId: owner, check: spec.check || null, commit: spec.commit || null });
        return { ok: true, id: spec.id };
      },
      unregisterAbilityGate: function (id) {
        var n = gates.length; gates = gates.filter(function (x) { return x.id !== id; });
        return gates.length < n ? { ok: true, removed: id } : fail("UNKNOWN_GATE", "id", "no ability gate '" + String(id) + "'");
      },
      getAbilityGates: function () { return gates.map(function (x) { return { id: x.id, ownerId: x.ownerId, hasCheck: !!x.check, hasCommit: !!x.commit }; }); }
    };

    function resourceOp(spec, sign) {
      var g = gone(); if (g) return g;
      return transact(function (ctx) {
        var r = running(); if (r) return r;
        if (!isPlain(spec)) return fail("BAD_INPUT", "spec", "must be an object { targetId, resource:'sp'|'energy', amount, sourceId?, reason? }");
        var c = getC(spec.targetId); if (!c) return fail("UNKNOWN_TARGET", "targetId", "no character '" + String(spec.targetId) + "' in this battle");
        if (!alive(c)) return fail("TARGET_DEFEATED", "targetId", "'" + c.instanceId + "' is defeated");
        if (!oneOf(["sp", "energy"], spec.resource)) return fail("UNKNOWN_RESOURCE", "resource", "must be 'sp' or 'energy'");
        if (!isNum(spec.amount) || spec.amount <= 0) return fail("BAD_AMOUNT", "amount", "must be a number > 0");
        var sid = spec.sourceId == null ? null : spec.sourceId; if (sid !== null && !getC(sid)) return fail("UNKNOWN_SOURCE", "sourceId", "no character '" + String(sid) + "' in this battle");
        var gg = gainCore(c.instanceId, spec.resource, sign * spec.amount, { sourceId: sid, reason: spec.reason }, ctx);
        return { ok: true, targetId: c.instanceId, resource: spec.resource, change: gg.gained, skipped: gg.skipped || null, before: gg.before, after: gg.after };
      });
    }
    function timelineApi(type, spec) {
      var g = gone(); if (g) return g;
      return transact(function (ctx) { var r = running(); if (r) return r; var res = timelineOp(type, spec, ctx); return res.ok ? afterOp(res) : res; });
    }
    /* What a passive handler may do. Every call is an ordinary public operation (atomic, validated, logged, loop-guarded). */
    facade = Object.freeze({ applyEffect: api.applyEffect, removeEffect: api.removeEffect, cleanse: api.cleanse, heal: api.heal, healTeam: api.healTeam, revive: api.revive,
      gainResource: api.gainResource, drainResource: api.drainResource, dealDamage: api.dealDamage, advanceAction: api.advanceAction, delayAction: api.delayAction,
      pullAction: api.pullAction, randomRoll: api.randomRoll,
      grantExtraAction: api.grantExtraAction, getCombatState: api.getCombatState });
    return Object.freeze(api);
  }

  /* ============================== 7. PUBLIC MODULE ============================== */
  var BattleEngine = Object.freeze({
    version: "2D.1",
    AV_CONSTANT: AV_CONSTANT,
    ACTION_TYPES: Object.freeze(ACTION_TYPES.slice()),
    SUPPORTED_TARGET_TYPES: Object.freeze(SUPPORTED_TARGETS.slice()),
    SUPPORTED_EFFECT_TYPES: Object.freeze(SUPPORTED_EFFECT_TYPES.slice()),
    ENGINE_EVENT_TYPES: Object.freeze(ENGINE_EVENT_TYPES.slice()),
    TRIGGER_EVENTS: TRIGGER_EVENTS,
    RESOURCE_PRESETS: RESOURCE_PRESETS,
    LIMITS: LIMITS,
    DEFAULTS: DEFAULTS,
    Damage: Damage,
    Timeline: Timeline,
    Effects: Effects,
    attach: attach,
    createSeededRng: createSeededRng
  });

  /* ============================== 8. DEVELOPER TESTS (manual only) ==============================
     GachaArena.DevTests.runBattleEngine()   (or .runAll() for 2A + 2B + 2C)
     Uses throw-away Character Databases and battles. Never touches the DOM, network, Original Game or
     the shared database (a test checks that). Never invoked automatically. */
  function runBattleEngineTests(previous) {
    var results = [], BS = base.BattleState, EN = BattleEngine;
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + JSON.stringify(a) + ", wanted " + JSON.stringify(b) + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function has(res, code) { return !!res && res.ok === false && res.errors.some(function (x) { return x.code === code; }); }
    function fixed(v) { return function () { return v; }; }

    /* --- fixtures: a throw-away database (never the shared one) --- */
    function tchar(id, spd, cd) {
      return { id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "main_dps", rarity: 5, dataStatus: "placeholder", sourceNote: "Battle Engine test fixture",
        baseStats: { hp: 1000, atk: 200, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: { start: 0, max: 100, ultCost: 100 },
        skills: [
          { id: "basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
          cd ? { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 0, cooldown: cd, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] }
             : { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 1, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] },
          { id: "ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [{ id: "dmg", type: "damage", value: { scaling: { stat: "atk", ratio: 3 } }, target: "all_enemies" }] }
        ] };
    }
    function makeDb() {
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: [tchar("t.fast", 120), tchar("t.mid", 100), tchar("t.slow", 80), tchar("t.cd", 100, 2)] });
      var rep = d.getReport(); if (rep.rejected.length) throw new Error("fixture rejected: " + JSON.stringify(rep.rejected[0]));
      return d;
    }
    var db = makeDb();
    function mk(o) {
      o = o || {};
      var r = BS.create({ mode: "test", matchId: o.matchId, characterDB: db, now: o.now, teams: o.teams || [
        { teamId: "A", teamName: "Team A", characters: [{ characterId: "t.fast", instanceId: "A1" }, { characterId: "t.mid", instanceId: "A2" }] },
        { teamId: "B", teamName: "Team B", characters: [{ characterId: "t.mid", instanceId: "B1" }, { characterId: "t.slow", instanceId: "B2" }] }] });
      yes(r.ok, r.error); if (o.prep) o.prep(r.battle); return r.battle;
    }
    function go(o) { /* battle + engine, started, first turn begun (unless o.noTurn) */
      o = o || {}; var b = mk(o), a = EN.attach(b, { characterDB: db, rng: o.rng || fixed(0.99) }); yes(a.ok, a.error);
      var s = a.engine.start(); yes(s.ok, s.error);
      if (!o.noTurn) { var tn = a.engine.startTurn(); yes(tn.ok, tn.error); }
      return { b: b, e: a.engine };
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function types(b) { return b.getLog().map(function (x) { return x.eventType; }); }
    function foe(b, actorId) { var me = b.getCharacter(actorId), l = b.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId; }); return l.length ? l[0].instanceId : null; }
    function play(g) { var s = g.e.startTurn(); yes(s.ok, s.error); var r = g.e.executeAction({ type: "basic", targetId: foe(g.b, s.actorId) }); yes(r.ok, r.error); return s.actorId; }

    t("1. Engine initialization", function () {
      yes(Object.isFrozen(EN) && typeof EN.version === "string" && typeof EN.attach === "function");
      yes(typeof EN.Damage.calculate === "function" && typeof EN.Timeline.planNext === "function" && typeof EN.createSeededRng === "function");
      yes(root.GachaArena.CharacterDB && root.GachaArena.BattleState && root.GachaArena.Validator && typeof root.GachaArena.DevTests.run === "function", "earlier namespace members must remain");
      var b = mk(), before = snap(b), a = EN.attach(b, { characterDB: db }); yes(a.ok, a.error);
      yes(Object.isFrozen(a.engine)); ["start", "startTurn", "executeAction", "checkVictory", "getTimelineOrder", "peekNextActor", "getInfo"].forEach(function (m) { eq(typeof a.engine[m], "function", m); });
      eq(snap(b), before, "attaching must not change the state"); eq(b.getStatus(), "initializing"); eq(b.getLog().length, 1);
      eq(a.engine.getInfo().basicAttackMultiplier, 1);
    });
    t("2. Valid battle start", function () {
      var b = mk(), e = EN.attach(b, { characterDB: db }).engine, r = e.start(); yes(r.ok, r.error);
      eq(b.getStatus(), "in_progress"); eq(b.getInfo().turnNumber, 0); eq(b.getInfo().currentActorId, null);
      eq(types(b).join(), "MATCH_CREATED,MATCH_STARTED"); eq(b.getTimelineEntry("A2").baseActionValue, 100); eq(b.getTimelineEntry("A1").currentActionValue, 83.333333);
      eq(r.order[0].instanceId, "A1"); yes(has(e.start(), "INVALID_STATE"), "starting twice must fail");
      var b2 = mk(); yes(b2.setStatus("ready").ok); yes(EN.attach(b2, { characterDB: db }).engine.start().ok, "start from ready"); eq(b2.getStatus(), "in_progress");
    });
    t("3. Invalid battle state rejection", function () {
      yes(has(EN.attach(null), "BAD_BATTLE")); yes(has(EN.attach({}), "BAD_BATTLE")); yes(has(EN.attach("x"), "BAD_BATTLE"));
      var d = mk(); d.dispose(); yes(has(EN.attach(d, { characterDB: db }), "DISPOSED"));
      var fake = Object.assign({}, mk(), { validate: function () { return { valid: false, errors: [{ code: "X", field: "f", message: "m", text: "f: m" }], warnings: [] }; } });
      yes(has(EN.attach(fake, { characterDB: db }), "INVALID_BATTLE_STATE"));
      var b = mk(); yes(has(EN.attach(b, { rng: 5 }), "BAD_RNG")); yes(has(EN.attach(b, { characterDB: {} }), "NO_CHARACTER_DB")); yes(has(EN.attach(b, 5), "BAD_OPTIONS")); yes(has(EN.attach(b, { basicAttackMultiplier: -1 }), "BAD_OPTIONS"));
      var solo = BS.create({ minTeams: 1, mode: "boss_raid", characterDB: db, teams: [{ characters: [{ characterId: "t.mid", instanceId: "S1" }] }] }); yes(solo.ok, solo.error);
      var se = EN.attach(solo.battle, { characterDB: db }).engine; yes(has(se.start(), "NOT_ENOUGH_TEAMS")); eq(solo.battle.getStatus(), "initializing");
      var c = mk(); yes(c.setStatus("cancelled").ok); yes(has(EN.attach(c, { characterDB: db }).engine.start(), "INVALID_STATE"));
      var w = mk(); w.markDefeated("B1"); w.markDefeated("B2"); yes(has(EN.attach(w, { characterDB: db }).engine.start(), "NOT_ENOUGH_TEAMS"), "a wiped-out team cannot fight");
      var n = mk(), ne = EN.attach(n, { characterDB: db }).engine;
      yes(has(ne.executeAction({ type: "basic", targetId: "B1" }), "BATTLE_NOT_IN_PROGRESS")); yes(has(ne.startTurn(), "BATTLE_NOT_IN_PROGRESS"));
    });
    t("4. Basic attack damage", function () {
      var g = go(), r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error);
      eq(r.hits[0].damage, 100); eq(g.b.getCharacter("B1").currentHP, 900); eq(r.actorId, "A1"); eq(r.actionNumber, 1); eq(r.turnNumber, 1);
      eq(r.multiplierSource, "skill_data"); eq(g.b.getCharacter("A1").currentSP, 2, "basic costs no SP"); eq(g.b.getInfo().currentActorId, null, "the action ends the turn");
      eq(r.battleFinished, false); eq(g.b.getCharacter("B2").currentHP, 1000, "only the target is damaged");
    });
    t("5. Defense mitigation", function () {
      eq(EN.Damage.calculate({ atk: 200, def: 0, multiplier: 1 }).damage, 200); eq(EN.Damage.calculate({ atk: 200, def: 100, multiplier: 1 }).damage, 100);
      eq(EN.Damage.calculate({ atk: 200, def: 300, multiplier: 1 }).damage, 50); eq(EN.Damage.calculate({ atk: 200, def: 100, multiplier: 2.5 }).damage, 250);
      eq(EN.Damage.calculate({ atk: 100, def: 0, multiplier: -1 }).damage, 0, "negative damage clamps to zero"); eq(EN.Damage.calculate({ atk: -50, def: 0, multiplier: 1 }).damage, 0);
      eq(EN.Damage.calculate({ atk: 100, def: 0, multiplier: 1.234, round: false }).damage, 123.4);
      yes(has(EN.Damage.calculate({ atk: NaN, def: 0, multiplier: 1 }), "BAD_INPUT")); yes(has(EN.Damage.calculate({ atk: 1, def: -100, multiplier: 1 }), "BAD_INPUT")); yes(has(EN.Damage.calculate(null), "BAD_INPUT"));
      var g = go(); g.b.setCurrentStat("B1", "def", 0); var r = g.e.executeAction({ type: "basic", targetId: "B1" }); eq(r.hits[0].damage, 200); eq(g.b.getCharacter("B1").currentHP, 800);
      var h = go(); h.b.setCurrentStat("B1", "def", 300); eq(h.e.executeAction({ type: "basic", targetId: "B1" }).hits[0].damage, 50);
    });
    t("6. Shield absorption", function () {
      var g = go(); g.b.setResource("B1", "shield", 150); var r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error);
      eq(g.b.getCharacter("B1").shield, 50); eq(g.b.getCharacter("B1").currentHP, 1000); eq(r.hits[0].shieldAbsorbed, 100); eq(r.hits[0].hpDamage, 0);
      var ev = g.b.getLog({ eventType: "SHIELD_ABSORBED" }); eq(ev.length, 1); eq(ev[0].sourceInstanceId, "A1"); eq(ev[0].targetInstanceIds[0], "B1"); eq(ev[0].data.absorbed, 100);
    });
    t("7. Shield overflow into HP", function () {
      var g = go(); g.b.setResource("B1", "shield", 40); var r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error);
      eq(g.b.getCharacter("B1").shield, 0); eq(g.b.getCharacter("B1").currentHP, 940); eq(r.hits[0].shieldAbsorbed, 40); eq(r.hits[0].hpDamage, 60); eq(r.hits[0].damage, 100);
    });
    t("8. Critical hit using deterministic RNG", function () {
      function prep(b) { b.setCurrentStat("A1", "critRate", 50); b.setCurrentStat("A1", "critDmg", 100); }
      var g = go({ prep: prep, rng: fixed(0.25) }), r = g.e.executeAction({ type: "basic", targetId: "B1" });
      yes(r.hits[0].isCrit); eq(r.hits[0].critMultiplier, 2); eq(r.hits[0].damage, 200); eq(g.b.getCharacter("B1").currentHP, 800); eq(g.b.getLog({ eventType: "CRITICAL_HIT" }).length, 1);
      var d = go({ prep: function (b) { b.setCurrentStat("A1", "critRate", 100); }, rng: fixed(0) }), q = d.e.executeAction({ type: "basic", targetId: "B1" });
      eq(q.hits[0].damage, 150, "critDmg 50 = +50 % applied once (not 225)"); eq(q.hits[0].critMultiplier, 1.5);
      var edge = go({ prep: prep, rng: fixed(0.5) }); eq(edge.e.executeAction({ type: "basic", targetId: "B1" }).hits[0].isCrit, false, "roll 0.5 with 50 % is not a crit");
      eq(EN.Damage.critMultiplier(0), 1); eq(EN.Damage.critMultiplier(150), 2.5);
      yes(has(EN.Damage.rollCrit(50, fixed(1)), "RNG_ERROR")); yes(has(EN.Damage.rollCrit(50, function () { throw new Error("x"); }), "RNG_ERROR"));
      var bad = go({ prep: prep, rng: fixed(5) }), s0 = snap(bad.b); yes(has(bad.e.executeAction({ type: "basic", targetId: "B1" }), "RNG_ERROR")); eq(snap(bad.b), s0, "a broken RNG must not change the state");
    });
    t("9. Non-critical attack", function () {
      var g = go({ prep: function (b) { b.setCurrentStat("A1", "critRate", 50); b.setCurrentStat("A1", "critDmg", 100); }, rng: fixed(0.75) }), r = g.e.executeAction({ type: "basic", targetId: "B1" });
      eq(r.hits[0].isCrit, false); eq(r.hits[0].damage, 100); eq(r.hits[0].critMultiplier, 1); eq(g.b.getLog({ eventType: "CRITICAL_HIT" }).length, 0);
      var z = go({ rng: fixed(0) }); eq(z.e.executeAction({ type: "basic", targetId: "B1" }).hits[0].isCrit, false, "critRate 0 never crits");
    });
    t("10. Defeat detection", function () {
      var g = go(); g.b.setResource("B1", "hp", 50); var r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error);
      var c = g.b.getCharacter("B1"); eq(c.alive, false); eq(c.defeated, true); eq(c.currentHP, 0); eq(c.timelineState.active, false);
      eq(r.hits[0].defeated, true); eq(r.hits[0].overkill, 50); eq(r.defeated.join(), "B1"); eq(r.battleFinished, false, "B2 still stands");
      var l = g.b.getLog({ eventType: "CHARACTER_DEFEATED" }); eq(l.length, 1); eq(l[0].sourceInstanceId, "A1"); eq(l[0].targetInstanceIds[0], "B1");
      yes(g.e.getTimelineOrder().order.every(function (x) { return x.instanceId !== "B1"; })); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("11. Invalid actor rejection", function () {
      var n = go({ noTurn: true }); yes(has(n.e.executeAction({ type: "basic", targetId: "B1" }), "NO_ACTIVE_TURN"));
      var g = go(); g.b.markDefeated("A2");
      yes(has(g.e.executeAction({ type: "basic", targetId: "B1", actorId: "ZZ" }), "UNKNOWN_ACTOR")); yes(has(g.e.executeAction({ type: "basic", targetId: "B1", actorId: "A2" }), "ACTOR_DEFEATED"));
      yes(has(g.e.executeAction({ type: "basic", targetId: "A2", actorId: "B1" }), "NOT_CURRENT_ACTOR")); yes(has(g.e.executeAction({ type: "basic", targetId: "B1", actorId: 7 }), "BAD_ACTOR"));
      yes(has(g.e.executeAction({ type: "dance", targetId: "B1" }), "BAD_ACTION_TYPE")); yes(has(g.e.executeAction({ type: "passive", targetId: "B1" }), "BAD_ACTION_TYPE")); yes(has(g.e.executeAction(null), "BAD_ACTION"));
      yes(has(g.e.startTurn(), "TURN_IN_PROGRESS")); yes(g.e.executeAction({ type: "basic", targetId: "B1" }).ok, "the real actor can still act");
    });
    t("12. Invalid target rejection", function () {
      var g = go(); g.b.markDefeated("B2");
      yes(has(g.e.executeAction({ type: "basic", targetId: "ZZ" }), "UNKNOWN_TARGET")); yes(has(g.e.executeAction({ type: "basic" }), "MISSING_TARGET"));
      yes(has(g.e.executeAction({ type: "basic", targetId: 5 }), "BAD_TARGET")); yes(has(g.e.executeAction({ type: "basic", targetId: "B2" }), "TARGET_DEFEATED"));
      g.b.setResource("A1", "energy", 100); yes(has(g.e.executeAction({ type: "ultimate", targetId: "B1" }), "TARGET_NOT_ALLOWED"));
      yes(has(g.e.executeAction({ type: "basic", targetId: "B1", skillId: "nope" }), "UNKNOWN_SKILL")); yes(has(g.e.executeAction({ type: "basic", targetId: "B1", skillId: "skill" }), "SKILL_TYPE_MISMATCH"));
      yes(g.e.executeAction({ type: "basic", targetId: "B1" }).ok);
    });
    t("13. Friendly-fire prevention for offensive actions", function () {
      var g = go(), s0 = snap(g.b);
      yes(has(g.e.executeAction({ type: "basic", targetId: "A2" }), "FRIENDLY_FIRE")); yes(has(g.e.executeAction({ type: "basic", targetId: "A1" }), "FRIENDLY_FIRE"), "self is not an enemy");
      yes(has(g.e.executeAction({ type: "skill", targetId: "A2" }), "FRIENDLY_FIRE")); eq(snap(g.b), s0);
      g.b.setResource("A1", "energy", 100); var u = g.e.executeAction({ type: "ultimate" }); yes(u.ok, u.error);
      yes(u.hits.every(function (h) { return h.targetId === "B1" || h.targetId === "B2"; }), "all_enemies never hits allies"); eq(g.b.getCharacter("A2").currentHP, 1000);
    });
    t("14. Insufficient resource rejection", function () {
      var g = go(); g.b.setResource("A1", "sp", 0); yes(has(g.e.executeAction({ type: "skill", targetId: "B1" }), "INSUFFICIENT_SP"));
      yes(has(g.e.executeAction({ type: "ultimate" }), "INSUFFICIENT_ENERGY")); eq(g.b.getCharacter("B1").currentHP, 1000);
      var s = go(); var r = s.e.executeAction({ type: "skill", targetId: "B1" }); yes(r.ok, r.error);
      eq(s.b.getCharacter("A1").currentSP, 1, "skill spends 1 team SP"); eq(s.b.getCharacter("A2").currentSP, 1, "teammates share the pool"); eq(s.b.getCharacter("B1").currentSP, 2, "the other team is untouched"); eq(r.hits[0].damage, 200); eq(r.costs.sp, 1);
      var u = go(); u.b.setResource("A1", "energy", 100); var q = u.e.executeAction({ type: "ultimate" }); yes(q.ok, q.error);
      eq(u.b.getCharacter("A1").currentEnergy, 0); eq(q.hits.length, 2); eq(q.hits[0].damage, 300); eq(u.b.getCharacter("B1").currentHP, 700); eq(u.b.getCharacter("B2").currentHP, 700);
      var z = go(); z.b.setResource("A1", "sp", 0); eq(z.e.executeAction({ type: "basic", targetId: "B1" }).ok, true, "a 0-cost basic attack works with 0 SP");
    });
    t("15. No partial state mutation on failed actions", function () {
      var g = go(), s0 = snap(g.b);
      [{ type: "basic", targetId: "A2" }, { type: "skill", targetId: "ZZ" }, { type: "basic", targetId: "B1", actorId: "B1" }, { type: "ultimate" }, { type: "nope" }, { type: "basic" }].forEach(function (a) {
        var r = g.e.executeAction(a); yes(r.ok === false, "should fail: " + JSON.stringify(a)); eq(snap(g.b), s0, "state changed after failed " + JSON.stringify(a));
      });
      var b = mk(), bw = Object.assign({}, b, { setResource: function () { return { ok: false, errors: [mkIssue("INJECTED", "x", "boom")], error: "x: boom" }; } }), ew = EN.attach(bw, { characterDB: db, rng: fixed(0.99) }).engine; yes(ew.start().ok); yes(ew.startTurn().ok);
      var before = snap(b), r = ew.executeAction({ type: "skill", targetId: "B1" }); /* spends SP and logs BEFORE the failing setResource */
      yes(has(r, "INJECTED"), JSON.stringify(r.errors)); eq(r.rolledBack, true); eq(snap(b), before, "mid-action failure must roll back"); eq(b.getCharacter("A1").currentSP, 2); eq(b.getInfo().actionNumber, 0);
      var b3 = mk(), thr = Object.assign({}, b3, { appendLog: function (s) { if (s.eventType === "DAMAGE_DEALT") throw new Error("log exploded"); return b3.appendLog(s); } });
      var e3 = EN.attach(thr, { characterDB: db, rng: fixed(0.99) }).engine; yes(e3.start().ok); yes(e3.startTurn().ok); var b4 = snap(b3), r3 = e3.executeAction({ type: "basic", targetId: "B1" });
      yes(has(r3, "INTERNAL_ERROR") && r3.rolledBack === true); eq(snap(b3), b4);
    });
    t("16. Timeline ordering", function () {
      var g = go({ noTurn: true }), order = [];
      eq(g.e.getTimelineOrder().order.map(function (x) { return x.instanceId; }).join(), "A1,A2,B1,B2"); eq(g.e.peekNextActor().actorId, "A1");
      for (var i = 0; i < 5; i++) order.push(play(g)); eq(order.join(), "A1,A2,B1,B2,A1");
      var h = go({ noTurn: true }); var s = h.e.startTurn(); eq(s.elapsed, 83.333333); eq(h.b.getTimelineEntry("A2").currentActionValue, 16.666667); eq(h.b.getTimelineEntry("B2").currentActionValue, 41.666667);
      yes(h.e.executeAction({ type: "basic", targetId: "B1" }).ok); eq(h.b.getTimelineEntry("A1").currentActionValue, 83.333333, "actor AV resets to 10000/speed"); eq(h.b.getInfo().turnNumber, 1);
      var p = EN.Timeline.planNext([{ characterInstanceId: "x", currentActionValue: 10, speed: 100, position: 0 }, { characterInstanceId: "y", currentActionValue: 4, speed: 100, position: 1 }]);
      eq(p.actorId, "y"); eq(p.updates[0].currentActionValue, 6); eq(p.updates[1].currentActionValue, 0);
      yes(has(EN.Timeline.planNext([]), "NO_ELIGIBLE_ACTOR")); yes(has(EN.Timeline.planNext([{ characterInstanceId: "x", currentActionValue: null, speed: 1, position: 0 }]), "TIMELINE_NOT_INITIALIZED"));
      eq(EN.Timeline.baseActionValue(100), 100); eq(EN.Timeline.baseActionValue(0), null);
    });
    t("17. Equal-speed tie-breaking", function () {
      var E = function (id, av, spd, pos) { return { characterInstanceId: id, currentActionValue: av, speed: spd, position: pos }; };
      var list = [E("d", 50, 100, 3), E("c", 50, 100, 1), E("b", 50, 120, 9), E("a", 40, 80, 7), E("e", 50, 100, 1)];
      var want = "a,b,c,e,d"; eq(EN.Timeline.sort(list).map(function (x) { return x.characterInstanceId; }).join(), want, "AV, then speed (high first), then position, then id");
      eq(EN.Timeline.sort(list.slice().reverse()).map(function (x) { return x.characterInstanceId; }).join(), want, "input order must not matter");
      var g = go({ noTurn: true, prep: function (b) { b.setCurrentStat("A1", "spd", 100); b.setCurrentStat("B2", "spd", 100); } }), seq = [];
      for (var i = 0; i < 8; i++) seq.push(play(g)); eq(seq.join(), "A1,A2,B1,B2,A1,A2,B1,B2", "equal speeds act in stable position order, every cycle");
    });
    t("18. Defeated actors excluded from scheduling", function () {
      var g = go({ noTurn: true, prep: function (b) { b.markDefeated("A2"); } }), seen = [];
      yes(g.e.getTimelineOrder().order.every(function (x) { return x.instanceId !== "A2"; })); for (var i = 0; i < 6; i++) seen.push(play(g)); yes(seen.indexOf("A2") === -1, seen.join());
      var k = go({ noTurn: true }); k.b.setResource("B1", "hp", 1); eq(k.e.startTurn().actorId, "A1"); k.e.executeAction({ type: "basic", targetId: "B1" }); eq(k.b.getCharacter("B1").defeated, true);
      var later = []; for (var j = 0; j < 4; j++) later.push(play(k)); yes(later.indexOf("B1") === -1 && later.indexOf("B2") !== -1, "defeated B1 never acts again: " + later.join());
      var x = go({ noTurn: true }); x.b.markDefeated("A1"); x.b.markDefeated("A2"); yes(has(x.e.startTurn(), "BATTLE_DECIDED")); eq(x.e.checkVictory().finished, true); eq(x.b.getResult().winnerTeamId, "B");
    });
    t("19. Victory detection", function () {
      var g = go({ noTurn: true }); g.b.setResource("B1", "hp", 50); g.b.setResource("B2", "hp", 50);
      var a1 = g.e.startTurn(); eq(a1.actorId, "A1"); var r1 = g.e.executeAction({ type: "basic", targetId: "B1" }); eq(r1.battleFinished, false); eq(g.b.getStatus(), "in_progress");
      eq(g.b.getTeam("B").teamStatus, "active", "a team with a survivor stays active");
      var a2 = g.e.startTurn(); eq(a2.actorId, "A2"); var r2 = g.e.executeAction({ type: "basic", targetId: "B2" }); yes(r2.ok, r2.error);
      eq(r2.battleFinished, true); eq(g.b.getStatus(), "finished"); eq(g.b.getTeam("B").teamStatus, "eliminated"); eq(g.b.getTeam("A").teamStatus, "active"); eq(g.b.getResult().winnerTeamId, "A");
      var m = go({ prep: function (b) { b.setResource("B1", "hp", 100); b.setResource("B2", "hp", 100); b.setResource("A1", "energy", 100); } }); var u = m.e.executeAction({ type: "ultimate" });
      eq(u.battleFinished, true); eq(u.defeated.length, 2); eq(m.b.getStatus(), "finished");
    });
    t("20. Match result and finished status", function () {
      var g = go({ prep: function (b) { b.setResource("B1", "hp", 100); b.setResource("B2", "hp", 100); b.setResource("A1", "energy", 100); } });
      var u = g.e.executeAction({ type: "ultimate" }); yes(u.ok, u.error); var res = g.b.getResult();
      eq(res.winnerTeamId, "A"); eq(res.loserTeamIds.join(), "B"); eq(res.resultType, "elimination"); yes(res.reason.length > 0); eq(u.result.winnerTeamId, "A");
      eq(g.b.getStatus(), "finished"); eq(g.b.getInfo().currentActorId, null); eq(g.b.getInfo().actionNumber, 1);
      yes(has(g.e.startTurn(), "BATTLE_NOT_IN_PROGRESS")); yes(has(g.e.executeAction({ type: "basic", targetId: "B1" }), "BATTLE_NOT_IN_PROGRESS")); yes(has(g.e.start(), "INVALID_STATE"));
      eq(g.e.checkVictory().finished, true); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors)); eq(g.b.getLog().slice(-1)[0].eventType, "MATCH_FINISHED");
    });
    t("21. Battle log correctness", function () {
      var g = go({ noTurn: true, rng: fixed(0), prep: function (b) { b.setCurrentStat("A1", "critRate", 100); b.setResource("B1", "hp", 100); b.setResource("B1", "shield", 30); b.setResource("B2", "hp", 1); } });
      var s = g.e.startTurn(), r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error);
      eq(types(g.b).join(), "MATCH_CREATED,MATCH_STARTED,TURN_STARTED,ACTION_USED,DAMAGE_DEALT,CRITICAL_HIT,SHIELD_ABSORBED,CHARACTER_DEFEATED");
      var L = g.b.getLog(), seqOk = true; for (var i = 1; i < L.length; i++) if (L[i].sequenceNumber <= L[i - 1].sequenceNumber) seqOk = false; yes(seqOk, "sequence numbers must increase");
      var ts = L[2], used = L[3], dmg = L[4], crit = L[5], sh = L[6], dead = L[7];
      eq(ts.sourceInstanceId, "A1"); eq(ts.turnNumber, 1); eq(used.sourceInstanceId, "A1"); eq(used.targetInstanceIds.join(), "B1"); eq(used.actionNumber, 1); eq(used.data.skillId, "basic");
      eq(dmg.sourceInstanceId, "A1"); eq(dmg.targetInstanceIds.join(), "B1"); eq(dmg.data.damage, 150); eq(dmg.data.shieldAbsorbed, 30); eq(dmg.data.hpDamage, 100); eq(dmg.data.overkill, 20); eq(dmg.data.isCrit, true);
      eq(crit.data.critMultiplier, 1.5); eq(sh.data.absorbed, 30); eq(sh.data.shieldAfter, 0); eq(dead.sourceInstanceId, "A1"); eq(dead.targetInstanceIds.join(), "B1");
      eq(g.b.getStatus(), "in_progress", "B2 (1 HP) is still alive after the first action");
      eq(play(g), "A2"); eq(g.b.getStatus(), "finished"); var last = g.b.getLog().slice(-1)[0]; eq(last.eventType, "MATCH_FINISHED"); eq(last.data.winnerTeamId, "A"); eq(last.data.resultType, "elimination");
      yes(EN.ENGINE_EVENT_TYPES.indexOf("CRITICAL_HIT") !== -1 && BS.LOG_EVENT_TYPES.indexOf("CRITICAL_HIT") === -1, "engine types extend, not alter, the 2B list");
    });
    t("22. Character database remains unchanged", function () {
      var sharedBefore = JSON.stringify(base.CharacterDB.getAll()), tempBefore = JSON.stringify(db.getAll());
      var g = go({ prep: function (b) { b.setResource("B1", "hp", 10); } }); g.e.executeAction({ type: "basic", targetId: "B1" }); play(g); play(g);
      var r = BS.create({ mode: "test", teams: [{ characters: ["hsr.acheron"] }, { characters: ["hsr.firefly"] }] }); yes(r.ok, r.error);
      var e = EN.attach(r.battle, { rng: fixed(0.99) }).engine; yes(e.start().ok); yes(e.startTurn().ok); yes(e.executeAction({ type: "basic", targetId: foe(r.battle, e.getInfo().currentActorId) }).ok);
      eq(JSON.stringify(base.CharacterDB.getAll()), sharedBefore, "shared database changed"); eq(JSON.stringify(db.getAll()), tempBefore, "fixture database changed");
      var c = base.CharacterDB.get("hsr.acheron"); eq(c.baseStats.hp, JSON.parse(sharedBefore).filter(function (x) { return x.id === "hsr.acheron"; })[0].baseStats.hp); eq(r.battle.getCharacter("hsr.firefly") === null, true);
    });
    t("23. Separate battles remain independent", function () {
      var x = go({ matchId: "m-x" }), y = go({ matchId: "m-y" }), ys = snap(y.b);
      yes(x.e.executeAction({ type: "basic", targetId: "B1" }).ok); eq(snap(y.b), ys, "acting in one battle must not touch another");
      eq(y.b.getCharacter("B1").currentHP, 1000); eq(x.b.getCharacter("B1").currentHP, 900); eq(x.b.getInfo().actionNumber, 1); eq(y.b.getInfo().actionNumber, 0); eq(y.b.getInfo().currentActorId, "A1");
      var c1 = go({ prep: function (b) { b.setCurrentStat("A1", "critRate", 50); }, rng: fixed(0.1) }), c2 = go({ prep: function (b) { b.setCurrentStat("A1", "critRate", 50); }, rng: fixed(0.9) });
      eq(c1.e.executeAction({ type: "basic", targetId: "B1" }).hits[0].isCrit, true); eq(c2.e.executeAction({ type: "basic", targetId: "B1" }).hits[0].isCrit, false, "each engine owns its RNG");
      x.b.dispose(); yes(has(x.e.startTurn(), "DISPOSED")); yes(y.e.startTurn().ok === false && has(y.e.startTurn(), "TURN_IN_PROGRESS"), "the other battle is unaffected");
    });
    t("24. Snapshot compatibility", function () {
      var g = go({ matchId: "snap-1" }); g.e.executeAction({ type: "basic", targetId: "B1" }); play(g);
      var s = g.b.getSnapshot(), vr = BS.validateSnapshot(s, { characterDB: db }); yes(vr.valid, JSON.stringify(vr.errors));
      var js = JSON.parse(JSON.stringify(s)); yes(BS.validateSnapshot(js, { characterDB: db }).valid, "JSON round-trip");
      var rb = BS.restore(js, { characterDB: db }); yes(rb.ok, rb.error); eq(JSON.stringify(rb.battle.getSnapshot()), JSON.stringify(s));
      var re = EN.attach(rb.battle, { characterDB: db, rng: fixed(0.99) }); yes(re.ok, re.error); var nx = re.engine.startTurn(); yes(nx.ok, nx.error);
      var again = re.engine.executeAction({ type: "basic", targetId: foe(rb.battle, nx.actorId) }); yes(again.ok, again.error); eq(rb.battle.getInfo().actionNumber, 3); eq(g.b.getInfo().actionNumber, 2, "the original is untouched");
      var done = go({ prep: function (b) { b.setResource("B1", "hp", 100); b.setResource("B2", "hp", 100); b.setResource("A1", "energy", 100); } }); done.e.executeAction({ type: "ultimate" });
      var fs = done.b.getSnapshot(); yes(BS.validateSnapshot(fs, { characterDB: db }).valid, "finished snapshot"); eq(BS.restore(fs, { characterDB: db }).battle.getStatus(), "finished");
    });
    t("25. All previous tests still pass", function () {
      var p = previous || { phase2A: base.DevTests.run(), phase2B: base.DevTests.runBattleState() };
      eq(p.phase2A.failed, 0, "Phase 2A failures"); eq(p.phase2B.failed, 0, "Phase 2B failures"); eq(p.phase2A.total, 25, "Phase 2A test count"); eq(p.phase2B.total, 30, "Phase 2B test count");
    });
    /* ---- extra coverage beyond the required list ---- */
    t("26. Skill cooldowns (extra)", function () {
      var teams = [{ teamId: "A", characters: [{ characterId: "t.cd", instanceId: "A1" }] }, { teamId: "B", characters: [{ characterId: "t.mid", instanceId: "B1" }] }];
      var g = go({ teams: teams, noTurn: true }), outcome = [];
      for (var turn = 0; turn < 4; turn++) {
        var s = g.e.startTurn(); eq(s.actorId, "A1");
        var r = g.e.executeAction({ type: "skill", targetId: "B1" });
        if (r.ok) outcome.push("skill"); else { yes(has(r, "SKILL_ON_COOLDOWN")); yes(g.e.executeAction({ type: "basic", targetId: "B1" }).ok); outcome.push("basic"); }
        eq(g.b.getInfo().currentActorId, null); yes(play(g) === "B1");
      }
      eq(outcome.join(), "skill,basic,basic,skill", "cooldown 2 = unusable for the next 2 of the actor's turns"); eq(g.b.getCharacter("A1").cooldowns.skill, 2);
    });
    t("27. Unsupported / incomplete data and engine-default basic attack (extra)", function () {
      var legacy = base.createCharacterDB({ registries: base.createRegistries(), seed: base.TestData.characters() }); /* Phase 3A: all-placeholder fixture (null multipliers) */
      var r = BS.create({ mode: "test", characterDB: legacy, teams: [{ characters: ["hsr.acheron"] }, { characters: ["hsr.firefly"] }] }); yes(r.ok, r.error);
      var e = EN.attach(r.battle, { characterDB: legacy, rng: fixed(0.99) }).engine; yes(e.start().ok); var me = e.startTurn().actorId, foeId = foe(r.battle, me);
      yes(has(e.executeAction({ type: "skill", targetId: foeId }), "INCOMPLETE_SKILL_DATA"), "null multiplier on a skill"); r.battle.setResource(me, "energy", 100);
      var s0 = snap(r.battle); yes(has(e.executeAction({ type: "ultimate" }), "INCOMPLETE_SKILL_DATA"), "null multiplier on an ultimate"); eq(snap(r.battle), s0, "failed actions spend nothing");
      eq(r.battle.getCharacter(me).currentSP, 2); eq(r.battle.getCharacter(me).currentEnergy, 100);
      var b = e.executeAction({ type: "basic", targetId: foeId }); yes(b.ok, b.error); eq(b.multiplierSource, "engine_default"); eq(b.hits[0].damage, 50, "100 ATK × 1.0 × 100/200"); eq(b.skippedEffects.length, 0);
      var s2 = e.startTurn(); yes(s2.ok); var u = e.executeAction({ type: "skill", targetId: foe(r.battle, s2.actorId) }); yes(has(u, "UNSUPPORTED_TARGET_TYPE") || has(u, "INCOMPLETE_SKILL_DATA"), "second actor's placeholder skill is not executable");
      var other = EN.attach(mk(), { characterDB: db, basicAttackMultiplier: 2, rng: fixed(0.99) }); yes(other.ok); eq(other.engine.getInfo().basicAttackMultiplier, 2);
    });
    t("28. Seeded RNG reproducibility (extra)", function () {
      var a = EN.createSeededRng(7).rng, b = EN.createSeededRng(7).rng, c = EN.createSeededRng("seed-x").rng, d = EN.createSeededRng(8).rng, sa = [], sb = [], sd = [], i;
      for (i = 0; i < 6; i++) { sa.push(a()); sb.push(b()); sd.push(d()); } eq(sa.join(), sb.join()); yes(sa.join() !== sd.join()); yes(sa.every(function (v) { return v >= 0 && v < 1; })); yes(c() < 1);
      yes(has(EN.createSeededRng(NaN), "BAD_SEED")); yes(has(EN.createSeededRng(""), "BAD_SEED")); yes(has(EN.createSeededRng(null), "BAD_SEED"));
      function run(seed) {
        var g = go({ matchId: "det", now: function () { return 5; }, noTurn: true, rng: EN.createSeededRng(seed).rng, prep: function (bt) { ["A1", "A2", "B1", "B2"].forEach(function (id) { bt.setCurrentStat(id, "critRate", 50); }); } });
        for (var k = 0; k < 8; k++) play(g); return snap(g.b);
      }
      eq(run(11), run(11), "same seed → identical battle"); yes(run(11) !== run(12), "different seed → different crits");
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 2C diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAllTests() {
    var a = base.DevTests.run(), b = base.DevTests.runBattleState(), c = runBattleEngineTests({ phase2A: a, phase2B: b });
    return { passed: a.passed + b.passed + c.passed, failed: a.failed + b.failed + c.failed, total: a.total + b.total + c.total, phase2A: a, phase2B: b, phase2C: c };
  }

  /* ============================== 9. NAMESPACE EXPORT ==============================
     The namespace is frozen, so it is re-published as a new frozen object carrying every existing member
     unchanged plus BattleEngine and the extended DevTests (run / runBattleState keep their Phase 2A/2B meaning). */
  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "2D.1";
  ns.BattleEngine = BattleEngine;
  ns.DevTests = Object.freeze({ run: base.DevTests.run, runBattleState: base.DevTests.runBattleState, runBattleEngine: function () { return runBattleEngineTests(null); }, runAll: runAllTests });
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: leave the earlier phases untouched */ }
})(window);
