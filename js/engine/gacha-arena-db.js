
/* =====================================================================================
   GACHA ARENA — PHASE 2A: CHARACTER DATABASE FOUNDATION
   -------------------------------------------------------------------------------------
   Namespace : window.GachaArena   (the ONLY global added by this script)
   Scope     : data architecture only. NO Battle State, NO Battle Engine, NO damage maths,
               NO timeline, NO combat UI, NO Ban & Pick, NO PvP/PvE (those are Phase 2B/2C).
   Isolation : never reads or writes the Original Game's character data (#characters-data,
               G, O, AyC_* globals), never touches the DOM, Firebase, or AyCNav.
   Sections  : 1 Utilities · 2 Schema constants · 3 Registries (games / elements / effects /
               unique mechanics) · 4 Validator · 5 Character DB factory + API ·
               6 Test data (PLACEHOLDER) · 7 Dev diagnostics · 8 Namespace export
   Units     : critRate / critDmg are stored in PERCENT points (5 = 5 %, 150 = 150 %).
               How critDmg is applied (bonus vs total multiplier) is a Phase 2B decision.
   Nothing here runs automatically except registering the (lazy) seed data container.
   Seed data is validated on the first read/register call, not at page load.
   ===================================================================================== */
(function (root) {
  "use strict";
  if (root.GachaArena) return; /* guard against double inclusion */

  /* ============================== 1. UTILITIES ============================== */
  var hasOwn = Object.prototype.hasOwnProperty;
  /* NB: not an object literal — `{"__proto__":1}` would not create an own key and the guard would silently never match */
  function isForbiddenKey(k) { return k === "__proto__" || k === "constructor" || k === "prototype"; }
  var MAX_DEPTH = 12;

  function isPlainObject(v) {
    if (v === null || typeof v !== "object") return false;
    var p = Object.getPrototypeOf(v);
    return p === Object.prototype || p === null;
  }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }

  /* Data-only deep clone. Validated data never contains functions/classes, but the clone
     still drops anything unexpected and never copies prototype-polluting keys. */
  function deepClone(v) {
    if (Array.isArray(v)) { var a = []; for (var i = 0; i < v.length; i++) a.push(deepClone(v[i])); return a; }
    if (isPlainObject(v)) {
      var o = {}, k;
      for (k in v) if (hasOwn.call(v, k) && !isForbiddenKey(k)) o[k] = deepClone(v[k]);
      return o;
    }
    if (typeof v === "function" || typeof v === "symbol") return null;
    return v;
  }
  function deepFreeze(v) {
    if (v && typeof v === "object" && !Object.isFrozen(v)) {
      Object.freeze(v);
      Object.keys(v).forEach(function (k) { deepFreeze(v[k]); });
    }
    return v;
  }

  /* Rejects anything that is not plain JSON-like data (functions = "no executable code in
     character data", class instances, NaN/Infinity, prototype keys, absurd depth/cycles). */
  function scanPlainData(value, path, out, stack, depth) {
    var t = typeof value;
    if (value === null || t === "string" || t === "boolean" || t === "undefined") return;
    if (t === "number") { if (!isFinite(value)) out.push({ field: path, message: "non-finite number (NaN/Infinity) is not allowed" }); return; }
    if (t === "function" || t === "symbol" || t === "bigint") { out.push({ field: path, message: t + " values are not allowed in character data (data only, no executable code)" }); return; }
    if (depth > MAX_DEPTH) { out.push({ field: path, message: "nesting deeper than " + MAX_DEPTH + " levels" }); return; }
    if (stack.indexOf(value) !== -1) { out.push({ field: path, message: "circular reference" }); return; }
    var isArr = Array.isArray(value);
    if (!isArr && !isPlainObject(value)) { out.push({ field: path, message: "only plain objects/arrays are allowed (found a class instance or built-in object)" }); return; }
    stack.push(value);
    if (isArr) {
      for (var i = 0; i < value.length; i++) scanPlainData(value[i], path + "[" + i + "]", out, stack, depth + 1);
    } else {
      Object.keys(value).forEach(function (k) {
        if (isForbiddenKey(k)) { out.push({ field: path ? path + "." + k : k, message: "key '" + k + "' is not allowed" }); return; }
        scanPlainData(value[k], path ? path + "." + k : k, out, stack, depth + 1);
      });
    }
    stack.pop();
  }

  var NON_WORD = (function () { try { return new RegExp("[^\\p{L}\\p{N}]+", "gu"); } catch (e) { return /[^a-z0-9]+/g; } })();
  function normText(s) {
    s = String(s == null ? "" : s);
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) { /* old engines */ }
    return s.toLowerCase().replace(NON_WORD, " ").replace(/\s+/g, " ").trim();
  }

  function mkIssue(level, charId, field, code, message) {
    return { level: level, characterId: charId, field: field, code: code, message: message,
             text: "[" + charId + "] " + field + ": " + message };
  }

  /* ============================== 2. SCHEMA CONSTANTS ============================== */
  var SCHEMA_VERSION = 1;
  var ROLES = ["main_dps", "sub_dps", "support", "tank", "healer", "controller", "breaker"];
  var SKILL_TYPES = ["basic", "skill", "ultimate", "passive", "unique"]; /* Basic Attack / Skill / Ultimate / Passive / Unique Mechanic */
  var TARGET_TYPES = ["single_enemy", "all_enemies", "blast", "bounce", "random_enemy",
                      "single_ally", "all_allies", "dead_ally", "self", "all_units", "none"];
  var STACK_MODES = ["none", "refresh", "stack", "replace", "independent"];
  var DATA_STATUS = ["placeholder", "unverified", "verified"];
  var ENERGY_MODES = ["standard", "none", "custom"];
  var IMAGE_KINDS = ["portrait", "combat", "icon"];
  var ID_RE = /^[a-z0-9][a-z0-9_.:\-]{1,63}$/;          /* character id: e.g. "hsr.acheron" */
  var KEY_RE = /^[a-z][a-z0-9_]{1,47}$/;                /* registry keys (game / effect / mechanic / element) */
  var SUB_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,63}$/; /* skill / effect / mechanic ids (local to a character) */
  var TOP_FIELDS = ["id", "name", "gameId", "gameName", "rarity", "element", "primaryRole", "roleTags", "description",
                    "aliases", "images", "baseStats", "energy", "skills", "uniqueMechanics", "dataStatus", "sourceNote", "metadata"];
  var STAT_FIELDS = ["hp", "atk", "def", "spd", "critRate", "critDmg", "critRateCap"];
  /* CRIT mặc định dùng chung cho MỌI nhân vật (hiện tại và thêm sau): chỉ cần sửa ở đây. critDmg là phần CỘNG THÊM (100 = đòn chí mạng x2). */
  var BASE_CRIT = Object.freeze({ critRate: 50, critDmg: 100 });
  var DEFAULTS = Object.freeze({ critRate: BASE_CRIT.critRate, critDmg: BASE_CRIT.critDmg, critRateCap: 100, dataStatus: "unverified" });

  /* Neutral fallback artwork (inline SVG data URI) — used when an image is missing. */
  var FALLBACK_IMAGE = "data:image/svg+xml;utf8," + encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'><rect width='120' height='120' fill='#1b1f2e'/>" +
    "<circle cx='60' cy='46' r='20' fill='#3a4160'/><path d='M20 112c0-26 18-40 40-40s40 14 40 40z' fill='#3a4160'/></svg>");

  /* ============================== 3. REGISTRIES ============================== */
  /* Small generic key → definition registry. Definitions are shallow-frozen; they may contain
     functions (developer code) but NEVER come from character data. */
  function createRegistry(label) {
    var map = new Map();
    return Object.freeze({
      label: label,
      register: function (key, def) {
        if (typeof key !== "string" || !KEY_RE.test(key)) return { ok: false, error: label + " key must match " + KEY_RE };
        if (map.has(key)) return { ok: false, error: label + " '" + key + "' is already registered" };
        if (def != null && !isPlainObject(def)) return { ok: false, error: label + " definition must be a plain object" };
        map.set(key, Object.freeze(Object.assign({ key: key }, def || {})));
        return { ok: true };
      },
      has: function (key) { return map.has(key); },
      get: function (key) { return map.get(key) || null; },
      ids: function () { return Array.from(map.keys()); },
      list: function () { return Array.from(map.values()); },
      size: function () { return map.size; }
    });
  }

  /* --- Unique-mechanic registry: the extension point for per-character mechanics ---
     A handler descriptor is { label, validateConfig(config) -> string[], describe(config) -> string, hooks }.
     `hooks` is RESERVED for Phase 2B/2C; Phase 2A stores but never calls it. Character data only
     references a handler by type string — it can never carry code. */
  function createMechanicRegistry() {
    var base = createRegistry("unique mechanic type");
    var SAFE_NOOP = Object.freeze({ key: null, label: "Unregistered mechanic (safe no-op)", registered: false, hooks: Object.freeze({}),
      validateConfig: function () { return []; }, describe: function () { return "unregistered mechanic"; } });
    return Object.freeze({
      label: base.label,
      register: function (key, def) {
        def = def || {};
        if (!isPlainObject(def)) return { ok: false, error: "handler must be a plain object" };
        if (def.validateConfig != null && typeof def.validateConfig !== "function") return { ok: false, error: "validateConfig must be a function" };
        if (def.describe != null && typeof def.describe !== "function") return { ok: false, error: "describe must be a function" };
        if (def.hooks != null) {
          if (!isPlainObject(def.hooks)) return { ok: false, error: "hooks must be a plain object" };
          for (var h in def.hooks) if (hasOwn.call(def.hooks, h) && typeof def.hooks[h] !== "function") return { ok: false, error: "hook '" + h + "' must be a function" };
        }
        return base.register(key, {
          label: def.label || key, registered: true,
          validateConfig: def.validateConfig || function () { return []; },
          describe: def.describe || function () { return def.label || key; },
          hooks: Object.freeze(Object.assign({}, def.hooks || {}))
        });
      },
      has: base.has, get: base.get, ids: base.ids, list: base.list, size: base.size,
      /* never returns null and never throws: unknown types resolve to a harmless no-op handler */
      resolve: function (key) { return base.get(key) || SAFE_NOOP; }
    });
  }

  function posInt(c, k, errs) { if (c[k] != null && !(isInt(c[k]) && c[k] > 0)) errs.push("config." + k + " must be a positive integer"); }
  function seedMechanics(reg) {
    /* Generic ARCHETYPES (not per-character code). Characters pick one and describe it in `config`. */
    reg.register("stacking_counter", { label: "Stacking counter (e.g. stacks that feed an Ultimate)",
      validateConfig: function (c) { var e = []; posInt(c, "maxStacks", e); if (c.resource != null && !isStr(c.resource)) e.push("config.resource must be a non-empty string"); return e; } });
    reg.register("alternate_state", { label: "Alternate state / transformation",
      validateConfig: function (c) { var e = []; if (c.states != null && !(Array.isArray(c.states) && c.states.length >= 2 && c.states.every(isStr))) e.push("config.states must be an array of 2+ non-empty strings"); return e; } });
    reg.register("summon_companion", { label: "Persistent summon / companion unit",
      validateConfig: function (c) { var e = []; posInt(c, "maxSummons", e); return e; } });
    reg.register("enhanced_action", { label: "Enhanced action with different costs",
      validateConfig: function (c) { var e = []; if (c.enhancedSpCost != null && !(isInt(c.enhancedSpCost) && c.enhancedSpCost >= 0)) e.push("config.enhancedSpCost must be an integer >= 0"); return e; } });
    reg.register("damage_redistribution", { label: "Damage redistribution / team protection",
      validateConfig: function (c) { var e = []; if (c.shareRatio != null && !(isNum(c.shareRatio) && c.shareRatio >= 0 && c.shareRatio <= 1)) e.push("config.shareRatio must be a number between 0 and 1"); return e; } });
    reg.register("custom", { label: "Custom (no schema)" });
  }

  function seedEffects(reg) {
    ["damage", "heal", "buff", "debuff", "shield", "energy_mod", "sp_mod", "advance_forward", "action_delay",
     "summon", "transform", "follow_up_attack", "counter", "revive", "custom"].forEach(function (t) {
      reg.register(t, { label: t.replace(/_/g, " ") });
    });
  }
  function seedGames(reg) {
    [["hsr", "Honkai: Star Rail"], ["genshin", "Genshin Impact"], ["wuwa", "Wuthering Waves"],
     ["jjk", "Jujutsu Kaisen"], ["pgr", "Punishing: Gray Raven"], ["reverse1999", "Reverse: 1999"], ["original", "Original"]].forEach(function (g) { reg.register(g[0], { name: g[1] }); });
  }
  function seedElements(reg) {
    /* Not exhaustive on purpose: unknown elements only produce a warning. Extend via Elements.register(). */
    ["physical", "fire", "ice", "lightning", "wind", "quantum", "imaginary",                 /* HSR */
     "pyro", "hydro", "anemo", "electro", "dendro", "cryo", "geo",                           /* Genshin */
     "glacio", "fusion", "aero", "spectro", "havoc",                                         /* WuWa */
     "plant", "star", "mineral", "beast", "spirit", "intellect", "arcane"                    /* Reverse: 1999 */
    ].forEach(function (e) { reg.register(e, {}); });
  }

  function createRegistries() {
    var r = { games: createRegistry("game"), elements: createRegistry("element"),
              effects: createRegistry("effect type"), mechanics: createMechanicRegistry() };
    seedGames(r.games); seedElements(r.elements); seedEffects(r.effects); seedMechanics(r.mechanics);
    return Object.freeze(r);
  }

  /* ============================== 4. VALIDATOR ============================== */
  function createValidator(reg) {

    function checkImageUrl(u) {
      if (typeof u !== "string" || !u.trim()) return "must be a non-empty string";
      if (u.length > 200000) return "is too long";
      var m = /^([a-z][a-z0-9+.\-]*):/i.exec(u.trim());
      if (m) {
        var sch = m[1].toLowerCase();
        if (sch === "http" || sch === "https") return u.length > 2048 ? "URL is too long" : null;
        if (sch === "data") return /^data:image\/(png|jpe?g|webp|gif|svg\+xml)[;,]/i.test(u.trim()) ? null : "data: URLs must be raster/SVG images";
        return "URL scheme '" + sch + ":' is not allowed";
      }
      return u.length > 2048 ? "path is too long" : null; /* relative path, same convention as ./anime-avatars.json */
    }

    function checkConditions(list, path, push) {
      if (list == null) return;
      if (!Array.isArray(list)) { push("error", path, "BAD_CONDITIONS", "must be an array of { type, params? } objects"); return; }
      list.forEach(function (c, i) {
        var p = path + "[" + i + "]";
        if (!isPlainObject(c) || !isStr(c.type)) { push("error", p, "BAD_CONDITION", "must be an object with a non-empty string 'type'"); return; }
        if (c.params != null && !isPlainObject(c.params)) push("error", p + ".params", "BAD_CONDITION", "params must be a plain object");
      });
    }

    function checkValue(v, path, push) {
      if (v == null || isNum(v)) return;
      if (!isPlainObject(v)) { push("error", path, "BAD_VALUE", "must be a number, an object, or null"); return; }
      if (v.amount != null && !isNum(v.amount)) push("error", path + ".amount", "BAD_VALUE", "must be a finite number");
      if (v.kind != null && v.kind !== "flat" && v.kind !== "percent") push("error", path + ".kind", "BAD_VALUE", "must be 'flat' or 'percent'");
      if (v.scaling != null) {
        if (!isPlainObject(v.scaling) || !isStr(v.scaling.stat) || !isNum(v.scaling.ratio)) push("error", path + ".scaling", "BAD_VALUE", "must be { stat: string, ratio: number }");
      }
    }

    function checkEffects(list, path, push) {
      if (list == null) return;
      if (!Array.isArray(list)) { push("error", path, "BAD_EFFECTS", "must be an array"); return; }
      var seen = {};
      list.forEach(function (e, i) {
        var p = path + "[" + i + "]";
        if (!isPlainObject(e)) { push("error", p, "BAD_EFFECT", "must be an object"); return; }
        if (!isStr(e.id) || !SUB_ID_RE.test(e.id)) push("error", p + ".id", "BAD_EFFECT_ID", "required, letters/digits/_.:- only");
        else if (seen[e.id]) push("error", p + ".id", "DUP_EFFECT_ID", "duplicate effect id '" + e.id + "' within this skill");
        else seen[e.id] = 1;
        if (!isStr(e.type)) push("error", p + ".type", "BAD_EFFECT_TYPE", "required non-empty string");
        else if (!reg.effects.has(e.type)) push("warning", p + ".type", "UNKNOWN_EFFECT_TYPE", "effect type '" + e.type + "' is not registered (kept, but the Battle Engine will treat it as a no-op)");
        checkValue(e.value, p + ".value", push);
        if (e.duration != null && e.duration !== "permanent" && !(isInt(e.duration) && e.duration >= 0)) push("error", p + ".duration", "BAD_DURATION", "must be null, 'permanent' or an integer >= 0");
        if (e.target != null && TARGET_TYPES.indexOf(e.target) === -1) push("error", p + ".target", "BAD_TARGET", "unknown target '" + e.target + "' (allowed: " + TARGET_TYPES.join(", ") + ")");
        if (e.stack != null) {
          if (!isPlainObject(e.stack)) push("error", p + ".stack", "BAD_STACK", "must be { mode, max? }");
          else {
            if (e.stack.mode != null && STACK_MODES.indexOf(e.stack.mode) === -1) push("error", p + ".stack.mode", "BAD_STACK", "must be one of " + STACK_MODES.join(", "));
            if (e.stack.max != null && !(isInt(e.stack.max) && e.stack.max >= 1)) push("error", p + ".stack.max", "BAD_STACK", "must be an integer >= 1");
          }
        }
        checkConditions(e.conditions, p + ".conditions", push);
        if (e.config != null && !isPlainObject(e.config)) push("error", p + ".config", "BAD_EFFECT_CONFIG", "must be a plain object");
      });
    }

    function checkSkills(list, ch, mechIds, energyMax, push) {
      if (list == null) return;
      if (!Array.isArray(list)) { push("error", "skills", "BAD_SKILLS", "must be an array"); return; }
      var seen = {};
      list.forEach(function (s, i) {
        var p = "skills[" + i + "]";
        if (!isPlainObject(s)) { push("error", p, "BAD_SKILL", "must be an object"); return; }
        if (!isStr(s.id) || !SUB_ID_RE.test(s.id)) push("error", p + ".id", "BAD_SKILL_ID", "required, letters/digits/_.:- only");
        else if (seen[s.id]) push("error", p + ".id", "DUP_SKILL_ID", "duplicate skill id '" + s.id + "'");
        else seen[s.id] = 1;
        if (!isStr(s.name)) push("error", p + ".name", "BAD_SKILL", "required non-empty string");
        if (SKILL_TYPES.indexOf(s.type) === -1) push("error", p + ".type", "BAD_SKILL_TYPE", "must be one of " + SKILL_TYPES.join(", "));
        if (s.description != null && typeof s.description !== "string") push("error", p + ".description", "BAD_SKILL", "must be a string");
        if (s.targetType != null && TARGET_TYPES.indexOf(s.targetType) === -1) push("error", p + ".targetType", "BAD_TARGET", "unknown targetType '" + s.targetType + "'");
        if (s.spCost != null && !(isNum(s.spCost) && s.spCost >= 0)) push("error", p + ".spCost", "BAD_COST", "must be a number >= 0");
        if (s.energyCost != null) {
          if (!(isNum(s.energyCost) && s.energyCost >= 0)) push("error", p + ".energyCost", "BAD_COST", "must be a number >= 0");
          else if (energyMax != null && s.energyCost > energyMax) push("error", p + ".energyCost", "COST_EXCEEDS_MAX", "energyCost " + s.energyCost + " exceeds energy.max " + energyMax);
        }
        if (s.cooldown != null && !(isInt(s.cooldown) && s.cooldown >= 0)) push("error", p + ".cooldown", "BAD_COOLDOWN", "must be an integer >= 0");
        if (s.type === "passive" && (s.spCost || s.energyCost)) push("warning", p, "PASSIVE_COST", "passive skills normally have no spCost/energyCost");
        if (s.type === "passive" && s.targetType != null && s.targetType !== "none" && s.targetType !== "self" && s.targetType !== "all_allies") push("warning", p + ".targetType", "PASSIVE_TARGET", "passive skills normally use targetType 'none', 'self' or 'all_allies'");
        checkEffects(s.effects, p + ".effects", push);
        checkConditions(s.conditions, p + ".conditions", push);
        if (s.metadata != null && !isPlainObject(s.metadata)) push("error", p + ".metadata", "BAD_METADATA", "must be a plain object");
        if (s.mechanicRef != null) {
          if (!isStr(s.mechanicRef)) push("error", p + ".mechanicRef", "BAD_MECHANIC_REF", "must be a string");
          else if (!mechIds[s.mechanicRef]) push("error", p + ".mechanicRef", "BAD_MECHANIC_REF", "no uniqueMechanics entry with id '" + s.mechanicRef + "' on this character");
        }
      });
    }

    function checkMechanics(list, push, mechIds) {
      if (list == null) return;
      if (!Array.isArray(list)) { push("error", "uniqueMechanics", "BAD_MECHANICS", "must be an array of { id, type, config }"); return; }
      list.forEach(function (m, i) {
        var p = "uniqueMechanics[" + i + "]";
        if (!isPlainObject(m)) { push("error", p, "BAD_MECHANIC", "must be an object { id, type, config }"); return; }
        if (!isStr(m.id) || !SUB_ID_RE.test(m.id)) push("error", p + ".id", "BAD_MECHANIC_ID", "required, letters/digits/_.:- only");
        else if (mechIds[m.id]) push("error", p + ".id", "DUP_MECHANIC_ID", "duplicate mechanic id '" + m.id + "'");
        else mechIds[m.id] = 1;
        if (m.config != null && !isPlainObject(m.config)) { push("error", p + ".config", "BAD_MECHANIC_CONFIG", "must be a plain object"); return; }
        if (!isStr(m.type)) { push("error", p + ".type", "BAD_MECHANIC", "required non-empty string"); return; }
        if (!reg.mechanics.has(m.type)) {
          push("warning", p + ".type", "UNKNOWN_MECHANIC_TYPE", "mechanic type '" + m.type + "' is not registered (kept as inert data; it will do nothing until a handler is registered)");
          return;
        }
        try {
          var problems = reg.mechanics.get(m.type).validateConfig(deepClone(m.config || {}));
          (Array.isArray(problems) ? problems : []).forEach(function (msg) { push("error", p, "BAD_MECHANIC_CONFIG", String(msg)); });
        } catch (ex) { push("error", p, "MECHANIC_VALIDATOR_FAILED", "handler for '" + m.type + "' threw: " + (ex && ex.message)); }
      });
    }

    /* validate(raw, { hasId?: fn(id)->bool }) → { valid, errors[], warnings[], infos[], normalized|null } */
    function validate(raw, opts) {
      opts = opts || {};
      var issues = [];
      var id = (raw && typeof raw === "object" && typeof raw.id === "string" && raw.id) ? raw.id : "(no id)";
      function push(level, field, code, msg) { issues.push(mkIssue(level, id, field, code, msg)); }
      function finish(normalized) {
        var errors = issues.filter(function (x) { return x.level === "error"; });
        return { valid: errors.length === 0, errors: errors,
                 warnings: issues.filter(function (x) { return x.level === "warning"; }),
                 infos: issues.filter(function (x) { return x.level === "info"; }),
                 normalized: errors.length === 0 ? normalized : null };
      }

      if (!isPlainObject(raw)) { push("error", "(entry)", "NOT_OBJECT", "character entry must be a plain object"); return finish(null); }
      var bad = [];
      scanPlainData(raw, "", bad, [], 0);
      if (bad.length) { bad.forEach(function (b) { push("error", b.field || "(entry)", "UNSAFE_DATA", b.message); }); return finish(null); }

      /* ---- identity ---- */
      if (!isStr(raw.id) || !ID_RE.test(raw.id)) push("error", "id", "BAD_ID", "required; lowercase letters/digits and _ . : - only, 2–64 chars (e.g. 'hsr.acheron')");
      else if (opts.hasId && opts.hasId(raw.id)) push("error", "id", "DUPLICATE_ID", "a character with id '" + raw.id + "' already exists");
      if (!isStr(raw.name)) push("error", "name", "BAD_NAME", "required non-empty string");
      var game = null;
      if (!isStr(raw.gameId)) push("error", "gameId", "BAD_GAME", "required non-empty string");
      else if (!reg.games.has(raw.gameId)) push("error", "gameId", "UNKNOWN_GAME", "game '" + raw.gameId + "' is not registered (supported: " + reg.games.ids().join(", ") + ")");
      else game = reg.games.get(raw.gameId);
      var gameName = raw.gameName;
      if (gameName == null) { if (game) { gameName = game.name || game.key; push("info", "gameName", "DEFAULT_APPLIED", "taken from the game registry: '" + gameName + "'"); } }
      else if (!isStr(gameName)) push("error", "gameName", "BAD_GAME_NAME", "must be a non-empty string");
      var rarity = raw.rarity == null ? null : raw.rarity;
      if (rarity !== null && !((isInt(rarity) && rarity >= 1 && rarity <= 6) || (typeof rarity === "string" && rarity.trim() && rarity.length <= 16)))
        push("error", "rarity", "BAD_RARITY", "must be null, an integer 1–6, or a short label string");
      if (!isStr(raw.element) || !KEY_RE.test(raw.element)) push("error", "element", "BAD_ELEMENT", "required lowercase key (e.g. 'lightning')");
      else if (!reg.elements.has(raw.element)) push("warning", "element", "UNKNOWN_ELEMENT", "element '" + raw.element + "' is not registered (kept as-is)");
      if (ROLES.indexOf(raw.primaryRole) === -1) push("error", "primaryRole", "BAD_ROLE", "must be one of " + ROLES.join(", "));
      var roleTags = raw.roleTags == null ? [] : raw.roleTags;
      if (!Array.isArray(roleTags)) { push("error", "roleTags", "BAD_ROLE", "must be an array of roles"); roleTags = []; }
      else roleTags.forEach(function (r, i) {
        if (ROLES.indexOf(r) === -1) push("error", "roleTags[" + i + "]", "BAD_ROLE", "'" + r + "' is not a valid role (allowed: " + ROLES.join(", ") + ")");
        else if (r === raw.primaryRole) push("warning", "roleTags[" + i + "]", "REDUNDANT_ROLE", "duplicates primaryRole");
        else if (roleTags.indexOf(r) !== i) push("warning", "roleTags[" + i + "]", "REDUNDANT_ROLE", "duplicate tag '" + r + "'");
      });
      if (raw.description != null && typeof raw.description !== "string") push("error", "description", "BAD_DESCRIPTION", "must be a string");
      var aliases = raw.aliases == null ? [] : raw.aliases;
      if (!Array.isArray(aliases) || !aliases.every(isStr)) { push("error", "aliases", "BAD_ALIASES", "must be an array of non-empty strings"); aliases = []; }
      var dataStatus = raw.dataStatus == null ? DEFAULTS.dataStatus : raw.dataStatus;
      if (DATA_STATUS.indexOf(dataStatus) === -1) push("error", "dataStatus", "BAD_DATA_STATUS", "must be one of " + DATA_STATUS.join(", "));
      if (raw.sourceNote != null && typeof raw.sourceNote !== "string") push("error", "sourceNote", "BAD_SOURCE_NOTE", "must be a string");
      if (raw.metadata != null && !isPlainObject(raw.metadata)) push("error", "metadata", "BAD_METADATA", "must be a plain object");
      Object.keys(raw).forEach(function (k) { if (TOP_FIELDS.indexOf(k) === -1) push("warning", k, "UNKNOWN_FIELD", "unrecognised field (typo?) — it is kept but ignored by the schema"); });

      /* ---- images (all optional; missing ones fall back at read time) ---- */
      var images = { portrait: null, combat: null, icon: null, extra: [] };
      if (raw.images != null) {
        if (!isPlainObject(raw.images)) push("error", "images", "BAD_IMAGES", "must be an object { portrait?, combat?, icon?, extra? }");
        else {
          IMAGE_KINDS.forEach(function (k) {
            if (raw.images[k] == null) return;
            var why = checkImageUrl(raw.images[k]);
            if (why) push("error", "images." + k, "BAD_IMAGE", why); else images[k] = raw.images[k];
          });
          if (raw.images.extra != null) {
            if (!Array.isArray(raw.images.extra) || raw.images.extra.length > 20) push("error", "images.extra", "BAD_IMAGE", "must be an array of at most 20 image paths");
            else raw.images.extra.forEach(function (u, i) { var why = checkImageUrl(u); if (why) push("error", "images.extra[" + i + "]", "BAD_IMAGE", why); else images.extra.push(u); });
          }
          Object.keys(raw.images).forEach(function (k) { if (IMAGE_KINDS.indexOf(k) === -1 && k !== "extra") push("warning", "images." + k, "UNKNOWN_FIELD", "unrecognised image slot"); });
        }
      }

      /* ---- base stats (never invented: the four core stats are required) ---- */
      var stats = {};
      var bs = raw.baseStats;
      if (!isPlainObject(bs)) push("error", "baseStats", "BAD_STATS", "required object { hp, atk, def, spd, critRate?, critDmg? }");
      else {
        [["hp", 1], ["spd", 1], ["atk", 0], ["def", 0]].forEach(function (pair) {
          var k = pair[0], min = pair[1], v = bs[k];
          if (!isNum(v)) push("error", "baseStats." + k, "BAD_STAT", "required finite number");
          else if (min === 1 ? v <= 0 : v < 0) push("error", "baseStats." + k, "BAD_STAT", "must be " + (min === 1 ? "> 0" : ">= 0") + " (got " + v + ")");
          else stats[k] = v;
        });
        var cap = DEFAULTS.critRateCap;
        if (bs.critRateCap != null) { if (isNum(bs.critRateCap) && bs.critRateCap > 0) cap = bs.critRateCap; else push("error", "baseStats.critRateCap", "BAD_STAT", "must be a number > 0 (default " + DEFAULTS.critRateCap + ")"); }
        stats.critRateCap = cap;
        if (bs.critRate == null) { stats.critRate = DEFAULTS.critRate; push("info", "baseStats.critRate", "DEFAULT_APPLIED", "missing → default " + DEFAULTS.critRate + " (%)"); }
        else if (!isNum(bs.critRate) || bs.critRate < 0 || bs.critRate > cap) push("error", "baseStats.critRate", "BAD_STAT", "must be a number between 0 and " + cap + " (critRateCap), got " + bs.critRate);
        else stats.critRate = bs.critRate;
        if (bs.critDmg == null) { stats.critDmg = DEFAULTS.critDmg; push("info", "baseStats.critDmg", "DEFAULT_APPLIED", "missing → default " + DEFAULTS.critDmg + " (%)"); }
        else if (!isNum(bs.critDmg) || bs.critDmg < 0) push("error", "baseStats.critDmg", "BAD_STAT", "must be a number >= 0 (values above 100 are allowed), got " + bs.critDmg);
        else stats.critDmg = bs.critDmg;
        Object.keys(bs).forEach(function (k) { if (STAT_FIELDS.indexOf(k) === -1) push("warning", "baseStats." + k, "UNKNOWN_FIELD", "unrecognised stat (energy is configured under 'energy', never as a stat)"); });
      }

      /* ---- energy (a resource — deliberately separate from SPD) ---- */
      var energy = { mode: "standard" }, energyMax = null;
      var en = raw.energy;
      if (!isPlainObject(en)) push("error", "energy", "BAD_ENERGY", "required object { start, max, ultCost } (or { mode: 'none' | 'custom' })");
      else {
        var mode = en.mode == null ? "standard" : en.mode;
        if (ENERGY_MODES.indexOf(mode) === -1) push("error", "energy.mode", "BAD_ENERGY", "must be one of " + ENERGY_MODES.join(", "));
        else {
          energy.mode = mode;
          var strict = mode === "standard";
          [["start", 0], ["max", 1], ["ultCost", 1]].forEach(function (pair) {
            var k = pair[0], min = pair[1], v = en[k];
            if (v == null) { if (strict) push("error", "energy." + k, "BAD_ENERGY", "required for standard energy"); return; }
            if (!isNum(v) || v < min || (min === 1 && v <= 0)) push("error", "energy." + k, "BAD_ENERGY", "must be a number " + (min === 1 ? "> 0" : ">= 0") + " (got " + v + ")");
            else energy[k] = v;
          });
          if (energy.max != null) { energyMax = energy.max;
            if (energy.start != null && energy.start > energy.max) push("error", "energy.start", "BAD_ENERGY", "start (" + energy.start + ") exceeds max (" + energy.max + ")");
            if (energy.ultCost != null && energy.ultCost > energy.max) push("error", "energy.ultCost", "BAD_ENERGY", "ultCost (" + energy.ultCost + ") exceeds max (" + energy.max + ")");
          }
          if (en.config != null) { if (isPlainObject(en.config)) energy.config = en.config; else push("error", "energy.config", "BAD_ENERGY", "must be a plain object"); }
          Object.keys(en).forEach(function (k) { if (["mode", "start", "max", "ultCost", "config"].indexOf(k) === -1) push("warning", "energy." + k, "UNKNOWN_FIELD", "unrecognised energy field (put custom rules in energy.config)"); });
        }
      }

      /* ---- unique mechanics, then skills (skills may reference mechanics) ---- */
      var mechIds = {};
      checkMechanics(raw.uniqueMechanics, push, mechIds);
      checkSkills(raw.skills, raw, mechIds, energyMax, push);

      if (issues.some(function (x) { return x.level === "error"; })) return finish(null);

      var normalized = {
        id: raw.id, name: raw.name, gameId: raw.gameId, gameName: gameName, rarity: rarity,
        element: raw.element, primaryRole: raw.primaryRole, roleTags: roleTags.slice(),
        description: raw.description || "", aliases: aliases.slice(), images: images,
        baseStats: stats, energy: energy,
        skills: deepClone(raw.skills || []), uniqueMechanics: deepClone(raw.uniqueMechanics || []),
        dataStatus: dataStatus, sourceNote: raw.sourceNote || "", metadata: deepClone(raw.metadata || {}),
        schemaVersion: SCHEMA_VERSION
      };
      return finish(deepClone(normalized));
    }

    return Object.freeze({ validate: validate });
  }

  /* ============================== 5. CHARACTER DB (factory + API) ============================== */
  /* createCharacterDB({ registries?, seed?: entry[] | () => entry[] })
     - Entries are validated ONCE when registered; lookups never re-validate.
     - Stored records are deep-frozen; every API call hands out fresh deep copies. */
  function createCharacterDB(options) {
    options = options || {};
    var reg = options.registries || defaultRegistries;
    var validator = createValidator(reg);
    var byId = new Map(), byGame = new Map(), byRole = new Map(), byElement = new Map();
    var report = { loaded: [], rejected: [], warnings: [] };
    var seedSource = options.seed || null, seeded = !seedSource;

    function addTo(index, key, id) { var l = index.get(key); if (!l) index.set(key, l = []); l.push(id); }
    function copies(ids) { return ids.map(function (i) { return deepClone(byId.get(i)); }); }

    /* options.baseCrit: GÁN (không cộng dồn) chỉ số CRIT gốc lên bản sao của định nghĩa. Buff / passive được tính riêng trong trận. */
    function withBaseCrit(entry) {
      if (!options.baseCrit || !entry || entry.id === "hsr.firefly" || entry.id === "hsr.sparxie" || entry.id === "hsr.yaoguang" || entry.id === "genshin.asmoday" || entry.id === "genshin.istaroth" || entry.id === "genshin.naberius" || !isPlainObject(entry.baseStats)) return entry;
      return Object.assign({}, entry, { baseStats: Object.assign({}, entry.baseStats, options.baseCrit) });
    }

    function tryRegister(entry) {
      var res = validator.validate(withBaseCrit(entry), { hasId: function (i) { return byId.has(i); } });
      var out = { ok: res.valid, id: res.valid ? res.normalized.id : (entry && typeof entry.id === "string" ? entry.id : null),
                  errors: res.errors, warnings: res.warnings, infos: res.infos };
      if (!res.valid) { report.rejected.push({ id: out.id, errors: res.errors.slice(), warnings: res.warnings.slice() }); return out; }
      var rec = deepFreeze(res.normalized);
      byId.set(rec.id, rec);
      addTo(byGame, rec.gameId, rec.id); addTo(byElement, rec.element, rec.id);
      addTo(byRole, rec.primaryRole, rec.id);
      report.loaded.push(rec.id);
      res.warnings.forEach(function (w) { report.warnings.push(w); });
      return out;
    }
    function ensure() { /* lazy seed: runs once, on first read/register — not at page load */
      if (seeded) return; seeded = true;
      var list; try { list = typeof seedSource === "function" ? seedSource() : seedSource; } catch (e) { list = []; report.rejected.push({ id: null, errors: [mkIssue("error", "(seed)", "seed", "SEED_FAILED", String(e && e.message))], warnings: [] }); }
      (Array.isArray(list) ? list : []).forEach(tryRegister);
    }

    var api = {
      /* --- reads (always safe copies) --- */
      getAll: function () { ensure(); return copies(Array.from(byId.keys())).filter(function (c) { return !(c.metadata && c.metadata.hidden); }); },
      get: function (id) { ensure(); var r = byId.get(id); if (!r) return null; var c = deepClone(r), vi = c.metadata && c.metadata.vi;
        if (vi && typeof document !== "undefined" && document.documentElement.lang === "vi") (c.skills || []).forEach(function (k) { if (vi[k.id]) k.description = vi[k.id]; });
        return c; },
      has: function (id) { ensure(); return byId.has(id); },
      count: function () { ensure(); return byId.size; },
      getByGame: function (gameId) { ensure(); return copies(byGame.get(gameId) || []); },
      getByRole: function (role, o) {
        ensure();
        var ids = (byRole.get(role) || []).slice();
        if (!(o && o.primaryOnly)) byId.forEach(function (r, id) { if (r.roleTags.indexOf(role) !== -1 && ids.indexOf(id) === -1) ids.push(id); });
        return copies(ids);
      },
      getByElement: function (element) { ensure(); return copies(byElement.get(element) || []); },
      search: function (query, o) {
        ensure();
        var toks = normText(query).split(" ").filter(Boolean), lim = o && isInt(o.limit) && o.limit > 0 ? o.limit : Infinity;
        if (!toks.length) return [];
        var hits = [];
        byId.forEach(function (r, id) {
          if (hits.length >= lim) return;
          var hay = normText([r.name].concat(r.aliases).join(" "));
          if (toks.every(function (t) { return hay.indexOf(t) !== -1; })) hits.push(id);
        });
        return copies(hits);
      },
      /* Games that the system supports (registry) — or only those that currently have characters. */
      getGameIds: function (o) { ensure(); return (o && o.onlyWithCharacters) ? Array.from(byGame.keys()) : reg.games.ids(); },
      getImage: function (id, kind) {
        ensure(); var r = byId.get(id);
        if (IMAGE_KINDS.indexOf(kind) === -1) kind = "portrait";
        var u = r && r.images[kind];
        return u || (r && r.images.portrait) || FALLBACK_IMAGE; /* missing image never breaks callers */
      },
      /* --- writes --- */
      register: function (entry) { ensure(); return tryRegister(entry); },
      registerMany: function (entries) {
        ensure();
        var list = Array.isArray(entries) ? entries : [], results = list.map(tryRegister);
        return { total: list.length, loaded: results.filter(function (r) { return r.ok; }).length,
                 rejected: results.filter(function (r) { return !r.ok; }).length, results: results };
      },
      /* Dry run against the current DB (duplicate check included). Does NOT add anything. */
      validate: function (entry) {
        ensure();
        var r = validator.validate(withBaseCrit(entry), { hasId: function (i) { return byId.has(i); } });
        return { valid: r.valid, errors: r.errors, warnings: r.warnings, infos: r.infos, normalized: r.normalized };
      },
      getReport: function () { ensure(); return deepClone(report); },
      getSchemaInfo: function () {
        return deepClone({ version: SCHEMA_VERSION, roles: ROLES, skillTypes: SKILL_TYPES, targetTypes: TARGET_TYPES, stackModes: STACK_MODES,
          dataStatus: DATA_STATUS, energyModes: ENERGY_MODES, topLevelFields: TOP_FIELDS, defaults: DEFAULTS,
          games: reg.games.ids(), effectTypes: reg.effects.ids(), mechanicTypes: reg.mechanics.ids(), elements: reg.elements.ids() });
      }
    };
    return Object.freeze(api);
  }

  /* ============================== 6. TEST DATA — PLACEHOLDER ONLY ==============================
     These four entries exist ONLY to exercise the schema. They are NOT official game data.
       • Names / games / elements / roles / rarity are best-effort labels and are marked "placeholder".
       • Every stat is the SAME dummy value (1000 / 100 / 100 / 100) on purpose — no real stats.
       • Skills carry no multipliers (value: null) and mechanics carry no real numbers.
     To replace an entry with verified data: edit it here (or register a verified entry with the same
     content under a new id), set dataStatus to "verified" and fill sourceNote. */
  function placeholderStats() { return { hp: 1000, atk: 100, def: 100, spd: 100 }; }
  function placeholderEnergy() { return { start: 0, max: 100, ultCost: 100 }; }
  function placeholderKit(prefix, effectFor) {
    var note = "Placeholder — not official data.";
    return [
      { id: prefix + ".basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, description: note,
        effects: [{ id: "dmg", type: "damage", value: null, target: "single_enemy", config: { placeholder: true } }] },
      { id: prefix + ".skill", name: "Skill", type: "skill", targetType: effectFor.skillTarget, spCost: 1, description: note,
        effects: effectFor.skillEffects },
      { id: prefix + ".ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, description: note,
        effects: [{ id: "dmg", type: "damage", value: null, target: "all_enemies", config: { placeholder: true } }] },
      { id: prefix + ".passive", name: "Passive", type: "passive", targetType: "none", description: note, effects: [] }
    ];
  }
  var TEST_NOTE = "Test entry for schema verification. Stats, skills and mechanic details are dummy placeholders, not official game data.";
  var TEST_CHARACTERS = [
    { id: "hsr.acheron", name: "Acheron", gameId: "hsr", rarity: 5, element: "lightning", primaryRole: "main_dps",
      description: "Test entry (placeholder).", dataStatus: "placeholder", sourceNote: TEST_NOTE,
      baseStats: Object.assign(placeholderStats(), { critRate: 5, critDmg: 50 }), energy: placeholderEnergy(),
      uniqueMechanics: [{ id: "stacks", type: "stacking_counter", config: { placeholder: true } }],
      skills: placeholderKit("acheron", { skillTarget: "single_enemy", skillEffects: [{ id: "dmg", type: "damage", value: null, target: "single_enemy", config: { placeholder: true } }] })
        .concat([{ id: "acheron.mech", name: "Unique Mechanic", type: "unique", targetType: "none", mechanicRef: "stacks", description: "Placeholder link to the stacking mechanic." }]) },
    { id: "hsr.firefly", name: "Firefly", gameId: "hsr", rarity: 5, element: "fire", primaryRole: "main_dps", roleTags: ["breaker"],
      description: "Test entry (placeholder).", dataStatus: "placeholder", sourceNote: TEST_NOTE,
      baseStats: Object.assign(placeholderStats(), { critRate: 5, critDmg: 50 }), energy: placeholderEnergy(),
      uniqueMechanics: [{ id: "state", type: "alternate_state", config: { placeholder: true } }],
      skills: placeholderKit("firefly", { skillTarget: "self", skillEffects: [{ id: "tf", type: "transform", value: null, target: "self", config: { placeholder: true, mechanicRef: "state" } }] }) },
    { id: "hsr.jing-yuan", name: "Jing Yuan", gameId: "hsr", rarity: 5, element: "lightning", primaryRole: "main_dps",
      description: "Test entry (placeholder).", dataStatus: "placeholder", sourceNote: TEST_NOTE,
      baseStats: Object.assign(placeholderStats(), { critRate: 5, critDmg: 50 }), energy: placeholderEnergy(),
      uniqueMechanics: [{ id: "companion", type: "summon_companion", config: { placeholder: true } }],
      skills: placeholderKit("jingyuan", { skillTarget: "blast", skillEffects: [
        { id: "dmg", type: "damage", value: null, target: "blast", config: { placeholder: true } },
        { id: "summon", type: "summon", value: null, target: "self", config: { placeholder: true, mechanicRef: "companion" } }] }) },
    { id: "wuwa.jinhsi", name: "Jinhsi", gameId: "wuwa", rarity: 5, element: "spectro", primaryRole: "main_dps",
      description: "Test entry (placeholder). No unique mechanics and no explicit crit stats on purpose: exercises defaults.",
      dataStatus: "placeholder", sourceNote: TEST_NOTE,
      baseStats: placeholderStats(), energy: placeholderEnergy(),
      skills: placeholderKit("jinhsi", { skillTarget: "single_enemy", skillEffects: [{ id: "dmg", type: "damage", value: null, target: "single_enemy", config: { placeholder: true } }] }) }
  ];

  /* ============================== 6b. PLAYABLE SEED (Phase 3A) ==============================
     TEST_CHARACTERS above stays the all-placeholder schema fixture used by the Phase 2A tests and exposed as TestData.characters().
     The SHARED database is seeded from SEED_CHARACTERS instead: Acheron is replaced by her complete playable kit (Phase 3A),
     while Firefly, Jing Yuan and Jinhsi are replaced by their complete playable kits in later phases (3B, 3C, 3D) — see below. */
  var ACHERON_PLAYABLE =
    /* Phase 3A: Acheron is the first PLAYABLE reference character (original Gacha Arena balance, Acheron-inspired).
       Everything the Skill System needs is plain data: the `stacks` mechanic holds the resource constants, the passive's
       `metadata.triggers` describe how stacks are generated, and the ultimate's `conditions` / `metadata.uniqueCosts`
       describe the requirement and the consumption. No Acheron-specific code exists anywhere in the engine. */
    { id: "hsr.acheron", name: "Acheron", gameId: "hsr", rarity: 5, element: "lightning", primaryRole: "main_dps",
      description: "A lone swordswoman who gathers Slashed Dream with every strike. Once the dream is full she unleashes Slaughter of the Soul on the whole enemy team.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Acheron (Honkai: Star Rail). Numbers are game-balance values for this project, not official data.",
      baseStats: { hp: 1150, atk: 220, def: 85, spd: 105, critRate: 25, critDmg: 100 },
      energy: { mode: "none" },
      uniqueMechanics: [{ id: "stacks", type: "stacking_counter",
        config: { resource: "slashed_dream", label: "Slashed Dream", maxStacks: 9, startStacks: 0, key: "stacks", allyDebuffGain: 1 } }],
      skills: [
        { id: "acheron.basic", name: "Trilateral Wiltcross", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Slashes a single enemy for 100% ATK Lightning damage. Gains 1 Slashed Dream stack (Atop Rainleaves).",
          effects: [{ id: "dmg", type: "damage", value: 1.0, target: "single_enemy" }] },
        { id: "acheron.skill", name: "Octobolt Flash", type: "skill", targetType: "single_enemy", spCost: 1,
          description: "Costs 1 SP. Strikes a single enemy for 190% ATK Lightning damage. Gains 2 Slashed Dream stacks (Atop Rainleaves).",
          effects: [{ id: "dmg", type: "damage", value: 1.9, target: "single_enemy" }] },
        { id: "acheron.ult", name: "Slaughter of the Soul", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: 0,
          description: "Needs 9 Slashed Dream stacks and no Energy. Lowers the DEF of all enemies by 20% for 2 turns, then deals 340% ATK Lightning damage to every enemy. Consumes all 9 stacks.",
          conditions: [{ type: "unique_counter_min", params: { mechanicId: "stacks", key: "stacks", amount: 9 } }],
          metadata: { uniqueCosts: [{ mechanicId: "stacks", key: "stacks", amount: 9 }] },
          effects: [
            { id: "def_down", type: "debuff", value: -20, duration: 2, target: "all_enemies", config: { kind: "def", effectId: "acheron_def_down" } },
            { id: "dmg", type: "damage", value: 3.4, target: "all_enemies" }] },
        { id: "acheron.passive", name: "Atop Rainleaves", type: "passive", targetType: "none", mechanicRef: "stacks",
          description: "Acheron gains Slashed Dream stacks (max 9): +1 after a Basic Attack, +2 after a Skill, +1 when she is hit (once per turn) and +2 when she defeats an enemy. Stacks gained by the Ultimate's own kills are kept.",
          effects: [],
          metadata: { triggers: [
            { id: "basic_stack", event: "AFTER_ATTACK", relation: "self", filter: { actionType: ["basic"] }, actions: [{ type: "unique_counter", mechanicId: "stacks", key: "stacks", amount: 1 }] },
            { id: "skill_stack", event: "AFTER_ATTACK", relation: "self", filter: { actionType: ["skill"] }, actions: [{ type: "unique_counter", mechanicId: "stacks", key: "stacks", amount: 2 }] },
            { id: "hit_stack", event: "AFTER_RECEIVE_DAMAGE", relation: "self", limitPerTurn: 1, actions: [{ type: "unique_counter", mechanicId: "stacks", key: "stacks", amount: 1 }] },
            { id: "kill_stack", event: "AFTER_DEFEAT_ENEMY", relation: "self", actions: [{ type: "unique_counter", mechanicId: "stacks", key: "stacks", amount: 2 }] }] } },
        { id: "acheron.mech", name: "Slashed Dream", type: "unique", targetType: "none", mechanicRef: "stacks",
          description: "Unique resource (0-9 stacks, tracked separately for every Acheron in every battle). Her Ultimate is unavailable until all 9 stacks are gathered and uses no Energy." }
      ] };

  /* ============================== 6c. PLAYABLE SEED (Phase 3B) ==============================
     Firefly is the second PLAYABLE character (original Gacha Arena balance, Firefly-inspired; numbers are game-balance values for this project,
     NOT official data). She is plain data, exactly like Acheron. Everything she needs is described declaratively and executed by GENERIC code:
       * Complete Combustion  -> a unique mechanic of type "alternate_state" (states, duration and temporary stat modifiers live in its config)
       * Which abilities are usable in which state -> skill.conditions  { type: "state_is" }
       * Skill HP cost        -> skill.metadata.hpCost        (never lethal: she keeps at least `leaveAtLeast` HP)
       * Entering the state   -> skill.metadata.stateChange   (executed atomically inside the action's own transaction)
       * Reduced damage on the primary target's neighbours -> skill.metadata.onAttack (splash_damage action)
       * Talent               -> passive.metadata.triggers    (apply_effect action, a normal timed status effect of the existing effect system)
     Balance sheet (all values live in the data below):
       Base stats      HP 1000 / ATK 215 / DEF 90 / SPD 104 / CRIT 15% / CRIT DMG +75%      Energy: start 0, max 120, Ultimate costs 120
       Basic Attack    0 SP   · 100% ATK Fire to one enemy · +20 Energy
       Skill           1 SP   · consumes 40% max HP (leaves at least 1 HP) · 180% ATK Fire to one enemy · +60 Energy
       Ultimate        120 Energy · enters Complete Combustion · advances her next action by 100%
       Complete Combustion  3 of her own turns · SPD +30% · ATK +20% (both removed again when the state ends)
       Enhanced Basic  0 SP   · 200% ATK Fire to one enemy
       Enhanced Skill  1 SP   · 270% ATK Fire to the target, 120% ATK Fire to every OTHER enemy (never crits) · target takes +20% damage for 2 turns
       Talent          whenever she is hit or uses her Skill while at or below 50% HP: damage taken -20% for 2 turns (refreshes, does not stack) */
  var FIREFLY_PLAYABLE =
    { id: "hsr.firefly", name: "Firefly", gameId: "hsr", rarity: 5, element: "fire", primaryRole: "main_dps", roleTags: ["breaker"],
      description: "A burning girl in a borrowed armor who spends her own HP to ignite. When her Energy is full she enters Complete Combustion: faster, stronger and with a set of enhanced attacks.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Firefly (Honkai: Star Rail). Numbers are game-balance values for this project, not official data.",
      baseStats: { hp: 1000, atk: 215, def: 90, spd: 104, critRate: 0, critDmg: 0 },
      energy: { start: 0, max: 120, ultCost: 120 },
      uniqueMechanics: [{ id: "state", type: "alternate_state",
        config: { label: "Complete Combustion", states: ["normal", "complete_combustion"], defaultState: "normal",
          definitions: { complete_combustion: { label: "Complete Combustion", duration: 3,
            modifiers: [{ kind: "spd", amount: 20, mode: "percent" }, { kind: "atk", amount: 15, mode: "percent" }] } } } }],
      skills: [
        { id: "firefly.basic", name: "Order: Flare Propulsion", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Normal form only. Deals 100% ATK Fire damage to a single enemy. Restores 1 SP and 20 Energy.",
          conditions: [{ type: "state_is", params: { mechanicId: "state", state: "normal" } }],
          effects: [{ id: "dmg", type: "damage", value: 1.0, target: "single_enemy" }, { id: "energy", type: "energy_mod", value: 20, target: "self" }, { id: "sp", type: "sp_mod", value: 1, target: "self" }] },
        { id: "firefly.skill", name: "Order: Aerial Bombardment", type: "skill", targetType: "single_enemy", spCost: 1,
          description: "Normal form only. Costs 1 SP and 40% of max HP (never below 1 HP). Deals 180% ATK Fire damage, restores 60 Energy and reduces 20 Toughness.",
          conditions: [{ type: "state_is", params: { mechanicId: "state", state: "normal" } }],
          metadata: { hpCost: { percentMaxHp: 40, leaveAtLeast: 1 }, toughness: 20 },
          effects: [{ id: "dmg", type: "damage", value: 1.8, target: "single_enemy" }, { id: "energy", type: "energy_mod", value: 60, target: "self" }] },
        { id: "firefly.ult", name: "Fyrefly Type-IV: Complete Combustion", type: "ultimate", targetType: "self", spCost: 0, energyCost: 120,
          description: "Costs 120 Energy; unusable while transformed. Complete Combustion for 3 of her own turns: SPD +20%, ATK +15%, action advanced 100%, restores 15% max HP.",
          metadata: { noHealEnergy: true, stateChange: { mechanicId: "state", enter: "complete_combustion" } },
          effects: [{ id: "advance", type: "advance_forward", value: 100, target: "self" }, { id: "heal", type: "heal", value: { kind: "percent", amount: 15 }, target: "self" }] },
        { id: "firefly.basic_enhanced", name: "Fyrefly Type-IV: Deathstar Overload", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Complete Combustion only. Deals 200% ATK Fire damage, restores 1 SP and 20 Energy. Against a Broken target, adds 30% Break DMG.",
          conditions: [{ type: "state_is", params: { mechanicId: "state", state: "complete_combustion" } }],
          metadata: { breakBonus: 30 },
          effects: [{ id: "dmg", type: "damage", value: 2.1, target: "single_enemy" }, { id: "energy", type: "energy_mod", value: 20, target: "self" }, { id: "sp", type: "sp_mod", value: 1, target: "self" }] },
        { id: "firefly.skill_enhanced", name: "Fyrefly Type-IV: Wreath of Flames", type: "skill", targetType: "single_enemy", spCost: 1,
          description: "Complete Combustion only. Costs 1 SP. 270% ATK Fire to the target (it takes 20% more damage for 2 turns), 120% ATK to other enemies (no crit). Toughness -30 / -15. +30 Energy. Against a Broken target, adds 40% Break DMG.",
          conditions: [{ type: "state_is", params: { mechanicId: "state", state: "complete_combustion" } }],
          metadata: { onAttack: [{ type: "splash_damage", multiplier: 1.2 }], toughness: 30, toughnessOthers: 15, breakBonus: 40 },
          effects: [
            { id: "dmg", type: "damage", value: 3.0, target: "single_enemy" },
            { id: "vulnerable", type: "debuff", value: 20, duration: 2, target: "single_enemy", stack: { mode: "refresh", max: 1 }, config: { kind: "damage_received", effectId: "firefly_vulnerability" } }, { id: "energy", type: "energy_mod", value: 30, target: "self" }] },
        { id: "firefly.passive", name: "Chrysalid Carapace", type: "passive", targetType: "none",
          description: "At or below 40% HP, being hit or using the Skill grants 15% damage reduction for 2 turns (no stacking). Once per battle, dropping below 25% HP restores 10% max HP. No CRIT: CRIT Rate and CRIT DMG are always 0%. Super Break: Firefly deals 1.75x damage to Broken enemies, no matter who caused the Break, including the hit that Breaks them.",
          effects: [],
          metadata: { triggers: [
            { id: "carapace_hit", event: "AFTER_RECEIVE_DAMAGE", relation: "self", actions: [{ type: "apply_effect", ifHpAtMostPercent: 40,
              effect: { kind: "damage_received", amount: -15, mode: "percent", duration: 2, effectId: "firefly_carapace", stackBehavior: "refresh" } }, { type: "emergency_heal" }] },
            { id: "carapace_skill", event: "AFTER_SKILL", relation: "self", actions: [{ type: "apply_effect", ifHpAtMostPercent: 40,
              effect: { kind: "damage_received", amount: -15, mode: "percent", duration: 2, effectId: "firefly_carapace", stackBehavior: "refresh" } }, { type: "emergency_heal" }] }] } },
        { id: "firefly.mech", name: "Complete Combustion", type: "unique", targetType: "none", mechanicRef: "state",
          description: "Alternate state (tracked separately for every Firefly in every battle). Lasts 3 of her own turns, then SPD and ATK return to normal and her normal Basic Attack and Skill come back." }
      ] };
  /* ============================== 6d. PLAYABLE SEED (Phase 3C) ==============================
     Jing Yuan is the third PLAYABLE character (original Gacha Arena balance, Jing-Yuan-inspired; numbers are game-balance values for this
     project, NOT official data). Like Acheron and Firefly he is plain data. His signature is a SUMMON, executed by generic code:
       * Lightning-Lord      -> a unique mechanic of type "summon_companion" (the Summon System, GachaArena.Summons). The config below describes the
                                summon completely: archetype "random_multi_hit", speed, hit counts, speed scaling and the damage multipliers.
       * Hit-count boosts    -> skill.metadata.onAttack  { type: "summon_add_hits" }   (runs right after the skill's own damage)
       * Owner defeat/revive -> triggers supplied by the summon_companion behavior itself (no character-specific code anywhere)
     Balance sheet (all values live in the data below, nothing is hard-coded in the engine):
       Base stats      HP 1050 / ATK 225 / DEF 85 / SPD 99 / CRIT 25% / CRIT DMG +80%        Energy: start 0, max 130, Ultimate costs 130
       Basic Attack    0 SP   · 100% ATK Lightning to one enemy                       (SP / Energy gain comes from the engine's resource rules)
       Skill           1 SP   · 90% ATK Lightning to ALL enemies · Lightning-Lord's next attack gets +2 hits
       Ultimate        130 Energy · 200% ATK Lightning to ALL enemies · Lightning-Lord's next attack gets +3 hits
       Lightning-Lord  SPD 60 · 3 hits (max 10) · +10 SPD per hit above 3 · each hit: 60% ATK to a random living enemy (can crit)
                       and 25% ATK to the enemies next to it (splash never crits) · hit count and SPD reset after every attack
                       Its damage uses Jing Yuan's ATK / CRIT / damage modifiers; it costs no SP and gives no Energy. */
  var JING_YUAN_PLAYABLE =
    { id: "hsr.jing-yuan", name: "Jing Yuan", gameId: "hsr", rarity: 5, element: "lightning", primaryRole: "main_dps",
      description: "A general who fights through Lightning-Lord, a thunder spirit that strikes at random. Every Skill and Ultimate makes its next attack hit more often, and faster.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Jing Yuan (Honkai: Star Rail). Numbers are game-balance values for this project, not official data.",
      baseStats: { hp: 1050, atk: 225, def: 85, spd: 99, critRate: 25, critDmg: 80 },
      energy: { start: 0, max: 120, ultCost: 120 },
      uniqueMechanics: [{ id: "companion", type: "summon_companion",
        config: { summonType: "lightning_lord", archetype: "random_multi_hit", label: "Lightning-Lord", element: "lightning", maxSummons: 1, maxHP: 1,
          baseSpeed: 50, speedPerExtraHit: 0, baseHits: 3, maxHits: 10, hitMultiplier: 0.5, splashMultiplier: 0, maxStackBonus: 0.15, hitRamp: 0.01, fixedCritRate: 35, splashCanCrit: false } }],
      skills: [
        { id: "jingyuan.basic", name: "Glistening Light", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Deals 100% ATK Lightning damage to a single enemy. Restores 1 team SP and adds 1 Lightning-Lord stack.",
          metadata: { onAttack: [{ type: "summon_add_hits", mechanicId: "companion", amount: 1 }] },
          effects: [{ id: "dmg", type: "damage", value: 1.0, target: "single_enemy" }] },
        { id: "jingyuan.skill", name: "Rifting Zenith", type: "skill", targetType: "all_enemies", spCost: 1,
          description: "Costs 1 team SP. Deals 130% ATK Lightning damage to all enemies. Adds 2 Lightning-Lord stacks.",
          metadata: { onAttack: [{ type: "summon_add_hits", mechanicId: "companion", amount: 2 }] },
          effects: [{ id: "dmg", type: "damage", value: 1.3, target: "all_enemies" }] },
        { id: "jingyuan.ult", name: "Lightbringer", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: 120,
          description: "Needs 120 Energy. Deals 230% ATK Lightning damage to all enemies. Adds 3 Lightning-Lord stacks; the next Lightning-Lord attack gains +20% CRIT DMG.",
          metadata: { onAttack: [{ type: "summon_add_hits", mechanicId: "companion", amount: 3, critDmgBonus: 20 }] },
          effects: [{ id: "dmg", type: "damage", value: 2.3, target: "all_enemies" }] },
        { id: "jingyuan.passive", name: "Prana Extirpated", type: "passive", targetType: "none", mechanicRef: "companion",
          description: "Battle starts with 3 stacks (max 10). Lightning-Lord (SPD 50) takes its own turn and strikes once per stack, each hit dealing 50% ATK Lightning damage to a random living enemy, then resets to 3 stacks. At 10 stacks its attack deals 15% more damage. Its hits are Follow-up Attacks that can CRIT, using Jing Yuan’s current ATK, CRIT DMG, DMG bonuses and Follow-up DMG bonuses (its CRIT Rate is fixed at 35%). It waits while Jing Yuan is crowd-controlled and cannot act while he is defeated. Within one Lightning-Lord attack, each hit after the first deals 1% more damage than the one before (+1%, +2%...); resets every attack.",
          effects: [] },
        { id: "jingyuan.mech", name: "Lightning-Lord", type: "unique", targetType: "none", mechanicRef: "companion",
          description: "Summoned unit (one per Jing Yuan, tracked separately in every battle). It does not take a team slot, cannot be targeted and never spends SP or grants Energy." }
      ] };
  /* ============================== 6e. PLAYABLE SEED (Phase 3D) ==============================
     Jinhsi is the fourth PLAYABLE character (original Gacha Arena balance, Jinhsi-inspired; numbers are game-balance values for this project,
     NOT official data). Like the others she is plain data; her signature is a resource she builds and spends, executed by GENERIC code
     (GachaArena.Incandescence + CharacterSkills):
       * Incandescence         -> unique mechanic "stacking_counter" (max 6). Stored per instance in BattleState uniqueState, never in a global.
       * Stack generation      -> passive.metadata.triggers with the generic action "unique_counter_from_attack": one stack source per COMPLETED attack
                                  (never per hit, never for 0 damage, never from a defeated unit, never twice for the same event)
       * Illuminous Epiphany   -> unique mechanic "enhanced_action": an enhanced Resonance Skill that needs 3+ stacks, consumes ALL of them
                                  and deals +25% damage per consumed stack (through the normal damage pipeline, as a one-attack damage-dealt modifier)
       * Defeat                -> all stacks are lost when Jinhsi is defeated (generic action "unique_counter_reset")
     Balance sheet (all values live in the data below, nothing is hard-coded in the engine):
       Base stats      HP 1100 / ATK 235 / DEF 85 / SPD 103 / CRIT 25% / CRIT DMG +90%        Energy: start 0, max 100, Ultimate costs 100
       Basic Attack    0 SP   · 100% ATK Spectro to one enemy · +1 Incandescence
       Skill           1 SP   · 212.5% ATK Spectro to one enemy · +2 Incandescence
       Enhanced Skill  1 SP   · automatically chosen instead of the Skill while she has 3+ Incandescence · 250% ATK Spectro to one enemy,
                               +25% damage per consumed stack (3 stacks = x1.75 ... 6 stacks = x2.5) · consumes ALL stacks · gives no stacks
       Ultimate        100 Energy · 220% ATK Spectro to ALL enemies · she deals +20% damage for 2 turns · +3 Incandescence · then 1 extra Basic/Skill action
       Passive         +1 Incandescence whenever an ally completes a damaging, non-physical attack (once per attack, never per hit)
       SP gain / Energy gain come from the engine's resource rules (nothing extra is granted here). */
  var JINHSI_PLAYABLE =
    { id: "wuwa.jinhsi", name: "Jinhsi", gameId: "wuwa", rarity: 5, element: "spectro", primaryRole: "main_dps",
      description: "A magistrate who gathers Incandescence from every blow struck around her. Once enough has built up, Illuminous Epiphany spends all of it in one devastating Spectro strike.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Jinhsi (Wuthering Waves). Numbers are game-balance values for this project, not official data.",
      baseStats: { hp: 1100, atk: 235, def: 85, spd: 103, critRate: 25, critDmg: 90 },
      energy: { start: 0, max: 100, ultCost: 100 },
      uniqueMechanics: [
        { id: "incandescence", type: "stacking_counter",
          config: { resource: "incandescence", label: "Incandescence", maxStacks: 6, startStacks: 0, key: "stacks" } },
        { id: "epiphany", type: "enhanced_action",
          config: { label: "Illuminous Epiphany", skillId: "jinhsi.skill_enhanced", counterMechanicId: "incandescence", counterKey: "stacks", minStacks: 3, consume: "all",
                    damagePercentPerStack: 25, effectId: "jinhsi_epiphany_power", key: "uses" } }],
      skills: [
        { id: "jinhsi.basic", name: "Rejuvenating Glow", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Deals 100% ATK Spectro damage to a single enemy. Costs no SP. Gains 1 Incandescence.",
          effects: [{ id: "dmg", type: "damage", value: 1.0, target: "single_enemy" }] },
        { id: "jinhsi.skill_enhanced", name: "Illuminous Epiphany", type: "skill", targetType: "single_enemy", spCost: 1,
          description: "Needs 3 or more Incandescence; it replaces Crescent Divinity automatically while that is true. Costs 1 SP. Consumes ALL Incandescence and deals 250% ATK Spectro damage to a single enemy, increased by 25% for every consumed stack. Gives no Incandescence itself. Also hits a second enemy (the other one with the lowest HP) for the same full damage.",
          conditions: [{ type: "unique_counter_min", params: { mechanicId: "incandescence", key: "stacks", amount: 3 } }],
          effects: [{ id: "dmg", type: "damage", value: 2.5, target: "single_enemy" }] },
        { id: "jinhsi.skill", name: "Crescent Divinity", type: "skill", targetType: "single_enemy", spCost: 1,
          description: "Costs 1 SP. Deals 212.5% ATK Spectro damage to a single enemy. Gains 2 Incandescence. Also hits a second enemy (the other one with the lowest HP) for the same full damage.",
          effects: [{ id: "dmg", type: "damage", value: 2.125, target: "single_enemy" }] },
        { id: "jinhsi.ult", name: "Purge of Light", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: 100,
          description: "Needs 100 Energy. Deals 220% ATK Spectro damage to all enemies. Jinhsi deals 20% more damage for 2 turns. Gains 3 Incandescence, then immediately takes 1 extra action (Basic Attack or Skill).", metadata: { extraAction: true },
          effects: [
            { id: "dmg", type: "damage", value: 2.2, target: "all_enemies" },
            { id: "radiance", type: "buff", value: 20, duration: 2, target: "self", stack: { mode: "refresh", max: 1 }, config: { kind: "damage_dealt", effectId: "jinhsi_radiance" } }] },
        { id: "jinhsi.passive", name: "Incandescence", type: "passive", targetType: "none", mechanicRef: "incandescence",
          description: "Jinhsi gains Incandescence (max 6): +1 after her Basic Attack, +2 after Crescent Divinity, +3 after her Ultimate, and +1 whenever an ally completes an attack that deals non-physical damage (once per attack, never per hit, never from a defeated ally). All stacks are lost when she is defeated.",
          effects: [],
          metadata: { triggers: [
            { id: "basic_gain", event: "AFTER_ATTACK", relation: "self", filter: { actionType: ["basic"] }, actions: [{ type: "unique_counter_from_attack", mechanicId: "incandescence", key: "stacks", amount: 1, excludeElements: ["physical"] }] },
            { id: "skill_gain", event: "AFTER_ATTACK", relation: "self", filter: { skillId: ["jinhsi.skill"] }, actions: [{ type: "unique_counter_from_attack", mechanicId: "incandescence", key: "stacks", amount: 2, excludeElements: ["physical"] }] },
            { id: "ult_gain", event: "AFTER_ATTACK", relation: "self", filter: { actionType: ["ultimate"] }, actions: [{ type: "unique_counter_from_attack", mechanicId: "incandescence", key: "stacks", amount: 3, excludeElements: ["physical"] }] },
            { id: "ally_gain", event: "AFTER_ATTACK", relation: "ally", actions: [{ type: "unique_counter_from_attack", mechanicId: "incandescence", key: "stacks", amount: 1, excludeElements: ["physical"] }] },
            { id: "defeat_reset", event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: [{ type: "unique_counter_reset", mechanicId: "incandescence", key: "stacks", reason: "defeated" }] }] } },
        { id: "jinhsi.mech", name: "Forte Circuit", type: "unique", targetType: "none", mechanicRef: "incandescence",
          description: "Unique resource (0-6 Incandescence, tracked separately for every Jinhsi in every battle). Illuminous Epiphany becomes available at 3 stacks and consumes all of them." }
      ] };
  /* ============================== 6f. PHASE 8A: PLACEHOLDER KITS ==============================
     Kafka (8B), Aventurine (8C), Furina (8D) and Changli (8E) are selectable and fight with plain damage abilities.
     Their unique mechanics are NOT implemented: the phase listed in metadata.plannedPhase replaces the kit under the same IDs.
     Descriptions are generated from the same numbers as the effects, so the text cannot drift from the behaviour. */
  function placeholderCharacter(c) {
    var element = c.element.charAt(0).toUpperCase() + c.element.slice(1);
    function ability(suffix, type, label, hit) {
      var all = hit[1] === "all_enemies";
      var cost = type === "skill" ? "Costs 1 SP. " : type === "ultimate" ? "Needs " + c.ultCost + " Energy. " : "";
      var skill = { id: c.key + "." + suffix, name: label + " (Placeholder)", type: type, targetType: hit[1], spCost: type === "skill" ? 1 : 0,
        description: "Placeholder ability. " + cost + "Deals " + Math.round(hit[0] * 100) + "% ATK " + element + " damage to " + (all ? "all enemies." : "a single enemy."),
        effects: [{ id: "dmg", type: "damage", value: hit[0], target: hit[1] }] };
      if (type === "ultimate") skill.energyCost = c.ultCost;
      return skill;
    }
    return { id: c.id, name: c.name, gameId: c.gameId, rarity: 5, element: c.element, primaryRole: c.primaryRole, roleTags: c.roleTags || [],
      description: "Uses placeholder abilities. Planned for Phase " + c.phase + " (not implemented yet): " + c.planned,
      dataStatus: "placeholder", sourceNote: "Original Gacha Arena placeholder inspired by " + c.name + ". Numbers are game-balance values for this project, not official data.",
      metadata: { placeholderKit: true, plannedPhase: c.phase, roleLabel: c.roleLabel },
      baseStats: c.stats, energy: { start: 0, max: c.ultCost, ultCost: c.ultCost },
      skills: [ability("basic", "basic", "Basic Attack", [1.0, "single_enemy"]), ability("skill", "skill", "Skill", c.skill), ability("ult", "ultimate", "Ultimate", c.ult)] };
  }
  var PHASE_8A_PLACEHOLDERS = [
    { id: "hsr.kafka", key: "kafka", name: "Kafka", gameId: "hsr", element: "lightning", primaryRole: "main_dps", roleLabel: "DPS / DoT", phase: "8B",
      planned: "damage over time and DoT detonation.", stats: { hp: 1050, atk: 215, def: 85, spd: 102, critRate: 20, critDmg: 80 }, ultCost: 120,
      skill: [1.7, "single_enemy"], ult: [2.0, "all_enemies"] },
    { id: "hsr.aventurine", key: "aventurine", name: "Aventurine", gameId: "hsr", element: "imaginary", primaryRole: "tank", roleLabel: "Tank / Shield", phase: "8C",
      planned: "team shields and follow-up attacks.", stats: { hp: 1300, atk: 175, def: 120, spd: 101, critRate: 15, critDmg: 60 }, ultCost: 110,
      skill: [1.5, "single_enemy"], ult: [1.8, "all_enemies"] },
    { id: "genshin.furina", key: "furina", name: "Furina", gameId: "genshin", element: "hydro", primaryRole: "support", roleTags: ["sub_dps"], roleLabel: "Support / Sub DPS", phase: "8D",
      planned: "summons, HP manipulation, healing and team buffs.", stats: { hp: 1200, atk: 190, def: 90, spd: 100, critRate: 20, critDmg: 70 }, ultCost: 115,
      skill: [0.9, "all_enemies"], ult: [1.9, "all_enemies"] },
    { id: "wuwa.changli", key: "changli", name: "Changli", gameId: "wuwa", element: "fusion", primaryRole: "main_dps", roleLabel: "DPS / Burst", phase: "8E",
      planned: "resource stacking and powerful burst attacks.", stats: { hp: 1000, atk: 230, def: 80, spd: 104, critRate: 25, critDmg: 90 }, ultCost: 130,
      skill: [1.8, "single_enemy"], ult: [2.4, "all_enemies"] },
    { id: "wuwa.lupa", key: "lupa", name: "Lupa", gameId: "wuwa", element: "fusion", primaryRole: "main_dps", roleLabel: "DPS / Buffer", phase: "8F",
      planned: "follow-up attacks and team buffs.", stats: { hp: 1050, atk: 215, def: 85, spd: 103, critRate: 50, critDmg: 100 }, ultCost: 130,
      skill: [1.7, "single_enemy"], ult: [2.8, "all_enemies"] }
  ].map(placeholderCharacter);

  /* ===== PHASE 8B: KAFKA (all numbers live in KAFKA_CFG) ===== */
  var KAFKA_CFG = { atk: 215, ultCost: 120, basic: 1.0, basicEnergy: 20, basicSp: 1, ultEnergy: 5, skill: 1.4, adjacent: 0.5, skillDetonate: 0.8, skillEnergy: 30, ult: 1.2, ultDetonate: 1.0,
    follow: 0.7, followEnergy: 10, shockRatio: 0.6, shockTurns: 3, techniqueTurns: 2 };
  var KAFKA_PLAYABLE = (function (K) {
    function p(x) { return Math.round(x * 100) + "%"; }
    function shock(turns) { return { kind: "damage_over_time", effectId: "kafka_shock", atkRatio: K.shockRatio, duration: turns, stackBehavior: "refresh", maxStacks: 1, metadata: { label: "⚡ Shock · Kafka", element: "lightning" } }; }
    function dmg(v, t) { return { id: "dmg", type: "damage", value: v, target: t }; }
    function note(id, name, text, triggers) { var o = { id: "kafka." + id, name: name, type: "passive", targetType: "none", description: text, effects: [] }; if (triggers) o.metadata = { triggers: triggers }; return o; }
    return { id: "hsr.kafka", name: "Kafka", gameId: "hsr", rarity: 5, element: "lightning", primaryRole: "main_dps", roleTags: [],
      description: "A calm hunter who threads lightning through her enemies and makes damage over time burst on command.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Kafka (Honkai: Star Rail). Numbers are game-balance values for this project, not official data.",
      metadata: { roleLabel: "DPS / DoT" }, baseStats: { hp: 1050, atk: K.atk, def: 85, spd: 102, critRate: 20, critDmg: 80 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        { id: "kafka.basic", name: "Midnight Tumult", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Deals " + p(K.basic) + " ATK Lightning damage to one enemy. +" + K.basicSp + " SP, +" + K.basicEnergy + " Energy.", effects: [dmg(K.basic, "single_enemy")] },
        { id: "kafka.skill", name: "Caressing Moonlight", type: "skill", targetType: "single_enemy", spCost: 1,
          description: "Costs 1 SP. Deals " + p(K.skill) + " ATK Lightning damage to the target and " + p(K.adjacent) + " ATK to adjacent enemies, then detonates their DoTs for " + p(K.skillDetonate) + " of one tick. +" + K.skillEnergy + " Energy.",
          effects: [dmg(K.skill, "single_enemy")], metadata: { onAttack: [{ type: "kafka_burst", splash: K.adjacent, ratio: K.skillDetonate }] } },
        { id: "kafka.ult", name: "Twilight Trill", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: K.ultCost,
          description: "Costs " + K.ultCost + " Energy. Applies Shock to all enemies, deals " + p(K.ult) + " ATK Lightning damage to them, then detonates their DoTs for " + p(K.ultDetonate) + " of one tick. +" + K.ultEnergy + " Energy afterwards.",
          effects: [{ id: "shock", type: "debuff", value: K.shockRatio, duration: K.shockTurns, target: "all_enemies", stack: { mode: "refresh" }, config: { kind: "damage_over_time", effectId: "kafka_shock", metadata: shock(1).metadata } }, dmg(K.ult, "all_enemies")],
          metadata: { onAttack: [{ type: "kafka_burst", splash: 0, ratio: K.ultDetonate }] } },
        note("talent", "Gentle but Cruel", "Talent: after an ally's Basic Attack (not Kafka's own), Kafka follows up on that enemy for " + p(K.follow) + " ATK Lightning damage, applies Shock and gains " + K.followEnergy + " Energy. Once per turn; follow-ups never trigger follow-ups.",
          [{ id: "kafka_talent", event: "AFTER_ATTACK", relation: "ally", limitPerTurn: 1, filter: { actionType: ["basic"] }, actions: [{ type: "kafka_follow", mult: K.follow, energy: K.followEnergy, shock: shock(K.shockTurns) }] }]),
        note("technique", "Mercy Is Not Forgiveness", "Battle start: applies Shock to all enemies for " + K.techniqueTurns + " turns.",
          [{ id: "kafka_technique", event: "BATTLE_START", relation: "any", actions: [{ type: "kafka_technique", shock: shock(K.techniqueTurns) }] }]),
        note("shock", "Shock", "Lightning DoT: " + p(K.shockRatio) + " of Kafka's ATK (taken each time it is applied), reduced by DEF, at the start of the enemy's turn. Lasts " + K.shockTurns + " turns. Reapplying refreshes it and never stacks."),
        note("detonate", "DoT Detonation", "Immediately deals a share of one tick of every DoT on the enemy (Shock, Burn, Bleed, Wind Shear). It removes nothing and does not shorten durations.")
      ] };
  })(KAFKA_CFG);
  PHASE_8A_PLACEHOLDERS = PHASE_8A_PLACEHOLDERS.map(function (c) { return c.id === "hsr.kafka" ? KAFKA_PLAYABLE : c; });

  /* ===== PHASE 8C: AVENTURINE (all numbers live in AV_CFG; every multiplier is x DEF) ===== */
  var AV_CFG = root.GA_AV_CFG = { atk: 120, def: 160, ultCost: 110, basic: 1.0, skillShield: 2.5, skillFlat: 150, shieldTurns: 3, shieldCap: 5.0, techShield: 0.5,
    ult: 1.8, vuln: 15, vulnTurns: 2, ultBet: 3, need: 7, maxBet: 10, hits: 5, hit: 0.25, followShield: 0.3, aiLow: 0.5 };
  var AVENTURINE_PLAYABLE = (function (K) {
    function p(x) { return Math.round(x * 100) + "%"; }
    var mark = { id: "wager", type: "buff", value: 0.001, duration: K.shieldTurns, target: "all_allies", stack: { mode: "refresh" }, config: { kind: "healing_received", effectId: "av_wager", metadata: { label: "Fortified Wager" } } };
    function note(id, name, text, event, type) { var o = { id: "aventurine." + id, name: name, type: "passive", targetType: "none", description: text, effects: [] };
      if (event) o.metadata = { triggers: [{ id: "av_" + id, event: event, relation: "any", actions: [{ type: type }] }] }; return o; }
    var cap = "The Fortified Wager portion is capped at " + p(K.shieldCap) + " DEF, is used before other shields and is all that is removed when it ends; reapplying adds to it and refreshes " + K.shieldTurns + " turns (each ally's own turns).";
    return { id: "hsr.aventurine", name: "Aventurine", gameId: "hsr", rarity: 5, element: "imaginary", primaryRole: "tank", roleTags: [],
      description: "A high-stakes gambler who shields the whole team and turns incoming attacks into follow-ups.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Aventurine (Honkai: Star Rail). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Tank / Shield / Follow-up" }, baseStats: { hp: 1300, atk: K.atk, def: K.def, spd: 101, critRate: 15, critDmg: 60 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        { id: "aventurine.basic", name: "Straight Bet", type: "basic", targetType: "single_enemy", spCost: 0, metadata: { scaleStat: "def" },
          description: "Deals " + p(K.basic) + " DEF Imaginary damage to one enemy. +1 SP, +20 Energy.", effects: [{ id: "dmg", type: "damage", value: K.basic, target: "single_enemy" }] },
        { id: "aventurine.skill", name: "Cornerstone Deluxe", type: "skill", targetType: "all_allies", spCost: 1,
          description: "Costs 1 SP. Gives all living allies a Fortified Wager shield of " + p(K.skillShield) + " DEF + " + K.skillFlat + ". " + cap + " +30 Energy.", effects: [mark] },
        { id: "aventurine.ult", name: "Roulette Shark", type: "ultimate", targetType: "single_enemy", spCost: 0, energyCost: K.ultCost, metadata: { scaleStat: "def" },
          description: "Costs " + K.ultCost + " Energy. The target takes +" + K.vuln + "% damage for " + K.vulnTurns + " turns, then suffers " + p(K.ult) + " DEF Imaginary damage. Gains " + K.ultBet + " Blind Bet. +5 Energy.",
          effects: [{ id: "vuln", type: "debuff", value: K.vuln, duration: K.vulnTurns, target: "single_enemy", stack: { mode: "refresh" }, config: { kind: "damage_received", effectId: "av_vuln", metadata: { label: "Vulnerable" } } }, { id: "dmg", type: "damage", value: K.ult, target: "single_enemy" }] },
        note("talent", "Shot Loaded Right", "Talent: each enemy attack action that targets at least one shielded ally gives 1 Blind Bet (AoE and multi-hit count once; DoT and follow-ups never count). At " + K.need + " Blind Bet (held up to " + K.maxBet + "), spends " + K.need + " to hit " + K.hits + " times for " + p(K.hit) + " DEF each on the living enemy with the lowest HP, then adds " + p(K.followShield) + " DEF shield to all living allies (same cap). At most one follow-up per action; it gives no Energy or SP.", "AFTER_ATTACK", "av_after"),
        note("watch", "Table Stakes", "Watches which allies are shielded when an enemy attack begins.", "BEFORE_ATTACK", "av_before"),
        note("cast", "House Rules", "Shields from the Skill are added when it resolves.", "AFTER_SKILL", "av_cast"),
        note("technique", "The Red or the Black", "Battle start, once: shields all living allies for " + p(K.techShield) + " DEF.", "BATTLE_START", "av_tech")
      ] };
  })(AV_CFG);
  PHASE_8A_PLACEHOLDERS = PHASE_8A_PLACEHOLDERS.map(function (c) { return c.id === "hsr.aventurine" ? AVENTURINE_PLAYABLE : c; });

  /* ===== PHASE 8D: FURINA (all numbers live in FU_CFG) ===== */
  var FU_CFG = root.GA_FU_CFG = { basic: 1.0, ult: 1.5, ultCost: 115, cd: 3, drain: 2, floor: 50, hit: 0.3, boost: 0.1, healPct: 5, healAtk: 0.2, max: 20, per: 1, burst: 1.75, burstTurns: 3, low: 45, safe: 70 };
  (function (K) {
    function note(id, name, text, events) { return events.map(function (ev, i) { return { id: "furina." + id + (i || ""), name: name, type: "passive", targetType: "none", description: text, effects: [], metadata: { triggers: [{ id: "fu_" + id + i, event: ev, relation: "any", actions: [{ type: "fu_on" }] }] } }; })[0]; }
    var fan = "Passive: every time an ally's HP goes down or up (her own HP costs and healing included) gain 1 Fanfare, up to " + K.max + ". Each gives the team +" + K.per + "% damage, x" + K.burst + " during the Ultimate. Resets every battle.";
    var salon = "Ousia (default): after each allied attack or her Skill one Salon Member hits the weakest enemy for " + Math.round(K.hit * 100) + "% ATK, +" + Math.round(K.boost * 100) + "% of that per ally who pays " + K.drain + "% of current HP (never below " + K.floor + "% max HP). Pneuma: after each allied attack or her Skill the Singer of Many Waters heals the most injured ally for " + K.healPct + "% max HP + " + Math.round(K.healAtk * 100) + "% ATK.";
    PHASE_8A_PLACEHOLDERS = PHASE_8A_PLACEHOLDERS.map(function (c) {
      if (c.id !== "genshin.furina") return c;
      return { id: c.id, name: "Furina", gameId: "genshin", rarity: 5, element: "hydro", primaryRole: "support", roleTags: ["sub_dps"],
        description: "The star of the stage: Salon Members or the Singer of Many Waters, and a team that grows stronger on Fanfare.",
        dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Furina (Genshin Impact). Numbers are game-balance values, not official data.",
        metadata: { roleLabel: "Support / Sub DPS" }, baseStats: c.baseStats, energy: c.energy,
        skills: [
          { id: "furina.basic", name: "Soloist's Solicitation", type: "basic", targetType: "single_enemy", spCost: 0, description: "Deals " + Math.round(K.basic * 100) + "% ATK Hydro damage to one enemy.", effects: [{ id: "dmg", type: "damage", value: K.basic, target: "single_enemy" }] },
          { id: "furina.skill", name: "Salon Solitaire: Change Arkhe", type: "skill", targetType: "all_allies", spCost: 1, cooldown: K.cd, description: "Costs 1 SP. Switches between Ousia and Pneuma, replacing the summon. Cooldown " + K.cd + " turns. " + salon, effects: [{ id: "cast", type: "buff", value: 0.001, duration: 1, target: "all_allies", stack: { mode: "refresh" }, config: { kind: "healing_received", effectId: "fu_cast", metadata: { label: "Arkhe Shift" } } }] },
          { id: "furina.ult", name: "Let the People Rejoice", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: K.ultCost, description: "Costs " + K.ultCost + " Energy. Deals " + Math.round(K.ult * 100) + "% ATK Hydro damage to all enemies. For " + K.burstTurns + " of Furina's turns Fanfare is x" + K.burst + " as strong. Refreshes, never stacks.", effects: [{ id: "dmg", type: "damage", value: K.ult, target: "all_enemies" }] },
          note("fanfare", "Fanfare", fan, ["AFTER_RECEIVE_DAMAGE"]),
          note("heal", "Endless Waltz", "Fanfare also counts HP recovered.", ["AFTER_HEAL"]),
          note("stage", "Salon Solitaire", salon, ["TURN_END"]),
          note("cue", "Stage Cue", "The summon acts after each allied attack.", ["AFTER_ATTACK"]),
          note("open", "Curtain Up", "Battle start: the Salon Members take the stage.", ["BATTLE_START"]),
          note("shift", "Arkhe Alignment", "The Skill changes mode when it resolves.", ["AFTER_SKILL"]),
          note("revel", "Universal Revelry", "The Ultimate's buff starts when it resolves.", ["AFTER_ULTIMATE"])
        ] };
    });
  })(FU_CFG);

  /* ===== PHASE 8E: CHANGLI (all numbers live in CL_CFG) ===== */
  var CL_CFG = root.GA_CL_CFG = { basic: 1.0, skill: 1.8, enhanced: 2.4, splash: 0.9, defIgnore: 0.15, perStack: 0.001, ult: 3.0, ultCost: 100, fua: 0.52, fuaBuff: 30, fuaTurns: 2, resonance: 15, max: 4, gainBasic: 1, gainSkill: 2, gainUlt: 4 };
  (root.GA_TRIO = root.GA_TRIO || {})["wuwa.changli"] = { mult: CL_CFG.fua };
  (function (K) {
    function p(x) { return Math.round(x * 100) + "%"; }
    function dmg(v, t) { return [{ id: "dmg", type: "damage", value: v, target: t }]; }
    function gain(id, filter, n) { return { id: id, event: "AFTER_ATTACK", relation: "self", filter: filter, actions: [{ type: "unique_counter_from_attack", mechanicId: "enflamement", key: "stacks", amount: n, requireDamage: false }] }; }
    PHASE_8A_PLACEHOLDERS = PHASE_8A_PLACEHOLDERS.map(function (c) {
      if (c.id !== "wuwa.changli") return c;
      return { id: c.id, name: "Changli", gameId: "wuwa", rarity: 5, element: "fusion", primaryRole: "main_dps", roleTags: [],
        description: "A composed strategist who gathers Enflamement and releases it as a phoenix of Fusion fire.",
        dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Changli (Wuthering Waves). Numbers are game-balance values, not official data.",
        metadata: { roleLabel: "Main DPS / Follow-up" }, baseStats: Object.assign({}, c.baseStats, { critRate: 50, critDmg: 100 }), energy: c.energy,
        uniqueMechanics: [
          { id: "enflamement", type: "stacking_counter", config: { resource: "enflamement", label: "Enflamement", maxStacks: K.max, startStacks: 0, key: "stacks" } },
          { id: "sacrifice", type: "enhanced_action", config: { label: "Flaming Sacrifice", skillId: "changli.skill_enhanced", counterMechanicId: "enflamement", counterKey: "stacks", minStacks: K.max, consume: "all", damagePercentPerStack: K.perStack, effectId: "changli_enflamed", key: "uses" } }],
        skills: [
          { id: "changli.basic", name: "True Sight: Charge", type: "basic", targetType: "single_enemy", spCost: 0,
            description: "Deals 100% ATK Fusion damage to one enemy. Gains 1 Enflamement.", effects: dmg(K.basic, "single_enemy") },
          { id: "changli.skill_enhanced", name: "Flaming Sacrifice", type: "skill", targetType: "single_enemy", spCost: 1,
            description: "Forte Circuit: replaces Skill at 4 Enflamement. Costs 1 SP and all 4 stacks. 240% ATK Fusion to the main target and 90% ATK to other enemies, ignoring 15% DEF. Triggers Lupa and Brant follow-ups.", conditions: [{ type: "unique_counter_min", params: { mechanicId: "enflamement", key: "stacks", amount: K.max } }], effects: dmg(K.enhanced, "single_enemy") },
          { id: "changli.skill", name: "Tripartite Flames", type: "skill", targetType: "single_enemy", spCost: 1, cooldown: K.cd,
            description: "Costs 1 SP. Deals 180% ATK Fusion damage to one enemy. Gains 2 Enflamement. Triggers Lupa and Brant follow-ups.", effects: dmg(K.skill, "single_enemy") },
          { id: "changli.ult", name: "Radiance of Fealty", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: K.ultCost,
            description: "Costs 100 Energy. Deals 300% ATK Fusion damage to all enemies and gains 4 Enflamement. Changli follow-up DMG +30% for 2 turns. Triggers Lupa and Brant follow-ups.", effects: dmg(K.ult, "all_enemies") },
          { id: "changli.passive", name: "True Sight · Crimson Resonance", type: "passive", targetType: "none", mechanicRef: "enflamement", effects: [],
            description: "Talent: when Lupa or Brant actively attacks, Changli follows up for 52% ATK Fusion (follow-up damage -25%) and gains 1 Enflamement. Follow-ups cost no SP or turn and never chain. Crimson Resonance: while Lupa and Brant are both alive in the team, +15% Fusion DMG (max 4).",
            metadata: { triggers: [gain("cl_basic", { actionType: ["basic"] }, K.gainBasic), gain("cl_skill", { skillId: ["changli.skill"] }, K.gainSkill), gain("cl_ult", { actionType: ["ultimate"] }, K.gainUlt),
              { id: "cl_defeat", event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: [{ type: "unique_counter_reset", mechanicId: "enflamement", key: "stacks", reason: "defeated" }] }] } }
        ] };
    });

    /* ===== PHASE 8F: LUPA ===== */
    var L = root.GA_LP_CFG = { basic: 1.1, skill: 1.7, enhanced: 2.5, splash: 0.9, ult: 2.8, ultCost: 100, fua: 0.52, dmgBuff: 15, buffTurns: 2, fuaBuff: 25, chainBuff: 20, resonance: 15, max: 4 };
    TRIO_REG()["wuwa.lupa"] = { mult: L.fua };
    function TRIO_REG() { return root.GA_TRIO; }
    function lg(id, filter, n) { var g = gain(id, filter, n); g.actions[0].mechanicId = "wolflame"; return g; }
    PHASE_8A_PLACEHOLDERS = PHASE_8A_PLACEHOLDERS.map(function (c) {
      if (c.id !== "wuwa.lupa") return c;
      function sk(id, name, type, target, sp, text, fx, extra) { return Object.assign({ id: "lupa." + id, name: name, type: type, targetType: target, spCost: sp, description: text, effects: fx }, extra || {}); }
      return { id: c.id, name: "Lupa", gameId: "wuwa", rarity: 5, element: "fusion", primaryRole: "main_dps", roleTags: [],
        description: "Wolf warrior of Fusion fire: follow-up DPS and team buffer. / Chiến binh sói lửa: DPS đánh tiếp sức và buff đội.",
        dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Lupa (Wuthering Waves). Numbers are game-balance values.",
        metadata: { roleLabel: "DPS / Team Buffer" }, baseStats: c.baseStats, energy: c.energy,
        uniqueMechanics: [
          { id: "wolflame", type: "stacking_counter", config: { resource: "wolflame", label: "Wolflame", maxStacks: L.max, startStacks: 0, key: "stacks" } },
          { id: "descent", type: "enhanced_action", config: { label: "Wolf's Descent", skillId: "lupa.skill_enhanced", counterMechanicId: "wolflame", counterKey: "stacks", minStacks: L.max, consume: "all", damagePercentPerStack: K.perStack, effectId: "lupa_descent", key: "uses" } }],
        skills: [
          sk("basic", "Wolf's Fang", "basic", "single_enemy", 0, "110% ATK Fusion to one enemy. +1 Wolflame. / Gây 110% ATK Fusion lên 1 mục tiêu, +1 Wolflame.", dmg(L.basic, "single_enemy")),
          sk("skill_enhanced", "Wolf's Descent", "skill", "single_enemy", 1, "4 Wolflame + 1 SP: 250% ATK to the target, 90% to others; ally follow-ups in this chain +20% DMG. / Tiêu 4 Wolflame + 1 SP: 250% mục tiêu chính, 90% mục tiêu khác; FUA đồng đội trong chuỗi +20%.", dmg(L.enhanced, "single_enemy"), { conditions: [{ type: "unique_counter_min", params: { mechanicId: "wolflame", key: "stacks", amount: L.max } }] }),
          sk("skill", "Hunting Ground", "skill", "single_enemy", 1, "1 SP: 170% ATK Fusion, +2 Wolflame, team DMG +15% for 2 turns, triggers follow-ups. / Tốn 1 SP: 170% ATK, +2 Wolflame, đội +15% DMG 2 lượt, kích hoạt FUA.",
            dmg(L.skill, "single_enemy").concat([{ id: "hunt", type: "buff", value: L.dmgBuff, duration: L.buffTurns, target: "all_allies", stack: { mode: "refresh", max: 1 }, config: { kind: "damage_dealt", effectId: "lupa_hunt" } }])),
          sk("ult", "Burning Wolf's Wrath", "ultimate", "all_enemies", 0, "100 Energy: 280% ATK Fusion to all, +4 Wolflame, team follow-up DMG +25% for 2 turns, triggers follow-ups. / Tốn 100 Energy: 280% toàn địch, +4 Wolflame, FUA đội +25% 2 lượt, kích hoạt FUA.", dmg(L.ult, "all_enemies"), { energyCost: L.ultCost }),
          sk("passive", "Wolf's Pursuit · Pack Leader", "passive", "none", 0, "When Changli or Brant actively attacks, Lupa follows up for 52% ATK (follow-up damage -25%) and gains 1 Wolflame. With both alive: +15% Fusion DMG. / Changli hoặc Brant chủ động đánh: Lupa FUA 52% ATK (sát thương FUA -25%), +1 Wolflame. Có cả hai còn sống: +15% Fusion DMG.", [],
            { mechanicRef: "wolflame", metadata: { triggers: [lg("lp_basic", { actionType: ["basic"] }, 1), lg("lp_skill", { skillId: ["lupa.skill"] }, 2), lg("lp_ult", { actionType: ["ultimate"] }, 4),
              { id: "lp_defeat", event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: [{ type: "unique_counter_reset", mechanicId: "wolflame", key: "stacks", reason: "defeated" }] }] } })
        ] };
    });
  })(CL_CFG);

  /* ===== BRANT (numbers in GA_BR_CFG) ===== */
  (function () {
    var B = root.GA_BR_CFG = { basic: 1.0, skill: 1.5, enhanced: 2.2, ult: 2.6, ultCost: 100, fua: 0.42, skillShield: 0.15, ultShield: 0.2, enhShield: 0.15, ultHeal: 0.15, enhHeal: 0.08, fuaHeal: 0.03, res: 1.15, turns: 2, max: 4, comboMax: 3, comboBonus: 1.5 };
    root.GA_TRIO["wuwa.brant"] = { mult: B.fua };
    var cl = PHASE_8A_PLACEHOLDERS.filter(function (c) { return c.id === "wuwa.changli"; })[0];
    function swap(o) { return JSON.parse(JSON.stringify(o).replace(/changli_/g, "brant_").replace(/changli\./g, "brant.").replace(/enflamement/g, "bravo").replace(/Enflamement/g, "Bravo").replace(/Flaming Sacrifice/g, "Aflame!")); }
    var um = swap(cl.uniqueMechanics), cond = swap(cl.skills.filter(function (k) { return k.id === "changli.skill_enhanced"; })[0].conditions);
    function sk(id, name, type, target, sp, mult, text, extra) { return Object.assign({ id: "brant." + id, name: name, type: type, targetType: target, spCost: sp, description: text, effects: mult ? [{ id: "dmg", type: "damage", value: mult, target: target }] : [] }, extra || {}); }
    function g(id, filter, n) { return { id: id, event: "AFTER_ATTACK", relation: "self", filter: filter, actions: [{ type: "unique_counter_from_attack", mechanicId: "bravo", key: "stacks", amount: n, requireDamage: false }] }; }
    PHASE_8A_PLACEHOLDERS.push({ id: "wuwa.brant", name: "Brant", gameId: "wuwa", rarity: 5, element: "fusion", primaryRole: "support", roleTags: ["sub_dps"],
      description: "Captain of Fusion fire: shields, healing and follow-ups. / Thuyền trưởng lửa: khiên, hồi máu và đánh tiếp sức.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Brant (Wuthering Waves). Numbers are game-balance values.",
      metadata: { roleLabel: "Support DPS / Sustain" }, baseStats: Object.assign({}, cl.baseStats, { hp: 1250, atk: 180, def: 95, spd: 101 }), energy: cl.energy, uniqueMechanics: um,
      skills: [
        sk("basic", "Sailor's Blade", "basic", "single_enemy", 0, B.basic, "100% ATK Fusion to one enemy. +1 Bravo. / Gây 100% ATK sát thương Fusion lên 1 mục tiêu, +1 Bravo."),
        sk("skill_enhanced", "Aflame!", "skill", "single_enemy", 1, B.enhanced, "4 Bravo + 1 SP: 220% ATK Fusion, team heals 8% Max HP and gains a 15% shield; triggers follow-ups. / Tiêu 4 Bravo + 1 SP: 220% ATK, hồi đội 8% Max HP, khiên 15% Max HP Brant, kích hoạt FUA.", { conditions: cond, mechanicRef: "bravo" }),
        sk("skill", "Anchored Strike", "skill", "single_enemy", 1, B.skill, "1 SP: 150% ATK Fusion, team shield 15% of Brant's Max HP (2 turns), +2 Bravo, triggers follow-ups. / Tốn 1 SP: 150% ATK, khiên đội 15% Max HP Brant (2 lượt), +2 Bravo, kích hoạt FUA."),
        sk("ult", "The Last Stand", "ultimate", "all_enemies", 0, B.ult, "100 Energy: 260% ATK Fusion to all, team heals 15% Max HP, 20% shield, +4 Bravo, triggers follow-ups. / Tốn 100 Energy: 260% toàn địch, hồi đội 15% Max HP, khiên 20% Max HP Brant, +4 Bravo, kích hoạt FUA.", { energyCost: B.ultCost }),
        sk("passive", "Encore! · Captain's Resolve", "passive", "none", 0, 0, "When Changli or Lupa actively attacks, Brant follows up for 42% ATK (follow-up damage -25%), heals the team 3% and gains 1 Bravo. With both alive: +15% healing and shields. 3 Fusion Combo: next trio attack +50% DMG. / Changli hoặc Lupa chủ động đánh: Brant FUA 42% ATK (sát thương FUA -25%), hồi đội 3%, +1 Bravo. Đủ cả hai: +15% hồi máu và khiên. 3 Fusion Combo: đòn chủ động kế tiếp của bộ ba +50% sát thương.",
          { mechanicRef: "bravo", metadata: { triggers: [g("br_basic", { actionType: ["basic"] }, 1), g("br_skill", { skillId: ["brant.skill"] }, 2), g("br_ult", { actionType: ["ultimate"] }, 4),
            { id: "br_defeat", event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: [{ type: "unique_counter_reset", mechanicId: "bravo", key: "stacks", reason: "defeated" }] }] } })
      ] });
  })();

  /* ===== HYSILENS (all numbers live in HY_CFG) ===== */
  var HY_CFG = root.GA_HY_CFG = { atk: 200, ultCost: 115, basic: 0.9, skill: 1.2, adjacent: 0.6, cd: 2, vuln: 20, vulnTurns: 2, ult: 1.2, detonate: 0.8,
    zoneTurns: 3, zoneDef: 15, zoneAtk: 10, zoneDet: 25, echo: 0.25, echoCap: 6, echoEnergy: 2, chorus: 10, dot: 0.2, dotTurns: 2, res: 6, resMax: 4 };
  var HYSILENS_PLAYABLE = (function (K) {
    function p(x) { return Math.round(x * 100) + "%"; }
    function dmg(v, t) { return [{ id: "dmg", type: "damage", value: v, target: t }]; }
    function note(id, name, text, event, relation, type, extra) {
      var o = { id: "hysilens." + id, name: name, type: "passive", targetType: "none", description: text, effects: [] };
      if (event) o.metadata = { triggers: [Object.assign({ id: "hy_" + id, event: event, relation: relation, actions: [{ type: type }] }, extra || {})] };
      return o;
    }
    return { id: "hsr.hysilens", name: "Hysilens", gameId: "hsr", rarity: 5, element: "physical", primaryRole: "support", roleTags: ["sub_dps"],
      description: "A siren knight who conducts the tide: she layers damage over time and lets every wound sing.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Hysilens (Honkai: Star Rail). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Sub-DPS / DoT Support" }, baseStats: { hp: 1080, atk: K.atk, def: 88, spd: 104, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        { id: "hysilens.basic", name: "Aeolian Mode: Echoes in Still Waters", type: "basic", targetType: "single_enemy", spCost: 0,
          description: "Deals " + p(K.basic) + " ATK Physical damage to one enemy. Sirenic Serenade then inflicts a DoT on it.", effects: dmg(K.basic, "single_enemy") },
        { id: "hysilens.skill", name: "Overtone Hum: Chorus After Dark Tides", type: "skill", targetType: "single_enemy", spCost: 1, cooldown: K.cd,
          description: "Costs 1 SP. Deals " + p(K.skill) + " ATK Physical damage to the target and " + p(K.adjacent) + " ATK to adjacent enemies, inflicts a DoT on each, and makes them take +" + K.vuln + "% DoT damage for " + K.vulnTurns + " turns. Cooldown " + K.cd + " turns.",
          effects: dmg(K.skill, "single_enemy"), metadata: { onAttack: [{ type: "hy_skill" }] } },
        { id: "hysilens.ult", name: "Maelstrom Rhapsody", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: K.ultCost,
          description: "Costs " + K.ultCost + " Energy. Deals " + p(K.ult) + " ATK Physical damage to all enemies and deploys a Zone for " + K.zoneTurns + " of Hysilens' turns, then triggers every DoT on them for " + p(K.detonate) + " of one tick. In the Zone enemies have -" + K.zoneDef + "% DEF, -" + K.zoneAtk + "% ATK and take +" + K.zoneDet + "% damage from DoT detonations (Kafka's included).",
          effects: dmg(K.ult, "all_enemies"), metadata: { onAttack: [{ type: "hy_ult" }] } },
        note("talent", "Sirenic Serenade", "Talent: after any ally attacks (Hysilens included), each enemy hit gets one of Wind Shear, Bleed, Burn or Shock, preferring one it does not have. Each deals " + p(K.dot) + " ATK per turn for " + K.dotTurns + " turns.", "AFTER_ATTACK", "self_or_ally", "hy_talent"),
        note("zone", "Banquet of the Deep", "Zone: each time a DoT damages an enemy inside it, Hysilens echoes " + p(K.echo) + " ATK Physical damage and gains " + K.echoEnergy + " Energy. Up to " + K.echoCap + " echoes per enemy between her turns. Echoes are not DoT and never trigger echoes."),
        note("resonance", "Fiddle of Pearls", "Passive: +" + K.res + "% damage for each different DoT type on the most afflicted enemy, up to " + K.resMax + ". While Hysilens stands, allies' DoT deals +" + K.chorus + "%.", "TURN_START", "self", "hy_turn"),
        note("technique", "At Ocean's Abode", "Battle start: inflicts one DoT on every enemy.", "BATTLE_START", "any", "hy_open"),
        note("fade", "Ebb Tide", "The Zone ends after its last turn.", "TURN_END", "self", "hy_end"),
        note("down", "Silent Sea", "The Zone and the chorus end when Hysilens is defeated.", "AFTER_ALLY_DEFEAT", "self", "hy_down", { whileDefeated: true })
      ] };
  })(HY_CFG);

  /* ===== BLACK SWAN (all numbers live in BS_CFG) ===== */
  var BS_CFG = root.GA_BS_CFG = { atk: 195, ultCost: 120, basic: 0.9, skill: 1.15, adjacent: 0.55, ult: 1.1, def: 18, defTurns: 3, epiTurns: 2, vuln: 15, det: 20, dot: 0.05, max: 12 };
  var BLACKSWAN_PLAYABLE = (function (K, D) {
    function sk(id, name, type, target, sp, i, mult, act, extra) { return Object.assign({ id: "blackswan." + id, name: name, type: type, targetType: target, spCost: sp, description: D[i], effects: [{ id: "dmg", type: "damage", value: mult, target: target }], metadata: { onAttack: [{ type: act }] } }, extra || {}); }
    return { id: "hsr.blackswan", name: "Black Swan", gameId: "hsr", rarity: 5, element: "wind", primaryRole: "support", roleTags: ["sub_dps"], description: D[0],
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Black Swan (Honkai: Star Rail). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Sub-DPS / DoT Support" }, baseStats: { hp: 1070, atk: K.atk, def: 86, spd: 102, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        sk("basic", "Percipience, Silent Dawnning", "basic", "single_enemy", 0, 1, K.basic, "bs_basic"),
        sk("skill", "Decadence, False Twilight", "skill", "single_enemy", 1, 2, K.skill, "bs_skill", { cooldown: 2 }),
        sk("ult", "Bliss of Otherworld's Embrace", "ultimate", "all_enemies", 0, 3, K.ult, "bs_ult", { energyCost: K.ultCost }),
        { id: "blackswan.talent", name: "Loom of Fate's Caprice", type: "passive", targetType: "none", description: D[4], effects: [] }
      ] };
  })(BS_CFG, ["A Memokeeper who reads fate in tarot: every affliction feeds her Arcana.", "Deals 90% ATK Wind damage to one enemy and adds 1 Arcana.", "Costs 1 SP. Deals 115% ATK Wind damage to the target and 55% ATK to adjacent enemies, adds 2 Arcana and lowers their DEF by 18% for 3 turns. Cooldown 2 turns.", "Costs 120 Energy. Deals 110% ATK Wind damage to all enemies, adds 3 Arcana and inflicts Epiphany for 2 turns: +15% damage taken, +20% damage from DoT detonations (Kafka's included), and Arcana is not consumed.", "Passive: Arcana is a Wind DoT dealing 5% ATK per stack each turn, up to 12 stacks per enemy. After it ticks, half the stacks (rounded down) are consumed, then +1 is gained per other DoT on that enemy (up to 3). Detonations such as Kafka's trigger Arcana without consuming or adding stacks."]);

  /* ===== JIAOQIU (all numbers live in JQ_CFG) ===== */
  var JQ_CFG = root.GA_JQ_CFG = { atk: 200, ultCost: 110, basic: 0.9, skill: 1.3, adjacent: 0.6, ult: 1.4, max: 5, turns: 3, vuln: 4, atkDown: 3, ultTaken: 15, field: 3 };
  var JIAOQIU_PLAYABLE = (function (K, D) {
    function sk(id, name, type, target, sp, i, mult, extra) { return Object.assign({ id: "jiaoqiu." + id, name: name, type: type, targetType: target, spCost: sp, description: D[i], effects: [{ id: "dmg", type: "damage", value: mult, target: target }] }, extra || {}); }
    function note(id, name, event, relation, type, extra) { return { id: "jiaoqiu." + id, name: name, type: "passive", targetType: "none", description: D[4], effects: [], metadata: { triggers: [Object.assign({ id: "jq_" + id, event: event, relation: relation, actions: [{ type: type }] }, extra || {})] } }; }
    return { id: "hsr.jiaoqiu", name: "Jiaoqiu", gameId: "hsr", rarity: 5, element: "fire", primaryRole: "support", roleTags: ["sub_dps"], description: D[0],
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Jiaoqiu (Honkai: Star Rail). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Debuff Support / Sub-DPS" }, baseStats: { hp: 1060, atk: K.atk, def: 86, spd: 103, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        sk("basic", "Heart Afire", "basic", "single_enemy", 0, 1, K.basic),
        sk("skill", "Scorch Onslaught", "skill", "single_enemy", 1, 2, K.skill, { metadata: { onAttack: [{ type: "jq_skill" }] } }),
        sk("ult", "Pyrograph Arcanum", "ultimate", "all_enemies", 0, 3, K.ult, { energyCost: K.ultCost, metadata: { onAttack: [{ type: "jq_ult" }] } }),
        note("talent", "Quartet Finesse, Octave Finery", "AFTER_ATTACK", "ally", "jq_talent", { limitPerTurn: 1 }),
        note("fade", "Fading Embers", "TURN_END", "self", "jq_end"),
        note("down", "Cold Furnace", "AFTER_ALLY_DEFEAT", "self", "jq_down", { whileDefeated: true })
      ] };
  })(JQ_CFG, ["A fox-fire alchemist who simmers enemies with Ashen Roast and fuels allied burst damage.", "Deals 90% ATK Fire damage to one enemy.", "Costs 1 SP. Deals 130% ATK Fire damage to the target and 60% ATK to adjacent enemies. Adds 2 Ashen Roast to the target and 1 to adjacent enemies.", "Costs 110 Energy. Deals 140% ATK Fire damage to all enemies, adds 2 Ashen Roast and raises a fox-fire barrier for 3 of Jiaoqiu's turns: enemies take +15% Ultimate damage.", "When an ally attacks an enemy with Ashen Roast, add 1 stack (once per turn). Each stack (max 5, 3 turns): +4% damage taken, -3% ATK. Debuffs grant Acheron 1 Slashed Dream, at most once per action."]);

  /* ===== SILVER WOLF (all numbers live in SW_CFG) ===== */
  var SW_CFG = root.GA_SW_CFG = { atk: 190, ultCost: 110, basic: 0.9, skill: 1.3, ult: 2.6, bug: { def: -18, atk: -12, spd: -10 }, ultDef: -30, implant: 10, res: 12 };
  var SILVERWOLF_PLAYABLE = (function (K, D) {
    function sk(id, name, type, sp, i, mult, extra) { return Object.assign({ id: "silverwolf." + id, name: name, type: type, targetType: "single_enemy", spCost: sp, description: D[i], effects: [{ id: "dmg", type: "damage", value: mult, target: "single_enemy" }], metadata: { onAttack: [{ type: "sw_" + id }] } }, extra || {}); }
    return { id: "hsr.silverwolf", name: "Silver Wolf", gameId: "hsr", rarity: 5, element: "quantum", primaryRole: "support", roleTags: ["sub_dps"], description: D[0],
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Silver Wolf (Honkai: Star Rail). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Debuff Support / Hybrid" }, baseStats: { hp: 1060, atk: K.atk, def: 84, spd: 107, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        sk("basic", "System Warning", "basic", 0, 1, K.basic),
        sk("skill", "Allow Changes?", "skill", 1, 2, K.skill, { cooldown: 2 }),
        sk("ult", "User Banned", "ultimate", 0, 3, K.ult, { energyCost: K.ultCost }),
        { id: "silverwolf.talent", name: "Awaiting System Response...", type: "passive", targetType: "none", description: D[4], effects: [] }
      ] };
  })(SW_CFG, ["A genius hacker who edits the battle's code: her Bugs break enemy stats so every ally hits harder.", "Deals 90% ATK Quantum damage to one enemy and applies one Bug it does not have (DEF, then ATK, then SPD) for 2 turns.", "Costs 1 SP. Deals 130% ATK Quantum damage to one enemy, applies all three Bugs for 3 turns and Weakness Implant (+10% damage taken) for 2 turns. Cooldown 2 turns.", "Costs 110 Energy. Deals 260% ATK Quantum damage to one enemy, then raises DEF Bug to -30% DEF, lowers damage resistance (+12% damage taken) for 2 turns and refreshes all Bugs to 3 turns. DEF Bug never stacks.", "Passive Bug: ATK Bug -12% ATK, DEF Bug -18% DEF, SPD Bug -10% SPD. One of each per target. Debuffs grant Acheron 1 Slashed Dream, at most once per action."]);

  /* ===== ZHEZHI (all numbers live in ZZ_CFG) ===== */
  var ZZ_CFG = root.GA_ZZ_CFG = { atk: 195, ultCost: 125, basic: 1.0, skill: 1.5, ult: 2.0, assist: 0.6, max: 3, turns: 2, skillBuff: 20, teamBuff: 15 };
  var ZHEZHI_PLAYABLE = (function (K, D) {
    function sk(id, name, type, target, sp, i, mult, extra) { return Object.assign({ id: "zhezhi." + id, name: name, type: type, targetType: target, spCost: sp, description: D[i], effects: [{ id: "dmg", type: "damage", value: mult, target: target }] }, extra || {}); }
    return { id: "wuwa.zhezhi", name: "Zhezhi", gameId: "wuwa", rarity: 5, element: "glacio", primaryRole: "support", roleTags: ["sub_dps"], description: D[0],
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Zhezhi (Wuthering Waves). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Sub-DPS / Spectro Support" }, baseStats: { hp: 1060, atk: K.atk, def: 86, spd: 105, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        sk("basic", "Dimming Brush", "basic", "single_enemy", 0, 1, K.basic),
        sk("skill", "Manifestation", "skill", "single_enemy", 1, 2, K.skill, { metadata: { onAttack: [{ type: "zz_skill" }] } }),
        sk("ult", "Living Canvas", "ultimate", "all_enemies", 0, 3, K.ult, { energyCost: K.ultCost, metadata: { onAttack: [{ type: "zz_ult" }] } }),
        { id: "zhezhi.passive", name: "Ink Spirits", type: "passive", targetType: "none", description: D[4], effects: [], metadata: { triggers: [{ id: "zz_assist", event: "AFTER_ATTACK", relation: "ally", actions: [{ type: "zz_assist" }] }] } }
      ] };
  })(ZZ_CFG, ["A painter whose ink swallows come to life and fight beside her allies; the ideal partner for Jinhsi.", "Deals 100% ATK Glacio damage to one enemy. +20 Energy.", "Costs 1 SP. Deals 150% ATK Glacio damage to one enemy. One ally (Jinhsi first, otherwise the highest ATK) gains +20% Skill damage for 2 turns. Creates 3 Ink Spirits.", "Costs 125 Energy. Deals 200% ATK Glacio damage to all enemies. Creates 3 Ink Spirits and grants non-physical allies +15% damage for 2 turns.", "Holds up to 3 Ink Spirits. When an ally attacks, one Ink Spirit joins for 60% ATK Glacio damage (once per ally action, never chains). Each hit counts as non-physical damage and grants Jinhsi +1 Incandescence."]);

  /* ===== VERINA (numbers live in VR_CFG) ===== */
  var VR_CFG = root.GA_VR_CFG = { atk: 170, ultCost: 110, basic: 1.0, skillHeal: 17, atkBuff: 25, ultHeal: 20, dmgBuff: 25, photoHeal: 6.15, saveHeal: 15, saveShield: 10, turns: 2 };
  var VERINA_PLAYABLE = (function (K, D) {
    function buff(id, t, value, kind, eid, label) { return { id: id, type: t, value: value, duration: K.turns, target: t === "debuff" ? "all_enemies" : "all_allies", stack: { mode: "refresh", max: 1 }, config: { kind: kind, effectId: eid, metadata: { label: label } } }; }
    function heal(pct) { return { id: "heal", type: "heal", value: { kind: "percent", amount: pct }, target: "all_allies" }; }
    return { id: "wuwa.verina", name: "Verina", gameId: "wuwa", rarity: 5, element: "spectro", primaryRole: "support", roleTags: [], description: D[0],
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Verina (Wuthering Waves). Numbers are game-balance values, not official data.",
      metadata: { roleLabel: "Healer / Universal Support" }, baseStats: { hp: 1150, atk: K.atk, def: 94, spd: 103, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        { id: "verina.basic", name: "Cultivation", type: "basic", targetType: "single_enemy", spCost: 0, description: D[1], effects: [{ id: "dmg", type: "damage", value: K.basic, target: "single_enemy" }] },
        { id: "verina.skill", name: "Botany Experiment", type: "skill", targetType: "all_allies", spCost: 1, description: D[2], metadata: { noHealEnergy: true }, effects: [heal(K.skillHeal), buff("atk", "buff", K.atkBuff, "atk", "vr_atk", "Verina ATK")] },
        { id: "verina.ult", name: "Arboreal Flourish", type: "ultimate", targetType: "all_allies", spCost: 0, energyCost: K.ultCost, description: D[3], metadata: { noHealEnergy: true }, effects: [heal(K.ultHeal), buff("dmg", "buff", K.dmgBuff, "damage_dealt", "vr_dmg", "Verina DMG"), buff("photo", "debuff", 0.001, "healing_received", "vr_photo", "Photosynthesis")] },
        { id: "verina.passive", name: "Grace of Life", type: "passive", targetType: "none", description: D[4], effects: [], metadata: { triggers: [
          { id: "vr_photo_ally", event: "AFTER_ATTACK", relation: "ally", actions: [{ type: "vr_photo" }] },
          { id: "vr_photo_self", event: "AFTER_ATTACK", relation: "self", actions: [{ type: "vr_photo" }] }] } }
      ] };
  })(VR_CFG, ["A botanist whose Spectro flora heals and empowers the whole team; a trusted partner for Jinhsi.", "Deals 100% ATK Spectro damage to one enemy. +20 Energy.", "Costs 1 SP. Heals all allies for 22% Max HP and grants ATK +25% for 2 turns. +30 Energy.", "Costs 110 Energy. Heals all allies for 26% Max HP, grants DMG +25% and applies Photosynthesis to all enemies for 2 turns. Allies attacking a Photosynthesis target heal 8% Max HP.", "Once per battle, saves another ally from lethal damage: heals 19.5% Max HP and grants a 10% Max HP shield. Does not work on Verina herself."]);

  var RUANMEI_PLAYABLE = (function () {
    function mark(eid, n) { return [{ id: "mark", type: "buff", value: 0.001, duration: n, target: "all_allies", stack: { mode: "refresh", max: 1 }, config: { kind: "healing_received", effectId: eid, metadata: { label: "Ruan Mei" } } }]; }
    function tr(id, ev, rel, act, extra) { return Object.assign({ id: id, event: ev, relation: rel, actions: [{ type: act }] }, extra || {}); }
    return { id: "hsr.ruanmei", name: "Ruan Mei", gameId: "hsr", rarity: 5, element: "ice", primaryRole: "support", roleTags: [], description: "A Harmony scholar whose zither and plum blossoms empower the team and master Weakness Break.",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Ruan Mei (Honkai: Star Rail). Game-balance values.",
      metadata: { roleLabel: "Team Buffer / Break Support" }, baseStats: { hp: 1100, atk: 165, def: 90, spd: 104, critRate: 5, critDmg: 50 }, energy: { start: 0, max: 120, ultCost: 120 },
      skills: [
        { id: "ruanmei.basic", name: "Threading Fragrance", type: "basic", targetType: "single_enemy", spCost: 0, description: "Deals 100% ATK Ice damage to one enemy. +1 SP, +20 Energy, reduces 10 Toughness.", effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }], metadata: { toughness: 10 } },
        { id: "ruanmei.skill", name: "String Sings Slow Swirls", type: "skill", targetType: "all_allies", spCost: 1, description: "Costs 1 SP. All allies gain +20% DMG and +40% Break Effect for 3 of Ruan Mei's turns. Does not stack. +30 Energy. While this Break Effect is active, allies also deal +30% Toughness, Break and Super Break DMG (no stacking).", effects: mark("rm_cast_s", 1) },
        { id: "ruanmei.ult", name: "Petals to Stream, Repose in Dream", type: "ultimate", targetType: "all_allies", spCost: 0, energyCost: 120, description: "Costs 120 Energy. All allies gain +20% RES PEN for 2 turns. Allies who break Toughness extend Broken by 1 turn. Does not stack.", effects: mark("rm_cast_u", 1) },
        { id: "ruanmei.talent", name: "Somatotypical Helix", type: "passive", targetType: "none", effects: [], description: "While Ruan Mei is alive, all allies gain SPD +10%. Allies dealing Break DMG restore 5 Energy (once per action). Battle start: all allies gain +20% Break Effect for 2 turns. While this Break Effect is active, allies also deal +30% Toughness, Break and Super Break DMG (no stacking).",
          metadata: { triggers: [tr("rm_open", "BATTLE_START", "any", "rm_open"), tr("rm_s", "AFTER_SKILL", "self", "rm_skill"), tr("rm_u", "AFTER_ULTIMATE", "self", "rm_ult"), tr("rm_ts", "TURN_START", "any", "rm_sync"), tr("rm_te", "TURN_END", "any", "rm_sync"), tr("rm_d", "AFTER_ALLY_DEFEAT", "self", "rm_sync", { whileDefeated: true })] } }
      ] };
  })();

  var TINGYUN_PLAYABLE = (function () {
    function sk(id, name, type, target, text, fx, x) { return Object.assign({ id: "tingyun." + id, name: name, type: type, targetType: target, spCost: 0, description: text, effects: fx }, x || {}); }
    function mark(e) { return [{ id: "mark", type: "buff", value: 0.001, duration: 1, target: "single_ally", config: { kind: "healing_received", effectId: e } }]; }
    function tr(e, rel, a) { return { id: a + rel, event: e, relation: rel, actions: [{ type: a }] }; }
    return { id: "hsr.tingyun", name: "Tingyun", gameId: "hsr", rarity: 4, element: "lightning", primaryRole: "support", roleTags: ["support"],
      baseStats: { hp: 1000, atk: 150, def: 85, spd: 112, critRate: 5, critDmg: 50 }, energy: { start: 0, max: 130, ultCost: 130 },
      skills: [ sk("basic", "Dislodged", "basic", "single_enemy", "Deals 100% ATK Lightning damage to one enemy.", [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }], { metadata: { toughness: 10 } }),
        sk("skill", "Amicable Scent", "skill", "single_ally", "Costs 1 SP. One ally gains Benediction for 3 turns: ATK +30%, attacks deal extra Lightning damage. Only one ally at a time.", mark("ty_cs"), { spCost: 1 }),
        sk("ult", "Amidst the Rejoicing Clouds", "ultimate", "single_ally", "One ally restores 50 Energy and gains DMG +30% for 2 turns.", mark("ty_cu"), { energyCost: 130 }),
        sk("talent", "Violet Sparknado", "passive", "none", "Talent: while an ally has Benediction, Tingyun's attacks deal extra Lightning damage. Passive: Skill and Ultimate restore 10 extra Energy to Tingyun.", [], { metadata: { triggers: [tr("AFTER_SKILL", "self", "ty_skill"), tr("AFTER_ULTIMATE", "self", "ty_ult"), tr("AFTER_ATTACK", "self", "ty_hit"), tr("AFTER_ATTACK", "ally", "ty_hit")] } }) ] };
  })();

  var SUNDAY_PLAYABLE = (function () {
    function sk(id, name, type, target, text, fx, x) { return Object.assign({ id: "sunday." + id, name: name, type: type, targetType: target, spCost: 0, description: text, effects: fx }, x || {}); }
    function mark(e) { return [{ id: "mark", type: "buff", value: 0.001, duration: 1, target: "single_ally", config: { kind: "healing_received", effectId: e } }]; }
    function tr(e, a) { return { id: a, event: e, relation: "self", actions: [{ type: a }] }; }
    return { id: "hsr.sunday", name: "Sunday", gameId: "hsr", rarity: 5, element: "imaginary", primaryRole: "support", roleTags: ["support"],
      baseStats: { hp: 1150, atk: 160, def: 95, spd: 101, critRate: 5, critDmg: 50 }, energy: { start: 0, max: 130, ultCost: 130 },
      skills: [ sk("basic", "Gleaming Admonition", "basic", "single_enemy", "Deals 100% ATK Imaginary damage to one enemy.", [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }], { metadata: { toughness: 10 } }),
        sk("skill", "Benison of Paper and Rites", "skill", "single_ally", "Costs 1 SP. One ally gains CRIT Rate +20% and CRIT DMG +40% for 3 turns. Action Advance 100%: that ally acts right after Sunday, then their own summon acts (cannot pull Sunday). 50% chance to refund 1 SP to the team (up to max SP).", mark("su_cs"), { spCost: 1 }),
        sk("ult", "Ode to Caress and Cicatrix", "ultimate", "single_ally", "One ally restores 25% Max Energy (at least 30), gains DMG +30% and CRIT DMG +20% for 3 turns.", mark("su_cu"), { energyCost: 130 }),
        sk("talent", "The Sorrowing Body", "passive", "none", "Allies with summons also gain DMG +20% from Skill. Summons of the pulled ally act right after them (Jing Yuan: Lightning-Lord keeps its current stacks).", [], { metadata: { triggers: [tr("AFTER_SKILL", "su_skill"), tr("AFTER_ULTIMATE", "su_ult"), tr("AFTER_ATTACK", "su_hit")] } }) ] };
  })();

  /* ===== GALLAGHER ===== */
  var GALLAGHER_PLAYABLE = (function (D) {
    function sk(id, name, type, target, i, fx, extra) { return Object.assign({ id: "gallagher." + id, name: name, type: type, targetType: target, spCost: 0, description: D[i], effects: fx }, extra || {}); }
    function dmg(v, t) { return { id: "dmg", type: "damage", value: v, target: t }; }
    function when(t) { return [{ type: t, params: {} }]; }
    function tr(id, ev, rel) { return { id: id, event: ev, relation: rel, actions: [{ type: id }] }; }
    return { id: "hsr.gallagher", name: "Gallagher", gameId: "hsr", rarity: 4, element: "fire", primaryRole: "support", roleTags: [], description: D[0],
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Gallagher (Honkai: Star Rail).",
      metadata: { roleLabel: "Healer / Debuffer" }, baseStats: { hp: 1300, atk: 180, def: 95, spd: 101, critRate: 5, critDmg: 50 }, energy: { start: 0, max: 110, ultCost: 110 },
      skills: [
        sk("basic", "Corkage Fee", "basic", "single_enemy", 1, [dmg(1, "single_enemy")], { conditions: when("gl_plain"), metadata: { toughness: 10 } }),
        sk("basic_enhanced", "Nectar Blitz", "basic", "single_enemy", 4, [{ id: "down", type: "debuff", value: -15, duration: 2, target: "single_enemy", stack: { mode: "refresh", max: 1 }, config: { kind: "atk", effectId: "gl_atkdown", metadata: { label: "Nectar ATK -15%" } } }, dmg(2, "single_enemy")], { conditions: when("gl_nectar"), metadata: { toughness: 20 } }),
        sk("skill", "Special Brew", "skill", "single_ally", 2, [{ id: "heal", type: "heal", value: { kind: "flat", amount: 470 }, target: "single_ally" }], { spCost: 1, metadata: { noHealEnergy: true } }),
        sk("ult", "Champagne Etiquette", "ultimate", "all_enemies", 3, [{ id: "besot", type: "debuff", value: 0.001, duration: 2, target: "all_enemies", stack: { mode: "refresh", max: 1 }, config: { kind: "damage_received", effectId: "gl_besotted", metadata: { label: "🍸 Besotted", breakTakenPct: 15 } } }, dmg(1.5, "all_enemies"), { id: "adv", type: "advance_forward", value: 100, target: "self" }], { energyCost: 110, metadata: { toughness: 20, toughnessOthers: 20 } }),
        sk("talent", "Tipsy Tussle", "passive", "none", 5, [], { metadata: { triggers: [tr("gl_hit", "AFTER_ATTACK", "any"), tr("gl_cleanse", "AFTER_SKILL", "self"), tr("gl_prime", "AFTER_ULTIMATE", "self")] } })
      ] };
  })(["A laid-back Fire bartender who heals the team and punishes Broken foes.", "Deals 100% ATK Fire damage to one enemy. +1 SP, +20 Energy. Toughness -10.", "Costs 1 SP. Heals one ally for 611 HP and removes 1 debuff. +30 Energy.", "Costs 110 Energy. Deals 150% ATK Fire damage to all enemies, Toughness -20, applies Besotted for 2 turns. Gallagher acts immediately and his next Basic becomes Nectar Blitz.", "Deals 200% ATK Fire damage, Toughness -20, ATK -15% for 2 turns. Heals the team for 13% of Gallagher's Max HP + 130. +1 SP, +20 Energy.", "Allies who attack a Besotted enemy heal 10.4% of Gallagher's Max HP + 104. Besotted enemies take 15% more Break damage. Does not stack."]);

  globalThis.gaMgCost = function (a) {
    var r = a.currentHP * 100 / a.maxHP;
    var v = r > 50 ? 120 : r === 50 ? 100 : r >= 30 ? 90 + (r - 30) / 2 : r >= 10 ? 60 + (r - 10) * 1.5 : 60;
    return Math.ceil(v - 1e-9);
  };
  globalThis.gaMgMad = function (a) { return (a.statusEffects || []).some(function (e) { return e.effectId === "mg_madness"; }); };
