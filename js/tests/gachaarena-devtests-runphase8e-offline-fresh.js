
/* GachaArena.DevTests.runPhase8E(): offline, fresh local battles only. */
(function (root) {
  "use strict";
  var ns = root.GachaArena; if (!ns || !ns.DevTests) return;
  var base = ns.DevTests, C = "wuwa.changli";
  function run() {
    var UI = ns.BattleUI || ns.UI, out = [], K = root.GA_CL_CFG;
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) { try { fn(); out.push({ name: name, pass: true }); } catch (e) { out.push({ name: name, pass: false, error: String(e.message || e) }); } finally { UI.close(); } }
    function open(ai) {
      var c = UI.open(ai ? { ai: false, vfx: false, seed: 7, encounter: { playerTeam: ["wuwa.jinhsi", "hsr.firefly"], enemyTeam: [C, "hsr.acheron"] } } : { local: true, encounter: null, vfx: false, seed: 7, teams: { A: [C, "hsr.acheron"], B: ["wuwa.jinhsi", "hsr.firefly"] } });
      all(c).forEach(function (x) { c.dev.battle.setCurrentStat(x.instanceId, "critRate", 0); }); return c;
    }
    function all(c) { return c.dev.battle.getCharacters(); }
    function me(c) { return all(c).filter(function (x) { return x.characterId === C; })[0]; }
    function set(c, k, v) { c.dev.battle.setResource(me(c).instanceId, k, v); }
    function stacks(c, n) { c.dev.battle.setUniqueValue(me(c).instanceId, "enflamement", "stacks", n); }
    function n(c) { return c.changli(me(c).instanceId); }
    function heal(c) { all(c).forEach(function (x) { if (x.alive) c.dev.battle.setResource(x.instanceId, "hp", x.maxHP); }); }
    function act(c, type) { c.confirmHandover(); var op = c.option(type); yes(!op.reason && c.select(type) && c.choose(op.targets[0]).ok, "cannot " + type + " " + (op.reason || "")); }
    function turn(c) { for (var i = 0; i < 60; i++) { c.confirmHandover(); heal(c); var a = c.actor(); if (a.characterId === C) { set(c, "sp", 3); return; } if (!c.local && a.teamId === "B") c.enemyAct(); else act(c, "basic"); } throw new Error("no turn"); }
    function hit(c, type) { var id = c.option(type).targets[0], hp = c.dev.battle.getCharacter(id).currentHP; act(c, type); return hp - c.dev.battle.getCharacter(id).currentHP; }
    t("Initial state", function () { var c = open(); yes(n(c) === 0); });
    t("Basic damages and gains 1", function () { var c = open(); turn(c); yes(hit(c, "basic") > 0); yes(n(c) === 1); });
    t("Skill damage and +2", function () { var c = open(); turn(c); yes(hit(c, "skill") > 0); yes(n(c) === 2); });
    t("Stacks never exceed 4", function () { var c = open(); turn(c); stacks(c, 3); act(c, "skill"); yes(n(c) === 4); turn(c); act(c, "basic"); yes(n(c) === 4); });
    t("Enhanced needs 4, consumes all, ignores base cooldown", function () {
      var c = open(); turn(c); stacks(c, 3); yes(c.option("skill").skill.id === "changli.skill"); var r = c.dev.engine.executeAction({ type: "skill", skillId: "changli.skill_enhanced", targetId: c.option("skill").targets[0] }); yes(!r.ok && n(c) === 3, "gate open");
      stacks(c, 4); yes(c.option("skill").skill.id === "changli.skill_enhanced"); yes(hit(c, "skill") > 0); yes(n(c) === 0, "left " + n(c)); yes(!me(c).statusEffects.some(function (e) { return e.effectId === "changli_enflamed"; }), "modifier left");
    });
    t("Ultimate damages, spends energy, restores 4", function () { var c = open(); turn(c); yes(c.option("ultimate").reason); set(c, "energy", K.ultCost); yes(hit(c, "ultimate") > 0); yes(n(c) === 4 && me(c).currentEnergy < K.ultCost); });
    t("AI choices", function () {
      [[4, 130, "changli.skill_enhanced"], [0, 130, "changli.ult"], [0, 0, "changli.skill"], [3, 100, "changli.basic"]].forEach(function (v) {
        var c = open(true); turn(c); stacks(c, v[0]); set(c, "energy", v[1]); yes(c.enemyAct()); var got = c.dev.battle.getLog({ eventType: "ACTION_USED" }).pop().data.skillId; yes(got === v[2], v[2] + " got " + got); UI.close();
      });
    });
    t("Enflamement label in HUD, ability details and log", function () {
      var c = open(); turn(c); var card = function () { return Array.prototype.filter.call(document.querySelectorAll('#gaBattle .ga-card'), function (n) { return n.getAttribute("data-c") === C; })[0]; };
      yes(c.resources(me(c).instanceId).indexOf("Enflamement: 0/4") >= 0, c.resources(me(c).instanceId).join()); act(c, "skill"); yes(card().textContent.indexOf("Enflamement: 2/4") >= 0, "HUD"); yes(card().getAttribute("data-cl") === "2", "aura");
      turn(c); stacks(c, 4); yes(c.resources(me(c).instanceId).join().indexOf("Enhanced READY") >= 0); act(c, "skill"); yes(card().getAttribute("data-cl") === "0", "aura left");
      var text = JSON.stringify(ns.SkillInfo.describe(C)) + JSON.stringify(c.dev.battle.getLog().filter(function (l) { return l.sourceInstanceId === me(c).instanceId || /Changli/.test(l.message); }));
      yes(/Enflamement, consumes all/.test(text), "requirement"); yes(!/Changli (gained|spent)[^"]*Incandescence/.test(text) && !/incandescence/i.test(JSON.stringify(ns.SkillInfo.describe(C))), "wrong name");
      yes(/Incandescence, consumes all/.test(JSON.stringify(ns.SkillInfo.describe("wuwa.jinhsi"))), "Jinhsi label");
    });
    t("Reset and cleanup", function () { var c = open(); turn(c); act(c, "skill"); UI.close(); yes(!document.querySelector(".cl-hit,.cl-phoenix,.cl-aura")); c = open(); yes(n(c) === 0 && !me(c).cooldowns["changli.skill"]); });
    t("Battles against every character finish", function () {
      ns.CharacterDB.getAll().forEach(function (f) {
        var c = UI.open({ local: true, encounter: null, vfx: false, seed: 3, teams: { A: [C, "hsr.acheron"], B: [f.id, "hsr.firefly"] } });
        for (var i = 0; i < 800 && !c.finished(); i++) { c.confirmHandover(); act(c, ["ultimate", "skill", "basic"].filter(function (x) { return !c.option(x).reason; })[0]); }
        yes(c.finished(), f.id); UI.close();
      });
    });
    return { total: out.length, passed: out.filter(function (r) { return r.pass; }).length, failed: out.filter(function (r) { return !r.pass; }), results: out };
  }
  root.GachaArena = Object.freeze(Object.assign({}, ns, { DevTests: Object.freeze(Object.assign({}, base, { runPhase8E: run })) }));
})(window);
