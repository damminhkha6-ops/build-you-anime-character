
/* =====================================================================================
   GACHA ARENA — PHASE 3B: FIREFLY (second playable character) + reusable alternate-state / transformation system
   -------------------------------------------------------------------------------------
   No new engine: Firefly is plain data in the Character Database (see FIREFLY_PLAYABLE). The generic pieces added in this phase live in the
   existing blocks:  * CharacterSkills: behavior "alternate_state", condition "state_is", actions "state_tick" / "state_reset" / "splash_damage" /
                       "apply_effect", skill metadata hpCost / stateChange / onAttack, trigger filter skillId, session.getState()
                     * BattleEngine: pickSkill() picks, among several abilities of the requested type, the first whose ability gates pass
                       (only when no skillId is given; unchanged behaviour for every character that has one ability per type).
   Dev tests  : GachaArena.DevTests.runFirefly()   Phase 3B tests
                GachaArena.DevTests.runAll()       2A + 2B + 2C + 2D + 3A + 3B
   Nothing runs at page load except registering this module. No UI, no animation, no DOM access.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CharacterSkills || !base.CharacterSkills.Conditions.has("state_is") || !base.DevTests || !base.DevTests.runCharacterSkills || base.DevTests.runFirefly) return;
  var EN = base.BattleEngine, BS = base.BattleState, CS = base.CharacterSkills;

  function runFireflyTests(previous) {
    var results = [], shared = base.CharacterDB;
    function t(name, fn) { try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } }
    function cut(v) { var x = JSON.stringify(v); return x && x.length > 200 ? x.slice(0, 200) + "…" : x; }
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
      return Object.assign({ id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "tank", rarity: 5, dataStatus: "placeholder", sourceNote: "Phase 3B test fixture",
        baseStats: { hp: hp || 1000, atk: 100, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: { start: 0, max: 100, ultCost: 100 }, skills: STD }, extra || {});
    }
    /* A NON-Firefly character that reuses the generic alternate-state system with completely different data (proves the system is reusable). */
    var SHIFTER = dummy("t.shifter", 100, 1000, {
      energy: { mode: "none" },
      uniqueMechanics: [{ id: "form", type: "alternate_state", config: { label: "Frenzy", states: ["calm", "frenzy"], defaultState: "calm",
        definitions: { frenzy: { label: "Frenzy", duration: 2, modifiers: [{ kind: "def", amount: -30, mode: "percent" }, { kind: "crit_rate", amount: 20, mode: "flat" }] } } } }],
      skills: [
        { id: "sh.basic", name: "Calm Strike", type: "basic", targetType: "single_enemy", spCost: 0, conditions: [{ type: "state_is", params: { mechanicId: "form", state: "calm" } }], effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
        { id: "sh.basic2", name: "Frenzied Strike", type: "basic", targetType: "single_enemy", spCost: 0, conditions: [{ type: "state_is", params: { mechanicId: "form", state: "frenzy" } }], effects: [{ id: "dmg", type: "damage", value: 4, target: "single_enemy" }] },
        { id: "sh.skill", name: "Enrage", type: "skill", targetType: "self", spCost: 0, metadata: { stateChange: { mechanicId: "form", enter: "frenzy" } }, effects: [{ id: "sp", type: "sp_mod", value: 1, target: "self" }] },
        { id: "sh.ult", name: "Calm Down", type: "ultimate", targetType: "self", spCost: 0, energyCost: 0, conditions: [{ type: "state_is", params: { mechanicId: "form", state: "frenzy" } }], metadata: { stateChange: { mechanicId: "form", exit: true } }, effects: [{ id: "sp", type: "sp_mod", value: 1, target: "self" }] }] });
    function makeDb(extra) {
      var seed = [shared.get("hsr.acheron"), shared.get("hsr.firefly"), dummy("t.foe", 1), dummy("t.wall", 1, 100000), dummy("t.fast", 150, 5000), SHIFTER].concat(extra || []);
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: seed });
      var rep = d.getReport(); if (rep.rejected.length) throw new Error("fixture rejected: " + JSON.stringify(rep.rejected[0]));
      return d;
    }
    var db = makeDb();
    function ff(id) { return { characterId: "hsr.firefly", instanceId: id }; }
    function ach(id) { return { characterId: "hsr.acheron", instanceId: id }; }
    function foe(id, cid) { return { characterId: cid || "t.foe", instanceId: id }; }
    function teams(a, b) { return [{ teamId: "A", teamName: "Team A", characters: a }, { teamId: "B", teamName: "Team B", characters: b }]; }
    function go(o) {
      o = o || {}; var d = o.db || db;
      var r = BS.create({ mode: "test", characterDB: d, teams: o.teams || teams([ff("FF1")], [foe("F1"), foe("F2"), foe("F3")]) }); yes(r.ok, r.error);
      if (o.prep) o.prep(r.battle);
      var a = CS.attachEngine(r.battle, { rng: o.rng || fixed(0.99), resourceRules: o.rules }, { characterDB: d });
      if (o.expectFail) return { r: a, b: r.battle };
      yes(a.ok, a.error);
      var s = a.engine.start(); yes(s.ok, s.error);
      return { b: r.battle, e: a.engine, s: a.session };
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function C(g, id) { return g.b.getCharacter(id || "FF1"); }
    function U(g, id) { return C(g, id).uniqueState.state.values; }
    function begin(g) { var s = g.e.startTurn(); yes(s.ok, s.error); return s; }
    function act(g, a) { begin(g); return g.e.executeAction(a); }
    function setE(g, n, id) { yes(g.b.setResource(id || "FF1", "energy", n).ok); }
    function setHP(g, n, id) { yes(g.b.setResource(id || "FF1", "hp", n).ok); }
    function logs(g, ty) { return g.b.getLog({ eventType: ty }); }
    /* start turns until `id` is the current actor; everybody else performs a plain basic attack on the opposing side first */
    function until(g, id) {
      for (var i = 0; i < 40; i++) {
        var s = g.e.startTurn(); yes(s.ok, s.error); if (s.actorId === id) return;
        var me = C(g, s.actorId), tgt = me.teamId === "A" ? "F1" : "FF1";
        if (me.teamId === "A" && !g.b.getCharacter("F1")) tgt = "F2";
        var r = g.e.executeAction({ type: "basic", targetId: tgt }); yes(r.ok, r.error);
      }
      throw new Error("actor " + id + " never came up");
    }
    function enterCC(g, id) { id = id || "FF1"; if (!g.b.getInfo().currentActorId) begin(g); setE(g, 120, id); var r = g.e.executeAction({ type: "ultimate" }); yes(r.ok, r.error); return r; }
    function ccEffects(g, id) { return C(g, id).statusEffects.filter(function (e) { return e.metadata && e.metadata.stateMechanicId === "state"; }); }
    function codes(def) { return CS.validateDefinition(def).errors.map(function (x) { return x.code; }); }

    /* ---------- 1. data ---------- */
    t("1. Firefly's complete character definition (real numbers, no placeholders)", function () {
      var f = shared.get("hsr.firefly"); yes(f, "Firefly missing");
      yes(f.dataStatus !== "placeholder", "no longer a placeholder"); eq(f.element, "fire"); eq(f.rarity, 5);
      eq(f.baseStats.hp, 1000); eq(f.baseStats.atk, 215); eq(f.baseStats.def, 90); eq(f.baseStats.spd, 104); eq(f.baseStats.critRate, 0); eq(f.baseStats.critDmg, 0);
      eq(f.energy.max, 120); eq(f.energy.ultCost, 120); eq(f.energy.start, 0);
      var by = {}; f.skills.forEach(function (s) { by[s.id] = s; yes(typeof s.description === "string" && s.description.length > 30, s.id + " needs a real description"); });
      ["firefly.basic", "firefly.skill", "firefly.ult", "firefly.basic_enhanced", "firefly.skill_enhanced", "firefly.passive", "firefly.mech"].forEach(function (id) { yes(by[id], "missing " + id); });
      eq(by["firefly.basic"].type, "basic"); eq(by["firefly.basic"].spCost, 0); eq(by["firefly.basic"].effects[0].value, 1.0);
      eq(by["firefly.skill"].type, "skill"); eq(by["firefly.skill"].spCost, 1); eq(by["firefly.skill"].metadata.hpCost.percentMaxHp, 40); eq(by["firefly.skill"].metadata.hpCost.leaveAtLeast, 1);
      eq(by["firefly.ult"].type, "ultimate"); eq(by["firefly.ult"].energyCost, 120); eq(by["firefly.ult"].metadata.stateChange.enter, "complete_combustion");
      eq(by["firefly.basic_enhanced"].type, "basic"); eq(by["firefly.basic_enhanced"].effects[0].value, 2.1);
      eq(by["firefly.skill_enhanced"].type, "skill"); eq(by["firefly.skill_enhanced"].effects[0].value, 3.0); eq(by["firefly.skill_enhanced"].metadata.onAttack[0].multiplier, 1.2);
      eq(by["firefly.skill_enhanced"].effects[1].config.kind, "damage_received");
      eq(by["firefly.passive"].metadata.triggers.length, 2);
      eq(f.uniqueMechanics.length, 1); eq(f.uniqueMechanics[0].type, "alternate_state"); eq(f.uniqueMechanics[0].config.definitions.complete_combustion.duration, 3);
      var js = JSON.stringify([f.skills, f.uniqueMechanics, f.baseStats, f.energy]); yes(js.indexOf("placeholder") === -1 && js.indexOf("null") === -1, "no placeholder flags or null values may remain in her kit");
      var v = CS.validateDefinition(f); yes(v.valid, JSON.stringify(v.errors));
      yes(shared.getReport().rejected.length === 0 && shared.count() === 10, "shared database loads cleanly");
    });

    /* ---------- 2. normal abilities ---------- */
    t("2. Normal Basic Attack: 100% ATK Fire, no SP, +20 Energy", function () {
      var g = go(), r = act(g, { type: "basic", targetId: "F1" }); yes(r.ok, r.error);
      eq(r.skillId, "firefly.basic"); eq(r.hits.length, 1); eq(r.hits[0].damage, D(215, 1.0, 100)); eq(r.costs.sp, 0); eq(C(g).currentSP, 2, "no SP spent");
      eq(C(g).currentEnergy, 20); eq(C(g).currentHP, 1000, "a Basic Attack costs no HP"); eq(C(g, "F1").currentHP, 1000 - D(215, 1.0, 100)); eq(U(g).state, "normal");
      yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("3. Normal Skill consumes 40% max HP, costs 1 SP, 180% ATK, +60 Energy", function () {
      var g = go(), r = act(g, { type: "skill", targetId: "F2" }); yes(r.ok, r.error);
      eq(r.skillId, "firefly.skill"); eq(r.hits[0].damage, D(215, 1.8, 100)); eq(r.costs.sp, 1); eq(C(g).currentSP, 1); eq(C(g).currentHP, 600, "1000 - 40%"); eq(C(g).currentEnergy, 60);
      var l = logs(g, "HP_CONSUMED"); eq(l.length, 1); eq(l[0].data.amount, 400); eq(l[0].data.before, 1000); eq(l[0].data.after, 600);
      eq(logs(g, "CHARACTER_DEFEATED").length, 0); eq(C(g).statusEffects.length, 0, "600 HP is above 50%: the talent is not active");
      yes(g.b.validate().valid);
    });
    t("4. The Skill can never reduce Firefly below 1 HP", function () {
      var g = go({ prep: function (b) { b.setResource("FF1", "hp", 300); } }); begin(g);
      var r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(r.ok, r.error);
      eq(C(g).currentHP, 1, "300 - 400 is clamped to 1"); yes(C(g).alive && !C(g).defeated, "still alive"); eq(logs(g, "HP_CONSUMED")[0].data.amount, 299); eq(logs(g, "HP_CONSUMED")[0].data.floored, true);
      eq(logs(g, "CHARACTER_DEFEATED").length, 0); eq(logs(g, "DAMAGE_DEALT").filter(function (x) { return x.targetInstanceIds[0] === "FF1"; }).length, 0, "HP consumption is not damage");
      var r2 = act(g, { type: "skill", targetId: "F1" }); yes(r2.ok, r2.error); eq(C(g).currentHP, 1, "at 1 HP the Skill is still usable and costs nothing more"); eq(logs(g, "HP_CONSUMED").length, 1, "nothing consumed, nothing logged");
      eq(C(g).currentSP, 0); yes(g.b.validate().valid);
    });
    t("5. Energy generation respects the Energy limit", function () {
      var g = go(); act(g, { type: "basic", targetId: "F1" }); eq(C(g).currentEnergy, 20); act(g, { type: "basic", targetId: "F1" }); eq(C(g).currentEnergy, 40);
      setE(g, 110); act(g, { type: "basic", targetId: "F1" }); eq(C(g).currentEnergy, 120, "capped at max 120"); var l = logs(g, "RESOURCE_GAINED"); eq(l[l.length - 1].data.amount, 10, "only the real gain is logged");
      var h = go({ prep: function (b) { b.setResource("FF1", "energy", 100); } }); act(h, { type: "skill", targetId: "F1" }); eq(C(h).currentEnergy, 120, "100 + 60 clamps to 120");
      var k = go(); k.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 10 }); eq(C(k).currentEnergy, 0, "no automatic energy unless a resource rule is enabled");
    });

    /* ---------- 3. ultimate ---------- */
    t("6. Ultimate needs 120 Energy; a refused Ultimate changes nothing", function () {
      var g = go(); setE(g, 119); begin(g); var s0 = snap(g.b);
      var r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "INSUFFICIENT_ENERGY"), JSON.stringify(r.errors)); eq(snap(g.b), s0, "state untouched");
      eq(C(g).currentEnergy, 119); eq(U(g).state, "normal"); eq(ccEffects(g).length, 0);
    });
    t("7. Ultimate activation: consumes Energy, enters Complete Combustion, advances her next action", function () {
      var g = go(); setE(g, 120); var r = act(g, { type: "ultimate" }); yes(r.ok, r.error);
      eq(r.skillId, "firefly.ult"); eq(r.costs.energy, 120); eq(C(g).currentEnergy, 0); eq(C(g).currentSP, 2, "the Ultimate costs no SP"); eq(r.hits.length, 0, "the Ultimate itself deals no damage");
      eq(U(g).state, "complete_combustion"); eq(U(g).remaining, 3); eq(logs(g, "STATE_ENTERED").length, 1); eq(logs(g, "ACTION_USED")[0].data.actionType, "ultimate");
      eq(g.e.peekNextActor().actorId, "FF1", "advanced by 100%: Firefly acts again right away"); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("8. Complete Combustion: SPD +30%, ATK +20% as removable status effects", function () {
      var g = go(); enterCC(g); var c = C(g);
      eq(c.currentStats.spd, 135.2); eq(c.currentStats.atk, 258); eq(c.baseStats.spd, 104, "base stats are never written"); eq(c.baseStats.atk, 215);
      eq(ccEffects(g).length, 2); yes(ccEffects(g).every(function (e) { return e.duration === "permanent" && e.metadata.stateName === "complete_combustion"; }));
      eq(g.b.getTimelineEntry("FF1").speed, 135.2, "the timeline follows the new SPD");
      var st = g.s.getState("FF1"); eq(st.ok, true); eq(st.state, "complete_combustion"); eq(st.active, true); eq(st.remaining, 3); eq(st.label, "Complete Combustion");
    });

    /* ---------- 4. enhanced abilities ---------- */
    t("9. Enhanced Basic Attack: replaces the Basic Attack, 210% ATK, no SP", function () {
      var g = go(); enterCC(g); var sp = C(g).currentSP, r = act(g, { type: "basic", targetId: "F1" }); yes(r.ok, r.error);
      eq(r.skillId, "firefly.basic_enhanced", "the enhanced version is picked automatically"); eq(r.hits[0].damage, D(258, 2.1, 100)); yes(r.hits[0].damage > D(215, 1.0, 100) * 2, "much stronger than the normal Basic Attack");
      eq(C(g).currentSP, sp); eq(C(g).currentHP, 1000);
    });
    t("10. Enhanced Skill: full damage to the target, reduced damage to the others, vulnerability debuff", function () {
      var g = go(); enterCC(g); var sp = C(g).currentSP, hp = C(g).currentHP, r = act(g, { type: "skill", targetId: "F2" }); yes(r.ok, r.error);
      eq(r.skillId, "firefly.skill_enhanced"); eq(r.costs.sp, 1); eq(C(g).currentSP, sp - 1); eq(C(g).currentHP, hp, "no HP is consumed");
      eq(r.hits[0].damage, D(258, 3.0, 100)); eq(C(g, "F2").currentHP, 1000 - D(258, 3.0, 100));
      var splash = D(258, 1.2, 100); eq(C(g, "F1").currentHP, 1000 - splash); eq(C(g, "F3").currentHP, 1000 - splash); yes(splash < D(258, 3.0, 100));
      var v = C(g, "F2").statusEffects.filter(function (e) { return e.effectId === "firefly_vulnerability"; }); eq(v.length, 1); eq(v[0].value.amount, 20); eq(v[0].remainingTurns, 2); eq(v[0].effectType, "debuff");
      eq(C(g, "F1").statusEffects.length, 0, "only the target is marked");
      var again = act(g, { type: "skill", targetId: "F2" }); yes(again.ok, again.error); eq(again.hits[0].damage, Math.round(D(258, 3.0, 100) * 1.2 * 1) || 0, "the debuff makes the target take 20% more");
    });
    t("11. Enhanced abilities are rejected outside Complete Combustion", function () {
      var g = go(); begin(g); var s0 = snap(g.b);
      var a = g.e.executeAction({ type: "basic", skillId: "firefly.basic_enhanced", targetId: "F1" }); yes(has(a, "STATE_REQUIREMENT_NOT_MET"), JSON.stringify(a.errors)); eq(snap(g.b), s0);
      var b = g.e.executeAction({ type: "skill", skillId: "firefly.skill_enhanced", targetId: "F1" }); yes(has(b, "STATE_REQUIREMENT_NOT_MET")); eq(snap(g.b), s0, "no SP, HP or Energy spent");
      var ok = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(ok.ok, ok.error); eq(ok.skillId, "firefly.basic", "without skillId the normal ability is chosen");
    });
    t("12. Normal abilities are rejected during Complete Combustion", function () {
      var g = go(); enterCC(g); begin(g); var s0 = snap(g.b), hp = C(g).currentHP, sp = C(g).currentSP;
      var a = g.e.executeAction({ type: "basic", skillId: "firefly.basic", targetId: "F1" }); yes(has(a, "STATE_REQUIREMENT_NOT_MET"), JSON.stringify(a.errors)); eq(snap(g.b), s0);
      var b = g.e.executeAction({ type: "skill", skillId: "firefly.skill", targetId: "F1" }); yes(has(b, "STATE_REQUIREMENT_NOT_MET")); eq(snap(g.b), s0); eq(C(g).currentHP, hp, "no HP consumed"); eq(C(g).currentSP, sp);
      var st = g.s.getAbilityStatus("FF1").abilities, by = {}; st.forEach(function (x) { by[x.skillId] = x; });
      eq(by["firefly.basic"].uniqueRequirementsMet, false); eq(by["firefly.skill"].uniqueRequirementsMet, false); eq(by["firefly.basic_enhanced"].uniqueRequirementsMet, true); eq(by["firefly.skill_enhanced"].uniqueRequirementsMet, true);
    });

    /* ---------- 5. duration / expiration / restoration ---------- */
    t("13. Duration counts Firefly's own turns only (not enemy turns, not the entering turn)", function () {
      var g = go({ teams: teams([ff("FF1")], [foe("S1", "t.fast")]) }); until(g, "FF1"); enterCC(g); eq(U(g).remaining, 3, "the turn of the Ultimate does not count");
      until(g, "FF1"); eq(U(g).remaining, 3, "enemy turns in between do not count"); var r1 = g.e.executeAction({ type: "basic", targetId: "S1" }); yes(r1.ok, r1.error); eq(U(g).remaining, 2);
      until(g, "FF1"); var r2 = g.e.executeAction({ type: "basic", targetId: "S1" }); yes(r2.ok, r2.error); eq(U(g).remaining, 1); eq(g.s.getState("FF1").active, true);
      eq(r1.skillId, "firefly.basic_enhanced"); eq(r2.skillId, "firefly.basic_enhanced");
    });
    t("14. Expiration after 3 turns restores the normal abilities", function () {
      var g = go(); enterCC(g);
      for (var i = 0; i < 3; i++) { var r = act(g, { type: "basic", targetId: "F1" }); yes(r.ok, r.error); eq(r.skillId, "firefly.basic_enhanced", "turn " + (i + 1) + " is still enhanced"); }
      eq(U(g).state, "normal"); eq(U(g).remaining, 0); eq(g.s.getState("FF1").active, false); var ex = logs(g, "STATE_EXITED"); eq(ex.length, 1); eq(ex[0].data.reason, "expired");
      var n = act(g, { type: "basic", targetId: "F1" }); yes(n.ok, n.error); eq(n.skillId, "firefly.basic", "the normal Basic Attack is back");
      begin(g); yes(has(g.e.executeAction({ type: "basic", skillId: "firefly.basic_enhanced", targetId: "F1" }), "STATE_REQUIREMENT_NOT_MET"), "enhanced is gone again");
    });
    t("15. SPD / ATK return to their baseline; Speed is never permanently increased", function () {
      var g = go({ teams: teams([ff("FF1")], [foe("F1", "t.wall")]) }); eq(C(g).currentStats.spd, 104);
      for (var cycle = 0; cycle < 2; cycle++) {
        enterCCAtNextTurn(g); eq(C(g).currentStats.spd, 135.2); for (var i = 0; i < 3; i++) { var r = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(r.ok, r.error); if (i < 2) begin(g); }
        eq(C(g).currentStats.spd, 104, "cycle " + cycle); eq(C(g).currentStats.atk, 215); eq(C(g).statModifiers.spd == null || C(g).statModifiers.spd === 0, true, "no leftover SPD modifier");
        eq(C(g).statModifiers.atk == null || C(g).statModifiers.atk === 0, true); eq(ccEffects(g).length, 0); eq(g.b.getTimelineEntry("FF1").speed, 104);
        eq(g.b.getTimelineEntry("FF1").baseActionValue, EN.Timeline.baseActionValue(104));
      }
      function enterCCAtNextTurn(h) { enterCC(h); begin(h); }
      eq(logs(g, "STATE_ENTERED").length, 2); eq(logs(g, "STATE_EXITED").length, 2); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
    });
    t("16. A second Ultimate cannot be started during Complete Combustion", function () {
      var g = go(); enterCC(g); begin(g); setE(g, 120); var s0 = snap(g.b);
      var r = g.e.executeAction({ type: "ultimate" }); yes(has(r, "STATE_ALREADY_ACTIVE"), JSON.stringify(r.errors)); eq(snap(g.b), s0, "Energy is not spent");
      eq(C(g).currentEnergy, 120); eq(U(g).remaining, 3); eq(ccEffects(g).length, 2, "no duplicate modifiers"); eq(C(g).currentStats.spd, 135.2, "SPD is not stacked");
      var st = g.s.getAbilityStatus("FF1").abilities.filter(function (x) { return x.skillId === "firefly.ult"; })[0]; eq(st.uniqueRequirementsMet, false); eq(st.code, "STATE_ALREADY_ACTIVE");
    });

    /* ---------- 6. talent ---------- */
    t("17. Talent: at or below 50% HP Firefly takes 20% less damage (through the normal effect system)", function () {
      var g = go(); g.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 100 }); eq(C(g).statusEffects.length, 0, "900/1000 HP: not active"); eq(C(g).currentHP, 900);
      setHP(g, 400); g.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 100 }); eq(C(g).currentHP, 300, "the hit that triggers it is full damage");
      var e = C(g).statusEffects.filter(function (x) { return x.effectId === "firefly_carapace"; }); eq(e.length, 1); eq(e[0].value.amount, -20); eq(e[0].remainingTurns, 2); eq(e[0].effectType, "buff");
      g.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 100 }); eq(C(g).currentHP, 220, "100 → 80 damage"); eq(C(g).statusEffects.filter(function (x) { return x.effectId === "firefly_carapace"; }).length, 1, "refreshed, not stacked");
      act(g, { type: "basic", targetId: "F1" }); eq(C(g).statusEffects.length, 1, "1 turn left"); act(g, { type: "basic", targetId: "F1" }); eq(C(g).statusEffects.length, 0, "expired after 2 of her turns");
      var h = go({ prep: function (b) { b.setResource("FF1", "hp", 600); } }); act(h, { type: "skill", targetId: "F1" }); eq(C(h).currentHP, 200);
      eq(C(h).statusEffects.filter(function (x) { return x.effectId === "firefly_carapace"; }).length, 1, "using the Skill at low HP also triggers it");
      var k = go(); act(k, { type: "skill", targetId: "F1" }); eq(C(k).statusEffects.length, 0, "1000 → 600 HP is above 50%");
      var d = go({ prep: function (b) { b.setResource("FF1", "hp", 30); } }); d.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 500 }); yes(C(d).defeated, "a killing blow still kills"); eq(C(d).statusEffects.length, 0);
    });

    /* ---------- 7. multiple instances ---------- */
    t("18. Several Fireflies in one battle never share state", function () {
      var g = go({ db: makeDb(), teams: teams([ff("FF1"), ff("FF2")], [foe("F1", "t.wall")]) });
      until(g, "FF1"); enterCC(g, "FF1"); eq(U(g, "FF1").state, "complete_combustion"); eq(U(g, "FF2").state, "normal", "the other Firefly is unaffected"); eq(C(g, "FF2").currentStats.spd, 104); eq(C(g, "FF2").statusEffects.length, 0);
      until(g, "FF1"); yes(g.e.executeAction({ type: "basic", targetId: "F1" }).ok); eq(U(g, "FF1").remaining, 2);
      until(g, "FF2"); var r = g.e.executeAction({ type: "skill", targetId: "F1" }); yes(r.ok, r.error); eq(r.skillId, "firefly.skill", "FF2 still uses her normal Skill"); eq(C(g, "FF2").currentHP, 600); eq(C(g, "FF1").currentHP, 1000);
      until(g, "FF2"); setE(g, 120, "FF2"); var u = g.e.executeAction({ type: "ultimate" }); yes(u.ok, u.error); eq(U(g, "FF2").remaining, 3); yes(U(g, "FF1").remaining <= 2, "FF1 keeps counting on its own");
      eq(C(g, "FF2").currentStats.spd, 135.2); eq(C(g, "FF1").currentStats.spd, 135.2); eq(ccEffects(g, "FF1").length, 2); eq(ccEffects(g, "FF2").length, 2);
      var ids = {}; ccEffects(g, "FF1").concat(ccEffects(g, "FF2")).forEach(function (e) { ids[e.effectInstanceId] = 1; }); eq(Object.keys(ids).length, 4, "four separate effect instances");
      eq(g.e.getTriggers().filter(function (x) { return x.ownerId === "FF1"; }).length, g.e.getTriggers().filter(function (x) { return x.ownerId === "FF2"; }).length, "each Firefly owns the same set of triggers");
    });

    /* ---------- 8. snapshot / restore ---------- */
    t("19. Snapshot and restore preserve the transformation (same battle and a brand-new battle)", function () {
      var g = go(); enterCC(g); act(g, { type: "basic", targetId: "F1" }); eq(U(g).remaining, 2);
      var s = jc(g.b.getSnapshot()), sj = JSON.stringify(s), trig = g.e.getTriggers().length;
      act(g, { type: "basic", targetId: "F1" }); eq(U(g).remaining, 1); yes(g.b.restoreSnapshot(s).ok);
      eq(U(g).remaining, 2, "rolled back"); eq(U(g).state, "complete_combustion"); eq(C(g).currentStats.spd, 135.2); eq(ccEffects(g).length, 2); eq(g.e.getTriggers().length, trig, "no duplicate triggers");
      act(g, { type: "basic", targetId: "F1" }); eq(U(g).remaining, 1); act(g, { type: "basic", targetId: "F1" }); eq(U(g).state, "normal"); eq(C(g).currentStats.spd, 104, "expires exactly once after a restore");
      var r = BS.restore(JSON.parse(sj), { characterDB: db }); yes(r.ok, r.error); eq(r.battle.getCharacter("FF1").uniqueState.state.values.remaining, 2);
      var a = CS.attachEngine(r.battle, { rng: fixed(0.99) }, { characterDB: db }); yes(a.ok, a.error);
      eq(r.battle.getCharacter("FF1").uniqueState.state.values.state, "complete_combustion", "attach must not overwrite the restored state"); eq(r.battle.getCharacter("FF1").uniqueState.state.values.remaining, 2);
      var n = { b: r.battle, e: a.engine, s: a.session }; eq(a.engine.getTriggers().length, trig);
      var x1 = act(n, { type: "basic", targetId: "F1" }); yes(x1.ok, x1.error); eq(x1.skillId, "firefly.basic_enhanced"); eq(U(n).remaining, 1);
      yes(act(n, { type: "basic", targetId: "F1" }).ok); eq(U(n).state, "normal"); eq(C(n).currentStats.spd, 104); eq(C(n).currentStats.atk, 215); eq(ccEffects(n).length, 0);
      yes(g.b.validate().valid && n.b.validate().valid);
    });

    /* ---------- 9. atomicity ---------- */
    t("20. Invalid or failing actions roll back completely (HP, Energy, SP, state)", function () {
      var g = go(); begin(g); var s0 = snap(g.b);
      yes(has(g.e.executeAction({ type: "skill", targetId: "FF1" }), "FRIENDLY_FIRE")); yes(has(g.e.executeAction({ type: "skill" }), "MISSING_TARGET")); yes(has(g.e.executeAction({ type: "skill", targetId: "ghost" }), "UNKNOWN_TARGET"));
      yes(has(g.e.executeAction({ type: "ultimate", targetId: "F1" }), "TARGET_NOT_ALLOWED")); yes(has(g.e.executeAction({ type: "basic", skillId: "firefly.skill", targetId: "F1" }), "SKILL_TYPE_MISMATCH")); eq(snap(g.b), s0);
      yes(g.e.registerAbilityGate({ id: "g.late", commit: function () { throw new Error("late failure"); } }).ok);
      var r = g.e.executeAction({ type: "skill", targetId: "F1" }); eq(r.ok, false); eq(r.rolledBack, true, "the HP cost is rolled back with the action"); eq(snap(g.b), s0); eq(C(g).currentHP, 1000); eq(C(g).currentSP, 2);
      g.e.unregisterAbilityGate("g.late"); setE(g, 120); var s1 = snap(g.b); g.e.registerAbilityGate({ id: "g.late2", commit: function () { throw new Error("late failure"); } });
      var u = g.e.executeAction({ type: "ultimate" }); eq(u.rolledBack, true, "entering the state is rolled back with the action"); eq(snap(g.b), s1); eq(U(g).state, "normal"); eq(ccEffects(g).length, 0); eq(C(g).currentStats.spd, 104); eq(C(g).currentEnergy, 120);
      g.e.unregisterAbilityGate("g.late2"); var ok = g.e.executeAction({ type: "ultimate" }); yes(ok.ok, ok.error); eq(U(g).state, "complete_combustion");
    });

    /* ---------- 10. Acheron ---------- */
    t("21. Interaction with Acheron: independent mechanics, independent stats", function () {
      var g = go({ teams: teams([ff("FF1")], [ach("AC1")]), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); } });
      var s = begin(g); eq(s.actorId, "AC1", "Acheron (SPD 105) acts first"); var u = g.e.executeAction({ type: "ultimate" }); yes(u.ok, u.error);
      eq(C(g, "FF1").currentStats.def, 72, "Acheron's DEF debuff lands on Firefly"); eq(C(g, "AC1").uniqueState.stacks.values.stacks, 0, "9 stacks consumed");
      until(g, "FF1"); enterCC(g); eq(C(g).currentStats.spd, 135.2); eq(C(g).currentStats.atk, 258); eq(C(g).currentStats.def, 72, "Combustion does not touch the DEF debuff");
      eq(C(g, "AC1").currentStats.spd, 105, "Acheron is unaffected by Firefly's state"); eq(C(g, "AC1").currentStats.atk, 220); eq(C(g, "AC1").uniqueState.stacks.values.stacks, 0, "Firefly's Ultimate deals no damage, so Acheron gains nothing");
      for (var i = 0; i < 3; i++) { until(g, "FF1"); var r = g.e.executeAction({ type: "basic", targetId: "AC1" }); yes(r.ok, r.error); }
      eq(U(g).state, "normal"); eq(C(g).currentStats.spd, 104); eq(C(g).currentStats.atk, 215); eq(C(g, "AC1").currentStats.def, 85, "Acheron's DEF is intact");
      yes(C(g, "AC1").uniqueState.stacks.values.stacks >= 1 && C(g, "AC1").uniqueState.stacks.values.stacks <= 9, "Acheron stacks stay within 0-9"); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors));
      var a = go({ teams: teams([ach("AC1"), ff("FF1")], [foe("F1"), foe("F2")]) }); until(a, "AC1"); yes(a.e.executeAction({ type: "skill", targetId: "F1" }).ok); eq(U(a, "FF1").state, "normal");
      eq(C(a, "AC1").uniqueState.stacks.values.stacks, 2, "Firefly's presence does not change Acheron's stack gain"); yes(has(a.e.executeAction({ type: "ultimate" }), "NO_ACTIVE_TURN"));
    });
    t("22. Acheron's completed kit is unchanged", function () {
      var a = shared.get("hsr.acheron"); eq(a.baseStats.hp, 1150); eq(a.baseStats.atk, 220); eq(a.baseStats.spd, 105); eq(a.energy.mode, "none"); eq(a.skills.length, 5); eq(a.uniqueMechanics[0].config.maxStacks, 9);
      eq(a.skills[2].conditions[0].params.amount, 9); eq(a.skills[3].metadata.triggers.length, 4);
      var legacy = base.createCharacterDB({ registries: base.createRegistries(), seed: base.TestData.characters() });
      /* Phase 3D: Jinhsi became playable on purpose; the generic placeholder fixture (TestData) is the one that stays untouched. */
      ["wuwa.jinhsi"].forEach(function (id) { eq(legacy.get(id).dataStatus, "placeholder", id + " stays a placeholder in the legacy fixture"); yes(shared.get(id).dataStatus !== "placeholder", id + " is a complete playable kit since Phase 3D"); });
    });

    /* ---------- 11. defeat ---------- */
    t("23. Defeated Fireflies lose the state, cannot act, and come back in the normal state", function () {
      var g = go({ teams: teams([ff("FF1"), ach("AC1")], [foe("F1"), foe("F2")]) }); until(g, "FF1"); enterCC(g); eq(C(g).currentStats.spd, 135.2);
      yes(g.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 99999 }).ok); yes(C(g).defeated);
      eq(U(g).state, "normal"); eq(U(g).remaining, 0); eq(C(g).statusEffects.length, 0); eq(C(g).currentStats.spd, 104, "modifiers are gone"); eq(logs(g, "STATE_EXITED")[0].data.reason, "defeated");
      for (var i = 0; i < 6; i++) { var s = g.e.startTurn(); yes(s.ok, s.error); yes(s.actorId !== "FF1", "a defeated Firefly never gets a turn"); var tgt = C(g, s.actorId).teamId === "A" ? "F1" : "AC1"; yes(g.e.executeAction({ type: "basic", targetId: tgt }).ok); }
      begin(g); yes(has(g.e.executeAction({ type: "basic", actorId: "FF1", targetId: "F1" }), "ACTOR_DEFEATED"));
      var cur = g.b.getInfo().currentActorId; var rv = cur ? null : g.e.revive({ targetId: "FF1", sourceId: "AC1" }); eq(rv, null);
    });
    t("24. A revived Firefly starts in the normal state", function () {
      var g = go({ teams: teams([ff("FF1"), ach("AC1")], [foe("F1")]) }); until(g, "FF1"); enterCC(g);
      yes(g.e.dealDamage({ sourceId: "F1", targetId: "FF1", amount: 99999 }).ok); eq(U(g).state, "normal");
      var guard = g.b.getInfo().currentActorId; if (guard) { var x = g.e.executeAction({ type: "basic", targetId: "F1" }); }
      var rv = g.e.revive({ targetId: "FF1", sourceId: "AC1" }); yes(rv.ok, rv.error); eq(U(g).state, "normal"); eq(C(g).currentStats.spd, 104); eq(C(g).currentStats.atk, 215); eq(ccEffects(g).length, 0);
      until(g, "FF1"); var r = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(r.ok, r.error); eq(r.skillId, "firefly.basic");
    });

    /* ---------- 12. reusable system ---------- */
    t("25. The transformation system is reusable: a different character with different data", function () {
      var g = go({ teams: teams([{ characterId: "t.shifter", instanceId: "SH1" }], [foe("F1", "t.wall")]) }), sh = function () { return g.b.getCharacter("SH1"); }, vals = function () { return sh().uniqueState.form.values; };
      begin(g); eq(vals().state, "calm"); var s0 = snap(g.b);
      yes(has(g.e.executeAction({ type: "ultimate" }), "STATE_REQUIREMENT_NOT_MET"), "Calm Down needs frenzy"); eq(snap(g.b), s0);
      var r = g.e.executeAction({ type: "skill" }); yes(r.ok, r.error); eq(vals().state, "frenzy"); eq(vals().remaining, 2); eq(sh().currentStats.def, 70); eq(sh().currentStats.critRate, 20);
      begin(g); yes(has(g.e.executeAction({ type: "skill" }), "STATE_ALREADY_ACTIVE"), "no duplicate transformation");
      var b = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(b.ok, b.error); eq(b.skillId, "sh.basic2"); eq(vals().remaining, 1);
      begin(g); yes(g.e.executeAction({ type: "basic", targetId: "F1" }).ok); eq(vals().state, "calm", "expired after 2 own turns"); eq(sh().currentStats.def, 100); eq(sh().currentStats.critRate, 0);
      begin(g); yes(g.e.executeAction({ type: "skill" }).ok); eq(vals().state, "frenzy"); begin(g); var x = g.e.executeAction({ type: "ultimate" }); yes(x.ok, x.error);
      eq(vals().state, "calm", "manual exit"); eq(sh().currentStats.def, 100); eq(logs(g, "STATE_EXITED").pop().data.reason, "ability"); eq(g.s.getState("SH1").state, "calm");
      eq(g.e.getTriggers().length, 2, "only the mechanic's own two triggers");
    });
    t("26. Bad transformation / cost data is rejected before anything is registered", function () {
      var f = function () { return jc(shared.get("hsr.firefly")); }, d;
      d = f(); delete d.uniqueMechanics[0].config.definitions; yes(codes(d).indexOf("BAD_MECHANIC_CONFIG") !== -1, "missing definitions");
      d = f(); d.uniqueMechanics[0].config.definitions.complete_combustion.duration = 0; yes(codes(d).indexOf("BAD_MECHANIC_CONFIG") !== -1, "duration 0");
      d = f(); d.uniqueMechanics[0].config.definitions.complete_combustion.modifiers[0].kind = "stun"; yes(codes(d).indexOf("BAD_MECHANIC_CONFIG") !== -1, "control effect as a modifier");
      d = f(); d.skills[3].conditions[0].params.state = "nope"; yes(codes(d).indexOf("BAD_CONDITION") !== -1, "unknown state in a condition");
      d = f(); d.skills[1].metadata.hpCost.percentMaxHp = 0; yes(codes(d).indexOf("BAD_HP_COST") !== -1, "0% HP cost");
      d = f(); d.skills[1].metadata.hpCost.leaveAtLeast = 0; yes(codes(d).indexOf("BAD_HP_COST") !== -1, "a cost that may kill");
      d = f(); d.skills[2].metadata.stateChange.enter = "normal"; yes(codes(d).indexOf("BAD_STATE_CHANGE") !== -1, "entering the default state");
      d = f(); d.skills[2].metadata.stateChange.mechanicId = "ghost"; yes(codes(d).indexOf("BAD_STATE_CHANGE") !== -1, "unknown mechanic");
      d = f(); d.skills[4].metadata.onAttack = [{ type: "nuke" }]; yes(codes(d).indexOf("UNSUPPORTED_ACTION") !== -1, "unknown onAttack action");
      d = f(); d.skills[4].metadata.onAttack = [{ type: "splash_damage", multiplier: -1 }]; yes(codes(d).indexOf("BAD_ACTION") !== -1, "negative splash");
      d = f(); d.skills[5].metadata.triggers[0].actions[0].effect.kind = "warp"; yes(codes(d).indexOf("BAD_ACTION") !== -1, "unknown effect kind in apply_effect");
      d = f(); d.skills[5].metadata.triggers[0].filter = { color: 1 }; yes(codes(d).indexOf("BAD_TRIGGER") !== -1, "unknown trigger filter");
      d = f(); d.id = "t.badff"; var bdb = makeDb([d]); delete d.uniqueMechanics[0].config.definitions;
      var bd2 = base.createCharacterDB({ registries: base.createRegistries(), seed: [shared.get("hsr.acheron"), dummy("t.foe", 1), d] }); yes(bd2.getReport().rejected.length === 0, "the generic schema accepts it; the skill system must not");
      var bg = go({ db: bd2, teams: teams([{ characterId: "t.badff", instanceId: "BF" }], [foe("F1")]), expectFail: true }); yes(has(bg.r, "INVALID_CHARACTER_DATA"), JSON.stringify(bg.r.errors && bg.r.errors[0]));
    });
    t("27. Resource limits and engine stay generic (versions, registries, shared database)", function () {
      eq(EN.version, "2D.1", "the engine module version is unchanged"); eq(CS.version, "3B.1");
      yes(CS.Behaviors.has("alternate_state") && CS.Conditions.has("state_is") && CS.Actions.has("splash_damage") && CS.Actions.has("apply_effect") && CS.Actions.has("state_tick") && CS.Actions.has("state_reset"));
      yes(CS.LOG_EVENT_TYPES.indexOf("STATE_ENTERED") !== -1 && CS.LOG_EVENT_TYPES.indexOf("HP_CONSUMED") !== -1);
      var before = JSON.stringify(shared.getAll()), g = go({ rules: "standard" }); enterCC(g); for (var i = 0; i < 4; i++) act(g, { type: i % 2 ? "skill" : "basic", targetId: "F1" });
      yes(C(g).currentEnergy <= 120 && C(g).currentSP >= 0 && C(g).currentSP <= 5, "limits held"); yes(g.b.validate().valid, JSON.stringify(g.b.validate().errors)); g.s.dispose(); eq(JSON.stringify(shared.getAll()), before, "shared database changed");
      var h = go(); eq(h.e.getTriggers().length, 5, "Firefly: 2 talent + 1 splash + 2 state triggers"); eq(h.e.getAbilityGates().length, 1);
    });
    t("28. Seeded RNG stays deterministic with Firefly (crits and splash included)", function () {
      function play(seed) {
        var g = go({ rng: EN.createSeededRng(seed).rng, teams: teams([ff("FF1")], [foe("F1", "t.wall"), foe("F2", "t.wall")]) }), out = [];
        begin(g); enterCC(g);
        for (var i = 0; i < 6; i++) { var s = g.e.startTurn(); yes(s.ok, s.error); var r = g.e.executeAction({ type: i % 2 ? "skill" : "basic", targetId: "F1" }); if (!r.ok) r = g.e.executeAction({ type: "basic", targetId: "F1" }); yes(r.ok, r.error); out.push(r.hits[0].damage + (r.hits[0].isCrit ? "c" : "")); }
        return out.join(",") + "|" + JSON.stringify(g.b.getLog().map(function (x) { return [x.eventType, x.message]; }));
      }
      eq(play(4242), play(4242)); 
    });
    t("29. All existing regression tests (2A + 2B + 2C + 2D + 3A = 141) still pass", function () {
      var all = (previous && previous()) || base.DevTests.runAll(), bad = [];
      ["phase2A", "phase2B", "phase2C", "phase2D", "phase3A"].forEach(function (k) { ((all[k] && all[k].results) || []).forEach(function (x) { if (!x.pass) bad.push(k + ": " + x.name + " — " + x.error); }); });
      eq(all.failed, 0, "regression failures: " + bad.join(" | ")); eq(all.total, 141);
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 3B diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAll3B() {
    var prev = base.DevTests.runAll(), c = runFireflyTests(function () { return prev; });
    return { passed: prev.passed + c.passed, failed: prev.failed + c.failed, total: prev.total + c.total, phase2A: prev.phase2A, phase2B: prev.phase2B, phase2C: prev.phase2C, phase2D: prev.phase2D, phase3A: prev.phase3A, phase3B: c };
  }

  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "3B.1";
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runFirefly: function () { return runFireflyTests(null); }, runAll: runAll3B }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: earlier phases stay as they were */ }
})(window);