globalThis.gaMgHidden = function (a, id) { if (id === "castorice.skill") return !!a.metadata.caNW; if (id === "castorice.skill_enhanced") return !a.metadata.caNW; if (globalThis.GA_T) return false; return (globalThis.gaMgMad(a) ? ["megumi.basic", "megumi.skill", "megumi.ult"] : ["megumi.serpent", "megumi.elephant", "megumi.chimera"]).indexOf(id) >= 0; };
globalThis.gaMgMissing = function (a, chars) {
    var team = chars.filter(function (c) { return c.teamId === a.teamId; }), m = [], cost = globalThis.gaMgCost(a);
    if (!globalThis.gaMgMad(a)) m.push("Madness");
  if (a.currentEnergy < cost) m.push("Energy " + Math.floor(a.currentEnergy) + "/" + cost);
    if (!team.some(function (c) { return !c.defeated && c.currentHP < c.maxHP * 0.5; })) m.push("an ally below 50% HP");
    return m;
  };
  var JJK = (function () {
    var vi = {};
    function sk(id, name, type, tt, fx, en, v, extra) { vi[id] = v; return Object.assign({ id: id, name: name, type: type, targetType: tt, spCost: 0, description: en, effects: fx }, extra || {}); }
    function dmg(v, t) { return { id: "dmg", type: "damage", value: v, target: t }; }
    function ch(id, name, el, st, desc, skills, md) { return { id: id, name: name, gameId: "jjk", rarity: 5, element: el, primaryRole: "main_dps", description: desc, dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Jujutsu Kaisen.", metadata: md, baseStats: st, energy: { start: 0, max: 120, ultCost: 120 }, skills: skills }; }
    var megumi = ch("jjk.megumi", "Megumi Fushiguro", "lightning", { hp: 1100, atk: 220, def: 85, spd: 99, critRate: 20, critDmg: 75 }, "Ten Shadows user who can sacrifice the team to call Mahoraga.", [
      sk("megumi.basic", "Divine Dog: Totality", "basic", "single_enemy", [dmg(1.2, "single_enemy")], "120% ATK to one enemy. +1 SP, +20 Energy.", "Gây 120% ATK lên 1 mục tiêu. +1 SP, +20 Năng lượng."),
      sk("megumi.skill", "Nue", "skill", "single_enemy", [dmg(1.6, "single_enemy"), { id: "shock", type: "debuff", value: 0.5, duration: 2, target: "single_enemy", stack: { mode: "stack", max: 2 }, config: { kind: "damage_over_time", effectId: "mg_shock", metadata: { label: "Shock" } } }], "1 SP. 160% ATK to the target and one other enemy; Shock (50% ATK per turn, 2 turns, max 2 stacks). +40 Energy.", "Tốn 1 SP. 160% ATK lên 2 địch; Shock (50% ATK mỗi lượt, 2 lượt, tối đa 2 cộng dồn). +40 Năng lượng.", { spCost: 1 }),
      sk("megumi.ult", "Madness", "ultimate", "self", [{ id: "e", type: "energy_mod", value: 1, target: "self" }], "100 Energy. Lose 15% Max HP (min 1 HP), enter Madness for 3 turns with 30 Energy and act again. Energy becomes 0 when Madness ends.", "100 Năng lượng. Mất 15% HP tối đa (còn ít nhất 1 HP), vào trạng thái Điên Loạn 3 lượt với 30 Năng lượng và hành động ngay. Hết Điên Loạn thì Năng lượng về 0.", { energyCost: 100 }),
sk("megumi.serpent", "Great Serpent", "basic", "single_enemy", [dmg(1.3, "single_enemy"), { id: "bleed", type: "debuff", value: 0.5, duration: 2, target: "single_enemy", stack: { mode: "stack", max: 2 }, config: { kind: "damage_over_time", effectId: "mg_bleed", metadata: { label: "Bleed" } } }], "Madness. 130% ATK to the target and one other enemy; Bleed (50% ATK per turn, 2 turns, max 2 stacks). +1 SP, +20 Energy.", "Điên Loạn. 130% ATK lên 2 địch; Chảy Máu (50% ATK mỗi lượt, 2 lượt, tối đa 2 cộng dồn). +1 SP, +20 Năng lượng."),
sk("megumi.elephant", "Max Elephant", "skill", "all_enemies", [dmg(2.2, "all_enemies"), { id: "down", type: "debuff", value: -15, duration: 2, target: "all_enemies", stack: { mode: "refresh" }, config: { kind: "def", effectId: "mg_defdown" } }], "Madness. 1 SP. 220% ATK to all enemies, DEF -15% for 2 turns. +30 Energy.", "Điên Loạn. Tốn 1 SP. 220% ATK toàn địch, giảm 15% DEF trong 2 lượt. +30 Năng lượng.", { spCost: 1 }),
sk("megumi.chimera", "Chimera Shadow Garden", "ultimate", "self", [{ id: "e", type: "energy_mod", value: 1, target: "self" }], "Madness. Free, keeps the turn. 200% ATK to all enemies after the DEF cut. Ends Madness (Energy 0). 2 turns: ATK +20%, CRIT Rate +10%, dodge 30%; all enemies SPD -5%, DEF -10%.", "Điên Loạn. Miễn phí, không mất lượt. Gây 200% ATK lên toàn địch sau khi giảm DEF. Kết thúc Điên Loạn (Năng lượng 0). 2 lượt: ATK +20%, Tỉ lệ bạo kích +10%, né 30%; toàn địch giảm 5% SPD và 10% DEF.", { energyCost: 0 }),
sk("megumi.passive", "Shadow Evasion", "passive", "none", [], "20% to dodge a direct hit, negating its effects and Toughness damage, then counter for 100% ATK and +20 Energy.", "20% né đòn trực tiếp, vô hiệu hiệu ứng và sát thương Khiên, phản công 100% ATK, +20 Năng lượng."),
sk("megumi.mahoraga", "Eight-Handled Sword: Mahoraga", "ultimate", "self", [{ id: "e", type: "energy_mod", value: 1, target: "self" }], "Costs 120 Energy (less below 50% Megumi HP, down to 60). Needs someone on the team below 50% HP. Once per battle: permanently sacrifices the team for Mahoraga. Only usable during Madness.", "Tốn 120 Năng lượng (giảm khi HP Megumi từ 50% trở xuống, tối thiểu 60). Cần có người trong đội dưới 50% HP. 1 lần/trận: hiến tế cả đội (không thể hồi sinh) để gọi Mahoraga. Chỉ dùng được khi Điên Loạn.")
    ], { vi: vi });
    var maho = ch("jjk.mahoraga", "Mahoraga", "physical", { hp: 3800, atk: 300, def: 115, spd: 109, critRate: 30, critDmg: 90 }, "Divine General. Regenerates and adapts to each attack. Passive (once per battle): the first time he drops below 1500 HP, for 1 turn he takes 50% less damage from attacks and heals 2% Max HP each time he is hit.", [
      sk("maho.basic", "Sword of Extermination", "basic", "single_enemy", [dmg(1.5, "single_enemy")], "150% ATK, +100% ATK against shields; Hemorrhage (healing -70%, 3 turns). +1 SP, +20 Energy. Passive: heals 20% Max HP after each own turn and gains +15% damage per action (permanent); adapts to each enemy ability (-25/50/75%), healing 5% per new level.", "150% ATK, thêm 100% ATK nếu có Khiên; Xuất huyết (giảm 70% hồi máu, 3 lượt). +1 SP, +20 Năng lượng. Nội tại: hồi 20% HP tối đa cuối lượt, mỗi lượt hành động +15% sát thương (vĩnh viễn); thích nghi từng kỹ năng địch (-25/50/75%), mỗi cấp mới hồi 5% HP."),
      sk("maho.skill", "Earthquake", "skill", "all_enemies", [dmg(1, "all_enemies")], "1 SP. All enemies: 50% ATK + 15% of their Max HP; against shielded targets: 130% ATK + 15% of their Max HP. SPD -10% once per enemy per battle. +30 Energy.", "Tốn 1 SP. Toàn địch: 50% ATK + 15% HP tối đa của mục tiêu; nếu mục tiêu có Khiên: 130% ATK + 15% HP tối đa của mục tiêu. Giảm 10% SPD, 1 lần/địch/trận. +30 Năng lượng.", { spCost: 1 }),
      sk("maho.ult", "World-Cutting Slash", "ultimate", "all_enemies", [dmg(1, "all_enemies")], "Unlocked after 6 Defensive Adaptations. True damage: 45% Max HP, ignores DEF, Shield and defensive buffs. Bleed: 5% Max HP per turn, 2 turns, max 2 stacks. Cooldown: 3 of Mahoraga's turns.", "Mở khóa sau 6 lần Thích nghi phòng thủ. Sát thương chuẩn 45% HP tối đa, bỏ qua DEF, Khiên và buff phòng thủ. Chảy máu 5% HP tối đa mỗi lượt, 2 lượt, tối đa 2 cộng dồn. Hồi chiêu: 3 lượt của Mahoraga.", { energyCost: 0, cooldown: 3 })
    ], { vi: vi, hidden: true });
    return [megumi, maho];
  })();

  /* ===== ZANI ===== */
  var ZN = root.GA_ZN_CFG = { frzMax:5, gain:10, per:15, cost:25, skCost:35, ultBlaze:40, last:2.5, guardMax:3, guardSelf:3, guardTeam:1 };
  (function(){
    function st(v){return {type:"state_is",params:{mechanicId:"state",state:v}};}
    function sk(id,name,type,sp,v,state,desc,x){return Object.assign({id:"zani."+id,name:name,type:type,targetType:"single_enemy",spCost:sp,description:desc,conditions:[st(state)],effects:[{id:"dmg",type:"damage",value:v,target:"single_enemy"}]},x||{});}
    PHASE_8A_PLACEHOLDERS.push({id:"wuwa.zani",name:"Zani",gameId:"wuwa",rarity:5,element:"spectro",primaryRole:"main_dps",roleTags:[],
      description:"Gauntlet fighter who turns Spectro Frazzle into Blaze.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by Zani (Wuthering Waves). Numbers are game-balance values.",
      metadata:{roleLabel:"Main DPS"},baseStats:{hp:1100,atk:210,def:105,spd:106,critRate:40,critDmg:80},energy:{start:0,max:120,ultCost:120},
      uniqueMechanics:[{id:"state",type:"alternate_state",config:{label:"Inferno Mode",states:["normal","inferno"],defaultState:"normal",definitions:{inferno:{label:"Inferno Mode",duration:30,modifiers:[{kind:"atk",amount:30,mode:"percent"}]}}}}],
      skills:[
        sk("basic","Daybreak","basic",0,1.0,"normal","Gauntlets. 100% ATK Spectro to one enemy, gains Energy. Applies 1 Spectro Frazzle (max 5) and gains 10 Blaze."),
        sk("skill","Targeted Action","skill",1,1.7,"normal","Costs 1 SP. 170% ATK Spectro. Shields herself (60% ATK) until her next action. Zani gains 3 Counter stacks and allies gain 1 (max 3 each); each stack counters one attack for 80% of the holder's ATK. Zani's stacks end at her next action. Converts half the target's Frazzle into Blaze (15 each)."),
        {id:"zani.ult",name:"Rekindle",type:"ultimate",targetType:"self",spCost:0,energyCost:120,description:"Costs 120 Energy. Enters Inferno Mode (ATK +30%), acts again sooner; the first Inferno attack gains 40 Blaze.",metadata:{stateChange:{mechanicId:"state",enter:"inferno"}},effects:[{id:"advance",type:"advance_forward",value:100,target:"self"}]},
        sk("basic_enhanced","Heavy Slash","basic",0,1.6,"inferno","Inferno only. 160% ATK plus Blaze bonus. Consumes 25 Blaze."),
        sk("skill_enhanced","Scorching Nightfall","skill",1,2.4,"inferno","Inferno only. Costs 1 SP. 240% ATK plus Blaze bonus to all enemies (up to 4). Consumes 35 Blaze.",{targetType:"all_enemies",effects:[{id:"dmg",type:"damage",value:2.4,target:"all_enemies"}]}),
        {id:"zani.passive",name:"Forte Circuit",type:"passive",targetType:"none",effects:[],description:"Blaze (max 100) from applying or converting Spectro Frazzle raises damage by up to 30% (Inferno: 40% more). When Blaze runs out Zani leaves Inferno; after 2+ Inferno attacks she first unleashes The Last Stand (250% ATK). Counters and extra hits never chain. Zani deals 20% more damage in both forms."}
      ]});
  })();
  /* ===== PHOEBE ===== */
  PHASE_8A_PLACEHOLDERS.push({"id": "wuwa.phoebe", "name": "Phoebe", "gameId": "wuwa", "rarity": 5, "element": "spectro", "primaryRole": "sub_dps", "roleTags": ["support"], "description": "Rectifier wielder who spreads Spectro Frazzle through mirrors of light.", "dataStatus": "unverified", "sourceNote": "Original Gacha Arena kit inspired by Phoebe (Wuthering Waves). Numbers are game-balance values.", "metadata": {"roleLabel": "Sub DPS / Support"}, "baseStats": {"hp": 1050, "atk": 190, "def": 100, "spd": 107, "critRate": 30, "critDmg": 70}, "energy": {"start": 120, "max": 120, "ultCost": 120}, "uniqueMechanics": [{"id": "state", "type": "alternate_state", "config": {"label": "Forte Mode", "states": ["confession", "absolution"], "defaultState": "confession", "persistent": true, "definitions": {"absolution": {"label": "Absolution Mode", "duration": 30, "modifiers": [{"kind": "atk", "amount": 1, "mode": "percent"}]}}}}], "skills": [{"id": "phoebe.basic", "name": "Starflash", "type": "basic", "targetType": "single_enemy", "spCost": 0, "description": "100% ATK Spectro to one enemy, gains Energy.", "effects": [{"id": "dmg", "type": "damage", "value": 1.0, "target": "single_enemy"}]}, {"id": "phoebe.skill", "name": "Ring of Mirrors", "type": "skill", "targetType": "single_enemy", "spCost": 1, "description": "Costs 1 team SP. 150% ATK Spectro. Spectro Frazzle +2 (Confession) or +1 (Absolution), max 5. SPD -10% for 2 turns, once per enemy per battle.", "effects": [{"id": "dmg", "type": "damage", "value": 1.5, "target": "single_enemy"}]}, {"id": "phoebe.ult", "name": "Dawn of Revelation", "type": "ultimate", "targetType": "all_enemies", "spCost": 0, "description": "Costs 120 Energy. 160% ATK Spectro to all enemies. Confession: Frazzle +3, ally Frazzle damage +30% for 2 turns. Absolution: Frazzle +1, personal damage up for 2 turns. Does not stack.", "effects": [{"id": "dmg", "type": "damage", "value": 1.6, "target": "all_enemies"}], "energyCost": 120}, {"id": "phoebe.switch", "name": "Turn of Faith", "type": "ultimate", "targetType": "self", "spCost": 0, "energyCost": 0, "effects": [{"id": "e", "type": "energy_mod", "value": 1, "target": "self"}], "description": "Switch between Confession (support, default) and Absolution (personal damage). Free: Phoebe then takes one Basic Attack or Skill in the same turn. Once per turn."}, {"id": "phoebe.passive", "name": "Forte Circuit", "type": "passive", "targetType": "none", "effects": [], "description": "Spectro Frazzle (max 5) burns for 12% of Phoebe's ATK per stack at the enemy's turn. Each stack she applies gives allied Zani 5 Blaze. Absolution adds 40% damage (70% after Ultimate)."}]});
  /* ===== AUGUSTA (core kit) ===== */
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(id,name,type,tt,sp,v,d){return{id:"augusta."+id,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]};}
    var u=sk("ult","Radiant Sovereign: Judgment of Thunder","ultimate","all_enemies",0,1.8,"EN: 120 Energy. 180% ATK Electro to all enemies. · VI: Tốn 120 Energy. 180% ATK Lôi lên toàn địch.");u.energyCost=120;
    return{id:"wuwa.augusta",name:"Augusta",gameId:"wuwa",rarity:5,element:"electro",primaryRole:"main_dps",roleTags:[],description:"Electro · Broadblade · Main DPS / Chủ lực Lôi.",dataStatus:"unverified",sourceNote:"Custom Gacha Arena kit.",metadata:{roleLabel:"Main DPS"},
      baseStats:{hp:2400,atk:190,def:80,spd:105,critRate:50,critDmg:100},energy:{start:0,max:120,ultCost:120},skills:[
      sk("basic","Sovereign's Edge","basic","single_enemy",0,1,"EN: 100% ATK Electro to one enemy. · VI: 100% ATK Lôi lên một địch."),
      sk("skill","Thunderous Dominion","skill","single_enemy",1,2.2,"EN: 220% ATK Electro to one enemy. · VI: 220% ATK Lôi lên một địch."),u]};
  })());
  /* ===== IUNO ===== */
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(id,name,type,tt,sp,v,d){return{id:"iuno."+id,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]};}
    var u=sk("ult","Moonlit Celestial Dance","ultimate","all_enemies",0,3.5,"EN: 350% ATK Aero to all; +3 Moonlight; team shield 12% Max HP; Heavy +20%. · VI: 350% ATK Phong toàn địch; +3 Moonlight; khiên toàn đội 12% HP; Heavy +20%.");u.energyCost=120;
    return{id:"wuwa.iuno",name:"Iuno",gameId:"wuwa",rarity:5,element:"anemo",primaryRole:"support",roleTags:[],description:"Aero · Sub DPS / Heavy Attack & Shield Support",
      baseStats:{hp:2200,atk:160,def:100,spd:115,critRate:50,critDmg:100},energy:{start:0,max:120,ultCost:120},skills:[
      sk("basic","Lunar Crescent","basic","single_enemy",0,1,"EN: 100% ATK Aero; +1 Moonlight. · VI: 100% ATK Phong; +1 Moonlight."),
      sk("skill","Blessing of the Moon","skill","single_enemy",1,1.5,"EN: 150% ATK Aero; +2 Moonlight; buffs Augusta or the highest-ATK ally (Heavy +30%, shield 15%). · VI: 150% ATK Phong; +2 Moonlight; buff Augusta hoặc đồng minh ATK cao nhất (Heavy +30%, khiên 15%)."),u,
      {id:"iuno.passive",name:"Lunar Protection / Moonlit Coordination",type:"passive",targetType:"none",spCost:0,effects:[],description:"EN: At 6 Moonlight, Lunar Tide fires automatically. Follows up the blessed ally's Skill (max 2). · VI: Đủ 6 Moonlight tự tung Lunar Tide. Phối hợp khi đồng minh được buff dùng Skill (tối đa 2)."}]};
  })());
  /* ===== SHOREKEEPER (numbers in GA_SK_CFG) ===== */
  root.GA_SK_CFG = { tideLead: 30, tideRest: 5, turns: 4, need: 2, cr: 20, cd: 40, bonusHeal: 10, save: 10 };
  PHASE_8A_PLACEHOLDERS.push({id:"wuwa.shorekeeper",name:"The Shorekeeper",gameId:"wuwa",rarity:5,element:"spectro",primaryRole:"support",roleTags:[],description:"A guardian of the Black Shores who heals allies and shelters them within a sea of stars.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by The Shorekeeper (Wuthering Waves). Numbers are game-balance values.",metadata:{roleLabel:"Healer / Support"},
    baseStats:{hp:1180,atk:160,def:95,spd:104,critRate:5,critDmg:50},energy:{start:0,max:120,ultCost:120},skills:[
    {id:"shorekeeper.basic",name:"Origin Calculus",type:"basic",targetType:"single_enemy",description:"80% ATK Spectro to one enemy, gains Energy.",effects:[{id:"dmg",type:"damage",value:0.8,target:"single_enemy"}],spCost:0},
    {id:"shorekeeper.skill",name:"Chaos Theory",type:"skill",targetType:"all_allies",description:"Costs 1 team SP. Heals all allies for 19.5% Max HP; the ally with the lowest HP heals an extra 13%.",effects:[{id:"heal",type:"heal",value:{kind:"percent",amount:15},target:"all_allies"}],spCost:1,metadata:{noHealEnergy:true}},
    {id:"shorekeeper.ult",name:"End Loop",type:"ultimate",targetType:"all_allies",description:"Costs 120 Energy. Heals all allies 26% Max HP and opens a Stellarealm for 4 of Shorekeeper's turns and shields each ally for 10% Max HP: team CRIT Rate +20%. After 2 ally Skills/Ultimates it evolves: CRIT DMG +40%. Does not stack. Firefly gains no CRIT buff.",effects:[{id:"heal",type:"heal",value:{kind:"percent",amount:20},target:"all_allies"}],spCost:0,energyCost:120,metadata:{noHealEnergy:true}},
    {id:"shorekeeper.passive",name:"Superstring Theory",type:"passive",targetType:"none",description:"While Stellarealm is active, an ally taking lethal damage survives with 13% Max HP. Once per ally per battle. Does not protect Shorekeeper.",effects:[]},
    {id:"shorekeeper.tide",name:"Tidal Return",type:"passive",targetType:"none",description:"At the end of a full enemy round (every living enemy has taken a turn), the ally in Slot 1 recovers 39% of missing HP and allies in Slots 2-4 recover 6.5%. Then skips the next round. Extra turns and follow-ups do not count.",effects:[]}]});
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(id,name,type,tt,sp,v,d){return{id:"mavuika."+id,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]};}
    var u=sk("ult","Hour of Burning Skies","ultimate","all_enemies",0,3,"EN: Needs 100 Fighting Spirit (FS), consumes all. 300% + 1% ATK per FS to all enemies (final damage -25%); Crucible for 2 turns: free empowered Basic, +0.5% ATK per FS. · VI: Cần 100 FS, tiêu hết. 300% + 1% ATK mỗi FS lên toàn địch (sát thương cuối -25%); vào Crucible 2 lượt: Basic cường hóa miễn phí, +0,5% ATK mỗi FS.");u.energyCost=100;
    return{id:"genshin.mavuika",name:"Mavuika",gameId:"genshin",rarity:5,element:"pyro",primaryRole:"main_dps",roleTags:[],description:"Pyro · Claymore · Main DPS. Uses Fighting Spirit / Dùng Fighting Spirit.",
      dataStatus:"unverified",sourceNote:"Custom Gacha Arena kit.",metadata:{roleLabel:"Main DPS"},baseStats:{hp:1150,atk:200,def:90,spd:103,critRate:5,critDmg:50},energy:{start:0,max:200,ultCost:100},skills:[
      sk("basic","Flames Weave Life","basic","single_enemy",0,1,"EN: 100% ATK Pyro (150% Flamestrider). Restores 1 SP. · VI: 100% ATK Pyro (dạng Flamestrider 150%). Hồi 1 SP."),
      sk("skill","Ring of Searing Radiance","skill","all_enemies",1,1.2,"EN: 120% ATK to all, 80 Nightsoul. Ring deals 40% at the end of her turns, spending 20. · VI: 120% ATK toàn địch, nhận 80 Nightsoul. Cuối lượt vòng lửa gây 40%, tốn 20."),
      sk("bike","Flamestrider","skill","single_enemy",1,1.5,"EN: 150% ATK, 80 Nightsoul; Basic becomes 150% and spends 20. · VI: 150% ATK, nhận 80 Nightsoul; Basic thành 150%, tốn 20."),
      u,sk("passive","Gift of Flaming Flowers · Kiongozi","passive","none",0,0,"EN: +15 FS when another ally hits with Basic; Nightsoul spent gives equal FS and ATK +10% (2 turns). Ultimate: DMG +0.2% per FS (max 40%), halving each turn. · VI: Đồng minh đánh thường trúng: +15 FS; tiêu Nightsoul: nhận FS tương ứng và ATK +10% 2 lượt. Sau Ultimate: DMG +0,2% mỗi FS (tối đa 40%), giảm nửa mỗi lượt.")]};
  })());
  /* ===== CITLALI (numbers in GA_CI_CFG) ===== */
  root.GA_CI_CFG = { nsMax: 80, nsGain: 40, nsCost: 20, turns: 3, itz: 0.45, shieldPct: 0.10, shieldFlat: 150, shieldTurns: 2, melt: 1.5, pyroShred: 20, meltNs: 20, auraTurns: 2 };
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(id,name,type,tt,sp,v,d){return{id:"citlali."+id,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]};}
    var u=sk("ult","Edict of Entwined Splendor","ultimate","all_enemies",0,1.8,"EN: Costs 120 Energy. 180% ATK Cryo to all enemies, +40 Nightsoul (max 80), refreshes Itzpapa to 3 turns if present and renews the team's Opal Shields. · VI: Tốn 120 Energy. 180% ATK Cryo lên toàn địch, +40 Nightsoul (tối đa 80), làm mới Itzpapa về 3 lượt nếu đang có và làm mới Opal Shield toàn đội.");u.energyCost=120;
    return{id:"genshin.citlali",name:"Citlali",gameId:"genshin",rarity:5,element:"cryo",primaryRole:"support",roleTags:[],description:"Cryo · Support / Shielder / Melt enabler. Shields the team and sets up Melt / Khiên cho đội và mở đường Melt.",
      dataStatus:"unverified",sourceNote:"Custom Gacha Arena kit.",metadata:{roleLabel:"Support / Shielder"},baseStats:{hp:1180,atk:170,def:95,spd:102,critRate:5,critDmg:50},energy:{start:0,max:120,ultCost:120},skills:[
      sk("basic","Dawnfrost","basic","single_enemy",0,0.9,"EN: 90% ATK Cryo to one enemy and applies Cryo Aura. Restores 1 SP. · VI: 90% ATK Cryo lên một địch, gắn Cryo Aura. Hồi 1 SP."),
      sk("skill","Dawnfrost Darkstar","skill","all_enemies",1,1.0,"EN: 100% ATK Cryo to all, +40 Nightsoul, summons Itzpapa for 3 of her turns (45% ATK to all at the end of each, spends 20). Opal Shield for every ally: 10% of Citlali's Max HP + 150, 2 turns, never stacks. · VI: 100% ATK Cryo toàn địch, +40 Nightsoul, gọi Itzpapa trong 3 lượt của Citlali (cuối mỗi lượt gây 45% ATK toàn địch, tốn 20). Opal Shield cho cả đội: 10% HP tối đa của Citlali + 150, 2 lượt, không cộng dồn."),
      u,sk("passive","Mamaloaco’s Frigid Rain","passive","none",0,0,"EN: Pyro hits on a Cryo Aura Melt: 1.5x damage, consumes the aura. While Itzpapa is out, a Melt makes the target take 20% more Pyro damage for 2 turns and gives Citlali 20 Nightsoul (once per her turn). Mavuika gains FS equal to Nightsoul Citlali spends. · VI: Đòn Pyro trúng Cryo Aura gây Melt: sát thương x1,5, tiêu thụ aura. Khi có Itzpapa, Melt khiến mục tiêu nhận thêm 20% sát thương Pyro trong 2 lượt và Citlali nhận 20 Nightsoul (1 lần mỗi lượt của cô ấy). Mavuika nhận FS bằng Nightsoul Citlali tiêu.")]};
  })());
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(id,name,type,tt,sp,v,d){return{id:"xilonen."+id,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]};}
    var k=sk("skill","Yohual's Scratch","skill","all_enemies",1,1.8,"EN: 180% DEF Geo to all. +45 Nightsoul, 3 Source Samples, Blade Roller for 2 turns. CD 2. · VI: 180% DEF Nham toàn địch. +45 Nightsoul, 3 Source Sample, Blade Roller 2 lượt. Hồi chiêu 2.");k.cooldown=2;k.metadata={scaleStat:"def"};
    var u=sk("ult","Ocelotlicue Point!","ultimate","all_enemies",0,3,"EN: 60 Energy. 300% DEF Geo to all. 2+ converted samples: heal lowest ally 120% DEF+200 now and on her next 3 turns. Otherwise 2 extra beats of 150% DEF. · VI: 300% DEF toàn địch. Từ 2 sample đổi nguyên tố: hồi đồng đội thấp máu nhất 120% DEF+200 ngay và 3 lượt sau. Nếu không: thêm 2 nhịp 150% DEF.");u.energyCost=60;u.metadata={scaleStat:"def"};
    return{id:"genshin.xilonen",name:"Xilonen",gameId:"genshin",rarity:5,element:"geo",primaryRole:"support",roleTags:[],description:"Geo · Support / Healer / RES Shred / Sub DPS · Sword.",dataStatus:"unverified",sourceNote:"Custom Gacha Arena kit.",metadata:{roleLabel:"Support / Healer"},baseStats:{hp:1150,atk:130,def:170,spd:104,critRate:5,critDmg:50},energy:{start:0,max:60,ultCost:60},skills:[
      sk("basic","Ehecatl's Roar","basic","single_enemy",0,1,"EN: 100% ATK. In Blade Roller: 100% DEF Geo; support mode +35 Nightsoul, DPS mode +30% DMG. +1 SP. · VI: 100% ATK. Blade Roller: 100% DEF Nham; hỗ trợ +35 Nightsoul, DPS +30% sát thương. +1 SP."),k,u,
      sk("passive","Netotiliztli's Echoes · Armored Sheath","passive","none",0,0,"EN: At 90 Nightsoul: -30% RES (sample elements, 3 turns). Own or allied Natlan Nightsoul Burst: DEF +20% for 3 turns. · VI: Đủ 90 Nightsoul: giảm 30% kháng 3 lượt. Nightsoul Burst của mình hoặc đồng minh Natlan: DEF +20% 3 lượt.")]};
  })());
  /* ===== SPARKLE (all numbers live in GA_SPK_CFG) ===== */
  var SPK_CFG = globalThis.GA_SPK_CFG = { basic: 0.9, almanac: 20, critDmg: 75, buffTurns: 2, advance: 50, ultCost: 110, ultSp: 4, cipherTurns: 2,
    herring: 6, cipherBonus: 6, herringMax: 3, herringTurns: 2, spCapBonus: 2, atk: 15, atkPerSp: 1, atkSpMax: 5 };
  var SPARKLE_PLAYABLE = (function () {
    var K = SPK_CFG;
    function sk(id, name, type, target, text, fx, x) { return Object.assign({ id: "sparkle." + id, name: name, type: type, targetType: target, spCost: 0, description: text, effects: fx }, x || {}); }
    function mark(t) { return [{ id: "mark", type: "buff", value: 0.001, duration: 1, target: t, config: { kind: "healing_received", effectId: "spk_cast" } }]; }
    function tr(id, ev, rel, act, x) { return Object.assign({ id: id, event: ev, relation: rel, actions: [{ type: act }] }, x || {}); }
    return { id: "hsr.sparkle", name: "Sparkle", gameId: "hsr", rarity: 5, element: "quantum", primaryRole: "support", roleTags: ["support"],
      description: "A Harmony trickster who boosts CRIT DMG, hastens allies and widens the team's Skill Point pool.",
      baseStats: { hp: 1100, atk: 155, def: 90, spd: 112, critRate: 5, critDmg: 50 }, energy: { start: 0, max: K.ultCost, ultCost: K.ultCost },
      skills: [
        sk("basic", "Monodrama", "basic", "single_enemy", "Deals 90% ATK Quantum damage to one enemy. +1 SP, +40 Energy (Almanac).",
          [{ id: "dmg", type: "damage", value: K.basic, target: "single_enemy" }, { id: "almanac", type: "energy_mod", value: K.almanac, target: "self" }], { metadata: { toughness: 10 } }),
        sk("skill", "Dreamdiver", "skill", "single_ally", "Costs 1 SP. One ally gains CRIT DMG +75% for 2 turns and is advanced forward 50% (no advance on herself).", mark("single_ally"), { spCost: 1 }),
        sk("ult", "The Hero with a Thousand Faces", "ultimate", "all_allies", "Costs 110 Energy. Does not end her turn. +4 SP. All allies gain Cipher for 2 turns: each Red Herring stack grants an extra +6% DMG.", mark("all_allies"), { energyCost: K.ultCost, metadata: { keepsTurn: true } }),
        sk("talent", "Red Herring", "passive", "none", "Team starts with +2 SP. Team max SP +2. Each SP allies spend gives all allies a Red Herring stack (+6% DMG, max 3, 2 turns). Nocturne: team ATK +15%, +1% per SP spent (max +20%).", [], { metadata: { triggers: [
          tr("spk_open", "BATTLE_START", "any", "spk_sync"), tr("spk_ts", "TURN_START", "any", "spk_sync"), tr("spk_te", "TURN_END", "any", "spk_sync"),
          tr("spk_down", "AFTER_ALLY_DEFEAT", "self", "spk_sync", { whileDefeated: true }), tr("spk_rev", "AFTER_REVIVE", "self", "spk_sync"),
          tr("spk_sp", "SP_SPENT", "any", "spk_spent"), tr("spk_s", "AFTER_SKILL", "self", "spk_skill"), tr("spk_u", "AFTER_ULTIMATE", "self", "spk_ult")] } })
      ] };
  })();

  /* ===== Hiyuki: data + form switching ===== */
  var HIYUKI_PLAYABLE = (function () {
    function sk(id, name, type, tt, sp, mult, d, md) { var o = { id: "hiyuki." + id, name: name, type: type, targetType: tt, spCost: sp, description: d,
      effects: mult ? [{ id: "dmg", type: "damage", value: mult, target: tt }] : [], metadata: md || {} }; if (type === "ultimate") o.energyCost = 0; return o; }
    return { id: "hsr.hiyuki", name: "Hiyuki", gameId: "hsr", rarity: 5, element: "ice", primaryRole: "main_dps",
      description: "HP 2150, ATK 230, DEF 95, SPD 108, CRIT 50%, CRIT DMG +100%. Skill Points start at 2, max 3. Uses Dedication & Snowforged Blade (No Energy).",
      dataStatus: "unverified", sourceNote: "Original Gacha Arena kit. usesEnergy: false.",
      baseStats: { hp: 1150 /* +1000 global seed buff = 2150 */, atk: 230, def: 95, spd: 108, critRate: 50, critDmg: 100 },
      energy: { mode: "none" }, uniqueMechanics: [],
      skills: [
        sk("basic", "Flaming Sakura Blade Art", "basic", "single_enemy", 0, 1.0, "100% ATK Ice. +1 SP, +2 Dedication, +1 Glacio Chafe."),
        sk("basic_enhanced", "Frost Splinter", "basic", "single_enemy", 0, 2.2, "Replaces Basic Attack at 3 Dedication (battle starts with 2). 220% ATK Ice (Ultimate DMG). +1 SP, +2 Glacio Chafe, resets Dedication and unlocks Inward Vision.", { asUlt: true }),
        sk("skill", "Frostblight", "skill", "single_enemy", 1, 2.8, "Costs 1 SP. 280% ATK Ice to the target, 140% to adjacent enemies, ignoring 10% DEF. +3 Dedication, +2 Glacio Chafe on the target."),
        sk("quickdraw", "Iai: Quick Draw", "basic", "single_enemy", 0, 1.6, "Foreclaimed Self. 160% ATK Ice (Ultimate DMG). +1 SP, +1 Glacio Chafe, +1 Snowforged Blade.", { asUlt: true }),
        sk("jade", "Iai: Jade Cleave", "skill", "single_enemy", 1, 3.5, "Foreclaimed Self. Costs 1 SP. 350% ATK Ice (Ultimate DMG) to the target, 210% to adjacent enemies, ignoring 15% DEF. +2 Glacio Chafe, +2 Snowforged Blade.", { asUlt: true }),
        sk("ult", "Foreclaiming: Inward Vision", "ultimate", "all_enemies", 0, 2.8, "Unlocked by Frost Splinter. 280% ATK Ice to all enemies, +2 Glacio Chafe each. Enter Foreclaimed Self for 3 turns and act again immediately."),
        sk("liberation", "Foreclaiming: Blade Liberation", "ultimate", "single_enemy", 0, 3.2, "Foreclaimed Self. (320% + 110% per Snowforged Blade) ATK Ice plus 100% ATK True DMG; adjacent enemies take 50%. Consumes all Snowforged Blade and ends Foreclaimed Self."),
        sk("passive", "Everfrost & Snow Rust", "passive", "none", 0, 0, "Snow Rust: Gains +15% CRIT DMG and +8% DEF Ignore for each teammate who inflicts a debuff or DoT in battle (max 3 stacks: +45% CRIT DMG, 24% DEF Ignore)."),
        sk("mech", "Glacio Chafe", "unique", "none", 0, 0, "Glacio Chafe: Enemy takes 25% ATK Ice DoT per stack at the start of their turn (max 6 stacks). At 6 stacks, consumes all stacks to Freeze the enemy for 1 turn (100% base chance) and deal 120% ATK Ice damage.")
      ] };
  })();
  /* d = dedication, f = Foreclaimed Self turns, s = Snowforged Blade, v = Inward Vision unlocked, r = Snow Rust debuffers */
  globalThis.gaHy = function (a) { return Object.assign({ d: 2, f: 0, s: 0, v: false, r: [] }, a.metadata && a.metadata.hy); };
  var hyPrevHidden = globalThis.gaMgHidden;
  globalThis.gaMgHidden = function (a, id) {
    if (id === "castorice.skill") return !!a.metadata.caNW; if (id === "castorice.skill_enhanced") return !a.metadata.caNW;
    if (globalThis.GA_T || a.characterId !== "hsr.hiyuki") return hyPrevHidden(a, id);
    var h = globalThis.gaHy(a), k = id.slice(7);
    if (h.f > 0) return /^(basic|basic_enhanced|skill|ult)$/.test(k);
    return /^(quickdraw|jade|liberation)$/.test(k) || (k === "basic" && h.d >= 3) || (k === "basic_enhanced" && h.d < 3) || (k === "ult" && !h.v);
  };

  var SUISUI_PLAYABLE = {"id": "hsr.suisui", "name": "Suisui", "gameId": "hsr", "rarity": 5, "element": "ice", "primaryRole": "support", "roleTags": ["support"], "description": "An ice songstress who supports the team and resonates with Hiyuki's Glacio Chafe.", "dataStatus": "unverified", "sourceNote": "Original Gacha Arena kit.", "baseStats": {"hp": 1300, "atk": 160, "def": 120, "spd": 112, "critRate": 10, "critDmg": 50}, "energy": {"start": 0, "max": 120, "ultCost": 120}, "uniqueMechanics": [], "skills": [{"id": "suisui.basic", "name": "Frost Melody", "type": "basic", "targetType": "single_enemy", "spCost": 0, "description": "100% ATK Ice. +1 SP. With Hiyuki in the team: +1 Glacio Chafe.", "effects": [{"id": "dmg", "type": "damage", "value": 1, "target": "single_enemy"}], "metadata": {}}, {"id": "suisui.skill", "name": "Snowbound Blessing", "type": "skill", "targetType": "single_ally", "spCost": 1, "description": "Costs 1 SP. One ally: DMG +20% for 2 turns, +15 Energy. Hiyuki instead: Ultimate DMG +25% and her next Glacio Chafe +1 stack.", "effects": [{"id": "mark", "type": "buff", "value": 0.001, "duration": 1, "target": "single_ally", "config": {"kind": "healing_received", "effectId": "su_cast"}}], "metadata": {}}, {"id": "suisui.enh", "name": "Eternal Snow Blessing", "type": "passive", "targetType": "none", "spCost": 0, "description": "Enhanced Skill at 3 Frozen Resonance (consumes 3, costs 1 SP): DMG +30%, CRIT DMG +20% for 2 turns. On Hiyuki: +2 Glacio Chafe on all enemies, Ultimate DMG +30%.", "effects": [], "metadata": {}}, {"id": "suisui.ult", "name": "Winter's Sacred Melody", "type": "ultimate", "targetType": "all_enemies", "spCost": 0, "description": "150% ATK Ice to all, +2 Glacio Chafe (with Hiyuki), Freeze 1 turn. +1 SP, team DMG +15% for 2 turns. Foreclaimed Self Hiyuki gains 1 Snowforged Blade.", "effects": [{"id": "dmg", "type": "damage", "value": 1.5, "target": "all_enemies"}], "metadata": {}, "energyCost": 120}, {"id": "suisui.passive", "name": "Resonance of Frost", "type": "passive", "targetType": "none", "spCost": 0, "description": "Glacio Chafe applied by Suisui: detonation DMG +20%. Starts with 2 Resonance with Hiyuki. Ally Freeze: +5 Energy (once per action).", "effects": [], "metadata": {}}, {"id": "suisui.mech", "name": "Frozen Resonance", "type": "unique", "targetType": "none", "spCost": 0, "description": "Max 3, starts at 1. +1 when an ally deals Ice DoT or detonates Glacio Chafe (once per action). At 3 the next Skill is enhanced.", "effects": [], "metadata": {}}]};
  var LUCILLA_PLAYABLE = {"id": "hsr.lucilla", "name": "Lucilla", "gameId": "hsr", "rarity": 5, "element": "ice", "primaryRole": "support", "roleTags": ["support"], "description": "A lunar noble who amplifies Hiyuki's Ultimate damage.", "dataStatus": "unverified", "sourceNote": "Original Gacha Arena kit.", "baseStats": {"hp": 1050, "atk": 185, "spd": 110, "critRate": 15, "critDmg": 60, "def": 105}, "energy": {"start": 0, "max": 130, "ultCost": 130}, "uniqueMechanics": [], "skills": [{"id": "lucilla.basic", "name": "Moonlit Strike", "type": "basic", "targetType": "single_enemy", "spCost": 0, "description": "100% ATK Ice. +1 SP. Target DEF -10% for 2 turns.", "effects": [{"id": "dmg", "type": "damage", "value": 1, "target": "single_enemy"}], "metadata": {}}, {"id": "lucilla.skill", "name": "Lunar Benediction", "type": "skill", "targetType": "single_ally", "spCost": 1, "description": "Costs 1 SP. One ally, 2 turns: CRIT DMG +25%, DMG +20%, Ultimate DMG +15%. Hiyuki also: CRIT Rate +10%, DEF Ignore +10%, Ultimate DMG +15%.", "effects": [{"id": "mark", "type": "buff", "value": 0.001, "duration": 1, "target": "single_ally", "config": {"kind": "healing_received", "effectId": "lu_cast"}}], "metadata": {}}, {"id": "lucilla.enh", "name": "Silver Moon Covenant", "type": "passive", "targetType": "none", "spCost": 0, "description": "Enhanced Skill at 3 Silver Covenant (consumes 3, 1 SP), 2 turns: CRIT DMG +35%, DMG +25%, Ultimate DMG +30%, DEF Ignore 15%. Hiyuki also: +1 Dedication, CRIT Rate +10%, Ultimate DMG +15%. Replaces Lunar Benediction.", "effects": [], "metadata": {}}, {"id": "lucilla.ult", "name": "Moonlit Dominion", "type": "ultimate", "targetType": "all_enemies", "spCost": 0, "description": "180% ATK Ice to all enemies, DEF -20% and team DMG +20% for 2 turns, +1 SP. Hiyuki: Ultimate DMG +25%, CRIT DMG +20%; Blade Liberation deals an extra 80% ATK Ice Ultimate DMG to all enemies.", "effects": [{"id": "dmg", "type": "damage", "value": 1.8, "target": "all_enemies"}], "metadata": {}}, {"id": "lucilla.keeper", "name": "Keeper of the Moon", "type": "passive", "targetType": "none", "spCost": 0, "description": "Silver Covenant (max 3): +1 when a buffed ally deals Ultimate DMG or an ally Freezes an enemy (once per action). Each stack: CRIT DMG +5%. Buffed ally CRIT: +5 Energy. Hiyuki Glacio Chafe burst: +5 Energy, target DEF -10% for 2 turns.", "effects": [], "metadata": {}}]};
  globalThis.gaCa = function (c) { if (!c || c.characterId !== "hsr.castorice") return 0; return Math.max(0, Math.min(20, Math.floor((1 - c.currentHP / c.maxHP) * 100))) + (c.metadata.caDE > 0 ? 20 : 0); };
  var CASTORICE_PLAYABLE = (function () {
    function sk(id, name, type, target, sp, mult, desc, extra) { return Object.assign({ id: "castorice." + id, name: name, type: type, targetType: target, spCost: sp, description: desc, effects: mult ? [{ id: "dmg", type: "damage", value: mult, target: id === "basic" ? "single_enemy" : "all_enemies" }] : [] }, extra || {}); }
    return { id: "hsr.castorice", name: "Castorice", gameId: "hsr", rarity: 5, element: "quantum", primaryRole: "main_dps", description: "HP-scaling Quantum DPS who gathers Newbud to summon the dragon Netherwing.", dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Castorice.",
      baseStats: { hp: 2300, atk: 180, def: 90, spd: 95, critRate: 50, critDmg: 100 }, energy: { start: 0, max: 120, ultCost: 120 }, uniqueMechanics: [],
      skills: [
        sk("basic", "Silence of the Withered", "basic", "single_enemy", 0, 0.075, "7.5% Max HP Quantum DMG to one enemy. +1 SP, +20 Energy."),
        sk("skill", "Harvest of the Twilight", "skill", "all_enemies", 0, 0.15, "No SP cost. Consumes 15% Max HP (4% below 30% HP; never below 1). 15% Max HP DMG to all enemies. +30 Energy. With Netherwing: follow-up of 25% Max HP to all.", { metadata: { hpCost: { percentMaxHp: 15, low: 4, leaveAtLeast: 1 } } }),
        sk("skill_enhanced", "Calamity: Soul Devourer", "skill", "single_enemy", 0, 0.15, "Replaces Skill while Netherwing is active. No SP cost, consumes 20% Max HP (10% below 30% HP). 15% Max HP to all, plus Netherwing 15% to the target and 7.5% to others. +25 Energy.", { metadata: { hpCost: { percentMaxHp: 20, low: 10, leaveAtLeast: 1 } } }),
        sk("ult", "Doom of the Living", "ultimate", "all_enemies", 0, 0.1, "120 Energy. Summons Netherwing (6 Newbud). 10% Max HP to all, plus dragon strike 7.5% and follow-up 7.5%. Death's Embrace for 2 turns: +20% DMG, +15% CRIT Rate, Skill follow-up +20%.", { energyCost: 120 }),
        sk("passive", "Dragon's Legacy", "passive", "none", 0, 0, "+1% DMG per 1% HP lost (max 20%). Landing a hit: +10 Energy once per action. Sanctuary of Mooncocoon (once per battle): an ally taking a fatal hit stays at 1 HP and acts once more; without healing or a shield they then fall."),
        sk("mech", "Memoria: Netherwing", "passive", "none", 0, 0, "Starts at 0/6 Newbud. +1.5 when Castorice or an ally consumes their own HP (not from Enhanced Skill). At 6, Netherwing appears: no turn of its own, cannot be targeted, stays until Castorice falls.") ] };
  })();
  var EVERNIGHT_PLAYABLE = (function () {
    function sk(id, name, type, target, sp, fx, desc, extra) { return Object.assign({ id: "evernight." + id, name: name, type: type, targetType: target, spCost: sp, description: desc, effects: fx }, extra || {}); }
    function d(v, t) { return { id: "dmg", type: "damage", value: v, target: t }; }
    function en(v) { return { id: "energy", type: "energy_mod", value: v, target: "self" }; }
    return { id: "hsr.evernight", name: "Evernight", gameId: "hsr", rarity: 5, element: "ice", primaryRole: "sub_dps", description: "HP-scaling Ice summoner who gathers Memory and fights beside Evey.", dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Evernight.",
      baseStats: { hp: 2200, atk: 180, def: 100, spd: 105, critRate: 15, critDmg: 150 }, energy: { start: 0, max: 120, ultCost: 120 }, uniqueMechanics: [],
      skills: [
        sk("basic", "Crimson Memory", "basic", "single_enemy", 0, [d(0.075, "single_enemy")], "7.5% Max HP Ice DMG to one enemy. +1 SP, +20 Energy, +1 Memory."),
        sk("skill", "Garden of Forgotten Memories", "skill", "all_enemies", 1, [d(0.2, "all_enemies")], "1 SP. Consumes 8% of Max HP. Summons Evey. 20% Max HP Ice DMG to all enemies. +30 Energy, +2 Memory.", { metadata: { hpCost: { percentMaxHp: 8, leaveAtLeast: 1 } } }),
        sk("ult", "A Night Without Tomorrow", "ultimate", "all_enemies", 0, [d(0.3, "all_enemies")], "120 Energy. 30% Max HP Ice DMG to all enemies, then Evey hits all for 12%. +3 Memory. Team DMG +20% for 2 turns, Evey DMG +15%.", { energyCost: 120 }),
        sk("passive", "Memory Beyond Death", "passive", "none", 0, [], "Starts with 2 Memory (max 6); +1 when Evernight attacks or an ally consumes HP. At 6, spends all for Eternal Night (2 turns): Ice DMG +25%, Evey DMG +20%, allies who consume HP gain DMG +15%."),
        sk("evey", "Evey", "passive", "none", 0, [], "While summoned, Evey strikes the weakest enemy on its own turn (SPD 105) (20% Max HP, +10 Energy). An ally consuming HP gives 1 Echo; at 3, Crimson Tide hits all enemies for 15% Max HP, heals the team 5% and gives 15 Energy.")
      ] };
  })();
  var HYACINE_PLAYABLE={id:"hsr.hyacine",name:"Hyacine",gameId:"hsr",rarity:5,element:"wind",primaryRole:"support",description:"HP-scaling Wind healer with Little Ica.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit.",
    baseStats:{hp:2300,atk:170,def:120,spd:110,critRate:5,critDmg:50},energy:{start:0,max:120,ultCost:120},uniqueMechanics:[],
    skills:[["basic","Rainlight Touch","basic","single_enemy",0,[{id:"dmg",type:"damage",value:0.075,target:"single_enemy"},{id:"energy",type:"energy_mod",value:20,target:"self"},{id:"sp",type:"sp_mod",value:1,target:"self"}],"7.5% Max HP Wind DMG. Heals lowest ally 5% Max HP. +1 SP, +20 Energy."],
    ["skill","Clouds of Healing Light","skill","self",1,[{id:"energy",type:"energy_mod",value:30,target:"self"}],"Heals team 15% Max HP + 150, lowest ally +5%. Summons Little Ica."],
    ["ult","Dawn of the Endless Sky","ultimate","self",0,[{id:"energy",type:"energy_mod",value:5,target:"self"}],"Heals team 20% Max HP + 250, lowest +10%. Cleanses 1 debuff each. Summons Little Ica."],
    ["passive","Heart of the Sky","passive","none",0,[],"Overheal becomes shield (max 15% Max HP). Healing gives +5% healing for 2 turns (max 3)."],
    ["vigor","Blessing of the Clear Sky","passive","none",0,[],"Battle start: Castorice, Evernight and Hyacine on this team gain +500 Max HP for the whole battle. Does not stack."],
    ["ica","Little Ica","passive","none",0,[],"Acts on its own turn (SPD 110): 20% Max HP DMG, heals lowest 10%, +10 Energy. At 3 Charges (ally HP spent or enemy attack), heals team 12% (+8% below 40%), +10 Energy."]
    ].map(function(a){var o={id:"hyacine."+a[0],name:a[1],type:a[2],targetType:a[3],spCost:a[4],effects:a[5],description:a[6]};if(a[0]==="ult")o.energyCost=120;return o;})};
  var LOICO_PLAYABLE={id:"original.loico",name:"Raiden Shogun",gameId:"original",rarity:5,element:"electro",primaryRole:"main_dps",description:"Nữ cổ thủ gọi sấm. Main DPS / hồi Energy / Burst.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit.",
    baseStats:{hp:1600,atk:200,def:90,spd:110,critRate:50,critDmg:100},energy:{start:0,max:120,ultCost:120},uniqueMechanics:[],
    skills:[["basic","Liên Kích Dùi Trống","basic","single_enemy",0,[{id:"dmg",type:"damage",value:1.0,target:"single_enemy"},{id:"energy",type:"energy_mod",value:20,target:"self"},{id:"sp",type:"sp_mod",value:1,target:"self"}],"100% ATK (Lôi Vũ: 180%, đồng đội +10 Energy). +20 Energy, +1 SP.",{toughness:20}],
    ["skill","Trống Sấm Hộ Trận","skill","all_enemies",1,[{id:"dmg",type:"damage",value:1.5,target:"all_enemies"},{id:"energy",type:"energy_mod",value:30,target:"self"}],"150% ATK toàn địch. Gọi Trống Sấm 3 lượt: đồng đội tấn công thì đánh thêm 60% ATK.",{toughness:30}],
    ["ult","Thiên Cổ Lôi Đình","ultimate","all_enemies",0,[{id:"dmg",type:"damage",value:4.0,target:"all_enemies"}],"400% ATK toàn địch, +8% mỗi Nhịp Sấm (tối đa 6). Vào Lôi Vũ 2 lượt.",{toughness:80}],
    ["passive","Nhịp Sấm","passive","none",0,[],"Đồng đội dùng Ultimate: +2 Nhịp (tối đa 6)."]
    ].map(function(a){var o={id:"loico."+a[0],name:a[1],type:a[2],targetType:a[3],spCost:a[4],effects:a[5],description:a[6]};if(a[7])o.metadata=a[7];if(a[0]==="ult")o.energyCost=120;return o;})};
  /* ===== RONOVA ===== */
  var RONOVA_PLAYABLE={id:"genshin.ronova",name:"Ronova",gameId:"genshin",rarity:5,element:"quantum",primaryRole:"main_dps",roleTags:[],description:"Ruler of Death · Four Shades. Main DPS / Execution: đặt Mark of Death rồi phán quyết toàn địch.",
    dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by Ronova (Genshin Impact).",metadata:{roleLabel:"Main DPS / Execution",title:"Ruler of Death",faction:"Four Shades"},
    baseStats:{hp:2350,atk:235,def:90,spd:100,critRate:25,critDmg:100},energy:{start:0,max:140,ultCost:140},
    skills:[
      {id:"ronova.basic",name:"Crimson Gaze",type:"basic",targetType:"single_enemy",spCost:0,description:"Gây 100% ATK, Break 10, +1 Mark of Death. +20 Energy, +1 SP.",effects:[{id:"dmg",type:"damage",value:1,target:"single_enemy"}],metadata:{toughness:10}},
      {id:"ronova.skill",name:"Edict of Mortality",type:"skill",targetType:"single_enemy",spCost:1,description:"Blast: 155% ATK mục tiêu chính (+2 Mark), 75% địch liền kề (+1 Mark), Break 15/5. Nếu mục tiêu chính đã có 5 Mark: thêm 40% ATK. +30 Energy.",effects:[{id:"dmg",type:"damage",value:1.55,target:"single_enemy"}],metadata:{toughness:15}},
      {id:"ronova.ult",name:"Final Decree of Death",type:"ultimate",targetType:"all_enemies",spCost:0,energyCost:140,description:"240% ATK toàn địch, Break 25. Mỗi Mark +5% DMG Ultimate; địch dưới 25% HP +15% DMG. Tiêu hao toàn bộ Mark sau khi tính sát thương.",effects:[{id:"dmg",type:"damage",value:2.4,target:"all_enemies"}],metadata:{toughness:25,toughnessOthers:25}},
      {id:"ronova.passive",name:"The Inevitable End",type:"passive",targetType:"none",description:"Mark of Death (tối đa 5, 3 lượt của mục tiêu, làm mới khi cộng): mỗi Mark +4% DMG của Ronova lên mục tiêu. Đánh địch dưới 50% HP: +10% DMG. Địch bị hạ: +10 Energy (tối đa 2 lần mỗi vòng hành động).",effects:[]}
    ]};

  /* ===== YAE MIKO ===== */
  var YAE_PLAYABLE = { id: "genshin.yae", name: "Yae Miko", gameId: "genshin", rarity: 5, element: "electro", primaryRole: "sub_dps", roleTags: [], description: "Sub-DPS / Summoner / AoE: triệu hồi Sesshou Sakura đánh cùng đội.",
    dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Yae Miko (Genshin Impact).", metadata: { roleLabel: "Sub DPS / Summoner / AoE DPS" },
    baseStats: { hp: 1300, atk: 195, def: 75, spd: 110, critRate: 50, critDmg: 100 }, energy: { start: 0, max: 120, ultCost: 120 },
    skills: [
      { id: "yae.basic", name: "Spiritfox Sin-Eater", type: "basic", targetType: "single_enemy", spCost: 0, description: "Gây 100% ATK Electro lên 1 địch. +20 Energy, +1 SP.", effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }], metadata: { toughness: 10 } },
      { id: "yae.skill", name: "Yakan Evocation: Sesshou Sakura", type: "skill", targetType: "self", spCost: 1, description: "Tốn 1 SP, +30 Energy. Triệu hồi 1 Sakura (tối đa 3, tồn tại 3 lượt của Yae; đủ 3 thì làm mới Sakura cũ nhất). Sau mỗi hành động của đồng đội, 1 Sakura đánh ngẫu nhiên 1 địch: 70/85/100% ATK theo số Sakura.", effects: [{ id: "mark", type: "buff", value: 0.001, duration: 1, target: "self", stack: { mode: "refresh", max: 1 }, config: { kind: "healing_received", effectId: "yae_cast" } }] },
      { id: "yae.ult", name: "Great Secret Art: Tenko Kenshin", type: "ultimate", targetType: "all_enemies", spCost: 0, energyCost: 120, description: "280% ATK Electro toàn địch, thêm 1 đợt 90% ATK cho mỗi Sakura (tối đa 3), rồi tái triệu hồi Sakura với đủ thời gian.", effects: [{ id: "dmg", type: "damage", value: 2.8, target: "all_enemies" }], metadata: { toughness: 20 } },
      { id: "yae.passive", name: "The Shrine's Sacred Shade", type: "passive", targetType: "none", description: "Mỗi Sakura +5% Electro DMG cho Yae (tối đa 15%). Sakura gây sát thương hồi 5 Energy. Raiden đồng đội dùng Ultimate: Yae +20 Energy.", effects: [] }
    ] };

  var SARA_PLAYABLE={id:"genshin.sara",name:"Kujou Sara",gameId:"genshin",rarity:5,element:"electro",primaryRole:"support",roleTags:["support"],description:"Support: buff ATK và Electro.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by Kujou Sara (Genshin Impact).",metadata:{roleLabel:"Support / ATK & Electro Buffer"},
    baseStats:{hp:1400,atk:165,def:90,spd:120,critRate:50,critDmg:100},energy:{start:0,max:120,ultCost:120},skills:[{id:"sara.basic",name:"Tengu Stormcall",type:"basic",targetType:"single_enemy",spCost:0,metadata:{toughness:10},description:"Gây 100% ATK Electro lên 1 địch. +20 Energy, +1 SP.",effects:[{id:"dmg",type:"damage",value:1,target:"single_enemy"}]},{id:"sara.skill",name:"Tengu Stormcall: Crowfeather Cover",type:"skill",targetType:"single_ally",spCost:1,description:"Tốn 1 SP, +30 Energy. 1 đồng đội +35% ATK (Electro: +15% Electro DMG) trong 2 lượt.",effects:[{id:"mark",type:"buff",value:0.001,duration:1,target:"single_ally",config:{kind:"healing_received",effectId:"sara_cast"}}]},{id:"sara.ult",name:"Koukou Sendou",type:"ultimate",targetType:"all_enemies",spCost:0,energyCost:120,metadata:{toughness:20},description:"220% ATK toàn địch + 4 đợt sét 35% ATK. Đội +25% ATK; Electro +30% CRIT DMG (+5% mỗi stack), +15% Electro DMG, 2 lượt.",effects:[{id:"dmg",type:"damage",value:2.2,target:"all_enemies"}]},{id:"sara.passive",name:"Tengu’s Blessing",type:"passive",targetType:"none",description:"Đồng đội Electro dùng Ultimate: +1 stack (tối đa 3), mỗi stack +5% ATK cho Sara. Electro Trinity (Raiden, Yae, Sara): +10% Electro DMG.",effects:[]}]};
  var AHA_PLAYABLE={id:"hsr.aha",name:"Aha",gameId:"hsr",rarity:5,element:"quantum",primaryRole:"support",roleTags:["support"],description:"Special Support / Elation Enabler",dataStatus:"unverified",baseStats:{hp:2200,atk:170,def:150,spd:110,critRate:50,critDmg:100},energy:{start:0,max:120,ultCost:120},uniqueMechanics:[],skills:[{id:"aha.basic",name:"Starfrost, Showtime!",type:"basic",targetType:"single_enemy",spCost:0,description:"100% ATK Quantum DMG. +1 SP, +20 Energy, +1 Wishpower, +3 Punchline.",effects:[{id:"dmg",type:"damage",value:1,target:"single_enemy"}]},{id:"aha.skill",name:"This Emanator Was Certified by Aha",type:"skill",targetType:"single_ally",spCost:1,description:"1 SP. Another ally becomes Emanator of Elation (+20% Elation). Their turn start: +1 Wishpower, Aha follow-up 80% ATK to all (+1 Wishpower).",effects:[]},{id:"aha.ult",name:"Aha! Let There Be Laughter",type:"ultimate",targetType:"all_enemies",spCost:0,description:"120 Energy + 8 Wishpower. Faces of Elation 3 turns (CRIT Rate +12%, DEF Ignore 30%, 10% Punchline refund as Bliss). 200% Elation DMG to all + 5×60% random, then Aha Instant without spending Punchline.",effects:[]},{id:"aha.passive",name:"Work Wonders With Them",type:"passive",targetType:"none",spCost:0,description:"Aha's turn starts an Aha Instant: Elation Skill (150% to all + 5×30%), then Certified Banger 2 turns; Punchline spent. Max 40 Punchline, 10 Wishpower. Elation Debt locks 25% of HP lost (max 10% Max HP).",effects:[]}]};
  /* ===== SPARXIE (all tunable numbers live in GA_SPX_CFG) ===== */
  var SPX_CFG = globalThis.GA_SPX_CFG = { straight: 0.25, maxFarm: 20, punchMax: 40, blissMax: 8,
    elBase: 700, elStep: 30, elPer: 0.05, elMax: 0.8, critPer: 8, critMax: 80, defIgnore: 0.15, facesMult: 1.5 };
  var SPARXIE_PLAYABLE = (function () {
    function sk(n, name, type, target, text) { return { id: "sparxie." + n, name: name, type: type, targetType: target, spCost: 0, description: text, effects: [] }; }
    return { id: "hsr.sparxie", name: "Sparxie", gameId: "hsr", rarity: 5, element: "fire", primaryRole: "main_dps", roleTags: ["sub_dps"],
      description: "Path of Elation. An internet idol who farms Engagement on livestream and generates Punchline.", dataStatus: "unverified",
      baseStats: { hp: 2300, atk: 170, def: 90, spd: 107, critRate: 15, critDmg: 60 }, energy: { start: 0, max: 160, ultCost: 160 }, uniqueMechanics: [],
      skills: [
        sk("basic", "Cat Got Your Flametongue?", "basic", "single_enemy", "100% ATK Fire DMG to one enemy. Break 10. +1 SP, +20 Energy."),
        sk("basic_enhanced", "Bloom! Winner Takes All", "basic", "single_enemy", "Ends the livestream. 100% ATK to the target, 50% to adjacent enemies, +20%/+10% per Engagement stack. +40 Energy, Break 10/5. Certified Banger: +40%/+20% Elation DMG and one 20% Elation hit per stack."),
        sk("skill", "Boom! Sparxicle's Poppin'", "skill", "self", "Starts a livestream (free, keeps the turn). Then spend SP or Thrill one at a time to farm Engagement."),
        sk("farm", "Engagement Farming", "skill", "self", "Spend 1 Thrill (first) or 1 SP: +1 stack. Unreal Banger: +1 Punchline. Straight Fire (25%): +2 Punchline, +2 SP. Max 20 per livestream."),
        sk("ult", "Party's Wildin' and Camera's Rollin'", "ultimate", "all_enemies", "160 Energy. +2 Punchline, 180% ATK Fire DMG to all, Break 20. Certified Banger: +48% ATK Elation DMG. More Punchline and Thrill with more Elation allies."),
        { id: "sparxie.passive", name: "Sleight of Sparx Hand", type: "passive", targetType: "none", spCost: 0, effects: [], description: "In Aha Instant: Signal Overflow (50% to all + 20x25% Elation hits, +2 Thrill). Elation +5% per 30 ATK above 700 (max 80%). Team CRIT DMG +8% per Punchline (max 80%). While Aha has Faces of Elation: Signal Overflow x1.5, allies 15% DEF Ignore, Straight Fire adds Bliss per 10 Party Trick (max 8)." }
      ] };
  })();
  function spxLive(a) { return !!(a && a.metadata && a.metadata.spxL); }
  var spxPrevHidden = globalThis.gaMgHidden;
  globalThis.gaMgHidden = function (a, id) {
    if (id.indexOf("sparxie.") !== 0) return spxPrevHidden(a, id);
    if (id === "sparxie.basic" || id === "sparxie.skill") return spxLive(a);
    if (id === "sparxie.basic_enhanced" || id === "sparxie.farm") return !spxLive(a);
    return false;
  };
  globalThis.gaSpxReason = function (a, id) {
    if (!a || a.characterId !== "hsr.sparxie") return null;
    var m = a.metadata;
    if (id === "sparxie.farm") {
      if ((m.spxS || 0) >= SPX_CFG.maxFarm) return "Engagement Farming 20/20";
      if (!(m.spxT > 0) && !(a.currentSP >= 1)) return "Needs 1 SP or Thrill";
    }
    if (id === "sparxie.ult" && m.spxL) return "End the livestream first";
    return null;
  };

  var YAO_PLAYABLE=(function(){function sk(n,name,type,target,sp,d){return{id:"yaoguang."+n,name:name,type:type,targetType:target,spCost:sp,description:d,effects:[]};}
    return{id:"hsr.yaoguang",name:"Yao Guang",gameId:"hsr",rarity:5,element:"physical",path:"elation",primaryRole:"support",roleTags:["sub_dps"],dataStatus:"unverified",
    description:"Vận Mệnh Elation: hỗ trợ, buff, sát thương phụ. / Path of Elation: support, buffer, sub DPS.",
    baseStats:{hp:2450,atk:170,def:130,spd:120,critRate:50,critDmg:100},energy:{start:0,max:120,ultCost:120},uniqueMechanics:[],skills:[
    sk("basic","Whistlebolt Sings Joy","basic","single_enemy",0,"90% ATK (kề 30%), Break 10/5, +1 SP, +20 Energy, +3 Punchline. / 90% ATK (adjacent 30%), Break 10/5, +1 SP, +20 Energy, +3 Punchline."),
    sk("skill","Decalight Unveils All","skill","self",1,"1 SP: Zone Weal and Woe 3 lượt, đội nhận 20% Elation của Yao Guang, +3 Punchline. / 1 SP: 3-turn Zone, team gains 20% of her Elation, +3 Punchline."),
    sk("ult","Hexagram of Feathered Fortune","ultimate","all_enemies",0,"+5 Punchline, Aha Instant với 20 Punchline cố định, đội +20% RES PEN 3 lượt. / +5 Punchline, fixed 20-Punchline Aha Instant, team +20% RES PEN for 3 turns."),
    {id:"yaoguang.passive",name:"Behold Wherever Light Unfolds",type:"passive",targetType:"none",spCost:0,effects:[],description:"Certified Banger (3 lượt): Great Boon 20% sau đòn đồng minh (2 lần nếu tốn SP). Aha Instant: Woe's Whisper (+16% sát thương nhận), 100% + 5x20%, +1 SP. SPD 120: +30% Elation (+1%/SPD, tối đa 60%); CRIT DMG +60%. / Certified Banger (3 turns): 20% Great Boon after ally attacks (twice if SP spent). Aha Instant: Woe's Whisper (+16% damage taken), 100% + 5x20%, +1 SP. SPD 120: +30% Elation (+1%/SPD, max 60%); CRIT DMG +60%."}]};})();
  /* ===== ASMODAY ===== */
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(id,name,type,tt,sp,v,d,md){var o={id:"asmoday."+id,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]};if(md)o.metadata=md;return o;}
    var u=sk("ult","Decree of the Sustainer","ultimate","all_enemies",0,2.2,"EN: 120 Energy. 220% ATK to all, +10% DMG per Cube, then consumes Cubes. Enemy DMG -15% for 2 turns. Break 20. · VI: 220% ATK toàn địch, +10% sát thương mỗi Cube rồi tiêu hao Cube. Địch giảm 15% sát thương 2 lượt. Break 20.",{toughness:20,toughnessOthers:20});u.energyCost=120;
    return{id:"genshin.asmoday",name:"Asmoday",gameId:"genshin",rarity:5,element:"imaginary",primaryRole:"main_dps",roleTags:[],description:"Sustainer of Heavenly Principles · Four Shades · Main DPS / Spatial Control.",dataStatus:"unverified",sourceNote:"Custom Gacha Arena kit.",metadata:{roleLabel:"Main DPS / Spatial Control",faction:"Four Shades"},
      baseStats:{hp:1250 /* +1000 global seed buff = 2250 */,atk:220,def:105,spd:105,critRate:20,critDmg:100},energy:{start:0,max:120,ultCost:120},skills:[
      sk("basic","Cubic Edict","basic","single_enemy",0,1,"EN: 100% ATK, +1 Spatial Cube. +1 SP, +20 Energy. Break 10. · VI: 100% ATK, tạo 1 Spatial Cube. +1 SP, +20 Năng lượng. Break 10.",{toughness:10}),
      sk("skill","Spatial Dominion","skill","all_enemies",1,1.25,"EN: 125% ATK to all, +1 Cube each; +35% ATK to targets already holding 2+ Cubes. Break 10. · VI: 125% ATK toàn địch, mỗi mục tiêu +1 Cube; mục tiêu đã có từ 2 Cube chịu thêm 35% ATK. Break 10.",{toughness:10,toughnessOthers:10}),u,
      sk("passive","Sustainer's Authority","passive","none",0,0,"EN: 3 Cubes: Spatial Restriction (SPD -10%, DMG -10%) for 1 turn, then Cubes are consumed. vs Restricted: +15% DMG, +5 Energy once per action. Takes 10% less damage. · VI: Đủ 3 Cube: Spatial Restriction (giảm 10% SPD, 10% sát thương) 1 lượt, hết thì mất Cube. Đánh mục tiêu bị hạn chế: +15% sát thương, +5 Năng lượng (1 lần/hành động). Giảm 10% sát thương nhận.")]};
  })());
  /* ===== ISTAROTH ===== */
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(n,name,type,tt,sp,d,fx,md){var o={id:"istaroth."+n,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:fx||[]};if(md)o.metadata=md;return o;}
    return{id:"genshin.istaroth",name:"Istaroth",gameId:"genshin",rarity:5,element:"anemo",primaryRole:"support",roleTags:[],dataStatus:"unverified",description:"Ruler of Time · Four Shades · Time Manipulation / Support.",
      baseStats:{hp:1150 /* +1000 global seed buff = 2150 */,atk:165,def:95,spd:115,critRate:5,critDmg:50},energy:{start:0,max:130,ultCost:130},uniqueMechanics:[],skills:[
      sk("basic","Whisper of Aeons","basic","single_enemy",0,"100% ATK, Break 10, +1 SP, +20 Energy, +1 Time Sand.",[{id:"dmg",type:"damage",value:1,target:"single_enemy"}],{toughness:10}),
      sk("skill","Chrono Reverie","skill","single_ally",1,"SPD +15%, DMG +20% (2 lượt), đẩy lượt 25%, +1 Time Sand. Đủ 6 cát → Rewind the Moment: hồi 15% HP, DMG +25%, AV về 0, khóa đẩy lượt 2 lượt."),
      sk("ult","Thousand Winds of Time","ultimate","all_allies",0,"Toàn đội DMG +20%, SPD +10% (2 lượt), đẩy lượt 15%, +2 SP, +2 Time Sand."),
      sk("passive","Kairos","passive","none",0,"Đồng minh có SPD buff: +10% Effect RES. Được đẩy lượt: +5 Energy (1 lần mỗi lượt Istaroth).")]};
  })());
  /* ===== NABERIUS / RHINEDOTTIR ===== */
  PHASE_8A_PLACEHOLDERS.push((function(){
    function sk(n,name,type,tt,sp,d,fx,extra){return Object.assign({id:"naberius."+n,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:fx||[],metadata:{noHealEnergy:true}},extra||{});}
    return{id:"genshin.naberius",name:"Naberius / Rhinedottir",gameId:"genshin",rarity:5,element:"imaginary",primaryRole:"support",roleTags:[],dataStatus:"unverified",description:"Ruler of Life · Four Shades · Healer / Summoner / Support.",metadata:{roleLabel:"Healer / Summoner / Support",faction:"Four Shades"},
      baseStats:{hp:2450 /* final: excluded from the global +1000 buff */,atk:155,def:105,spd:105,critRate:5,critDmg:50},energy:{start:0,max:120,ultCost:120},uniqueMechanics:[],skills:[
      sk("basic","Primordial Alchemy","basic","single_enemy",0,"100% ATK, Break 10, +1 SP, +20 Energy. Hồi 5% Max HP của Naberius cho đồng minh có % HP thấp nhất.",[{id:"dmg",type:"damage",value:1,target:"single_enemy"}],{metadata:{noHealEnergy:true,toughness:10}}),
      sk("skill","Flower of Life","skill","all_allies",1,"Tốn 1 SP, +30 Energy. Toàn đội hồi 15% Max HP của Naberius + 150, +1 Life Seed, DEF +20% (2 lượt)."),
      sk("ult","Genesis of the First Life","ultimate","all_allies",0,"120 Energy. Toàn đội hồi 20% Max HP của Naberius + 200, +2 Life Seed, xoá 1 debuff, DMG +15% và Effect RES +20% (2 lượt). Gọi Alchemical Guardian (2 lượt của Naberius).",[],{energyCost:120}),
      sk("passive","Heart of Naberius","passive","none",0,"Hồi máu mục tiêu dưới 50% HP: +15%. Life Seed: +3% Healing Received mỗi hạt (tối đa 3, 3 lượt). Đủ 3 hạt chặn đòn chí tử: còn 1 HP rồi hồi 15% Max HP (1 lần/đồng minh/trận), Naberius +10 Energy. Guardian hồi 6% Max HP của Naberius cho đồng minh bị tấn công (1 lần/hành động).")]};
  })());
  var PHROLOVA_PLAYABLE=(function(){function sk(n,name,type,tt,sp,v,d,x){return Object.assign({id:"phrolova."+n,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]},x||{});}
    return{id:"wuwa.phrolova",name:"Phrolova",gameId:"wuwa",rarity:5,element:"havoc",primaryRole:"sub_dps",description:"Havoc conductor who summons Hecate and gathers Melody.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by Phrolova.",metadata:{roleLabel:"Summoner / Sub DPS / AoE"},
      baseStats:{hp:1150,atk:175,def:90,spd:104,critRate:50,critDmg:100},energy:{start:0,max:130,ultCost:130},uniqueMechanics:[],skills:[
      sk("basic","Movement of Fate","basic","single_enemy",0,1,"100% ATK Havoc DMG to one enemy. +1 SP, +20 Energy, +10 Melody."),sk("skill","Scarlet Requiem","skill","single_enemy",1,1.8,"1 SP. 180% ATK Havoc DMG to one enemy, summons Hecate (SPD 104), +25 Melody, +30 Energy. If Hecate was already on the field she follows up."),
      sk("ult","Symphony of the Abyss","ultimate","all_enemies",0,1.6,"130 Energy. 160% ATK Havoc DMG to all enemies, summons Hecate, +25 Melody. Maestro for her next 3 actions: Hecate deals more DMG and also hits the other enemies.",{energyCost:130}),sk("passive","Unfinished Melody","passive","none",0,0,"Hecate follows up after Phrolova's abilities (35% ATK; Maestro 55% + 20% to others) and attacks on her own turn (45%; Maestro 70% + 20%). Each Hecate attack: +10 Melody. +0.3% Hecate DMG per Melody. At 100 Melody: Grand Finale, 90% ATK to all enemies, Melody resets (the Finale grants none).")]};})();
  var CARTETHYIA_PLAYABLE=(function(){function k(n,name,type,tt,sp,v,d,x){return Object.assign({id:"cartethyia."+n,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]},x||{});}
  return{id:"wuwa.cartethyia",name:"Cartethyia",gameId:"wuwa",rarity:5,element:"aero",primaryRole:"main_dps",description:"Kiếm sĩ gió scale theo Max HP, tích Aero Erosion và biến thành Fleurdelys.",baseStats:{hp:1400,atk:120,def:95,spd:106,critRate:50,critDmg:100},energy:{start:0,max:130,ultCost:130},uniqueMechanics:[],skills:[
  k("basic","Sword to Carve","basic","single_enemy",0,0.075,"7.5% Max HP sát thương Aero. +1 Aero Erosion, +10 Resolve."),
  k("skill","Sword of the Wind","skill","single_enemy",1,0.13,"1 SP. 13% Max HP sát thương Aero. +2 Aero Erosion, +30 Resolve."),
  k("ult","Fleurdelys Ascension","ultimate","all_enemies",0,0.1,"130 Energy. 10% Max HP lên toàn địch, +1 Erosion. Hóa Fleurdelys trong 3 hành động kế tiếp: sát thương theo HP +20%, đổi bộ kỹ năng. Không hồi HP, không đổi Max HP.",{energyCost:130}),
  k("basic_enhanced","Tempest Edge","basic","single_enemy",0,0.1,"Fleurdelys: 10% Max HP (+20% sức mạnh dạng, +6% mỗi tầng Erosion). +1 Erosion, +15 Resolve."),
  k("skill_enhanced","Divine Blades from Heaven","skill","single_enemy",1,0.17,"Fleurdelys, 1 SP: 17% Max HP. Thêm +4% sát thương mỗi tầng Erosion. +1 Erosion, +30 Resolve."),
  k("finisher","Blade of the Howling Tide","ultimate","single_enemy",0,0.3,"Fleurdelys: cần 60 Resolve, 1 lần mỗi lần biến hình. Tiêu toàn bộ Resolve: 30% Max HP, +0.3% sát thương mỗi Resolve, rồi xóa Erosion của mục tiêu.",{energyCost:0}),
  k("passive","Wind's Blessing","passive","none",0,0,"Aero Erosion tối đa 5 tầng, mỗi tầng +6% sát thương của Cartethyia. Đồng đội gây Erosion: +5 Resolve (tối đa 3 lần giữa hai lượt của cô).")]};})();
  var CYRENE_PLAYABLE=(function(){function k(n,name,type,tt,sp,v,d,x){return Object.assign({id:"cyrene."+n,name:name,type:type,targetType:tt,spCost:sp,description:d,effects:v?[{id:"dmg",type:"damage",value:v,target:tt}]:[]},x||{});}
return{id:"hsr.cyrene",name:"Cyrene",gameId:"hsr",rarity:5,element:"ice",primaryRole:"support",description:"Premium Support: ký ức, lời tiên tri và điều khiển lượt.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit.",baseStats:{hp:1250,atk:135,def:100,spd:103,critRate:5,critDmg:50},energy:{start:0,max:130,ultCost:130},uniqueMechanics:[],skills:[
k("basic","Petals of Memory","basic","single_enemy",0,1,"100% ATK lên một địch. +1 Memories."),
k("skill","Memory of Tomorrow","skill","single_ally",1,0,"1 SP. Một đồng đội: DMG +25%, Crit DMG +24% (2 lượt). Đẩy lượt 30% (không áp lên bản thân/Cyrene; mỗi người không nhận 2 lần liên tiếp). +3 Memories."),
k("ult","Eternal Remembrance","ultimate","all_allies",0,0,"130 Energy. Dùng tối đa 6 Memories: toàn đội DMG +20% và thêm 2% mỗi Memory (2 lượt). Đồng đội khác: +10 Energy, đẩy lượt 10%. Người nhận Skill gần nhất: thêm Crit DMG +20%.",{energyCost:130}),
k("rewrite","Rewrite the Moment","ultimate","single_ally",0,0,"Cần 12 Memories, tối đa 2 lần mỗi trận. Một đồng đội khác nhận 1 lượt hành động thêm. Lượt thêm này không tạo Memories.",{energyCost:0}),
k("passive","Chronicle","passive","none",0,0,"Memories tối đa 24. Đồng đội dùng Skill +2, Ultimate +4; được hồi sinh +3 (tối đa 2 lần).")]};})();
  var FUGUE_PLAYABLE = (function () {
    function sk(id, name, type, target, text, fx, x) { return Object.assign({ id: "fugue." + id, name: name, type: type, targetType: target, spCost: 0, description: text, effects: fx }, x || {}); }
    function hit(v, t) { return [{ id: "dmg", type: "damage", value: v, target: t }]; }
    function tr(e, rel, a) { return { id: a, event: e, relation: rel, actions: [{ type: a }] }; }
    return { id: "hsr.fugue", name: "Fugue", gameId: "hsr", rarity: 5, element: "fire", primaryRole: "support", roleTags: ["breaker"],
      description: "A nine-tailed foxian whose spirit flames open the way to Super Break.", dataStatus: "unverified", sourceNote: "Original Gacha Arena kit inspired by Fugue (Honkai: Star Rail). Game-balance values.",
      metadata: { roleLabel: "Break Support / Super Break Enabler / Debuffer" }, baseStats: { hp: 1100, atk: 160, def: 90, spd: 106, critRate: 5, critDmg: 50 }, energy: { start: 0, max: 130, ultCost: 130 },
      skills: [
        sk("basic", "Radiant Streak", "basic", "single_enemy", "Deals 100% ATK Fire damage and reduces 20 Toughness.", hit(1, "single_enemy"), { metadata: { toughness: 20 } }),
        sk("skill", "Virtue Beckons Bliss", "skill", "single_ally", "1 SP. One ally gains Foxian Prayer for 3 of their turns: Break Effect +60%, Toughness damage x1.5, their hits lower enemy DEF by 40% for 2 turns, and they can deal Super Break damage.", [{ id: "mark", type: "buff", value: 0.001, duration: 1, target: "single_ally", config: { kind: "healing_received", effectId: "fg_cs" } }], { spCost: 1 }),
        sk("ult", "Solar Splendor Shines Upon All", "ultimate", "all_enemies", "130 Energy. Deals 180% ATK Fire damage and reduces 30 Toughness on all enemies. All allies can deal Super Break damage for 2 turns.", hit(1.8, "all_enemies"), { energyCost: 130, metadata: { toughness: 30, toughnessOthers: 30 } }),
        sk("talent", "Verity Weaves All", "passive", "none", "Battle start (Technique): all allies gain Break Effect +30% for 2 turns. While Fugue lives, a broken enemy gains a 20-point Cloudflame Luster bar; depleting it deals an extra Break damage hit. Super Break: +40% (Firefly +75%) plus Break Effect/4 (BE capped at 200), applied once per hit.", [], { metadata: { triggers: [tr("BATTLE_START", "any", "fg_open"), tr("AFTER_SKILL", "self", "fg_skill"), tr("AFTER_ULTIMATE", "self", "fg_ult")] } })
      ] };
  })();

  var DAHLIA_PLAYABLE = (function () {
    function sk(id,name,type,target,text,fx,x){return Object.assign({id:"dahlia."+id,name:name,type:type,targetType:target,spCost:0,description:text,effects:fx},x||{});}
    function hit(v,t){return [{id:"dmg",type:"damage",value:v,target:t}];}
    function tr(e,r,a){return {id:a,event:e,relation:r,actions:[{type:a}]};}
    return {id:"hsr.dahlia",name:"The Dahlia",gameId:"hsr",rarity:5,element:"fire",primaryRole:"support",roleTags:["breaker"],
      description:"Hỗ trợ Super Break / Debuff / Sub DPS hệ Fire.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by The Dahlia (Honkai: Star Rail).",
      metadata:{roleLabel:"Super Break Support / Debuffer / Sub DPS"},baseStats:{hp:1150,atk:150,def:95,spd:103,critRate:5,critDmg:50,breakEffect:30},energy:{start:35,max:130,ultCost:130},
      skills:[
        sk("basic","Fleeting Fragrance","basic","single_enemy","100% ATK Fire, giảm 20 Toughness. Khi là Vũ Bạn: gây Super Break lên địch đã vỡ.",hit(1,"single_enemy"),{metadata:{toughness:20}}),
        sk("skill","Lick… Enkindled Betrayal","skill","single_ally","1 SP. The Dahlia và một đồng đội thành Vũ Bạn (3 lượt của mỗi người): Break Effect +40%, Toughness DMG x1.25 (không cộng với Fugue), gây được Super Break.",[{id:"mark",type:"buff",value:0.001,duration:1,target:"single_ally",config:{kind:"healing_received",effectId:"dl_cs"}}],{spCost:1}),
        sk("ult","Wallow… Entombed Ash","ultimate","all_enemies","130 Energy. 200% ATK Fire toàn địch, giảm 30 Toughness, gắn Héo Tàn 3 lượt: DEF -18% (không cộng với DEF giảm của Fugue), nhận Super Break +30%.",hit(2,"all_enemies"),{energyCost:130,metadata:{toughness:30,toughnessOthers:30}}),
        sk("talent","Who's Afraid of Constance?","passive","none","Đầu trận (Technique): bản thân và đồng minh Break Effect cao nhất thành Vũ Bạn 2 lượt, có sẵn 35 Energy. Firefly là Vũ Bạn: Super Break thêm x1.2. Sau khi Vũ Bạn tấn công: The Dahlia đánh theo 3 nhát, mỗi nhát 35% ATK + 5 Toughness (1 lần mỗi hành động, không tự kích lặp).",[],{metadata:{triggers:[tr("BATTLE_START","any","dl_open"),tr("AFTER_SKILL","self","dl_skill"),tr("AFTER_ULTIMATE","self","dl_ult")]}})
      ]};
  })();

  var LS_CFG = root.GA_LS_CFG = { atk:170, basic:1.0, ult:1.5, ultCost:130, skillHeal:[1.3,200], ultHeal:[1.6,250], fyHit:0.6, fyHeal:[0.7,100], saveHeal:[0.8,100], saveAt:0.6, saveCd:2, fyStart:2, fyAdd:3, fyMax:5, befog:1.35, befogTurns:2 };
  var LINGSHA_PLAYABLE={id:"hsr.lingsha",name:"Lingsha",gameId:"hsr",rarity:5,element:"fire",primaryRole:"support",roleTags:["breaker"],description:"Healer và Super Break Support hệ Fire, đồng hành cùng Fuyuan.",dataStatus:"unverified",sourceNote:"Original Gacha Arena kit inspired by Lingsha (Honkai: Star Rail).",metadata:{roleLabel:"Healer / Break Support"},
    baseStats:{hp:1200,atk:LS_CFG.atk,def:95,spd:108,critRate:5,critDmg:50,breakEffect:40},energy:{start:40,max:130,ultCost:130},
    skills:[
      {id:"lingsha.basic",name:"Votive Incense",type:"basic",targetType:"single_enemy",spCost:0,description:"100% ATK Fire, giảm 20 Toughness. Gây Super Break nếu được Fugue/The Dahlia cho phép.",effects:[{id:"dmg",type:"damage",value:LS_CFG.basic,target:"single_enemy"}],metadata:{toughness:20}},
      {id:"lingsha.skill",name:"Smoke and Splendor",type:"skill",targetType:"all_allies",spCost:1,description:"1 SP. Hồi toàn đội 130% ATK +200 (+1% HP), xoá 1 debuff. Fuyuan +3 lượt (tối đa 5) và được đẩy lượt 20%.",effects:[{id:"heal",type:"heal",value:{kind:"percent",amount:1},target:"all_allies"}]},
      {id:"lingsha.ult",name:"Dripping Mistscape",type:"ultimate",targetType:"all_enemies",spCost:0,energyCost:130,description:"130 Energy. 150% ATK Fire toàn địch, giảm 30 Toughness, gắn Befog 2 lượt (+35% Break/Super Break DMG nhận vào). Hồi toàn đội 160% ATK +250. Fuyuan hành động sớm.",effects:[{id:"dmg",type:"damage",value:LS_CFG.ult,target:"all_enemies"}],metadata:{toughness:30,toughnessOthers:30}},
      {id:"lingsha.talent",name:"Mistdance Manifest",type:"passive",targetType:"none",spCost:0,description:"Đầu trận: Fuyuan (SPD 90, 2 lượt) xuất hiện. Mỗi lượt: 60% ATK toàn địch, 10 Toughness, hồi 70% ATK +100 và xoá 1 debuff toàn đội. Khi đồng minh dưới 60% HP: cứu khẩn cấp 80% ATK +100 (hồi chiêu 2 lượt Lingsha).",effects:[]}
    ]};
  var SEED_CHARACTERS = [LINGSHA_PLAYABLE, DAHLIA_PLAYABLE, CYRENE_PLAYABLE, CARTETHYIA_PLAYABLE, PHROLOVA_PLAYABLE, RONOVA_PLAYABLE, YAO_PLAYABLE, AHA_PLAYABLE, SPARXIE_PLAYABLE, SARA_PLAYABLE, YAE_PLAYABLE, LOICO_PLAYABLE, HYACINE_PLAYABLE, EVERNIGHT_PLAYABLE, CASTORICE_PLAYABLE, LUCILLA_PLAYABLE, SUISUI_PLAYABLE, HIYUKI_PLAYABLE, ACHERON_PLAYABLE, FIREFLY_PLAYABLE, JING_YUAN_PLAYABLE, JINHSI_PLAYABLE].concat(PHASE_8A_PLACEHOLDERS, [HYSILENS_PLAYABLE, BLACKSWAN_PLAYABLE, JIAOQIU_PLAYABLE, SILVERWOLF_PLAYABLE, ZHEZHI_PLAYABLE, VERINA_PLAYABLE, RUANMEI_PLAYABLE, TINGYUN_PLAYABLE, SUNDAY_PLAYABLE, GALLAGHER_PLAYABLE, SPARKLE_PLAYABLE, FUGUE_PLAYABLE], JJK);
  /* Global HP buff: +1000 Base HP, applied exactly once to the seed definitions (Mahoraga excluded). */
  SEED_CHARACTERS.forEach(function (c) {
    if (c.id !== "wuwa.augusta" && c.id !== "wuwa.iuno" && c.id !== "genshin.ronova" && c.id !== "jjk.mahoraga" && c.id !== "hsr.castorice" && c.id !== "hsr.evernight" && c.id !== "hsr.hyacine" && c.id !== "hsr.aha" && c.id !== "hsr.sparxie" && c.id !== "hsr.yaoguang" && c.id !== "genshin.naberius") c.baseStats = Object.assign({}, c.baseStats, { hp: c.baseStats.hp + 1000 });
  });

  /* ============================== 8. SHARED INSTANCES ============================== */
  var defaultRegistries = createRegistries();
  var defaultValidator = createValidator(defaultRegistries);
  /* Cân bằng crit: mọi nhân vật tối thiểu 50% Crit Rate / 100% Crit DMG, trừ Firefly. Chỉ số cao hơn được giữ nguyên. */
  SEED_CHARACTERS.forEach(function (c) {
    if (c.id === "hsr.firefly") return;
    var b = c.baseStats;
    c.baseStats = Object.assign({}, b, { critRate: Math.max(50, b.critRate || 0), critDmg: Math.max(100, b.critDmg || 0) });
  });
  var CharacterDB = createCharacterDB({ registries: defaultRegistries, seed: SEED_CHARACTERS, baseCrit: BASE_CRIT });

  /* ============================== 7. DEV DIAGNOSTICS (manual only) ==============================
     Run from the browser console:  GachaArena.DevTests.run()
     Uses throw-away databases (createCharacterDB + createRegistries) — never touches the shared one,
     the Original Game, the DOM or the network. Never invoked automatically. */
  function runDevTests() {
    var results = [];
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + JSON.stringify(a) + ", wanted " + JSON.stringify(b) + ")"); }
    function ok(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function fresh(seed) { return createCharacterDB({ registries: createRegistries(), seed: seed || null }); }
    function valid(extra) { return Object.assign({ id: "hsr.test-char", name: "Test", gameId: "hsr", element: "fire", primaryRole: "tank",
      baseStats: { hp: 10, atk: 1, def: 1, spd: 90 }, energy: { start: 0, max: 100, ultCost: 100 } }, extra || {}); }
    function hasCode(list, code) { return list.some(function (i) { return i.code === code; }); }

    t("namespace initialises", function () { ok(root.GachaArena && root.GachaArena.CharacterDB && root.GachaArena.Validator, "missing parts"); });
    t("seed data loads (4 valid, 0 rejected)", function () { var d = fresh(TEST_CHARACTERS); eq(d.count(), 4); eq(d.getReport().rejected.length, 0); });
    t("lookup by id; unknown id → null", function () { var d = fresh(TEST_CHARACTERS); eq(d.get("hsr.acheron").name, "Acheron"); eq(d.get("nope"), null); });
    t("search by name (case/diacritic-insensitive, multi-word)", function () { var d = fresh(TEST_CHARACTERS); eq(d.search("JING").length, 1); eq(d.search("jing yuan")[0].id, "hsr.jing-yuan"); eq(d.search("   ").length, 0); eq(d.search("zzz").length, 0); });
    t("filter by game / role / role tag / element", function () {
      var d = fresh(TEST_CHARACTERS);
      eq(d.getByGame("hsr").length, 3); eq(d.getByGame("wuwa").length, 1); eq(d.getByGame("genshin").length, 0);
      eq(d.getByRole("main_dps").length, 4); eq(d.getByRole("breaker").length, 1); eq(d.getByRole("breaker", { primaryOnly: true }).length, 0);
      eq(d.getByElement("lightning").length, 2);
    });
    t("supported game ids", function () { var d = fresh(); ok(d.getGameIds().indexOf("hsr") !== -1 && d.getGameIds().indexOf("reverse1999") !== -1); eq(fresh(TEST_CHARACTERS).getGameIds({ onlyWithCharacters: true }).length, 2); });
    t("duplicate id detected and original kept", function () { var d = fresh(); ok(d.register(valid()).ok); var r = d.register(valid({ name: "Other" })); ok(!r.ok && hasCode(r.errors, "DUPLICATE_ID")); eq(d.get("hsr.test-char").name, "Test"); });
    t("invalid stats detected (negative hp, crit rate > cap, missing spd)", function () {
      var d = fresh();
      ok(hasCode(d.validate(valid({ baseStats: { hp: -5, atk: 1, def: 1, spd: 90 } })).errors, "BAD_STAT"));
      ok(hasCode(d.validate(valid({ baseStats: { hp: 10, atk: 1, def: 1, spd: 90, critRate: 120 } })).errors, "BAD_STAT"));
      ok(hasCode(d.validate(valid({ baseStats: { hp: 10, atk: 1, def: 1 } })).errors, "BAD_STAT"));
      ok(d.validate(valid({ baseStats: { hp: 10, atk: 1, def: 1, spd: 90, critDmg: 250 } })).valid, "critDmg above 100 must be allowed");
    });
    t("invalid energy detected (start > max, ultCost > max)", function () {
      var d = fresh();
      ok(hasCode(d.validate(valid({ energy: { start: 200, max: 100, ultCost: 100 } })).errors, "BAD_ENERGY"));
      ok(hasCode(d.validate(valid({ energy: { start: 0, max: 100, ultCost: 150 } })).errors, "BAD_ENERGY"));
      ok(d.validate(valid({ energy: { mode: "none" } })).valid, "mode 'none' needs no numbers");
    });
    t("invalid roles / game / element handling", function () {
      var d = fresh();
      ok(hasCode(d.validate(valid({ primaryRole: "wizard" })).errors, "BAD_ROLE"));
      ok(hasCode(d.validate(valid({ roleTags: ["tank", "nope"] })).errors, "BAD_ROLE"));
      ok(hasCode(d.validate(valid({ gameId: "mystery" })).errors, "UNKNOWN_GAME"));
      var r = d.validate(valid({ element: "plasma" })); ok(r.valid && hasCode(r.warnings, "UNKNOWN_ELEMENT"));
    });
    t("invalid skill structures detected", function () {
      var d = fresh();
      ok(hasCode(d.validate(valid({ skills: [{ id: "a", name: "x", type: "bogus" }] })).errors, "BAD_SKILL_TYPE"));
      ok(hasCode(d.validate(valid({ skills: [{ id: "a", name: "x", type: "basic", spCost: -1 }] })).errors, "BAD_COST"));
      ok(hasCode(d.validate(valid({ skills: [{ id: "a", name: "x", type: "basic" }, { id: "a", name: "y", type: "skill" }] })).errors, "DUP_SKILL_ID"));
      ok(hasCode(d.validate(valid({ skills: [{ id: "a", name: "x", type: "unique", mechanicRef: "ghost" }] })).errors, "BAD_MECHANIC_REF"));
      ok(hasCode(d.validate(valid({ skills: "nope" })).errors, "BAD_SKILLS"));
      ok(hasCode(d.validate(valid({ skills: [{ id: "u", name: "Ult", type: "ultimate", energyCost: 999 }] })).errors, "COST_EXCEEDS_MAX"));
    });
    t("invalid effects detected; unknown effect type is only a warning", function () {
      var d = fresh();
      var bad = d.validate(valid({ skills: [{ id: "a", name: "x", type: "skill", effects: [{ id: "e1", type: "damage", duration: -3 }] }] }));
      ok(hasCode(bad.errors, "BAD_DURATION"));
      var unk = d.validate(valid({ skills: [{ id: "a", name: "x", type: "skill", effects: [{ id: "e1", type: "laser_beam" }] }] }));
      ok(unk.valid && hasCode(unk.warnings, "UNKNOWN_EFFECT_TYPE"));
      ok(hasCode(d.validate(valid({ skills: [{ id: "a", name: "x", type: "skill", effects: [{ id: "e1", type: "damage" }, { id: "e1", type: "heal" }] }] })).errors, "DUP_EFFECT_ID"));
    });
    t("unknown unique mechanic does not crash (warning only, character still loads)", function () {
      var d = fresh();
      var r = d.register(valid({ id: "hsr.mystery", uniqueMechanics: [{ id: "m", type: "totally_new_thing", config: { x: 1 } }] }));
      ok(r.ok && hasCode(r.warnings, "UNKNOWN_MECHANIC_TYPE"));
      eq(defaultRegistries.mechanics.resolve("totally_new_thing").registered, false);
      ok(typeof defaultRegistries.mechanics.resolve("totally_new_thing").describe() === "string");
    });
    t("bad mechanic config on a registered type is reported; throwing handler is contained", function () {
      var regs = createRegistries(), d = createCharacterDB({ registries: regs });
      ok(hasCode(d.validate(valid({ uniqueMechanics: [{ id: "m", type: "stacking_counter", config: { maxStacks: -2 } }] })).errors, "BAD_MECHANIC_CONFIG"));
      ok(regs.mechanics.register("explosive", { validateConfig: function () { throw new Error("boom"); } }).ok);
      var r = d.validate(valid({ uniqueMechanics: [{ id: "m", type: "explosive", config: {} }] }));
      ok(hasCode(r.errors, "MECHANIC_VALIDATOR_FAILED"));
    });
    t("new mechanic type can be registered without touching the DB code", function () {
      var regs = createRegistries(), d = createCharacterDB({ registries: regs });
      ok(regs.mechanics.register("my_new_mechanic", { label: "x" }).ok);
      ok(!regs.mechanics.register("my_new_mechanic", {}).ok, "duplicate registration must be rejected");
      var r = d.validate(valid({ uniqueMechanics: [{ id: "m", type: "my_new_mechanic" }] }));
      ok(r.valid && r.warnings.length === 0);
    });
    t("executable code / unsafe data in a character is rejected", function () {
      var d = fresh();
      ok(hasCode(d.validate(valid({ metadata: { run: function () { return 1; } } })).errors, "UNSAFE_DATA"));
      ok(hasCode(d.validate(valid({ metadata: JSON.parse('{"__proto__":{"x":1}}') })).errors, "UNSAFE_DATA"));
      ok(hasCode(d.validate(valid({ baseStats: { hp: NaN, atk: 1, def: 1, spd: 1 } })).errors, "UNSAFE_DATA"));
      ok(hasCode(d.validate(new Date()).errors, "NOT_OBJECT"));
    });
    t("image paths validated; missing image falls back safely", function () {
      var d = fresh();
      ok(hasCode(d.validate(valid({ images: { portrait: "javascript:alert(1)" } })).errors, "BAD_IMAGE"));
      ok(d.validate(valid({ images: { portrait: "./img/a.png", icon: "https://example.com/i.webp" } })).valid);
      ok(d.register(valid()).ok);
      ok(/^data:image\/svg/.test(d.getImage("hsr.test-char", "combat")), "fallback expected");
      ok(/^data:image\/svg/.test(d.getImage("does.not.exist", "icon")), "fallback expected for unknown id");
    });
    t("sensible defaults for optional fields (crit, roleTags, images, gameName)", function () {
      var d = fresh(); ok(d.register(valid()).ok); var c = d.get("hsr.test-char");
      eq(c.baseStats.critRate, 50); eq(c.baseStats.critDmg, 100); eq(c.baseStats.critRateCap, 100);
      eq(c.roleTags.length, 0); eq(c.gameName, "Honkai: Star Rail"); eq(c.images.portrait, null); eq(c.dataStatus, "unverified");
    });
    t("invalid entries do not corrupt the database (valid ones still load)", function () {
      var d = fresh(); var r = d.registerMany([valid({ id: "hsr.a" }), valid({ id: "hsr.b", primaryRole: "x" }), valid({ id: "hsr.c" })]);
      eq(r.loaded, 2); eq(r.rejected, 1); eq(d.count(), 2); eq(d.getReport().rejected.length, 1);
    });
    t("returned data cannot mutate the stored database", function () {
      var d = fresh(TEST_CHARACTERS);
      var c = d.get("hsr.acheron"); c.name = "HACKED"; c.baseStats.hp = 1; c.skills.length = 0; c.uniqueMechanics.push({});
      var all = d.getAll(); all[0].name = "HACKED"; all.length = 0; d.search("acheron")[0].element = "x"; d.getByGame("hsr")[0].id = "x";
      var again = d.get("hsr.acheron");
      eq(again.name, "Acheron"); eq(again.baseStats.hp, 1000); ok(again.skills.length > 0); eq(again.uniqueMechanics.length, 1); eq(d.count(), 4);
      eq(d.getReport().loaded.length, 4);
    });
    t("input object is not kept by reference", function () {
      var d = fresh(), src = valid(); d.register(src); src.name = "CHANGED"; src.baseStats.hp = 1; eq(d.get("hsr.test-char").name, "Test"); eq(d.get("hsr.test-char").baseStats.hp, 10);
    });
    t("seed raw data is not mutated by loading", function () { var before = JSON.stringify(TEST_CHARACTERS); fresh(TEST_CHARACTERS).count(); eq(JSON.stringify(TEST_CHARACTERS), before); });
    t("energy is separate from base stats (energy as a stat is flagged)", function () {
      var r = fresh().validate(valid({ baseStats: { hp: 10, atk: 1, def: 1, spd: 90, energy: 50 } })); ok(r.valid && hasCode(r.warnings, "UNKNOWN_FIELD"));
    });
    t("shared registries are not mutated by throw-away registries", function () {
      var regs = createRegistries(); regs.games.register("tmpgame", { name: "Tmp" }); ok(!defaultRegistries.games.has("tmpgame"));
    });
    t("error messages name the character and the field", function () {
      var r = fresh().validate(valid({ baseStats: { hp: -1, atk: 1, def: 1, spd: 1 } })); ok(/^\[hsr\.test-char\] baseStats\.hp: /.test(r.errors[0].text), r.errors[0].text);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 2A diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }

  /* ============================== 8. NAMESPACE EXPORT ============================== */
  root.GachaArena = Object.freeze({
    version: "2A.1",
    schemaVersion: SCHEMA_VERSION,
    Schema: deepFreeze({ ROLES: ROLES, SKILL_TYPES: SKILL_TYPES, TARGET_TYPES: TARGET_TYPES, STACK_MODES: STACK_MODES, DATA_STATUS: DATA_STATUS,
                         ENERGY_MODES: ENERGY_MODES, IMAGE_KINDS: IMAGE_KINDS, DEFAULTS: DEFAULTS, FALLBACK_IMAGE: FALLBACK_IMAGE }),
    Games: defaultRegistries.games,
    Elements: defaultRegistries.elements,
    Effects: defaultRegistries.effects,
    UniqueMechanics: defaultRegistries.mechanics,
    Validator: defaultValidator,
    CharacterDB: CharacterDB,
    TestData: Object.freeze({ characters: function () { return deepClone(TEST_CHARACTERS); }, seedCharacters: function () { return deepClone(SEED_CHARACTERS); }, isPlaceholder: true }),
    createCharacterDB: createCharacterDB,
    createRegistries: createRegistries,
    DevTests: Object.freeze({ run: runDevTests })
  });
})(window);
