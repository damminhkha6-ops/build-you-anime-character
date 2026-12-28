
/* =====================================================================================
   GACHA ARENA — PHASE 3C: JING YUAN (third playable character) + reusable SUMMON SYSTEM
   -------------------------------------------------------------------------------------
   Jing Yuan is plain data in the Character Database (see JING_YUAN_PLAYABLE). Lightning-Lord, his summon, is executed by generic code:
     * BattleEngine     : summons share the speed-based timeline (registerSummonHandler, summon turns resolved inside startTurn(), summons are
                          retired when the battle finishes); no second engine, no character name in the engine
     * GachaArena.Summons: archetype registry ("random_multi_hit"), create / addHits / setSpeed / deactivate / reactivate / describe
     * CharacterSkills  : mechanic behavior "summon_companion", trigger action "summon_owner_state", skill action "summon_add_hits",
                          session.getSummons()
   Dev tests  : GachaArena.DevTests.runJingYuan()   Phase 3C tests
                GachaArena.DevTests.runAll()        2A + 2B + 2C + 2D + 3A + 3B + 3C
   Nothing runs at page load except registering this module. No UI, no animation, no DOM access.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.Summons || !base.CharacterSkills || !base.CharacterSkills.Actions.has("summon_add_hits") || !base.DevTests || !base.DevTests.runFirefly || base.DevTests.runJingYuan) return;
  var EN = base.BattleEngine, BS = base.BattleState, CS = base.CharacterSkills, SM = base.Summons;

  function runJingYuanTests(previous) {
    var results = [], shared = base.CharacterDB;
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function cut(v) { var x = JSON.stringify(v); return x && x.length > 220 ? x.slice(0, 220) + "…" : x; }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + cut(a) + ", wanted " + cut(b) + ")"); }
    function near(a, b, m) { if (typeof a !== "number" || Math.abs(a - b) > 1e-4) throw new Error((m || "expected close") + " (got " + cut(a) + ", wanted " + cut(b) + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function has(res, code) { return !!res && res.ok === false && res.errors.some(function (x) { return x.code === code; }); }
    function fixed(v) { return function () { return v; }; }
    function D(atk, mult, def) { return Math.round(atk * mult * 100 / (100 + def)); }
    function jc(v) { return JSON.parse(JSON.stringify(v)); }
    /* a scripted RNG: values pushed into q are used first (in order), then 0.99 (never crits, always the LAST enemy) */
    function scripted() { var q = []; var f = function () { return q.length ? q.shift() : 0.99; }; f.q = q; return f; }

    /* ---------- fixtures ---------- */
    var STD = [
      { id: "basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
      { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 1, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] },
      { id: "ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [{ id: "dmg", type: "damage", value: 3, target: "all_enemies" }] }];
    function dummy(id, spd, hp, extra) {
      return Object.assign({ id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "tank", rarity: 5, dataStatus: "placeholder", sourceNote: "Phase 3C test fixture",
        baseStats: { hp: hp || 100000, atk: 100, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: { start: 0, max: 100, ultCost: 100 }, skills: STD }, extra || {});
    }
    /* A NON-Jing-Yuan character that reuses the generic summon system with completely different data (proves reuse). */
    var CONJURER = dummy("t.conjurer", 120, 2000, {
      baseStats: { hp: 2000, atk: 200, def: 100, spd: 120, critRate: 0, critDmg: 50 },
      uniqueMechanics: [{ id: "wisp", type: "summon_companion", config: { summonType: "spark_wisp", archetype: "random_multi_hit", label: "Spark Wisp", maxHP: 1,
        baseSpeed: 50, speedPerExtraHit: 5, baseHits: 2, maxHits: 4, hitMultiplier: 0.5, splashMultiplier: 0, splashCanCrit: false } }],
      skills: [STD[0], STD[1], STD[2],
        { id: "cj.passive", name: "Wisp", type: "passive", targetType: "none", mechanicRef: "wisp", effects: [] }] });
    function makeDb(extra) {
      var seed = [shared.get("hsr.acheron"), shared.get("hsr.firefly"), shared.get("hsr.jing-yuan"), dummy("t.foe", 1), dummy("t.wall", 1, 100000), dummy("t.frail", 1, 1), CONJURER].concat(extra || []);
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: seed });
      var rep = d.getReport(); if (rep.rejected.length) throw new Error("fixture rejected: " + JSON.stringify(rep.rejected[0]));
      return d;
    }
    var db = makeDb();
    function jy(id) { return { characterId: "hsr.jing-yuan", instanceId: id || "JY1" }; }
    function ach(id) { return { characterId: "hsr.acheron", instanceId: id || "AC1" }; }
    function ff(id) { return { characterId: "hsr.firefly", instanceId: id || "FF1" }; }
    function foe(id, cid) { return { characterId: cid || "t.foe", instanceId: id }; }
    function foes(n, cid) { var o = []; for (var i = 1; i <= n; i++) o.push(foe("F" + i, cid)); return o; }
    function teams(a, b) { return [{ teamId: "A", teamName: "Team A", characters: a }, { teamId: "B", teamName: "Team B", characters: b }]; }
    function go(o) {
      o = o || {}; var d = o.db || db;
      var r = BS.create({ mode: "test", characterDB: d, teams: o.teams || teams([jy()], foes(3)) }); yes(r.ok, r.error);
      if (o.prep) o.prep(r.battle);
      var a = CS.attachEngine(r.battle, { rng: o.rng || fixed(0.99), resourceRules: o.rules }, { characterDB: d });
      if (o.expectFail) return { r: a, b: r.battle };
      yes(a.ok, a.error);
      if (o.noStart) return { b: r.battle, e: a.engine, s: a.session };
      var s = a.engine.start(); yes(s.ok, s.error);
      return { b: r.battle, e: a.engine, s: a.session, start: s };
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function C(g, id) { return g.b.getCharacter(id || "JY1"); }
    function turn(g) { var s = g.e.startTurn(); yes(s.ok, s.error); return s; }
    function basicOn(g, tid) { var r = g.e.executeAction({ type: "basic", targetId: tid || "F1" }); yes(r.ok, r.error); return r; }
    function act(g, a) { var r = g.e.executeAction(a); yes(r.ok, r.error); return r; }
    function logs(g, ty) { return g.b.getLog({ eventType: ty }); }
    function lord(g, ownerId) { var l = g.s.getSummons(ownerId || "JY1"); yes(l.ok && l.summons.length >= 1, "no summon"); return l.summons[0]; }
    function fast(b) { b.setCurrentStat("JY1", "spd", 1000); }   /* JY acts every 10 AV, so several of his turns fit before Lightning-Lord's first attack */
    function setSP(g, n, id) { yes(g.b.setResource(id || "JY1", "sp", n).ok); }
    function setE(g, n, id) { yes(g.b.setResource(id || "JY1", "energy", n).ok); }
    /* JY1 takes its turn and uses the skill (needs SP) */
    function skillTurn(g) { turn(g); setSP(g, 3); return act(g, { type: "skill" }); }
    function ultTurn(g) { turn(g); setE(g, 130); return act(g, { type: "ultimate" }); }
    /* run until `id` is the current actor; everybody else attacks a foe / JY with a plain Basic Attack */
    function until(g, id, tid) {
      for (var i = 0; i < 60; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error); if (s.battleFinished) throw new Error("battle finished while waiting for " + id); if (s.actorId === id) return s;
        var me = g.b.getCharacter(s.actorId), tgt = me.teamId === "A" ? (tid || "F1") : "JY1";
        var r = g.e.executeAction({ type: "basic", targetId: tgt }); yes(r.ok, r.error);
      }
      throw new Error("actor " + id + " never came up");
    }
    function fx(g, spec) { var r = g.e.applyEffect(spec); yes(r.ok, r.error); return r; }
    function dmgLogs(g, since) { return g.b.getLog({ eventType: "DAMAGE_DEALT", sinceSequence: since || 0 }); }
    function lastSeq(g) { return g.b.getLogInfo().nextSequence - 1; }

    /* ---------- 1. data ---------- */
    t("1. Jing Yuan's database entry is a complete playable kit (no placeholder)", function () {
      var j = shared.get("hsr.jing-yuan"); yes(j, "Jing Yuan missing"); eq(j.name, "Jing Yuan"); eq(j.element, "lightning"); eq(j.rarity, 5); eq(j.gameId, "hsr");
      yes(j.dataStatus !== "placeholder", "dataStatus must no longer be placeholder"); eq(j.skills.length, 5);
      var by = {}; j.skills.forEach(function (s) { by[s.id] = s; });
      eq(by["jingyuan.basic"].name, "Glistening Light"); eq(by["jingyuan.skill"].name, "Rifting Zenith"); eq(by["jingyuan.ult"].name, "Lightbringer"); eq(by["jingyuan.passive"].name, "Prana Extirpated");
      eq(by["jingyuan.basic"].targetType, "single_enemy"); eq(by["jingyuan.skill"].targetType, "all_enemies"); eq(by["jingyuan.ult"].targetType, "all_enemies");
      eq(by["jingyuan.skill"].spCost, 1); eq(by["jingyuan.basic"].spCost, 0); eq(by["jingyuan.ult"].energyCost, 130); eq(j.energy.max, 130); eq(j.energy.ultCost, 130);
      var js = JSON.stringify([j.skills, j.uniqueMechanics, j.baseStats, j.energy]); yes(js.indexOf("placeholder") === -1 && js.indexOf("null") === -1, "no placeholder flags or null values may remain");
      yes(CS.validateDefinition(j).valid, JSON.stringify(CS.validateDefinition(j).errors));
      eq(shared.count(), 10); yes(shared.getReport().rejected.length === 0, "seed must load without rejections");
    });
    t("2. Every number of the kit lives in character data (summon and multipliers are configurable)", function () {
      var j = shared.get("hsr.jing-yuan"), c = j.uniqueMechanics[0].config;
      eq(j.uniqueMechanics.length, 1); eq(j.uniqueMechanics[0].type, "summon_companion"); eq(c.summonType, "lightning_lord"); eq(c.archetype, "random_multi_hit");
      eq(c.baseHits, 3); eq(c.maxHits, 10); eq(c.baseSpeed, 60); eq(c.speedPerExtraHit, 10); yes(c.hitMultiplier > 0 && c.splashMultiplier > 0 && c.splashMultiplier < c.hitMultiplier, "hit / splash multipliers");
      eq(j.skills[1].metadata.onAttack[0].amount, 2); eq(j.skills[2].metadata.onAttack[0].amount, 3); eq(j.skills[1].effects[0].value, 0.9); eq(j.skills[2].effects[0].value, 2.0);
      /* a bad summon config is rejected by the generic validator, not silently accepted */
      var bad = jc(j); bad.uniqueMechanics[0].config.maxHits = 2; yes(CS.validateDefinition(bad).errors.some(function (x) { return x.code === "BAD_MECHANIC_CONFIG"; }), "maxHits below baseHits");
      bad = jc(j); bad.uniqueMechanics[0].config.archetype = "nope"; yes(CS.validateDefinition(bad).errors.some(function (x) { return x.code === "BAD_MECHANIC_CONFIG"; }), "unknown archetype");
      bad = jc(j); bad.skills[1].metadata.onAttack[0].amount = 0; yes(CS.validateDefinition(bad).errors.some(function (x) { return x.code === "BAD_ACTION"; }), "zero hits");
      bad = jc(j); bad.skills[1].metadata.onAttack[0].mechanicId = "ghost"; yes(CS.validateDefinition(bad).errors.some(function (x) { return x.code === "BAD_ACTION"; }), "unknown mechanic");
    });
    t("3. The reusable pieces are registered (Summons module, archetype, behavior, actions, engine hooks)", function () {
      yes(Object.isFrozen(SM) && SM.Archetypes.has("random_multi_hit") && SM.Archetypes.ids().length >= 1, "Summons module");
      yes(CS.Behaviors.has("summon_companion") && CS.Actions.has("summon_add_hits") && CS.Actions.has("summon_owner_state"), "skill-system pieces");
      var g = go({ noStart: true }); yes(typeof g.e.registerSummonHandler === "function" && typeof g.e.unregisterSummonHandler === "function" && typeof g.e.getSummonHandlers === "function", "engine API");
      eq(g.e.getSummonHandlers().length, 1); eq(g.e.getSummonHandlers()[0].summonType, "lightning_lord");
      yes(has(g.e.registerSummonHandler("lightning_lord", function () {}), "DUPLICATE_SUMMON_HANDLER"), "a different handler for a taken type is refused");
      yes(has(g.e.registerSummonHandler("Bad Type", function () {}), "BAD_SUMMON_TYPE")); yes(has(g.e.registerSummonHandler("ok_type", 5), "BAD_HANDLER"));
      eq(EN.version, "2D.1", "engine module version is unchanged");
    });

    /* ---------- 2. abilities ---------- */
    t("4. Basic Attack — single-target Lightning damage through the normal pipeline, +1 SP by the existing rules", function () {
      var g = go({ rules: "standard" }); turn(g); var sp0 = C(g).currentSP; eq(sp0, 2);
      var r = basicOn(g, "F2"); eq(r.hits.length, 1); eq(r.hits[0].targetId, "F2"); eq(r.hits[0].damage, D(225, 1.0, 100)); eq(r.multiplier, 1.0); eq(r.costs.sp, 0);
      eq(C(g).currentSP, 3, "standard rules: Basic Attack restores 1 SP"); eq(g.b.getCharacter("F2").currentHP, 100000 - D(225, 1.0, 100)); eq(g.b.getCharacter("F1").currentHP, 100000, "other enemies untouched");
      eq(C(g).currentEnergy, 20, "Basic Attack energy from the existing rules");
    });
    t("5. Skill — damages ALL enemies, consumes 1 SP, generates Energy by the existing rules, adds 2 hits", function () {
      var g = go({ rules: "standard" }); turn(g); eq(C(g).currentSP, 2);
      var r = act(g, { type: "skill" }); eq(r.hits.length, 3); r.hits.forEach(function (h) { eq(h.damage, D(225, 0.9, 100)); }); eq(r.costs.sp, 1); eq(C(g).currentSP, 1, "1 SP consumed, none refunded");
      eq(C(g).currentEnergy, 30, "Skill energy from the existing rules"); ["F1", "F2", "F3"].forEach(function (id) { eq(g.b.getCharacter(id).currentHP, 100000 - D(225, 0.9, 100)); });
      eq(lord(g).hits, 5); eq(lord(g).speed, 80);
      var g2 = go({}); turn(g2); setSP(g2, 0); yes(has(g2.e.executeAction({ type: "skill" }), "INSUFFICIENT_SP"), "no SP -> rejected"); eq(lord(g2).hits, 3, "a rejected Skill adds no hits");
    });
    t("6. Ultimate — damages ALL enemies, consumes exactly its Energy, follows the activation rules, adds 3 hits", function () {
      var g = go({}); turn(g); setE(g, 129); var before = snap(g.b);
      yes(has(g.e.executeAction({ type: "ultimate" }), "INSUFFICIENT_ENERGY")); eq(snap(g.b), before, "a rejected Ultimate leaves the state byte-identical"); eq(lord(g).hits, 3);
      setE(g, 130); var r = act(g, { type: "ultimate" }); eq(r.hits.length, 3); r.hits.forEach(function (h) { eq(h.damage, D(225, 2.0, 100)); });
      eq(r.costs.energy, 130); eq(C(g).currentEnergy, 0, "all 130 Energy consumed (no regeneration rule active)"); eq(C(g).currentSP, 2, "the Ultimate costs no SP");
      eq(lord(g).hits, 6); eq(lord(g).speed, 90);
      var s = go({}); turn(s); setE(s, 130); fx(s, { kind: "stun", targetId: "JY1", duration: 2 }); yes(has(s.e.executeAction({ type: "ultimate" }), "ACTOR_STUNNED"), "a stunned Jing Yuan cannot use the Ultimate");
    });

    /* ---------- 3. summon creation ---------- */
    t("7. Lightning-Lord is summoned automatically with 3 hits, SPD 60, max 10 hits", function () {
      var g = go({ noStart: true }); var l = lord(g);
      eq(g.b.getSummons().length, 1); eq(l.summonType, "lightning_lord"); eq(l.ownerId, "JY1"); eq(l.teamId, "A"); eq(l.status, "active"); eq(l.hits, 3); eq(l.baseHits, 3); eq(l.maxHits, 10); eq(l.speed, 60); eq(l.baseSpeed, 60);
      eq(logs(g, "SUMMON_CREATED").length, 1); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
      var s = g.e.start(); yes(s.ok); near(lord(g).actionValue, 10000 / 60, "its first action value is 10000 / SPD");
    });
    t("8. Summons take no team slot, are not playable members and are never targets", function () {
      var g = go({ teams: teams([jy("JY1"), ach("AC1"), ff("FF1"), foe("W1", "t.wall")], foes(3)) });
      eq(g.b.getTeam("A").characterIds.length, 4); eq(g.b.getActiveCharacters("A").length, 4); eq(g.b.getCharacters().length, 7); eq(g.b.getTimeline().length, 7, "the summon's timeline lives inside the summon");
      eq(g.b.getSummons().length, 1); yes(g.b.getActiveCharacters().every(function (c) { return c.instanceId !== lord(g).summonId; }), "never listed as a character");
      var sid = lord(g).summonId; yes(g.b.getCharacter(sid) === null, "not a character");
      until(g, "JY1"); yes(has(g.e.executeAction({ type: "basic", targetId: sid }), "UNKNOWN_TARGET"), "an enemy cannot even name a summon as a target");
    });
    t("9. Attaching twice (or restoring a snapshot into a new battle) never duplicates the summon", function () {
      var g = go({ noStart: true }); var again = CS.attach(g.e, g.b, { characterDB: db }); yes(again.ok && again.alreadyAttached === true); eq(g.b.getSummons().length, 1);
      var s = g.e.start(); yes(s.ok); turn(g); setSP(g, 3); act(g, { type: "skill" }); eq(lord(g).hits, 5);
      var shot = g.b.getSnapshot(), r = BS.restore(shot, { characterDB: db }); yes(r.ok, r.error);
      var a = CS.attachEngine(r.battle, { rng: fixed(0.99) }, { characterDB: db }); yes(a.ok, a.error);
      eq(r.battle.getSummons().length, 1, "no duplicate after restore + attach"); var l = r.battle.getSummons()[0]; eq(l.metadata.hits, 5, "hit count restored"); eq(l.timelineState.speed, 80);
      eq(a.session.getSummons().summons[0].summonId, lord(g).summonId, "same summon instance id");
    });

    /* ---------- 4. hit count + speed ---------- */
    t("10. The Skill adds 2 hits and the Ultimate adds 3 hits; they stack until the cap", function () {
      var g = go({ prep: fast }); skillTurn(g); eq(lord(g).hits, 5); skillTurn(g); eq(lord(g).hits, 7);
      var h = go({}); ultTurn(h); eq(lord(h).hits, 6);
      var m = go({ prep: fast }); skillTurn(m); until(m, "JY1"); setE(m, 130); act(m, { type: "ultimate" }); eq(lord(m).hits, 8, "Skill (+2) then Ultimate (+3) from 3 = 8 — if Lightning-Lord has not attacked in between");
      var logsHC = logs(g, "SUMMON_HIT_COUNT_CHANGED"); eq(logsHC.length, 2); eq(logsHC[0].data.before, 3); eq(logsHC[0].data.after, 5); eq(logsHC[1].data.after, 7);
    });
    t("11. The hit count never exceeds 10 (a capped boost is reported, not applied)", function () {
      var g = go({ prep: fast }); turn(g);
      var seen = [];
      for (var i = 0; i < 6; i++) { setSP(g, 3); act(g, { type: "skill" }); seen.push(lord(g).hits); if (i < 5) { until(g, "JY1"); } }
      yes(seen.every(function (h) { return h <= 10; }), "cap exceeded: " + seen.join()); yes(seen.indexOf(10) !== -1, "the cap is reached");
    });
    t("12. Hit count cap — exact values with direct boosts (3 + 2 + 2 + 2 + 2 = 10, then stays 10; Ultimate from 9 -> 10)", function () {
      var g = go({ noStart: true }), id = lord(g).summonId, out = [];
      for (var i = 0; i < 5; i++) { var r = SM.addHits(g.b, id, 2); yes(r.ok, r.error); out.push(r.after); }
      eq(out.join(), "5,7,9,10,10"); eq(lord(g).speed, 130, "10 hits = SPD 60 + 7 x 10"); var last = SM.addHits(g.b, id, 3); eq(last.after, 10); yes(last.capped, "reported as capped");
      yes(has(SM.addHits(g.b, id, 0), "BAD_AMOUNT")); yes(has(SM.addHits(g.b, "sm#999", 1), "UNKNOWN_SUMMON"));
      var n = go({ noStart: true }); SM.addHits(n.b, lord(n).summonId, 6); eq(lord(n).hits, 9); SM.addHits(n.b, lord(n).summonId, 3); eq(lord(n).hits, 10, "9 + 3 is clamped to 10");
    });
    t("13. SPD scaling — 60 + 10 per hit above 3, base action value follows, every hit count from 3 to 10", function () {
      for (var h = 3; h <= 10; h++) {
        var g = go({ noStart: true }), id = lord(g).summonId; if (h > 3) SM.addHits(g.b, id, h - 3);
        var l = g.b.getSummon(id), spd = 60 + (h - 3) * 10; eq(l.metadata.hits, h); eq(l.timelineState.speed, spd, "speed at " + h + " hits"); eq(l.stats.spd, spd, "stats.spd mirrors the timeline"); eq(SM.speedFor(l.metadata, h), spd);
        g.e.start(); near(g.b.getSummon(id).timelineState.baseActionValue, 10000 / spd, "base action value at " + h + " hits"); near(g.b.getSummon(id).timelineState.currentActionValue, 10000 / spd);
      }
    });

    /* ---------- 5. timeline ---------- */
    t("14. Lightning-Lord sits on the speed-based timeline (own SPD / action value, flagged as a summon)", function () {
      var g = go({}); var o = g.e.getTimelineOrder().order; var ids = o.map(function (e) { return e.instanceId; });
      eq(ids[0], "JY1"); eq(ids[1], lord(g).summonId, "SPD 60 acts after SPD 99 and before the SPD 1 enemies"); eq(o[1].summon, true); eq(o[1].ownerId, "JY1"); yes(o[0].summon === undefined, "characters carry no summon flag");
      near(o[0].actionValue, 10000 / 99); near(o[1].actionValue, 10000 / 60);
      var p = g.e.peekNextActor(); eq(p.actorId, "JY1"); yes(p.summon === undefined);
    });
    t("15. Lightning-Lord acts on schedule inside startTurn(), before the next character, and does not take Jing Yuan's turn", function () {
      var g = go({}); var t1 = turn(g); eq(t1.actorId, "JY1"); yes(t1.summonActions === undefined, "nothing came before Jing Yuan's first turn"); eq(t1.turnNumber, 1); basicOn(g);
      var info1 = g.b.getInfo(); var n0 = logs(g, "SUMMON_ATTACK").length; eq(n0, 0);
      var t2 = turn(g); eq(t2.actorId, "JY1", "after the summon's attack the turn goes to Jing Yuan again"); eq(t2.summonActions.length, 1); eq(t2.summonActions[0].summonId, lord(g).summonId); eq(t2.summonActions[0].skipped, false);
      eq(t2.turnNumber, 2, "summon actions do not consume or skip character turns"); eq(g.b.getInfo().actionNumber, info1.actionNumber, "summon actions are not character actions");
      eq(logs(g, "SUMMON_ATTACK").length, 1); eq(t2.summonActions[0].result.hitsResolved, 3);
    });
    t("16. A speed change keeps the remaining distance: no free immediate action, never negative", function () {
      var g = go({}); turn(g); basicOn(g); var av0 = lord(g).actionValue;                    /* LL still has time left before its first attack */
      near(av0, 10000 / 60 - 10000 / 99, "elapsed JY AV was subtracted"); yes(av0 > 0);
      turn(g); /* LL attacks inside this call -> back to base */ 
      var g2 = go({}); turn(g2); setSP(g2, 3); act(g2, { type: "skill" });                  /* JY's first turn: skill -> +2 hits -> SPD 80 */
      var l = lord(g2); eq(l.speed, 80); near(l.actionValue, (10000 / 60 - 10000 / 99) * 60 / 80, "remaining AV scales by oldSPD / newSPD"); yes(l.actionValue > 0, "still has to wait");
      var order = g2.e.getTimelineOrder().order.map(function (e) { return e.instanceId; }); eq(order[0], lord(g2).summonId, "faster Lightning-Lord now acts before JY's second turn");
    });
    t("17. No duplicate scheduling: exactly one attack per cycle, attack count matches the elapsed timeline", function () {
      var g = go({}); var attacksSeen = 0;
      for (var i = 0; i < 10; i++) { var s = turn(g); (s.summonActions || []).forEach(function () { attacksSeen++; }); if ((s.summonActions || []).length > 1) throw new Error("two summon actions in one gap at JY turn " + (i + 1)); basicOn(g); }
      /* JY turn k happens at k x 101.01 AV, Lightning-Lord attacks every 166.67 AV: attacks done by JY's 10th turn start (AV 1010.1) = floor(1010.1 / 166.67) = 6 */
      eq(attacksSeen, 6); eq(logs(g, "SUMMON_ATTACK").length, 6); eq(lord(g).attackCount, 6); near(lord(g).actionValue, 6 * 10000 / 60 + 10000 / 60 - 10 * 10000 / 99 + 0 * 1, "next attack timing is consistent");
    });
    t("18. Existing character turn order is unchanged by the presence of a summon", function () {
      function order(withSummon) {
        var g = go({ teams: teams([jy("JY1"), ach("AC1"), ff("FF1")], [foe("F1"), foe("F2"), foe("F3", "t.fast")].map(function (x) { return x; })), db: makeDb([dummy("t.fast", 150, 100000)]) });
        if (!withSummon) { g.s.dispose(); }
        var seq = [];
        for (var i = 0; i < 12; i++) { var s = turn(g); seq.push(s.actorId + "@" + (Math.round(s.elapsed * 1e4) / 1e4)); var me = g.b.getCharacter(s.actorId); var r = g.e.executeAction({ type: "basic", targetId: me.teamId === "A" ? "F1" : "AC1" }); yes(r.ok, r.error); }
        return seq;
      }
      var with_ = order(true), without = order(false);
      var chars = with_.filter(function (x) { return x.indexOf("sm#") !== 0; }); eq(with_.length, 12);
      /* elapsed values differ (summon turns split the gaps) but the ACTOR sequence must be identical */
      eq(with_.map(function (x) { return x.split("@")[0]; }).join(), without.map(function (x) { return x.split("@")[0]; }).join(), "same character order with and without Lightning-Lord");
      yes(chars.length === 12);
    });
    t("19. Summon actions spend no SP and generate no Energy, for anyone", function () {
      var g = go({ rules: "standard" }); turn(g); basicOn(g); var spB = C(g).currentSP, enB = C(g).currentEnergy;
      var foesBefore = ["F1", "F2", "F3"].map(function (id) { return g.b.getCharacter(id).currentEnergy; });
      var s = turn(g); eq(s.summonActions.length, 1);
      eq(C(g).currentSP, spB, "SP unchanged by the summon's attack"); eq(C(g).currentEnergy, enB, "Jing Yuan gains no Energy from Lightning-Lord's hits");
      eq(["F1", "F2", "F3"].map(function (id) { return g.b.getCharacter(id).currentEnergy; }).join(), foesBefore.join(), "no resource rule is paid for summon hits");
      eq(logs(g, "RESOURCE_GAINED").filter(function (e) { return e.sequenceNumber > 0 && e.data && e.data.reason === "onDefeatEnemy"; }).length, 0);
    });

    /* ---------- 6. hits ---------- */
    t("20. Random target selection — one seeded draw per hit among the LIVING enemies, in battle order", function () {
      var rng = scripted(); var g = go({ rng: rng }); turn(g); basicOn(g); var seq = lastSeq(g);
      rng.q.push(0.0, 0.99, 0.5, 0.99, 0.99, 0.99);      /* hit 1 -> F1, hit 2 -> F2, hit 3 -> F3 (each followed by its crit roll) */
      var s = turn(g); eq(s.summonActions[0].result.targets.join(), "F1,F2,F3");
      var hits = dmgLogs(g, seq).filter(function (e) { return e.data.summonId; }); yes(hits.length >= 3);
      eq(rng.q.length, 0, "exactly the scripted draws were consumed (2 per hit: target + crit)");
    });
    t("21. Splash — adjacent enemies take the splash multiplier, others nothing, splash never crits", function () {
      var rng = scripted(); var g = go({ rng: rng, teams: teams([jy()], foes(4)) }); turn(g); basicOn(g); var seq = lastSeq(g);
      rng.q.push(0.0, 0.0, 0.99, 0.99, 0.99, 0.99);      /* hit 1 -> F1 (crit!), then hits 2 and 3 -> F4 */
      turn(g); var rows = dmgLogs(g, seq).filter(function (e) { return e.data.summonId; });
      /* hit 1: F1 primary (crit) + F2 splash */
      eq(rows[0].targetInstanceIds[0], "F1"); eq(rows[0].data.isCrit, true); eq(rows[0].data.damage, Math.round(225 * 0.6 * 1.8 * 100 / 200));
      eq(rows[1].targetInstanceIds[0], "F2"); eq(rows[1].data.damage, D(225, 0.25, 100)); eq(rows[1].data.isCrit, false, "splash never crits");
      /* hits 2 and 3 -> F4 with F3 as its only neighbour; F1/F2 are not hit again */
      var tgts = rows.slice(2).map(function (e) { return e.targetInstanceIds[0]; }).join(); eq(tgts, "F4,F3,F4,F3");
      eq(g.b.getCharacter("F1").currentHP, 100000 - D(225, 1, 100) - rows[0].data.damage, "F1 received exactly one primary hit");
    });
    t("22. Defeated enemies are excluded from targeting; adjacency closes over the gap", function () {
      var rng = scripted(); var g = go({ rng: rng, teams: teams([jy()], foes(4)), prep: function (b) { b.setResource("F2", "hp", 1); } });
      turn(g); basicOn(g, "F2"); eq(g.b.getCharacter("F2").defeated, true); var seq = lastSeq(g);
      rng.q.push(0.0, 0.99, 0.0, 0.99, 0.0, 0.99);      /* always the first LIVING enemy = F1; its living neighbour is F3 */
      var s = turn(g); eq(s.summonActions[0].result.targets.join(), "F1,F1,F1"); eq(s.summonActions[0].result.splashTargets.join(), "F3,F3,F3");
      yes(dmgLogs(g, seq).every(function (e) { return e.targetInstanceIds[0] !== "F2"; }), "the defeated F2 is never hit again");
    });
    t("23. Stops resolving hits when every enemy is defeated — the battle finishes, the summon is retired", function () {
      var g = go({ teams: teams([jy()], foes(3, "t.frail")) }); turn(g); basicOn(g, "F1"); eq(g.b.getCharacter("F1").defeated, true);
      var s = turn(g); eq(s.battleFinished, true, "Lightning-Lord's attack ended the battle"); eq(s.result.winnerTeamId, "A"); eq(s.actorId, null); eq(s.canAct, false);
      var res = s.summonActions[0].result; yes(res.hitsResolved >= 1 && res.hitsResolved < res.hitsPlanned, "stopped early: " + cut(res)); eq(res.stoppedEarly, "no_enemies");
      eq(g.b.getStatus(), "finished"); eq(lord(g).status, "expired"); eq(g.b.getSummons()[0].timelineState.active, false); eq(logs(g, "SUMMON_EXPIRED").length, 1); eq(logs(g, "MATCH_FINISHED").length, 1);
      yes(has(g.e.startTurn(), "BATTLE_NOT_IN_PROGRESS")); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("24. Summon attack resolution — damage totals match the log and the attack is attributed to the owner", function () {
      var g = go({ rng: EN.createSeededRng("res").rng }); turn(g); basicOn(g); var seq = lastSeq(g); var s = turn(g); var res = s.summonActions[0].result;
      var rows = dmgLogs(g, seq).filter(function (e) { return e.data.summonId; }); eq(rows.reduce(function (a, e) { return a + e.data.damage; }, 0), res.totalDamage);
      rows.forEach(function (e) { eq(e.sourceInstanceId, "JY1", "owner is the attacker of record"); eq(e.data.summonId, lord(g).summonId); yes(e.message.indexOf("Lightning-Lord") === 0, e.message); });
      eq(logs(g, "SUMMON_ATTACK").length, 1); eq(logs(g, "SUMMON_RESET").length, 1);
    });
    t("25. After attacking, hit count and SPD return to their base values", function () {
      var g = go({ prep: fast }); skillTurn(g); skillTurn(g); eq(lord(g).hits, 7); eq(lord(g).speed, 100);
      var s; do { s = turn(g); if (!s.summonActions) { basicOn(g); } } while (!s.summonActions);
      eq(s.summonActions[0].result.hitsPlanned, 7, "the boosted hit count was used"); eq(s.summonActions[0].result.hitsResolved, 7); eq(lord(g).hits, 3); eq(lord(g).speed, 60);
      eq(g.b.getSummons()[0].timelineState.baseActionValue, Math.round(10000 / 60 * 1e6) / 1e6); yes(lord(g).actionValue > 0 && lord(g).actionValue <= 10000 / 60 + 1e-4, "gauge restarted from full (minus the time that passed since): " + lord(g).actionValue);
      var rs = logs(g, "SUMMON_RESET")[0].data; eq(rs.hitsBefore, 7); eq(rs.hitsAfter, 3); eq(rs.speedBefore, 100); eq(rs.speedAfter, 60);
    });
    t("26. Damage scales with the OWNER's stats and runs through the normal pipeline (ATK buff, crit, shield, vulnerability)", function () {
      var plain = go({}), buffed = go({}); [plain, buffed].forEach(function (g) { turn(g); basicOn(g, "F3"); });
      fx(buffed, { kind: "atk", targetId: "JY1", amount: 100, mode: "percent", duration: 5, positive: true });     /* +100% ATK -> 450 */
      var a = turn(plain).summonActions[0].result.totalDamage, b = turn(buffed).summonActions[0].result.totalDamage; eq(plain.b.getCharacter("JY1").currentStats.atk, 225); eq(buffed.b.getCharacter("JY1").currentStats.atk, 450);
      yes(b > a * 1.9 && b < a * 2.1, "damage roughly doubles with +100% ATK (" + a + " -> " + b + ")");
      var sh = go({ prep: function (bt) { bt.setResource("F3", "shield", 40); } }); turn(sh); basicOn(sh, "F1"); turn(sh);
      yes(logs(sh, "SHIELD_ABSORBED").length >= 1, "a shielded enemy absorbs summon damage first");
      var v = go({}); turn(v); fx(v, { kind: "damage_received", targetId: "F3", amount: 50, mode: "percent", duration: 3, positive: false }); basicOn(v, "F3");
      eq(v.b.getCharacter("F3").currentHP, 100000 - Math.round(225 * 1 * 100 / 200 * 1.5), "damage-received modifiers apply to the owner's hits as usual");
    });

    /* ---------- 7. lifecycle ---------- */
    t("27. Owner defeat — the summon goes inactive and cannot act while Jing Yuan is defeated", function () {
      var g = go({ teams: teams([jy(), foe("W1", "t.wall")], foes(3)) }); var id = lord(g).summonId;
      var k = g.e.dealDamage({ targetId: "JY1", sourceId: "F1", amount: 999999 }); yes(k.ok, k.error); eq(C(g).defeated, true);
      var l = lord(g); eq(l.status, "inactive"); eq(l.canAct, false); eq(l.blockedBy, "owner_defeated"); eq(logs(g, "SUMMON_DEACTIVATED").length, 1);
      yes(g.e.getTimelineOrder().order.every(function (e) { return e.instanceId !== id; }), "off the timeline");
      var n0 = logs(g, "SUMMON_ATTACK").length; for (var i = 0; i < 3; i++) { var s = turn(g); eq(s.summonActions, undefined, "no summon action while the owner is defeated"); g.e.executeAction({ type: "basic", targetId: s.actorId === "W1" ? "F1" : "W1" }); }
      eq(logs(g, "SUMMON_ATTACK").length, n0); eq(g.b.getSummons().length, 1);
      /* defeated by other means (state set directly, no trigger): still never acts */
      var h = go({ teams: teams([jy(), foe("W1", "t.wall")], foes(3)) }); h.b.markDefeated("JY1"); eq(lord(h).canAct, false); eq(h.e.getTimelineOrder().order.filter(function (e) { return e.summon; }).length, 0);
    });
    t("28. Owner revival — the SAME summon returns at its base values, no duplicate, and attacks again", function () {
      var g = go({ teams: teams([jy(), foe("W1", "t.wall")], foes(3)) }); var id = lord(g).summonId;
      until(g, "JY1", "F1"); setSP(g, 3); act(g, { type: "skill" }); eq(lord(g).hits, 5);
      yes(g.e.dealDamage({ targetId: "JY1", sourceId: "F1", amount: 999999 }).ok); eq(lord(g).status, "inactive"); eq(lord(g).hits, 5, "frozen while the owner is down");
      var rv = g.e.revive({ targetId: "JY1", hpPercent: 100 }); yes(rv.ok, rv.error);
      eq(g.b.getSummons().length, 1, "revival creates no second summon"); var l = lord(g); eq(l.summonId, id); eq(l.status, "active"); eq(l.canAct, true); eq(l.hits, 3); eq(l.speed, 60); near(l.actionValue, 10000 / 60);
      eq(logs(g, "SUMMON_REACTIVATED").length, 1); eq(logs(g, "SUMMON_CREATED").length, 1);
      var seen = false; for (var i = 0; i < 6 && !seen; i++) { var s = turn(g); if (s.summonActions) seen = true; g.e.executeAction({ type: "basic", targetId: s.actorId === "W1" ? "F1" : s.actorId === "JY1" ? "F1" : "W1" }); }
      yes(seen, "Lightning-Lord attacks again after the revival");
    });
    t("29. Crowd control on the owner — a stunned / frozen Jing Yuan blocks the attack (hits are kept); Silence does not", function () {
      var g = go({ teams: teams([jy(), foe("W1", "t.wall")], foes(3)) }); until(g, "JY1", "F1"); setSP(g, 3); act(g, { type: "skill" }); eq(lord(g).hits, 5);
      fx(g, { kind: "stun", targetId: "JY1", sourceId: "F1", duration: 3 }); eq(lord(g).canAct, false); eq(lord(g).blockedBy, "stun");
      var dmgBefore = g.b.getCharacter("F1").currentHP, skipped = null;
      for (var i = 0; i < 6 && !skipped; i++) { var s = turn(g); (s.summonActions || []).forEach(function (a) { if (a.skipped) skipped = a; }); if (s.mustSkip) { yes(g.e.skipTurn().ok); } else { g.e.executeAction({ type: "basic", targetId: s.actorId === "W1" ? "F1" : "W1" }); } }
      yes(skipped, "the summon's turn came and was skipped"); eq(skipped.reason, "stun"); eq(logs(g, "SUMMON_ACTION_SKIPPED").length >= 1, true); eq(lord(g).hits, 5, "an attack that did not happen does not reset the hit count");
      eq(logs(g, "SUMMON_ATTACK").length, 0); eq(g.b.getCharacter("F1").currentHP, dmgBefore, "no damage from a skipped action");
      var sil = go({}); turn(sil); basicOn(sil); fx(sil, { kind: "silence", targetId: "JY1", duration: 3 }); eq(lord(sil).canAct, true, "Silence only blocks skills / ultimates"); var s2 = turn(sil); eq(s2.summonActions.length, 1); eq(s2.summonActions[0].skipped, false);
      var fr = go({}); turn(fr); basicOn(fr); fx(fr, { kind: "freeze", targetId: "JY1", duration: 3 }); eq(lord(fr).blockedBy, "freeze");
    });
    t("30. Several Jing Yuans — every instance owns an independent Lightning-Lord", function () {
      var g = go({ teams: teams([jy("JY1"), jy("JY2")], foes(3)) }); var l1 = lord(g, "JY1"), l2 = lord(g, "JY2");
      eq(g.b.getSummons().length, 2); yes(l1.summonId !== l2.summonId, "unique ids"); eq(l1.ownerId, "JY1"); eq(l2.ownerId, "JY2"); eq(g.b.getTeam("A").characterIds.length, 2);
      until(g, "JY1"); setSP(g, 3, "JY1"); act(g, { type: "skill" }); eq(lord(g, "JY1").hits, 5); eq(lord(g, "JY1").speed, 80); eq(lord(g, "JY2").hits, 3, "JY2's summon is untouched"); eq(lord(g, "JY2").speed, 60);
      yes(g.e.dealDamage({ targetId: "JY1", sourceId: "F1", amount: 999999 }).ok); eq(lord(g, "JY1").status, "inactive"); eq(lord(g, "JY2").status, "active", "only the defeated owner's summon deactivates"); eq(lord(g, "JY2").canAct, true);
      var four = go({ teams: teams([jy("A1"), jy("A2"), jy("A3"), jy("A4")], foes(3)) }); eq(four.b.getSummons().length, 4); eq(four.b.getTeam("A").characterIds.length, 4);
      eq(four.b.getSummons().map(function (x) { return x.summonInstanceId; }).filter(function (v, i, a) { return a.indexOf(v) === i; }).length, 4); eq(four.e.getSummonHandlers()[0].refs, 4, "one handler, four references");
      yes(four.b.validate().valid);
    });
    t("31. Multiple summons of different types coexist (the system is reusable by other characters)", function () {
      var g = go({ teams: teams([jy(), { characterId: "t.conjurer", instanceId: "CJ1" }], foes(3)) });
      eq(g.b.getSummons().length, 2); var wisp = g.s.getSummons("CJ1").summons[0]; eq(wisp.summonType, "spark_wisp"); eq(wisp.hits, 2); eq(wisp.maxHits, 4); eq(wisp.speed, 50); eq(g.e.getSummonHandlers().length, 2);
      var d = SM.addHits(g.b, wisp.summonId, 5); eq(d.after, 4); eq(g.b.getSummon(wisp.summonId).timelineState.speed, 60, "50 + 2 extra hits x 5"); eq(lord(g).hits, 3, "Lightning-Lord unaffected");
      var attacked = {}; for (var i = 0; i < 8; i++) { var s = turn(g); (s.summonActions || []).forEach(function (a) { attacked[a.summonType] = (attacked[a.summonType] || 0) + 1; }); g.e.executeAction({ type: "basic", targetId: s.actorId === "JY1" || s.actorId === "CJ1" ? "F1" : "JY1" }); }
      yes(attacked.lightning_lord >= 1 && attacked.spark_wisp >= 1, "both summons acted: " + cut(attacked));
      var w = g.b.getSummon(wisp.summonId); eq(w.metadata.hits, 2, "the wisp reset to ITS OWN base hit count"); eq(w.timelineState.speed, 50);
    });
    t("32. Victory and defeat stay correct with summons around", function () {
      /* Jing Yuan's team is wiped out although Lightning-Lord is 'alive' -> the summon does not keep the team standing */
      var g = go({ teams: teams([jy()], foes(2)) }); var k = g.e.dealDamage({ targetId: "JY1", sourceId: "F1", amount: 999999 }); yes(k.ok, k.error);
      eq(k.battleFinished, true, "the last playable unit fell -> defeat"); eq(g.b.getResult().winnerTeamId, "B"); eq(g.b.getStatus(), "finished"); eq(lord(g).status, "expired");
      /* a summon's team cannot win by having only a summon: enemy side with a summon but no characters loses */
      var h = go({ teams: teams([jy()], [foe("F1", "t.frail")]) }); turn(h); var r = basicOn(h, "F1"); eq(r.battleFinished, true); eq(h.b.getResult().winnerTeamId, "A"); yes(h.b.validate().valid, JSON.stringify(h.b.validate().errors));
      eq(h.b.getSummons().length, 1, "the summon stays inspectable after the battle"); eq(h.b.getSummons()[0].status, "expired");
    });
    t("33. Deterministic seeded RNG — same seed, same battle; the engine's RNG is the only source of randomness", function () {
      function play(seed) {
        var g = go({ rng: EN.createSeededRng(seed).rng, teams: teams([jy()], foes(4)) });
        for (var i = 0; i < 9; i++) { turn(g); if (i % 3 === 2) { setSP(g, 3); act(g, { type: "skill" }); } else basicOn(g, "F" + (1 + (i % 4))); }
        return { log: JSON.stringify(g.b.getLog({ eventType: "DAMAGE_DEALT" }).map(function (e) { return [e.targetInstanceIds[0], e.data.damage, e.data.isCrit, e.data.summonId || null]; })), snap: snap(g.b) };
      }
      var a1 = play("seed-A"), a2 = play("seed-A"), b = play("seed-B"), c = play(12345);
      function norm(x) { return x.replace(/"matchId":"[^"]*"/, "").replace(/"createdAt":\d+/, "").replace(/match-[a-z0-9\-]+/g, "M").replace(/"(startedAt|finishedAt|timestamp|updatedAt)":\d+/g, ""); }
      eq(a1.log, a2.log, "identical damage log"); eq(norm(a1.snap), norm(a2.snap), "identical final state (ids / clock aside)"); yes(a1.log !== b.log || a1.log !== c.log, "different seeds give different fights");
      yes(a1.log.indexOf("sm#1") !== -1, "summon hits are part of the compared log");
      var rngCalls = 0, counted = function () { rngCalls++; return 0.99; }; var g = go({ rng: counted }); turn(g); basicOn(g); var before = rngCalls; turn(g); eq(rngCalls - before, 6, "3 hits x (1 target draw + 1 crit roll)");
    });
    t("34. A failing summon turn is atomic — invalid RNG output rolls the whole call back", function () {
      var bad = false, rng = function () { return bad ? 5 : 0.99; }; var g = go({ rng: rng }); turn(g); basicOn(g); var before = snap(g.b); bad = true;
      var r = g.e.startTurn(); yes(has(r, "RNG_ERROR"), cut(r)); eq(snap(g.b), before, "state byte-identical after the failed call"); bad = false;
      var ok = g.e.startTurn(); yes(ok.ok && ok.summonActions.length === 1, "the same call succeeds once the RNG works"); yes(g.b.validate().valid);
    });
    t("35. Battle-end cleanup — summons expire, handlers are removed on dispose, nothing lingers", function () {
      var g = go({ teams: teams([jy()], foes(3, "t.frail")) }); turn(g); basicOn(g, "F1"); var s = turn(g); eq(s.battleFinished, true);
      eq(g.b.getSummons().every(function (x) { return x.status === "expired" && x.timelineState.active === false && x.timelineState.currentActionValue === null; }), true);
      eq(g.s.getSummons().summons[0].canAct, false); eq(g.s.getSummons().summons[0].blockedBy, "expired");
      var d = g.s.dispose(); yes(d.ok); eq(g.e.getSummonHandlers().length, 0, "handler unregistered"); eq(g.e.getTriggers().length, 0, "triggers removed");
      var h = go({ teams: teams([jy("JY1"), jy("JY2")], foes(3)) }); eq(h.e.getSummonHandlers()[0].refs, 2); h.s.dispose(); eq(h.e.getSummonHandlers().length, 0, "refcount reaches zero on dispose");
      var off = go({ teams: teams([jy()], foes(3)) }); off.s.dispose(); var first = off.e.getTimelineOrder().order; eq(first.filter(function (e) { return e.summon; }).length, 0, "without a handler a summon is simply not scheduled");
    });
    t("36. Snapshot / restore keeps the summon's hit count, SPD and timing; the restored battle plays on identically", function () {
      var g = go({ rng: fixed(0.99) }); skillTurn(g); skillTurn(g); var shot = g.b.getSnapshot();
      var r = BS.restore(jc(shot), { characterDB: db }); yes(r.ok, r.error); var a = CS.attachEngine(r.battle, { rng: fixed(0.99) }, { characterDB: db }); yes(a.ok, a.error);
      eq(JSON.stringify(a.session.getSummons().summons), JSON.stringify(g.s.getSummons().summons), "identical summon view");
      var n1 = 0, n2 = 0; for (var i = 0; i < 4; i++) { var s1 = g.e.startTurn(), s2 = a.engine.startTurn(); yes(s1.ok && s2.ok); eq(s1.actorId, s2.actorId); eq((s1.summonActions || []).length, (s2.summonActions || []).length); n1 += (s1.summonActions || []).length; n2 += (s2.summonActions || []).length;
        g.e.executeAction({ type: "basic", targetId: "F1" }); a.engine.executeAction({ type: "basic", targetId: "F1" }); }
      eq(n1, n2); yes(n1 >= 1); eq(snap(g.b).length > 0, true);
    });

    /* ---------- 8. compatibility ---------- */
    t("37. Acheron compatibility — her kit, Slashed Dream stacks and Ultimate are unchanged next to Jing Yuan", function () {
      var a = shared.get("hsr.acheron"); eq(a.baseStats.hp, 1150); eq(a.baseStats.atk, 220); eq(a.skills.length, 5); eq(a.uniqueMechanics[0].config.maxStacks, 9);
      var g = go({ teams: teams([jy("JY1"), ach("AC1")], foes(3)) }); until(g, "AC1", "F1"); var st0 = g.b.getCharacter("AC1").uniqueState.stacks.values.stacks;
      yes(st0 >= 0, "st0"); eq(g.s.getUniqueResource("AC1", "stacks").max, 9);
      /* Lightning-Lord's kills / hits never feed Acheron's stacks (the owner is Jing Yuan) */
      g.b.setUniqueValue("AC1", "stacks", "stacks", 0); var n = g.e.getTriggers().length; yes(n > 0, "triggers registered");
      g.e.executeAction({ type: "basic", targetId: "F1" });   /* Acheron's own turn (still open after until()) */
      for (var i = 0; i < 5; i++) { var s = g.e.startTurn(); yes(s.ok, s.error); g.e.executeAction({ type: "basic", targetId: "F1" }); }
      var stacks = g.b.getCharacter("AC1").uniqueState.stacks.values.stacks; yes(stacks <= 6, "only Acheron's own basic attacks gave stacks (" + stacks + ")");
      var u = go({ teams: teams([jy("JY1"), ach("AC1")], foes(3)) }); until(u, "AC1", "F1"); u.b.setUniqueValue("AC1", "stacks", "stacks", 9);
      var ur = u.e.executeAction({ type: "ultimate" }); yes(ur.ok, ur.error); eq(ur.hits.length, 3); eq(u.b.getCharacter("AC1").uniqueState.stacks.values.stacks, 0, "Slashed Dream is consumed as before");
      eq(g.b.getSummons().length, 1, "only Jing Yuan owns a summon");
    });
    t("38. Firefly compatibility — alternate state, SPD boost and enhanced attacks work next to Lightning-Lord", function () {
      var f = shared.get("hsr.firefly"); eq(f.baseStats.spd, 104); eq(f.uniqueMechanics[0].type, "alternate_state"); eq(f.skills.length, 7);
      var g = go({ teams: teams([jy("JY1"), ff("FF1")], foes(3)) }); until(g, "FF1", "F1"); g.b.setResource("FF1", "energy", 120);
      var ur = g.e.executeAction({ type: "ultimate" }); yes(ur.ok, ur.error); var st = g.s.getState("FF1"); eq(st.state, "complete_combustion"); eq(st.remaining, 3);
      eq(g.b.getCharacter("FF1").currentStats.spd, Math.round(104 * 1.3 * 1e6) / 1e6, "SPD +30% while burning");
      var lordsBefore = g.b.getSummons().length; var seenSummon = false, enhanced = 0;
      for (var i = 0; i < 10; i++) { var s = g.e.startTurn(); yes(s.ok); if (s.summonActions) seenSummon = true;
        if (s.actorId === "FF1") { var r = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(r.ok, r.error); if (r.skillId === "firefly.basic_enhanced") enhanced++; } else g.e.executeAction({ type: "basic", targetId: "F1" }); }
      yes(seenSummon, "Lightning-Lord kept attacking"); yes(enhanced >= 1, "Firefly's enhanced Basic Attack was used"); eq(g.b.getSummons().length, lordsBefore);
      eq(g.s.getState("FF1").state, "normal", "Complete Combustion expired after its 3 own turns, unaffected by summon turns");
    });
    t("39. Reusing the data model: a second owner of the same summon type shares only the handler, never state", function () {
      var g = go({ teams: teams([jy("JY1")], [foe("F1"), foe("F2"), foe("F3")]) });
      var raw = g.b.getSummon(lord(g).summonId); raw.metadata.hits = 99;                       /* mutating a copy must not change the battle */
      eq(lord(g).hits, 3, "inspection returns copies"); eq(g.b.getSummon(lord(g).summonId).metadata.hits, 3);
      var insp = g.s.getSummons(); yes(insp.ok); eq(insp.summons.length, 1); yes(has(SM.describe(null), "BAD_BATTLE"));
      eq(SM.describe(g.b, "JY1").summons.length, 1); eq(SM.describe(g.b, "F1").summons.length, 0);
    });
    t("40. Ability data checks — a summon skill action needs a real summon mechanic; archetypes can be registered once", function () {
      var arch = SM.createArchetypes(); yes(arch.register("x_test", { validateConfig: function () { return []; }, buildMetadata: function () { return {}; }, act: function () {} }).ok);
      yes(has(arch.register("x_test", { validateConfig: function () { return []; }, buildMetadata: function () { return {}; }, act: function () {} }), "DUPLICATE_TYPE")); yes(has(arch.register("Bad", {}), "BAD_TYPE_KEY"));
      var c = jc(shared.get("hsr.acheron")); c.skills[0].metadata = { onAttack: [{ type: "summon_add_hits", mechanicId: "stacks", amount: 1 }] };
      yes(CS.validateDefinition(c).errors.some(function (x) { return x.code === "BAD_ACTION"; }), "a stacking_counter is not a summon mechanic");
      yes(SM.validateConfig({ placeholder: true }).length === 0, "inert placeholder config stays valid"); yes(SM.validateConfig({ archetype: "random_multi_hit", summonType: "X" }).length > 0);
    });

    /* ---------- 9. regression ---------- */
    t("41. Shared database, Original Game and globals are untouched by the Phase 3C tests", function () {
      var before = JSON.stringify(shared.getAll()), keys = Object.keys(root).sort().join();
      var g = go({}); turn(g); basicOn(g); turn(g);
      eq(JSON.stringify(shared.getAll()), before, "shared database changed"); eq(Object.keys(root).sort().join(), keys, "no new global was created");
      yes(shared.get("wuwa.jinhsi").dataStatus !== "placeholder", "Jinhsi became a complete playable kit in Phase 3D");
    });
    t("42. Namespace — runJingYuan() exists and runAll() reports every earlier phase plus this one", function () {
      yes(typeof root.GachaArena.DevTests.runJingYuan === "function" && typeof root.GachaArena.DevTests.runAll === "function", "exposed on the final namespace"); yes(base.Summons && base.CharacterSkills && base.BattleEngine && base.BattleState && base.CharacterDB, "earlier namespace members remain");
      yes(typeof base.DevTests.run === "function" && typeof base.DevTests.runBattleState === "function" && typeof base.DevTests.runBattleEngine === "function" && typeof base.DevTests.runCombatMechanics === "function" && typeof base.DevTests.runCharacterSkills === "function" && typeof base.DevTests.runFirefly === "function");
    });
    t("43. All existing regression tests (2A + 2B + 2C + 2D + 3A + 3B = 170) still pass", function () {
      var all = (previous && previous()) || base.DevTests.runAll(), bad = [];
      ["phase2A", "phase2B", "phase2C", "phase2D", "phase3A", "phase3B"].forEach(function (k) { ((all[k] && all[k].results) || []).forEach(function (x) { if (!x.pass) bad.push(k + ": " + x.name + " — " + x.error); }); });
      eq(all.failed, 0, "regression failures: " + bad.join(" | ")); eq(all.total, 170); eq(all.phase3B.total, 29);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 3C diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAll3C() {
    var prev = base.DevTests.runAll(), c = runJingYuanTests(function () { return prev; });
    return { passed: prev.passed + c.passed, failed: prev.failed + c.failed, total: prev.total + c.total, phase2A: prev.phase2A, phase2B: prev.phase2B, phase2C: prev.phase2C, phase2D: prev.phase2D, phase3A: prev.phase3A, phase3B: prev.phase3B, phase3C: c };
  }

  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "3C.1";
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runJingYuan: function () { return runJingYuanTests(null); }, runAll: runAll3C }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: earlier phases stay as they were */ }
})(window);
