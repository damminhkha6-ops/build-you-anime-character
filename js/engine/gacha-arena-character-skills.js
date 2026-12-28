
/* =====================================================================================
   GACHA ARENA — STEP 3A: CHARACTER SKILL SYSTEM (+ Acheron, the first playable character)
   -------------------------------------------------------------------------------------
   Extends the namespace with  GachaArena.CharacterSkills  (no new globals).
   What it is : the reusable layer that connects CHARACTER DATA (Character Database entries) to the EXISTING Battle Engine
                and Battle State. It adds no second engine and no damage maths. Everything a character does that the
                engine cannot already express is described as DATA and interpreted here:
                  * unique mechanics   -> behaviors   (registered per mechanic type, e.g. "stacking_counter")
                  * passive talents    -> skill.metadata.triggers   (event -> filtered -> actions)
                  * ability requirements / costs -> skill.conditions + skill.metadata.uniqueCosts (enforced through the
                    engine's ability gates, a small reusable extension added to the engine in this step)
   Per battle : attach(engine, battle) creates ONE session per engine. A session initialises every character's runtime state
                (BattleState uniqueState), registers its passive triggers (engine.on) and ability gates
                (engine.registerAbilityGate), and dispose() removes all of it again. Sessions never share state, so any number of
                battles (and any number of copies of the same character in one battle) are independent.
   Safety     : the whole battle is validated BEFORE anything is registered (a bad definition is rejected, nothing is half
                installed); attach is idempotent (no duplicate triggers); trigger handlers run inside the engine's transaction,
                recursion / depth / budget guards, so a faulty passive cannot loop forever; unique values live in the BattleState
                snapshot, so snapshot / restore keep working (restoring into a NEW battle only needs attach() again).
   Acheron    : lives in the Character Database as plain data (see ACHERON_PLAYABLE). Her Slashed Dream stacks, her stack generation
                (basic +1, skill +2, hit +1 once per turn, kill +2), the 9-stack Ultimate requirement and the consumption of those
                stacks are all executed by the generic code in this block. No character name appears in the engine.
   Dev tests  : GachaArena.DevTests.runCharacterSkills()   Step 3A tests
                GachaArena.DevTests.runAll()                2A + 2B + 2C + 2D + 3A
   Nothing runs at page load except registering this module.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.BattleEngine || !base.BattleState || !base.CharacterDB || !base.DevTests || !base.DevTests.runCombatMechanics || base.CharacterSkills) return;
  var EN = base.BattleEngine, BS = base.BattleState;
  var hasOwn = Object.prototype.hasOwnProperty;

  /* ============================== 1. UTILITIES ============================== */
  function isPlain(v) { if (v === null || typeof v !== "object") return false; var p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
  function oneOf(list, v) { return list.indexOf(v) !== -1; }
  function mkIssue(code, field, message) { return { code: code, field: field, message: message, text: field + ": " + message }; }
  function fail(code, field, message) { var i = mkIssue(code, field, message); return { ok: false, errors: [i], error: i.text }; }
  function failMany(issues) { return { ok: false, errors: issues, error: issues.length ? issues[0].text : "unknown error" }; }
  function jsonCopy(v) { try { return JSON.parse(JSON.stringify(v)); } catch (e) { return undefined; } }

  var KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/;            /* keys inside BattleState uniqueState values */
  var SUB_RE = /^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,63}$/;       /* skill / mechanic / trigger ids */
  var TYPE_RE = /^[a-z][a-z0-9_]{1,47}$/;                   /* registry keys */
  var RELATIONS = ["any", "self", "ally", "enemy", "self_or_ally"];
  var ACTION_TYPES = ["basic", "skill", "ultimate"];
  var SKILL_LOG_TYPES = Object.freeze(["UNIQUE_RESOURCE_GAINED", "UNIQUE_RESOURCE_SPENT", "HP_CONSUMED", "STATE_ENTERED", "STATE_EXITED"]); /* accepted by the existing log API (any A-Z_ type) */

  /* ============================== 2. REGISTRIES ==============================
     A registry set is { behaviors, actions, conditions }. The shared default set is what attach() uses; tests and future
     characters can build their own with createRegistries() and pass it as options.registries.
       behavior  (keyed by UNIQUE MECHANIC type): { validateConfig(config, def) -> string[], init(ctx) }
                 init({ battle, instance, mechanic, def, mechanicId }) prepares the runtime slot (never overwrites restored values).
       action    (keyed by trigger ACTION type)  : { validate(action, def) -> string[], run(ctx, action) }
                 ctx = { battle, engine, ownerId, event, def, emit(type, source, targets, message, data) }; a throw is contained by the engine.
       condition (keyed by skill CONDITION type) : { validate(params, def) -> string[], check(gate, params, def) -> null | { code, message } }
                 gate = the engine's ability-gate context ({ actorId, actor, skill, actionType, targetIds, battle }). */
  function createRegistry(label) {
    var map = new Map();
    return Object.freeze({
      label: label,
      register: function (key, def) {
        if (typeof key !== "string" || !TYPE_RE.test(key)) return fail("BAD_TYPE_KEY", "key", label + " key must match " + TYPE_RE);
        if (!isPlain(def)) return fail("BAD_HANDLER", "handler", label + " handler must be a plain object");
        if (map.has(key)) return fail("DUPLICATE_TYPE", "key", label + " '" + key + "' is already registered");
        map.set(key, Object.freeze(Object.assign({}, def)));
        return { ok: true, key: key };
      },
      has: function (k) { return map.has(k); },
      get: function (k) { return map.get(k) || null; },
      ids: function () { return Array.from(map.keys()); }
    });
  }

  /* --- unique counter helpers shared by the built-in behavior, action and condition --- */
  function mechanicDef(def, mechanicId) {
    var list = Array.isArray(def && def.uniqueMechanics) ? def.uniqueMechanics : [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === mechanicId) return list[i];
    return null;
  }
  function counterKey(m, key) { return key != null ? key : (m && m.config && isStr(m.config.key) ? m.config.key : "stacks"); }
  function counterMax(m) { return m && m.config && isInt(m.config.maxStacks) ? m.config.maxStacks : null; }
  function readCounter(character, mechanicId, key) {
    var u = character && character.uniqueState && hasOwn.call(character.uniqueState, mechanicId) ? character.uniqueState[mechanicId] : null;
    var v = u && u.values ? u.values[key] : undefined;
    return isNum(v) ? v : 0;
  }

  function seedStackingCounter(reg) {
    reg.behaviors.register("stacking_counter", {
      validateConfig: function (c) {
        var e = [];
        if (!isInt(c.maxStacks) || c.maxStacks < 1) e.push("config.maxStacks must be an integer >= 1");
        if (c.startStacks != null && !(isInt(c.startStacks) && c.startStacks >= 0 && (!isInt(c.maxStacks) || c.startStacks <= c.maxStacks))) e.push("config.startStacks must be an integer between 0 and maxStacks");
        if (c.key != null && !(typeof c.key === "string" && KEY_RE.test(c.key))) e.push("config.key must match " + KEY_RE);
        if (c.resource != null && !isStr(c.resource)) e.push("config.resource must be a non-empty string");
        return e;
      },
      init: function (ctx) {
        var c = ctx.mechanic.config || {}, key = counterKey(ctx.mechanic), vals = (ctx.instance.uniqueState[ctx.mechanicId] || { values: {} }).values, set = function (k, v) {
          var r = ctx.battle.setUniqueValue(ctx.instance.instanceId, ctx.mechanicId, k, v); if (!r || r.ok !== true) throw new Error("could not initialise " + ctx.mechanicId + "." + k + ": " + (r && r.error));
        };
        if (!isNum(vals[key])) set(key, isInt(c.startStacks) ? c.startStacks : 0);   /* a restored value is never overwritten */
        if (!isNum(vals.maxStacks)) set("maxStacks", c.maxStacks);
        if (isInt(c.allyDebuffGain) && c.allyDebuffGain > 0 && !isNum(vals.allyDebuffGain)) set("allyDebuffGain", c.allyDebuffGain);
        if (isStr(c.resource) && typeof vals.resource !== "string") set("resource", c.resource);
      }
    });
    reg.actions.register("unique_counter", {
      validate: function (a, def) {
        var e = [], m = mechanicDef(def, a.mechanicId);
        if (!isStr(a.mechanicId) || !m) e.push("action.mechanicId '" + String(a.mechanicId) + "' is not a unique mechanic of this character");
        if (!isInt(a.amount) || a.amount === 0) e.push("action.amount must be a non-zero integer (negative values spend)");
        if (a.key != null && !(typeof a.key === "string" && KEY_RE.test(a.key))) e.push("action.key must match " + KEY_RE);
        if (m && counterMax(m) === null) e.push("mechanic '" + a.mechanicId + "' has no config.maxStacks, so the counter has no limit to respect");
        return e;
      },
      /* Gains are clamped to [0, maxStacks]; a gain that changes nothing (already full) is not logged. */
      run: function (ctx, a) {
        var m = mechanicDef(ctx.def, a.mechanicId), key = counterKey(m, a.key), max = counterMax(m);
        var before = readCounter(ctx.battle.getCharacter(ctx.ownerId), a.mechanicId, key);
        var r = ctx.battle.adjustUniqueCounter(ctx.ownerId, a.mechanicId, key, a.amount, { min: 0, max: max });
        if (!r || r.ok !== true) throw new Error("unique counter update rejected: " + (r && r.error));
        var after = r.value, delta = after - before;
        if (delta !== 0) ctx.emit(delta > 0 ? "UNIQUE_RESOURCE_GAINED" : "UNIQUE_RESOURCE_SPENT", ctx.ownerId, [ctx.ownerId],
          ctx.character().characterName + (delta > 0 ? " gained " : " lost ") + Math.abs(delta) + " " + ((m.config && (m.config.label || m.config.resource)) || a.mechanicId) + " (" + after + "/" + max + ")",
          { mechanicId: a.mechanicId, key: key, resource: (m.config && m.config.resource) || null, amount: delta, requested: a.amount, before: before, after: after, max: max, event: ctx.event && ctx.event.event || null });
      }
    });
    reg.conditions.register("unique_counter_min", {
      validate: function (p, def) {
        var e = [], m = isStr(p.mechanicId) ? mechanicDef(def, p.mechanicId) : null;
        if (!m) e.push("params.mechanicId '" + String(p.mechanicId) + "' is not a unique mechanic of this character");
        if (!isInt(p.amount) || p.amount < 1) e.push("params.amount must be an integer >= 1");
        if (p.key != null && !(typeof p.key === "string" && KEY_RE.test(p.key))) e.push("params.key must match " + KEY_RE);
        if (m && isInt(p.amount) && counterMax(m) !== null && p.amount > counterMax(m)) e.push("params.amount (" + p.amount + ") exceeds the mechanic's maxStacks (" + counterMax(m) + "): it could never be met");
        return e;
      },
      check: function (g, p, def) {
        var m = mechanicDef(def, p.mechanicId), key = counterKey(m, p.key), have = readCounter(g.battle.getCharacter(g.actorId), p.mechanicId, key);
        if (have >= p.amount) return null;
        return { code: "INSUFFICIENT_UNIQUE_RESOURCE", field: "uniqueState." + p.mechanicId + "." + key,
                 message: "'" + g.skill.name + "' needs " + p.amount + " " + ((m && m.config && (m.config.label || m.config.resource)) || p.mechanicId) + ", has " + have };
      }
    });
  }


  /* ============================== 2b. ALTERNATE STATE / TRANSFORMATION (Phase 3B) ==============================
     A reusable "alternate state" mechanic (mechanic type "alternate_state"). Data only: config = { label?, states: [...], defaultState?, definitions: {
       <state>: { label?, duration (the owner's OWN regular turns), modifiers: [{ kind, amount, mode? }] } } }.
       * Entering   : an ability with metadata.stateChange { mechanicId, enter } enters the state INSIDE the action's transaction (a later failure rolls it back).
                      Temporary stat modifiers are ordinary permanent engine status effects tagged with the state; entering twice is refused.
       * Duration   : stored per character instance in BattleState uniqueState (state / remaining / enteredTurn), so it survives snapshot + restore.
                      The mechanic's own TURN_END trigger counts it down (the turn in which the state was entered does not count, extra turns do not count).
       * Exiting    : on expiry (or defeat) every tagged effect is removed through the engine, so stats return exactly to their baseline.
       * Abilities  : skill.conditions { type: "state_is", params: { mechanicId, state } } decide which version of an ability is usable; when no skillId is
                      given the engine picks the first ability of the requested type whose gates pass (see pickSkill in the engine). */
  function isAltMech(m) { return !!m && m.type === "alternate_state" && isPlain(m.config) && Array.isArray(m.config.states) && m.config.states.length >= 2; }
  function altDefault(m) { return isStr(m.config.defaultState) ? m.config.defaultState : m.config.states[0]; }
  function altLabel(m) { return isStr(m.config.label) ? m.config.label : m.id; }
  function readAlt(character, mechanicId) {
    var u = character && character.uniqueState && hasOwn.call(character.uniqueState, mechanicId) ? character.uniqueState[mechanicId] : null, v = u && u.values ? u.values : {};
    return { state: typeof v.state === "string" ? v.state : null, remaining: isNum(v.remaining) ? v.remaining : 0, enteredTurn: isNum(v.enteredTurn) ? v.enteredTurn : 0 };
  }
  function altCurrent(character, m) { var st = readAlt(character, m.id).state; return st === null ? altDefault(m) : st; }
  function stateEffectId(mid, st, kind) { return String(mid + "." + st + "." + kind).slice(0, 64); }
  function setU(battle, id, mid, key, val) {
    var r = battle.setUniqueValue(id, mid, key, val);
    if (!r || r.ok !== true) throw new Error("could not update " + mid + "." + key + ": " + (r && r.error));
  }
  /* env = { engine, battle, ownerId, emit } */
  function enterState(env, m, stateName) {
    var sd = m.config.definitions && m.config.definitions[stateName];
    if (!sd) throw new Error("state '" + stateName + "' is not defined for mechanic " + m.id);
    var ch = env.battle.getCharacter(env.ownerId);
    if (!ch || !ch.alive || ch.defeated) throw new Error("a defeated character cannot enter a state");
    if (altCurrent(ch, m) !== altDefault(m)) throw new Error(altLabel(m) + " is already active");
    var kinds = [];
    (sd.modifiers || []).forEach(function (mod) {
      var r = env.engine.applyEffect({ kind: mod.kind, amount: mod.amount, mode: mod.mode, duration: "permanent", targetId: env.ownerId, sourceId: env.ownerId,
        effectId: stateEffectId(m.id, stateName, mod.kind), stackBehavior: "replace", metadata: { stateMechanicId: m.id, stateName: stateName } });
      if (!r || r.ok !== true || r.applied !== true) throw new Error("could not apply the " + mod.kind + " modifier of " + stateName + ": " + (r && r.error || "not applied"));
      kinds.push(mod.kind);
    });
    setU(env.battle, env.ownerId, m.id, "state", stateName);
    setU(env.battle, env.ownerId, m.id, "remaining", sd.duration);
    setU(env.battle, env.ownerId, m.id, "enteredTurn", env.battle.getInfo().turnNumber);
    env.emit("STATE_ENTERED", env.ownerId, [env.ownerId], ch.characterName + " entered " + (isStr(sd.label) ? sd.label : stateName) + " (" + sd.duration + " turns)",
      { mechanicId: m.id, state: stateName, duration: sd.duration, modifiers: kinds });
  }
  function exitState(env, m, reason) {
    var ch = env.battle.getCharacter(env.ownerId); if (!ch) return false;
    var cur = altCurrent(ch, m), dflt = altDefault(m); if (cur === dflt) return false;
    if (ch.alive && !ch.defeated) {
      (env.battle.getEffects(env.ownerId) || []).forEach(function (e) {
        var md = e.metadata;
        if (isPlain(md) && md.stateMechanicId === m.id && md.stateName === cur) {
          var r = env.engine.removeEffect(e.effectInstanceId);
          if (!r || r.ok !== true) throw new Error("could not remove the " + e.effectId + " modifier: " + (r && r.error));
        }
      });
    }
    setU(env.battle, env.ownerId, m.id, "state", dflt);
    setU(env.battle, env.ownerId, m.id, "remaining", 0);
    setU(env.battle, env.ownerId, m.id, "enteredTurn", 0);
    env.emit("STATE_EXITED", env.ownerId, [env.ownerId], ch.characterName + " left " + cur + " (" + (reason || "reset") + ")", { mechanicId: m.id, state: cur, to: dflt, reason: reason || "reset" });
    return true;
  }
  /* HP consumed by an ability: never lethal, never below `leaveAtLeast` (default 1). Not damage: no shield use, no hit triggers. */
  function applyHpCost(env, gc, cost) {
    var ch = env.battle.getCharacter(gc.actorId), req = Math.round((cost.current ? ch.currentHP : ch.maxHP) * (cost.low && ch.currentHP < ch.maxHP * 0.3 ? cost.low : cost.percentMaxHp) / 100), floor = isInt(cost.leaveAtLeast) ? cost.leaveAtLeast : 1;
    var before = ch.currentHP, after = Math.min(before, Math.max(floor, before - req)), used = before - after;
    if (used <= 0) return;
    var r = env.battle.setResource(gc.actorId, "hp", after);
    if (!r || r.ok !== true) throw new Error("could not consume HP: " + (r && r.error));
    if (gc.skill.id !== "castorice.skill_enhanced") env.battle.getCharacters().forEach(function (c) {
      if (c.characterId !== "hsr.castorice" || c.teamId !== ch.teamId || !c.alive || c.defeated || c.metadata.caNW) return;
      var n = Math.min(6, (c.metadata.caNB || 0) + 1.5); env.battle.setMeta(c.instanceId, { caNB: n, caNW: n >= 6 });
    });
    env.emit("HP_CONSUMED", gc.actorId, [gc.actorId], ch.characterName + " consumed " + used + " HP for " + gc.skill.name + " (" + after + "/" + ch.maxHP + ")",
      { amount: used, requested: req, before: before, after: after, maxHP: ch.maxHP, percentMaxHp: cost.percentMaxHp, skillId: gc.skill.id, floored: before - req < floor });
  }
  function envOf(ctx) { return { engine: ctx.engine, battle: ctx.battle, ownerId: ctx.ownerId, emit: ctx.emit }; }

  function seedAlternateState(reg) {
    reg.behaviors.register("alternate_state", {
      validateConfig: function (c) {
        if (c.placeholder === true && c.states == null) return []; /* inert placeholder data */
        var e = [];
        if (!Array.isArray(c.states) || c.states.length < 2 || !c.states.every(function (x) { return typeof x === "string" && SUB_RE.test(x); }) || new Set(c.states).size !== c.states.length) { e.push("config.states must be an array of 2+ unique state ids"); return e; }
        if (c.defaultState != null && c.states.indexOf(c.defaultState) === -1) e.push("config.defaultState must be one of config.states");
        if (c.label != null && !isStr(c.label)) e.push("config.label must be a non-empty string");
        var dflt = isStr(c.defaultState) ? c.defaultState : c.states[0];
        if (!isPlain(c.definitions)) { e.push("config.definitions must be an object keyed by state"); return e; }
        Object.keys(c.definitions).forEach(function (k) { if (c.states.indexOf(k) === -1 || k === dflt) e.push("config.definitions." + k + " is not a non-default state"); });
        c.states.forEach(function (st) {
          if (st === dflt) return;
          var d = c.definitions[st], q = "config.definitions." + st;
          if (!isPlain(d)) { e.push(q + " is required"); return; }
          if (!isInt(d.duration) || d.duration < 1 || d.duration > 99) e.push(q + ".duration must be an integer from 1 to 99 (the owner's own turns)");
          if (d.modifiers != null) {
            if (!Array.isArray(d.modifiers) || d.modifiers.length > 8) e.push(q + ".modifiers must be an array of at most 8 { kind, amount, mode? }");
            else d.modifiers.forEach(function (mod, i) {
              var b = isPlain(mod) ? EN.Effects.build({ kind: mod.kind, amount: mod.amount, mode: mod.mode, duration: "permanent", effectId: stateEffectId("m", st, mod.kind) }) : null, cat = b && b.ok ? b.def.category : null;
              if (!b || !b.ok || (cat !== "stat" && cat !== "multiplier")) e.push(q + ".modifiers[" + i + "] must be a stat or multiplier effect { kind, amount, mode? }" + (b && !b.ok ? " (" + b.error + ")" : ""));
            });
          }
        });
        return e;
      },
      init: function (ctx) {
        var c = ctx.mechanic.config || {}; if (!isAltMech(ctx.mechanic)) return;
        var vals = (ctx.instance.uniqueState[ctx.mechanicId] || { values: {} }).values;
        if (typeof vals.state !== "string") setU(ctx.battle, ctx.instance.instanceId, ctx.mechanicId, "state", altDefault(ctx.mechanic)); /* restored values are never overwritten */
        if (!isNum(vals.remaining)) setU(ctx.battle, ctx.instance.instanceId, ctx.mechanicId, "remaining", 0);
        if (!isNum(vals.enteredTurn)) setU(ctx.battle, ctx.instance.instanceId, ctx.mechanicId, "enteredTurn", 0);
      },
      /* Triggers owned by the mechanic itself: the duration countdown and the cleanup when the owner is defeated. */
      triggers: function (m) {
        if (!isAltMech(m)) return [];
        return [
          { id: "state_tick_" + m.id, event: "TURN_END", relation: "self", actions: [{ type: "state_tick", mechanicId: m.id }] },
          { id: "state_defeat_" + m.id, event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: [{ type: "state_reset", mechanicId: m.id, reason: "defeated" }] }];
      }
    });
    function mechCheck(a, def) { var m = isStr(a.mechanicId) ? mechanicDef(def, a.mechanicId) : null; return isAltMech(m) ? [] : ["action.mechanicId '" + String(a.mechanicId) + "' is not an alternate-state mechanic of this character"]; }
    reg.actions.register("state_tick", {
      validate: mechCheck,
      run: function (ctx, a) {
        var m = mechanicDef(ctx.def, a.mechanicId); if (!isAltMech(m)) return;
        if (m.config.persistent) return; /* toggled forms (Phoebe) stay until switched again */
        if (ctx.event && ctx.event.data && ctx.event.data.extraTurn) return; /* extra turns never tick durations */
        var ch = ctx.battle.getCharacter(ctx.ownerId), st = readAlt(ch, m.id);
        if (st.state === null || st.state === altDefault(m)) return;
        if (st.enteredTurn === ctx.battle.getInfo().turnNumber) return; /* the turn the state was entered does not count */
        var left = st.remaining - 1;
        if (left <= 0) exitState(envOf(ctx), m, "expired"); else setU(ctx.battle, ctx.ownerId, m.id, "remaining", left);
      }
    });
    reg.actions.register("state_reset", {
      validate: mechCheck,
      run: function (ctx, a) { var m = mechanicDef(ctx.def, a.mechanicId); if (isAltMech(m)) exitState(envOf(ctx), m, isStr(a.reason) ? a.reason : "reset"); }
    });
    /* Damage to every living enemy EXCEPT the primary target of the triggering attack: a plain engine.dealDamage (ATK multiplier, DEF, damage modifiers; never crits). */
    reg.actions.register("splash_damage", {
      validate: function (a) { return isNum(a.multiplier) && a.multiplier > 0 && a.multiplier <= 10 ? [] : ["action.multiplier must be a number > 0 and <= 10 (x ATK)"]; },
      run: function (ctx, a) {
        var d = ctx.event && ctx.event.data || {}, owner = ctx.battle.getCharacter(ctx.ownerId); if (!owner) return;
        ctx.battle.getActiveCharacters().forEach(function (c) {
          if (c.teamId === owner.teamId || c.instanceId === d.targetId) return;
          var r = ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: c.instanceId, multiplier: a.multiplier, label: "splash" });
          if (!r || r.ok !== true) throw new Error("splash damage rejected: " + (r && r.error));
        });
      }
    });
    /* Applies one ordinary timed status effect to the owner, optionally only while the owner's HP is at or below a percentage. */
    /* Phase 8B: reusable DoT presets + Kafka's actions. */
    reg.dots = Object.freeze({ shock: { effectId: "shock", atkRatio: 0.6, duration: 3, stackBehavior: "refresh", maxStacks: 1 }, burn: { effectId: "burn", atkRatio: 0.5, duration: 3, stackBehavior: "refresh", maxStacks: 1 },
      bleed: { effectId: "bleed", atkRatio: 0.7, duration: 2, stackBehavior: "refresh", maxStacks: 1 }, wind_shear: { effectId: "wind_shear", atkRatio: 0.25, duration: 3, stackBehavior: "stack", maxStacks: 3 } });
    function need(r) { if (!r || r.ok !== true) throw new Error("Kafka action rejected: " + (r && r.error)); return r; }
    function up(c) { return !!c && c.alive && !c.defeated; }
    function inflict(ctx, id, spec) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.applyEffect(Object.assign({ kind: "damage_over_time" }, spec, { targetId: id, sourceId: ctx.ownerId }))); }
    function enemies(ctx) { var me = ctx.character(); return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId; }); }
    function notice(text) {
      var d = root.document, host = d && d.querySelector("#gaBattle"); if (!host) return;
      var n = d.createElement("div"); n.textContent = text; n.setAttribute("role", "status");
      n.style.cssText = "position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:99999;pointer-events:none;padding:5px 12px;border-radius:99px;background:#22041acc;color:#ffe6f4;border:1px solid #ff5fae;box-shadow:0 0 18px #b26bff;font-size:13px;white-space:nowrap";
      host.appendChild(n); root.setTimeout(function () { n.remove(); }, 1200);
    }
    var ok = function () { return []; };
    reg.actions.register("kafka_burst", { validate: ok, run: function (ctx, a) {
      var ids = (ctx.event.targetIds || []).slice();
      if (a.splash && ids.length) {
        var foeTeam = ctx.character().teamId, all = ctx.battle.getCharacters().filter(function (c) { return c.teamId !== foeTeam && c.teamId === ctx.battle.getCharacter(ids[0]).teamId; }), i = all.map(function (c) { return c.instanceId; }).indexOf(ids[0]);
        [all[i - 1], all[i + 1]].forEach(function (c) { if (i < 0 || !up(c)) return; ids.push(c.instanceId); need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: c.instanceId, multiplier: a.splash, label: "splash" })); });
      }
      ids.forEach(function (id) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.detonateDots({ targetId: id, ratio: a.ratio })); });
    } });
    reg.actions.register("kafka_follow", { validate: ok, run: function (ctx, a) {
      var id = ctx.event.targetId, t = ctx.battle.getCharacter(id), me = ctx.character();
      if (!up(t) || !up(me) || t.teamId === me.teamId) return;
      need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: id, multiplier: a.mult, label: "follow-up" })); /* dealDamage raises no AFTER_ATTACK: no recursion */
      inflict(ctx, id, a.shock);
      need(ctx.engine.gainResource({ targetId: ctx.ownerId, resource: "energy", amount: a.energy, sourceId: ctx.ownerId, reason: "kafka_talent" }));
      var msg = "⚡ Kafka follow-up → " + t.characterName + " (Shock, +" + a.energy + " Energy)";
      ctx.emit("KAFKA_FOLLOW_UP", ctx.ownerId, [id], msg, {}); notice(msg);
    } });
    reg.actions.register("kafka_technique", { validate: ok, run: function (ctx, a) { if (up(ctx.character())) enemies(ctx).forEach(function (c) { inflict(ctx, c.instanceId, a.shock); }); } });
    /* Ruan Mei: buffs are status effects (snapshot / online sync carry them); timers live on Ruan Mei so durations follow her turns. */
    (function () {
      function has(c, id) { return c.statusEffects.some(function (e) { return e.effectId === id; }); }
      function team(ctx) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === t && up(c); }); }
      function put(ctx, id, eid, label, meta, extra) { need(ctx.engine.applyEffect(Object.assign({ targetId: id, sourceId: ctx.ownerId, kind: "healing_received", amount: 0.001, effectId: eid, duration: "permanent", stackBehavior: "refresh", metadata: Object.assign({ label: label }, meta || {}) }, extra || {}))); }
      var LINK = { rm_dmg: "rm_song_t", rm_be: "rm_song_t", rm_res: "rm_res_t", rm_open: "rm_open_t" };
      function sync(ctx) {
        var me = ctx.character(), live = up(me);
        ctx.battle.getActiveCharacters().forEach(function (c) { c.statusEffects.forEach(function (e) {
          if (e.sourceInstanceId === ctx.ownerId && (LINK[e.effectId] || e.effectId === "rm_spd") && (!live || (LINK[e.effectId] && !has(ctx.character(), LINK[e.effectId])))) need(ctx.engine.removeEffect(e.effectInstanceId));
        }); });
        if (live) team(ctx).forEach(function (c) { if (!has(c, "rm_spd")) put(ctx, c.instanceId, "rm_spd", "Helix SPD +10%", null, { kind: "spd", amount: 10, mode: "percent" }); });
      }
      function timer(ctx, id, n) { put(ctx, ctx.ownerId, id, "Ruan Mei ♪", null, { duration: n }); }
      function add(name, run) { reg.actions.register(name, { validate: function () { return []; }, run: run }); }
      add("rm_sync", sync);
      add("rm_open", function (ctx) { timer(ctx, "rm_open_t", 2); team(ctx).forEach(function (c) { put(ctx, c.instanceId, "rm_open", "Break Effect +20%", { breakPct: 20 }); }); sync(ctx); });
      add("rm_skill", function (ctx) { timer(ctx, "rm_song_t", 3); team(ctx).forEach(function (c) {
        put(ctx, c.instanceId, "rm_dmg", "String Song DMG +20%", null, { kind: "damage_dealt", amount: 20 });
        put(ctx, c.instanceId, "rm_be", "Break Effect +40%", { breakPct: 40 }); }); });
      add("rm_ult", function (ctx) { timer(ctx, "rm_res_t", 2); team(ctx).forEach(function (c) { put(ctx, c.instanceId, "rm_res", "RES PEN +20%", { resPen: 20 }); }); });
    })();

    /* Fugue: all state is status effects, so snapshot / online sync carry it. */
    (function () {
      function team(ctx) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === t && up(c); }); }
      function put(ctx, id, eid, label, turns, meta) { need(ctx.engine.applyEffect({ targetId: id, sourceId: ctx.ownerId, effectId: eid, kind: "healing_received", amount: 0.001, mode: "percent", duration: turns, stackBehavior: "refresh", metadata: Object.assign({ label: label }, meta || {}) })); }
      function add(n, run) { reg.actions.register(n, { validate: function () { return []; }, run: run }); }
      add("fg_open", function (ctx) { team(ctx).forEach(function (c) { put(ctx, c.instanceId, "fg_open", "Foxian Technique · BE +30%", 2, { breakPct: 30 }); }); });
      add("fg_skill", function (ctx) { team(ctx).forEach(function (c) { c.statusEffects.filter(function (e) { return e.effectId === "fg_cs"; }).forEach(function (m) {
        need(ctx.engine.removeEffect(m.effectInstanceId)); put(ctx, c.instanceId, "fg_pray", "🦊 Foxian Prayer · BE +60%", 3, { breakPct: 60 }); }); }); });
      add("fg_ult", function (ctx) { team(ctx).forEach(function (c) { put(ctx, c.instanceId, "fg_sb", "🔥 Super Break Enabled", 2); }); });
    })();

    /* The Dahlia: status effects only, so snapshot / online sync carry them. */
    (function () {
      function side(ctx, mine) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return (c.teamId === t) === mine && up(c); }); }
      function put(ctx, id, eid, label, turns, meta) { need(ctx.engine.applyEffect({ targetId: id, sourceId: ctx.ownerId, effectId: eid, kind: "healing_received", amount: 0.001, mode: "percent", duration: turns, stackBehavior: "refresh", metadata: Object.assign({ label: label }, meta || {}) })); }
      function partner(ctx, id, n) { put(ctx, id, "dl_partner", "🥀 Vũ Bạn · BE +40%", n, { breakPct: 40 }); }
      function add(n, run) { reg.actions.register(n, { validate: function () { return []; }, run: run }); }
      add("dl_open", function (ctx) { var a = side(ctx, true).filter(function (c) { return c.instanceId !== ctx.ownerId; }).sort(function (x, y) { return (y.currentStats.breakEffect || 0) - (x.currentStats.breakEffect || 0); })[0];
        partner(ctx, ctx.ownerId, 2); if (a) partner(ctx, a.instanceId, 2); });
      add("dl_skill", function (ctx) { var team = side(ctx, true), t = team.filter(function (c) { return c.statusEffects.some(function (e) { return e.effectId === "dl_cs"; }); })[0]; if (!t) return;
        team.forEach(function (c) { c.statusEffects.forEach(function (e) { if (e.effectId === "dl_cs" || e.effectId === "dl_partner") need(ctx.engine.removeEffect(e.effectInstanceId)); }); });
        partner(ctx, ctx.ownerId, 3); if (t.instanceId !== ctx.ownerId) partner(ctx, t.instanceId, 3); });
      add("dl_ult", function (ctx) { side(ctx, false).forEach(function (c) { put(ctx, c.instanceId, "dl_wilt", "🥀 Héo Tàn", 3); }); });
    })();

    /* Tingyun: buffs are status effects, so snapshot / online sync carry them. */
    (function () {
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function allies(ctx) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === t && up(c); }); }
      function put(ctx, id, eid, label, o) { need(ctx.engine.applyEffect(Object.assign({ targetId: id, sourceId: ctx.ownerId, effectId: eid, stackBehavior: "refresh", metadata: { label: label } }, o))); }
      function energy(ctx, id, n) { if (ctx.battle.getCharacter(id).energyMode !== "none") need(ctx.engine.gainResource({ targetId: id, resource: "energy", amount: n, sourceId: ctx.ownerId, reason: "tingyun" })); }
      function cast(ctx, mark, run) { allies(ctx).forEach(function (c) { var m = eff(c, mark); if (!m) return; need(ctx.engine.removeEffect(m.effectInstanceId)); run(c.instanceId); }); energy(ctx, ctx.ownerId, 10); }
      function add(n, run) { reg.actions.register(n, { validate: function () { return []; }, run: run }); }
      add("ty_skill", function (ctx) { cast(ctx, "ty_cs", function (id) {
        allies(ctx).forEach(function (c) { c.statusEffects.forEach(function (e) { if (e.effectId === "ty_bene" && e.sourceInstanceId === ctx.ownerId && c.instanceId !== id) need(ctx.engine.removeEffect(e.effectInstanceId)); }); });
        put(ctx, id, "ty_bene", "Benediction · ATK +30%", { kind: "atk", amount: 30, mode: "percent", duration: 3 });
        root.gaTyFx("skill", ctx.battle.getCharacter(id), ctx.character()); }); });
      add("ty_ult", function (ctx) { cast(ctx, "ty_cu", function (id) {
        energy(ctx, id, 50); put(ctx, id, "ty_dmg", "Rejoicing Clouds · DMG +30%", { kind: "damage_dealt", amount: 30, duration: 2 });
        root.gaTyFx("ult", ctx.battle.getCharacter(id), ctx.character()); }); });
      add("ty_hit", function (ctx) {
        var sid = ctx.event.sourceId, a = ctx.battle.getCharacter(sid), t = ctx.battle.getCharacter(ctx.event.targetId), me = ctx.character();
        function zap(m, label) { if (!up(ctx.battle.getCharacter(t.instanceId))) return false; need(ctx.engine.dealDamage({ sourceId: sid, targetId: t.instanceId, multiplier: m, label: label })); return true; }
        if (!a || !t || !up(a) || t.teamId === a.teamId) return;
        if (sid === ctx.ownerId) root.gaTyFx("basic", t, me);
        if (eff(a, "ty_bene")) { if (zap(0.4, "Benediction")) root.gaTyFx("zap", t, a); }
        if (sid === ctx.ownerId && allies(ctx).some(function (c) { return eff(c, "ty_bene"); })) { if (zap(0.3, "Violet Sparknado")) root.gaTyFx("zap", t, a); }
      });
    })();

    /* Sunday */
    (function () {
      function add(n, run) { reg.actions.register(n, { validate: function () { return []; }, run: run }); }
      function cast(ctx, mark, run) { ctx.battle.getActiveCharacters().forEach(function (c) { var m = c.statusEffects.filter(function (e) { return e.effectId === mark; })[0]; if (!m || !up(c)) return; need(ctx.engine.removeEffect(m.effectInstanceId)); run(c); }); }
      function put(ctx, id, eid, label, kind, amount) { need(ctx.engine.applyEffect({ targetId: id, sourceId: ctx.ownerId, effectId: eid, kind: kind, amount: amount, duration: 3, stackBehavior: "refresh", metadata: { label: label } })); }
      function summons(ctx, id) { return ctx.battle.getSummons().filter(function (x) { return x.ownerId === id || x.ownerInstanceId === id; }); }
      add("su_skill", function (ctx) {
        var pulled = null;
        cast(ctx, "su_cs", function (c) {
          var id = c.instanceId, sm = summons(ctx, id), forced = [];
          put(ctx, id, "su_cr", "Benison · CRIT Rate +20%", "crit_rate", 20); put(ctx, id, "su_cd", "Benison · CRIT DMG +40%", "crit_dmg", 40);
          if (sm.length) put(ctx, id, "su_sm", "Benison · Summoner DMG +20%", "damage_dealt", 20);
          /* No Sunday can be pulled (self or another copy), so two Sundays can never chain turns forever. */
          if (c.characterId !== "hsr.sunday") { var r = ctx.engine.pullAction({ targetId: id, sourceId: ctx.ownerId }); need(r); pulled = c; forced = r.summons; }
          root.gaSuFx("skill", ctx.character(), c, summons(ctx, id).some(function (x) { return !x.defeated && !(x.timelineState && x.timelineState.active === false); }));
          if (pulled && root.gaSuPullFx) root.gaSuPullFx(c, sm.filter(function (x) { return forced.indexOf(x.summonInstanceId) >= 0; }).map(function (x) { return (x.metadata && x.metadata.label) || x.summonType; }));
        });
        if (!pulled) return;
        /* 50% to refund 1 team SP: rolled once per Skill use; gainResource caps at max SP. */
        var roll = ctx.engine.randomRoll(); need(roll);
        if (roll.value >= 0.5) return;
        var got = ctx.engine.gainResource({ targetId: ctx.ownerId, resource: "sp", amount: 1, sourceId: ctx.ownerId, reason: "sunday_refund" }); need(got);
        if (got.change > 0 && root.gaSuSpFx) root.gaSuSpFx(ctx.character());
      });
      add("su_ult", function (ctx) { cast(ctx, "su_cu", function (c) {
        var id = c.instanceId;
        if (c.energyMode !== "none" && c.maxEnergy) need(ctx.engine.gainResource({ targetId: id, resource: "energy", amount: Math.max(30, Math.round(c.maxEnergy * 0.25)), sourceId: ctx.ownerId, reason: "sunday" }));
        put(ctx, id, "su_dmg", "Ode · DMG +30%", "damage_dealt", 30); put(ctx, id, "su_ucd", "Ode · CRIT DMG +20%", "crit_dmg", 20);
        root.gaSuFx("ult", ctx.character(), c, summons(ctx, id).some(function (x) { return !x.defeated && !(x.timelineState && x.timelineState.active === false); })); }); });
      add("su_hit", function (ctx) { var t = ctx.battle.getCharacter(ctx.event.targetId); if (t && window.gaSuFx) root.gaSuFx("basic", ctx.character(), t); });
    })();

    /* Sparkle: buffs are status effects; the SP cap base and Nocturne counter live in her metadata (snapshot / online sync). */
    (function () {
      var K = root.GA_SPK_CFG;
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function team(ctx) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === t && up(c); }); }
      function put(ctx, id, eid, label, o, meta) { need(ctx.engine.applyEffect(Object.assign({ targetId: id, sourceId: ctx.ownerId, effectId: eid, stackBehavior: "refresh", metadata: Object.assign({ label: label }, meta || {}) }, o))); }
      function drop(ctx, e) { need(ctx.engine.removeEffect(e.effectInstanceId)); }
      function perStack(c) { return K.herring + (eff(c, "spk_cipher") ? K.cipherBonus : 0); }
      function sync(ctx) {
        var me = ctx.character(), live = up(me), meta = me.metadata;
        var mates = ctx.battle.getCharacters().filter(function (c) { return c.teamId === me.teamId && c.characterId === "hsr.sparkle"; });
        var base = mates.map(function (c) { return c.metadata.spkBase; }).filter(function (v) { return v != null; })[0];
        if (base == null) { if (!live) return; base = me.maxSP; }
        if (meta.spkBase == null) need(ctx.battle.setMeta(ctx.ownerId, { spkBase: base }));
        var cap = base + (mates.some(up) ? K.spCapBonus : 0);
        if (me.maxSP !== cap) need(ctx.battle.setResourceMax(ctx.ownerId, "sp", cap));
        var atk = K.atk + Math.min(K.atkSpMax, (meta.spkSp || 0) * K.atkPerSp);
        ctx.battle.getActiveCharacters().forEach(function (c) {
          if (c.teamId !== me.teamId) return;
          var a = eff(c, "spk_nocturne");
          if (a && a.sourceInstanceId === ctx.ownerId && (!live || a.value.amount !== atk)) { drop(ctx, a); a = null; }
          if (live && !a && up(c)) put(ctx, c.instanceId, "spk_nocturne", "Nocturne · ATK +" + atk + "%", { kind: "atk", mode: "percent", amount: atk, duration: "permanent" });
          var h = eff(c, "spk_herring"); if (!h) return;
          var amt = h.metadata.stacks * perStack(c);
          if (h.value.amount !== amt) need(ctx.battle.updateEffect(h.effectInstanceId, { value: Object.assign({}, h.value, { amount: amt }), metadata: Object.assign({}, h.metadata, { label: "Red Herring ×" + h.metadata.stacks + " · DMG +" + amt + "%" }) }));
        });
      }
      function add(n, run) { reg.actions.register(n, { validate: function () { return []; }, run: run }); }
      function cast(ctx, run) { var hit = team(ctx).filter(function (c) { return eff(c, "spk_cast"); }); hit.forEach(function (c) { drop(ctx, eff(c, "spk_cast")); }); hit.forEach(function (c) { run(c.instanceId); }); }
      add("spk_sync", sync);
      add("spk_spent", function (ctx) {
        var me = ctx.character(), src = ctx.battle.getCharacter(ctx.event.sourceId), n = ctx.event.data.amount;
        if (!src || src.teamId !== me.teamId) return;
        need(ctx.battle.setMeta(ctx.ownerId, { spkSp: Math.min(K.atkSpMax, (me.metadata.spkSp || 0) + n) }));
        team(ctx).forEach(function (c) {
          var h = eff(c, "spk_herring"), stacks = Math.min(K.herringMax, (h ? h.metadata.stacks : 0) + n), amt = stacks * perStack(c);
          if (h) drop(ctx, h);
          put(ctx, c.instanceId, "spk_herring", "Red Herring ×" + stacks + " · DMG +" + amt + "%", { kind: "damage_dealt", amount: amt, duration: K.herringTurns }, { stacks: stacks });
        });
        sync(ctx);
      });
      add("spk_skill", function (ctx) { cast(ctx, function (id) {
        put(ctx, id, "spk_cd", "Dreamdiver · CRIT DMG +" + K.critDmg + "%", { kind: "crit_dmg", amount: K.critDmg, duration: K.buffTurns });
        if (id !== ctx.ownerId) need(ctx.engine.advanceAction({ targetId: id, sourceId: ctx.ownerId, percent: K.advance }));
      }); });
      add("spk_ult", function (ctx) {
        sync(ctx);
        need(ctx.engine.gainResource({ targetId: ctx.ownerId, resource: "sp", amount: K.ultSp, sourceId: ctx.ownerId, reason: "sparkle" }));
        cast(ctx, function (id) { put(ctx, id, "spk_cipher", "Cipher", { kind: "healing_received", amount: 0.001, duration: K.cipherTurns }); });
        sync(ctx);
      });
    })();

    /* Hysilens. All state lives on status effects, so snapshot / restore covers it. */
    (function () {
      var K = root.GA_HY_CFG;
      var DOTS = [["wind_shear", "🌪 Wind Shear", "wind"], ["bleed", "🩸 Bleed", "physical"], ["burn", "🔥 Burn", "fire"], ["shock", "⚡ Shock", "lightning"]];
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function living(ctx, foe) { var me = ctx.character(); return ctx.battle.getActiveCharacters().filter(function (c) { return up(c) && (c.teamId !== me.teamId) === foe; }); }
      function put(ctx, id, spec) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.applyEffect(Object.assign({ targetId: id, sourceId: ctx.ownerId }, spec))); }
      function drop(ctx, list, ids) { list.forEach(function (c) { c.statusEffects.forEach(function (e) { if (e.sourceInstanceId === ctx.ownerId && ids.indexOf(e.effectId) >= 0) need(ctx.engine.removeEffect(e.effectInstanceId)); }); }); }
      function inflictOne(ctx, id) {
        var t = ctx.battle.getCharacter(id); if (!up(t)) return;
        var has = {}; t.statusEffects.forEach(function (e) { if (e.effectType === "damage_over_time") { var m = /(wind_shear|bleed|burn|shock)$/.exec(e.effectId); if (m) has[m[1]] = 1; } });
        var pick = DOTS.filter(function (d) { return !has[d[0]]; })[0] || DOTS.filter(function (d) { return !!eff(t, "hys_" + d[0]); }).sort(function (a, b) { return eff(t, "hys_" + a[0]).remainingTurns - eff(t, "hys_" + b[0]).remainingTurns; })[0] || DOTS[0];
        put(ctx, id, { kind: "damage_over_time", effectId: "hys_" + pick[0], atkRatio: K.dot, duration: K.dotTurns, stackBehavior: "refresh", maxStacks: 1, metadata: { label: pick[1] + " · Hysilens", element: pick[2] } });
      }
      function resonance(ctx) {
        var me = ctx.character(); if (!up(me)) return;
        var best = 0; living(ctx, true).forEach(function (c) { var s = {}; c.statusEffects.forEach(function (e) { if (e.effectType !== "damage_over_time") return; var m = /(wind_shear|bleed|burn|shock)$/.exec(e.effectId); s[m ? m[1] : e.effectId] = 1; }); best = Math.max(best, Object.keys(s).length); });
        var n = Math.min(K.resMax, best), e = eff(me, "hys_resonance");
        if (!n) { if (e) need(ctx.engine.removeEffect(e.effectInstanceId)); return; }
        if (!e) { put(ctx, ctx.ownerId, { kind: "damage_dealt", amount: K.res, effectId: "hys_resonance", duration: "permanent", stackBehavior: "stack", maxStacks: K.resMax, metadata: { label: "Resonance" } }); e = eff(ctx.character(), "hys_resonance"); }
        if (e && e.stackCount !== n) ctx.battle.updateEffect(e.effectInstanceId, { stackCount: n });
      }
      function add(name, run, dead) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { if (dead || up(ctx.character())) run(ctx); } }); }
      add("hy_open", function (ctx) {
        living(ctx, false).forEach(function (c) { put(ctx, c.instanceId, { kind: "healing_received", amount: 0.001, effectId: "hys_chorus", duration: "permanent", stackBehavior: "refresh", metadata: { label: "Siren Chorus", dotDealtPct: K.chorus } }); });
        living(ctx, true).forEach(function (c) { inflictOne(ctx, c.instanceId); });
        resonance(ctx);
      });
      add("hy_talent", function (ctx) {
        var me = ctx.character(), seen = {};
        (ctx.event.targetIds || []).forEach(function (id) { var t = ctx.battle.getCharacter(id); if (!seen[id] && up(t) && t.teamId !== me.teamId) { seen[id] = 1; inflictOne(ctx, id); } });
        resonance(ctx);
      });
      add("hy_skill", function (ctx) {
        var me = ctx.character(), main = ctx.battle.getCharacter((ctx.event.targetIds || [])[0]); if (!main) return;
        var row = ctx.battle.getCharacters().filter(function (c) { return c.teamId === main.teamId; }), i = row.map(function (c) { return c.instanceId; }).indexOf(main.instanceId), ids = [main.instanceId];
        [row[i - 1], row[i + 1]].forEach(function (c) { if (!up(c) || c.teamId === me.teamId) return; ids.push(c.instanceId); need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: c.instanceId, multiplier: K.adjacent, label: "splash" })); });
        ids.forEach(function (id) { inflictOne(ctx, id); put(ctx, id, { kind: "damage_received", amount: 0.001, effectId: "hys_undertow", duration: K.vulnTurns, stackBehavior: "refresh", metadata: { label: "Undertow (+DoT taken)", dotTakenPct: K.vuln } }); });
        resonance(ctx);
      });
      add("hy_ult", function (ctx) {
        put(ctx, ctx.ownerId, { kind: "healing_received", amount: 0.001, effectId: "hys_field", duration: K.zoneTurns, stackBehavior: "refresh", metadata: { label: "Maelstrom Zone" } });
        living(ctx, true).forEach(function (c) {
          var id = c.instanceId;
          put(ctx, id, { kind: "damage_received", amount: 0.001, effectId: "hys_zone", duration: "permanent", stackBehavior: "refresh", metadata: { label: "Maelstrom Zone", detonatePct: K.zoneDet, echo: { ratio: K.echo, cap: K.echoCap, energy: K.echoEnergy }, echoUsed: 0 } });
          put(ctx, id, { kind: "def", amount: -K.zoneDef, effectId: "hys_zone_def", duration: "permanent", stackBehavior: "refresh", metadata: { label: "Maelstrom DEF Down" } });
          put(ctx, id, { kind: "atk", amount: -K.zoneAtk, effectId: "hys_zone_atk", duration: "permanent", stackBehavior: "refresh", metadata: { label: "Maelstrom ATK Down" } });
        });
        living(ctx, true).forEach(function (c) { if (up(ctx.battle.getCharacter(c.instanceId))) need(ctx.engine.detonateDots({ targetId: c.instanceId, ratio: K.detonate })); });
        resonance(ctx);
      });
      add("hy_turn", function (ctx) {
        living(ctx, true).forEach(function (c) { var z = eff(c, "hys_zone"); if (z && z.sourceInstanceId === ctx.ownerId) ctx.battle.updateEffect(z.effectInstanceId, { metadata: Object.assign({}, z.metadata, { echoUsed: 0 }) }); });
        resonance(ctx);
      });
      add("hy_end", function (ctx) { if (!eff(ctx.character(), "hys_field")) drop(ctx, living(ctx, true), ["hys_zone", "hys_zone_def", "hys_zone_atk"]); });
      add("hy_down", function (ctx) { drop(ctx, ctx.battle.getActiveCharacters(), ["hys_zone", "hys_zone_def", "hys_zone_atk", "hys_chorus"]); }, true);
    })();
    /* Black Swan. Stacks live on the status effect, so snapshot / restore covers them. */
    (function () {
      var K = root.GA_BS_CFG;
      function put(ctx, id, spec) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.applyEffect(Object.assign({ targetId: id, sourceId: ctx.ownerId, stackBehavior: "refresh" }, spec))); }
      function arc(ctx, id, n) {
        var t = ctx.battle.getCharacter(id); if (!up(t) || t.teamId === ctx.character().teamId) return;
        function find() { return ctx.battle.getCharacter(id).statusEffects.filter(function (e) { return e.effectId === "bs_arcana"; })[0]; }
        var e = find();
        if (!e) { put(ctx, id, { kind: "damage_over_time", effectId: "bs_arcana", atkRatio: K.dot, duration: "permanent", stackBehavior: "stack", maxStacks: K.max, metadata: { label: "Arcana · Black Swan", element: "wind" } }); e = find(); n--; }
        if (e && n > 0) ctx.battle.updateEffect(e.effectInstanceId, { stackCount: Math.min(K.max, e.stackCount + n) });
      }
      function add(name, run) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { if (up(ctx.character())) run(ctx, (ctx.event.targetIds || []).slice()); } }); }
      add("bs_basic", function (ctx, ids) { ids.forEach(function (id) { arc(ctx, id, 1); }); });
      add("bs_skill", function (ctx, ids) {
        var main = ctx.battle.getCharacter(ids[0]); if (!main) return;
        var row = ctx.battle.getCharacters().filter(function (c) { return c.teamId === main.teamId; }), i = row.map(function (c) { return c.instanceId; }).indexOf(main.instanceId);
        [row[i - 1], row[i + 1]].forEach(function (c) { if (i < 0 || !up(c)) return; ids.push(c.instanceId); need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: c.instanceId, multiplier: K.adjacent, label: "splash" })); });
        ids.forEach(function (id) { arc(ctx, id, 2); put(ctx, id, { kind: "def", amount: -K.def, effectId: "bs_def", duration: K.defTurns, metadata: { label: "Tarot DEF Down" } }); });
      });
      add("bs_ult", function (ctx, ids) {
        ids.forEach(function (id) { arc(ctx, id, 3); put(ctx, id, { kind: "damage_received", amount: K.vuln, effectId: "bs_epiphany", duration: K.epiTurns, metadata: { label: "Epiphany", detonatePct: K.det } }); });
      });
    })();
    /* Jiaoqiu. Stacks live on status effects (snapshot / lockstep safe). Acheron's gain comes from the engine's once-per-action allyDebuffGain. */
    (function () {
      var K = root.GA_JQ_CFG;
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function foes(ctx) { var me = ctx.character(); return ctx.battle.getActiveCharacters().filter(function (c) { return up(c) && c.teamId !== me.teamId; }); }
      function put(ctx, id, spec) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.applyEffect(Object.assign({ targetId: id, sourceId: ctx.ownerId, stackBehavior: "refresh" }, spec))); }
      function roast(ctx, id, n) { for (var i = 0; i < n; i++) {
        put(ctx, id, { kind: "damage_received", amount: K.vuln, effectId: "jq_roast", duration: K.turns, stackBehavior: "stack", maxStacks: K.max, metadata: { label: "Ashen Roast" } });
        put(ctx, id, { kind: "atk", amount: -K.atkDown, effectId: "jq_roast_atk", duration: K.turns, stackBehavior: "stack", maxStacks: K.max, metadata: { label: "Ashen Roast ATK" } }); } }
      function clear(ctx) { foes(ctx).forEach(function (c) { var z = eff(c, "jq_zone"); if (z && z.sourceInstanceId === ctx.ownerId) need(ctx.engine.removeEffect(z.effectInstanceId)); }); }
      function add(name, run, dead) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { if (dead || up(ctx.character())) run(ctx); } }); }
      add("jq_skill", function (ctx) {
        var main = ctx.battle.getCharacter((ctx.event.targetIds || [])[0]); if (!main) return;
        var row = ctx.battle.getCharacters().filter(function (c) { return c.teamId === main.teamId; }), i = row.map(function (c) { return c.instanceId; }).indexOf(main.instanceId);
        roast(ctx, main.instanceId, 2);
        [row[i - 1], row[i + 1]].forEach(function (c) { if (!up(c)) return; need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: c.instanceId, multiplier: K.adjacent, label: "splash" })); roast(ctx, c.instanceId, 1); });
      });
      add("jq_ult", function (ctx) {
        put(ctx, ctx.ownerId, { kind: "healing_received", amount: 0.001, effectId: "jq_field", duration: K.field, metadata: { label: "Pyrograph Arcanum" } });
        foes(ctx).forEach(function (c) { put(ctx, c.instanceId, { kind: "damage_received", amount: 0.001, effectId: "jq_zone", duration: "permanent", metadata: { label: "Pyrograph Arcanum", ultTakenPct: K.ultTaken } }); roast(ctx, c.instanceId, 2); });
      });
      add("jq_talent", function (ctx) { (ctx.event.targetIds || []).forEach(function (id) { var t = ctx.battle.getCharacter(id); if (up(t) && t.teamId !== ctx.character().teamId && eff(t, "jq_roast")) roast(ctx, id, 1); }); });
      add("jq_end", function (ctx) { if (!eff(ctx.character(), "jq_field")) clear(ctx); });
      add("jq_down", clear, true);
    })();
    /* Gallagher. State lives on status effects (snapshot / lockstep safe). */
    (function () {
      function has(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      [["gl_nectar", true], ["gl_plain", false]].forEach(function (x) {
        reg.conditions.register(x[0], { validate: function () { return []; }, check: function (g) {
          return !!has(g.battle.getCharacter(g.actorId), "gl_nectar") === x[1] ? null : { code: "STATE_REQUIREMENT_NOT_MET", field: "skillId", message: "Nectar Blitz state mismatch" }; } });
      });
      function add(name, run) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { if (up(ctx.character())) run(ctx, ctx.character()); } }); }
      function heal(ctx, id, amount, reason) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.heal({ sourceId: ctx.ownerId, targetId: id, amount: Math.round(amount), reason: reason })); }
      add("gl_cleanse", function (ctx) { (ctx.event.targetIds || []).forEach(function (id) { if (up(ctx.battle.getCharacter(id))) need(ctx.engine.cleanse({ targetId: id, count: 1 })); }); });
      add("gl_prime", function (ctx) { need(ctx.engine.applyEffect({ targetId: ctx.ownerId, sourceId: ctx.ownerId, kind: "healing_received", amount: 0.001, effectId: "gl_nectar", duration: "permanent", stackBehavior: "refresh", metadata: { label: "Nectar Blitz", positive: true } })); });
      add("gl_hit", function (ctx, me) {
        var src = ctx.battle.getCharacter(ctx.event.sourceId); if (!src || src.teamId !== me.teamId) return;
        if (src.instanceId === me.instanceId && ctx.event.data.skillId === "gallagher.basic_enhanced") {
          var e = has(me, "gl_nectar"); if (e) need(ctx.engine.removeEffect(e.effectInstanceId));
          ctx.battle.getActiveCharacters().forEach(function (c) { if (c.teamId === me.teamId) heal(ctx, c.instanceId, me.maxHP * 0.10 + 100, "gl_nectar"); });
        }
        if ((ctx.event.targetIds || []).some(function (id) { var t = ctx.battle.getCharacter(id); return t && t.teamId !== me.teamId && has(t, "gl_besotted"); })) heal(ctx, src.instanceId, me.maxHP * 0.08 + 80, "gl_talent");
      });
    })();
    /* Silver Wolf. One status per Bug (refresh in place, strongest value kept). Acheron's gain is the engine's once-per-action allyDebuffGain. */
    (function () {
      var K = root.GA_SW_CFG, BUGS = ["def", "atk", "spd"];
      function target(ctx) { return ctx.battle.getCharacter((ctx.event.targetIds || [])[0]); }
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function put(ctx, id, effectId, kind, amount, turns, label) {
        var t = ctx.battle.getCharacter(id); if (!up(t)) return;
        var old = eff(t, effectId);
        if (old) { if (Math.abs(old.value.amount) > Math.abs(amount)) amount = old.value.amount; turns = Math.max(turns, old.remainingTurns || 0); }
        need(ctx.engine.applyEffect({ targetId: id, sourceId: ctx.ownerId, kind: kind, amount: amount, effectId: effectId, duration: turns, stackBehavior: "replace", metadata: { label: label } }));
      }
      function bug(ctx, id, k, turns, amount) { put(ctx, id, "sw_bug_" + k, k, amount || K.bug[k], turns, k.toUpperCase() + " Bug"); }
      function add(name, run) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { var t = target(ctx); if (up(ctx.character()) && up(t)) run(ctx, t, t.instanceId); } }); }
      add("sw_basic", function (ctx, t, id) {
        var k = BUGS.filter(function (b) { return !eff(t, "sw_bug_" + b); })[0] || BUGS.slice().sort(function (a, b) { return eff(t, "sw_bug_" + a).remainingTurns - eff(t, "sw_bug_" + b).remainingTurns; })[0];
        bug(ctx, id, k, 2);
      });
      add("sw_skill", function (ctx, t, id) { BUGS.forEach(function (k) { bug(ctx, id, k, 3); }); put(ctx, id, "sw_implant", "damage_received", K.implant, 2, "Weakness Implant"); });
      add("sw_ult", function (ctx, t, id) {
        bug(ctx, id, "def", 3, K.ultDef);
        ["atk", "spd"].forEach(function (k) { if (eff(ctx.battle.getCharacter(id), "sw_bug_" + k)) bug(ctx, id, k, 3); });
        put(ctx, id, "sw_res", "damage_received", K.res, 2, "Resistance Down");
      });
    })();
    /* Phase 8C: Aventurine's actions. Stacks live on a marker effect so they are per battle. */
    (function () {
      var K = root.GA_AV_CFG;
      function team(ctx) { var me = ctx.character(); return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === me.teamId; }); }
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function def(ctx) { return ctx.character().currentStats.def; }
      function mark(ctx, id) { need(ctx.engine.applyEffect({ targetId: id, sourceId: ctx.ownerId, kind: "healing_received", amount: 0.001, effectId: "av_wager", duration: K.shieldTurns, stackBehavior: "refresh", metadata: { label: "Fortified Wager" } })); }
      /* The cap applies to Aventurine's own portion (metadata.pool); other shields are left untouched. */
      function shield(ctx, amount) { var cap = Math.round(def(ctx) * K.shieldCap); team(ctx).forEach(function (c) {
        var e = eff(c, "av_wager"); if (!e) return;
        var own = Math.min(e.metadata.pool || 0, c.shield), next = Math.max(own, Math.min(cap, own + Math.round(amount)));
        ctx.battle.setResource(c.instanceId, "shield", c.shield + next - own);
        ctx.battle.updateEffect(e.effectInstanceId, { metadata: Object.assign({}, e.metadata, { pool: next }) });
      }); }
      function bet(ctx, n) {
        var e = eff(ctx.character(), "av_bet");
        if (!e) { need(ctx.engine.applyEffect({ targetId: ctx.ownerId, sourceId: ctx.ownerId, kind: "healing_received", amount: 0.001, effectId: "av_bet", duration: "permanent", stackBehavior: "stack", maxStacks: K.maxBet, metadata: { label: "Blind Bet" } })); e = eff(ctx.character(), "av_bet"); n -= 1; }
        var v = Math.max(1, Math.min(K.maxBet, e.stackCount + n)); ctx.battle.updateEffect(e.effectInstanceId, { stackCount: v }); return v;
      }
      /* 0 stacks is stored by removing the marker */
      function spend(ctx) { var e = eff(ctx.character(), "av_bet"), left = e.stackCount - K.need; if (left > 0) ctx.battle.updateEffect(e.effectInstanceId, { stackCount: left }); else ctx.battle.removeEffect(e.effectInstanceId); }
      function add(name, run) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { if (up(ctx.character())) run(ctx); } }); }
      add("av_tech", function (ctx) { team(ctx).forEach(function (c) { mark(ctx, c.instanceId); }); shield(ctx, def(ctx) * K.techShield); });
      add("av_cast", function (ctx) { if (ctx.event.sourceId === ctx.ownerId) shield(ctx, def(ctx) * K.skillShield + K.skillFlat); });
      add("av_before", function (ctx) {
        var me = ctx.character(), src = ctx.battle.getCharacter(ctx.event.sourceId); if (!src || src.teamId === me.teamId) return;
        if ((ctx.event.targetIds || []).some(function (id) { var c = ctx.battle.getCharacter(id); return c && c.teamId === me.teamId && c.shield > 0; })) bet(ctx, 1);
      });
      add("av_after", function (ctx) {
        if (ctx.event.sourceId === ctx.ownerId && ctx.event.data.skillId === "aventurine.ult") bet(ctx, K.ultBet);
        var e = eff(ctx.character(), "av_bet"); if (!e || e.stackCount < K.need) return;
        if (!enemies(ctx).filter(up).length) return;
        spend(ctx);
        for (var i = 0; i < K.hits; i++) {
          var t = enemies(ctx).filter(up).sort(function (a, b) { return a.currentHP - b.currentHP; })[0]; if (!t) break;
          need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: t.instanceId, multiplier: K.hit, scaleStat: "def", label: "follow-up" })); /* no AFTER_ATTACK: no recursion */
        }
        team(ctx).forEach(function (c) { mark(ctx, c.instanceId); }); shield(ctx, def(ctx) * K.followShield);
        notice("🎲 Aventurine follow-up · shields reinforced");
      });
    })();
    /* Zhezhi. Ink Spirits are stacks on a marker effect (snapshot / lockstep safe). */
    (function () {
      var K = root.GA_ZZ_CFG;
      function ink(c) { return c.statusEffects.filter(function (e) { return e.effectId === "zz_ink"; })[0]; }
      function team(ctx) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === t && up(c); }); }
      function meta(ctx, c) { return (ctx.db && ctx.db.get(c.characterId)) || {}; }
      function fill(ctx) {
        if (!ink(ctx.character())) need(ctx.engine.applyEffect({ targetId: ctx.ownerId, sourceId: ctx.ownerId, kind: "healing_received", amount: 0.001, effectId: "zz_ink", duration: "permanent", stackBehavior: "stack", maxStacks: K.max, metadata: { label: "Ink Spirits" } }));
        ctx.battle.updateEffect(ink(ctx.character()).effectInstanceId, { stackCount: K.max });
      }
      function add(name, run) { reg.actions.register(name, { validate: function () { return []; }, run: function (ctx) { if (up(ctx.character())) run(ctx); } }); }
      add("zz_skill", function (ctx) {
        fill(ctx);
        var mates = team(ctx).filter(function (c) { return c.instanceId !== ctx.ownerId; }).sort(function (a, b) { return (b.uniqueState.incandescence ? 1 : 0) - (a.uniqueState.incandescence ? 1 : 0) || b.currentStats.atk - a.currentStats.atk; });
        var t = mates[0] || ctx.character();
        need(ctx.engine.applyEffect({ targetId: t.instanceId, sourceId: ctx.ownerId, kind: "damage_dealt", amount: 0.001, effectId: "zz_manifest", duration: K.turns, stackBehavior: "refresh", metadata: { label: "Manifestation", skillDealtPct: K.skillBuff } }));
        ctx.emit("ZHEZHI_BLESS", ctx.ownerId, [t.instanceId], "🖌 Manifestation → " + t.characterName + " (+" + K.skillBuff + "% Skill DMG)", {});
      });
      add("zz_ult", function (ctx) {
        fill(ctx);
        team(ctx).forEach(function (c) { if (meta(ctx, c).element !== "physical") need(ctx.engine.applyEffect({ targetId: c.instanceId, sourceId: ctx.ownerId, kind: "damage_dealt", amount: K.teamBuff, effectId: "zz_bloom", duration: K.turns, stackBehavior: "refresh", metadata: { label: "Living Canvas" } })); });
      });
      add("zz_assist", function (ctx) {
        var me = ctx.character(), e = ink(me), ev = ctx.event, action = ctx.battle.getInfo().actionNumber;
        if (!e || ev.sourceId === ctx.ownerId || !(ev.data && ev.data.damage > 0) || e.metadata.last === action) return;
        var foes = ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId && up(c); });
        var t = foes.filter(function (c) { return (ev.targetIds || []).indexOf(c.instanceId) >= 0; })[0] || foes.sort(function (a, b) { return a.currentHP - b.currentHP; })[0];
        if (!t) return;
        var left = e.stackCount - 1;
        if (left > 0) ctx.battle.updateEffect(e.effectInstanceId, { stackCount: left, metadata: Object.assign({}, e.metadata, { last: action }) }); else ctx.battle.removeEffect(e.effectInstanceId);
        need(ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: t.instanceId, multiplier: K.assist, label: "follow-up" })); /* no AFTER_ATTACK: no recursion */
        ctx.emit("ZHEZHI_ASSIST", ctx.ownerId, [t.instanceId], "🐦 Ink Spirit → " + t.characterName + " (" + left + "/" + K.max + ")", {});
        team(ctx).forEach(function (c) {
          if (!c.uniqueState.incandescence) return;
          var m = (meta(ctx, c).uniqueMechanics || []).filter(function (x) { return x.id === "incandescence"; })[0], max = m ? m.config.maxStacks : 6;
          var before = c.uniqueState.incandescence.values.stacks || 0, r = need(ctx.battle.adjustUniqueCounter(c.instanceId, "incandescence", "stacks", 1, { min: 0, max: max }));
          if (r.value > before) ctx.emit("UNIQUE_RESOURCE_GAINED", c.instanceId, [c.instanceId], c.characterName + " gained 1 Incandescence (" + r.value + "/" + max + ")", { mechanicId: "incandescence", key: "stacks", resource: "incandescence", amount: 1, requested: 1, before: before, after: r.value, max: max, attackerId: ctx.ownerId, skillId: "zhezhi.passive" });
        });
      });
    })();
    /* Verina: Photosynthesis healing. No source on the heal, so it grants no Energy. */
    reg.actions.register("vr_photo", { validate: function () { return []; }, run: function (ctx) {
      var ev = ctx.event, a = ctx.battle.getCharacter(ev.sourceId);
      if (!up(ctx.character()) || !up(a) || a.currentHP >= a.maxHP) return;
      var marked = (ev.targetIds || []).some(function (id) { var f = ctx.battle.getCharacter(id); return f && f.statusEffects.some(function (e) { return e.effectId === "vr_photo"; }); });
      if (!marked) return;
      need(ctx.engine.heal({ targetId: a.instanceId, amount: a.maxHP * root.GA_VR_CFG.photoHeal / 100, reason: "photosynthesis" }));
      ctx.emit("VERINA_PHOTO", ctx.ownerId, [a.instanceId], "🌿 Photosynthesis → " + a.characterName, {});
    } });
    /* Phase 8D: Furina. State lives on marker effects, so every battle starts clean. */
    (function () {
      var K = root.GA_FU_CFG;
      function eff(c, id) { return c.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      function team(ctx) { var t = ctx.character().teamId; return ctx.battle.getActiveCharacters().filter(function (c) { return c.teamId === t && up(c); }); }
      function put(ctx, id, fx, amount, turns, label) { return ctx.engine.applyEffect({ targetId: id, sourceId: ctx.ownerId, kind: fx === "fu_buff" ? "damage_dealt" : "healing_received", amount: amount, effectId: fx, duration: turns, stackBehavior: "replace", metadata: { label: label } }); }
      function state(ctx) {
        var e = eff(ctx.character(), "fu_state");
        if (!e) { put(ctx, ctx.ownerId, "fu_state", 0.001, "permanent", "Ousia"); e = eff(ctx.character(), "fu_state"); if (e) save(ctx, e, { mode: "ousia", n: 0, act: 0, hp: hps(ctx) }); e = eff(ctx.character(), "fu_state"); }
        return e;
      }
      function hps(ctx) { var t = ctx.character().teamId, o = {}; ctx.battle.getCharacters().forEach(function (c) { if (c.teamId === t) o[c.instanceId] = c.currentHP; }); return o; }
      function save(ctx, e, patch) { ctx.battle.updateEffect(e.effectInstanceId, { metadata: Object.assign({}, e.metadata, patch) }); }
      /* Compares HP with the last snapshot: one stack per ally whose HP really changed. Changes no HP, so it cannot loop. */
      function sync(ctx) {
        var e = state(ctx); if (!e) return;
        var now = hps(ctx), old = e.metadata.hp, gain = Object.keys(now).filter(function (id) { return old[id] !== undefined && old[id] !== now[id]; }).length;
        var n = Math.min(K.max, e.metadata.n + gain); save(ctx, e, { n: n, hp: now });
        var amount = n * K.per * (eff(ctx.character(), "fu_burst") ? K.burst : 1);
        if (amount > 0) team(ctx).forEach(function (c) { var b = eff(c, "fu_buff"); if (!b || b.value.amount !== amount || b.remainingTurns !== 1) put(ctx, c.instanceId, "fu_buff", amount, 1, "Fanfare +" + amount + "%"); });
      }
      function stage(ctx) {
        var e = state(ctx); if (!e) return;
        var foes = enemies(ctx).filter(up), allies = team(ctx), act = e.metadata.act + 1; if (!foes.length) return;
        if (e.metadata.mode === "pneuma") {
          var hurt = allies.filter(function (c) { return c.currentHP < c.maxHP; }).sort(function (a, b) { return a.currentHP / a.maxHP - b.currentHP / b.maxHP; })[0];
          if (!hurt) return;
          save(ctx, e, { act: act });
          ctx.engine.heal({ targetId: hurt.instanceId, sourceId: ctx.ownerId, amount: hurt.maxHP * K.healPct / 100 + ctx.character().currentStats.atk * K.healAtk, reason: "singer" });
          return;
        }
        var paid = 0;
        allies.forEach(function (c) { var cost = Math.round(c.currentHP * K.drain / 100); if (cost > 0 && c.currentHP - cost >= c.maxHP * K.floor / 100) { ctx.battle.setResource(c.instanceId, "hp", c.currentHP - cost); paid++; } });
        var who = ["Gentilhomme Usher", "Surintendante Chevalmarin", "Mademoiselle Crabaletta"][act % 3];
        save(ctx, state(ctx), { act: act }); sync(ctx);
        var t = foes.sort(function (a, b) { return a.currentHP - b.currentHP; })[0];
        ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: t.instanceId, multiplier: K.hit * (1 + K.boost * paid), label: who });
      }
      reg.actions.register("fu_on", { validate: function () { return []; }, run: function (ctx) {
        if (!up(ctx.character())) return;
        var ev = ctx.event.event, mine = ctx.event.sourceId === ctx.ownerId, src = ctx.event.sourceId && ctx.battle.getCharacter(ctx.event.sourceId);
        if (ev === "BATTLE_START") { sync(ctx); notice("💧 Furina · the Salon Members appear"); }
        else if (ev === "AFTER_SKILL" && mine && ctx.event.data.skillId === "furina.skill") {
          var e = state(ctx), mode = e.metadata.mode === "ousia" ? "pneuma" : "ousia", label = mode === "ousia" ? "Ousia" : "Pneuma";
          save(ctx, e, { mode: mode, label: label }); stage(ctx); notice(mode === "ousia" ? "💧 Ousia · Salon Members return" : "🎶 Pneuma · Singer of Many Waters");
        } else if (ev === "AFTER_ULTIMATE" && mine) { put(ctx, ctx.ownerId, "fu_burst", 0.001, K.burstTurns, "Universal Revelry"); sync(ctx); notice("🌊 Let the People Rejoice!"); }
        else if (ev === "TURN_END") sync(ctx);
        else if (ev === "AFTER_ATTACK") { if (src && src.teamId === ctx.character().teamId) stage(ctx); }
        else if (ev === "AFTER_RECEIVE_DAMAGE" || ev === "AFTER_HEAL") sync(ctx);
      } });
    })();
    reg.actions.register("emergency_heal", { validate: function () { return []; }, run: function (ctx) {
      var c = ctx.battle.getCharacter(ctx.ownerId); if (!c || !c.alive || c.defeated || c.currentHP * 100 >= c.maxHP * 25) return;
      if (ctx.battle.getLog({ eventType: "CHARACTER_HEALED" }).some(function (l) { return (l.data || {}).reason === "ff_emergency" && (l.targetInstanceIds || [])[0] === ctx.ownerId; })) return;
      ctx.engine.heal({ targetId: ctx.ownerId, percentMaxHp: 10, reason: "ff_emergency" });
    } });
    reg.actions.register("apply_effect", {
      validate: function (a) {
        var e = [];
        if (!isPlain(a.effect)) { e.push("action.effect must be an effect spec { kind, amount, duration, ... }"); return e; }
        var b = EN.Effects.build(Object.assign({}, a.effect)); if (!b.ok) e.push("action.effect: " + b.error);
        if (a.ifHpAtMostPercent != null && !(isNum(a.ifHpAtMostPercent) && a.ifHpAtMostPercent > 0 && a.ifHpAtMostPercent <= 100)) e.push("action.ifHpAtMostPercent must be a number in (0, 100]");
        return e;
      },
      run: function (ctx, a) {
        var ch = ctx.battle.getCharacter(ctx.ownerId); if (!ch || !ch.alive || ch.defeated) return;
        if (a.ifHpAtMostPercent != null && ch.currentHP * 100 > ch.maxHP * a.ifHpAtMostPercent) return;
        var r = ctx.engine.applyEffect(Object.assign({}, a.effect, { targetId: ctx.ownerId, sourceId: ctx.ownerId }));
        if (!r || r.ok !== true) throw new Error("could not apply the effect: " + (r && r.error));
      }
    });
    reg.conditions.register("state_is", {
      validate: function (p, def) {
        var m = isStr(p.mechanicId) ? mechanicDef(def, p.mechanicId) : null;
        if (!isAltMech(m)) return ["params.mechanicId '" + String(p.mechanicId) + "' is not an alternate-state mechanic of this character"];
        return isStr(p.state) && m.config.states.indexOf(p.state) !== -1 ? [] : ["params.state must be one of: " + m.config.states.join(", ")];
      },
      check: function (g, p, def) {
        var m = mechanicDef(def, p.mechanicId), cur = altCurrent(g.battle.getCharacter(g.actorId), m);
        if (cur === p.state) return null;
        return { code: "STATE_REQUIREMENT_NOT_MET", field: "uniqueState." + p.mechanicId + ".state", message: "'" + g.skill.name + "' needs the '" + p.state + "' state of " + altLabel(m) + " (currently '" + cur + "')" };
      }
    });
  }

  /* ---- Phase 3C: summon_companion behavior + actions (the data-driven side of GachaArena.Summons) ----
     Mechanic type "summon_companion": config = { summonType, archetype, ...archetype settings } (see Summons.Archetypes). At attach the character gets
     ONE summon per mechanic (never a duplicate), the engine learns how to run that summon type, and two triggers keep it in step with its owner:
     defeated -> inactive, revived -> active again at its base values. Skill action "summon_add_hits" { mechanicId, amount } raises the next attack's hit count. */
  function isSummonMech(m) { return !!m && m.type === "summon_companion" && isPlain(m.config) && isStr(m.config.summonType); }
  function seedSummons(reg) {
    reg.behaviors.register("summon_companion", {
      validateConfig: function (c) { return base.Summons ? base.Summons.validateConfig(c) : ["the Summon System is not loaded"]; },
      init: function (ctx) {
        if (!isSummonMech(ctx.mechanic)) return; /* inert placeholder data */
        var r = base.Summons.create(ctx.battle, ctx.instance.instanceId, ctx.mechanicId, ctx.mechanic.config);
        if (!r.ok) throw new Error("could not create the summon for '" + ctx.mechanicId + "': " + r.error);
      },
      bind: function (ctx) {
        if (!isSummonMech(ctx.mechanic)) return null;
        var type = ctx.mechanic.config.summonType, r = ctx.engine.registerSummonHandler(type, base.Summons.handler);
        if (!r || r.ok !== true) throw new Error("could not register the summon handler '" + type + "': " + (r && r.error));
        return function () { ctx.engine.unregisterSummonHandler(type); };
      },
      triggers: function (m) {
        if (!isSummonMech(m)) return [];
        return [
          { id: "summon_defeat_" + m.id, event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: [{ type: "summon_owner_state", mechanicId: m.id, to: "inactive" }] },
          { id: "summon_revive_" + m.id, event: "AFTER_REVIVE", relation: "self", actions: [{ type: "summon_owner_state", mechanicId: m.id, to: "active" }] }];
      }
    });
    function sumCheck(a, def) { var m = isStr(a.mechanicId) ? mechanicDef(def, a.mechanicId) : null; return isSummonMech(m) ? [] : ["action.mechanicId '" + String(a.mechanicId) + "' is not a summon_companion mechanic of this character"]; }
    reg.actions.register("summon_owner_state", {
      validate: function (a, def) { var e = sumCheck(a, def); if (a.to !== "active" && a.to !== "inactive") e.push("action.to must be 'active' or 'inactive'"); return e; },
      run: function (ctx, a) { if (a.to === "inactive") base.Summons.deactivate(ctx.battle, ctx.ownerId, "defeated"); else base.Summons.reactivate(ctx.battle, ctx.ownerId); }
    });
    reg.actions.register("summon_add_hits", {
      validate: function (a, def) { var e = sumCheck(a, def); if (!isInt(a.amount) || a.amount < 1 || a.amount > 50) e.push("action.amount must be an integer from 1 to 50"); return e; },
      run: function (ctx, a) {
        var owner = ctx.battle.getCharacter(ctx.ownerId); if (!owner || !owner.alive || owner.defeated) return;
        var sm = base.Summons.findByMechanic(ctx.battle, ctx.ownerId, a.mechanicId); if (!sm || sm.status !== "active") return;
        var r = base.Summons.addHits(ctx.battle, sm.summonInstanceId, a.amount); if (!r.ok) throw new Error("could not add hits: " + r.error);
        if (a.critDmgBonus) ctx.battle.updateSummon(sm.summonInstanceId, { metadata: Object.assign({}, base.Summons.findByMechanic(ctx.battle, ctx.ownerId, a.mechanicId).metadata, { critDmgBonus: a.critDmgBonus }) });
        ctx.emit("SUMMON_HIT_COUNT_CHANGED", ctx.ownerId, [], r.label + " hit count " + r.before + " -> " + r.after + (r.capped ? " (capped at " + sm.metadata.maxHits + ")" : "") + ", SPD " + r.speedBefore + " -> " + r.speedAfter,
          { summonId: sm.summonInstanceId, summonType: sm.summonType, before: r.before, after: r.after, requested: a.amount, capped: r.capped, maxHits: sm.metadata.maxHits, speedBefore: r.speedBefore, speedAfter: r.speedAfter });
      }
    });
  }

  function createRegistries() {
    var reg = { behaviors: createRegistry("mechanic behavior"), actions: createRegistry("trigger action"), conditions: createRegistry("skill condition") };
    seedStackingCounter(reg);
    seedAlternateState(reg);
    seedSummons(reg);
    return Object.freeze(reg);
  }
  var defaultRegistries = createRegistries();

  /* ============================== 3. DEFINITION VALIDATION ==============================
     Pure. Checks everything this layer will interpret; the Character Database has already validated the generic schema. */
  function validateDefinition(def, reg) {
    reg = reg || defaultRegistries;
    var out = [];
    function bad(code, field, msg) { out.push(mkIssue(code, def && def.id ? "[" + def.id + "] " + field : field, msg)); }
    if (!isPlain(def)) { bad("BAD_DEFINITION", "(definition)", "must be a character definition object"); return out; }
    var mechIds = {};
    (Array.isArray(def.uniqueMechanics) ? def.uniqueMechanics : []).forEach(function (m, i) {
      var p = "uniqueMechanics[" + i + "]"; if (!m) return; mechIds[m.id] = true;
      var b = reg.behaviors.get(m.type); if (!b || typeof b.validateConfig !== "function") return; /* unregistered types stay inert data */
      var msgs; try { msgs = b.validateConfig(jsonCopy(m.config || {}), def) || []; } catch (ex) { msgs = ["behavior validator threw: " + String(ex && ex.message || ex)]; }
      msgs.forEach(function (msg) { bad("BAD_MECHANIC_CONFIG", p, String(msg)); });
    });
    (Array.isArray(def.skills) ? def.skills : []).forEach(function (s, i) {
      var p = "skills[" + i + "]";
      if (!isPlain(s)) return;
      (Array.isArray(s.conditions) ? s.conditions : []).forEach(function (c, ci) {
        var q = p + ".conditions[" + ci + "]", h = isPlain(c) ? reg.conditions.get(c.type) : null;
        if (!h) { bad("UNSUPPORTED_CONDITION", q, "condition type '" + String(c && c.type) + "' is not supported by the skill system (supported: " + reg.conditions.ids().join(", ") + ")"); return; }
        var msgs; try { msgs = h.validate(jsonCopy(c.params || {}), def) || []; } catch (ex) { msgs = ["condition validator threw: " + String(ex && ex.message || ex)]; }
        msgs.forEach(function (msg) { bad("BAD_CONDITION", q, String(msg)); });
      });
      var meta = isPlain(s.metadata) ? s.metadata : {};
      if (meta.uniqueCosts != null) {
        if (!Array.isArray(meta.uniqueCosts)) bad("BAD_COST", p + ".metadata.uniqueCosts", "must be an array of { mechanicId, key?, amount }");
        else meta.uniqueCosts.forEach(function (c, ci) {
          var q = p + ".metadata.uniqueCosts[" + ci + "]", m = isPlain(c) && isStr(c.mechanicId) ? mechanicDef(def, c.mechanicId) : null;
          if (!m) bad("BAD_COST", q, "mechanicId '" + String(c && c.mechanicId) + "' is not a unique mechanic of this character");
          if (!isPlain(c) || !isInt(c.amount) || c.amount < 1) bad("BAD_COST", q, "amount must be an integer >= 1");
          else if (m && counterMax(m) !== null && c.amount > counterMax(m)) bad("BAD_COST", q, "amount (" + c.amount + ") exceeds the mechanic's maxStacks (" + counterMax(m) + ")");
          if (isPlain(c) && c.key != null && !(typeof c.key === "string" && KEY_RE.test(c.key))) bad("BAD_COST", q, "key must match " + KEY_RE);
        });
      }
      if (meta.hpCost != null) {
        var hc = meta.hpCost, hq = p + ".metadata.hpCost";
        if (!isPlain(hc) || !isNum(hc.percentMaxHp) || hc.percentMaxHp <= 0 || hc.percentMaxHp > 100) bad("BAD_HP_COST", hq, "must be { percentMaxHp: number in (0, 100], leaveAtLeast?: integer >= 1 }");
        else if (hc.leaveAtLeast != null && !(isInt(hc.leaveAtLeast) && hc.leaveAtLeast >= 1)) bad("BAD_HP_COST", hq + ".leaveAtLeast", "must be an integer >= 1 (an HP cost can never kill)");
      }
      if (meta.stateChange != null) {
        var sc = meta.stateChange, sq = p + ".metadata.stateChange", sm = isPlain(sc) && isStr(sc.mechanicId) ? mechanicDef(def, sc.mechanicId) : null;
        if (!isAltMech(sm)) bad("BAD_STATE_CHANGE", sq, "mechanicId '" + String(isPlain(sc) && sc.mechanicId) + "' is not an alternate-state mechanic of this character");
        else if ((sc.enter != null) === (sc.exit != null)) bad("BAD_STATE_CHANGE", sq, "give exactly one of enter (a state id) or exit (true)");
        else if (sc.enter != null && (!isStr(sc.enter) || sm.config.states.indexOf(sc.enter) === -1 || sc.enter === altDefault(sm))) bad("BAD_STATE_CHANGE", sq + ".enter", "must be a non-default state of the mechanic");
        else if (sc.exit != null && sc.exit !== true) bad("BAD_STATE_CHANGE", sq + ".exit", "must be true");
      }
      if (s.type !== "passive" && meta.onAttack != null) {
        var oq = p + ".metadata.onAttack";
        if (!Array.isArray(meta.onAttack) || !meta.onAttack.length) bad("BAD_ON_ATTACK", oq, "must be a non-empty array of trigger actions");
        else meta.onAttack.forEach(function (a, ai) {
          var r2 = oq + "[" + ai + "]", h2 = isPlain(a) ? reg.actions.get(a.type) : null;
          if (!h2) { bad("UNSUPPORTED_ACTION", r2, "action type '" + String(a && a.type) + "' is not supported (supported: " + reg.actions.ids().join(", ") + ")"); return; }
          var msgs2; try { msgs2 = h2.validate(jsonCopy(a), def) || []; } catch (ex) { msgs2 = ["action validator threw: " + String(ex && ex.message || ex)]; }
          msgs2.forEach(function (msg) { bad("BAD_ACTION", r2, String(msg)); });
        });
      }
      if (s.type === "passive" && meta.triggers != null) {
        if (!Array.isArray(meta.triggers)) { bad("BAD_TRIGGER", p + ".metadata.triggers", "must be an array"); return; }
        var seen = {};
        meta.triggers.forEach(function (t, ti) {
          var q = p + ".metadata.triggers[" + ti + "]";
          if (!isPlain(t)) { bad("BAD_TRIGGER", q, "must be an object"); return; }
          if (!isStr(t.id) || !SUB_RE.test(t.id)) bad("BAD_TRIGGER", q + ".id", "required, letters/digits/_.:- only"); else if (seen[t.id]) bad("BAD_TRIGGER", q + ".id", "duplicate trigger id '" + t.id + "'"); else seen[t.id] = true;
          if (!oneOf(EN.TRIGGER_EVENTS, t.event)) bad("BAD_TRIGGER", q + ".event", "must be one of " + EN.TRIGGER_EVENTS.join(", "));
          if (t.relation != null && !oneOf(RELATIONS, t.relation)) bad("BAD_TRIGGER", q + ".relation", "must be one of " + RELATIONS.join(", "));
          if (t.subject != null && !oneOf(["source", "target"], t.subject)) bad("BAD_TRIGGER", q + ".subject", "must be 'source' or 'target'");
          if (t.priority != null && !isNum(t.priority)) bad("BAD_TRIGGER", q + ".priority", "must be a number");
          ["limitPerTurn", "limitPerBattle"].forEach(function (k) { if (t[k] != null && !(isInt(t[k]) && t[k] >= 1)) bad("BAD_TRIGGER", q + "." + k, "must be an integer >= 1"); });
          if (t.filter != null) {
            if (!isPlain(t.filter)) bad("BAD_TRIGGER", q + ".filter", "must be an object { actionType?: [...] }");
            else {
              if (t.filter.actionType != null && !(Array.isArray(t.filter.actionType) && t.filter.actionType.length && t.filter.actionType.every(function (x) { return oneOf(ACTION_TYPES, x); }))) bad("BAD_TRIGGER", q + ".filter.actionType", "must be a non-empty array of " + ACTION_TYPES.join(" / "));
              if (t.filter.skillId != null && !(Array.isArray(t.filter.skillId) && t.filter.skillId.length && t.filter.skillId.every(isStr))) bad("BAD_TRIGGER", q + ".filter.skillId", "must be a non-empty array of skill ids");
              Object.keys(t.filter).forEach(function (k) { if (k !== "actionType" && k !== "skillId") bad("BAD_TRIGGER", q + ".filter." + k, "unknown filter key (supported: actionType, skillId)"); });
            }
          }
          if (!Array.isArray(t.actions) || !t.actions.length) { bad("BAD_TRIGGER", q + ".actions", "must be a non-empty array"); return; }
          t.actions.forEach(function (a, ai) {
            var r = q + ".actions[" + ai + "]", h = isPlain(a) ? reg.actions.get(a.type) : null;
            if (!h) { bad("UNSUPPORTED_ACTION", r, "action type '" + String(a && a.type) + "' is not supported (supported: " + reg.actions.ids().join(", ") + ")"); return; }
            var msgs; try { msgs = h.validate(jsonCopy(a), def) || []; } catch (ex) { msgs = ["action validator threw: " + String(ex && ex.message || ex)]; }
            msgs.forEach(function (msg) { bad("BAD_ACTION", r, String(msg)); });
          });
        });
      }
    });
    return out;
  }

  /* ============================== 4. SESSIONS ==============================
     One session per engine (WeakMap). attach() = validate everything -> snapshot -> initialise + register -> (on any failure) roll back. */
  var sessions = new WeakMap();

  function sanitizeId(s) { return String(s).replace(/[^A-Za-z0-9_.:\-]/g, "_"); }

  function buildPlan(battle, db, reg) {
    var plan = [], errors = [], chars = battle.getCharacters();
    chars.forEach(function (c, idx) {
      var def = db.get(c.characterId);
      if (!def) return; /* the engine reports unknown definitions when that character acts */
      var issues = validateDefinition(def, reg);
      if (issues.length) { issues.forEach(function (i) { errors.push(i); }); return; }
      var entry = { index: idx, instanceId: c.instanceId, def: def, mechanics: [], triggers: [], gate: false };
      (def.uniqueMechanics || []).forEach(function (m) {
        var b = reg.behaviors.get(m.type); if (b && (typeof b.init === "function" || typeof b.bind === "function")) entry.mechanics.push({ mechanic: m, behavior: b });
        if (b && typeof b.triggers === "function") (b.triggers(m, def) || []).forEach(function (t) { entry.triggers.push({ skillIndex: "m", skillId: null, trigger: t }); });
      });
      (def.skills || []).forEach(function (s, si) {
        if (s.type === "passive" && isPlain(s.metadata) && Array.isArray(s.metadata.triggers)) s.metadata.triggers.forEach(function (t) { entry.triggers.push({ skillIndex: si, skillId: s.id, trigger: t }); });
        if (s.type !== "passive" && isPlain(s.metadata) && Array.isArray(s.metadata.onAttack) && s.metadata.onAttack.length)
          entry.triggers.push({ skillIndex: si, skillId: s.id, trigger: { id: "onattack_" + s.id, event: "AFTER_ATTACK", relation: "self", filter: { skillId: [s.id] }, actions: s.metadata.onAttack } });
        if ((Array.isArray(s.conditions) && s.conditions.length) || (isPlain(s.metadata) && (Array.isArray(s.metadata.uniqueCosts) && s.metadata.uniqueCosts.length || s.metadata.hpCost || s.metadata.stateChange))) entry.gate = true;
      });
      plan.push(entry);
    });
    return { plan: plan, errors: errors };
  }

  function attach(engine, battle, options) {
    try {
      if (!engine || typeof engine.on !== "function" || typeof engine.off !== "function" || typeof engine.registerAbilityGate !== "function" || typeof engine.unregisterAbilityGate !== "function")
        return fail("BAD_ENGINE", "engine", "an engine created by BattleEngine.attach() is required");
      if (!battle || typeof battle.getCharacters !== "function" || typeof battle.setUniqueValue !== "function" || typeof battle.getSnapshot !== "function") return fail("BAD_BATTLE", "battle", "a BattleState controller is required");
      if (battle.isDisposed()) return fail("DISPOSED", "battle", "this battle state has been disposed");
      options = options == null ? {} : options; if (!isPlain(options)) return fail("BAD_OPTIONS", "options", "must be an object { characterDB?, registries? }");
      var existing = sessions.get(engine);
      if (existing && !existing.isDisposed()) {
        if (existing.battle !== battle) return fail("ENGINE_ALREADY_BOUND", "engine", "this engine already has a skill session for a different battle");
        return { ok: true, session: existing, alreadyAttached: true };
      }
      var db = options.characterDB || base.CharacterDB, reg = options.registries || defaultRegistries;
      if (!db || typeof db.get !== "function") return fail("NO_CHARACTER_DB", "characterDB", "a Character Database with get() is required");
      if (!reg || !reg.behaviors || !reg.actions || !reg.conditions) return fail("BAD_OPTIONS", "registries", "must come from CharacterSkills.createRegistries()");

      var built = buildPlan(battle, db, reg);
      if (built.errors.length) return failMany([mkIssue("INVALID_CHARACTER_DATA", "characters", "a character definition cannot be used by the skill system — nothing was registered")].concat(built.errors));

      var snapshot = battle.getSnapshot(), triggerIds = [], gateIds = [], unbinders = [], disposed = false;
      function unbindAll() { unbinders.forEach(function (u) { try { u(); } catch (e) { /* already gone */ } }); unbinders = []; }
      function undo() { triggerIds.forEach(function (id) { engine.off(id); }); gateIds.forEach(function (id) { engine.unregisterAbilityGate(id); }); unbindAll(); battle.restoreSnapshot(snapshot); }
      function emit(type, source, targets, message, data) { battle.appendLog({ eventType: type, sourceInstanceId: source, targetInstanceIds: targets, message: String(message).slice(0, 480), data: data }); }
      try {
        built.plan.forEach(function (p) {
          /* 1) runtime state */
          var inst = battle.getCharacter(p.instanceId);
          p.mechanics.forEach(function (m) {
            if (typeof m.behavior.init === "function") m.behavior.init({ battle: battle, instance: inst, mechanic: m.mechanic, mechanicId: m.mechanic.id, def: p.def });
            inst = battle.getCharacter(p.instanceId);
            /* Phase 3C: optional bind({ engine, battle, instance, mechanic, mechanicId, def, emit }) -> undo function (e.g. registers an engine summon handler) */
            if (typeof m.behavior.bind === "function") { var un = m.behavior.bind({ engine: engine, battle: battle, instance: inst, mechanic: m.mechanic, mechanicId: m.mechanic.id, def: p.def, emit: emit, db: db }); if (typeof un === "function") unbinders.push(un); }
          });
          /* 2) passive triggers */
          p.triggers.forEach(function (t) {
            var tr = t.trigger, id = "sk." + p.index + "." + t.skillIndex + "." + sanitizeId(tr.id), ownerId = p.instanceId, def = p.def;
            var opts = { id: id, ownerId: ownerId, relation: tr.relation || "self" };
            if (tr.subject) opts.subject = tr.subject;
            if (tr.priority != null) opts.priority = tr.priority;
            if (tr.limitPerTurn != null) opts.limitPerTurn = tr.limitPerTurn;
            if (tr.limitPerBattle != null) opts.limitPerBattle = tr.limitPerBattle;
            var types = tr.filter && tr.filter.actionType ? tr.filter.actionType.slice() : null, sids = tr.filter && tr.filter.skillId ? tr.filter.skillId.slice() : null;
            if (types || sids) opts.when = function (ctx) {
              if (types && types.indexOf(ctx.data && ctx.data.actionType) === -1) return false;
              if (sids && sids.indexOf(ctx.data && ctx.data.skillId) === -1) return false;
              return true;
            };
            if (tr.whileDefeated === true) opts.whileDefeated = true;
            var r = engine.on(tr.event, function (ctx) {
              tr.actions.forEach(function (a) {
                reg.actions.get(a.type).run({ battle: battle, engine: engine, ownerId: ownerId, event: ctx, def: def, emit: emit, db: db, character: function () { return battle.getCharacter(ownerId); } }, a);
              });
            }, opts);
            if (!r || r.ok !== true) throw new Error("could not register trigger '" + id + "': " + (r && r.error));
            triggerIds.push(id);
          });
          /* 3) ability gate (requirements + costs) */
          if (p.gate) {
            var gid = "skgate." + p.index, def2 = p.def;
            var g = engine.registerAbilityGate({ id: gid, ownerId: p.instanceId,
              check: function (gc) {
                var s = gc.skill, conds = Array.isArray(s.conditions) ? s.conditions : [], costs = isPlain(s.metadata) && Array.isArray(s.metadata.uniqueCosts) ? s.metadata.uniqueCosts : [], i, r;
                for (i = 0; i < conds.length; i++) {
                  var h = reg.conditions.get(conds[i] && conds[i].type);
                  if (!h) return { code: "UNSUPPORTED_CONDITION", field: "skill.conditions", message: "skill condition '" + String(conds[i] && conds[i].type) + "' is not supported" };
                  r = h.check(gc, conds[i].params || {}, def2); if (r) return r;
                }
                for (i = 0; i < costs.length; i++) {
                  var m = mechanicDef(def2, costs[i].mechanicId), key = counterKey(m, costs[i].key), have = readCounter(gc.battle.getCharacter(gc.actorId), costs[i].mechanicId, key);
                  if (have < costs[i].amount) return { code: "INSUFFICIENT_UNIQUE_RESOURCE", field: "uniqueState." + costs[i].mechanicId + "." + key,
                    message: "'" + s.name + "' consumes " + costs[i].amount + " " + ((m && m.config && (m.config.label || m.config.resource)) || costs[i].mechanicId) + ", has " + have };
                }
                var sc2 = isPlain(s.metadata) ? s.metadata.stateChange : null;
                if (sc2 && sc2.enter != null) {
                  var sm2 = mechanicDef(def2, sc2.mechanicId);
                  if (isAltMech(sm2) && altCurrent(gc.battle.getCharacter(gc.actorId), sm2) !== altDefault(sm2))
                    return { code: "STATE_ALREADY_ACTIVE", field: "uniqueState." + sm2.id + ".state", message: "'" + s.name + "' cannot be used: " + altLabel(sm2) + " is already active" };
                }
                return null;
              },
              commit: function (gc) {
                var costs = isPlain(gc.skill.metadata) && Array.isArray(gc.skill.metadata.uniqueCosts) ? gc.skill.metadata.uniqueCosts : [];
                costs.forEach(function (c) {
                  var m = mechanicDef(def2, c.mechanicId), key = counterKey(m, c.key), before = readCounter(gc.battle.getCharacter(gc.actorId), c.mechanicId, key);
                  var r = gc.battle.adjustUniqueCounter(gc.actorId, c.mechanicId, key, -c.amount, { min: 0, max: counterMax(m) });
                  if (!r || r.ok !== true) throw new Error("could not spend " + c.mechanicId + ": " + (r && r.error));
                  emit("UNIQUE_RESOURCE_SPENT", gc.actorId, [gc.actorId], gc.actor.characterName + " spent " + c.amount + " " + ((m && m.config && (m.config.label || m.config.resource)) || c.mechanicId) + " on " + gc.skill.name + " (" + r.value + "/" + counterMax(m) + ")",
                    { mechanicId: c.mechanicId, key: key, resource: (m && m.config && m.config.resource) || null, amount: -c.amount, before: before, after: r.value, skillId: gc.skill.id });
                });
                var meta3 = isPlain(gc.skill.metadata) ? gc.skill.metadata : {}, env = { engine: engine, battle: gc.battle, ownerId: gc.actorId, emit: emit };
                if (meta3.hpCost) applyHpCost(env, gc, meta3.hpCost);
                if (meta3.stateChange) {
                  var sm3 = mechanicDef(def2, meta3.stateChange.mechanicId);
                  if (meta3.stateChange.enter != null) enterState(env, sm3, meta3.stateChange.enter); else exitState(env, sm3, "ability");
                }
              } });
            if (!g || g.ok !== true) throw new Error("could not register ability gate '" + gid + "': " + (g && g.error));
            gateIds.push(gid);
          }
        });
      } catch (ex) { undo(); return fail("ATTACH_FAILED", "(attach)", String(ex && ex.message || ex) + " — everything registered so far was removed"); }

      var session = {
        engine: engine, battle: battle,
        isDisposed: function () { return disposed; },
        getTriggerIds: function () { return triggerIds.slice(); },
        getGateIds: function () { return gateIds.slice(); },
        /* Current value of one unique counter, with its limits. mechanicId defaults to the character's first counter-type mechanic. */
        getUniqueResource: function (instanceId, mechanicId) { return readResource(battle, db, reg, instanceId, mechanicId); },
        getUniqueResources: function (instanceId) {
          var c = typeof instanceId === "string" ? battle.getCharacter(instanceId) : null; if (!c) return fail("UNKNOWN_CHARACTER", "instanceId", "no character '" + String(instanceId) + "' in this battle");
          var def = db.get(c.characterId), list = [];
          ((def && def.uniqueMechanics) || []).forEach(function (m) { if (reg.behaviors.has(m.type)) { var r = readResource(battle, db, reg, instanceId, m.id); if (r.ok) list.push(r); } });
          return { ok: true, instanceId: instanceId, resources: list };
        },
        /* Current alternate state of one character: { state, defaultState, active, remaining (its own turns left), label, states }. */
        getState: function (instanceId, mechanicId) {
          var c = typeof instanceId === "string" ? battle.getCharacter(instanceId) : null; if (!c) return fail("UNKNOWN_CHARACTER", "instanceId", "no character '" + String(instanceId) + "' in this battle");
          var d = db.get(c.characterId); if (!d) return fail("UNKNOWN_CHARACTER_DEFINITION", "characterId", "'" + c.characterId + "' is not in the Character Database");
          var m = null; (d.uniqueMechanics || []).forEach(function (x) { if (!m && isAltMech(x) && (mechanicId == null || x.id === mechanicId)) m = x; });
          if (!m) return fail("UNKNOWN_MECHANIC", "mechanicId", "this character has no alternate-state mechanic" + (mechanicId != null ? " '" + String(mechanicId) + "'" : ""));
          var cur = altCurrent(c, m), active = cur !== altDefault(m);
          return { ok: true, instanceId: instanceId, mechanicId: m.id, label: altLabel(m), state: cur, defaultState: altDefault(m), active: active, remaining: active ? readAlt(c, m.id).remaining : 0, states: m.config.states.slice() };
        },
        /* Which abilities currently satisfy their UNIQUE requirements (SP / Energy / cooldown / crowd control are the engine's business). */
        getAbilityStatus: function (instanceId) {
          var c = typeof instanceId === "string" ? battle.getCharacter(instanceId) : null; if (!c) return fail("UNKNOWN_CHARACTER", "instanceId", "no character '" + String(instanceId) + "' in this battle");
          var def = db.get(c.characterId); if (!def) return fail("UNKNOWN_CHARACTER_DEFINITION", "characterId", "'" + c.characterId + "' is not in the Character Database");
          var res = (def.skills || []).filter(function (s) { return s.type !== "passive" && s.type !== "unique"; }).map(function (s) {
            var gc = { actorId: instanceId, actor: c, skill: s, actionType: s.type, targetIds: [], battle: battle }, reason = null;
            (Array.isArray(s.conditions) ? s.conditions : []).forEach(function (cd) { if (reason) return; var h = reg.conditions.get(cd && cd.type); reason = h ? h.check(gc, cd.params || {}, def) : { code: "UNSUPPORTED_CONDITION", message: "unsupported condition" }; });
            ((isPlain(s.metadata) && s.metadata.uniqueCosts) || []).forEach(function (cs) { if (reason) return; var m = mechanicDef(def, cs.mechanicId), k = counterKey(m, cs.key); if (readCounter(c, cs.mechanicId, k) < cs.amount) reason = { code: "INSUFFICIENT_UNIQUE_RESOURCE", message: "needs " + cs.amount + " " + cs.mechanicId }; });
            var sc4 = isPlain(s.metadata) ? s.metadata.stateChange : null;
            if (!reason && sc4 && sc4.enter != null) { var sm4 = mechanicDef(def, sc4.mechanicId); if (isAltMech(sm4) && altCurrent(c, sm4) !== altDefault(sm4)) reason = { code: "STATE_ALREADY_ACTIVE", message: altLabel(sm4) + " is already active" }; }
            if (!reason && s.id === "aha.ult" && !((c.metadata.ahaW | 0) >= 8)) reason = { code: "NEEDS_WISHPOWER", message: "Wishpower " + (c.metadata.ahaW | 0) + "/8" };
            return { skillId: s.id, name: s.name, type: s.type, uniqueRequirementsMet: !reason, reason: reason ? reason.message : null, code: reason ? reason.code : null };
          });
          return { ok: true, instanceId: instanceId, abilities: res };
        },
        /* Phase 3C: read-only view of the summons (optionally of one owner): hit count, SPD, action value, status, canAct / blockedBy. */
        getSummons: function (ownerInstanceId) { return base.Summons ? base.Summons.describe(battle, ownerInstanceId) : fail("NO_SUMMON_SYSTEM", "Summons", "the Summon System is not loaded"); },
        /* Removes every trigger and gate this session registered (BattleState values are left as they are). */
        dispose: function () {
          if (disposed) return { ok: true, removedTriggers: 0, removedGates: 0, alreadyDisposed: true };
          disposed = true; var t = 0, g = 0;
          triggerIds.forEach(function (id) { if (engine.off(id).ok) t++; }); gateIds.forEach(function (id) { if (engine.unregisterAbilityGate(id).ok) g++; });
          unbindAll(); triggerIds = []; gateIds = []; sessions.delete(engine);
          return { ok: true, removedTriggers: t, removedGates: g };
        }
      };
      sessions.set(engine, session);
      return { ok: true, session: session, alreadyAttached: false, triggers: triggerIds.length, gates: gateIds.length };
    } catch (ex) { return fail("INTERNAL_ERROR", "(attach)", String(ex && ex.message || ex)); }
  }

  function readResource(battle, db, reg, instanceId, mechanicId) {
    var c = typeof instanceId === "string" ? battle.getCharacter(instanceId) : null;
    if (!c) return fail("UNKNOWN_CHARACTER", "instanceId", "no character '" + String(instanceId) + "' in this battle");
    var def = db.get(c.characterId); if (!def) return fail("UNKNOWN_CHARACTER_DEFINITION", "characterId", "'" + c.characterId + "' is not in the Character Database");
    var m = null;
    if (mechanicId != null) m = mechanicDef(def, mechanicId);
    else (def.uniqueMechanics || []).forEach(function (x) { if (!m && reg.behaviors.has(x.type)) m = x; });
    if (!m) return fail("UNKNOWN_MECHANIC", "mechanicId", "this character has no unique mechanic" + (mechanicId != null ? " '" + String(mechanicId) + "'" : ""));
    var key = counterKey(m, null);
    return { ok: true, instanceId: instanceId, mechanicId: m.id, type: m.type, key: key, resource: (m.config && m.config.resource) || null, label: (m.config && (m.config.label || m.config.resource)) || m.id, current: readCounter(c, m.id, key), max: counterMax(m) };
  }

  /* Convenience: BattleEngine.attach() + attach() in one call. engineOptions are passed to the engine unchanged (characterDB is shared). */
  function attachEngine(battle, engineOptions, options) {
    options = options == null ? {} : options; if (!isPlain(options)) return fail("BAD_OPTIONS", "options", "must be an object { characterDB?, registries? }");
    var eo = Object.assign({}, engineOptions || {}); if (options.characterDB && eo.characterDB == null) eo.characterDB = options.characterDB;
    var a = EN.attach(battle, eo); if (!a.ok) return a;
    var s = attach(a.engine, battle, { characterDB: eo.characterDB || options.characterDB, registries: options.registries });
    if (!s.ok) return s;
    return { ok: true, engine: a.engine, session: s.session };
  }

  var CharacterSkills = Object.freeze({
    version: "3B.1",
    LOG_EVENT_TYPES: SKILL_LOG_TYPES,
    attach: attach,
    attachEngine: attachEngine,
    getSession: function (engine) { var s = engine && typeof engine === "object" ? sessions.get(engine) : null; return s && !s.isDisposed() ? s : null; },
    validateDefinition: function (def, registries) { var i = validateDefinition(def, registries); return { valid: i.length === 0, errors: i }; },
    createRegistries: createRegistries,
    Behaviors: Object.freeze({ register: function (k, d) { return defaultRegistries.behaviors.register(k, d); }, has: function (k) { return defaultRegistries.behaviors.has(k); }, ids: function () { return defaultRegistries.behaviors.ids(); } }),
    Actions: Object.freeze({ register: function (k, d) { return defaultRegistries.actions.register(k, d); }, has: function (k) { return defaultRegistries.actions.has(k); }, ids: function () { return defaultRegistries.actions.ids(); } }),
    Conditions: Object.freeze({ register: function (k, d) { return defaultRegistries.conditions.register(k, d); }, has: function (k) { return defaultRegistries.conditions.has(k); }, ids: function () { return defaultRegistries.conditions.ids(); } })
  });

  /* ============================== 5. DEVELOPER TESTS (manual only) ==============================
     GachaArena.DevTests.runCharacterSkills()   (or .runAll() for 2A + 2B + 2C + 2D + 3A)
     Uses throw-away Character Databases and battles (the shipped Acheron definition is COPIED into them). Never touches the DOM, network,
     Original Game or the shared database (a test checks that). Nothing runs at page load. */
  function runSkillTests(previous) {
    var results = [], CS = CharacterSkills, shared = base.CharacterDB;
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function cut(v) { var x = JSON.stringify(v); return x && x.length > 160 ? x.slice(0, 160) + "…" : x; }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + cut(a) + ", wanted " + cut(b) + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function has(res, code) { return !!res && res.ok === false && res.errors.some(function (x) { return x.code === code; }); }
    function fixed(v) { return function () { return v; }; }

    /* ---------- fixtures ---------- */
    var STD = [
      { id: "basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
      { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 1, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] },
      { id: "ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [{ id: "dmg", type: "damage", value: 3, target: "all_enemies" }] }];
    function dummy(id, spd, hp, extra) {
      return Object.assign({ id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "tank", rarity: 5, dataStatus: "placeholder", sourceNote: "Step 3A test fixture",
        baseStats: { hp: hp || 1000, atk: 100, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: { start: 0, max: 100, ultCost: 100 }, skills: STD }, extra || {});
    }
    function passiveChar(id, trig, extraSkillMeta) { /* a normal character whose passive uses a custom action type */
      return dummy(id, 100, 1000, { skills: STD.concat([{ id: "p", name: "Thorns", type: "passive", targetType: "none", effects: [], metadata: { triggers: [trig] } }]) });
    }
    function makeDb(extra) {
      var seed = [shared.get("hsr.acheron"), dummy("t.foe", 1), dummy("t.striker", 200), dummy("t.tank", 1, 5000)].concat(extra || []);
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: seed });
      var rep = d.getReport(); if (rep.rejected.length) throw new Error("fixture rejected: " + JSON.stringify(rep.rejected[0]));
      return d;
    }
    var db = makeDb();
    function ach(id) { return { characterId: "hsr.acheron", instanceId: id }; }
    function foe(id, cid) { return { characterId: cid || "t.foe", instanceId: id }; }
    function teams(a, b) { return [{ teamId: "A", teamName: "Team A", characters: a }, { teamId: "B", teamName: "Team B", characters: b }]; }
    /* o: { db?, teams?, prep?(battle), rng?, rules?, limits?, registries?, noStart?, matchId? } */
    function go(o) {
      o = o || {}; var d = o.db || db;
      var r = BS.create({ mode: "test", matchId: o.matchId, characterDB: d, teams: o.teams || teams([ach("AC1")], [foe("F1"), foe("F2")]) }); yes(r.ok, r.error);
      if (o.prep) o.prep(r.battle);
      var a = CS.attachEngine(r.battle, { rng: o.rng || fixed(0.99), resourceRules: o.rules, limits: o.limits }, { characterDB: d, registries: o.registries });
      if (o.expectFail) return { r: a, b: r.battle };
      yes(a.ok, a.error);
      if (!o.noStart) { var s = a.engine.start(); yes(s.ok, s.error); }
      return { b: r.battle, e: a.engine, s: a.session };
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function stacks(g, id) { return g.b.getCharacter(id || "AC1").uniqueState.stacks.values.stacks; }
    function setStacks(g, n, id) { yes(g.b.setUniqueValue(id || "AC1", "stacks", "stacks", n).ok); }
    function act(g, action) { var s = g.e.startTurn(); yes(s.ok, s.error); return g.e.executeAction(action); }
    function logsOf(b, ty) { return b.getLog({ eventType: ty }); }
    function sumLogged(b, id) { return logsOf(b, "UNIQUE_RESOURCE_GAINED").concat(logsOf(b, "UNIQUE_RESOURCE_SPENT")).filter(function (l) { return l.targetInstanceIds[0] === id; }).reduce(function (s, l) { return s + l.data.amount; }, 0); }

    /* ---------- 1. data ---------- */
    t("1. Acheron's complete skill data (real numbers, no placeholders)", function () {
      var a = shared.get("hsr.acheron"); yes(a, "Acheron missing");
      yes(a.dataStatus !== "placeholder" && a.baseStats.hp > 0 && a.baseStats.atk > 0 && a.baseStats.def > 0 && a.baseStats.spd > 0 && a.baseStats.critRate > 0 && a.baseStats.critDmg > 0, "complete base stats");
      eq(a.baseStats.hp, 1150); eq(a.baseStats.atk, 220); eq(a.baseStats.def, 85); eq(a.baseStats.spd, 105); eq(a.baseStats.critRate, 25); eq(a.baseStats.critDmg, 100); eq(a.energy.mode, "none");
      var by = {}; a.skills.forEach(function (s) { by[s.type] = s; yes(isStr(s.name) && isStr(s.description) && s.description.length > 30, s.id + " needs a real description"); });
      ["basic", "skill", "ultimate", "passive", "unique"].forEach(function (ty) { yes(by[ty], "missing " + ty); });
      eq(by.basic.targetType, "single_enemy"); eq(by.basic.spCost, 0); eq(by.basic.effects[0].value, 1.0);
      eq(by.skill.targetType, "single_enemy"); eq(by.skill.spCost, 1); eq(by.skill.effects[0].value, 1.9);
      eq(by.ultimate.targetType, "all_enemies"); eq(by.ultimate.energyCost, 0); eq(by.ultimate.spCost, 0);
      var ud = by.ultimate.effects.filter(function (e) { return e.type === "damage"; })[0]; eq(ud.value, 3.4); eq(ud.target, "all_enemies");
      var df = by.ultimate.effects.filter(function (e) { return e.type === "debuff"; })[0]; eq(df.value, -20); eq(df.duration, 2); eq(df.config.kind, "def");
      eq(by.ultimate.conditions[0].type, "unique_counter_min"); eq(by.ultimate.conditions[0].params.amount, 9); eq(by.ultimate.metadata.uniqueCosts[0].amount, 9);
      eq(by.passive.metadata.triggers.length, 4); eq(a.uniqueMechanics.length, 1); eq(a.uniqueMechanics[0].type, "stacking_counter"); eq(a.uniqueMechanics[0].config.maxStacks, 9);
      var js = JSON.stringify([a.skills, a.uniqueMechanics, a.baseStats, a.energy]); yes(js.indexOf("placeholder") === -1 && js.indexOf("null") === -1, "no placeholder flags or null values may remain in her kit");
      yes(CS.validateDefinition(a).valid, JSON.stringify(CS.validateDefinition(a).errors));
    });
    function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
    t("2. Other characters untouched; shared database intact", function () {
      var legacy = base.createCharacterDB({ registries: base.createRegistries(), seed: base.TestData.characters() });
      /* Phase 3D: Jinhsi became playable on purpose; the generic placeholder fixture (TestData) is the one that stays untouched. */
      ["wuwa.jinhsi"].forEach(function (id) { eq(legacy.get(id).dataStatus, "placeholder", id + " stays a placeholder in the legacy fixture"); yes(shared.get(id).dataStatus !== "placeholder", id + " is a complete playable kit since Phase 3D"); });
      yes(shared.get("hsr.firefly").dataStatus !== "placeholder", "Firefly is a complete playable kit since Phase 3B");
      eq(shared.count(), 11); eq(shared.get("hsr.acheron").baseStats.hp, 1150);
      yes(shared.getReport().rejected.length === 0, "seed must load without rejections");
    });

    /* ---------- 2. actions through the real engine ---------- */
    t("3. Basic attack executes through the engine and gives 1 stack", function () {
      var g = go(), before = g.b.getCharacter("F1").currentHP, r = act(g, { type: "basic", targetId: "F1" });
      yes(r.ok, r.error); eq(r.hits.length, 1); eq(r.hits[0].damage, 110, "220 ATK × 1.0 × 100/(100+100)"); eq(r.multiplierSource, "skill_data");
      eq(g.b.getCharacter("F1").currentHP, before - 110); eq(stacks(g), 1); eq(g.b.getCharacter("AC1").currentSP, 2, "basic costs no SP");
      eq(logsOf(g.b, "UNIQUE_RESOURCE_GAINED").length, 1); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("4. Skill executes through the engine: 1 SP, 190% ATK, 2 stacks", function () {
      var g = go(), r = act(g, { type: "skill", targetId: "F2" });
      yes(r.ok, r.error); eq(r.hits[0].damage, 209, "220 ATK × 1.9 × 100/200"); eq(r.costs.sp, 1); eq(g.b.getCharacter("AC1").currentSP, 1); eq(stacks(g), 2);
      eq(g.b.getCharacter("F2").currentHP, 791); eq(g.b.getCharacter("F1").currentHP, 1000);
    });
    t("5. Stack generation: basic +1, skill +2, hit +1 (once per turn), kill +2", function () {
      var g = go({ rules: "standard" }); act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 1); act(g, { type: "skill", targetId: "F1" }); eq(stacks(g), 3);
      var h = go(); h.e.dealDamage({ sourceId: "F1", targetId: "AC1", amount: 10 }); eq(stacks(h), 1, "first hit of this turn");
      h.e.dealDamage({ sourceId: "F1", targetId: "AC1", amount: 10 }); eq(stacks(h), 1, "second hit in the same turn gives nothing");
      var s = h.e.startTurn(); yes(s.ok); h.e.dealDamage({ sourceId: "F2", targetId: "AC1", amount: 10 }); eq(stacks(h), 2, "a new turn allows the hit stack again");
      var k = go({ prep: function (b) { b.setResource("F1", "hp", 1); } }); var r = act(k, { type: "basic", targetId: "F1" }); yes(r.ok, r.error); eq(r.defeated.length, 1); eq(stacks(k), 3, "basic +1, kill +2");
    });
    t("6. Stack limit (9) is respected; no overflow, never negative", function () {
      var g = go({ prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 8); } }); eq(stacks(g), 8, "restored/seeded values are not overwritten by attach");
      var r = act(g, { type: "skill", targetId: "F1" }); yes(r.ok, r.error); eq(stacks(g), 9, "8 + 2 is clamped to 9");
      var logs = logsOf(g.b, "UNIQUE_RESOURCE_GAINED"); eq(logs.length, 1); eq(logs[0].data.amount, 1, "only the real gain is logged"); eq(logs[0].data.max, 9);
      g.e.dealDamage({ sourceId: "F1", targetId: "AC1", amount: 5 }); eq(stacks(g), 9, "already full: still 9"); eq(logsOf(g.b, "UNIQUE_RESOURCE_GAINED").length, 1, "a gain that changes nothing is not logged");
      var u = g.b.adjustUniqueCounter("AC1", "stacks", "stacks", -50, { min: 0 }); eq(u.value, 0); yes(g.b.validate().valid);
    });
    t("7. Ultimate is unavailable without enough stacks (state untouched)", function () {
      var g = go(); g.e.startTurn(); var s0 = snap(g.b);
      var r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_UNIQUE_RESOURCE"), "0 stacks"); eq(snap(g.b), s0, "failed action spends nothing");
      setStacks(g, 8); s0 = snap(g.b); r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_UNIQUE_RESOURCE"), "8 stacks"); eq(snap(g.b), s0);
      yes(/needs 9 Slashed Dream, has 8/.test(r.error), r.error);
      var st = g.s.getAbilityStatus("AC1"); var u = st.abilities.filter(function (x) { return x.type === "ultimate"; })[0]; eq(u.uniqueRequirementsMet, false);
      g.b.setResource("AC1", "energy", 100); r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_UNIQUE_RESOURCE"), "Energy can never substitute the stacks"); eq(g.b.getCharacter("AC1").currentEnergy, 0, "Acheron has no Energy");
    });
    t("8. Ultimate is available with 9 stacks (reached through normal play) and hits everyone", function () {
      var g = go({ rules: "standard", teams: teams([ach("AC1")], [foe("F1", "t.tank"), foe("F2", "t.tank")]) }), seq = ["skill", "skill", "basic", "skill", "basic", "skill"];
      seq.forEach(function (ty) { var r = act(g, { type: ty, targetId: "F1" }); yes(r.ok, ty + ": " + r.error); });
      eq(stacks(g), 9, "capped at 9"); eq(g.s.getAbilityStatus("AC1").abilities.filter(function (x) { return x.type === "ultimate"; })[0].uniqueRequirementsMet, true);
      var hp1 = g.b.getCharacter("F1").currentHP, hp2 = g.b.getCharacter("F2").currentHP;
      var r = act(g, { type: "ultimate" }); yes(r.ok, r.error); eq(r.hits.length, 2); eq(r.costs.energy, 0); eq(r.costs.sp, 0);
      r.hits.forEach(function (h) { eq(h.damage, 416, "220 × 3.4 × 100/(80+100) after the −20% DEF debuff"); });
      eq(g.b.getCharacter("F1").currentHP, hp1 - 416); eq(g.b.getCharacter("F2").currentHP, hp2 - 416);
      eq(r.effectResults.filter(function (e) { return e.type === "debuff"; }).length, 2); eq(g.b.getCharacter("F1").currentStats.def, 80);
    });
    t("9. Ultimate consumes the stacks; the kills it makes pay out afterwards", function () {
      var g = go({ prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); } }); var r = act(g, { type: "ultimate" }); yes(r.ok, r.error);
      eq(stacks(g), 0, "9 consumed"); eq(logsOf(g.b, "UNIQUE_RESOURCE_SPENT").length, 1); eq(logsOf(g.b, "UNIQUE_RESOURCE_SPENT")[0].data.amount, -9);
      var k = go({ prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); b.setResource("F1", "hp", 10); b.setResource("F2", "hp", 10); } });
      r = act(k, { type: "ultimate" }); yes(r.ok, r.error); eq(r.defeated.length, 2); eq(r.battleFinished, true); eq(stacks(k), 4, "9 consumed, then +2 per defeated enemy");
      eq(sumLogged(k.b, "AC1"), -5, "log trail: -9 spent, +2 +2 gained (the 9 were seeded outside the log)");
    });
    t("10. The normal Energy system of other characters is unchanged", function () {
      var tm = teams([foe("S1", "t.striker")], [foe("F1")]);
      var g = go({ teams: tm }); eq(g.s.getGateIds().length, 0, "no gate is installed for characters that need none"); eq(g.s.getTriggerIds().length, 0);
      g.e.startTurn(); var s0 = snap(g.b); var r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_ENERGY")); eq(snap(g.b), s0);
      g.b.setResource("S1", "energy", 100); r = g.e.executeAction({ type: "ultimate" }); yes(r.ok, r.error); eq(r.costs.energy, 100); eq(g.b.getCharacter("S1").currentEnergy, 0);
      var a = go(); var c = a.b.getCharacter("AC1"); eq(c.energyMode, "none"); eq(c.maxEnergy, 0); eq(c.ultimateEnergyCost, null);
      var gr = a.e.gainResource({ targetId: "AC1", resource: "energy", amount: 50 }); yes(gr.ok); eq(gr.change, 0); eq(gr.skipped, "no_energy");
    });
    t("11. Unique resources are visible through the Battle State API", function () {
      var g = go(); var c = g.b.getCharacter("AC1"); eq(c.uniqueState.stacks.type, "stacking_counter"); eq(c.uniqueState.stacks.values.stacks, 0); eq(c.uniqueState.stacks.values.maxStacks, 9); eq(c.uniqueState.stacks.values.resource, "slashed_dream");
      eq(g.b.getUniqueState("AC1", "stacks").values.stacks, 0);
      act(g, { type: "skill", targetId: "F1" }); eq(g.b.getUniqueState("AC1", "stacks").values.stacks, 2);
      var r = g.s.getUniqueResource("AC1"); yes(r.ok); eq(r.current, 2); eq(r.max, 9); eq(r.resource, "slashed_dream"); eq(r.label, "Slashed Dream");
      var all = g.s.getUniqueResources("AC1"); eq(all.resources.length, 1); yes(has(g.s.getUniqueResource("nope"), "UNKNOWN_CHARACTER")); yes(has(g.s.getUniqueResource("AC1", "zzz"), "UNKNOWN_MECHANIC"));
      yes(g.b.getSnapshot().characters.AC1.uniqueState.stacks.values.stacks === 2);
    });

    /* ---------- 3. passives ---------- */
    t("12. Passive triggers affect real battle state (and only the owner's)", function () {
      var g = go({ teams: teams([ach("AC1"), ach("AC2")], [foe("F1")]) });
      var s = g.e.startTurn(); eq(s.actorId, "AC1"); yes(g.e.executeAction({ type: "basic", targetId: "F1" }).ok);
      eq(stacks(g, "AC1"), 1); eq(stacks(g, "AC2"), 0, "an ally's attack never feeds another Acheron");
      eq(g.s.getTriggerIds().length, 8, "4 triggers per Acheron"); eq(g.e.getTriggers().length, 8);
      var fired = g.e.getTriggers().filter(function (x) { return x.fired > 0; }); eq(fired.length, 1); eq(fired[0].ownerId, "AC1");
    });
    t("13. Multiple Acheron instances keep independent stacks", function () {
      var g = go({ teams: teams([ach("AC1"), ach("AC2")], [foe("F1")]) });
      var a = g.e.startTurn(); eq(a.actorId, "AC1"); yes(g.e.executeAction({ type: "basic", targetId: "F1" }).ok);
      var b = g.e.startTurn(); eq(b.actorId, "AC2"); yes(g.e.executeAction({ type: "skill", targetId: "F1" }).ok);
      eq(stacks(g, "AC1"), 1); eq(stacks(g, "AC2"), 2); setStacks(g, 9, "AC2"); eq(stacks(g, "AC1"), 1);
      var c = g.e.startTurn(); eq(c.actorId, "AC1"); var r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_UNIQUE_RESOURCE"), "AC2's 9 stacks cannot be used by AC1");
      eq(stacks(g, "AC2"), 9); eq(g.s.getGateIds().length, 2);
    });
    t("14. Independent battles share nothing", function () {
      var g1 = go({ matchId: "m-1" }), g2 = go({ matchId: "m-2" });
      act(g1, { type: "skill", targetId: "F1" }); act(g1, { type: "skill", targetId: "F1" }); eq(stacks(g1), 4); eq(stacks(g2), 0);
      eq(g2.b.getCharacter("AC1").currentSP, 2); eq(g2.b.getCharacter("F1").currentHP, 1000); eq(g2.e.getTriggers().filter(function (x) { return x.fired > 0; }).length, 0);
      act(g2, { type: "basic", targetId: "F2" }); eq(stacks(g2), 1); eq(stacks(g1), 4); eq(g1.e.getTriggers()[0].id, g2.e.getTriggers()[0].id, "same ids, different engines");
      var u = g1.s.dispose(); yes(u.ok); eq(g2.s.getTriggerIds().length, 4); act(g2, { type: "basic", targetId: "F2" }); eq(stacks(g2), 2, "disposing one session leaves the other intact");
    });
    t("15. Defeated characters cannot act and their passives stay silent", function () {
      var g = go({ teams: teams([ach("AC1"), ach("AC2")], [foe("F1")]), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 3); } });
      var d = g.e.dealDamage({ sourceId: "F1", targetId: "AC1", amount: 99999 }); yes(d.ok, d.error); eq(g.b.getCharacter("AC1").defeated, true);
      eq(stacks(g, "AC1"), 3, "the lethal hit must not feed a fallen owner");
      var s = g.e.startTurn(); eq(s.actorId, "AC2", "the defeated unit is not scheduled");
      var s0 = snap(g.b); var r = g.e.executeAction({ type: "basic", actorId: "AC1", targetId: "F1" }); yes(has(r, "ACTOR_DEFEATED")); eq(snap(g.b), s0);
      yes(g.e.executeAction({ type: "basic", targetId: "F1" }).ok); eq(stacks(g, "AC1"), 3); eq(stacks(g, "AC2"), 1);
    });
    t("16. Invalid actions are rejected without changing state", function () {
      var g = go({ teams: teams([ach("AC1"), ach("AC2")], [foe("F1")]) }); g.e.startTurn();
      function rej(code, action, label) { var s0 = snap(g.b), r = g.e.executeAction(action); yes(has(r, code), (label || code) + " → " + cut(r.errors && r.errors[0])); eq(snap(g.b), s0, label + ": state must be byte-identical"); }
      rej("FRIENDLY_FIRE", { type: "basic", targetId: "AC2" }, "attack an ally"); rej("MISSING_TARGET", { type: "skill" }, "no target"); rej("UNKNOWN_TARGET", { type: "basic", targetId: "ghost" }, "unknown target");
      rej("UNKNOWN_SKILL", { type: "skill", skillId: "acheron.nope", targetId: "F1" }, "unknown skill"); rej("SKILL_TYPE_MISMATCH", { type: "basic", skillId: "acheron.skill", targetId: "F1" }, "wrong skill type");
      rej("BAD_ACTION_TYPE", { type: "passive" }, "passives cannot be used"); rej("TARGET_NOT_ALLOWED", { type: "ultimate", targetId: "F1" }, "ultimate takes no target");
      rej("INSUFFICIENT_UNIQUE_RESOURCE", { type: "ultimate" }, "ultimate without stacks"); rej("NOT_CURRENT_ACTOR", { type: "basic", actorId: "AC2", targetId: "F1" }, "wrong actor");
      g.b.setResource("AC1", "sp", 0); rej("INSUFFICIENT_SP", { type: "skill", targetId: "F1" }, "skill without SP");
      eq(stacks(g, "AC1"), 0); eq(stacks(g, "AC2"), 0);
    });

    /* ---------- 4. loops, duplicates, cleanup ---------- */
    t("17. No duplicate passive triggers (attach is idempotent; ids are unique)", function () {
      var g = go(); var again = CS.attach(g.e, g.b, { characterDB: db }); yes(again.ok && again.alreadyAttached === true && again.session === g.s, "same session");
      eq(g.e.getTriggers().length, 4); eq(g.e.getAbilityGates().length, 1); eq(CS.getSession(g.e), g.s);
      var ids = g.e.getTriggers().map(function (x) { return x.id; }); eq(ids.filter(function (x, i) { return ids.indexOf(x) !== i; }).length, 0);
      act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 1, "one attack = one stack, not two");
      yes(has(g.e.on("AFTER_ATTACK", function () {}, { id: ids[0] }), "DUPLICATE_HANDLER")); yes(has(g.e.registerAbilityGate({ id: "skgate.0", check: function () { return null; } }), "DUPLICATE_GATE"));
      var other = go(); yes(has(CS.attach(g.e, other.b, { characterDB: db }), "ENGINE_ALREADY_BOUND"), "an engine serves one battle");
      var d = g.s.dispose(); eq(d.removedTriggers, 4); eq(d.removedGates, 1); eq(g.e.getTriggers().length, 0); eq(g.e.getAbilityGates().length, 0); eq(CS.getSession(g.e), null);
      var re = CS.attach(g.e, g.b, { characterDB: db }); yes(re.ok && !re.alreadyAttached); eq(g.e.getTriggers().length, 4, "re-attach after cleanup: still exactly 4"); eq(g.b.getCharacter("AC1").uniqueState.stacks.values.stacks, 1, "re-attach keeps existing stacks");
    });
    t("18. No infinite trigger loops (ping-pong passives are bounded)", function () {
      var reg = CS.createRegistries();
      yes(reg.actions.register("thorns_hit", { validate: function () { return []; }, run: function (ctx) { var src = ctx.event.sourceId; if (src) ctx.engine.dealDamage({ sourceId: ctx.ownerId, targetId: src, amount: 1, label: "thorns" }); } }).ok);
      var trig = { id: "thorns", event: "AFTER_RECEIVE_DAMAGE", relation: "self", actions: [{ type: "thorns_hit" }] };
      var d2 = makeDb([passiveChar("t.thorn1", trig), passiveChar("t.thorn2", trig)]);
      var g = go({ db: d2, registries: reg, teams: teams([foe("T1", "t.thorn1")], [foe("T2", "t.thorn2")]) });
      eq(g.s.getTriggerIds().length, 2); var r = act(g, { type: "basic", targetId: "T2" }); yes(r.ok, r.error);
      yes(g.b.getLog().length < 80, "log stays small: " + g.b.getLog().length); yes(logsOf(g.b, "TRIGGER_SUPPRESSED").length >= 1, "the recursion guard must have stepped in");
      yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors)); eq(g.b.getStatus(), "in_progress");
      var real = go(); act(real, { type: "basic", targetId: "F1" }); eq(logsOf(real.b, "TRIGGER_SUPPRESSED").length, 0, "Acheron's own passive never needs the guard");
    });
    t("19. Bad character data is rejected as a whole; nothing is half-installed", function () {
      var bad = dummy("t.bad", 100, 1000, { skills: STD.concat([{ id: "p", name: "Bad", type: "passive", targetType: "none", effects: [], metadata: { triggers: [{ id: "x", event: "NOT_AN_EVENT", actions: [{ type: "unique_counter", mechanicId: "ghost", amount: 1 }, { type: "teleport" }] }] } }]) });
      var d3 = makeDb([bad]); var tm = teams([ach("AC1"), foe("B1", "t.bad")], [foe("F1")]);
      var r = BS.create({ mode: "test", characterDB: d3, teams: tm }); yes(r.ok, r.error); var s0 = snap(r.battle);
      var a = CS.attachEngine(r.battle, { rng: fixed(0.99) }, { characterDB: d3 }); yes(has(a, "INVALID_CHARACTER_DATA"), cut(a.errors && a.errors[0])); yes(a.errors.some(function (x) { return /NOT_AN_EVENT|event/.test(x.text); })); yes(a.errors.some(function (x) { return x.code === "UNSUPPORTED_ACTION"; }));
      eq(snap(r.battle), s0, "no unique state was written for the valid Acheron either");
      var eng = EN.attach(r.battle, { characterDB: d3, rng: fixed(0.99) }).engine; eq(eng.getTriggers().length, 0);
      var cond = dummy("t.cond", 100, 1000, { skills: [STD[0], Object.assign({}, STD[2], { conditions: [{ type: "moon_phase" }] })] });
      yes(has(CS.attachEngine(BS.create({ mode: "test", characterDB: makeDb([cond]), teams: teams([foe("C1", "t.cond")], [foe("F1")]) }).battle, {}, { characterDB: makeDb([cond]) }), "INVALID_CHARACTER_DATA"), "unknown skill conditions fail closed");
      var cfg = JSON.parse(JSON.stringify(shared.get("hsr.acheron"))); cfg.uniqueMechanics[0].config.maxStacks = 0; yes(!CS.validateDefinition(cfg).valid);
      cfg = JSON.parse(JSON.stringify(shared.get("hsr.acheron"))); cfg.skills[2].conditions[0].params.amount = 10; yes(CS.validateDefinition(cfg).errors.some(function (x) { return /could never be met/.test(x.text); }));
    });

    /* ---------- 5. snapshots, rng, engine extension ---------- */
    t("20. Snapshot and restore keep stacks (same battle, and a brand-new battle)", function () {
      var g = go(); act(g, { type: "skill", targetId: "F1" }); eq(stacks(g), 2); var s = JSON.parse(JSON.stringify(g.b.getSnapshot())); var sj = JSON.stringify(s);
      act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 3); yes(g.b.restoreSnapshot(s).ok); eq(stacks(g), 2, "rolled back"); eq(g.e.getTriggers().length, 4);
      act(g, { type: "basic", targetId: "F2" }); eq(stacks(g), 3, "handlers still work after a restore, exactly once");
      var r = BS.restore(JSON.parse(sj), { characterDB: db }); yes(r.ok, r.error); eq(r.battle.getCharacter("AC1").uniqueState.stacks.values.stacks, 2);
      var a = CS.attachEngine(r.battle, { rng: fixed(0.99) }, { characterDB: db }); yes(a.ok, a.error); eq(r.battle.getCharacter("AC1").uniqueState.stacks.values.stacks, 2, "attach must not overwrite restored stacks");
      var n = { b: r.battle, e: a.engine, s: a.session }; yes(act(n, { type: "basic", targetId: "F1" }).ok); eq(stacks(n), 3); eq(n.e.getTriggers().length, 4);
      yes(g.b.validate().valid && n.b.validate().valid);
      var full = go(); setStacks(full, 9); var fs = JSON.parse(JSON.stringify(full.b.getSnapshot())); var rr = BS.restore(fs, { characterDB: db }); var aa = CS.attachEngine(rr.battle, { rng: fixed(0.99) }, { characterDB: db });
      var nn = { b: rr.battle, e: aa.engine }; yes(act(nn, { type: "ultimate" }).ok, "a restored full-stack Acheron can use her Ultimate"); eq(stacks(nn), 0);
    });
    t("21. Seeded RNG stays deterministic (crits included)", function () {
      function play(seed) {
        var g = go({ rng: EN.createSeededRng(seed).rng, teams: teams([ach("AC1")], [foe("F1", "t.tank")]) }), out = [];
        for (var i = 0; i < 12; i++) { var s = g.e.startTurn(); yes(s.ok, s.error); var r = g.e.executeAction({ type: i % 2 ? "skill" : "basic", targetId: "F1" }); if (!r.ok) r = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(r.ok, r.error); out.push(r.hits[0].damage + (r.hits[0].isCrit ? "c" : "")); }
        return { dmg: out.join(","), stacks: stacks(g), log: JSON.stringify(g.b.getLog().map(function (x) { return [x.eventType, x.message]; })) };
      }
      var a = play(4242), b = play(4242), c = play(777); eq(a.dmg, b.dmg); eq(a.stacks, b.stacks); eq(a.log, b.log); yes(/c/.test(a.dmg + c.dmg), "the fixtures must include crits");
    });
    t("22. Engine ability-gate extension is safe and reusable", function () {
      var g = go({ teams: teams([foe("S1", "t.striker")], [foe("F1")]) }); eq(g.e.getAbilityGates().length, 0);
      yes(has(g.e.registerAbilityGate({ id: "g1" }), "BAD_OPTIONS")); yes(has(g.e.registerAbilityGate({ id: "g1", ownerId: "ghost", check: function () {} }), "UNKNOWN_OWNER")); yes(has(g.e.registerAbilityGate("x"), "BAD_OPTIONS"));
      yes(g.e.registerAbilityGate({ id: "g.deny", ownerId: "S1", check: function (c) { return c.actionType === "skill" ? { code: "TEST_DENIED", message: "no skills today" } : null; } }).ok);
      g.e.startTurn(); var s0 = snap(g.b); var r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(has(r, "TEST_DENIED")); eq(snap(g.b), s0);
      yes(g.e.unregisterAbilityGate("g.deny").ok); yes(has(g.e.unregisterAbilityGate("g.deny"), "UNKNOWN_GATE"));
      yes(g.e.registerAbilityGate({ id: "g.throw", check: function () { throw new Error("boom"); } }).ok); r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(has(r, "ABILITY_GATE_ERROR")); eq(snap(g.b), s0); g.e.unregisterAbilityGate("g.throw");
      yes(g.e.registerAbilityGate({ id: "g.rollback", commit: function (c) { c.battle.setResource(c.actorId, "hp", 1); throw new Error("late failure"); } }).ok);
      r = g.e.executeAction({ type: "skill", targetId: "F1" }); eq(r.ok, false); eq(r.rolledBack, true, "a failing commit rolls the whole action back"); eq(snap(g.b), s0); g.e.unregisterAbilityGate("g.rollback");
      r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(r.ok, r.error); eq(EN.version, "2D.1", "engine module version is unchanged");
    });
    t("23. Shared database, registries and Original Game data stay untouched", function () {
      var before = JSON.stringify(shared.getAll()), regBefore = CS.Actions.ids().join();
      var g = go({ rules: "standard" }); for (var i = 0; i < 4; i++) act(g, { type: i % 2 ? "skill" : "basic", targetId: "F1" }); g.s.dispose();
      eq(JSON.stringify(shared.getAll()), before, "shared database changed"); eq(CS.Actions.ids().join(), regBefore);
      yes(CS.Actions.has("unique_counter") && CS.Conditions.has("unique_counter_min") && CS.Behaviors.has("stacking_counter")); yes(Object.isFrozen(CS));
      yes(has(CS.Behaviors.register("stacking_counter", {}), "DUPLICATE_TYPE")); yes(has(CS.attach({}, {}), "BAD_ENGINE"));
    });
    t("24. All existing regression tests (2A + 2B + 2C + 2D = 117) still pass", function () {
      var all = (previous && previous()) || base.DevTests.runAll();
      var bad = []; ["phase2A", "phase2B", "phase2C", "phase2D"].forEach(function (k) { ((all[k] && all[k].results) || []).forEach(function (x) { if (!x.pass) bad.push(k + ": " + x.name + " — " + x.error); }); });
      eq(all.failed, 0, "regression failures: " + bad.join(" | "));
      eq(all.total, 117);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Step 3A diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAll3A() {
    var prev = base.DevTests.runAll(), c = runSkillTests(function () { return prev; });
    return { passed: prev.passed + c.passed, failed: prev.failed + c.failed, total: prev.total + c.total, phase2A: prev.phase2A, phase2B: prev.phase2B, phase2C: prev.phase2C, phase2D: prev.phase2D, phase3A: c };
  }

  /* ============================== 6. NAMESPACE EXPORT ============================== */
  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "3A.1";
  ns.CharacterSkills = CharacterSkills;
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runCharacterSkills: function () { return runSkillTests(null); }, runAll: runAll3A }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: earlier phases stay as they were */ }
})(window);
