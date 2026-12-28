
/* PHASE 8B tests: GachaArena.DevTests.runPhase8B(). Offline. */
(function (root) {
  "use strict";
  var ns = root.GachaArena, base = ns && ns.DevTests; if (!base || base.runPhase8B) return;
  function run() {
    var UI = ns.BattleUI || ns.UI, out = [], K = "hsr.kafka";
    function yes(v, m) { if (!v) throw new Error(m || "failed"); }
    function t(name, fn) { try { fn(); out.push({ name: name, pass: true }); } catch (e) { out.push({ name: name, pass: false, error: String(e.message || e) }); } finally { UI.close(); } }
    function open() { var c = UI.open({ local: true, vfx: false, seed: 7, teams: { A: [K, "hsr.acheron"], B: ["wuwa.jinhsi", "hsr.firefly"] } }); yes(c, "no battle"); return c; }
    function all(c) { return c.dev.battle.getActiveCharacters(); }
    function foe(c) { return all(c).filter(function (x) { return x.teamId === "B"; })[0]; }
    function shock(x) { return x.statusEffects.filter(function (e) { return e.effectId === "kafka_shock"; }); }
    var B = ["wuwa.jinhsi", "hsr.firefly", "hsr.jing-yuan"];
    function open(ai) { var c = UI.open(ai ? { ai: false, vfx: false, seed: 7, encounter: { playerTeam: B, enemyTeam: [K, "hsr.acheron"] } } : { local: true, vfx: false, seed: 7, teams: { A: [K, "hsr.acheron"], B: B } }); yes(c, "no battle"); return c; }
    function G(c, id) { return c.dev.battle.getCharacter(id); }
    function set(c, id, k, v) { c.dev.battle.setResource(id, k, v); }
    function dots(c, id, eff) { return G(c, id).statusEffects.filter(function (e) { return e.effectType === "damage_over_time" && (!eff || e.effectId === eff); }); }
    function act(c, type, target) { c.confirmHandover(); yes(c.select(type), "cannot select " + type); var r = c.choose(target || c.option(type).targets[0]); yes(r.ok, r.error); }
    function heal(c) { c.dev.battle.getActiveCharacters().forEach(function (x) { set(c, x.instanceId, "hp", x.maxHP); }); }
    function turnOf(c, id) { for (var i = 0; i < 60; i++) { var a = c.actor(); if (a.instanceId === id) { c.confirmHandover(); return; } heal(c); if (!c.local && a.teamId === "B") c.enemyAct(); else if (!c.option("basic").reason) act(c, "basic"); } throw new Error("no turn for " + id); }
    function idOf(c, ch) { return c.dev.battle.getCharacters().filter(function (x) { return x.characterId === ch; })[0].instanceId; }
    function foes(c) { return B.map(function (x) { return idOf(c, x); }); }
    function fired(c) { return c.dev.engine.getTriggers().filter(function (h) { return /kafka_talent/.test(h.id); })[0].fired; }
    function dot(c, id, name, ratio, turns, mode, max) { var r = c.dev.engine.applyEffect({ kind: "damage_over_time", effectId: name, atkRatio: ratio, duration: turns, stackBehavior: mode || "refresh", maxStacks: max || 1, targetId: id, sourceId: idOf(c, K) }); yes(r.ok, r.error); }
    function left(c, id) { return dots(c, id, "kafka_shock")[0].remainingTurns; }
    t("kit described; no double Energy", function () { var d = ns.CharacterDB.get(K); yes(d.skills.length === 7); yes(d.skills.every(function (s) { return s.description && !(s.effects || []).some(function (e) { return e.type === "energy_mod"; }); })); });
    t("Shock application and Basic SP/Energy", function () {
      var c = open(), k = idOf(c, K); foes(c).forEach(function (f) { yes(dots(c, f, "kafka_shock").length === 1); });
      turnOf(c, k); set(c, k, "sp", 0); var e = G(c, k).currentEnergy; act(c, "basic"); yes(G(c, k).currentSP === 1, "sp"); yes(G(c, k).currentEnergy === e + 20, "energy");
    });
    t("Shock refresh and expiration", function () {
      var c = open(), f = foes(c)[0]; dot(c, f, "kafka_shock", 0.6, 3); dot(c, f, "kafka_shock", 0.6, 3); yes(dots(c, f).length === 1 && dots(c, f)[0].stackCount === 1 && left(c, f) === 3);
      dot(c, f, "burn", 0.5, 1); turnOf(c, f); heal(c); act(c, "basic"); yes(!dots(c, f, "burn").length, "burn should expire");
    });
    t("DoT damages at turn start, duration drops once", function () {
      var c = open(), f = foes(c)[0]; dot(c, f, "kafka_shock", 0.6, 3);
      for (var i = 0; i < 60; i++) { var hp = G(c, f).currentHP; if (!c.option("basic").reason) act(c, "basic"); if (c.actor().instanceId === f) break; heal(c); }
      yes(G(c, f).currentHP < hp, "no tick"); var n = left(c, f); act(c, "basic"); yes(left(c, f) === n - 1, "duration " + n);
    });
    [false, true].forEach(function (lethal) {
      t("Skill splash and detonation" + (lethal ? " when the primary dies" : ""), function () {
        var c = open(), k = idOf(c, K), f = foes(c); turnOf(c, k); f.forEach(function (x) { dot(c, x, "kafka_shock", 0.6, 3); }); heal(c); set(c, k, "sp", 3);
        if (lethal) set(c, f[1], "hp", 1);
        var hp = f.map(function (x) { return G(c, x).currentHP; }); act(c, "skill", f[1]);
        [0, 2].forEach(function (i) { yes(G(c, f[i]).currentHP < hp[i], "neighbour untouched"); yes(left(c, f[i]) === 3, "duration changed"); });
        yes(G(c, k).currentSP === 2); if (lethal) yes(G(c, f[1]).defeated && G(c, f[1]).currentHP === 0);
      });
    });
    t("Ultimate applies and detonates Shock", function () {
      var c = open(), k = idOf(c, K), f = foes(c); turnOf(c, k); heal(c); f.forEach(function (x) { dots(c, x).forEach(function (e) { c.dev.engine.removeEffect(e.effectInstanceId); }); });
      set(c, k, "energy", 120); act(c, "ultimate"); f.forEach(function (x) { yes(left(c, x) === 3); yes(G(c, x).currentHP < G(c, x).maxHP); }); yes(G(c, k).currentEnergy === 5, "energy " + G(c, k).currentEnergy);
    });
    t("four DoT types detonate and keep durations", function () {
      var c = open(), f = foes(c)[0]; dot(c, f, "burn", 0.5, 3); dot(c, f, "bleed", 0.7, 2); dot(c, f, "wind_shear", 0.25, 3, "stack", 3); dot(c, f, "wind_shear", 0.25, 3, "stack", 3);
      function snap() { return dots(c, f).map(function (e) { return e.effectId + e.remainingTurns + "x" + e.stackCount; }).join(); }
      var before = snap(), r = c.dev.engine.detonateDots({ targetId: f, ratio: 1 }); yes(r.ok && r.count === 4 && r.total > 0, r.error); yes(snap() === before);
    });
    t("Talent: ally Basic only, at most once per action, no recursion", function () {
      var c = open(), k = idOf(c, K), a = idOf(c, "hsr.acheron"); turnOf(c, a); heal(c); var n = fired(c), e = G(c, k).currentEnergy; act(c, "basic");
      yes(fired(c) === n + 1, "activations"); yes(G(c, k).currentEnergy === e + 10, "energy");
      turnOf(c, k); n = fired(c); act(c, "basic"); yes(fired(c) === n, "Kafka triggered herself");
    });
    t("defeated targets take no DoT damage", function () {
      var c = open(), f = foes(c)[0]; c.dev.engine.dealDamage({ targetId: f, amount: 99999 }); var r = c.dev.engine.detonateDots({ targetId: f, ratio: 1 }); yes(!r.ok || r.total === 0); yes(G(c, f).currentHP === 0);
    });
    t("AI picks Ultimate, Skill, Basic with living targets; no other DoT ally", function () {
      var c = open(true), k = idOf(c, K); function kturn() { turnOf(c, k); heal(c); }
      kturn(); set(c, k, "energy", 120); yes(c.enemyAct()); yes(G(c, k).currentEnergy === 5, "no ultimate");
      kturn(); set(c, k, "energy", 0); set(c, k, "sp", 2); dot(c, foes(c)[1], "kafka_shock", 0.6, 3); yes(c.enemyAct()); yes(G(c, k).currentSP === 1, "no skill");
      kturn(); set(c, k, "energy", 0); set(c, k, "sp", 0); yes(c.enemyAct()); yes(G(c, k).currentSP === 1, "no basic");
    });
    t("battle with existing characters finishes; SP and Energy stay in range", function () {
      var c = open();
      for (var i = 0; i < 300 && !c.finished(); i++) {
        c.confirmHandover(); var order = ["ultimate", "skill", "basic"], done = false, n = fired(c);
        for (var j = 0; j < 3 && !done; j++) { var op = c.option(order[j]); if (op.reason) continue; c.select(order[j]); done = c.choose(op.targets[0]).ok; }
        yes(done || c.finished(), "no legal action"); yes(fired(c) - n <= 1, "talent repeated");
        c.dev.battle.getCharacters().forEach(function (x) { yes(x.currentSP >= 0 && x.currentSP <= x.maxSP && x.currentEnergy >= 0 && x.currentEnergy <= x.maxEnergy, "range"); });
      }
      yes(c.finished(), "did not finish");
    });
    return { total: out.length, passed: out.filter(function (r) { return r.pass; }).length, failed: out.filter(function (r) { return !r.pass; }), results: out };
  }
  root.GachaArena = Object.freeze(Object.assign({}, ns, { DevTests: Object.freeze(Object.assign({}, base, { runPhase8B: run })) }));
})(window);
