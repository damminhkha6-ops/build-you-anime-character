
/* PHASE 8A tests only: GachaArena.DevTests.runPhase8A(). Offline; no Firebase writes. */
(function (root) {
  "use strict";
  var base = root.GachaArena, doc = root.document;
  if (!base || !base.SkillInfo || !base.LocalPvP || !base.Images || base.DevTests.runPhase8A) return;
  var DB = base.CharacterDB, UI = base.BattleUI;
  var NEW = ["hsr.kafka", "hsr.aventurine", "genshin.furina", "wuwa.changli", "wuwa.lupa"], OLD = ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"];
  function runTests() {
    var results = [];
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) {
      if (UI.isOpen() || doc.querySelector("#gaBattle, #gaPve, #gaPvp, #gaColl")) { results.push({ name: name, pass: false, error: "close the current screen before testing" }); return; }
      try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); }
      finally { base.SkillInfo.close(); UI.close(); base.Images.close(); var back = doc.querySelector("#gaPvp .pp-back"); if (back) back.click(); }
    }
    t("8A all characters registered with unique ids and required fields", function () {
      var all = DB.getAll(), ids = all.map(function (c) { return c.id; });
      yes(ids.join() === OLD.concat(NEW, ["hsr.hysilens", "hsr.blackswan", "hsr.jiaoqiu", "hsr.silverwolf", "wuwa.zhezhi", "wuwa.verina", "hsr.ruanmei", "hsr.gallagher"]).join(), ids.join()); yes(!DB.getReport().rejected.length, "rejected entries");
      var skillIds = [];
      all.forEach(function (c) {
        ["name", "gameId", "gameName", "rarity", "element", "primaryRole"].forEach(function (k) { yes(c[k], c.id + " " + k); });
        ["hp", "atk", "def", "spd"].forEach(function (k) { yes(c.baseStats[k] > 0, c.id + " " + k); });
        yes(base.Images.config[c.id], c.id + " image entry"); c.skills.forEach(function (s) { skillIds.push(s.id); });
      });
      yes(new Set(skillIds).size === skillIds.length, "duplicate ability id");
    });
    t("8A every ability has a description matching its effect", function () {
      NEW.filter(function (x) { return x !== "hsr.kafka" && x !== "hsr.aventurine" && x !== "genshin.furina" && x !== "wuwa.changli" && x !== "wuwa.lupa"; }).forEach(function (id) {
        var d = DB.get(id), info = base.SkillInfo.describe(id); yes(d.skills.length === 3 && info.abilities.length === 3, id);
        d.skills.forEach(function (s) {
          var e = s.effects[0];
          yes(s.effects.length === 1 && e.type === "damage" && e.target === s.targetType, s.id);
          yes(s.description.indexOf(Math.round(e.value * 100) + "% ATK") >= 0 && s.description.indexOf("Placeholder") === 0, s.id + " text");
        });
      });
    });
    t("8A Collection lists all characters and opens their details", function () {
      yes(base.Images.open(), "not opened");
      DB.getAll().forEach(function (c) {
        var b = doc.querySelector('#gaColl [data-id="' + c.id + '"]'); yes(b, c.id); b.click();
        yes(doc.querySelectorAll("#gaColl fieldset").length === 2, c.id + " image manager"); doc.querySelector("#gaColl .co-wrap > button").click();
      });
    });
    t("8A team selection offers every character", function () {
      yes(base.LocalPvP && doc.querySelector("#nvGachaHub .ga-pvp")); doc.querySelector("#nvGachaHub .ga-pvp").click();
      DB.getAll().forEach(function (c) { yes(doc.querySelector('#gaPvp .pp-roster [data-id="' + c.id + '"]'), c.id); });
    });
    t("8A new characters use every ability in offline battles and finish them", function () {
      [1, 2, 3, 4, 5].forEach(function (seed) {
        var c = UI.open({ local: true, vfx: false, seed: seed, teams: { A: NEW, B: seed % 2 ? NEW : OLD } }), used = {};
        for (var i = 0; i < 800 && !c.finished(); i++) {
          c.confirmHandover();
          /* keep everyone alive until each new character has used all three abilities */
          if (seed === 1 && Object.keys(used).filter(function (k) { return NEW.some(function (id) { return k.indexOf(id) === 0; }); }).length < 12)
            c.battle.getCharacters().forEach(function (h) { c.battle.setResource(h.instanceId, "hp", h.maxHP); });
          var a = c.actor(), free = ["ultimate", "skill", "basic"].filter(function (x) { return !c.option(x).reason; });
          var type = free.filter(function (x) { return !used[a.characterId + x]; })[0] || free[0];
          yes(type && c.select(type) && c.choose(c.option(type).targets[0]).ok, a.characterName + " stalled"); used[a.characterId + type] = true;
        }
        yes(c.finished(), "seed " + seed + " did not finish");
        if (seed === 1) NEW.forEach(function (id) { ["basic", "skill", "ultimate"].forEach(function (x) { yes(used[id + x], id + " never used " + x); }); });
        UI.close();
      });
    });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }
  var ns = {}, prevAll = base.DevTests.runAll;
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runPhase8A: runTests, runAll: function () { var p = prevAll(), u = runTests(); return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, phase8A: u }); } }));
  root.GachaArena = Object.freeze(ns);
})(window);
