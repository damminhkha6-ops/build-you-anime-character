
/* PHASE 5C — GachaArena.LocalPvP: team draft and lifecycle only. Combat stays in BattleState / BattleEngine / BattleUI. No progression, no Firebase. */
(function (root) {
  "use strict";
  var base = root.GachaArena, doc = root.document;
  if (!base || !base.BattleUI || base.LocalPvP) return;
  var UI = base.BattleUI, DB = base.CharacterDB, SIDES = ["A", "B"], NAME = { A: "Player 1", B: "Player 2" }, screen = null;
  function el(tag, cls, parent, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); if (tag === "button") n.type = "button"; return n; }

  /* ---- draft model (no DOM) ---- */
  function createDraft(initial) {
    var teams = {};
    SIDES.forEach(function (t) { teams[t] = [0, 1, 2, 3].map(function (i) { var id = initial && initial[t] && initial[t][i]; return id && DB.get(id) && initial[t].indexOf(id) === i ? id : null; }); });
    function ok(t, i) { return SIDES.indexOf(t) >= 0 && i >= 0 && i < 4 && i === Math.floor(i); }
    function count(t) { return teams[t].filter(Boolean).length; }
    return {
      get: function (t) { return teams[t].slice(); }, count: count,
      set: function (t, i, id) { if (!ok(t, i) || !DB.get(id)) return false; var at = teams[t].indexOf(id); if (at >= 0 && at !== i) return false; teams[t][i] = id; return true; },
      remove: function (t, i) { if (!ok(t, i) || !teams[t][i]) return false; teams[t][i] = null; return true; },
      complete: function () { return count("A") === 4 && count("B") === 4; },
      teams: function () { return { A: teams.A.slice(), B: teams.B.slice() }; }
    };
  }
  function start(teams, opts) {
    if (UI.isOpen() || !teams) return null;
    var d = createDraft(teams);
    if (!d.complete() || SIDES.some(function (t) { return teams[t].length !== 4; })) return null;
    var picked = d.teams(); closeDraft();
    return UI.open(Object.assign({}, opts, { local: true, teams: picked, onChangeTeams: function () { openDraft(picked); } }));
  }

  /* ---- draft screen ---- */
  function closeDraft() {
    if (!screen) return false;
    var s = screen; screen = null; s.box.remove();
    if (s.nav) s.nav.removeAttribute("inert");
    if (s.back && s.back.isConnected && s.back.focus) s.back.focus();
    return true;
  }
  function openDraft(initial) {
    if (screen || UI.isOpen() || doc.getElementById("gaPve")) return false;
    var draft = createDraft(initial), side = "A", slot = 0, box = el("div", "", doc.body);
    box.id = "gaPvp"; ["data-nv-keep", "data-noi18n"].forEach(function (a) { box.setAttribute(a, ""); }); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Local PvP team draft");
    screen = { box: box, nav: doc.getElementById("navRoot"), back: doc.activeElement };
    if (screen.nav) screen.nav.setAttribute("inert", "");
    var wrap = el("div", "pp-wrap", box), back = el("button", "pp-back", wrap, "Back"); back.onclick = closeDraft;
    el("h2", "", wrap, "Local PvP: draft your teams");
    var help = el("p", "", wrap); help.setAttribute("aria-live", "polite");
    var board = el("div", "pp-teams", wrap), roster = el("div", "pp-roster", wrap), go = el("button", "pp-go", wrap);
    if (window.GachaArena.SkillInfo) window.GachaArena.SkillInfo.bar(wrap, box);
    el("style", "", box, "#gaPvp .pp-roster{margin-top:10px}");
    function nextEmpty(t) { return draft.get(t).indexOf(null); }
    function pick(id, e) {
      if (e && e.detail > 1) return;
      if (!draft.set(side, slot, id)) return;
      if (nextEmpty(side) >= 0) slot = nextEmpty(side);
      else { var other = side === "A" ? "B" : "A"; if (nextEmpty(other) >= 0) { side = other; slot = nextEmpty(other); } }
      render();
      var f = box.querySelector(draft.complete() ? ".pp-go" : ".pp-roster button:not(:disabled)"); if (f) f.focus({ preventScroll: true });
    }
    function render(focusSel) {
      board.textContent = ""; roster.textContent = "";
      SIDES.forEach(function (t) {
        var sec = el("section", t === side ? "on" : "", board), h = el("h3", "", sec); sec.setAttribute("data-t", t);
        el("span", "", h, NAME[t]); el("span", "", h, draft.count(t) === 4 ? "✔ Ready" : draft.count(t) + "/4 selected");
        draft.get(t).forEach(function (id, i) {
          var row = el("div", "pp-slot", sec), c = id && DB.get(id), b = el("button", "", row, (i + 1) + ". " + (c ? c.name : "Empty slot"));
          b.setAttribute("data-s", t + i); b.setAttribute("aria-pressed", String(t === side && i === slot));
          b.onclick = function () { side = t; slot = i; render('[data-s="' + t + i + '"]'); };
          if (c) { var x = el("button", "pp-x", row, "×"); x.setAttribute("aria-label", "Remove " + c.name + " from " + NAME[t]); x.onclick = function () { draft.remove(t, i); side = t; slot = i; render('[data-s="' + t + i + '"]'); }; }
        });
      });
      var team = draft.get(side);
      DB.getAll().forEach(function (c) {
        var b = el("button", "", roster), at = team.indexOf(c.id), s = c.baseStats; b.setAttribute("data-id", c.id);
        if (window.GachaArena.Images) window.GachaArena.Images.mount(el("span", "pp-art", b), c.id, "portrait");
        el("b", "", b, c.name); el("small", "", b, c.gameName + ", " + c.element + ", " + (c.metadata.roleLabel || String(c.primaryRole).replace(/_/g, " ")));
        el("small", "", b, "HP " + s.hp + " · ATK " + s.atk + " · DEF " + s.def + " · SPD " + s.spd);
        el("small", "", b, c.skills.filter(function (k) { return k.type === "skill" || k.type === "ultimate"; }).map(function (k) { return k.name; }).join(", "));
        if (at >= 0) el("small", "", b, "In slot " + (at + 1));
        b.disabled = at >= 0 && at !== slot; b.onclick = function (e) { pick(c.id, e); };
      });
      help.textContent = "Choosing for " + NAME[side] + ", slot " + (slot + 1) + ". Each team needs 4 different characters; both players may pick the same ones.";
      go.disabled = !draft.complete(); go.textContent = draft.complete() ? "Start match" : "Fill both teams to start";
      if (focusSel) { var f = box.querySelector(focusSel); if (f) f.focus(); }
    }
    go.onclick = function () { if (draft.complete()) start(draft.teams()); };
    box.onkeydown = function (e) { e.stopPropagation(); if (e.key === "Escape") closeDraft(); };
    if (draft.complete()) slot = 0; else { side = nextEmpty("A") >= 0 ? "A" : "B"; slot = nextEmpty(side); }
    render(); back.focus();
    return true;
  }

  var pve = doc.querySelector("#nvGachaHub .ga-play");
  if (pve) {
    var btn = el("button", "ga-pvp", pve.parentNode, "Local PvP"); btn.onclick = function () { openDraft(); };
    pve.parentNode.querySelector(".gh-cd").textContent = "Fight a computer-controlled team in PvE, or play 4v4 against a friend on this device.";
  }

  /* ---- tests: GachaArena.DevTests.runLocalPvP() ---- */
  function runTests() {
    var results = [], IDS = DB.getAll().slice(0, 4).map(function (c) { return c.id; }), TEAMS = { A: IDS, B: IDS };
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) {
      if (UI.isOpen() || screen) { results.push({ name: name, pass: false, error: "close the current screen before testing" }); return; }
      try { fn(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); }
      finally { UI.close(); closeDraft(); }
    }
    function match() { var c = start(TEAMS, { seed: 5, vfx: false }); yes(c, "no match"); return c; }
    function act(c) { c.skip(); c.confirmHandover(); yes(c.select("basic"), "select"); yes(c.choose(c.option("basic").targets[0]).ok, "choose"); }
    function finish(c, w) {
      for (var i = 0; i < 600 && !c.finished(); i++) {
        c.battle.getCharacters().forEach(function (x) { if (x.teamId !== w && !x.defeated && x.currentHP > 1) c.battle.adjustResource(x.instanceId, "hp", 1 - x.currentHP); });
        act(c);
      }
      c.onChange(); yes(c.winner() === w, "winner");
    }
    function q(s) { return doc.querySelector("#gaBattle " + s); }
    t("5C team selection and validation", function () {
      var d = createDraft(); yes(!d.complete() && start(d.teams()) === null);
      IDS.forEach(function (id, i) { yes(d.set("A", i, id)); }); yes(!d.complete()); IDS.forEach(function (id, i) { yes(d.set("B", i, id)); });
      yes(d.complete() && d.remove("B", 2) && !d.complete() && !d.set("A", 4, IDS[0]) && !d.set("A", 0, "none"));
      yes(d.set("B", 2, IDS[2]) && d.set("A", 0, IDS[0]), "replace");
    });
    t("5C duplicates: blocked in a team, allowed across teams", function () {
      var d = createDraft(); yes(d.set("A", 0, IDS[0]) && !d.set("A", 1, IDS[0]) && d.set("B", 0, IDS[0]));
      yes(start({ A: [IDS[0], IDS[0], IDS[1], IDS[2]], B: IDS }) === null);
    });
    t("5C draft screen and back", function () {
      yes(openDraft() && doc.querySelector("#gaPvp .pp-go").disabled);
      for (var i = 0; i < 8; i++) doc.querySelector("#gaPvp .pp-roster button:not(:disabled)").click();
      yes(!doc.querySelector("#gaPvp .pp-go").disabled);
      doc.querySelector("#gaPvp .pp-x").click(); yes(doc.querySelector("#gaPvp .pp-go").disabled);
      doc.querySelector("#gaPvp .pp-back").click(); yes(!doc.getElementById("gaPvp"));
    });
    t("5C both teams are human, no AI", function () {
      var c = match(), seen = {};
      for (var i = 0; i < 24 && !(seen.A && seen.B); i++) { seen[c.actor().teamId] = true; yes(!c.enemyAct(), "AI acted"); act(c); }
      yes(seen.A && seen.B);
    });
    t("5C handover gates input and skips same-player turns", function () {
      var c = match(), same = 0, changed = 0;
      yes(c.handover() && !c.select("basic") && !q(".ga-hand").hidden);
      for (var i = 0; i < 40 && !c.finished(); i++) {
        var seat = c.seat, next = c.actor().teamId;
        yes(!!c.handover() === (seat !== next)); yes(q(".ga-hand").hidden === (seat === next));
        if (seat === next) same++; else { changed++; yes(!c.select("basic")); q(".ga-ready").click(); }
        var n = c.battle.getInfo().actionNumber; act(c); yes(c.battle.getInfo().actionNumber === n + 1);
      }
      yes(changed > 1);
    });
    t("5C no actions while animating", function () {
      var c = match(), done; c.setPresenter({ play: function (s, d) { done = d; return { skip: function () {}, cancel: function () {} }; }, cancel: function () {} });
      act(c); yes(c.view.animating && c.handover() === null && !c.select("basic")); done("done"); yes(!c.view.animating);
    });
    [["A", "Player 1 Victory"], ["B", "Player 2 Victory"]].forEach(function (w) {
      t("5C " + w[1], function () { var c = match(); finish(c, w[0]); yes(q(".ga-modal b").textContent === w[1] && q(".ga-hand").hidden && !q(".ga-teams").hidden && q(".ga-retry").textContent === "Rematch"); });
    });
    t("5C draw", function () {
      var c = match(); yes(c.battle.setResult({ winnerTeamId: null, loserTeamIds: [], resultType: "draw" }).ok && c.battle.setStatus("finished").ok);
      c.onChange(); yes(q(".ga-modal b").textContent === "Draw");
    });
    t("5C rematch resets state and keeps teams; change teams and return", function () {
      var c = match(), initial = JSON.stringify(c.battle.getCharacters()); finish(c, "A"); q(".ga-retry").click();
      var n = UI.open(); yes(n !== c && c.view.disposed && n.seat === null && n.battle.getInfo().actionNumber === 0 && JSON.stringify(n.battle.getCharacters()) === initial);
      finish(n, "B"); q(".ga-teams").click(); yes(!UI.isOpen() && doc.querySelectorAll("#gaPvp").length === 1 && !doc.querySelector("#gaPvp .pp-go").disabled);
      doc.querySelector("#gaPvp .pp-go").click(); finish(UI.open(), "A"); q(".ga-leave").click(); yes(!UI.isOpen() && !doc.getElementById("gaBattle") && !doc.getElementById("gaPvp"));
    });
    t("5C no PvE rewards or progression", function () {
      var key = base.PvE.storageKey, read = function () { var raw = null; try { raw = root.localStorage.getItem(key); } catch (e) { /* unavailable */ } return raw + JSON.stringify(base.PvE.progress()); };
      var before = read(), c = match(); finish(c, "A"); yes(c.settlement === undefined && c.resultView === null && !q(".pr-box") && read() === before);
    });
    t("5C PvE and Classic entry points preserved", function () {
      yes(base.PvE.list().length === 3 && (root.I18N ? root.I18N.source(doc.querySelector("#nvGachaHub .ga-play")) : doc.querySelector("#nvGachaHub .ga-play")).textContent === "Play PvE");
      
      var c = UI.open({ ai: false, seed: 7, vfx: false }); yes(!c.local && c.handover() === null && !q(".ga-hand:not([hidden])") && q(".ga-teams").hidden);
    });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }

  var ns = {}, prevAll = base.DevTests.runAll;
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.LocalPvP = Object.freeze({ version: "5C", createDraft: createDraft, openDraft: openDraft, closeDraft: closeDraft, start: start });
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runLocalPvP: runTests, runAll: function () {
    var p = prevAll(), u = runTests(); return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, phase5C: u });
  } }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* earlier phases stay as they were */ }
})(window);
