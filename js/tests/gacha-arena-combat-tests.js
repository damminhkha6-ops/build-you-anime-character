
/* =====================================================================================
   GACHA ARENA — PHASE 2D: ADVANCED COMBAT MECHANICS — DEVELOPER TESTS
   -------------------------------------------------------------------------------------
   The mechanics themselves live in the Battle Engine block above (GachaArena.BattleEngine, version 2D.1):
     status effects · healing / revival · resource recovery · crowd control · damage over time ·
     timeline manipulation · passive trigger foundation.
   This block only adds the manual tests and re-publishes DevTests:
     GachaArena.DevTests.runCombatMechanics()    Phase 2D tests
     GachaArena.DevTests.runAll()                2A + 2B + 2C + 2D
   Uses throw-away Character Databases and battles; never touches the DOM, network, Original Game or
   the shared database (a test checks that). Nothing runs at page load except registering this module.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.BattleEngine || !base.BattleState || !base.DevTests || base.DevTests.runCombatMechanics) return;

  function runCombatTests() {
    var results = [], BS = base.BattleState, EN = base.BattleEngine, FX = EN.Effects;
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function cut(v) { var x = JSON.stringify(v); return x && x.length > 160 ? x.slice(0, 160) + "…" : x; }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + cut(a) + ", wanted " + cut(b) + ")"); }
    function near(a, b, m) { if (Math.abs(a - b) > 1e-4) throw new Error((m || "expected close") + " (got " + a + ", wanted " + b + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function has(res, code) { return !!res && res.ok === false && res.errors.some(function (x) { return x.code === code; }); }
    function fixed(v) { return function () { return v; }; }

    /* ---------- fixtures: a throw-away database ---------- */
    var STD = [
      { id: "basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
      { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 1, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] },
      { id: "ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [{ id: "dmg", type: "damage", value: 3, target: "all_enemies" }] }
    ];
    function basicOnly() { return [STD[0]]; }
    function tchar(id, spd, skills, energy) {
      return { id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "main_dps", rarity: 5, dataStatus: "placeholder", sourceNote: "Combat mechanics test fixture",
        baseStats: { hp: 1000, atk: 200, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: energy || { start: 0, max: 100, ultCost: 100 }, skills: skills || STD };
    }
    var healerSkills = STD.slice(0, 1).concat([
      { id: "hskill", name: "Heal", type: "skill", targetType: "single_ally", spCost: 0, effects: [{ id: "h", type: "heal", value: { kind: "percent", amount: 30 }, target: "single_ally" }] },
      { id: "hult", name: "Team Heal", type: "ultimate", targetType: "all_allies", energyCost: 100, effects: [
        { id: "h", type: "heal", value: 100, target: "all_allies" },
        { id: "b", type: "buff", value: 20, duration: 2, target: "all_allies", config: { kind: "atk" } }] }]);
    var reviverSkills = STD.slice(0, 1).concat([{ id: "rskill", name: "Revive", type: "skill", targetType: "dead_ally", spCost: 0, effects: [{ id: "r", type: "revive", value: 40, target: "dead_ally" }] }]);
    var ctrlSkills = STD.slice(0, 1).concat([
      { id: "cskill", name: "Stunning Blow", type: "skill", targetType: "single_enemy", spCost: 0, effects: [
        { id: "d", type: "damage", value: 1, target: "single_enemy" }, { id: "s", type: "debuff", value: null, duration: 1, target: "single_enemy", config: { kind: "stun" } }] },
      { id: "cult", name: "Corrode", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [
        { id: "df", type: "debuff", value: -30, duration: 2, target: "all_enemies", config: { kind: "def" } },
        { id: "dt", type: "debuff", value: 0.5, duration: 2, target: "all_enemies", config: { kind: "damage_over_time", effectId: "burn" } }] }]);
    var bufferSkills = STD.slice(0, 1).concat([
      { id: "bskill", name: "Focus", type: "skill", targetType: "self", spCost: 0, effects: [{ id: "b", type: "buff", value: 20, duration: 1, target: "self", config: { kind: "atk" } }] },
      { id: "bult", name: "Rally", type: "ultimate", targetType: "all_allies", energyCost: 100, effects: [
        { id: "a", type: "advance_forward", value: 30, target: "all_allies" }, { id: "e", type: "energy_mod", value: 30, target: "all_allies" }, { id: "s", type: "sp_mod", value: 1, target: "all_allies" }] }]);
    function makeDb() {
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: [tchar("t.fast", 120), tchar("t.mid", 100), tchar("t.slow", 80),
        tchar("t.healer", 90, healerSkills), tchar("t.reviver", 95, reviverSkills), tchar("t.ctrl", 110, ctrlSkills), tchar("t.buffer", 120, bufferSkills),
        tchar("t.noe", 100, basicOnly(), { mode: "none" })] });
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
    function go(o) {
      o = o || {}; var b = mk(o), opts = { characterDB: db, rng: o.rng || fixed(0.99) };
      if (o.rules) opts.resourceRules = o.rules; if (o.limits) opts.limits = o.limits;
      var a = EN.attach(b, opts); yes(a.ok, a.error);
      if (o.before) o.before(a.engine, b);
      var s = a.engine.start(); yes(s.ok, s.error);
      if (!o.noTurn) { var tn = a.engine.startTurn(); yes(tn.ok, tn.error); }
      return { b: b, e: a.engine };
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function types(b) { return b.getLog().map(function (x) { return x.eventType; }); }
    function countType(b, ty) { return b.getLog({ eventType: ty }).length; }
    function foe(b, actorId) { var me = b.getCharacter(actorId), l = b.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId; }); return l.length ? l[0].instanceId : null; }
    /* One regular turn: a stunned/frozen actor skips, otherwise it uses a basic attack. */
    function play(g) {
      var s = g.e.startTurn(); yes(s.ok, s.error);
      if (s.defeatedAtTurnStart || g.b.getStatus() !== "in_progress") return s.actorId;
      if (s.mustSkip) { var k = g.e.skipTurn(); yes(k.ok, k.error); return s.actorId; }
      var r = g.e.executeAction({ type: "basic", targetId: foe(g.b, s.actorId) }); yes(r.ok, r.error); return s.actorId;
    }
    /* Plays regular turns (basic attacks / skipped turns) until it is `id`'s turn; returns that startTurn() result without acting. */
    function until(g, id) {
      for (var i = 0; i < 40; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error);
        if (s.actorId === id) return s;
        if (g.b.getStatus() !== "in_progress") throw new Error("battle ended before " + id + " acted");
        if (s.defeatedAtTurnStart) continue;
        if (s.mustSkip) { yes(g.e.skipTurn().ok); continue; }
        yes(g.e.executeAction({ type: "basic", targetId: foe(g.b, s.actorId) }).ok);
      }
      throw new Error("never reached " + id);
    }
    function fx(g, spec) { var r = g.e.applyEffect(spec); yes(r.ok, r.error); return r; }
    function stat(g, id, k) { return g.b.getCharacter(id).currentStats[k]; }
    function basic(g, tid) { var r = g.e.executeAction({ type: "basic", targetId: tid }); yes(r.ok, r.error); return r; }

    t("1. Module surface and previous members", function () {
      yes(Object.isFrozen(EN) && Object.isFrozen(EN.Effects), "frozen"); eq(EN.version, "2D.1"); eq(base.version, "2D.1");
      eq(EN.TRIGGER_EVENTS.length, 15); yes(EN.RESOURCE_PRESETS.standard && EN.RESOURCE_PRESETS.none);
      var g = go({ noTurn: true });
      ["applyEffect", "removeEffect", "cleanse", "recalculateStats", "getCombatState", "dealDamage", "heal", "healTeam", "revive", "gainResource", "drainResource", "advanceAction", "delayAction", "grantExtraAction", "on", "off", "getTriggers", "skipTurn",
       "start", "startTurn", "executeAction", "checkVictory", "getTimelineOrder", "peekNextActor", "getInfo"].forEach(function (m) { eq(typeof g.e[m], "function", m); });
      yes(base.CharacterDB && base.BattleState && base.Validator && typeof base.DevTests.run === "function" && typeof base.DevTests.runBattleEngine === "function");
      yes(EN.ENGINE_EVENT_TYPES.indexOf("CRITICAL_HIT") !== -1 && EN.ENGINE_EVENT_TYPES.indexOf("EFFECT_EXPIRED") !== -1 && BS.LOG_EVENT_TYPES.indexOf("EFFECT_EXPIRED") === -1, "engine log types extend, never alter, the 2B list");
      eq(g.e.getInfo().resourceRules.onAction.basic.energy, 0, "resource gain is off by default (Phase 2C behaviour)");
    });
    t("2. Buff application changes real combat numbers (ATK)", function () {
      var g = go(), b0 = JSON.stringify(g.b.getCharacter("A1").baseStats);
      var r = fx(g, { kind: "atk", targetId: "A1", sourceId: "A2", duration: 2, amount: 20 });
      eq(r.action, "added"); eq(r.positive, true); eq(r.effect.effectType, "buff"); eq(r.effect.sourceInstanceId, "A2"); eq(r.effect.targetInstanceId, "A1"); eq(r.effect.effectId, "atk_up");
      eq(stat(g, "A1", "atk"), 240); eq(g.b.getCharacter("A1").baseStats.atk, 200); eq(JSON.stringify(g.b.getCharacter("A1").baseStats), b0); eq(g.b.getCharacter("A1").statModifiers.atk, 40);
      var h = basic(g, "B1"); eq(h.hits[0].damage, 120, "240 ATK × 100/200"); eq(g.b.getCharacter("B1").currentHP, 880);
      eq(countType(g.b, "BUFF_APPLIED"), 1); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("3. Buff expiration restores stats; base stats are never written", function () {
      var g = go({ noTurn: true }); fx(g, { kind: "atk", targetId: "A1", duration: 2, amount: 20 });
      var order = []; order.push(play(g)); eq(order[0], "A1"); eq(stat(g, "A1", "atk"), 240, "still active after 1 of 2 turns"); eq(g.b.getEffects("A1")[0].remainingTurns, 1);
      play(g); play(g); play(g); eq(play(g), "A1");
      eq(g.b.getEffects("A1").length, 0, "expired after A1's second turn"); eq(stat(g, "A1", "atk"), 200); eq(g.b.getCharacter("A1").baseStats.atk, 200); eq(g.b.getCharacter("A1").statModifiers.atk, undefined);
      eq(countType(g.b, "EFFECT_EXPIRED"), 1); yes(g.b.validate().valid);
      until(g, "A1"); var after = basic(g, foe(g.b, "A1")); eq(after.hits[0].damage, 100, "after expiry the base ATK is used again");
    });
    t("4. Debuff application and expiration (DEF)", function () {
      var g = go(); var r = fx(g, { kind: "def", targetId: "B1", sourceId: "A1", duration: 1, amount: -30 });
      eq(r.positive, false); eq(r.effect.effectType, "debuff"); eq(r.effect.effectId, "def_down"); eq(stat(g, "B1", "def"), 70);
      eq(basic(g, "B1").hits[0].damage, 118, "200 × 100/170 = 117.6"); eq(countType(g.b, "DEBUFF_APPLIED"), 1);
      play(g); play(g); play(g); /* A2, B1 (effect expires at the end of B1's turn) */
      eq(g.b.getEffects("B1").length, 0); eq(stat(g, "B1", "def"), 100); eq(g.b.getCharacter("B1").baseStats.def, 100);
    });
    t("5. Every stat / multiplier kind affects the numbers", function () {
      var g = go();
      fx(g, { kind: "spd", targetId: "B2", duration: 3, amount: 50 }); near(stat(g, "B2", "spd"), 120);
      fx(g, { kind: "crit_rate", targetId: "A1", duration: 3, amount: 20 }); eq(stat(g, "A1", "critRate"), 20);
      fx(g, { kind: "crit_dmg", targetId: "A1", duration: 3, amount: -20 }); eq(stat(g, "A1", "critDmg"), 30);
      fx(g, { kind: "damage_dealt", targetId: "A1", duration: 3, amount: 25 }); fx(g, { kind: "damage_received", targetId: "B1", duration: 3, amount: 50 });
      var m = g.e.getCombatState("A1").modifiers; eq(m.damageDealtPct, 25); eq(g.e.getCombatState("B1").modifiers.damageReceivedPct, 50);
      eq(basic(g, "B1").hits[0].damage, 188, "100 × 1.25 × 1.5 = 187.5");
      fx(g, { kind: "healing_received", targetId: "B2", duration: 3, amount: -100 }); g.b.setResource("B2", "hp", 500);
      eq(g.e.heal({ targetId: "B2", amount: 300 }).heal.healed, 0, "-100% healing received"); eq(g.b.getCharacter("B2").currentHP, 500);
      var crit = go({ rng: fixed(0.1) }); fx(crit, { kind: "crit_rate", targetId: "A1", duration: 2, amount: 50 }); fx(crit, { kind: "crit_dmg", targetId: "A1", duration: 2, amount: 50 });
      var ch = basic(crit, "B1").hits[0]; eq(ch.isCrit, true); eq(ch.critMultiplier, 2); eq(ch.damage, 200, "crit rate / crit dmg buffs reach the damage formula");
      var flat = go(); fx(flat, { kind: "atk", targetId: "A1", duration: 2, amount: 50, mode: "flat" }); eq(stat(flat, "A1", "atk"), 250);
      yes(has(g.e.applyEffect({ kind: "crit_rate", targetId: "A1", duration: 1, amount: 5, mode: "percent" }), "BAD_MODE"));
    });
    t("6. Effect stacking and refreshing", function () {
      var g = go({ noTurn: true });
      var a = fx(g, { kind: "atk", targetId: "A2", duration: 2, amount: 10 }), b = fx(g, { kind: "atk", targetId: "A2", duration: 4, amount: 10 });
      eq(b.action, "refreshed"); eq(a.effectInstanceId, b.effectInstanceId); eq(g.b.getEffects("A2").length, 1); eq(g.b.getEffects("A2")[0].remainingTurns, 4);
      eq(fx(g, { kind: "atk", targetId: "A2", duration: 1, amount: 10 }).action, "refreshed"); eq(g.b.getEffects("A2")[0].remainingTurns, 4, "refresh never shortens");
      var n = fx(g, { kind: "def", targetId: "A2", duration: 2, amount: 10, stackBehavior: "none" }), n2 = fx(g, { kind: "def", targetId: "A2", duration: 5, amount: 90, stackBehavior: "none" });
      eq(n2.applied, false); eq(n2.action, "ignored"); eq(g.b.getEffects("A2").filter(function (e) { return e.effectId === "def_up"; })[0].remainingTurns, 2);
      var s1 = fx(g, { kind: "crit_dmg", targetId: "B1", duration: 2, amount: 10, stackBehavior: "stack", maxStacks: 3 });
      eq(s1.stackCount, 1); eq(fx(g, { kind: "crit_dmg", targetId: "B1", duration: 2, amount: 10, stackBehavior: "stack", maxStacks: 3 }).stackCount, 2);
      var s3 = fx(g, { kind: "crit_dmg", targetId: "B1", duration: 2, amount: 10, stackBehavior: "stack", maxStacks: 3 }); eq(s3.stackCount, 3); eq(stat(g, "B1", "critDmg"), 80, "50 + 3 × 10");
      var s4 = fx(g, { kind: "crit_dmg", targetId: "B1", duration: 2, amount: 10, stackBehavior: "stack", maxStacks: 3 }); eq(s4.stackCount, 3); eq(s4.action, "refreshed"); eq(stat(g, "B1", "critDmg"), 80, "capped at maxStacks");
      var r1 = fx(g, { kind: "atk", targetId: "B2", duration: 2, amount: 10, stackBehavior: "replace" }), r2 = fx(g, { kind: "atk", targetId: "B2", duration: 2, amount: 30, stackBehavior: "replace" });
      eq(r2.action, "replaced"); yes(r1.effectInstanceId !== r2.effectInstanceId); eq(g.b.getEffects("B2").length, 1); eq(stat(g, "B2", "atk"), 260, "the new value replaces the old one");
      var i1 = fx(g, { kind: "damage_dealt", targetId: "A1", duration: 2, amount: 5, stackBehavior: "independent", maxStacks: 2 });
      fx(g, { kind: "damage_dealt", targetId: "A1", duration: 2, amount: 5, stackBehavior: "independent", maxStacks: 2 });
      var i3 = g.e.applyEffect({ kind: "damage_dealt", targetId: "A1", duration: 2, amount: 5, stackBehavior: "independent", maxStacks: 2 });
      eq(i3.applied, false); eq(i3.action, "max_reached"); eq(g.b.getEffects("A1").length, 2); eq(g.e.getCombatState("A1").modifiers.damageDealtPct, 10);
      var ids = g.b.getEffects("A1").map(function (e) { return e.effectInstanceId; }); yes(ids[0] !== ids[1], "unique effect instance ids");
    });
    t("7. Stat clamps are reversible; manual baselines survive", function () {
      var g = go({ noTurn: true });
      var a = fx(g, { kind: "spd", targetId: "B2", duration: 3, amount: -200 }); eq(stat(g, "B2", "spd"), 1, "speed never drops below 1");
      g.e.removeEffect(a.effectInstanceId); eq(stat(g, "B2", "spd"), 80); eq(g.b.getCharacter("B2").statModifiers.spd, undefined);
      var c = fx(g, { kind: "crit_rate", targetId: "A1", duration: 3, amount: 300 }); eq(stat(g, "A1", "critRate"), 100, "capped by critRateCap");
      g.e.removeEffect(c.effectInstanceId); eq(stat(g, "A1", "critRate"), 0);
      var d = fx(g, { kind: "def", targetId: "B1", duration: 3, amount: -500 }); eq(stat(g, "B1", "def"), 0); g.e.removeEffect(d.effectInstanceId); eq(stat(g, "B1", "def"), 100);
      g.b.setCurrentStat("A2", "def", 300); var m = fx(g, { kind: "def", targetId: "A2", duration: 3, amount: 10 }); eq(stat(g, "A2", "def"), 310);
      g.e.removeEffect(m.effectInstanceId); eq(stat(g, "A2", "def"), 300, "a manually set baseline is restored, not reset to base"); yes(g.b.validate().valid);
    });
    t("8. Classification, source/target, metadata", function () {
      var g = go({ noTurn: true });
      eq(fx(g, { kind: "atk", targetId: "A1", sourceId: "A2", duration: 1, amount: 5 }).effect.effectType, "buff");
      eq(fx(g, { kind: "atk", targetId: "B1", duration: 1, amount: -5 }).effect.effectType, "debuff");
      eq(fx(g, { kind: "damage_received", targetId: "A1", duration: 1, amount: -20 }).effect.effectType, "buff", "taking less damage is a buff");
      eq(fx(g, { kind: "damage_received", targetId: "B1", duration: 1, amount: 20 }).effect.effectType, "debuff");
      eq(fx(g, { kind: "stun", targetId: "B2", duration: 1 }).effect.effectType, "crowd_control");
      eq(fx(g, { kind: "damage_over_time", targetId: "B2", sourceId: "A1", duration: 1, atkRatio: 1 }).effect.effectType, "damage_over_time");
      eq(fx(g, { kind: "damage_immunity", targetId: "A2", duration: 1 }).effect.effectType, "buff");
      var e = g.b.getEffects("A1")[0]; eq(e.sourceInstanceId, "A2"); eq(e.metadata.positive, true); eq(e.metadata.kind, "atk"); eq(e.stackCount, 1); eq(e.maxStacks, 1);
      eq(fx(g, { kind: "atk", targetId: "A2", duration: 1, amount: 5, positive: false }).effect.effectType, "debuff", "explicit classification override on stat kinds");
      yes(has(g.e.applyEffect({ kind: "stun", targetId: "B1", duration: 1, positive: true }), "BAD_POSITIVE"));
      yes(has(g.e.applyEffect({ kind: "nope", targetId: "B1", duration: 1 }), "UNKNOWN_EFFECT_KIND")); yes(has(g.e.applyEffect({ kind: "atk", targetId: "B1", amount: 5 }), "BAD_DURATION"));
      yes(has(g.e.applyEffect({ kind: "atk", targetId: "B1", duration: 1, amount: 0 }), "BAD_AMOUNT")); yes(has(g.e.applyEffect({ kind: "atk", targetId: "ZZ", duration: 1, amount: 5 }), "UNKNOWN_TARGET"));
      yes(has(g.e.applyEffect({ kind: "atk", targetId: "B1", sourceId: "ZZ", duration: 1, amount: 5 }), "UNKNOWN_SOURCE"));
      eq(fx(g, { kind: "atk", targetId: "B1", duration: "permanent", amount: 5, stackBehavior: "none", effectId: "perm_atk" }).effect.remainingTurns, null);
    });
    t("9. Self-applied effects do not lose a turn immediately (skill data: buff on self)", function () {
      var teams = [{ teamId: "A", characters: [{ characterId: "t.buffer", instanceId: "A1" }] }, { teamId: "B", characters: [{ characterId: "t.mid", instanceId: "B1" }] }];
      var g = go({ teams: teams }), r = g.e.executeAction({ type: "skill" }); yes(r.ok, r.error); eq(r.effectResults[0].action, "added"); eq(r.multiplierSource, "none");
      eq(g.b.getEffects("A1")[0].remainingTurns, 1, "a 1-turn buff cast on the own turn survives to the next turn"); eq(stat(g, "A1", "atk"), 240);
      play(g); eq(play(g), "A1", "A1 acts again"); /* B1, then A1 */
      eq(g.b.getEffects("A1").length, 0, "gone at the end of A1's following turn"); eq(stat(g, "A1", "atk"), 200);
      var hit = g.b.getLog({ eventType: "DAMAGE_DEALT" }).filter(function (x) { return x.sourceInstanceId === "A1"; })[0]; eq(hit.data.damage, 120, "the buffed turn hit for 120");
    });
    t("10. Healing: flat, percent of target max HP, caster scaling, overheal", function () {
      var g = go(); g.b.setResource("B1", "hp", 500);
      var f = g.e.heal({ targetId: "B1", amount: 150 }); yes(f.ok, f.error); eq(f.heal.healed, 150); eq(g.b.getCharacter("B1").currentHP, 650);
      eq(g.e.heal({ targetId: "B1", percentMaxHp: 20 }).heal.healed, 200); eq(g.b.getCharacter("B1").currentHP, 850);
      eq(g.e.heal({ targetId: "B1", sourceId: "A1", scaling: { stat: "atk", ratio: 0.5 } }).heal.healed, 100); eq(g.b.getCharacter("B1").currentHP, 950);
      var o = g.e.heal({ targetId: "B1", amount: 500 }).heal; eq(o.healed, 50); eq(o.overheal, 450); eq(g.b.getCharacter("B1").currentHP, 1000, "never above max HP");
      eq(g.e.heal({ targetId: "B1", amount: 10 }).heal.healed, 0, "full HP"); var log = g.b.getLog({ eventType: "CHARACTER_HEALED" }); eq(log.length, 5); eq(log[3].data.overheal, 450);
      fx(g, { kind: "healing_received", targetId: "B1", duration: 2, amount: 50 }); g.b.setResource("B1", "hp", 100); eq(g.e.heal({ targetId: "B1", amount: 100 }).heal.healed, 150, "+50 % healing received");
      eq(g.e.heal({ targetId: "B1", sourceId: "A1", scaling: { stat: "maxHp", ratio: 0.1 } }).heal.amount, 150);
      var s = snap(g.b); yes(has(g.e.heal({ targetId: "B1" }), "INVALID_HEAL")); yes(has(g.e.heal({ targetId: "B1", scaling: { stat: "atk", ratio: 1 } }), "MISSING_SOURCE")); yes(has(g.e.heal({ targetId: "ZZ", amount: 5 }), "UNKNOWN_TARGET"));
      yes(has(g.e.heal({ targetId: "B1", amount: -5 }), "INVALID_HEAL")); eq(snap(g.b), s, "rejected heals change nothing");
      g.b.markDefeated("B2"); yes(has(g.e.heal({ targetId: "B2", amount: 100 }), "TARGET_DEFEATED"), "a defeated character cannot be healed (revive first)");
    });
    t("11. Team healing", function () {
      var g = go(); g.b.setResource("A1", "hp", 500); g.b.setResource("A2", "hp", 990);
      var r = g.e.healTeam({ sourceId: "A1", percentMaxHp: 10 }); yes(r.ok, r.error); eq(r.results.length, 2); eq(g.b.getCharacter("A1").currentHP, 600); eq(g.b.getCharacter("A2").currentHP, 1000); eq(r.totalHealed, 110);
      eq(g.b.getCharacter("B1").currentHP, 1000);
      g.b.setResource("A1", "hp", 500); var n = g.e.healTeam({ sourceId: "A1", amount: 50, includeSelf: false }); eq(n.results.length, 1); eq(g.b.getCharacter("A1").currentHP, 500);
      g.b.setResource("A2", "hp", 1); g.b.markDefeated("A2"); var d = g.e.healTeam({ teamId: "A", amount: 50 }); eq(d.results.length, 1, "defeated members are skipped"); eq(g.b.getCharacter("A2").defeated, true);
      yes(has(g.e.healTeam({ amount: 5 }), "UNKNOWN_TEAM")); yes(has(g.e.healTeam({ teamId: "ZZ", amount: 5 }), "UNKNOWN_TEAM"));
    });
    t("12. Revival: configurable HP, timeline, limits, no double revival", function () {
      var g = go({ noTurn: true });
      yes(has(g.e.revive({ targetId: "B1" }), "REVIVE_TARGET_ALIVE"));
      g.b.setResource("B1", "hp", 1); fx(g, { kind: "def", targetId: "B1", duration: 3, amount: -50 }); g.e.grantExtraAction({ targetId: "B1" });
      var d = g.e.dealDamage({ targetId: "B1", amount: 50 }); yes(d.ok, d.error); eq(g.b.getCharacter("B1").defeated, true);
      eq(g.b.getEffects("B1").length, 0, "effects are cleared on defeat"); eq(stat(g, "B1", "def"), 100); eq(g.b.getTimelineEntry("B1").pendingExtraTurns, 0);
      yes(g.e.getTimelineOrder().order.every(function (x) { return x.instanceId !== "B1"; }));
      var s = snap(g.b); yes(has(g.e.revive({ targetId: "B1", hpPercent: 0 }), "BAD_INPUT")); yes(has(g.e.revive({ targetId: "B1", hpPercent: 150 }), "BAD_INPUT")); yes(has(g.e.revive({ targetId: "B1", hpPercent: 10, hp: 5 }), "BAD_INPUT")); eq(snap(g.b), s);
      var r = g.e.revive({ targetId: "B1", sourceId: "A1", hpPercent: 30 }); yes(r.ok, r.error); eq(r.hp, 300);
      var c = g.b.getCharacter("B1"); eq(c.alive, true); eq(c.defeated, false); eq(c.currentHP, 300); eq(c.reviveState.reviveCount, 1); eq(c.timelineState.active, true); eq(c.timelineState.currentActionValue, 100);
      eq(countType(g.b, "CHARACTER_REVIVED"), 1); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
      yes(has(g.e.revive({ targetId: "B1" }), "REVIVE_TARGET_ALIVE"), "a living character cannot be revived again");
      g.e.dealDamage({ targetId: "B1", amount: 5000 }); yes(has(g.e.revive({ targetId: "B1" }), "REVIVE_LIMIT_REACHED"), "maxRevives (default 1) is respected"); eq(countType(g.b, "CHARACTER_REVIVED"), 1);
      var h = go({ noTurn: true, prep: function (b) { b.markDefeated("B2"); } }); var rv = h.e.revive({ targetId: "B2", hp: 250 }); eq(rv.hp, 250, "absolute HP is converted to a percentage");
      var adv = go({ noTurn: true, prep: function (b) { b.markDefeated("B2"); } }); adv.e.revive({ targetId: "B2", advancePercent: 40 }); near(adv.b.getTimelineEntry("B2").currentActionValue, 75, "125 × 0.6");
      var blocked = go({ noTurn: true, prep: function (b) { b.markDefeated("B2"); b.updateReviveState("B2", { reviveBlocked: true }); } }); yes(has(blocked.e.revive({ targetId: "B2" }), "REVIVE_BLOCKED"));
    });
    t("13. Revived characters act again; defeated ones never act; victory respects revival", function () {
      var g = go({ noTurn: true, prep: function (b) { b.setResource("B1", "hp", 1); } });
      play(g); eq(g.b.getCharacter("B1").defeated, true);
      for (var j = 0; j < 8; j++) { var a = play(g); yes(a !== "B1", "B1 acted while defeated: " + a); }
      yes(has(g.e.executeAction({ type: "basic", targetId: "A1", actorId: "B1" }), "NO_ACTIVE_TURN"), "nobody is acting");
      var h = go({ noTurn: true, prep: function (b) { b.setResource("B1", "hp", 1); b.setResource("B2", "hp", 1); } });
      until(h, "A1"); var k1 = h.e.executeAction({ type: "basic", targetId: "B1" }); yes(k1.ok); eq(h.b.getStatus(), "in_progress");
      var rv = h.e.revive({ targetId: "B1", hpPercent: 50 }); yes(rv.ok, rv.error);
      until(h, "A2"); h.e.executeAction({ type: "basic", targetId: "B2" }); eq(h.b.getCharacter("B2").defeated, true);
      eq(h.b.getStatus(), "in_progress", "a revived survivor keeps the team in the fight"); eq(h.b.getTeam("B").teamStatus, "active");
      var seq = []; for (var k = 0; k < 4 && h.b.getStatus() === "in_progress"; k++) seq.push(play(h)); yes(seq.indexOf("B1") !== -1, "the revived B1 takes turns: " + seq.join());
      var fin = h.e.dealDamage({ targetId: "B1", amount: 9999 }); eq(fin.battleFinished, true); eq(h.b.getStatus(), "finished"); eq(h.b.getResult().winnerTeamId, "A"); yes(has(h.e.revive({ targetId: "B1" }), "BATTLE_NOT_IN_PROGRESS"), "no revival after the battle ended");
      var m = go({ noTurn: true, prep: function (b) { b.setResource("B1", "hp", 1); b.markDefeated("B2"); } }); play(m); eq(m.b.getStatus(), "finished", "B1 was the last survivor");
      var rb = go({ noTurn: true, prep: function (b) { b.markDefeated("B2"); b.setResource("B1", "hp", 1); } });
      var hook = rb.e.on("AFTER_ALLY_DEFEAT", function (c) { c.api.revive({ targetId: c.targetId, hpPercent: 100 }); }, { ownerId: "B1", relation: "any", whileDefeated: true });
      yes(hook.ok); play(rb); eq(rb.b.getStatus(), "in_progress", "a defeat-triggered revival (same operation) keeps the team in the fight"); eq(rb.b.getCharacter("B1").currentHP, 1000);
    });
    t("14. SP and Energy recovery respect limits", function () {
      var g = go(), a = g.e.gainResource({ targetId: "A1", resource: "sp", amount: 1 }); eq(a.change, 1); eq(g.b.getCharacter("A1").currentSP, 3);
      eq(g.e.gainResource({ targetId: "A1", resource: "sp", amount: 5 }).change, 0, "SP is capped at maxSP"); eq(g.e.gainResource({ targetId: "A1", resource: "energy", amount: 40 }).change, 40); eq(g.b.getCharacter("A1").currentEnergy, 40);
      eq(g.e.gainResource({ targetId: "A1", resource: "energy", amount: 500 }).change, 60); eq(g.b.getCharacter("A1").currentEnergy, 100);
      eq(g.e.drainResource({ targetId: "A1", resource: "energy", amount: 30 }).change, -30); eq(g.b.getCharacter("A1").currentEnergy, 70); eq(g.e.drainResource({ targetId: "A1", resource: "sp", amount: 99 }).change, -3);
      eq(countType(g.b, "RESOURCE_GAINED"), 3); eq(countType(g.b, "RESOURCE_DRAINED"), 2); eq(g.b.getCharacter("A2").currentSP, 2, "other characters keep their own SP");
      var s = snap(g.b); yes(has(g.e.gainResource({ targetId: "A1", resource: "hp", amount: 5 }), "UNKNOWN_RESOURCE")); yes(has(g.e.gainResource({ targetId: "A1", resource: "sp", amount: 0 }), "BAD_AMOUNT")); yes(has(g.e.gainResource({ targetId: "ZZ", resource: "sp", amount: 1 }), "UNKNOWN_TARGET")); eq(snap(g.b), s);
      var ne = go({ teams: [{ teamId: "A", characters: [{ characterId: "t.noe", instanceId: "A1" }] }, { teamId: "B", characters: [{ characterId: "t.mid", instanceId: "B1" }] }] });
      var n = ne.e.gainResource({ targetId: "A1", resource: "energy", amount: 10 }); yes(n.ok); eq(n.change, 0); eq(n.skipped, "no_energy");
      g.b.markDefeated("B2"); yes(has(g.e.gainResource({ targetId: "B2", resource: "sp", amount: 1 }), "TARGET_DEFEATED"));
    });
    t("15. Automatic resource gain (attack, hit, kill, heal) pays once per action", function () {
      var g = go({ rules: "standard", prep: function (b) { b.setResource("A1", "sp", 0); } }), r = basic(g, "B1");
      eq(g.b.getCharacter("A1").currentSP, 1); eq(g.b.getCharacter("A1").currentEnergy, 20); eq(g.b.getCharacter("B1").currentEnergy, 10, "the target gains energy for being hit"); eq(g.b.getCharacter("B2").currentEnergy, 0); eq(r.resourceGains.length, 3);
      var u = go({ rules: "standard", prep: function (b) { b.setResource("A1", "energy", 100); b.setResource("B1", "hp", 100); b.setResource("B2", "hp", 1000); } });
      var ult = u.e.executeAction({ type: "ultimate" }); yes(ult.ok, ult.error);
      eq(u.b.getCharacter("A1").currentEnergy, 15, "100 spent + 5 (ultimate) + 10 (one defeat) — never doubled"); eq(u.b.getCharacter("B2").currentEnergy, 10, "hit once, rewarded once"); eq(u.b.getCharacter("B1").currentEnergy, 0, "the defeated target gets nothing");
      var kills = go({ rules: "standard", prep: function (b) { b.setResource("A1", "energy", 100); b.setResource("B1", "hp", 100); b.setResource("B2", "hp", 100); } }); kills.e.executeAction({ type: "ultimate" });
      eq(kills.b.getCharacter("A1").currentEnergy, 25, "two kills = two separate +10 rewards"); eq(kills.b.getStatus(), "finished");
      var teams = [{ teamId: "A", characters: [{ characterId: "t.healer", instanceId: "H1" }, { characterId: "t.slow", instanceId: "A2" }] }, { teamId: "B", characters: [{ characterId: "t.slow", instanceId: "B1" }] }];
      var h = go({ teams: teams, rules: "standard", prep: function (b) { b.setResource("H1", "energy", 100); b.setResource("H1", "hp", 500); b.setResource("A2", "hp", 500); } });
      var hr = h.e.executeAction({ type: "ultimate" }); yes(hr.ok, hr.error); eq(hr.effectResults.filter(function (x) { return x.type === "heal"; }).length, 2);
      eq(h.b.getCharacter("H1").currentEnergy, 10, "100 spent, +5 action, +5 heal (once for both targets)");
      var d = go({ rules: "standard" }); d.e.heal({ targetId: "A1", sourceId: "A2", amount: 5 }); eq(d.b.getCharacter("A2").currentEnergy, 0, "healing a full-HP ally earns nothing");
      d.b.setResource("A1", "hp", 10); d.e.heal({ targetId: "A1", sourceId: "A2", amount: 5 }); eq(d.b.getCharacter("A2").currentEnergy, 5);
      yes(has(EN.attach(mk(), { characterDB: db, resourceRules: "nope" }), "BAD_OPTIONS")); yes(has(EN.attach(mk(), { characterDB: db, resourceRules: { onHeal: { energy: -1 } } }), "BAD_OPTIONS"));
      var none = go({ prep: function (b) { b.setResource("A1", "sp", 0); } }); basic(none, "B1"); eq(none.b.getCharacter("A1").currentSP, 0); eq(none.b.getCharacter("A1").currentEnergy, 0);
    });
    t("16. Stun and Freeze prevent every action; the turn is skipped explicitly", function () {
      ["stun", "freeze"].forEach(function (kind) {
        var g = go({ noTurn: true }); fx(g, { kind: kind, targetId: "B1", duration: 1 });
        var s = until(g, "B1"); eq(s.canAct, false); eq(s.mustSkip, true); eq(s.restrictions.disabledBy, kind);
        var before = snap(g.b), code = kind === "stun" ? "ACTOR_STUNNED" : "ACTOR_FROZEN";
        yes(has(g.e.executeAction({ type: "basic", targetId: "A1" }), code)); yes(has(g.e.executeAction({ type: "skill", targetId: "A1" }), code)); yes(has(g.e.executeAction({ type: "ultimate" }), code)); eq(snap(g.b), before, "rejections change nothing");
        var act = g.b.getInfo().actionNumber, k = g.e.skipTurn(); yes(k.ok, k.error); eq(k.reason, kind); eq(g.b.getInfo().actionNumber, act, "a skipped turn is not an action"); eq(g.b.getInfo().currentActorId, null);
        eq(countType(g.b, "TURN_SKIPPED"), 1); eq(g.b.getEffects("B1").length, 0, "duration 1 = exactly one skipped turn"); eq(countType(g.b, "EFFECT_EXPIRED"), 1);
        eq(g.b.getTimelineEntry("B1").currentActionValue, 100, "action value reset like a normal turn"); yes(has(g.e.skipTurn(), "NO_ACTIVE_TURN"));
        var again = until(g, "B1"); eq(again.canAct, true); eq(again.mustSkip, false); yes(g.e.executeAction({ type: "basic", targetId: "A1" }).ok, "B1 acts normally afterwards");
      });
      var g2 = go(); yes(has(g2.e.skipTurn(), "TURN_NOT_SKIPPABLE"), "a healthy actor cannot skip");
    });
    t("17. Silence and skill / ultimate locks restrict only the right actions", function () {
      var cases = [["silence", false, "ACTION_SILENCED", "ACTION_SILENCED"], ["skill_lock", false, "SKILL_LOCKED", null], ["ultimate_lock", false, null, "ULTIMATE_LOCKED"]];
      cases.forEach(function (c) {
        var g = go({ prep: function (b) { b.setResource("A1", "energy", 100); } }); fx(g, { kind: c[0], targetId: "A1", duration: 2 }); var s0 = snap(g.b), r = g.e.getCombatState("A1").restrictions; eq(r.disabled, false, c[0] + " does not disable basic attacks");
        if (c[2]) { yes(has(g.e.executeAction({ type: "skill", targetId: "B1" }), c[2]), c[0] + " blocks skills"); } if (c[3]) { yes(has(g.e.executeAction({ type: "ultimate" }), c[3]), c[0] + " blocks ultimates"); }
        eq(snap(g.b), s0, "rejections change nothing");
        if (!c[2]) { var sk = g.e.executeAction({ type: "skill", targetId: "B1" }); yes(sk.ok, c[0] + " allows skills: " + sk.error); play(g); play(g); play(g); play(g); g.e.startTurn(); }
        if (!c[3]) { var u = go({ prep: function (b) { b.setResource("A1", "energy", 100); } }); fx(u, { kind: c[0], targetId: "A1", duration: 2 }); var ur = u.e.executeAction({ type: "ultimate" }); yes(ur.ok, c[0] + " allows ultimates: " + ur.error); }
        else { var bs = go({ prep: function (b) { b.setResource("A1", "energy", 100); } }); fx(bs, { kind: c[0], targetId: "A1", duration: 2 }); yes(bs.e.executeAction({ type: "basic", targetId: "B1" }).ok, c[0] + " allows basic attacks"); }
      });
      var both = go(); fx(both, { kind: "silence", targetId: "A1", duration: 1 }); fx(both, { kind: "stun", targetId: "A1", duration: 1 }); yes(has(both.e.executeAction({ type: "basic", targetId: "B1" }), "ACTOR_STUNNED"));
    });
    t("18. Damage over time: timing, formula, expiry, lethal ticks", function () {
      var g = go({ noTurn: true }); fx(g, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 2, atkRatio: 0.5, effectId: "burn" });
      eq(g.b.getCharacter("B1").currentHP, 1000, "no damage when applied"); fx(g, { kind: "atk", targetId: "A1", duration: 5, amount: 100 }); /* a later ATK buff must not change the snapshot */
      play(g); play(g); var hp0 = g.b.getCharacter("B1").currentHP; yes(hp0 < 1000 && hp0 > 0); var s = g.e.startTurn(); eq(s.actorId, "B1"); eq(g.b.getCharacter("B1").currentHP, hp0 - 50, "tick at turn start: 200 × 0.5 × 100/200 = 50, and nothing earlier");
      var ev = g.b.getLog({ eventType: "DAMAGE_DEALT" }).slice(-1)[0]; eq(ev.data.dot, true); eq(ev.data.effectId, "burn"); eq(ev.sourceInstanceId, "A1"); eq(ev.data.damage, 50);
      yes(g.e.executeAction({ type: "basic", targetId: "A1" }).ok); eq(g.b.getEffects("B1")[0].remainingTurns, 1);
      var tick1 = g.b.getLog({ eventType: "DAMAGE_DEALT" }).filter(function (x) { return x.data.dot; }).length; eq(tick1, 1);
      until(g, "B1"); eq(g.b.getLog({ eventType: "DAMAGE_DEALT" }).filter(function (x) { return x.data.dot; }).length, 2); g.e.executeAction({ type: "basic", targetId: "A1" }); eq(g.b.getEffects("B1").length, 0, "expired after 2 ticks"); eq(countType(g.b, "EFFECT_EXPIRED"), 1);
      for (var q = 0; q < 8; q++) play(g); eq(g.b.getLog({ eventType: "DAMAGE_DEALT" }).filter(function (x) { return x.data.dot; }).length, 2, "no further ticks");
      var sh = go({ noTurn: true }); fx(sh, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 1, flat: 80 }); sh.e.startTurn(); sh.e.executeAction({ type: "basic", targetId: "B2" }); sh.e.startTurn(); sh.e.executeAction({ type: "basic", targetId: "B2" }); sh.b.setResource("B1", "shield", 30); eq(sh.e.startTurn().actorId, "B1");
      eq(sh.b.getCharacter("B1").shield, 0); eq(sh.b.getCharacter("B1").currentHP, 1000 - 10, "flat 80 × 100/200 = 40: 30 absorbed by the shield, 10 to HP"); eq(countType(sh.b, "SHIELD_ABSORBED"), 1);
      var k = go({ noTurn: true, prep: function (b) { b.setResource("B1", "hp", 30); } }); fx(k, { kind: "stun", targetId: "A1", duration: 1 }); fx(k, { kind: "stun", targetId: "A2", duration: 1 }); fx(k, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 3, atkRatio: 1 }); var lethal = until(k, "B1"); eq(lethal.defeatedAtTurnStart, true); eq(lethal.canAct, false); eq(k.b.getCharacter("B1").defeated, true); eq(k.b.getInfo().currentActorId, null); eq(k.b.getStatus(), "in_progress");
      eq(k.b.getLog({ eventType: "CHARACTER_DEFEATED" })[0].sourceInstanceId, "A1"); eq(k.b.getEffects("B1").length, 0); yes(k.b.validate().valid, JSON.stringify(k.b.validate().errors));
      var fin = go({ noTurn: true, prep: function (b) { b.setResource("B1", "hp", 10); b.markDefeated("B2"); } }); fx(fin, { kind: "stun", targetId: "A1", duration: 1 }); fx(fin, { kind: "stun", targetId: "A2", duration: 1 }); fx(fin, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 2, flat: 400 }); var e2 = until(fin, "B1"); eq(e2.battleFinished, true); eq(fin.b.getStatus(), "finished"); eq(fin.b.getResult().winnerTeamId, "A", "a damage-over-time kill decides the battle");
      yes(has(g.e.applyEffect({ kind: "damage_over_time", targetId: "B1", duration: 1 }), "BAD_AMOUNT"));
    });
    t("19. Damage immunity and status immunity", function () {
      var g = go({ prep: function (b) { b.setResource("B1", "shield", 30); b.setResource("B1", "hp", 40); } }); fx(g, { kind: "damage_immunity", targetId: "B1", duration: 1 });
      var r = basic(g, "B1"); eq(r.hits[0].damage, 0); eq(r.hits[0].defeated, false); eq(g.b.getCharacter("B1").shield, 30); eq(g.b.getCharacter("B1").currentHP, 40); eq(g.b.getLog({ eventType: "DAMAGE_DEALT" }).slice(-1)[0].data.immune, true);
      eq(g.e.dealDamage({ targetId: "B1", amount: 500 }).hit.damage, 0); until(g, "B1"); g.e.executeAction({ type: "basic", targetId: "A1" }); eq(g.b.getEffects("B1").length, 0, "immunity expires after B1's turn");
      eq(g.e.dealDamage({ targetId: "B1", amount: 25 }).hit.shieldAbsorbed, 25, "damage lands again"); eq(g.b.getCharacter("B1").shield, 5);
      var h = go({ noTurn: true }); fx(h, { kind: "status_immunity", targetId: "B1", duration: 3 });
      ["stun", "freeze", "silence", "skill_lock", "ultimate_lock"].forEach(function (k) { var x = h.e.applyEffect({ kind: k, targetId: "B1", duration: 1 }); eq(x.applied, false, k); eq(x.reason, "status_immunity"); });
      var d1 = h.e.applyEffect({ kind: "def", targetId: "B1", duration: 1, amount: -30 }); eq(d1.applied, false); eq(stat(h, "B1", "def"), 100);
      var d2 = h.e.applyEffect({ kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 1, atkRatio: 1 }); eq(d2.applied, false);
      eq(h.e.applyEffect({ kind: "atk", targetId: "B1", duration: 1, amount: 10 }).applied, true, "buffs are not blocked"); eq(countType(h.b, "EFFECT_BLOCKED"), 7);
      eq(h.e.applyEffect({ kind: "stun", targetId: "B2", duration: 1 }).applied, true, "immunity belongs to one character");
      var s = go({ prep: function (b) { b.setResource("B1", "hp", 1); } }); fx(s, { kind: "damage_immunity", targetId: "B1", duration: 2 }); eq(basic(s, "B1").defeated.length, 0);
    });
    t("20. Cleanse and dispel", function () {
      var g = go({ noTurn: true });
      fx(g, { kind: "def", targetId: "B1", duration: 3, amount: -30 }); fx(g, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 3, atkRatio: 1 }); fx(g, { kind: "stun", targetId: "B1", duration: 2 }); fx(g, { kind: "atk", targetId: "B1", duration: 3, amount: 20 });
      eq(stat(g, "B1", "def"), 70); var c = g.e.cleanse({ targetId: "B1" }); yes(c.ok, c.error); eq(c.removed.length, 3); eq(g.b.getEffects("B1").length, 1); eq(stat(g, "B1", "def"), 100); eq(stat(g, "B1", "atk"), 240, "buffs are kept");
      eq(g.e.getCombatState("B1").restrictions.disabled, false); eq(countType(g.b, "EFFECT_REMOVED"), 3);
      var d = g.e.cleanse({ targetId: "B1", positive: true }); eq(d.removed.length, 1); eq(stat(g, "B1", "atk"), 200); eq(g.b.getEffects("B1").length, 0);
      fx(g, { kind: "stun", targetId: "B2", duration: 2 }); fx(g, { kind: "def", targetId: "B2", duration: 2, amount: -10 }); eq(g.e.cleanse({ targetId: "B2", count: 1 }).removed.length, 1); eq(g.b.getEffects("B2").length, 1);
      eq(g.e.cleanse({ targetId: "B2", kinds: ["def"] }).removed.length, 1); var rm = fx(g, { kind: "atk", targetId: "A1", duration: 2, amount: 10 }); eq(g.e.removeEffect(rm.effectInstanceId).ok, true); eq(stat(g, "A1", "atk"), 200);
      yes(has(g.e.removeEffect("fx#999"), "UNKNOWN_EFFECT")); yes(has(g.e.cleanse({ targetId: "ZZ" }), "UNKNOWN_TARGET"));
    });
    t("21. Action advance and delay", function () {
      var g = go({ noTurn: true }); eq(g.e.getTimelineOrder().order.map(function (x) { return x.instanceId; }).join(), "A1,A2,B1,B2");
      var a = g.e.advanceAction({ targetId: "B2", percent: 50 }); yes(a.ok, a.error); near(a.after, 62.5); eq(g.e.getTimelineOrder().order[0].instanceId, "B2"); eq(g.e.peekNextActor().actorId, "B2"); eq(countType(g.b, "TIMELINE_ADVANCED"), 1);
      var d = g.e.delayAction({ targetId: "A1", percent: 100 }); near(d.after, 166.666666); eq(g.e.getTimelineOrder().order[3].instanceId, "A1"); eq(countType(g.b, "TIMELINE_DELAYED"), 1);
      near(g.e.advanceAction({ targetId: "B1", percent: 500 }).after, 0, "never below 0"); eq(g.e.startTurn().actorId, "B1", "AV 0 acts first");
      yes(g.e.executeAction({ type: "basic", targetId: "A1" }).ok); near(g.b.getTimelineEntry("B1").currentActionValue, 100, "reset after acting");
      var s = snap(g.b); yes(has(g.e.advanceAction({ targetId: "B1", percent: 0 }), "BAD_PERCENT")); yes(has(g.e.delayAction({ targetId: "B1", percent: -5 }), "BAD_PERCENT")); yes(has(g.e.advanceAction({ targetId: "ZZ", percent: 5 }), "UNKNOWN_TARGET")); yes(has(g.e.advanceAction(null), "BAD_INPUT")); eq(snap(g.b), s);
      g.b.markDefeated("B2"); yes(has(g.e.advanceAction({ targetId: "B2", percent: 10 }), "TARGET_DEFEATED"));
      var self = go({ noTurn: true }); self.e.startTurn(); var q = self.e.advanceAction({ targetId: "A1", percent: 30 }); eq(q.deferred, true); self.e.delayAction({ targetId: "A1", percent: 10 });
      eq(self.b.getTimelineEntry("A1").modifiers.length, 2); self.e.executeAction({ type: "basic", targetId: "B1" }); near(self.b.getTimelineEntry("A1").currentActionValue, 83.333333 - 25 + 8.333333, "applied after the reset"); eq(self.b.getTimelineEntry("A1").modifiers.length, 0);
      var skill = go({ teams: [{ teamId: "A", characters: [{ characterId: "t.buffer", instanceId: "A1" }, { characterId: "t.mid", instanceId: "A2" }] }, { teamId: "B", characters: [{ characterId: "t.mid", instanceId: "B1" }] }], prep: function (b) { b.setResource("A1", "energy", 100); } });
      var u = skill.e.executeAction({ type: "ultimate" }); yes(u.ok, u.error); near(skill.b.getTimelineEntry("A2").currentActionValue, 0, "A2 had 16.67 left; a 30 % advance brings it to 0");
    });
    t("22. SPD effects reshape future actions", function () {
      var g = go({ noTurn: true }); near(g.b.getTimelineEntry("B2").currentActionValue, 125);
      var e = fx(g, { kind: "spd", targetId: "B2", duration: 2, amount: 50 }); var en = g.b.getTimelineEntry("B2"); eq(en.speed, 120); near(en.baseActionValue, 83.333333); near(en.currentActionValue, 83.333333, "125 × 80/120 — remaining distance preserved");
      eq(g.e.getTimelineOrder().order.map(function (x) { return x.instanceId; }).join(), "A1,B2,A2,B1");
      g.e.removeEffect(e.effectInstanceId); en = g.b.getTimelineEntry("B2"); eq(en.speed, 80); near(en.currentActionValue, 125); near(en.baseActionValue, 125);
      var s = fx(g, { kind: "spd", targetId: "A1", duration: 3, amount: -50 }); near(g.b.getTimelineEntry("A1").currentActionValue, 166.666666, "slower: acts later");
      var run = go({ noTurn: true }); fx(run, { kind: "spd", targetId: "B1", duration: 9, amount: 100 }); var seq = []; for (var i = 0; i < 6; i++) seq.push(play(run));
      yes(seq.filter(function (x) { return x === "B1"; }).length >= 3, "a doubled speed acts about twice as often: " + seq.join());
      var after = go({ noTurn: true }); fx(after, { kind: "spd", targetId: "A2", duration: 9, amount: 100 }); play(after); var a2 = after.b.getTimelineEntry("A2"); near(a2.baseActionValue, 50); near(after.b.getTimelineEntry("A1").currentActionValue, 33.333333, "A2 (AV 50) acted first");
      yes(after.b.validate().valid, JSON.stringify(after.b.validate().errors));
    });
    t("23. Extra actions: priority, no timeline side effects, no double ticking", function () {
      var g = go({ noTurn: true }); fx(g, { kind: "atk", targetId: "A2", duration: 1, amount: 10 }); fx(g, { kind: "damage_over_time", targetId: "A2", sourceId: "B1", duration: 2, atkRatio: 1 });
      var gr = g.e.grantExtraAction({ targetId: "A2", sourceId: "A2" }); yes(gr.ok, gr.error); eq(gr.pending, 1); eq(g.e.peekNextActor().actorId, "A2"); eq(g.e.peekNextActor().extraTurn, true);
      var avBefore = JSON.stringify(g.b.getTimeline().map(function (e) { return e.currentActionValue; }));
      var s = g.e.startTurn(); eq(s.actorId, "A2"); eq(s.extraTurn, true); eq(s.elapsed, 0); eq(g.b.getCharacter("A2").currentHP, 1000, "no damage-over-time tick on an extra turn"); eq(g.b.getTimelineEntry("A2").actionType, "extra_turn");
      eq(JSON.stringify(g.b.getTimeline().map(function (e) { return e.currentActionValue; })), avBefore, "others' action values are untouched");
      var r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error); eq(r.extraTurn, true);
      eq(g.b.getTimelineEntry("A2").actionType, "normal"); eq(g.b.getTimelineEntry("A2").currentActionValue, 100, "an extra turn does not reset the action value"); eq(g.b.getEffects("A2").length, 2, "durations do not tick on an extra turn");
      eq(g.b.getTimelineEntry("A2").pendingExtraTurns, 0); eq(g.e.startTurn().actorId, "A1"); eq(g.b.getInfo().turnNumber, 2);
      var lim = go({ noTurn: true }); yes(lim.e.grantExtraAction({ targetId: "A1" }).ok); yes(lim.e.grantExtraAction({ targetId: "A1" }).ok); yes(has(lim.e.grantExtraAction({ targetId: "A1" }), "EXTRA_ACTION_LIMIT"), "at most 2 in a row");
      lim.e.startTurn(); lim.e.executeAction({ type: "basic", targetId: "B1" }); yes(has(lim.e.grantExtraAction({ targetId: "A1" }), "EXTRA_ACTION_LIMIT"), "1 pending + 1 already taken in this chain");
      lim.e.startTurn(); lim.e.executeAction({ type: "basic", targetId: "B1" }); eq(lim.e.startTurn().actorId, "A1", "regular order resumes"); eq(lim.e.peekNextActor().extraTurn, undefined); lim.e.executeAction({ type: "basic", targetId: "B1" });
      yes(lim.e.grantExtraAction({ targetId: "A1" }).ok, "a normal turn resets the chain");
      var d = go({ noTurn: true, prep: function (b) { b.markDefeated("B2"); } }); yes(has(d.e.grantExtraAction({ targetId: "B2" }), "TARGET_DEFEATED")); yes(has(d.e.grantExtraAction({ targetId: "ZZ" }), "UNKNOWN_TARGET"));
      var kill = go({ noTurn: true }); kill.e.grantExtraAction({ targetId: "B1" }); kill.e.dealDamage({ targetId: "B1", amount: 5000 }); eq(kill.e.startTurn().actorId, "A1", "a defeated character's pending extra action is discarded");
      var st = go({ noTurn: true }); fx(st, { kind: "stun", targetId: "A2", duration: 1 }); st.e.grantExtraAction({ targetId: "A2" }); var ss = st.e.startTurn(); eq(ss.mustSkip, true); yes(st.e.skipTurn().ok); eq(st.b.getTimelineEntry("A2").actionType, "normal");
    });
    t("24. Passive triggers: every event fires with its payload, in order", function () {
      var seen = [];
      var g = go({ noTurn: true, rng: fixed(0), prep: function (b) { b.setCurrentStat("A1", "critRate", 100); b.setResource("B1", "hp", 50); b.setResource("A1", "energy", 100); b.setResource("A2", "hp", 500); }, before: function (e) {
        EN.TRIGGER_EVENTS.forEach(function (ev) { var r = e.on(ev, function (c) { seen.push(ev + ":" + (c.sourceId || "-") + ">" + (c.targetId || "-")); }, { id: "log-" + ev }); if (!r.ok) throw new Error(r.error); });
      } });
      eq(seen.join(), "BATTLE_START:->-", "fires at start()"); seen.length = 0;
      g.e.startTurn(); eq(seen.join(), "TURN_START:A1>-"); seen.length = 0;
      var r = g.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error);
      eq(seen.join(), "BEFORE_ATTACK:A1>B1,AFTER_DEAL_DAMAGE:A1>B1,AFTER_RECEIVE_DAMAGE:A1>B1,AFTER_CRITICAL_HIT:A1>B1,AFTER_DEFEAT_ENEMY:A1>B1,AFTER_ALLY_DEFEAT:A1>B1,AFTER_ATTACK:A1>B1,TURN_END:A1>-"); seen.length = 0;
      yes(g.e.revive({ targetId: "B1", sourceId: "A2", hpPercent: 20 }).ok); eq(seen.join(), "AFTER_REVIVE:A2>B1"); seen.length = 0;
      yes(g.e.heal({ targetId: "A2", sourceId: "A1", amount: 50 }).ok); eq(seen.join(), "AFTER_HEAL:A1>A2"); seen.length = 0;
      g.e.heal({ targetId: "A2", sourceId: "A1", amount: 1000 }); g.e.heal({ targetId: "A2", sourceId: "A1", amount: 50 }); eq(seen.length, 1, "a heal that restores nothing does not fire AFTER_HEAL"); seen.length = 0;
      var u = go({ noTurn: true, rng: fixed(0.99), prep: function (b) { b.setResource("A1", "energy", 100); }, before: function (e) { ["AFTER_SKILL", "AFTER_ULTIMATE", "AFTER_ATTACK"].forEach(function (ev) { e.on(ev, function (c) { seen.push(ev + ":" + c.data.actionType); }); }); } });
      u.e.startTurn(); u.e.executeAction({ type: "skill", targetId: "B1" }); eq(seen.join(), "AFTER_ATTACK:skill,AFTER_SKILL:skill"); seen.length = 0;
      u.e.startTurn(); u.e.executeAction({ type: "basic", targetId: "B1" }); eq(seen.join(), "AFTER_ATTACK:basic", "a basic attack is not a skill"); seen.length = 0;
      var m = go({ noTurn: true, prep: function (b) { b.setResource("A1", "energy", 100); }, before: function (e) { e.on("AFTER_ULTIMATE", function (c) { seen.push("ULT:" + c.data.skillId + ":" + c.targetIds.join("/")); }); } }); m.e.startTurn(); m.e.executeAction({ type: "ultimate" }); eq(seen.join(), "ULT:ult:B1/B2");
    });
    t("25. Trigger registration, filters, priority, limits, removal", function () {
      var calls = [];
      var g = go({ noTurn: true, before: function (e) {
        yes(has(e.on("NOPE", function () {}), "UNKNOWN_EVENT")); yes(has(e.on("TURN_START", 5), "BAD_HANDLER")); yes(has(e.on("TURN_START", function () {}, { ownerId: "ZZ" }), "UNKNOWN_OWNER")); yes(has(e.on("TURN_START", function () {}, { relation: "x" }), "BAD_OPTIONS"));
        yes(has(e.on("TURN_START", function () {}, { limitPerTurn: 0 }), "BAD_OPTIONS")); yes(e.on("TURN_START", function () { calls.push("dup"); }, { id: "dup" }).ok); yes(has(e.on("TURN_START", function () {}, { id: "dup" }), "DUPLICATE_HANDLER"));
        e.on("TURN_START", function () { calls.push("low"); }, { priority: -1, id: "low" }); e.on("TURN_START", function () { calls.push("high"); }, { priority: 10, id: "high" });
        e.on("TURN_START", function () { calls.push("self"); }, { ownerId: "A1", relation: "self", id: "self" }); e.on("TURN_START", function () { calls.push("ally"); }, { ownerId: "A2", relation: "ally", id: "ally" }); e.on("TURN_START", function () { calls.push("enemy"); }, { ownerId: "B1", relation: "enemy", id: "enemy" });
        e.on("TURN_START", function () { calls.push("sa"); }, { ownerId: "A1", relation: "self_or_ally", id: "sa" }); e.on("TURN_START", function () { calls.push("once"); }, { once: true, id: "once" }); e.on("TURN_START", function () { calls.push("when"); }, { when: function (c) { return c.sourceId === "B1"; }, id: "when" });
      } });
      g.e.startTurn(); eq(calls.join(), "high,dup,self,ally,enemy,sa,once,low", "priority first (default 0, low = -1 last), then registration order; relation filters by the event's source"); calls.length = 0;
      g.e.executeAction({ type: "basic", targetId: "B1" }); calls.length = 0; g.e.startTurn(); eq(calls.indexOf("once"), -1, "once fires a single time"); eq(calls.indexOf("when"), -1); calls.length = 0;
      var lim = go({ noTurn: true, before: function (e) { e.on("AFTER_ATTACK", function () { calls.push("L"); }, { limitPerBattle: 2 }); e.on("TURN_END", function () { calls.push("T"); }, { limitPerTurn: 1, id: "t1" }); e.on("AFTER_ATTACK", function () { calls.push("X"); }, { id: "x" }); } });
      for (var i = 0; i < 4; i++) play(lim); eq(calls.filter(function (x) { return x === "L"; }).length, 2, "limitPerBattle"); eq(calls.filter(function (x) { return x === "X"; }).length, 4); eq(lim.e.off("x").ok, true); yes(has(lim.e.off("x"), "UNKNOWN_HANDLER"));
      play(lim); eq(calls.filter(function (x) { return x === "X"; }).length, 4, "off() removes the handler"); eq(lim.e.getTriggers().some(function (h) { return h.id === "x"; }), false);
      var dead = go({ noTurn: true, before: function (e) { e.on("AFTER_ALLY_DEFEAT", function () { calls.push("deadowner"); }, { ownerId: "B1", relation: "any" }); e.on("AFTER_RECEIVE_DAMAGE", function () { calls.push("whileDead"); }, { ownerId: "B1", whileDefeated: true }); } });
      calls.length = 0; dead.e.dealDamage({ targetId: "B1", amount: 9999 }); yes(calls.indexOf("whileDead") !== -1); yes(calls.indexOf("deadowner") === -1, "a defeated owner's handler is skipped unless whileDefeated");
      var tgt = go({ noTurn: true, before: function (e) { e.on("AFTER_HEAL", function (c) { calls.push("healed:" + c.targetId); }, { ownerId: "A2", relation: "self", subject: "target" }); } });
      calls.length = 0; tgt.b.setResource("A1", "hp", 10); tgt.b.setResource("A2", "hp", 10); tgt.e.heal({ targetId: "A1", amount: 5 }); tgt.e.heal({ targetId: "A2", amount: 5 }); eq(calls.join(), "healed:A2", "subject:'target' re-points the relation filter");
    });
    t("26. Recursion, ping-pong, depth, budget and extra-action loops are all bounded", function () {
      var calls = 0;
      var a = go({ noTurn: true, before: function (e) { e.on("AFTER_DEAL_DAMAGE", function (c) { calls++; c.api.dealDamage({ sourceId: c.ownerId, targetId: "B2", amount: 1 }); }, { ownerId: "A1", id: "echo" }); } });
      a.e.startTurn(); var r = a.e.executeAction({ type: "basic", targetId: "B1" }); yes(r.ok, r.error); eq(calls, 1, "a handler never re-enters itself"); eq(a.b.getCharacter("B2").currentHP, 999); yes(countType(a.b, "TRIGGER_SUPPRESSED") >= 1); yes(a.b.validate().valid);
      var pp = 0; a = go({ noTurn: true, before: function (e) {
        e.on("AFTER_HEAL", function (c) { pp++; c.api.heal({ targetId: "A2", amount: 10 }); }, { id: "h1", when: function (c) { return c.targetId === "A1"; } });
        e.on("AFTER_HEAL", function (c) { pp++; c.api.heal({ targetId: "A1", amount: 10 }); }, { id: "h2", when: function (c) { return c.targetId === "A2"; } }); } });
      a.b.setResource("A1", "hp", 100); a.b.setResource("A2", "hp", 100); a.e.heal({ targetId: "A1", amount: 10 }); eq(pp, 2, "A→B→A is cut at the second visit of the same handler"); yes(countType(a.b, "TRIGGER_SUPPRESSED") >= 1);
      var chain = 0, ids = []; for (var k = 0; k < 10; k++) ids.push(k);
      a = go({ noTurn: true, before: function (e) { ids.forEach(function (k) { e.on("AFTER_HEAL", function (c) { chain++; c.api.heal({ targetId: "A1", amount: 1 }); }, { id: "d" + k }); }); } });
      a.b.setResource("A1", "hp", 100); a.e.heal({ targetId: "A1", amount: 1 }); yes(chain <= 64 && chain >= 1, "bounded by the per-operation budget: " + chain); yes(countType(a.b, "TRIGGER_SUPPRESSED") >= 1); eq(a.b.validate().valid, true);
      var depthOnly = 0; a = go({ noTurn: true, limits: { maxTriggerDepth: 1, maxTriggersPerWindow: 1000 }, before: function (e) { for (var q = 0; q < 6; q++) (function (q) { e.on("AFTER_HEAL", function (c) { depthOnly++; c.api.heal({ targetId: "A1", amount: 1 }); }, { id: "dd" + q }); })(q); } });
      a.b.setResource("A1", "hp", 100); a.e.heal({ targetId: "A1", amount: 1 }); yes(a.b.getLog({ eventType: "TRIGGER_SUPPRESSED" }).some(function (x) { return x.data.reason === "depth"; }), "depth guard fired"); yes(depthOnly < 100, "bounded: " + depthOnly);
      var inv = 0; a = go({ noTurn: true, limits: { maxTriggersPerWindow: 5, maxTriggerDepth: 9 }, before: function (e) { for (var w = 0; w < 20; w++) e.on("TURN_START", function () { inv++; }, { id: "w" + w }); } });
      a.e.startTurn(); eq(inv, 5, "per-operation handler budget"); yes(a.b.getLog({ eventType: "TRIGGER_SUPPRESSED" }).some(function (x) { return x.data.reason === "budget"; }));
      var turns = []; a = go({ noTurn: true, before: function (e) { e.on("TURN_END", function (c) { if (c.sourceId === "A1") c.api.grantExtraAction({ targetId: "A1" }); }, { id: "again" }); } });
      for (var n = 0; n < 6 && a.b.getStatus() === "in_progress"; n++) { var s = a.e.startTurn(); turns.push(s.actorId + (s.extraTurn ? "*" : "")); a.e.executeAction({ type: "basic", targetId: foe(a.b, s.actorId) }); }
      eq(turns.join(), "A1,A1*,A1*,A2,B1,B2", "an always-extra-action passive is capped at 2 extra actions per normal turn");
      var rl = go({ noTurn: true, prep: function (b) { b.markDefeated("B1"); }, before: function (e) { e.on("AFTER_REVIVE", function (c) { c.api.revive({ targetId: c.targetId }); }, { id: "again" }); } });
      yes(rl.e.revive({ targetId: "B1" }).ok); eq(countType(rl.b, "CHARACTER_REVIVED"), 1, "a revival cannot re-trigger itself"); eq(rl.b.getCharacter("B1").reviveState.reviveCount, 1);
      var win2 = go({ noTurn: true, prep: function (b) { b.markDefeated("B1"); b.updateReviveState("B1", { maxRevives: 5 }); }, before: function (e) {
        e.on("AFTER_REVIVE", function (c) { c.api.dealDamage({ targetId: c.targetId, amount: 9999 }); }, { ownerId: "A1", id: "killer" });
        e.on("AFTER_ALLY_DEFEAT", function (c) { c.api.revive({ targetId: c.targetId }); }, { ownerId: "B2", relation: "ally", id: "rez" }); } });
      yes(win2.e.revive({ targetId: "B1" }).ok); eq(win2.b.getCharacter("B1").reviveState.reviveCount, 1, "one revival per operation, even with room left in maxRevives"); eq(win2.b.getCharacter("B1").defeated, true);
      yes(win2.b.getLog({ eventType: "TRIGGER_ERROR" }).length === 0); yes(win2.b.validate().valid);
      var x = go({ noTurn: true, before: function (e) { e.on("TURN_START", function () { throw new Error("boom"); }, { id: "bad" }); e.on("TURN_START", function () { calls = -1; }, { id: "after-bad" }); } });
      calls = 0; var sx = x.e.startTurn(); yes(sx.ok, "a throwing handler never breaks the turn"); eq(calls, -1, "later handlers still run"); eq(countType(x.b, "TRIGGER_ERROR"), 1); yes(x.b.validate().valid);
    });
    t("27. Skill data drives the mechanics (heal, team heal + buff, revive, stun, def-down + DoT, advance + energy + SP)", function () {
      var teams = [{ teamId: "A", characters: [{ characterId: "t.healer", instanceId: "H" }, { characterId: "t.reviver", instanceId: "R" }, { characterId: "t.ctrl", instanceId: "C" }] },
                   { teamId: "B", characters: [{ characterId: "t.mid", instanceId: "B1" }, { characterId: "t.slow", instanceId: "B2" }] }];
      var g = go({ teams: teams, noTurn: true, prep: function (b) { b.setResource("C", "hp", 400); b.setResource("C", "energy", 100); b.setResource("H", "energy", 100); } });
      yes(has(g.e.executeAction({ type: "skill", targetId: "C" }), "NO_ACTIVE_TURN"));
      until(g, "C"); var cs = g.e.executeAction({ type: "skill", targetId: "B1" }); yes(cs.ok, cs.error); eq(cs.hits[0].damage, 100); eq(cs.effectResults[0].type, "debuff"); eq(g.e.getCombatState("B1").restrictions.disabledBy, "stun");
      until(g, "H"); var hs = g.e.executeAction({ type: "skill", targetId: "C" }); yes(hs.ok, hs.error); eq(hs.effectResults[0].healed, 300, "30 % of C's 1000 max HP"); eq(g.b.getCharacter("C").currentHP, 700); eq(hs.multiplierSource, "none");
      yes(has(g.e.executeAction({ type: "skill", targetId: "B1" }), "NO_ACTIVE_TURN"));
      var cu = until(g, "C"); var ur = g.e.executeAction({ type: "ultimate" }); yes(ur.ok, ur.error);
      eq(stat(g, "B1", "def"), 70); eq(stat(g, "B2", "def"), 70); var burn = g.b.getEffects("B1").filter(function (e) { return e.effectId === "burn"; }); eq(burn.length, 1); eq(burn[0].value.atkSnapshot, 200); eq(burn[0].effectType, "damage_over_time");
      var rev = go({ teams: teams, noTurn: true, prep: function (b) { b.markDefeated("C"); } });
      until(rev, "R"); yes(has(rev.e.executeAction({ type: "skill", targetId: "B1" }), "NOT_AN_ALLY")); yes(has(rev.e.executeAction({ type: "skill", targetId: "H" }), "TARGET_NOT_DEFEATED")); yes(has(rev.e.executeAction({ type: "skill" }), "MISSING_TARGET"));
      var rvs = rev.e.executeAction({ type: "skill", targetId: "C" }); yes(rvs.ok, rvs.error); eq(rvs.effectResults[0].hp, 400); eq(rev.b.getCharacter("C").currentHP, 400); eq(rev.b.getCharacter("C").alive, true); eq(rev.b.getCharacter("C").reviveState.reviveCount, 1);
      var heal2 = go({ teams: teams, noTurn: true, prep: function (b) { b.setResource("H", "energy", 100); b.setResource("C", "hp", 500); b.setResource("R", "hp", 500); b.markDefeated("B2"); } });
      until(heal2, "H"); var u = heal2.e.executeAction({ type: "ultimate" }); yes(u.ok, u.error);
      eq(u.effectResults.filter(function (e) { return e.type === "heal"; }).length, 3); eq(u.effectResults.filter(function (e) { return e.type === "buff"; }).length, 3);
      eq(heal2.b.getCharacter("C").currentHP, 600); eq(stat(heal2, "C", "atk"), 240); eq(stat(heal2, "H", "atk"), 240);
      var tl = go({ teams: [{ teamId: "A", characters: [{ characterId: "t.buffer", instanceId: "A1" }, { characterId: "t.slow", instanceId: "A2" }] }, { teamId: "B", characters: [{ characterId: "t.mid", instanceId: "B1" }] }], prep: function (b) { b.setResource("A1", "energy", 100); b.setResource("A2", "sp", 0); } });
      var tr = tl.e.executeAction({ type: "ultimate" }); yes(tr.ok, tr.error); eq(tl.b.getCharacter("A2").currentSP, 1); eq(tl.b.getCharacter("A2").currentEnergy, 30); eq(tl.b.getCharacter("A1").currentEnergy, 30, "ultimate cost 100 spent, then +30 from the energy_mod on itself"); eq(tr.effectResults.filter(function (e) { return e.type === "advance_forward"; }).length, 2);
      var bad = go({ teams: teams, noTurn: true, prep: function (b) { b.markDefeated("C"); } }); until(bad, "R"); var bs = snap(bad.b); yes(has(bad.e.executeAction({ type: "skill", targetId: "B1" }), "NOT_AN_ALLY")); eq(snap(bad.b), bs, "rejected actions change nothing");
    });
    t("28. Snapshot compatibility with effects, revival and extra actions", function () {
      var clock = function () { return 5; }, g = go({ noTurn: true, matchId: "snap-2d", now: clock }); fx(g, { kind: "atk", targetId: "A1", sourceId: "A2", duration: 3, amount: 25 }); fx(g, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 3, atkRatio: 0.5 }); fx(g, { kind: "spd", targetId: "B2", duration: 2, amount: 25 });
      g.e.grantExtraAction({ targetId: "A2" }); g.b.markDefeated("B2"); g.e.revive({ targetId: "B2", hpPercent: 60 }); play(g); play(g);
      var s = g.b.getSnapshot(), vr = BS.validateSnapshot(s, { characterDB: db }); yes(vr.valid, JSON.stringify(vr.errors)); var js = JSON.parse(JSON.stringify(s)); yes(BS.validateSnapshot(js, { characterDB: db }).valid, "JSON round-trip");
      var rb = BS.restore(js, { characterDB: db, now: clock }); yes(rb.ok, rb.error); eq(JSON.stringify(rb.battle.getSnapshot()), JSON.stringify(s)); var re = EN.attach(rb.battle, { characterDB: db, rng: fixed(0.99) }); yes(re.ok, re.error);
      var live = []; var rest = []; for (var i = 0; i < 6; i++) { live.push(play(g)); rest.push(play({ b: rb.battle, e: re.engine })); }
      eq(live.join(), rest.join(), "a restored battle plays on exactly like the original"); eq(snap(g.b), JSON.stringify(rb.battle.getSnapshot()));
      eq(rb.battle.getCharacter("A1").statModifiers.atk, 50); eq(rb.battle.getCharacter("A1").baseStats.atk, 200);
    });
    t("29. Seeded RNG: reproducible, and no random draws outside hits", function () {
      function run(seed, counter) {
        var raw = EN.createSeededRng(seed).rng, rng = function () { counter.n++; return raw(); };
        var g = go({ matchId: "det", now: function () { return 7; }, noTurn: true, rng: rng, rules: "standard", prep: function (bt) { ["A1", "A2", "B1", "B2"].forEach(function (id) { bt.setCurrentStat(id, "critRate", 50); }); } });
        fx(g, { kind: "atk", targetId: "A1", duration: 3, amount: 30 }); fx(g, { kind: "damage_over_time", targetId: "B1", sourceId: "A1", duration: 3, atkRatio: 0.4 }); fx(g, { kind: "stun", targetId: "B2", duration: 1 });
        g.e.heal({ targetId: "A2", amount: 10 }); g.e.gainResource({ targetId: "A1", resource: "energy", amount: 10 }); g.e.advanceAction({ targetId: "B2", percent: 20 }); g.e.grantExtraAction({ targetId: "A2" });
        var hits = 0; for (var i = 0; i < 10 && g.b.getStatus() === "in_progress"; i++) { var s = g.e.startTurn(); if (s.defeatedAtTurnStart) continue; if (s.mustSkip) { g.e.skipTurn(); continue; } var r = g.e.executeAction({ type: "basic", targetId: foe(g.b, s.actorId) }); hits += r.hits.length; }
        return { snap: snap(g.b), hits: hits };
      }
      var c1 = { n: 0 }, c2 = { n: 0 }, c3 = { n: 0 }, a = run(5, c1), b = run(5, c2), d = run(6, c3);
      eq(a.snap, b.snap, "same seed → identical battle"); yes(a.snap !== d.snap, "different seed → different battle"); eq(c1.n, a.hits, "exactly one random draw per hit — effects, DoT, healing, resources, timeline and triggers draw none"); eq(c2.n, b.hits);
    });
    t("30. Failed operations leave the state untouched", function () {
      var g = go({ prep: function (b) { b.markDefeated("B2"); } }), s0 = snap(g.b);
      var bad = [g.e.applyEffect(null), g.e.applyEffect({ kind: "atk" }), g.e.removeEffect(3), g.e.cleanse(5), g.e.dealDamage({ targetId: "B1" }), g.e.dealDamage({ targetId: "B1", amount: 1, multiplier: 1 }), g.e.dealDamage({ targetId: "B2", amount: 1 }),
        g.e.heal(null), g.e.healTeam({}), g.e.revive({ targetId: "B1" }), g.e.revive(null), g.e.gainResource(null), g.e.advanceAction(), g.e.grantExtraAction({}), g.e.recalculateStats("ZZ"), g.e.getCombatState("ZZ")];
      bad.forEach(function (r, i) { yes(r.ok === false, "should fail #" + i); }); eq(snap(g.b), s0);
      var b = mk(), bw = Object.assign({}, b, { setResource: function () { return { ok: false, errors: [{ code: "INJECTED", field: "x", message: "boom", text: "x: boom" }], error: "x: boom" }; } });
      var ew = EN.attach(bw, { characterDB: db, rng: fixed(0.99) }).engine; yes(ew.start().ok); var before = snap(b); var r = ew.dealDamage({ targetId: "B1", amount: 10 });
      yes(has(r, "INJECTED"), JSON.stringify(r.errors)); eq(r.rolledBack, true); eq(snap(b), before, "a failure in the middle of a mechanic rolls everything back");
      var h = go({ prep: function (bt) { bt.setResource("A1", "hp", 10); } }), s1 = snap(h.b); h.e.on("AFTER_HEAL", function (c) { c.api.applyEffect({ kind: "atk", targetId: c.targetId, duration: 1, amount: 5 }); });
      yes(h.e.heal({ targetId: "A1", amount: 5 }).ok); eq(h.b.getEffects("A1").length, 1, "handler effects are part of the same operation");
      yes(has(g.e.applyEffect({ kind: "atk", targetId: "B2", duration: 1, amount: 5 }), "TARGET_DEFEATED"));
      var done = go({ prep: function (bt) { bt.setResource("B1", "hp", 1); bt.markDefeated("B2"); } }); basic(done, "B1"); eq(done.b.getStatus(), "finished"); yes(has(done.e.applyEffect({ kind: "atk", targetId: "A1", duration: 1, amount: 5 }), "BATTLE_NOT_IN_PROGRESS")); yes(has(done.e.heal({ targetId: "A1", amount: 5 }), "BATTLE_NOT_IN_PROGRESS"));
    });
    t("31. Dealing damage outside actions keeps victory and defeat rules", function () {
      var g = go({ noTurn: true, rng: fixed(0.5) }); var d = g.e.dealDamage({ sourceId: "A1", targetId: "B1", multiplier: 2 }); yes(d.ok, d.error); eq(d.hit.damage, 200); eq(g.b.getCharacter("B1").currentHP, 800);
      var ig = g.e.dealDamage({ sourceId: "A1", targetId: "B1", multiplier: 1, ignoreDefense: true }); eq(ig.hit.damage, 200); eq(g.e.dealDamage({ targetId: "B1", amount: 50 }).hit.damage, 50);
      g.b.setResource("B2", "shield", 100); var sh = g.e.dealDamage({ targetId: "B2", amount: 130 }); eq(sh.hit.shieldAbsorbed, 100); eq(sh.hit.hpDamage, 30);
      g.e.dealDamage({ targetId: "B1", amount: 5000 }); eq(g.b.getStatus(), "in_progress"); var f = g.e.dealDamage({ targetId: "B2", amount: 5000 }); eq(f.battleFinished, true); eq(g.b.getStatus(), "finished"); eq(g.b.getResult().winnerTeamId, "A");
      eq(g.b.getLog({ eventType: "CHARACTER_DEFEATED" }).length, 2); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors)); eq(countType(g.b, "MATCH_FINISHED"), 1);
    });
    t("32. Character database and Original Game data stay untouched", function () {
      var shared = JSON.stringify(base.CharacterDB.getAll()), temp = JSON.stringify(db.getAll());
      var g = go({ rules: "standard" }); fx(g, { kind: "atk", targetId: "A1", duration: 1, amount: 10 }); g.e.heal({ targetId: "A1", amount: 1 }); basic(g, "B1"); play(g); play(g);
      var r = BS.create({ mode: "test", teams: [{ characters: ["hsr.acheron"] }, { characters: ["hsr.firefly"] }] }); yes(r.ok, r.error); var e = EN.attach(r.battle, { rng: fixed(0.99) }).engine; yes(e.start().ok);
      yes(e.applyEffect({ kind: "def", targetId: r.battle.getCharacters()[0].instanceId, duration: 1, amount: 10 }).ok);
      eq(JSON.stringify(base.CharacterDB.getAll()), shared, "shared database changed"); eq(JSON.stringify(db.getAll()), temp, "fixture database changed");
      var c = base.CharacterDB.get("hsr.acheron"); eq(c.baseStats.def, JSON.parse(shared).filter(function (x) { return x.id === "hsr.acheron"; })[0].baseStats.def);
    });
    t("33. Effects module is pure and consistent", function () {
      var stored = [{ stackCount: 2, value: { kind: "atk", mode: "percent", amount: 10 } }, { stackCount: 1, value: { kind: "atk", mode: "flat", amount: 5 } }, { stackCount: 1, value: { kind: "crit_dmg", mode: "flat", amount: 20 } }, { stackCount: 3, value: { kind: "damage_dealt", mode: "percent", amount: 4 } }];
      var d = FX.statDeltas(stored, { atk: 200, def: 100, spd: 100, critRate: 5, critDmg: 50 }); eq(d.atk, 45); eq(d.critDmg, 20); eq(d.def, 0); eq(FX.multiplierPct(stored, "damage_dealt"), 12); eq(FX.multiplierPct(stored, "damage_received"), 0);
      var rs = FX.restrictions([{ effectType: "crowd_control", value: { kind: "silence" } }, { effectType: "crowd_control", value: { kind: "ultimate_lock" } }]); eq(rs.disabled, false); eq(rs.blocked.skill, true); eq(rs.blocked.ultimate, true); eq(rs.blockedBy.skill, "silence"); eq(rs.blocked.basic, false);
      eq(FX.restrictions([{ effectType: "crowd_control", value: { kind: "freeze" } }]).disabledBy, "freeze"); eq(FX.category("stun"), "control"); eq(FX.category("damage_over_time"), "dot"); eq(FX.category("zzz"), null);
      eq(EN.Damage.calculate({ atk: 200, def: 100, multiplier: 1, dealtPct: 50, receivedPct: -50 }).damage, 75); eq(EN.Damage.calculate({ atk: 200, def: 100, multiplier: 1, dealtPct: -500 }).damage, 0); yes(has(EN.Damage.calculate({ atk: 1, def: 0, multiplier: 1, dealtPct: NaN }), "BAD_INPUT"));
      eq(EN.Damage.calculate({ atk: 200, def: 100, multiplier: 1 }).afterDefense, 100, "unchanged without modifiers");
      var b = FX.build({ kind: "atk", amount: 10, duration: 2, metadata: { kind: "evil", note: 1 } }); yes(b.ok); eq(b.def.metadata.kind, "atk", "reserved metadata keys cannot be overridden"); eq(b.def.metadata.note, 1);
    });
    t("34. All previous tests still pass", function () {
      var a = base.DevTests.run(), b = base.DevTests.runBattleState(), c = base.DevTests.runBattleEngine();
      eq(a.failed, 0, "Phase 2A failures"); eq(b.failed, 0, "Phase 2B failures"); eq(c.failed, 0, "Phase 2C failures: " + c.results.filter(function (x) { return !x.pass; }).map(function (x) { return x.name + " — " + x.error; }).join(" | "));
      eq(a.total, 25); eq(b.total, 30); eq(c.total, 28);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 2D diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAll() {
    var a = base.DevTests.run(), b = base.DevTests.runBattleState(), c = base.DevTests.runBattleEngine(), d = runCombatTests();
    return { passed: a.passed + b.passed + c.passed + d.passed, failed: a.failed + b.failed + c.failed + d.failed, total: a.total + b.total + c.total + d.total, phase2A: a, phase2B: b, phase2C: c, phase2D: d };
  }
  var ns = {}; Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.DevTests = Object.freeze({ run: base.DevTests.run, runBattleState: base.DevTests.runBattleState, runBattleEngine: base.DevTests.runBattleEngine, runCombatMechanics: runCombatTests, runAll: runAll });
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: leave the earlier phases untouched */ }
})(window);
