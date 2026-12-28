
/* GachaArena.DevTests.runPhase8D(): offline, fresh local battles only. */
(function (root) {
  "use strict";
  var ns = root.GachaArena; if (!ns || !ns.DevTests) return;
  var base = ns.DevTests, F = "genshin.furina";
  function run() {
    var UI = ns.BattleUI || ns.UI, out = [], K = root.GA_FU_CFG;
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) { try { fn(); out.push({ name: name, pass: true }); } catch (e) { out.push({ name: name, pass: false, error: String(e.message || e) }); } finally { UI.close(); } }
    function open(foe) { var c = UI.open({ local: true, encounter: null, vfx: false, seed: 7, teams: { A: [F, "hsr.acheron"], B: [foe || "wuwa.jinhsi", "hsr.firefly"] } }); c.dev.battle.getCharacters().forEach(function (x) { c.dev.battle.setCurrentStat(x.instanceId, "critRate", 0); }); return c; }
    function all(c) { return c.dev.battle.getCharacters(); }
    function me(c) { return all(c).filter(function (x) { return x.characterId === F; })[0]; }
    function mate(c) { return all(c).filter(function (x) { return x.characterId === "hsr.acheron"; })[0]; }
    function fx(x, k) { return x.statusEffects.filter(function (e) { return e.effectId === k; })[0]; }
    function act(c, type) { c.confirmHandover(); var op = c.option(type); yes(!op.reason && c.select(type) && c.choose(op.targets[0]).ok, "cannot " + type + " " + (op.reason || "")); }
    function turn(c) { for (var i = 0; i < 40; i++) { c.confirmHandover(); if (c.actor().characterId === F) return; act(c, "basic"); } throw new Error("no turn"); }
    function log(c, label) { return c.dev.battle.getLog().filter(function (l) { return l.data && label.test(l.data.label || l.data.reason || ""); }); }
    function ult(c) { turn(c); c.dev.battle.setResource(me(c).instanceId, "energy", K.ultCost); act(c, "ultimate"); }
    t("Default Ousia, Salon damage and HP cost", function () { var c = open(); turn(c); yes(c.furina(me(c).instanceId).mode === "ousia"); act(c, "basic"); yes(log(c, /Usher|Chevalmarin|Crabaletta/).length, "no Salon hit"); yes(c.furina(me(c).instanceId).n > 0, "no Fanfare"); });
    t("HP cost stops at the floor", function () { var c = open(); turn(c); var m = mate(c), low = Math.floor(m.maxHP * K.floor / 100); c.dev.battle.setResource(m.instanceId, "hp", low); act(c, "basic"); yes(mate(c).currentHP >= low); });
    t("Switch to Pneuma, heal without overheal, cooldown", function () { var c = open(); turn(c); var m = mate(c); c.dev.battle.setResource(m.instanceId, "hp", 100); act(c, "skill"); yes(c.furina(me(c).instanceId).mode === "pneuma"); yes(mate(c).currentHP > 100 && log(c, /singer/).length, "no heal"); yes(all(c).every(function (x) { return x.currentHP <= x.maxHP; })); yes((me(c).cooldowns["furina.skill"] || 0) > 0, "no cooldown"); });
    t("Fanfare cap", function () { var c = open(); turn(c); for (var i = 0; i < 30; i++) { c.dev.engine.dealDamage({ targetId: mate(c).instanceId, amount: 5 }); c.dev.engine.heal({ targetId: mate(c).instanceId, amount: 5 }); } yes(c.furina(me(c).instanceId).n === K.max); yes(fx(mate(c), "fu_buff").value.amount === K.max * K.per); });
    t("Ultimate: one buff, then expires", function () { var c = open(); ult(c); ult(c); yes(me(c).statusEffects.filter(function (e) { return e.effectId === "fu_burst"; }).length === 1); yes(mate(c).statusEffects.filter(function (e) { return e.effectId === "fu_buff"; }).length <= 1); for (var i = 0; i < 40 && fx(me(c), "fu_burst"); i++) { all(c).forEach(function (x) { c.dev.battle.setResource(x.instanceId, "hp", x.maxHP); }); c.confirmHandover(); act(c, "basic"); } yes(!fx(me(c), "fu_burst"), "did not expire"); });
    t("AI mode choice", function () { var c = open(); turn(c); var m = mate(c); yes(!c.furinaWants(me(c), "skill"), "switched while healthy"); c.dev.battle.setResource(m.instanceId, "hp", 100); yes(c.furinaWants(me(c), "skill"), "ignored injury"); });
    t("Reset between battles", function () { var c = open(); turn(c); act(c, "skill"); UI.close(); c = open(); turn(c); var f = c.furina(me(c).instanceId); yes(f.mode === "ousia" && !fx(me(c), "fu_burst")); });
    t("Battles against every character end without trigger errors", function () { ns.DevTests && ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi", "hsr.kafka", "hsr.aventurine", "wuwa.changli", F].forEach(function (foe) { var c = open(foe === "hsr.firefly" ? "wuwa.changli" : foe); for (var i = 0; i < 800 && !c.finished(); i++) { c.confirmHandover(); act(c, "basic"); } yes(c.finished(), "endless vs " + foe); yes(!c.dev.battle.getLog().some(function (l) { return l.eventType === "TRIGGER_ERROR"; }), "trigger error vs " + foe); }); });
    return { total: out.length, passed: out.filter(function (r) { return r.pass; }).length, failed: out.filter(function (r) { return !r.pass; }), results: out };
  }
  root.GachaArena = Object.freeze(Object.assign({}, ns, { DevTests: Object.freeze(Object.assign({}, base, { runPhase8D: run })) }));
})(window);
