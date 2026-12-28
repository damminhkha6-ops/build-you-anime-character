
/* PHASE 6 — overlay keyboard routing, paused hidden animations and integration tests: GachaArena.DevTests.runPhase6() */
(function () {
  "use strict";
  var base = window.GachaArena, doc = document;
  if (!base || !base.BattleUI || !base.DevTests || base.DevTests.runPhase6) return;
  var OVERLAYS = "#gaBattle, #gaPve, #gaPvp, #gaColl";

  /* Focus can fall back to <body> (tap on empty space, rebuilt list, disabled button): keep Escape and 1-3 working. */
  doc.addEventListener("keydown", function (e) {
    var box = doc.querySelector(OVERLAYS);
    if (box) { if (!box.contains(e.target) && box.onkeydown) box.onkeydown(e); return; }
    var nav = window.AyCNav;
    if (e.key === "Escape" && e.target === doc.body && nav && (nav.screen === "gacha" || nav.screen === "modes")) {
      var back = doc.getElementById(nav.screen === "gacha" ? "nvBack2" : "nvBack1"); if (back) back.click();
    }
  });
  /* The hub is fully covered while an arena overlay is open, so its animations are wasted work. */
  var css = doc.createElement("style"); css.id = "ga-6-style";
  css.textContent = "#navRoot[inert] *{animation-play-state:paused!important}";
  doc.head.appendChild(css);

  function runTests() {
    var UI = base.BattleUI, results = [], ids = base.CharacterDB.getAll().slice(0, 4).map(function (c) { return c.id; });
    var opts = { local: true, vfx: false, seed: 11, teams: { A: ids, B: ids } };
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) {
      if (UI.isOpen() || doc.querySelector(OVERLAYS)) { results.push({ name: name, pass: false, error: "close the current screen before testing" }); return; }
      try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); }
      finally { UI.close(); }
    }
    function play(c) {
      for (var i = 0; i < 600 && !c.finished(); i++) {
        c.confirmHandover();
        var type = ["ultimate", "skill", "basic"].filter(function (x) { return !c.option(x).reason; })[0];
        yes(type && c.select(type) && c.choose(c.option(type).targets[0]).ok, "stalled");
      }
      yes(c.finished(), "did not finish");
      return JSON.stringify(c.battle.getCharacters().map(function (x) { return [x.currentHP, x.currentEnergy]; }));
    }
    t("6 seeded battle finishes, is deterministic, rejects late actions", function () {
      var c = UI.open(opts), first = play(c); yes(!c.choose("A1").ok && !c.select("basic")); UI.close();
      yes(play(UI.open(opts)) === first, "replay differs");
    });
    t("6 repeated entry and exit leaves one screen, then none", function () {
      for (var i = 0; i < 10; i++) { var c = UI.open(opts); yes(UI.open(opts) === c && doc.querySelectorAll("#gaBattle").length === 1); UI.close(); }
      yes(!doc.querySelector("#gaBattle"));
    });
    t("6 leaving a finished battle still settles it once", function () {
      var n = 0, c = UI.open(Object.assign({}, opts, { resultView: function () { n++; return doc.createElement("div"); } }));
      c.onChange = null; play(c); yes(n === 0); UI.close(); yes(n === 1, "settled " + n);
    });
    t("6 keys pressed on the page body reach the battle", function () {
      var c = UI.open(opts); c.confirmHandover();
      function key(k) { doc.body.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); }
      key("1"); yes(c.view.selected === "basic"); key("Escape"); yes(c.view.selected === null);
    });
    t("6 hub shows offline play as available", function () {
      var card = doc.querySelector("#nvGachaHub .gh-card.offline");
      yes(!card.querySelector(".gh-soon, .gh-lock") && !doc.querySelector("#nvGachaHub .gh-card.online .gh-soon, #nvGachaHub .gh-card.online .gh-lock") && doc.querySelectorAll("#nvGachaHub .gh-card.online .ga-pvp").length === 1);
    });
    t("6B every character uses Basic, Skill and Ultimate", function () {
      var c = UI.open(opts), used = {};
      for (var i = 0; i < 400 && Object.keys(used).length < 12; i++) {
        c.confirmHandover();
        c.battle.getCharacters().forEach(function (x) { c.battle.setResource(x.instanceId, "hp", x.maxHP); });
        var a = c.actor(), free = ["ultimate", "skill", "basic"].filter(function (x) { return !c.option(x).reason; });
        var type = free.filter(function (x) { return !used[a.characterId + x]; })[0] || free[free.length - 1];
        yes(type && c.select(type) && c.choose(c.option(type).targets[0]).ok, a.characterName + " stalled");
        used[a.characterId + type] = true;
      }
      yes(Object.keys(used).length === 12, "used only " + Object.keys(used).join());
    });
    t("6B leave confirmation pauses the AI and blocks input; exit clears timers", function () {
      var q = {}, n = 0, clock = { set: function (f) { q[++n] = f; return n; }, clear: function (i) { delete q[i]; } };
      var c = UI.open({ ai: true, vfx: false, seed: 7, clock: clock }), box = doc.getElementById("gaBattle");
      for (var i = 0; i < 12 && c.actor().teamId === "A"; i++) { c.select("basic"); c.choose(c.option("basic").targets[0]); }
      yes(c.actor().teamId === "B" && Object.keys(q).length === 1, "AI not scheduled");
      box.onkeydown({ key: "Escape" });
      yes(!box.querySelector(".ga-modal").hidden && box.querySelector(".ga-dock").hasAttribute("inert"), "not blocked");
      yes(Object.keys(q).length === 0 && !c.enemyAct(), "AI still active");
      box.onkeydown({ key: "Escape" });
      yes(box.querySelector(".ga-modal").hidden && !box.querySelector(".ga-dock").hasAttribute("inert") && Object.keys(q).length === 1, "not resumed");
      UI.close(); yes(Object.keys(q).length === 0, "timer left behind");
    });
    t("6B saves: wrong types and skipped unlocks are rejected", function () {
      var raw = JSON.stringify({ coins: true, enc: { standard: { wins: 1 } } });
      var p = base.PvE.createProgress({ getItem: function () { return raw; }, setItem: function () {}, removeItem: function () {} });
      var s = p.snapshot(); yes(s.coins === 0 && !s.byId.standard.unlocked && !s.byId.elite.unlocked);
    });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }

  var ns = {}; Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  var prevAll = base.DevTests.runAll;
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runPhase6: runTests, runAll: function () {
    var p = prevAll(), u = runTests();
    return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, phase6: u });
  } }));
  window.GachaArena = Object.freeze(ns);
})();
