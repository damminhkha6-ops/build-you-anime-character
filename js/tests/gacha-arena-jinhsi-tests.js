
/* =====================================================================================
   GACHA ARENA — PHASE 3D: JINHSI (fourth playable character) + reusable INCANDESCENCE / ENHANCED-ACTION mechanics
   -------------------------------------------------------------------------------------
   Jinhsi is plain data in the Character Database (see JINHSI_PLAYABLE). No second engine, no character name in the engine. The generic pieces added
   in this phase are registered in the CharacterSkills registries and live in this block:
     * trigger action  "unique_counter_from_attack"  stack gain from a COMPLETED attack (self or ally) with the safety rules below
     * trigger action  "unique_counter_reset"        empties a counter (used when the owner is defeated)
     * mechanic type   "enhanced_action"             an enhanced version of an ability that needs N stacks of a counter, consumes them (all or a fixed
                                                      number) and scales the attack's damage with the consumed amount
     * trigger action  "enhanced_action_cleanup"     removes the one-attack damage modifier again (after the attack, at turn end, on defeat)
   Stack-gain rules (unique_counter_from_attack):
     - one gain per COMPLETED attack action (AFTER_ATTACK), never per hit; failed / rejected actions are rolled back by the engine and never reach it
     - the attack must have dealt damage (> 0, so immune targets give nothing); a defeated owner or a defeated attacker never feeds the counter
     - elements can be filtered (excludeElements / elements), the owner's team only (the trigger relation decides: self / ally)
     - the same event can never pay twice: the key "<actionNumber>:<attacker>:<skill>" of the last paid event is stored in BattleState next to the counter
     - gains never deal damage and never queue events, so they cannot start a trigger loop
   Enhanced-action rules: the requirement is checked in an ability gate BEFORE anything is spent; the commit (inside the action's transaction) spends the
   stacks, applies the one-attack "damage dealt" modifier (+X% per consumed stack) and marks it pending; a second use while it is pending is refused; a failing
   action rolls everything back. Counters, pending flag and statistics live in BattleState uniqueState, so snapshot / restore keep working.
   Dev tests  : GachaArena.DevTests.runJinhsi()   Phase 3D tests
                GachaArena.DevTests.runAll()      2A + 2B + 2C + 2D + 3A + 3B + 3C + 3D
   Nothing runs at page load except registering this module. No UI, no animation, no DOM access.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CharacterSkills || !base.Summons || !base.DevTests || !base.DevTests.runJingYuan || base.DevTests.runJinhsi || base.Incandescence) return;
  var EN = base.BattleEngine, BS = base.BattleState, CS = base.CharacterSkills, hasOwn = Object.prototype.hasOwnProperty;

  /* ============================== 1. UTILITIES ============================== */
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
  var KEY_RE = /^[A-Za-z_][A-Za-z0-9_]{0,47}$/, EFFECT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.:\-]{0,63}$/;
  var MECH_COUNTER = "incandescence", MECH_ENHANCED = "epiphany", LAST_EVENT_KEY = "lastEvent";
  function mechOf(def, id) { var l = Array.isArray(def && def.uniqueMechanics) ? def.uniqueMechanics : []; for (var i = 0; i < l.length; i++) if (l[i] && l[i].id === id) return l[i]; return null; }
  function counterMech(m) { return !!m && m.type === "stacking_counter" && m.config && isInt(m.config.maxStacks) && m.config.maxStacks >= 1; }
  function enhMech(m) { return !!m && m.type === "enhanced_action" && m.config && isStr(m.config.skillId) && isStr(m.config.counterMechanicId); }
  function ckey(m, key) { return key != null ? key : (m && m.config && isStr(m.config.key) ? m.config.key : "stacks"); }
  function vals(character, mid) { var u = character && character.uniqueState && hasOwn.call(character.uniqueState, mid) ? character.uniqueState[mid] : null; return u && u.values ? u.values : {}; }
  function readNum(character, mid, key) { var v = vals(character, mid)[key]; return isNum(v) ? v : 0; }
  function setV(battle, id, mid, key, v) { var r = battle.setUniqueValue(id, mid, key, v); if (!r || r.ok !== true) throw new Error("could not update " + mid + "." + key + ": " + (r && r.error)); }
  function isAlive(c) { return !!c && c.alive === true && c.defeated !== true; }
  function sanitize(s) { return String(s).replace(/[^A-Za-z0-9_.:\-]/g, "_"); }
  function lc(list) { return list.map(function (x) { return String(x).toLowerCase(); }); }
  function strList(v) { return Array.isArray(v) && v.length > 0 && v.length <= 16 && v.every(isStr); }

  /* ============================== 2. TRIGGER ACTIONS ============================== */
  function counterActionCheck(a, def, extra) {
    var e = [], m = isStr(a.mechanicId) ? mechOf(def, a.mechanicId) : null;
    if (!m) e.push("action.mechanicId '" + String(a.mechanicId) + "' is not a unique mechanic of this character");
    else if (!counterMech(m)) e.push("mechanic '" + a.mechanicId + "' must be a stacking_counter with config.maxStacks (the counter needs a limit)");
    if (a.key != null && !(typeof a.key === "string" && KEY_RE.test(a.key))) e.push("action.key must match " + KEY_RE);
    if (extra) extra(e, m);
    return e;
  }
  var ACTIONS = {
    unique_counter_from_attack: {
      validate: function (a, def) {
        return counterActionCheck(a, def, function (e, m) {
          if (!isInt(a.amount) || a.amount < 1) e.push("action.amount must be an integer >= 1");
          else if (m && counterMech(m) && a.amount > m.config.maxStacks) e.push("action.amount (" + a.amount + ") exceeds the mechanic's maxStacks (" + m.config.maxStacks + ")");
          if (a.elements != null && !strList(a.elements)) e.push("action.elements must be a non-empty array of element names");
          if (a.excludeElements != null && !strList(a.excludeElements)) e.push("action.excludeElements must be a non-empty array of element names");
          if (a.requireDamage != null && typeof a.requireDamage !== "boolean") e.push("action.requireDamage must be true or false");
        });
      },
      run: function (ctx, a) {
        var battle = ctx.battle, owner = battle.getCharacter(ctx.ownerId), ev = ctx.event || {}, d = ev.data || {}, sid = ev.sourceId, src = sid ? battle.getCharacter(sid) : null;
        if (!isAlive(owner) || !isAlive(src) || src.teamId !== owner.teamId) return;                         /* defeated unit, unknown unit or an enemy: no gain */
        if (a.requireDamage !== false && !(isNum(d.damage) && d.damage > 0)) return;                          /* 0 damage (immunity, no hit): no gain */
        var el = null, sd = ctx.db && typeof ctx.db.get === "function" ? ctx.db.get(src.characterId) : null; if (sd && isStr(sd.element)) el = sd.element.toLowerCase();
        if (Array.isArray(a.elements) && !(el !== null && lc(a.elements).indexOf(el) !== -1)) return;
        if (Array.isArray(a.excludeElements) && el !== null && lc(a.excludeElements).indexOf(el) !== -1) return;
        var m = mechOf(ctx.def, a.mechanicId), key = ckey(m, a.key), max = m.config.maxStacks, info = battle.getInfo();
        var eventKey = info.actionNumber + ":" + sid + ":" + String(d.skillId);
        if (vals(owner, a.mechanicId)[LAST_EVENT_KEY] === eventKey) return;                                    /* the same event never pays twice */
        setV(battle, ctx.ownerId, a.mechanicId, LAST_EVENT_KEY, eventKey);
        var before = readNum(owner, a.mechanicId, key), r = battle.adjustUniqueCounter(ctx.ownerId, a.mechanicId, key, a.amount, { min: 0, max: max });
        if (!r || r.ok !== true) throw new Error(a.mechanicId + " update rejected: " + (r && r.error));
        var delta = r.value - before; if (delta === 0) return;                                                /* already full: nothing to log */
        ctx.emit("UNIQUE_RESOURCE_GAINED", ctx.ownerId, [ctx.ownerId], owner.characterName + " gained " + delta + " " + ((m.config && (m.config.label || m.config.resource)) || a.mechanicId) + " (" + r.value + "/" + max + ")",
          { mechanicId: a.mechanicId, key: key, resource: (m.config && m.config.resource) || null, amount: delta, requested: a.amount, before: before, after: r.value, max: max, event: ev.event || null, attackerId: sid, skillId: d.skillId === undefined ? null : d.skillId });
      }
    },
    unique_counter_reset: {
      validate: function (a, def) { return counterActionCheck(a, def, function (e) { if (a.reason != null && !isStr(a.reason)) e.push("action.reason must be a non-empty string"); }); },
      run: function (ctx, a) {
        var battle = ctx.battle, owner = battle.getCharacter(ctx.ownerId); if (!owner) return;
        var m = mechOf(ctx.def, a.mechanicId), key = ckey(m, a.key), before = readNum(owner, a.mechanicId, key);
        setV(battle, ctx.ownerId, a.mechanicId, key, 0); setV(battle, ctx.ownerId, a.mechanicId, LAST_EVENT_KEY, "");
        if (before > 0) ctx.emit("UNIQUE_RESOURCE_SPENT", ctx.ownerId, [ctx.ownerId], owner.characterName + " lost " + before + " " + ((m.config && (m.config.label || m.config.resource)) || a.mechanicId) + " (" + (a.reason || "reset") + ")",
          { mechanicId: a.mechanicId, key: key, resource: (m.config && m.config.resource) || null, amount: -before, before: before, after: 0, max: m.config.maxStacks, reason: a.reason || "reset" });
      }
    },
    enhanced_action_cleanup: {
      validate: function (a, def) { var m = isStr(a.mechanicId) ? mechOf(def, a.mechanicId) : null; return enhMech(m) ? [] : ["action.mechanicId '" + String(a.mechanicId) + "' is not an enhanced_action mechanic of this character"]; },
      run: function (ctx, a) { cleanup(ctx.engine, ctx.battle, ctx.ownerId, a.mechanicId); }
    }
  };
  /* Removes the one-attack modifier of an enhanced action (idempotent). */
  function cleanup(engine, battle, ownerId, mid) {
    var c = battle.getCharacter(ownerId); if (!c) return;
    if (isAlive(c)) (battle.getEffects(ownerId) || []).forEach(function (e) {
      var md = e.metadata; if (md && typeof md === "object" && md.enhancedMechanicId === mid) { var r = engine.removeEffect(e.effectInstanceId); if (!r || r.ok !== true) throw new Error("could not remove the enhanced-action modifier: " + (r && r.error)); }
    });
    if (readNum(battle.getCharacter(ownerId), mid, "pending") !== 0) setV(battle, ownerId, mid, "pending", 0);
  }

  /* ============================== 3. MECHANIC BEHAVIOR: enhanced_action ============================== */
  var BEHAVIOR = {
    validateConfig: function (c, def) {
      if (c.placeholder === true && c.skillId == null) return [];                                            /* inert placeholder data */
      var e = [];
      var sk = isStr(c.skillId) ? (def.skills || []).filter(function (s) { return s.id === c.skillId; })[0] : null;
      if (!sk || sk.type === "passive" || sk.type === "unique") e.push("config.skillId must name an ability (basic / skill / ultimate) of this character");
      var cm = isStr(c.counterMechanicId) ? mechOf(def, c.counterMechanicId) : null;
      if (!counterMech(cm)) e.push("config.counterMechanicId must name a stacking_counter mechanic with maxStacks of this character");
      var max = counterMech(cm) ? cm.config.maxStacks : null;
      if (!isInt(c.minStacks) || c.minStacks < 1 || (max !== null && c.minStacks > max)) e.push("config.minStacks must be an integer from 1 to the counter's maxStacks" + (max !== null ? " (" + max + ")" : ""));
      if (c.consume != null && c.consume !== "all" && !(isInt(c.consume) && c.consume >= 1 && (!isInt(c.minStacks) || c.consume <= c.minStacks))) e.push("config.consume must be 'all' or an integer from 1 to minStacks");
      if (!isNum(c.damagePercentPerStack) || c.damagePercentPerStack <= 0 || c.damagePercentPerStack > 1000) e.push("config.damagePercentPerStack must be a number > 0 and <= 1000");
      if (!(typeof c.effectId === "string" && EFFECT_ID_RE.test(c.effectId))) e.push("config.effectId must match " + EFFECT_ID_RE);
      if (c.counterKey != null && !(typeof c.counterKey === "string" && KEY_RE.test(c.counterKey))) e.push("config.counterKey must match " + KEY_RE);
      if (c.key != null && !(typeof c.key === "string" && KEY_RE.test(c.key))) e.push("config.key must match " + KEY_RE);
      return e;
    },
    init: function (ctx) {
      if (!enhMech(ctx.mechanic)) return;
      var v = (ctx.instance.uniqueState[ctx.mechanicId] || { values: {} }).values, id = ctx.instance.instanceId;
      [["uses", 0], ["lastConsumed", 0], ["pending", 0], ["minStacks", ctx.mechanic.config.minStacks]].forEach(function (kv) { if (!isNum(v[kv[0]])) setV(ctx.battle, id, ctx.mechanicId, kv[0], kv[1]); }); /* restored values are never overwritten */
    },
    bind: function (ctx) {
      var m = ctx.mechanic; if (!enhMech(m)) return null;
      var cfg = m.config, cm = mechOf(ctx.def, cfg.counterMechanicId), ck = cfg.counterKey != null ? cfg.counterKey : ckey(cm, null), max = cm.config.maxStacks, label = (cm.config && (cm.config.label || cm.config.resource)) || cm.id;
      var gid = "enh." + sanitize(ctx.instance.instanceId) + "." + sanitize(m.id), engine = ctx.engine, emit = ctx.emit;
      var g = engine.registerAbilityGate({ id: gid, ownerId: ctx.instance.instanceId,
        check: function (gc) {
          if (gc.skill.id !== cfg.skillId) return null;
          var have = readNum(gc.battle.getCharacter(gc.actorId), cm.id, ck);
          if (have < cfg.minStacks) return { code: "INSUFFICIENT_UNIQUE_RESOURCE", field: "uniqueState." + cm.id + "." + ck, message: "'" + gc.skill.name + "' needs " + cfg.minStacks + " " + label + ", has " + have };
          if (readNum(gc.battle.getCharacter(gc.actorId), m.id, "pending") !== 0) return { code: "ENHANCED_ACTION_ACTIVE", field: "uniqueState." + m.id + ".pending", message: "'" + gc.skill.name + "' is already being executed" };
          return null;
        },
        commit: function (gc) {
          if (gc.skill.id !== cfg.skillId) return;
          var ch = gc.battle.getCharacter(gc.actorId), have = readNum(ch, cm.id, ck), n = cfg.consume === "all" || cfg.consume == null ? have : cfg.consume;
          if (have < cfg.minStacks || n < 1 || n > have) throw new Error("not enough " + label + " to execute " + gc.skill.name);
          var r = gc.battle.adjustUniqueCounter(gc.actorId, cm.id, ck, -n, { min: 0, max: max });
          if (!r || r.ok !== true) throw new Error("could not spend " + label + ": " + (r && r.error));
          emit("UNIQUE_RESOURCE_SPENT", gc.actorId, [gc.actorId], ch.characterName + " spent " + n + " " + label + " on " + gc.skill.name + " (" + r.value + "/" + max + ")",
            { mechanicId: cm.id, key: ck, resource: (cm.config && cm.config.resource) || null, amount: -n, before: have, after: r.value, skillId: gc.skill.id, enhancedMechanicId: m.id });
          var pct = n * cfg.damagePercentPerStack;
          var ar = engine.applyEffect({ kind: "damage_dealt", amount: pct, mode: "percent", duration: "permanent", targetId: gc.actorId, sourceId: gc.actorId, effectId: cfg.effectId, stackBehavior: "replace",
            metadata: { enhancedMechanicId: m.id, consumed: n } });
          if (!ar || ar.ok !== true || ar.applied !== true) throw new Error("could not apply the " + gc.skill.name + " damage modifier: " + (ar && ar.error || "not applied"));
          setV(gc.battle, gc.actorId, m.id, "pending", 1); setV(gc.battle, gc.actorId, m.id, "lastConsumed", n); setV(gc.battle, gc.actorId, m.id, "uses", readNum(gc.battle.getCharacter(gc.actorId), m.id, "uses") + 1);
          emit("ENHANCED_ACTION_EMPOWERED", gc.actorId, [gc.actorId], gc.skill.name + " consumed " + n + " " + label + ": damage +" + pct + "%", { mechanicId: m.id, skillId: gc.skill.id, consumed: n, damagePercent: pct, perStack: cfg.damagePercentPerStack });
        } });
      if (!g || g.ok !== true) throw new Error("could not register the enhanced-action gate '" + gid + "': " + (g && g.error));
      return function () { engine.unregisterAbilityGate(gid); };
    },
    triggers: function (m) {
      if (!enhMech(m)) return [];
      var act = [{ type: "enhanced_action_cleanup", mechanicId: m.id }];
      return [
        { id: "enh_after_" + m.id, event: "AFTER_ATTACK", relation: "self", priority: 100, filter: { skillId: [m.config.skillId] }, actions: act },
        { id: "enh_turn_" + m.id, event: "TURN_END", relation: "self", actions: act },
        { id: "enh_defeat_" + m.id, event: "AFTER_ALLY_DEFEAT", relation: "self", whileDefeated: true, actions: act }];
    }
  };
  function register(reg) {
    var out = [];
    Object.keys(ACTIONS).forEach(function (k) { if (!reg.actions.has(k)) { var r = reg.actions.register(k, ACTIONS[k]); if (!r.ok) throw new Error(r.error); out.push("action:" + k); } });
    if (!reg.behaviors.has("enhanced_action")) { var b = reg.behaviors.register("enhanced_action", BEHAVIOR); if (!b.ok) throw new Error(b.error); out.push("behavior:enhanced_action"); }
    return out;
  }
  register({ actions: CS.Actions, behaviors: CS.Behaviors });

  var Incandescence = Object.freeze({
    version: "3D.1", COUNTER_MECHANIC: MECH_COUNTER, ENHANCED_MECHANIC: MECH_ENHANCED, BEHAVIOR_TYPE: "enhanced_action", ACTION_TYPES: Object.freeze(Object.keys(ACTIONS)),
    /* Adds the generic actions / behavior to a registry set made by CharacterSkills.createRegistries() (the shared set already has them). */
    register: function (registries) { try { return { ok: true, added: register(registries) }; } catch (ex) { return { ok: false, error: String(ex && ex.message || ex) }; } },
    /* Read-only view of one character's Incandescence: { stacks, max, enhancedReady, minStacks, pending, lastConsumed, uses }. */
    describe: function (battle, instanceId) {
      var c = battle && typeof battle.getCharacter === "function" && typeof instanceId === "string" ? battle.getCharacter(instanceId) : null;
      if (!c) return { ok: false, error: "no character '" + String(instanceId) + "' in this battle" };
      if (!hasOwn.call(c.uniqueState, MECH_COUNTER)) return { ok: false, error: "this character has no Incandescence" };
      var v = vals(c, MECH_COUNTER), e = vals(c, MECH_ENHANCED), min = isNum(e.minStacks) ? e.minStacks : null;
      return { ok: true, instanceId: instanceId, stacks: isNum(v.stacks) ? v.stacks : 0, max: isNum(v.maxStacks) ? v.maxStacks : null, minStacks: min, enhancedReady: min !== null && isAlive(c) && (isNum(v.stacks) ? v.stacks : 0) >= min,
               pending: e.pending === 1, lastConsumed: isNum(e.lastConsumed) ? e.lastConsumed : 0, uses: isNum(e.uses) ? e.uses : 0 };
    }
  });

  /* ============================== 4. DEVELOPER TESTS (manual only) ==============================
     GachaArena.DevTests.runJinhsi()   (or .runAll() for 2A + 2B + 2C + 2D + 3A + 3B + 3C + 3D)
     Uses throw-away Character Databases and battles (the shipped definitions are COPIED into them). Never touches the DOM, network,
     Original Game or the shared database (a test checks that). Nothing runs at page load. */
  function runJinhsiTests(previous) {
    var results = [], shared = base.CharacterDB;
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function cut(v) { var x = JSON.stringify(v); return x && x.length > 220 ? x.slice(0, 220) + "…" : x; }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + cut(a) + ", wanted " + cut(b) + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function has(res, code) { return !!res && res.ok === false && res.errors.some(function (x) { return x.code === code; }); }
    function fixed(v) { return function () { return v; }; }
    function D(atk, mult, def) { return Math.round(atk * mult * 100 / (100 + def)); }
    function jc(v) { return JSON.parse(JSON.stringify(v)); }

    /* ---------- fixtures ---------- */
    var STD = [
      { id: "basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
      { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 1, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] },
      { id: "ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [{ id: "dmg", type: "damage", value: 3, target: "all_enemies" }] }];
    function dummy(id, spd, hp, extra) {
      return Object.assign({ id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "tank", rarity: 5, dataStatus: "placeholder", sourceNote: "Phase 3D test fixture",
        baseStats: { hp: hp || 100000, atk: 100, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: { start: 0, max: 100, ultCost: 100 }, skills: STD }, extra || {});
    }
    var dupDef = jc(shared.get("wuwa.jinhsi")); dupDef.id = "t.jin2"; dupDef.name = "jin2";               /* same kit + a duplicated gain trigger */
    var dupTrig = jc(dupDef.skills.filter(function (s) { return s.type === "passive"; })[0].metadata.triggers.filter(function (x) { return x.id === "ally_gain"; })[0]); dupTrig.id = "ally_gain_copy";
    dupDef.skills.filter(function (s) { return s.type === "passive"; })[0].metadata.triggers.push(dupTrig);
    function makeDb(extra) {
      var seed = [shared.get("hsr.acheron"), shared.get("hsr.firefly"), shared.get("hsr.jing-yuan"), shared.get("wuwa.jinhsi"), dummy("t.foe", 1), dummy("t.frail", 1, 1), dummy("t.wall", 1, 100000),
        dummy("t.phys", 200, 100000, { element: "physical" }), dummy("t.fastfoe", 400, 100000), dupDef].concat(extra || []);
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: seed });
      var rep = d.getReport(); if (rep.rejected.length) throw new Error("fixture rejected: " + JSON.stringify(rep.rejected[0]));
      return d;
    }
    var db = makeDb();
    function jh(id) { return { characterId: "wuwa.jinhsi", instanceId: id || "JH1" }; }
    function ach(id) { return { characterId: "hsr.acheron", instanceId: id || "AC1" }; }
    function ff(id) { return { characterId: "hsr.firefly", instanceId: id || "FF1" }; }
    function jy(id) { return { characterId: "hsr.jing-yuan", instanceId: id || "JY1" }; }
    function foe(id, cid) { return { characterId: cid || "t.foe", instanceId: id }; }
    function foes(n, cid) { var o = []; for (var i = 1; i <= n; i++) o.push(foe("F" + i, cid)); return o; }
    function teams(a, b) { return [{ teamId: "A", teamName: "Team A", characters: a }, { teamId: "B", teamName: "Team B", characters: b }]; }
    function go(o) {
      o = o || {}; var d = o.db || db;
      var r = BS.create({ mode: "test", characterDB: d, teams: o.teams || teams([jh()], foes(3)) }); yes(r.ok, r.error);
      if (o.prep) o.prep(r.battle);
      var a = CS.attachEngine(r.battle, { rng: o.rng || fixed(0.99), resourceRules: o.rules }, { characterDB: d });
      yes(a.ok, a.error);
      if (o.noStart) return { b: r.battle, e: a.engine, s: a.session };
      var s = a.engine.start(); yes(s.ok, s.error);
      return { b: r.battle, e: a.engine, s: a.session };
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function C(g, id) { return g.b.getCharacter(id || "JH1"); }
    function stacks(g, id) { return C(g, id).uniqueState.incandescence.values.stacks; }
    function setStacks(g, n, id) { yes(g.b.setUniqueValue(id || "JH1", "incandescence", "stacks", n).ok); }
    function ev(g, id) { return C(g, id).uniqueState.epiphany.values; }
    function turn(g) { var s = g.e.startTurn(); yes(s.ok, s.error); return s; }
    function act(g, a) { var r = g.e.executeAction(a); yes(r.ok, r.error); return r; }
    function logs(g, ty) { return g.b.getLog({ eventType: ty }); }
    function setSP(g, n, id) { yes(g.b.setResource(id || "JH1", "sp", n).ok); }
    function setE(g, n, id) { yes(g.b.setResource(id || "JH1", "energy", n).ok); }
    function until(g, id, tid) {
      for (var i = 0; i < 80; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error); if (s.battleFinished) throw new Error("battle finished while waiting for " + id); if (s.actorId === id) return s;
        var me = g.b.getCharacter(s.actorId), r = g.e.executeAction({ type: "basic", targetId: me.teamId === "A" ? (tid || "F1") : "JH1" }); yes(r.ok, r.error);
      }
      throw new Error("actor " + id + " never came up");
    }
    function effectIds(g, id) { return (g.b.getEffects(id || "JH1") || []).map(function (e) { return e.effectId; }); }
    function enhPct(n) { return Math.round(235 * 2.0 * 100 / 200 * (1 + (25 * n) / 100)); }
    function acStacks(g, id) { return g.b.getCharacter(id || "AC1").uniqueState.stacks.values.stacks; }
    function gained(g, id) { return logs(g, "UNIQUE_RESOURCE_GAINED").filter(function (l) { return l.targetInstanceIds[0] === (id || "JH1"); }); }

    /* ---------- 1. data ---------- */
    t("1. Jinhsi's database entry is a complete playable kit (no placeholder)", function () {
      var j = shared.get("wuwa.jinhsi"); yes(j, "Jinhsi missing"); eq(j.name, "Jinhsi"); eq(j.element, "spectro"); eq(j.gameId, "wuwa"); eq(j.rarity, 5); eq(j.id, "wuwa.jinhsi");
      yes(j.dataStatus !== "placeholder", "dataStatus must no longer be placeholder");
      eq(j.baseStats.hp, 1100); eq(j.baseStats.atk, 235); eq(j.baseStats.def, 85); eq(j.baseStats.spd, 103); eq(j.baseStats.critRate, 25); eq(j.baseStats.critDmg, 90); eq(j.energy.max, 125); eq(j.energy.ultCost, 125);
      var by = {}; j.skills.forEach(function (s) { by[s.id] = s; yes(isStr(s.name) && isStr(s.description) && s.description.length > 30, s.id + " needs a real description"); });
      eq(j.skills.length, 6); eq(by["jinhsi.basic"].type, "basic"); eq(by["jinhsi.skill"].type, "skill"); eq(by["jinhsi.skill_enhanced"].type, "skill"); eq(by["jinhsi.ult"].type, "ultimate"); eq(by["jinhsi.passive"].type, "passive"); eq(by["jinhsi.mech"].type, "unique");
      eq(by["jinhsi.basic"].targetType, "single_enemy"); eq(by["jinhsi.skill"].targetType, "single_enemy"); eq(by["jinhsi.skill_enhanced"].targetType, "single_enemy"); eq(by["jinhsi.ult"].targetType, "all_enemies");
      eq(by["jinhsi.basic"].spCost, 0); eq(by["jinhsi.skill"].spCost, 1); eq(by["jinhsi.skill_enhanced"].spCost, 1); eq(by["jinhsi.ult"].energyCost, 125); eq(by["jinhsi.ult"].spCost, 0);
      var js = JSON.stringify([j.skills, j.uniqueMechanics, j.baseStats, j.energy]); yes(js.indexOf("placeholder") === -1 && js.indexOf("null") === -1, "no placeholder flags or null values may remain");
      yes(CS.validateDefinition(j).valid, JSON.stringify(CS.validateDefinition(j).errors)); eq(shared.count(), 10); yes(shared.getReport().rejected.length === 0, "seed must load without rejections");
    });
    function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
    t("2. Every number of the kit lives in character data (stack limit, requirement, scaling, gains)", function () {
      var j = shared.get("wuwa.jinhsi"), m = j.uniqueMechanics, inc = m[0].config, enh = m[1].config, by = {}; j.skills.forEach(function (s) { by[s.id] = s; });
      eq(m.length, 2); eq(m[0].id, "incandescence"); eq(m[0].type, "stacking_counter"); eq(inc.maxStacks, 6); eq(inc.resource, "incandescence"); eq(m[1].type, "enhanced_action");
      eq(enh.skillId, "jinhsi.skill_enhanced"); eq(enh.minStacks, 3); eq(enh.consume, "all"); eq(enh.damagePercentPerStack, 25); eq(by["jinhsi.skill_enhanced"].conditions[0].params.amount, enh.minStacks);
      eq(by["jinhsi.basic"].effects[0].value, 1.0); eq(by["jinhsi.skill"].effects[0].value, 1.7); eq(by["jinhsi.skill_enhanced"].effects[0].value, 2.0); eq(by["jinhsi.ult"].effects[0].value, 2.2);
      var tr = by["jinhsi.passive"].metadata.triggers, amt = {}; tr.forEach(function (x) { amt[x.id] = x.actions[0].amount; });
      eq(tr.length, 5); eq(amt.basic_gain, 1); eq(amt.skill_gain, 2); eq(amt.ult_gain, 3); eq(amt.ally_gain, 1); eq(tr[3].relation, "ally");
      eq(by["jinhsi.skill_enhanced"].metadata, undefined, "the enhanced skill's cost is declared by the mechanic, not hard-coded");
    });
    t("3. The reusable pieces are registered (actions, behavior, module) and their data is validated", function () {
      yes(Object.isFrozen(Incandescence) && Object.isFrozen(base.Incandescence || Incandescence), "frozen module");
      yes(CS.Actions.has("unique_counter_from_attack") && CS.Actions.has("unique_counter_reset") && CS.Actions.has("enhanced_action_cleanup") && CS.Behaviors.has("enhanced_action"), "registered");
      yes(Incandescence.ACTION_TYPES.length === 3 && Incandescence.BEHAVIOR_TYPE === "enhanced_action", "module constants");
      var regs = CS.createRegistries(); yes(!regs.actions.has("unique_counter_from_attack")); var r = Incandescence.register(regs); yes(r.ok && r.added.length === 4, cut(r)); yes(regs.actions.has("unique_counter_from_attack") && regs.behaviors.has("enhanced_action"));
      yes(Incandescence.register(regs).added.length === 0, "registering twice adds nothing"); eq(EN.version, "2D.1", "engine module version is unchanged");
      var g = go({ registries: undefined }); eq(g.e.getAbilityGates().length, 2, "one gate for the enhanced skill's requirement + one for the generic requirement check");
    });

    /* ---------- 2. abilities ---------- */
    t("4. Basic Attack — single-target Spectro damage through the normal pipeline, +1 Incandescence, no SP", function () {
      var g = go({ rules: "standard" }); turn(g); eq(C(g).currentSP, 2);
      var r = act(g, { type: "basic", targetId: "F2" }); eq(r.hits.length, 1); eq(r.hits[0].targetId, "F2"); eq(r.hits[0].damage, D(235, 1.0, 100)); eq(r.multiplierSource, "skill_data"); eq(r.costs.sp, 0);
      eq(C(g).currentSP, 3, "standard rules: Basic Attack restores 1 SP"); eq(C(g).currentEnergy, 20); eq(stacks(g), 1); eq(g.b.getCharacter("F2").currentHP, 100000 - D(235, 1.0, 100)); eq(g.b.getCharacter("F1").currentHP, 100000);
      eq(gained(g).length, 1, "exactly one gain event"); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("5. Normal Resonance Skill (Crescent Divinity) — 1 SP, 170% ATK, +2 Incandescence", function () {
      var g = go({ rules: "standard" }); turn(g); var r = act(g, { type: "skill", targetId: "F1" });
      eq(r.skillId, "jinhsi.skill", "below 3 stacks the normal skill is used"); eq(r.hits[0].damage, D(235, 1.7, 100)); eq(r.costs.sp, 1); eq(C(g).currentSP, 1); eq(C(g).currentEnergy, 30); eq(stacks(g), 2);
      eq(gained(g)[0].data.amount, 2); eq(gained(g)[0].data.skillId, "jinhsi.skill"); eq(ev(g).uses, 0, "the enhanced skill was not used");
    });
    t("6. Enhanced Resonance Skill — automatically replaces the Skill at 3+ stacks, 1 SP, consumes ALL stacks", function () {
      var g = go({ rules: "standard" }); setStacks(g, 4); turn(g); var st = g.s.getAbilityStatus("JH1").abilities.filter(function (a) { return a.skillId === "jinhsi.skill_enhanced"; })[0]; eq(st.uniqueRequirementsMet, true);
      var r = act(g, { type: "skill", targetId: "F1" }); eq(r.skillId, "jinhsi.skill_enhanced"); eq(r.skillName, "Illuminous Epiphany"); eq(r.costs.sp, 1); eq(C(g).currentSP, 1); eq(stacks(g), 0, "all 4 consumed");
      eq(r.hits[0].damage, enhPct(4)); eq(C(g).currentEnergy, 30, "Energy from the existing rules"); eq(ev(g).uses, 1); eq(ev(g).lastConsumed, 4); eq(ev(g).pending, 0);
      var sp = logs(g, "UNIQUE_RESOURCE_SPENT"); eq(sp.length, 1); eq(sp[0].data.amount, -4); eq(logs(g, "ENHANCED_ACTION_EMPOWERED").length, 1); eq(gained(g).length, 0, "the enhanced skill gives no stacks itself");
    });
    t("7. Enhanced damage scales with the consumed stacks (3 to 6) through the existing damage calculation", function () {
      var seen = [];
      [3, 4, 5, 6].forEach(function (n) {
        var g = go(); setStacks(g, n); turn(g); var r = act(g, { type: "skill", targetId: "F1" }); eq(r.skillId, "jinhsi.skill_enhanced");
        eq(r.hits[0].damage, enhPct(n), n + " stacks"); eq(r.multiplier, 2.0, "the data multiplier is unchanged; the stacks act as a damage-dealt modifier"); seen.push(r.hits[0].damage);
        eq(g.b.getCharacter("F1").currentHP, 100000 - enhPct(n));
      });
      eq(seen.join(), [411, 470, 529, 588].join(), "x1.75 / x2.0 / x2.25 / x2.5 of 235"); yes(seen[0] < seen[1] && seen[1] < seen[2] && seen[2] < seen[3], "strictly increasing");
    });
    t("8. Enhanced skill is refused without enough stacks (explicit skill id) and leaves the state byte-identical", function () {
      var g = go(); setStacks(g, 2); turn(g); var s0 = snap(g.b);
      var r = g.e.executeAction({ type: "skill", skillId: "jinhsi.skill_enhanced", targetId: "F1" }); yes(has(r, "INSUFFICIENT_UNIQUE_RESOURCE"), cut(r.errors && r.errors[0])); yes(/needs 3 Incandescence, has 2/.test(r.error), r.error); eq(snap(g.b), s0);
      var g2 = go(); turn(g2); s0 = snap(g2.b); r = g2.e.executeAction({ type: "skill", skillId: "jinhsi.skill_enhanced", targetId: "F1" }); yes(has(r, "INSUFFICIENT_UNIQUE_RESOURCE")); eq(snap(g2.b), s0);
      setStacks(g, 3); r = act(g, { type: "skill", skillId: "jinhsi.skill_enhanced", targetId: "F1" }); eq(r.skillId, "jinhsi.skill_enhanced");
    });
    t("9. The normal Skill stays available at 3+ stacks when chosen explicitly (stacks are kept)", function () {
      var g = go(); setStacks(g, 3); turn(g); var r = act(g, { type: "skill", skillId: "jinhsi.skill", targetId: "F1" }); eq(r.skillId, "jinhsi.skill"); eq(stacks(g), 5, "3 + 2"); eq(r.hits[0].damage, D(235, 1.7, 100));
    });
    t("10. Enhanced skill needs SP (existing SP rules) — rejected without SP, stacks untouched", function () {
      var g = go(); setStacks(g, 5); turn(g); setSP(g, 0); var s0 = snap(g.b), r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(has(r, "INSUFFICIENT_SP"), cut(r.errors && r.errors[0])); eq(snap(g.b), s0); eq(stacks(g), 5);
      setSP(g, 1); r = act(g, { type: "skill", targetId: "F1" }); eq(r.costs.sp, 1); eq(C(g).currentSP, 0); eq(stacks(g), 0);
    });
    t("11. The damage modifier lives for ONE attack only — removed afterwards, the next Skill is a normal Skill", function () {
      var g = go({ rules: "standard" }); setStacks(g, 3); turn(g); eq(effectIds(g).length, 0); act(g, { type: "skill", targetId: "F1" });
      eq(effectIds(g).indexOf("jinhsi_epiphany_power"), -1, "modifier removed after the attack"); eq(ev(g).pending, 0); eq(logs(g, "EFFECT_REMOVED").length, 1);
      turn(g); var r = act(g, { type: "skill", targetId: "F2" }); eq(r.skillId, "jinhsi.skill"); eq(r.hits[0].damage, D(235, 1.7, 100), "no leftover bonus"); eq(stacks(g), 2);
    });
    t("12. Enhanced skill kills its target — consumption, defeat and cleanup stay consistent", function () {
      var g = go({ prep: function (b) { b.setResource("F1", "hp", 100); } }); setStacks(g, 6); turn(g); var r = act(g, { type: "skill", targetId: "F1" });
      eq(r.defeated.length, 1); eq(r.hits[0].overkill, enhPct(6) - 100); eq(stacks(g), 0); eq(g.b.getCharacter("F1").defeated, true); eq(effectIds(g).length, 0); eq(ev(g).pending, 0); eq(g.b.getStatus(), "in_progress", "two enemies remain");
      yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("13. No double execution — one action per turn, stacks are spent exactly once, a pending marker blocks reuse", function () {
      var g = go(); setStacks(g, 6); turn(g); var r1 = act(g, { type: "skill", targetId: "F1" }); eq(stacks(g), 0); var s0 = snap(g.b);
      var r2 = g.e.executeAction({ type: "skill", targetId: "F1" }); eq(r2.ok, false, "second action in the same turn is refused"); eq(snap(g.b), s0); eq(ev(g).uses, 1); eq(g.b.getCharacter("F1").currentHP, 100000 - r1.hits[0].damage);
      var h = go(); setStacks(h, 6); turn(h); yes(h.b.setUniqueValue("JH1", "epiphany", "pending", 1).ok); s0 = snap(h.b);
      r2 = h.e.executeAction({ type: "skill", skillId: "jinhsi.skill_enhanced", targetId: "F1" }); yes(has(r2, "ENHANCED_ACTION_ACTIVE"), cut(r2.errors && r2.errors[0])); eq(snap(h.b), s0, "refused before anything is spent");
    });
    t("14. Targeting and action validation for the whole kit (state is never changed by a rejected action)", function () {
      var g = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); until(g, "JH1"); setStacks(g, 6); var s0 = snap(g.b);
      function rej(code, a, label) { var r = g.e.executeAction(a); yes(has(r, code), label + " → " + cut(r.errors && r.errors[0])); eq(snap(g.b), s0, label + ": state must be byte-identical"); }
      rej("FRIENDLY_FIRE", { type: "basic", targetId: "AC1" }, "attack an ally"); rej("FRIENDLY_FIRE", { type: "skill", targetId: "JH1" }, "enhanced skill on herself"); rej("MISSING_TARGET", { type: "skill" }, "no target");
      rej("UNKNOWN_TARGET", { type: "basic", targetId: "ghost" }, "unknown target"); rej("TARGET_NOT_ALLOWED", { type: "ultimate", targetId: "F1" }, "ultimate takes no target"); rej("UNKNOWN_SKILL", { type: "skill", skillId: "jinhsi.nope", targetId: "F1" }, "unknown skill");
      rej("SKILL_TYPE_MISMATCH", { type: "basic", skillId: "jinhsi.skill_enhanced", targetId: "F1" }, "wrong skill type"); rej("BAD_ACTION_TYPE", { type: "passive" }, "passives cannot be used"); rej("NOT_CURRENT_ACTOR", { type: "basic", actorId: "AC1", targetId: "F1" }, "wrong actor");
      rej("UNKNOWN_SKILL", { type: "basic", skillId: "hsr.acheron.basic", targetId: "F1" }, "another character's skill");
      eq(stacks(g), 6);
    });
    t("15. Defeated enemies are never valid targets and never pay anything", function () {
      var g = go(); setStacks(g, 4); var d = g.e.dealDamage({ sourceId: "JH1", targetId: "F1", amount: 999999 }); yes(d.ok, d.error); eq(g.b.getCharacter("F1").defeated, true);
      turn(g); var s0 = snap(g.b), r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(has(r, "TARGET_DEFEATED"), cut(r.errors && r.errors[0])); eq(snap(g.b), s0); eq(stacks(g), 4, "stacks kept");
      r = act(g, { type: "skill", targetId: "F2" }); eq(r.skillId, "jinhsi.skill_enhanced"); eq(stacks(g), 0);
    });

    /* ---------- 3. Ultimate ---------- */
    t("16. Ultimate — 125 Energy, 220% ATK to all enemies, +3 Incandescence, +20% damage buff", function () {
      var g = go(); turn(g); setE(g, 125); var r = act(g, { type: "ultimate" }); eq(r.skillId, "jinhsi.ult"); eq(r.hits.length, 3); r.hits.forEach(function (h) { eq(h.damage, D(235, 2.2, 100)); });
      eq(r.costs.energy, 125); eq(r.costs.sp, 0); eq(C(g).currentEnergy, 0); eq(stacks(g), 3); eq(gained(g)[0].data.amount, 3); [1, 2, 3].forEach(function (i) { eq(g.b.getCharacter("F" + i).currentHP, 100000 - D(235, 2.2, 100)); });
      var buff = (g.b.getEffects("JH1") || []).filter(function (e) { return e.effectId === "jinhsi_radiance"; })[0]; yes(buff, "radiance buff"); eq(buff.remainingTurns, 2); eq(r.effectResults.filter(function (e) { return e.type === "buff"; }).length, 1);
    });
    t("17. Ultimate is not executed without enough Energy (state untouched, nothing spent)", function () {
      var g = go(); turn(g); setE(g, 124); var s0 = snap(g.b), r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_ENERGY"), cut(r.errors && r.errors[0])); eq(snap(g.b), s0); eq(stacks(g), 0);
      setE(g, 0); s0 = snap(g.b); r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_ENERGY")); eq(snap(g.b), s0); setStacks(g, 6); s0 = snap(g.b); r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_ENERGY"), "stacks never replace Energy"); eq(snap(g.b), s0);
    });
    t("18. Ultimate is not executed while incapacitated (stun / freeze / silence / ultimate lock); basic follows its own rules", function () {
      [["stun", "ACTOR_STUNNED"], ["freeze", "ACTOR_FROZEN"], ["silence", "ACTION_SILENCED"], ["ultimate_lock", "ULTIMATE_LOCKED"]].forEach(function (k) {
        var g = go(); turn(g); setE(g, 125); setStacks(g, 3); var a = g.e.applyEffect({ kind: k[0], targetId: "JH1", sourceId: "F1", duration: 2 }); yes(a.ok, a.error); var s0 = snap(g.b);
        var r = g.e.executeAction({ type: "ultimate" }); yes(has(r, k[1]), k[0] + " → " + cut(r.errors && r.errors[0])); eq(snap(g.b), s0, k[0] + ": nothing spent"); eq(C(g).currentEnergy, 125); eq(stacks(g), 3);
      });
      var s = go(); turn(s); s.e.applyEffect({ kind: "silence", targetId: "JH1", sourceId: "F1", duration: 2 }); setStacks(s, 4); var s1 = snap(s.b); yes(has(s.e.executeAction({ type: "skill", targetId: "F1" }), "ACTION_SILENCED"), "enhanced skill is silenced"); eq(snap(s.b), s1);
      var b = act(s, { type: "basic", targetId: "F1" }); eq(b.skillId, "jinhsi.basic"); eq(stacks(s), 5, "a silenced Jinhsi may still use her Basic Attack");
    });
    t("19. Ultimate causes no unintended turn advancement — timeline of everyone else is untouched", function () {
      var g = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); var s = until(g, "JH1"); setE(g, 125); var others = {};
      g.b.getTimeline().forEach(function (e) { if (e.characterInstanceId !== "JH1") others[e.characterInstanceId] = e.currentActionValue; });
      var r = act(g, { type: "ultimate" }); eq(r.extraTurn, false); eq(g.b.getInfo().currentActorId, null, "the action ends the turn, nothing else is granted");
      g.b.getTimeline().forEach(function (e) { if (e.characterInstanceId !== "JH1") eq(e.currentActionValue, others[e.characterInstanceId], e.characterInstanceId + " action value"); });
      eq(logs(g, "TIMELINE_ADVANCED").length + logs(g, "TIMELINE_DELAYED").length + logs(g, "EXTRA_ACTION_GRANTED").length, 0); eq(r.actionNumber, s.actionNumber ? s.actionNumber + 1 : r.actionNumber);
    });
    t("20. Ultimate that wins the battle — result is correct and no stack leaks after the end", function () {
      var g = go({ teams: teams([jh()], foes(2, "t.frail")) }); turn(g); setE(g, 125); var r = act(g, { type: "ultimate" }); eq(r.defeated.length, 2); eq(r.battleFinished, true); eq(g.b.getStatus(), "finished");
      eq(stacks(g), 3, "stacks of the attack itself are kept"); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });

    /* ---------- 4. Incandescence ---------- */
    t("21. Incandescence generation — own Basic +1, Skill +2, Ultimate +3, allied attacks +1", function () {
      var g = go({ rules: "standard" }); turn(g); act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 1); turn(g); act(g, { type: "skill", targetId: "F1" }); eq(stacks(g), 3, "enhanced is now ready");
      var a = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); var s = turn(a); eq(s.actorId, "AC1", "Acheron is faster"); act(a, { type: "basic", targetId: "F1" }); eq(stacks(a, "JH1"), 1, "an ally's attack feeds Jinhsi"); eq(acStacks(a), 1, "Acheron keeps her own counter");
      eq(gained(a, "JH1")[0].data.attackerId, "AC1");
    });
    t("22. One gain per attack — a multi-target ally attack never pays per hit", function () {
      var g = go({ teams: teams([jh("JH1"), jy("JY1")], foes(3)) }); until(g, "JY1"); var before = stacks(g); yes(g.b.setResource("JY1", "sp", 2).ok);
      var r = act(g, { type: "skill" }); eq(r.hits.length, 3, "Rifting Zenith hits all three enemies"); eq(stacks(g) - before, 1, "one stack for the whole attack");
      var n = gained(g).filter(function (l) { return l.data.attackerId === "JY1"; }); eq(n.length, 1);
    });
    t("23. Stack limit — 6 is the maximum, no overflow, only real gains are logged, never negative", function () {
      var g = go(); setStacks(g, 5); turn(g); var r = act(g, { type: "skill", skillId: "jinhsi.skill", targetId: "F1" }); yes(r.ok); eq(stacks(g), 6, "5 + 2 is clamped"); var l = gained(g); eq(l.length, 1); eq(l[0].data.amount, 1); eq(l[0].data.max, 6);
      turn(g); act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 6, "already full"); eq(gained(g).length, 1, "a gain that changes nothing is not logged");
      var u = g.b.adjustUniqueCounter("JH1", "incandescence", "stacks", -50, { min: 0 }); eq(u.value, 0); yes(g.b.validate().valid);
    });
    t("24. Stack consumption — the whole stack is spent, the counter can never go below 0", function () {
      [3, 6].forEach(function (n) { var g = go(); setStacks(g, n); turn(g); act(g, { type: "skill", targetId: "F1" }); eq(stacks(g), 0, n + " consumed"); eq(ev(g).lastConsumed, n); });
      var g = go(); setStacks(g, 3); turn(g); act(g, { type: "skill", targetId: "F1" }); turn(g); var s0 = snap(g.b); yes(has(g.e.executeAction({ type: "skill", skillId: "jinhsi.skill_enhanced", targetId: "F1" }), "INSUFFICIENT_UNIQUE_RESOURCE")); eq(snap(g.b), s0); eq(stacks(g), 0);
    });
    t("25. Invalid or cancelled attacks never generate stacks (rejected actions, rolled-back actions, 0 damage)", function () {
      var g = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); turn(g); var s0 = snap(g.b);
      yes(has(g.e.executeAction({ type: "basic", targetId: "JH1" }), "FRIENDLY_FIRE")); yes(has(g.e.executeAction({ type: "basic", targetId: "ghost" }), "UNKNOWN_TARGET")); eq(snap(g.b), s0); eq(stacks(g, "JH1"), 0);
      var r0 = g.e.registerAbilityGate({ id: "g.rollback", ownerId: "AC1", commit: function (c) { c.battle.setResource(c.actorId, "hp", 1); throw new Error("late failure"); } }); yes(r0.ok);
      var r = g.e.executeAction({ type: "basic", targetId: "F1" }); eq(r.ok, false); eq(r.rolledBack, true); eq(snap(g.b), s0, "a rolled-back attack leaves no stack behind"); eq(stacks(g, "JH1"), 0); g.e.unregisterAbilityGate("g.rollback");
      var z = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); yes(z.e.applyEffect({ kind: "damage_immunity", targetId: "F1", duration: "permanent" }).ok); turn(z); var ar = act(z, { type: "basic", targetId: "F1" }); eq(ar.hits[0].damage, 0); eq(stacks(z, "JH1"), 0, "an immune target means no damage, so no stack");
    });
    t("26. Physical allies do not feed Incandescence; the element filter comes from the allied character's data", function () {
      var g = go({ teams: teams([jh("JH1"), foe("PH1", "t.phys")], foes(2)) }); var s = turn(g); eq(s.actorId, "PH1"); var r = act(g, { type: "basic", targetId: "F1" }); yes(r.hits[0].damage > 0); eq(stacks(g), 0, "physical damage gives nothing");
      var h = go({ teams: teams([jh("JH1"), foe("FX1", "t.fastfoe")], foes(2)) }); turn(h); act(h, { type: "basic", targetId: "F1" }); eq(stacks(h), 1, "a non-physical ally (fire) does");
      var defn = jc(shared.get("wuwa.jinhsi")); var act0 = defn.skills.filter(function (x) { return x.type === "passive"; })[0].metadata.triggers[3].actions[0]; act0.elements = ["spectro"]; delete act0.excludeElements; yes(CS.validateDefinition(defn).valid, "an elements allow-list is valid data");
    });
    t("27. Defeated characters — a fallen Jinhsi loses her stacks, gains nothing and cannot act; fallen allies never feed her", function () {
      var g = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); setStacks(g, 4); var d = g.e.dealDamage({ sourceId: "F1", targetId: "JH1", amount: 99999 }); yes(d.ok, d.error); eq(C(g).defeated, true);
      eq(stacks(g), 0, "stacks are lost on defeat"); var l = logs(g, "UNIQUE_RESOURCE_SPENT"); eq(l.length, 1); eq(l[0].data.amount, -4); eq(l[0].data.reason, "defeated");
      var s = turn(g); eq(s.actorId, "AC1");
      var s0 = snap(g.b), r = g.e.executeAction({ type: "basic", actorId: "JH1", targetId: "F1" }); yes(has(r, "NOT_CURRENT_ACTOR") || has(r, "ACTOR_DEFEATED"), cut(r.errors && r.errors[0])); eq(snap(g.b), s0);
      act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 0, "a defeated Jinhsi gains nothing from allied attacks");
      var a = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); a.e.dealDamage({ sourceId: "F1", targetId: "AC1", amount: 99999 }); eq(stacks(a), 0, "a fallen ally gives nothing"); turn(a); act(a, { type: "basic", targetId: "F1" }); eq(stacks(a), 1);
    });
    t("28. Several Jinhsi instances keep fully independent state (stacks, gates, statistics)", function () {
      var g = go({ teams: teams([jh("JH1"), jh("JH2")], foes(2)) }); eq(g.e.getAbilityGates().length, 4); setStacks(g, 5, "JH2"); var s = turn(g); eq(s.actorId, "JH1");
      var r = act(g, { type: "skill", targetId: "F1" }); eq(r.skillId, "jinhsi.skill", "JH1 has no stacks of its own: JH2's 5 stacks cannot be used"); eq(stacks(g, "JH1"), 2); eq(stacks(g, "JH2"), 6, "5 + 1 from JH1's attack, clamped at 6");
      var s2 = turn(g); eq(s2.actorId, "JH2"); var r2 = act(g, { type: "skill", targetId: "F2" }); eq(r2.skillId, "jinhsi.skill_enhanced"); eq(stacks(g, "JH2"), 0); eq(stacks(g, "JH1"), 3, "2 + 1 from JH2's enhanced attack");
      eq(ev(g, "JH1").uses, 0); eq(ev(g, "JH2").uses, 1); eq(r2.hits[0].damage, enhPct(6)); eq(effectIds(g, "JH1").length, 0); eq(effectIds(g, "JH2").length, 0);
    });
    t("29. Independent battles share nothing", function () {
      var g1 = go(), g2 = go(); turn(g1); act(g1, { type: "skill", targetId: "F1" }); eq(stacks(g1), 2); eq(stacks(g2), 0); eq(g2.b.getCharacter("JH1").currentSP, 2); turn(g2); act(g2, { type: "basic", targetId: "F1" }); eq(stacks(g2), 1); eq(stacks(g1), 2);
      eq(g1.e.getTriggers()[0].id, g2.e.getTriggers()[0].id, "same ids, different engines"); g1.s.dispose(); turn(g2); act(g2, { type: "basic", targetId: "F1" }); eq(stacks(g2), 2, "disposing one session leaves the other intact");
    });

    /* ---------- 5. status effects ---------- */
    t("30. Status effects — ATK buffs, target vulnerability and crits all go through the normal pipeline", function () {
      var g = go(); yes(g.e.applyEffect({ kind: "atk", amount: 20, mode: "percent", targetId: "JH1", sourceId: "JH1", duration: 5 }).ok); turn(g); var r = act(g, { type: "basic", targetId: "F1" }); eq(r.hits[0].damage, D(282, 1.0, 100), "ATK 235 + 20% = 282");
      var v = go(); yes(v.e.applyEffect({ kind: "damage_received", amount: 20, targetId: "F1", sourceId: "JH1", duration: 5 }).ok); setStacks(v, 4); turn(v); r = act(v, { type: "skill", targetId: "F1" });
      eq(r.hits[0].damage, Math.round(235 * 2.0 * 100 / 200 * 2.0 * 1.2), "x2.0 from four stacks and x1.2 from the vulnerability"); eq(effectIds(v, "F1").indexOf("damage_received_up") !== -1, true);
      var c = go({ rng: fixed(0) }); setStacks(c, 3); turn(c); r = act(c, { type: "skill", targetId: "F1" }); eq(r.hits[0].isCrit, true); eq(r.hits[0].damage, Math.round(235 * 2.0 * 1.9 * 100 / 200 * 1.75), "crit 235 × 2 × (1 + 90%) with the +75% modifier");
    });
    t("31. The Ultimate buff lasts exactly 2 turns, refreshes instead of stacking, and expires cleanly", function () {
      var g = go(); turn(g); setE(g, 125); act(g, { type: "ultimate" }); var b = (g.b.getEffects("JH1") || []).filter(function (e) { return e.effectId === "jinhsi_radiance"; }); eq(b.length, 1); eq(b[0].remainingTurns, 2);
      turn(g); var r = act(g, { type: "basic", targetId: "F1" }); eq(r.hits[0].damage, Math.round(235 * 1.0 * 100 / 200 * 1.2), "+20% damage dealt"); eq((g.b.getEffects("JH1") || []).filter(function (e) { return e.effectId === "jinhsi_radiance"; })[0].remainingTurns, 1);
      turn(g); r = act(g, { type: "basic", targetId: "F1" }); eq(r.hits[0].damage, Math.round(235 * 100 / 200 * 1.2), "still active during the second turn"); eq(effectIds(g).indexOf("jinhsi_radiance"), -1, "expired after the second turn");
      var h = go(); turn(h); setE(h, 125); act(h, { type: "ultimate" }); turn(h); setE(h, 125); act(h, { type: "ultimate" }); eq(effectIds(h).filter(function (x) { return x === "jinhsi_radiance"; }).length, 1, "refresh, not stack");
    });
    t("32. Crowd control and shields on the target behave normally for the new attacks", function () {
      var g = go(); yes(g.b.setResource("F1", "shield", 300).ok); setStacks(g, 3); turn(g); var r = act(g, { type: "skill", targetId: "F1" }); eq(r.hits[0].shieldAbsorbed, 300); eq(r.hits[0].hpDamage, enhPct(3) - 300); eq(stacks(g), 0);
      var f = go(); turn(f); f.e.applyEffect({ kind: "stun", targetId: "JH1", sourceId: "F1", duration: 1 }); setStacks(f, 4); var s0 = snap(f.b); yes(has(f.e.executeAction({ type: "skill", targetId: "F1" }), "ACTOR_STUNNED")); eq(snap(f.b), s0, "a stunned Jinhsi spends nothing"); eq(stacks(f), 4);
    });

    /* ---------- 6. safety: duplicates and loops ---------- */
    t("33. No duplicate triggers — attach is idempotent and one event can never pay twice (even with a duplicated trigger)", function () {
      var g = go(); var again = CS.attach(g.e, g.b, { characterDB: db }); yes(again.ok && again.alreadyAttached === true && again.session === g.s, "same session"); eq(g.e.getTriggers().length, 8, "5 passive + 3 enhanced-action triggers"); eq(g.e.getAbilityGates().length, 2);
      var ids = g.e.getTriggers().map(function (x) { return x.id; }); eq(ids.filter(function (x, i) { return ids.indexOf(x) !== i; }).length, 0); turn(g); act(g, { type: "basic", targetId: "F1" }); eq(stacks(g), 1, "one attack = one stack");
      var d = go({ teams: teams([{ characterId: "t.jin2", instanceId: "J2" }, ach("AC1")], foes(2)) }); eq(d.e.getTriggers().filter(function (x) { return /ally_gain/.test(x.id); }).length, 2, "two gain triggers are registered for the same event");
      turn(d); act(d, { type: "basic", targetId: "F1" }); eq(stacks(d, "J2"), 1, "…but the event pays only once"); eq(gained(d, "J2").length, 1);
      var rm = g.s.dispose(); eq(rm.removedTriggers, 8); eq(rm.removedGates, 1, "the generic requirement gate"); eq(g.e.getAbilityGates().length, 0, "the enhanced-action gate is unbound as well"); eq(g.e.getTriggers().length, 0); var re = CS.attach(g.e, g.b, { characterDB: db }); yes(re.ok && !re.alreadyAttached); eq(g.e.getTriggers().length, 8, "re-attach: still exactly 8"); eq(stacks(g), 1, "re-attach keeps the stacks");
    });
    t("34. No infinite loops — four Jinhsi plus allies play 60 actions, no suppressed or failing trigger, all state stays valid", function () {
      var g = go({ rules: "standard", rng: EN.createSeededRng(99).rng, teams: teams([jh("J1"), jh("J2"), ach("AC1"), jy("JY1")], foes(3, "t.wall")) }); var acts = 0;
      for (var i = 0; i < 60; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error); if (s.battleFinished) break; var me = g.b.getCharacter(s.actorId); if (!s.actorId) continue;
        var act0 = me.teamId === "A" ? { type: (i % 3 === 0 ? "skill" : "basic"), targetId: "F" + (1 + i % 3) } : { type: "basic", targetId: "J" + (1 + i % 2) };
        var r = g.e.executeAction(act0); if (!r.ok) r = g.e.executeAction({ type: "basic", targetId: act0.targetId }); yes(r.ok, r.error); acts++;
        ["J1", "J2"].forEach(function (id) { var n = stacks(g, id); yes(n >= 0 && n <= 6, id + " stacks " + n); });
      }
      yes(acts >= 30, "enough actions were played: " + acts); eq(logs(g, "TRIGGER_SUPPRESSED").length, 0, "no recursion guard was needed"); eq(logs(g, "TRIGGER_ERROR").length, 0); yes(g.b.getLog().length < 4000, "log stays bounded: " + g.b.getLog().length);
      yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors)); yes(logs(g, "ENHANCED_ACTION_EMPOWERED").length >= 1, "the enhanced skill was used along the way");
    });
    t("35. Bad character data is rejected as a whole; nothing is half-installed", function () {
      var good = shared.get("wuwa.jinhsi");
      function bad(mut, code, label) { var d = jc(good); mut(d); var v = CS.validateDefinition(d); yes(!v.valid && v.errors.some(function (x) { return x.code === code; }), label + " → " + cut(v.errors)); }
      bad(function (d) { d.uniqueMechanics[1].config.minStacks = 7; }, "BAD_MECHANIC_CONFIG", "minStacks above the limit"); bad(function (d) { d.uniqueMechanics[1].config.skillId = "jinhsi.nope"; }, "BAD_MECHANIC_CONFIG", "unknown skill");
      bad(function (d) { d.uniqueMechanics[1].config.counterMechanicId = "ghost"; }, "BAD_MECHANIC_CONFIG", "unknown counter"); bad(function (d) { d.uniqueMechanics[1].config.damagePercentPerStack = 0; }, "BAD_MECHANIC_CONFIG", "no scaling");
      bad(function (d) { d.uniqueMechanics[1].config.consume = 4; }, "BAD_MECHANIC_CONFIG", "consume above minStacks"); bad(function (d) { d.uniqueMechanics[1].config.effectId = "bad id!"; }, "BAD_MECHANIC_CONFIG", "bad effect id");
      bad(function (d) { d.skills[4].metadata.triggers[0].actions[0].amount = 0; }, "BAD_ACTION", "zero gain"); bad(function (d) { d.skills[4].metadata.triggers[0].actions[0].amount = 7; }, "BAD_ACTION", "gain above the limit");
      bad(function (d) { d.skills[4].metadata.triggers[0].actions[0].excludeElements = []; }, "BAD_ACTION", "empty element list"); bad(function (d) { d.skills[4].metadata.triggers[4].actions[0].mechanicId = "ghost"; }, "BAD_ACTION", "reset of an unknown mechanic");
      bad(function (d) { d.uniqueMechanics[0].config.maxStacks = 0; }, "BAD_MECHANIC_CONFIG", "stacking counter without a limit");
      var broken = jc(good); broken.id = "t.broken"; broken.uniqueMechanics[1].config.minStacks = 9; var d2 = makeDb([broken]); var r = BS.create({ mode: "test", characterDB: d2, teams: teams([jh("JH1"), foe("B1", "t.broken")], foes(1)) }); yes(r.ok, r.error); var s0 = snap(r.battle);
      var a = CS.attachEngine(r.battle, { rng: fixed(0.99) }, { characterDB: d2 }); yes(has(a, "INVALID_CHARACTER_DATA"), cut(a.errors && a.errors[0])); eq(snap(r.battle), s0, "nothing was written for the valid Jinhsi either");
    });

    /* ---------- 7. compatibility ---------- */
    t("36. Acheron compatibility — her kit, Slashed Dream and Ultimate are unchanged next to Jinhsi", function () {
      var g = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)) }); var s = turn(g); eq(s.actorId, "AC1"); act(g, { type: "skill", targetId: "F1" }); eq(acStacks(g), 2, "Acheron's skill still gives her 2 Slashed Dream"); eq(stacks(g, "JH1"), 1, "and Jinhsi gains 1");
      turn(g); act(g, { type: "basic", targetId: "F1" }); eq(g.b.getCharacter("AC1").uniqueState.stacks.values.stacks, 2, "Jinhsi's attacks never feed Acheron");
      var u = go({ teams: teams([jh("JH1"), ach("AC1")], foes(2)), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); } }); turn(u); var r = act(u, { type: "ultimate" }); eq(r.hits.length, 2); eq(r.hits[0].damage, D(220, 3.4, 80), "−20% DEF debuff included");
      eq(u.b.getCharacter("AC1").uniqueState.stacks.values.stacks, 0); eq(stacks(u, "JH1"), 1, "one gain for Acheron's whole Ultimate"); eq(shared.get("hsr.acheron").baseStats.hp, 1150); eq(shared.get("hsr.acheron").skills.length, 5);
    });
    t("37. Firefly compatibility — HP cost, Complete Combustion and enhanced attacks work next to Jinhsi (one gain per attack)", function () {
      var g = go({ teams: teams([jh("JH1"), ff("FF1")], foes(3)), prep: function (b) { b.setCurrentStat("JH1", "spd", 1); } }); var s = turn(g); eq(s.actorId, "FF1"); var hp0 = C(g, "FF1").currentHP; var r = act(g, { type: "skill", targetId: "F1" });
      eq(C(g, "FF1").currentHP, hp0 - 400, "Firefly's Skill still burns 40% of her HP"); eq(stacks(g, "JH1"), 1); setE(g, 120, "FF1"); turn(g); var u = act(g, { type: "ultimate" }); eq(g.s.getState("FF1").state, "complete_combustion", "Complete Combustion entered");
      eq(stacks(g, "JH1"), 1, "her transformation deals no damage, so it is not an attack"); turn(g); setSP(g, 2, "FF1"); var e = act(g, { type: "skill", targetId: "F1" }); eq(e.skillId, "firefly.skill_enhanced"); eq(e.hits.length, 1, "the target is hit by the action"); eq(g.b.getLog({ eventType: "DAMAGE_DEALT" }).filter(function (l) { return l.data.label === "splash"; }).length, 2, "two splash hits");
      eq(stacks(g, "JH1"), 2, "one stack for her enhanced attack, not one per splash hit"); eq(shared.get("hsr.firefly").skills.length, 7);
    });
    t("38. Jing Yuan and Lightning-Lord compatibility — his attacks feed Jinhsi once, summon hits never do, nothing breaks", function () {
      var g = go({ teams: teams([jh("JH1"), jy("JY1")], foes(3)), prep: function (b) { b.setCurrentStat("JH1", "spd", 1); b.setCurrentStat("JY1", "spd", 300); } }); var jyActions = 0, attacks = 0;
      for (var i = 0; i < 12; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error); attacks += (s.summonActions || []).filter(function (x) { return x.result && x.result.hitsResolved > 0; }).length; if (s.battleFinished) break;
        if (s.actorId === "JY1") { yes(g.b.setResource("JY1", "sp", 2).ok); var r = g.e.executeAction({ type: "skill" }); yes(r.ok, r.error); jyActions++; }
        else if (s.actorId) { var r2 = g.e.executeAction({ type: "basic", targetId: s.actorId.charAt(0) === "F" ? "JY1" : "F1" }); yes(r2.ok, r2.error); }
      }
      yes(logs(g, "SUMMON_ATTACK").length >= 2, "Lightning-Lord attacked: " + logs(g, "SUMMON_ATTACK").length); yes(jyActions >= 3, "Jing Yuan acted " + jyActions + " times");
      eq(stacks(g, "JH1"), Math.min(6, jyActions), "exactly one stack per Jing Yuan attack, none from Lightning-Lord's hits"); eq(logs(g, "TRIGGER_ERROR").length, 0); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
      var l = g.s.getSummons("JY1"); yes(l.ok && l.summons.length === 1, "his summon is intact"); eq(g.s.getSummons("JH1").summons.length, 0, "Jinhsi owns no summon");
    });
    t("39. All four characters in one battle — every kit works side by side", function () {
      var g = go({ rules: "standard", teams: teams([jh("JH1"), ach("AC1"), ff("FF1"), jy("JY1")], foes(3, "t.wall")) }); var seen = {};
      for (var i = 0; i < 40; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error); if (s.battleFinished) break; if (!s.actorId) continue; var me = g.b.getCharacter(s.actorId); seen[me.characterId] = true;
        var a = me.teamId === "A" ? { type: "basic", targetId: "F" + (1 + i % 3) } : { type: "basic", targetId: ["JH1", "AC1", "FF1", "JY1"][i % 4] }; var r = g.e.executeAction(a); if (!r.ok) r = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(r.ok, r.error);
      }
      eq(Object.keys(seen).filter(function (k) { return k.indexOf("t.") !== 0; }).length, 4, "all four playable characters acted"); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors)); eq(logs(g, "TRIGGER_ERROR").length, 0);
    });

    /* ---------- 8. determinism, snapshots, isolation ---------- */
    t("40. Deterministic battle execution — the same seed gives the same battle, a different seed a different one", function () {
      function play(seed) {
        var g = go({ rules: "standard", rng: EN.createSeededRng(seed).rng, teams: teams([jh("JH1"), ach("AC1")], foes(2, "t.wall")) }), out = [];
        for (var i = 0; i < 30; i++) { var s = g.e.startTurn(); yes(s.ok, s.error); if (!s.actorId) continue; var me = g.b.getCharacter(s.actorId);
          var a = me.teamId === "A" ? { type: i % 4 === 3 ? "skill" : "basic", targetId: "F" + (1 + i % 2) } : { type: "basic", targetId: "JH1" }; var r = g.e.executeAction(a); if (!r.ok) r = g.e.executeAction({ type: "basic", targetId: a.targetId }); yes(r.ok, r.error);
          if (r.hits[0]) out.push(r.skillId + ":" + r.hits[0].damage + (r.hits[0].isCrit ? "c" : "")); }
        return { dmg: out.join(","), stacks: stacks(g), log: JSON.stringify(g.b.getLog().map(function (x) { return [x.eventType, x.message]; })) };
      }
      var a = play(4242), b = play(4242), c = play(777); eq(a.dmg, b.dmg); eq(a.stacks, b.stacks); eq(a.log, b.log); yes(/c/.test(a.dmg + c.dmg), "the fixtures must include crits"); yes(a.dmg !== c.dmg, "different seeds differ"); yes(/skill_enhanced/.test(a.dmg + c.dmg), "the enhanced skill was part of the battle");
    });
    t("41. Snapshot and restore keep Incandescence and the usage statistics (same battle and a brand-new battle)", function () {
      var g = go(); setStacks(g, 4); turn(g); act(g, { type: "skill", targetId: "F1" }); turn(g); act(g, { type: "basic", targetId: "F1" }); setStacks(g, 5); var s = JSON.parse(JSON.stringify(g.b.getSnapshot())); var sj = JSON.stringify(s);
      turn(g); act(g, { type: "skill", targetId: "F1" }); eq(stacks(g), 0); yes(g.b.restoreSnapshot(s).ok); eq(stacks(g), 5, "rolled back"); eq(ev(g).uses, 1); eq(g.e.getTriggers().length, 8); turn(g); var r = act(g, { type: "skill", targetId: "F2" }); eq(r.skillId, "jinhsi.skill_enhanced"); eq(stacks(g), 0);
      var rr = BS.restore(JSON.parse(sj), { characterDB: db }); yes(rr.ok, rr.error); eq(rr.battle.getCharacter("JH1").uniqueState.incandescence.values.stacks, 5); var a = CS.attachEngine(rr.battle, { rng: fixed(0.99) }, { characterDB: db }); yes(a.ok, a.error);
      eq(rr.battle.getCharacter("JH1").uniqueState.incandescence.values.stacks, 5, "attach must not overwrite restored stacks"); eq(rr.battle.getCharacter("JH1").uniqueState.epiphany.values.uses, 1, "…or the statistics");
      var n = { b: rr.battle, e: a.engine, s: a.session }; turn(n); var r2 = act(n, { type: "skill", targetId: "F1" }); eq(r2.skillId, "jinhsi.skill_enhanced", "a restored full Jinhsi can use her enhanced skill"); eq(r2.hits[0].damage, enhPct(5)); yes(n.b.validate().valid && g.b.validate().valid);
    });
    t("42. The read-only Incandescence view and the skill-system status API agree with the battle", function () {
      var g = go(); setStacks(g, 2); var d = Incandescence.describe(g.b, "JH1"); yes(d.ok); eq(d.stacks, 2); eq(d.max, 6); eq(d.minStacks, 3); eq(d.enhancedReady, false); eq(d.pending, false);
      setStacks(g, 3); eq(Incandescence.describe(g.b, "JH1").enhancedReady, true); var r = g.s.getUniqueResource("JH1"); yes(r.ok); eq(r.current, 3); eq(r.max, 6); eq(r.resource, "incandescence"); eq(r.label, "Incandescence");
      var ab = g.s.getAbilityStatus("JH1").abilities; eq(ab.filter(function (a) { return a.skillId === "jinhsi.skill_enhanced"; })[0].uniqueRequirementsMet, true); setStacks(g, 2); eq(g.s.getAbilityStatus("JH1").abilities.filter(function (a) { return a.skillId === "jinhsi.skill_enhanced"; })[0].uniqueRequirementsMet, false);
      yes(!Incandescence.describe(g.b, "F1").ok && !Incandescence.describe(g.b, "ghost").ok && !Incandescence.describe(null, "JH1").ok, "views of other characters fail safely");
      var c = Incandescence.describe(g.b, "JH1"); c.stacks = 99; eq(Incandescence.describe(g.b, "JH1").stacks, 2, "the view is a copy");
    });
    t("43. Original game isolation — shared database, globals, registries and the page itself are untouched by the tests", function () {
      var before = JSON.stringify(shared.getAll()), keys = Object.keys(root).sort().join(), html = typeof document !== "undefined" && document.body ? document.body.innerHTML.length : -1, regs = CS.Actions.ids().join() + "|" + CS.Behaviors.ids().join();
      var g = go({ rules: "standard" }); for (var i = 0; i < 6; i++) { turn(g); act(g, { type: i % 2 ? "skill" : "basic", targetId: "F1" }); } g.s.dispose();
      eq(JSON.stringify(shared.getAll()), before, "shared database changed"); eq(Object.keys(root).sort().join(), keys, "no new global was created"); eq(typeof document !== "undefined" && document.body ? document.body.innerHTML.length : -1, html, "the page was not touched");
      eq(CS.Actions.ids().join() + "|" + CS.Behaviors.ids().join(), regs, "registries are unchanged by running battles"); yes(Object.isFrozen(CS) && Object.isFrozen(SM_OK()), "frozen modules");
      eq(shared.get("wuwa.jinhsi").baseStats.hp, 1100); eq(shared.get("hsr.jing-yuan").skills.length, 5);
      var legacy = base.createCharacterDB({ registries: base.createRegistries(), seed: base.TestData.characters() }); eq(legacy.get("wuwa.jinhsi").dataStatus, "placeholder", "the generic test fixture (TestData) still holds the placeholder");
    });
    function SM_OK() { return base.Summons; }
    t("44. Namespace — runJinhsi() exists and runAll() reports every earlier phase plus this one", function () {
      yes(typeof root.GachaArena.DevTests.runJinhsi === "function" && typeof root.GachaArena.DevTests.runAll === "function", "exposed on the final namespace"); yes(root.GachaArena.Incandescence === Incandescence, "Incandescence module on the namespace");
      yes(base.Summons && base.CharacterSkills && base.BattleEngine && base.BattleState && base.CharacterDB, "earlier namespace members remain");
      ["run", "runBattleState", "runBattleEngine", "runCombatMechanics", "runCharacterSkills", "runFirefly", "runJingYuan"].forEach(function (k) { yes(typeof base.DevTests[k] === "function", k + " must still exist"); });
    });
    t("45. All existing regression tests (2A + 2B + 2C + 2D + 3A + 3B + 3C = 213) still pass", function () {
      var all = (previous && previous()) || base.DevTests.runAll(), bad = [];
      ["phase2A", "phase2B", "phase2C", "phase2D", "phase3A", "phase3B", "phase3C"].forEach(function (k) { ((all[k] && all[k].results) || []).forEach(function (x) { if (!x.pass) bad.push(k + ": " + x.name + " — " + x.error); }); });
      eq(all.failed, 0, "regression failures: " + bad.join(" | ")); eq(all.total, 213); eq(all.phase3C.total, 43);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 3D diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAll3D() {
    var prev = base.DevTests.runAll(), c = runJinhsiTests(function () { return prev; });
    return { passed: prev.passed + c.passed, failed: prev.failed + c.failed, total: prev.total + c.total, phase2A: prev.phase2A, phase2B: prev.phase2B, phase2C: prev.phase2C, phase2D: prev.phase2D, phase3A: prev.phase3A, phase3B: prev.phase3B, phase3C: prev.phase3C, phase3D: c };
  }

  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "3D.1";
  ns.Incandescence = Incandescence;
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runJinhsi: function () { return runJinhsiTests(null); }, runAll: runAll3D }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: earlier phases stay as they were */ }
})(window);
