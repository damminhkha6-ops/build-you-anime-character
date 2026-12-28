
(function (root) {
  "use strict";
  var doc = root.document, base = root.GachaArena, box = null, st = null, timer = 0;
  if (!base || !base.PvE || !base.PvE.adjust) return;
  var DB = base.CharacterDB, UI = base.BattleUI, FEE = 500, PRIZE = 1000;
  var ORDER = "ban:A ban:B pick:A pick:B ban:A ban:B pick:A pick:B pick:A pick:B pick:A pick:B".split(" ");
  // Phase 1: local provisional rank profile; online settlement is a later phase.
  var RKEY = "GachaArena:Ranked:profile:v1";
  var memory = null;
  var tiers = ["Bronze","Silver","Gold","Platinum","Diamond","Master","Grandmaster","Challenger"];
  function number(x) { return typeof x === "number" && isFinite(x) ? Math.max(0, Math.floor(x)) : 0; }
  function profile() {
    var raw = memory;
    try { var saved = localStorage.getItem(RKEY); if (saved) raw = JSON.parse(saved); } catch(e) {}
    raw = raw && typeof raw === "object" ? raw : {};
    return { rp:number(raw.rp), wins:number(raw.wins), losses:number(raw.losses), draws:number(raw.draws), streak:number(raw.streak), peak:number(raw.peak) };
  }
  function saveProfile(p) { memory = p; try { localStorage.setItem(RKEY, JSON.stringify(p)); } catch(e) {} }
  function tier(p) { var i = Math.min(7, Math.floor(p.rp / 400)); return tiers[i] + (i < 5 ? " " + ["IV","III","II","I"][Math.min(3, Math.floor((p.rp % 400)/100))] : ""); }
  function settle(outcome) {
    var p = profile(), old = p.rp;
    if (outcome === "win") { p.wins++; p.streak++; p.rp += 25; }
    else if (outcome === "loss") { p.losses++; p.streak = 0; p.rp = Math.max(0,p.rp-20); }
    else { p.draws++; p.streak = 0; }
    p.peak = Math.max(p.peak,p.rp); saveProfile(p); return {profile:p, delta:p.rp-old};
  }
  var COL = { A: "#34c8ff", B: "#ff5a7a" };
  function el(tag, cls, parent, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); if (tag === "button") n.type = "button"; return n; }
  function coins() { return base.PvE.progress().coins; }
  function name(t) { return t === "A" ? (st.bot ? "You" : "Player 1") : (st.bot ? "Bot" : "Player 2"); }
  function close() { clearTimeout(timer); if (box) box.remove(); box = null; st = null; var nav = doc.getElementById("navRoot"); if (nav) nav.removeAttribute("inert"); }
  function shell() {
    if (box) box.remove();
    box = el("div", "", doc.body); box.id = "gaRank"; box.setAttribute("data-nv-keep", ""); box.setAttribute("data-noi18n", ""); box.setAttribute("role", "dialog");
    box.onkeydown = function (e) { e.stopPropagation(); };
    var nav = doc.getElementById("navRoot"); if (nav) nav.setAttribute("inert", "");
    return el("div", "rk-wrap", box);
  }
  function lobby() {
    if (UI.isOpen()) return;
    var w = shell(), have = coins();
    el("button", "rk-back", w, "Back").onclick = close;
    var p = profile(), total = p.wins + p.losses + p.draws;
    var hero = el("header", "rk-hero", w); el("h2", "", hero, "Ranked Arena"); el("div", "rk-tier", hero, tier(p)); el("div", "rk-rp", hero, p.rp + " RP");
    var stats = el("div", "rk-stats", w);
    [["Wins", p.wins], ["Losses", p.losses], ["Draws", p.draws], ["Win rate", (total ? Math.round(100 * p.wins / total) : 0) + "%"], ["Streak", p.streak], ["Peak RP", p.peak]].forEach(function (x) { var d = el("div", "", stats); el("b", "", d, String(x[1])); el("span", "", d, x[0]); });
    if (root.GachaArena.Ranked.p5) root.GachaArena.Ranked.p5.menu(w);
    var gates = el("section", "rk-gates", w); el("h3", "", gates, "Enter the arena");
    el("p", "rk-purse", gates, "Entry " + FEE + " coins · Winner takes " + PRIZE + " · Your balance: " + have);
    el("button", "rk-main", gates, "Ranked Online").onclick = function () { root.GachaArena.Ranked.online.open(); };
    var duo = el("div", "rk-duo", gates);
    [["Play against the bot", true], ["Play against a friend (you are Player 1)", false]].forEach(function (m) {
      var b = el("button", "", duo, m[0]); b.disabled = have < FEE; b.onclick = function () { enter(m[1]); };
    });
    if (have < FEE) el("p", "", gates, "You need " + (FEE - have) + " more coins. Win PvE battles to earn them.");
    var rules = el("div", "rk-rules", w);
    el("p", "", rules, "Win +25 RP · Loss −20 RP · Draw 0 RP. A draw refunds your entry. Leaving after you enter is a forfeit.");
    el("p", "", rules, "Local provisional rank (this browser only). Online matchmaking and live PvP battles are under Ranked Online. / Ghép trận và đấu PvP trực tiếp nằm ở Ranked Online.");
  }
  var entering = false, playing = false;
  function enter(bot) {
    if (entering) return;
    if (!root.GASync || !root.GASync.accountMode()) return pay(bot);
    entering = true;
    root.GASync.rankLock().then(function (ok) { entering = false; if (ok && box) pay(bot); }, function () { entering = false; });
  }
  function pay(bot) {
    if (!base.PvE.adjust(-FEE).ok) return lobby();
    st = { bot: bot, step: 0, bans: [], team: { A: [], B: [] }, sure: false };
    draft();
  }
  function free() { return DB.getAll().filter(function (c) { return st.bans.indexOf(c.id) < 0 && st.team.A.indexOf(c.id) < 0 && st.team.B.indexOf(c.id) < 0; }); }
  function choose(id) {
    if (!st || st.step >= ORDER.length || !free().some(function (c) { return c.id === id; })) return;
    var a = ORDER[st.step].split(":");
    if (a[0] === "ban") st.bans.push(id); else st.team[a[1]].push(id);
    st.step++; draft();
  }
  function draft() {
    clearTimeout(timer);
    var w = shell(), done = st.step >= ORDER.length, a = done ? ["", "A"] : ORDER[st.step].split(":"), botTurn = !done && st.bot && a[1] === "B";
    var quit = el("button", "", w, st.sure ? "Tap again to forfeit " + FEE + " coins" : "Forfeit");
    quit.onclick = function () { if (st.sure) { settle("loss"); close(); lobby(); } else { st.sure = true; draft(); } };
    var now = el("p", "rk-now", w, done ? "Draft complete" : name(a[1]) + (botTurn ? " is choosing a " + a[0] + "…" : ": " + a[0] + " a character")); now.style.setProperty("--c", COL[a[1]]);
    el("p", "", w, "Banned: " + (st.bans.map(function (id) { return DB.get(id).name; }).join(", ") || "none yet"));
    var teams = el("div", "rk-teams", w);
    ["A", "B"].forEach(function (t) {
      var d = el("div", "rk-side", teams); d.style.setProperty("--c", COL[t]); el("b", "", d, name(t));
      for (var i = 0; i < 4; i++) { var id = st.team[t][i], slot = el("p", id ? "rk-slot full" : "rk-slot", d); if (id && base.Images) base.Images.mount(el("span", "rk-face", slot), id, "portrait"); el("span", "", slot, id ? DB.get(id).name : "Empty slot"); }
    });
    if (done) { el("button", "", el("p", "", w), "Start match").onclick = fight; return; }
    var roster = el("div", "rk-roster", w);
    free().forEach(function (c) {
      var b = el("button", "", roster);
      if (base.Images) base.Images.mount(el("span", "", b), c.id, "portrait");
      el("span", "", b, c.name); b.disabled = botTurn; b.onclick = function () { st.sure = false; choose(c.id); };
    });
    if (root.GachaArena.SkillInfo) root.GachaArena.SkillInfo.bar(w, box);
    if (botTurn) timer = setTimeout(function () { var f = free(); choose(f[Math.floor(Math.random() * f.length)].id); }, 700);
  }
  function fight() {
    var bot = st.bot, teams = { A: st.team.A.slice(), B: st.team.B.slice() }, names = { A: name("A"), B: name("B") };
    close();
    playing = true;
    var settled = null, resultNode = null;
    var o = { ranked: true, resultView: function (c) {
      if (resultNode) return resultNode;
      var w = c.winner(), gain = w === "A" ? PRIZE : w === "B" ? 0 : FEE, res = base.PvE.adjust(gain), d = el("div", "pr-box", null);
      settled = settle(w === "A" ? "win" : w === "B" ? "loss" : "draw");
      playing = false;
      resultNode = d;
      el("p", "", d, (settled.delta >= 0 ? "+" : "") + settled.delta + " RP · " + tier(settled.profile) + " · " + settled.profile.rp + " RP");
      el("p", "", d, w === "A" ? "Ranked win: +" + PRIZE + " Arena Coins" : w === "B" ? names.B + " wins. Your " + FEE + " coin entry is lost." : "Draw: " + FEE + " coins refunded.");
      el("p", "", d, "Arena Coin balance: " + res.balance);
      return d;
    } };
    if (bot) o.encounter = { id: "ranked", name: "Ranked Match", playerTeam: teams.A, enemyTeam: teams.B };
    else { o.local = true; o.teams = teams; }
    UI.open(o);
  }
  root.GachaArena = Object.freeze(Object.assign({}, base, { Ranked: { shell: shell, close: close, settle: settle, lobby: lobby, profile: profile, saveProfile: saveProfile, tier: tier, localBusy: function () { if (playing && !UI.isOpen()) playing = false; return entering || playing || !!st; } } }));
  root.addEventListener("ga-sync", function () { if (box && !st && box.querySelector(".rk-purse")) lobby(); });
  var play = doc.querySelector("#nvGachaHub .ga-play");
  if (play) el("button", "ga-rank", play.parentNode, "Ranked").onclick = lobby;
})(window);
