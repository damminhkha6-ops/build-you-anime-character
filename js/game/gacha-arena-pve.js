
/* PHASE 5A — GachaArena.PvE: encounter data, picker and lifecycle. All combat stays in BattleState / BattleEngine / BattleUI. */
(function (root) {
  "use strict";
  var base = root.GachaArena, doc = root.document;
  if (!base || !base.BattleUI || base.PvE) return;
  var UI = base.BattleUI, DB = base.CharacterDB, A = "hsr.acheron", F = "hsr.firefly", J = "hsr.jing-yuan", S = "wuwa.jinhsi";
  var LEVELS = ["Easy", "Normal", "Hard"], registry = [], screen = null;
  function copy(x) { return JSON.parse(JSON.stringify(x)); }
  function validate(e) {
    var errors = [];
    if (!e || typeof e !== "object") return { ok: false, errors: ["encounter must be an object"] };
    ["id", "name", "description"].forEach(function (k) { if (typeof e[k] !== "string" || !e[k]) errors.push(k + " is required"); });
    if (LEVELS.indexOf(e.difficulty) < 0) errors.push("difficulty must be " + LEVELS.join(", "));
    ["playerTeam", "enemyTeam"].forEach(function (k) {
      if (!Array.isArray(e[k]) || e[k].length !== 4 || !e[k].every(function (id) { return !!DB.get(id); })) errors.push(k + " needs 4 known characters");
    });
    var m = e.enemyModifiers || {}, r = e.rules || {};
    Object.keys(m).forEach(function (k) { if (["hp", "atk", "def"].indexOf(k) < 0 || !(m[k] >= 0.1 && m[k] <= 5)) errors.push("bad enemy modifier " + k); });
    Object.keys(r).forEach(function (k) { if (["playerStartSP", "enemyStartSP"].indexOf(k) < 0 || [0, 1, 2, 3].indexOf(r[k]) < 0) errors.push("bad rule " + k); });
    if (e.rewards !== undefined) {
      var w = e.rewards;
      ["coins", "firstClear"].forEach(function (k) { if (!w || typeof w !== "object" || !(Number.isInteger(w[k]) && w[k] >= 0 && w[k] <= 100000)) errors.push("bad reward " + k); });
    }
    return { ok: !errors.length, errors: errors };
  }
  function find(id) { return registry.filter(function (e) { return e.id === id; })[0]; }
  function register(e) {
    var v = validate(e); if (v.ok && find(e.id)) v = { ok: false, errors: ["duplicate id " + e.id] };
    if (v.ok) registry.push(copy(e)); return v;
  }
  [{ id: "training", name: "Training Battle", difficulty: "Easy", description: "Weakened opponents. Learn each character’s kit; you start with full Skill Points.", playerTeam: [A, F, J, S], enemyTeam: [A, F, J, S], enemyModifiers: { hp: 0.6, atk: 0.6 }, rules: { playerStartSP: 3, enemyStartSP: 1 }, rewards: { coins: 50, firstClear: 100 } },
   { id: "standard", name: "Standard Battle", difficulty: "Normal", description: "An even 4v4 match with unmodified stats.", playerTeam: [A, F, J, S], enemyTeam: [A, F, J, S], rewards: { coins: 100, firstClear: 200 } },
   { id: "elite", name: "Elite Battle", difficulty: "Hard", description: "A reinforced bot squad that starts with full Skill Points.", playerTeam: [A, F, J, S], enemyTeam: [A, F, J, S], enemyModifiers: { hp: 1.5, atk: 1.3, def: 1.2 }, rules: { enemyStartSP: 3 }, rewards: { coins: 200, firstClear: 400 } }
  ].forEach(register);

  /* ---- Phase 5B: persistent PvE progression (localStorage, namespaced; Firebase is never touched) ---- */
  var KEY = "GachaArena:PvE:progress", SCHEMA = 1, MAX_COINS = 1000000000, MAX_TURNS = 99999, SETTLED_KEEP = 20;
  function int(v, max) { v = typeof v === "number" || typeof v === "string" ? Number(v) : 0; return isFinite(v) && v > 0 ? Math.min(Math.floor(v), max || 1000000000) : 0; }
  function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function blank() { return { v: SCHEMA, coins: 0, earned: 0, victories: 0, defeats: 0, enc: {}, settled: [], claim: { daily: 0, weekly: 0 }, streak: 0 }; }
  /* Any stored value (missing, corrupted, outdated, hand-edited) becomes a valid record. */
  function sanitize(raw) {
    var d = blank();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return d;
    d.streak = int(raw.streak, 99999); d.coins = int(raw.coins, MAX_COINS); d.earned = Math.max(int(raw.earned, MAX_COINS), d.coins);
          ["daily", "weekly"].forEach(function (k) { d.claim[k] = int(raw.claim && raw.claim[k], 1000000000); });
    var src = raw.enc && typeof raw.enc === "object" && !Array.isArray(raw.enc) ? raw.enc : {}, wins = 0, losses = 0;
    Object.keys(src).slice(0, 50).forEach(function (k) {
      var r = src[k];
      if (k === "__proto__" || !/^[A-Za-z0-9_-]{1,40}$/.test(k) || !r || typeof r !== "object") return;
      var o = { wins: int(r.wins), losses: int(r.losses), bestTurns: int(r.bestTurns, MAX_TURNS) || null, stars: Math.min(3, int(r.stars)), firstClear: r.firstClear === true };
      if (o.firstClear && o.wins < 1) o.wins = 1;                       /* a claimed first clear implies a completed encounter */
      if (o.wins < 1) { o.stars = 0; o.bestTurns = null; } else if (o.stars < 1) o.stars = 1;
      wins += o.wins; losses += o.losses; d.enc[k] = o;
    });
    d.victories = Math.max(int(raw.victories), wins); d.defeats = Math.max(int(raw.defeats), losses);
    if (Array.isArray(raw.settled)) d.settled = raw.settled.filter(function (x) { return typeof x === "string" && x.length > 0 && x.length <= 64; }).slice(-SETTLED_KEEP);
    return d;
  }
  function ids() { return registry.map(function (e) { return e.id; }); }
  function rewardOf(id) { var e = find(id), w = e && e.rewards; return { coins: w ? w.coins : 0, firstClear: w ? w.firstClear : 0 }; }
  function starsFor(survivors) { return survivors >= 4 ? 3 : survivors >= 2 ? 2 : 1; }
  function recOf(d, id) { return own(d.enc, id) ? d.enc[id] : null; }
  function unlockedIn(d, id) {
    var list = ids(), i = list.indexOf(id); if (i < 0) return false; if (i === 0) return true;
    return list.slice(0, i).every(function (p) { var rec = recOf(d, p); return !!rec && rec.wins > 0; });   /* the whole chain must be cleared */
  }
  function requirement(id) { var i = ids().indexOf(id); return i > 0 ? "Defeat " + find(ids()[i - 1]).name + " to unlock" : "Always available"; }

  function createProgress(storage, key) {
    key = key || KEY;
    var mem = blank(), unsaved = false, persistent = !!storage, results = Object.create(null);
    function load() {
      if (unsaved) return mem;                                          /* the last save failed: the in-memory copy is the newest */
      if (!storage) return mem;
      var raw = null;
      try { raw = storage.getItem(key); persistent = true; } catch (e) { persistent = false; return mem; }
      if (raw == null) { mem = blank(); return mem; }
      var parsed = null; try { parsed = JSON.parse(raw); } catch (e) { parsed = null; }
      mem = sanitize(parsed); return mem;
    }
    function save(d) {
      mem = d;
      if (!storage) { persistent = false; unsaved = true; return false; }
      try { storage.setItem(key, JSON.stringify(d)); unsaved = false; persistent = true; return true; } catch (e) { unsaved = true; persistent = false; return false; }
    }
    function isUnlocked(id) { return unlockedIn(load(), id); }
    function snapshot() {
      var d = load(), out = { claim: d.claim, coins: d.coins, earned: d.earned, victories: d.victories, defeats: d.defeats, persistent: persistent, list: [], byId: {} };
      ids().forEach(function (id) {
        var r = recOf(d, id) || { wins: 0, losses: 0, bestTurns: null, stars: 0, firstClear: false };
        var item = { id: id, unlocked: unlockedIn(d, id), cleared: r.wins > 0, wins: r.wins, losses: r.losses, stars: r.stars, bestTurns: r.bestTurns, firstClear: r.firstClear };
        out.list.push(item); out.byId[id] = item;
      });
      return out;
    }
    /* The single place where a finished battle is settled. res = { outcome: "victory" | "defeat" | "draw", turns, survivors }. */
    function record(id, res, token, opts) {
      opts = opts || {}; res = res || {};
      var list = ids(), idx = list.indexOf(id);
      if (idx < 0) return { ok: false, error: "Unknown encounter", outcome: "none" };
      token = typeof token === "string" && token ? token.slice(0, 64) : null;
      if (token && results[token]) return Object.assign({}, results[token], { duplicate: true });
      var d = load(), outcome = res.outcome === "victory" || res.outcome === "defeat" ? res.outcome : "draw";
      var out = { ok: true, duplicate: false, encounterId: id, outcome: outcome, coins: 0, firstClearBonus: 0, firstClear: false, total: 0, stars: 0, bestStars: 0, newBestStars: false, turns: int(res.turns, MAX_TURNS), bestTurns: null, newBestTurns: false, unlocked: null, balance: d.coins, persisted: persistent };
      if (token && d.settled.indexOf(token) >= 0) { out.duplicate = true; return out; }   /* already settled in an earlier session */
      if (outcome === "draw") return out;                                                  /* nothing is recorded for a draw */
      if (!opts.ignoreLock && !unlockedIn(d, id)) { out.ok = false; out.error = "Encounter is locked"; return out; }
      var nextId = list[idx + 1] || null, nextWasLocked = nextId ? !unlockedIn(d, nextId) : false;
      var r = recOf(d, id); if (!r) { r = d.enc[id] = { wins: 0, losses: 0, bestTurns: null, stars: 0, firstClear: false }; }
      if (outcome === "defeat") { r.losses++; d.defeats++; d.streak = 0; }
      else {
        var rw = rewardOf(id), firstWin = r.wins === 0;
        r.wins++; d.victories++;
        /* win streak: +10% per earlier win in a row, up to +100% */
        out.streakBonus = Math.round(rw.coins * Math.min(10, d.streak || 0) / 10); d.streak = (d.streak || 0) + 1; out.streak = d.streak;
        out.coins = rw.coins;
        if (!r.firstClear) { out.firstClear = true; out.firstClearBonus = rw.firstClear; r.firstClear = true; }
        out.total = out.coins + out.firstClearBonus + out.streakBonus;
        d.coins = Math.min(MAX_COINS, d.coins + out.total); d.earned = Math.min(MAX_COINS, d.earned + out.total);
        out.stars = starsFor(int(res.survivors, 4)); out.newBestStars = out.stars > r.stars; r.stars = Math.max(r.stars, out.stars); out.bestStars = r.stars;
        if (out.turns > 0 && (r.bestTurns == null || out.turns < r.bestTurns)) { r.bestTurns = out.turns; out.newBestTurns = true; }
        out.bestTurns = r.bestTurns;
        if (firstWin && nextId && nextWasLocked) out.unlocked = nextId;
      }
      if (token) { d.settled.push(token); d.settled = d.settled.slice(-SETTLED_KEEP); }
      out.persisted = save(d); out.balance = d.coins;
      if (token) results[token] = Object.assign({}, out);
      return out;
    }
    function adjust(delta) {
      var d = load(); if (d.coins + delta < 0) return { ok: false, balance: d.coins };
      d.coins = Math.min(MAX_COINS, d.coins + delta); save(d); return { ok: true, balance: d.coins };
    }
    function claim(kind, period, amount) {
      var d = load(); if (d.claim[kind] >= period) return { ok: false, balance: d.coins };
      d.claim[kind] = period; d.coins = Math.min(MAX_COINS, d.coins + amount); d.earned = Math.min(MAX_COINS, d.earned + amount);
      var saved = save(d); return { ok: true, balance: d.coins, persisted: saved };
    }
    function reset() { mem = blank(); unsaved = false; try { if (storage) storage.removeItem(key); } catch (e) { /* storage unavailable */ } return true; }
    return Object.freeze({ key: key, load: function () { return copy(load()); }, snapshot: snapshot, isUnlocked: isUnlocked, record: record, adjust: adjust, claim: claim, reset: reset });
  }
  function browserStorage() { try { var s = root.localStorage; return s && typeof s.getItem === "function" ? s : null; } catch (e) { return null; } }
  var liveProgress = createProgress(browserStorage(), KEY), active = liveProgress, seq = 0;
  function memStore(init) {
    var m = {}; if (init) Object.keys(init).forEach(function (k) { m[k] = init[k]; });
    return { getItem: function (k) { return own(m, k) ? m[k] : null; }, setItem: function (k, v) { m[k] = String(v); }, removeItem: function (k) { delete m[k]; }, dump: function () { return Object.assign({}, m); } };
  }
  function isolated(fn) { var prev = active; active = createProgress(memStore(), KEY); try { return fn(); } finally { active = prev; } }

  /* ---- result panel (rendered inside the existing battle result screen) ---- */
  function row(parent, cls, label, value) { var r = el("div", "pr-row " + cls, parent); el("span", "", r, label); el("span", "", r, value); return r; }
  function buildResult(res) {
    var box = el("div", "pr-box", null); box.setAttribute("data-outcome", res.outcome || "none");
    if (!res.ok) { el("p", "pr-note", box, res.error || "Rewards unavailable."); return box; }
    if (res.outcome === "victory") {
      if (res.duplicate) el("p", "pr-note", box, "Rewards for this battle were already claimed.");
      else {
        var st = el("div", "pr-stars", box); st.setAttribute("aria-label", res.stars + " of 3 stars");
        for (var i = 0; i < 3; i++) { var s = el("span", i < res.stars ? "on" : "", st, i < res.stars ? "★" : "☆"); s.style.setProperty("--i", String(i)); }
        el("p", "pr-note", box, res.newBestStars ? "New best rating!" : "Best rating: " + res.bestStars + " ★");
        row(box, "coin", "Victory reward", "+" + res.coins + " Arena Coins");
        if (res.streak) row(box, "bonus", "Win streak x" + res.streak, "+" + res.streakBonus + " Arena Coins");
        if (res.firstClear) row(box, "bonus", "First-clear bonus", "+" + res.firstClearBonus + " Arena Coins");
        if (res.bestTurns) row(box, "turns", res.newBestTurns ? "New best turns" : "Best turns", String(res.bestTurns));
        if (res.unlocked) { var n = find(res.unlocked); el("div", "pr-unlock", box, "🔓 Unlocked: " + (n ? n.name : res.unlocked)); }
      }
    } else if (res.outcome === "defeat") el("p", "pr-note", box, res.duplicate ? "This defeat was already recorded." : "No Arena Coins are awarded for a defeat.");
    else el("p", "pr-note", box, "No rewards for a draw.");
    row(box, "bal", "Arena Coin balance", String(res.balance));
    if (res.persisted === false) el("p", "pr-note", box, "Progress could not be saved in this browser.");
    return box;
  }
  /* Called once per finished battle by BattleUI (its answer is cached there); the token makes any repeated call a no-op. */
  function settleBattle(c, id, ignoreLock) {
    var inf = c.battle.getInfo(), w = c.winner(), survivors = c.battle.getCharacters().filter(function (x) { return x.teamId === "A" && !x.defeated; }).length;
    var token = "b" + Date.now().toString(36) + "-" + (++seq) + "-" + Math.random().toString(36).slice(2, 8);
    c.settlement = active.record(id, { outcome: w === "A" ? "victory" : w === "B" ? "defeat" : "draw", turns: inf.turnNumber, survivors: survivors }, token, { ignoreLock: !!ignoreLock });
    return buildResult(c.settlement);
  }

  /* A PvE lineup is exactly 4 different, known characters. */
  function isLineup(t) { return Array.isArray(t) && t.length === 4 && t.every(function (id, i) { return !!DB.get(id) && t.indexOf(id) === i; }); }
  function randomTeam(rng) {
    var pool = DB.getAll().map(function (c) { return c.id; }), out = [];
    while (out.length < 4 && pool.length) out.push(pool.splice(Math.floor((rng || Math.random)() * pool.length), 1)[0]);
    return out;
  }
  function start(id, opts) {
    var e = find(id); if (!e || UI.isOpen()) return null;
    if (!(opts && opts.ignoreLock) && !active.isUnlocked(id)) return null;   /* locked encounters cannot be started */
    var enc = copy(e), picked = !!opts && opts.playerTeam !== undefined;
    if (picked) {
      if (!isLineup(opts.playerTeam)) return null;
      enc.playerTeam = opts.playerTeam.slice();
      enc.enemyTeam = isLineup(opts.enemyTeam) ? opts.enemyTeam.slice() : randomTeam();
    }
    closeSelect();
    return UI.open(Object.assign({}, opts, { encounter: enc, resultView: function (c) { return settleBattle(c, e.id, opts && opts.ignoreLock); },
      onRetry: picked ? function () { openSelect(e.id); } : null }));
  }
  function cardMeta(b, e, snap) {
    var s = snap.byId[e.id], rw = e.rewards || { coins: 0, firstClear: 0 }, m = el("span", "pv-meta", b);
    b.setAttribute("data-locked", String(!s.unlocked));
    if (!s.unlocked) { b.classList.add("locked"); el("span", "pv-lock", m, "🔒 Locked — " + requirement(e.id)); }
    else {
      var stars = el("span", "pv-stars", m, "★★★".slice(0, s.stars) + "☆☆☆".slice(0, 3 - s.stars)); stars.setAttribute("aria-label", "Best rating " + s.stars + " of 3 stars");
      el("span", "", m, s.cleared ? "✔ Cleared" : "Not cleared"); el("span", "", m, s.bestTurns ? "Best: " + s.bestTurns + " turns" : "Best: —");
    }
    el("span", "pv-rw", m, "Reward " + rw.coins + (s.firstClear ? " · first clear claimed" : " · first clear +" + rw.firstClear));
  }

  function closeSelect() {
    if (!screen) return false;
    var s = screen; screen = null; s.box.remove();
    if (s.nav) s.nav.removeAttribute("inert");
    if (s.back && s.back.focus) s.back.focus();
    return true;
  }
  function el(tag, cls, parent, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function openSelect(prefer) {
    if (screen || UI.isOpen() || doc.getElementById("gaPvp")) return false;
    var box = el("div", "", doc.body); box.id = "gaPve";
    box.setAttribute("data-nv-keep", ""); box.setAttribute("data-noi18n", ""); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Choose a PvE encounter");
    screen = { box: box, nav: doc.getElementById("navRoot"), back: doc.activeElement, selected: null, team: [null, null, null, null], enemy: randomTeam() };
    if (screen.nav) screen.nav.setAttribute("inert", "");
    var wrap = el("div", "pv-wrap", box), back = el("button", "pv-back", wrap, "Back");
    back.type = "button"; back.onclick = closeSelect;
    var topRow = el("div", "pv-top", wrap); el("h2", "", topRow, "Choose an encounter");
    var snap = active.snapshot(), coinPill = el("div", "pv-coins", topRow, "◆ " + snap.coins + " Arena Coins"); coinPill.setAttribute("aria-label", "Arena Coin balance " + snap.coins);
    el("p", "pv-sum", wrap, "Victories " + snap.victories + " · Defeats " + snap.defeats + " · Total earned " + snap.earned + " coins" + (snap.persistent ? "" : " · progress cannot be saved in this browser"));
    var list = el("div", "pv-list", wrap), preview = el("div", "pv-preview", wrap), go = el("button", "pv-go", wrap, "Start battle");
    if (window.GachaArena.SkillInfo) window.GachaArena.SkillInfo.bar(wrap, box);
    go.type = "button"; go.onclick = function () { if (screen && !go.disabled && isLineup(screen.team)) start(screen.selected, { playerTeam: screen.team.slice(), enemyTeam: screen.enemy.slice() }); };
    function count() { return screen.team.filter(Boolean).length; }
    function toggle(cid, ev) {
      if (!screen || (ev && ev.detail > 1)) return;
      var at = screen.team.indexOf(cid), free = screen.team.indexOf(null);
      if (at >= 0) screen.team[at] = null; else if (free >= 0) screen.team[free] = cid; else return;
      render('.pv-pick[data-c="' + cid + '"]');
    }
    function art(parent, cid) {
      var a = el("span", "pv-art", parent, DB.get(cid).name.slice(0, 2));
      if (window.GachaArena.Images) window.GachaArena.Images.mount(a, cid, "portrait");
    }
    function render(focusSel) {
      var id = screen.selected, e = find(id), n = count(), isLocked = !active.isUnlocked(id);
      preview.textContent = "";
      var mine = el("section", "", preview), head = el("div", "pv-head", mine);
      el("h3", "", head, "Your PvE lineup");
      el("span", "pv-count", head, "Selected " + n + "/4").setAttribute("aria-live", "polite");
      var row = el("div", "pv-team", mine);
      screen.team.forEach(function (cid) {
        var unit = el("figure", "", row);
        if (!cid) { el("span", "", unit, "+"); el("figcaption", "", unit, "Empty slot"); return; }
        var b = el("button", "pv-slot", unit), name = DB.get(cid).name; b.type = "button";
        b.setAttribute("aria-label", "Remove " + name); art(b, cid); el("figcaption", "", b, name); el("i", "", b, "×");
        b.onclick = function (ev) { toggle(cid, ev); };
      });
      var bot = el("section", "e", preview); el("h3", "", el("div", "pv-head", bot), "Bot lineup");
      var botRow = el("div", "pv-team", bot);
      screen.enemy.forEach(function () { var unit = el("figure", "", botRow); el("span", "", unit, "?"); el("figcaption", "", unit, "Hidden"); });
      el("p", "pv-hint", bot, "The bot picked 4 random characters. They are revealed when the battle starts.");

      var pickHead = el("div", "pv-head pv-wide", preview);
      el("p", "pv-hint", pickHead, "Tap a character to add or remove it. A team cannot have duplicates.");
      var clear = el("button", "pv-clear", pickHead, "Clear lineup"); clear.type = "button"; clear.disabled = !n;
      clear.onclick = function () { screen.team = [null, null, null, null]; render(".pv-pick"); };
      var roster = el("div", "pv-roster pv-wide", preview);
      DB.getAll().forEach(function (c) {
        var b = el("button", "pv-pick", roster), at = screen.team.indexOf(c.id); b.type = "button";
        b.setAttribute("data-c", c.id); b.setAttribute("aria-pressed", String(at >= 0));
        art(b, c.id); el("b", "", b, c.name); el("small", "", b, c.metadata.roleLabel || String(c.primaryRole).replace(/_/g, " "));
        if (at >= 0) el("i", "", b, String(at + 1));
        b.disabled = at < 0 && n === 4; b.onclick = function (ev) { toggle(c.id, ev); };
      });

      var m = e.enemyModifiers || {}, r = e.rules || {}, notes = Object.keys(m).map(function (k) { return "Enemy " + k.toUpperCase() + " ×" + m[k]; });
      if (r.playerStartSP != null) notes.push("Your starting SP: " + r.playerStartSP);
      if (r.enemyStartSP != null) notes.push("Enemy starting SP: " + r.enemyStartSP);
      el("p", "pv-wide", preview, notes.join(", ") || "Standard rules");

      go.disabled = isLocked || n !== 4;
      go.textContent = isLocked ? "Locked — " + requirement(id) : n === 4 ? "Start battle" : "Pick your lineup (" + n + "/4)";
      if (focusSel) { var f = box.querySelector(focusSel); if (f && !f.disabled) f.focus({ preventScroll: true }); }
    }
    function select(id) {
      screen.selected = id;
      Array.prototype.forEach.call(list.children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-id") === id)); });
      render();
    }
    registry.forEach(function (e) {
      var b = el("button", "pv-card", list); b.type = "button"; b.setAttribute("data-id", e.id); b.setAttribute("data-d", e.difficulty);
      el("b", "", b, e.name); el("em", "", b, "★".repeat(LEVELS.indexOf(e.difficulty) + 1) + " " + e.difficulty); el("small", "", b, e.description); cardMeta(b, e, snap);
      b.onclick = function () { select(e.id); };
    });
    box.onkeydown = function (ev) { ev.stopPropagation(); if (ev.key === "Escape") closeSelect(); };
    var pick = registry[0].id; registry.forEach(function (e) { if (snap.byId[e.id] && snap.byId[e.id].unlocked) pick = e.id; });
    if (typeof prefer === "string" && snap.byId[prefer] && snap.byId[prefer].unlocked) pick = prefer;   /* replay keeps the chosen difficulty */
    select(pick); var pc = list.querySelector('[data-id="' + pick + '"]'); (pc || list.firstChild).focus();
    return true;
  }

  el("style", "", doc.head,
    "#gaPve{position:fixed;inset:0;z-index:2147483200;overflow-y:auto;background:radial-gradient(900px 500px at 50% -10%,#33206b,#07050f 70%);color:#f4effc;font:15px/1.4 'Segoe UI',sans-serif;padding:env(safe-area-inset-top,0) 0 env(safe-area-inset-bottom,0)}" +
    "#gaPve .pv-wrap{max-width:900px;margin:auto;padding:16px}#gaPve h2{margin:12px 0}#gaPve h3{margin:0 0 8px;font-size:15px}" +
    "#gaPve button{font:inherit;color:inherit;cursor:pointer;border:2px solid #4b3d80;border-radius:12px;background:#17102e;padding:10px 16px}#gaPve button:focus-visible{outline:3px solid #29e8ff}" +
    "#gaPve .pv-list{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}#gaPve .pv-card{display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:6px;--d:#6ee7a0}" +
    "#gaPve .pv-card[data-d=Normal]{--d:#ffd34d}#gaPve .pv-card[data-d=Hard]{--d:#ff6b6b}#gaPve .pv-card em{color:var(--d);font-style:normal}#gaPve .pv-card[aria-pressed=true]{border-color:var(--d);background:#251a48}" +
    "#gaPve .pv-preview{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}#gaPve .pv-preview p{grid-column:1/-1;margin:0}#gaPve section{border-top:3px solid #29e8ff;padding-top:8px}#gaPve section.e{border-color:#ff6b6b}" +
    "#gaPve .pv-team{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}#gaPve figure{margin:0;text-align:center;font-size:12px}#gaPve figure span{display:grid;place-items:center;aspect-ratio:1;overflow:hidden;border-radius:10px;background:#251a48;font-weight:700}#gaPve img{width:100%;height:100%;object-fit:cover}" +
    "#gaPve .pv-go{display:block;width:100%;background:#ffb52e;border-color:#ffd34d;color:#1b1030;font-weight:700;position:sticky;bottom:8px}" +
    "#gaBattle .ga-stats{white-space:pre-line}" +
    "#gaPve .pv-preview section{min-width:0}#gaPve .pv-wide{grid-column:1/-1}#gaPve .pv-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;min-height:28px}#gaPve .pv-head h3{margin:0}" +
    "#gaPve .pv-head{margin-bottom:8px}#gaPve .pv-count{color:#ffd34d;font-weight:700}#gaPve .pv-preview .pv-hint{margin:6px 0 0;font-size:13px;opacity:.8}" +
    "#gaPve .pv-team figure{min-width:0}#gaPve .pv-team figcaption{overflow-wrap:anywhere}#gaPve button.pv-slot{position:relative;display:block;width:100%;padding:0;border:0;background:none;border-radius:8px}" +
    "#gaPve .pv-slot i{position:absolute;top:2px;right:2px;width:20px;height:20px;border-radius:50%;background:#ff6b6b;color:#1b1030;font:700 15px/20px sans-serif}" +
    "#gaPve .pv-roster{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}#gaPve button.pv-pick{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 4px;min-width:0;text-align:center;touch-action:manipulation}" +
    "#gaPve .pv-pick .pv-art{display:grid;place-items:center;width:100%;max-width:110px;aspect-ratio:1;overflow:hidden;border-radius:8px;background:#251a48}#gaPve .pv-pick .pv-art img{width:100%;height:100%;object-fit:cover}" +
    "#gaPve .pv-pick b{font-size:13px;overflow-wrap:anywhere}#gaPve .pv-pick small{font-size:11px;opacity:.75}#gaPve .pv-pick[aria-pressed=true]{border-color:#29e8ff;background:#0f2740;box-shadow:0 0 12px #29e8ff55}" +
    "#gaPve .pv-pick i{position:absolute;top:4px;left:4px;width:22px;height:22px;border-radius:50%;background:#29e8ff;color:#07121c;font:700 13px/22px sans-serif}#gaPve button:disabled{cursor:not-allowed}#gaPve .pv-pick:disabled,#gaPve .pv-clear:disabled{opacity:.4}#gaPve .pv-go{z-index:2}" +
    "@media(max-width:699px){#gaPve .pv-list,#gaPve .pv-preview{grid-template-columns:1fr}#gaPve .pv-roster{gap:6px}#gaPve button.pv-pick{padding:6px 2px}#gaPve .pv-pick b{font-size:11px}#gaPve .pv-pick small{display:none}}").id = "ga-pve-style";

  el("style", "", doc.head,
    "#gaPve .pv-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}" +
    "#gaPve .pv-coins{padding:6px 14px;border-radius:999px;border:2px solid #ffd34d;background:linear-gradient(180deg,#3a2a08,#1d1405);color:#ffe9a8;font-weight:700;box-shadow:0 0 14px #ffb52e44}" +
    "#gaPve .pv-sum{margin:0 0 12px;font-size:13px;opacity:.8}" +
    "#gaPve .pv-meta{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px;opacity:.95}#gaPve .pv-meta span{white-space:nowrap}" +
    "#gaPve .pv-stars{color:#ffd34d;letter-spacing:2px}#gaPve .pv-rw{color:#a9f0c3}#gaPve .pv-lock{color:#ffb4b4;white-space:normal!important}" +
    "#gaPve .pv-card.locked{opacity:.7;background:#110c22;border-style:dashed}" +
    "#gaPve .pv-go:disabled{opacity:.6;cursor:not-allowed;background:#3a3150;border-color:#4b3d80;color:#cfc6e8}" +
    "#gaBattle .ga-modal{overflow-y:auto}#gaBattle .pr-slot:empty{display:none}" +
    "#gaBattle .pr-box{display:grid;gap:8px;justify-items:center;width:min(360px,86vw);margin:0 auto;font-size:14px}" +
    "#gaBattle .pr-stars{display:flex;gap:6px;font-size:36px;line-height:1}#gaBattle .pr-stars span{color:#3a2f5e}" +
    "#gaBattle .pr-stars span.on{color:#ffd34d;text-shadow:0 0 14px #ffb52e;animation:prPop .5s cubic-bezier(.2,1.6,.4,1) both;animation-delay:calc(var(--i)*.18s + .15s)}" +
    "#gaBattle .pr-row{display:flex;justify-content:space-between;gap:16px;width:100%;box-sizing:border-box;padding:6px 12px;border-radius:10px;background:#17102e;border:1px solid #4b3d80;animation:prIn .35s ease both}" +
    "#gaBattle .pr-row.coin span:last-child,#gaBattle .pr-row.bal span:last-child{color:#ffd34d;font-weight:700}#gaBattle .pr-row.bonus{border-color:#ffb52e;background:#2a1f08}" +
    "#gaBattle .pr-unlock{width:100%;box-sizing:border-box;padding:8px 12px;border-radius:10px;border:1px solid #29e8ff;background:linear-gradient(90deg,#08283a,#0e1c3a);color:#bff6ff;font-weight:700;animation:prIn .45s ease .5s both}" +
    "#gaBattle .pr-note{margin:0;opacity:.85}" +
    "@keyframes prPop{from{opacity:0;transform:scale(.2) rotate(-40deg)}to{opacity:1;transform:none}}@keyframes prIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}" +
    "@media(max-width:799px){#gaBattle .pr-stars{font-size:30px}#gaBattle .pr-box{font-size:13px}}" +
    "@media(prefers-reduced-motion:reduce){#gaBattle .pr-stars span.on,#gaBattle .pr-row,#gaBattle .pr-unlock{animation:none}}").id = "ga-pve-progress-style";

  var play = doc.querySelector("#nvGachaHub .ga-play");
  if (play) {
    play.textContent = "Play PvE"; play.onclick = openSelect;
    play.parentNode.querySelector(".gh-cd").textContent = "Pick an encounter and fight a computer-controlled team in 4v4 turn-based battles.";
  }

  /* ---- tests: GachaArena.DevTests.runPvE() ---- */
  function runTests5A() {
    var results = [];
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) {
      if (UI.isOpen() || screen) { results.push({ name: name, pass: false, error: "close the current PvE screen before testing" }); return; }
      try { fn(); results.push({ name: name, pass: true }); }
      catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); }
      finally { UI.close(); closeSelect(); }
    }
    function clock() {
      var q = {}, n = 0;
      return { set: function (f) { q[++n] = f; return n; }, clear: function (i) { delete q[i]; }, pending: function () { return Object.keys(q).length; } };
    }
    function quiet(id, extra) { return start(id || "standard", Object.assign({ ai: false, seed: 11, vfx: false, ignoreLock: true }, extra)); }
    function team(c, id) { return c.battle.getCharacters().filter(function (x) { return x.teamId === id; }); }
    function step(c) { if (c.actor().teamId === "B") return c.enemyAct(); yes(c.select("basic")); return c.choose(c.option("basic").targets[0]).ok; }
    function finish(c, w) {
      for (var i = 0; i < 600 && !c.finished(); i++) {
        c.battle.getCharacters().forEach(function (x) { if (x.teamId !== w && !x.defeated && x.currentHP > 1) c.battle.adjustResource(x.instanceId, "hp", 1 - x.currentHP); });
        yes(step(c), "action failed");
      }
      c.onChange(); yes(c.winner() === w, "wrong winner");
    }
    function modal() { return doc.querySelector("#gaBattle .ga-modal"); }
    t("5A encounter validation", function () {
      yes(registry.length >= 3 && registry.every(function (e) { return validate(e).ok; }));
      yes(!register(registry[0]).ok && !validate({ id: "x" }).ok);
      var bad = copy(registry[0]); bad.enemyTeam[0] = "none"; yes(!validate(bad).ok);
    });
    t("5A selection, preview and back to hub", function () {
      yes(openSelect() && !openSelect()); var cards = doc.querySelectorAll("#gaPve .pv-card");
      cards[2].click(); yes(screen.selected === "elite" && doc.querySelectorAll("#gaPve figure").length === 8);
      doc.querySelector("#gaPve .pv-back").click(); yes(!doc.getElementById("gaPve") && !UI.isOpen());
    });
    t("5A every encounter starts with correct teams, ids and resources", function () {
      registry.forEach(function (e) {
        var c = quiet(e.id), all = c.battle.getCharacters(), r = e.rules || {}, m = e.enemyModifiers || {};
        yes(c.actor() && all.length === 8 && new Set(all.map(function (x) { return x.instanceId; })).size === 8);
        team(c, "B").forEach(function (x, i) { yes(x.characterId === e.enemyTeam[i] && x.maxHP === Math.round(DB.get(x.characterId).baseStats.hp * (m.hp || 1)) && x.currentHP === x.maxHP); });
        if (r.enemyStartSP != null) yes(team(c, "B").some(function (x) { return x.currentSP === r.enemyStartSP; }));
        yes(quiet("training") === null, "second battle must be refused"); UI.close();
      });
    });
    t("5A enemy AI takes only legal actions", function () {
      registry.forEach(function (e) {
        var c = quiet(e.id);
        for (var i = 0; i < 80 && !c.finished(); i++) { var n = c.battle.getInfo().actionNumber; yes(step(c), "illegal or missing action"); yes(c.battle.getInfo().actionNumber === n + 1); }
        UI.close();
      });
    });
    [["A", "Victory"], ["B", "Defeat"]].forEach(function (w) {
      t("5A " + w[1] + " result screen", function () {
        var c = quiet(); finish(c, w[0]); var text = modal().textContent;
        yes(!modal().hidden && text.indexOf(w[1]) >= 0 && text.indexOf("Standard Battle") >= 0 && text.indexOf("Actions: " + c.battle.getInfo().actionNumber) >= 0);
        yes(!doc.querySelector("#gaBattle .ga-retry").hidden && !c.enemyAct());
      });
    });
    t("5A retry creates a fresh battle, then return to hub", function () {
      var c = quiet(); finish(c, "A"); doc.querySelector("#gaBattle .ga-retry").click();
      var next = UI.open(); yes(next !== c && c.view.disposed && doc.querySelectorAll("#gaBattle").length === 1);
      yes(next.battle.getInfo().actionNumber === 0 && next.battle.getCharacters().every(function (x) { return !x.defeated && x.currentHP === x.maxHP; }));
      doc.querySelector("#gaBattle .ga-leave").click(); yes(!UI.isOpen() && !doc.getElementById("gaBattle"));
    });
    t("5A exit while AI waits leaves no timer", function () {
      var k = clock(), c = quiet("standard", { ai: true, clock: k });
      for (var i = 0; i < 8 && c.actor().teamId === "A"; i++) { step(c); }
      yes(c.actor().teamId === "B" && k.pending() === 1); var n = c.battle.getInfo(); UI.close(); yes(k.pending() === 0 && !c.enemyAct() && n);
    });
    t("5A exit during animation cancels it", function () {
      var k = clock(), c = quiet("standard", { clock: k }), cancelled = 0, done;
      c.setPresenter({ play: function (s, d) { done = d; return { skip: function () {}, cancel: function () { cancelled++; } }; }, cancel: function () {} });
      for (var i = 0; i < 8 && c.actor().teamId === "B"; i++) c.enemyAct();
      yes(step(c) && c.view.animating && !c.enemyAct()); UI.close(); done("done"); yes(cancelled === 1 && k.pending() === 0 && c.view.disposed);
    });
    t("5A repeated battles do not leak state", function () {
      var first = null;
      for (var i = 0; i < 4; i++) {
        var c = quiet("elite"), snap = JSON.stringify(c.battle.getCharacters()); if (first === null) first = snap;
        yes(snap === first, "initial state differs"); step(c); UI.close();
      }
      yes(!doc.getElementById("gaBattle") && DB.get(A).baseStats.hp * 1.35 !== DB.get(A).baseStats.hp);
    });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }

  function runTests() { return isolated(runTests5A); }

  /* ---- tests: GachaArena.DevTests.runPvEProgression() — Phase 5B. Every test uses its own in-memory storage; the real save is never touched. ---- */
  function runProgression() {
    return isolated(function () {
      var results = [];
      function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
      function eq(a, b, m) { if (a !== b) throw new Error((m || "value") + ": expected " + b + ", got " + a); }
      function t(name, fn) {
        if (UI.isOpen() || screen) { results.push({ name: name, pass: false, error: "close the current PvE screen before testing" }); return; }
        try { fn(); results.push({ name: name, pass: true }); }
        catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); }
        finally { UI.close(); closeSelect(); active = createProgress(memStore(), KEY); }
      }
      function P(init) { var s = memStore(init); return { s: s, p: createProgress(s, KEY) }; }
      function reload(s) { return createProgress(s, KEY); }
      function win(p, id, turns, surv, tok) { return p.record(id, { outcome: "victory", turns: turns == null ? 10 : turns, survivors: surv == null ? 4 : surv }, tok); }
      function lose(p, id, tok) { return p.record(id, { outcome: "defeat", turns: 5, survivors: 0 }, tok); }
      function fresh() { var s = memStore(); active = createProgress(s, KEY); return s; }
      function battle(id) { var c = start(id, { ai: false, seed: 11, vfx: false }); yes(c, "battle did not start: " + id); return c; }
      function step(c) { if (c.actor().teamId === "B") return c.enemyAct(); yes(c.select("basic")); return c.choose(c.option("basic").targets[0]).ok; }
      function finish(c, w) {
        for (var i = 0; i < 600 && !c.finished(); i++) {
          c.battle.getCharacters().forEach(function (x) { if (x.teamId !== w && !x.defeated && x.currentHP > 1) c.battle.adjustResource(x.instanceId, "hp", 1 - x.currentHP); });
          yes(step(c), "action failed");
        }
        c.onChange(); yes(c.winner() === w, "wrong winner");
      }
      function modal() { return doc.querySelector("#gaBattle .ga-modal"); }
      function allies(c) { return c.battle.getCharacters().filter(function (x) { return x.teamId === "A" && !x.defeated; }).length; }

      t("5B initial progression", function () {
        var q = P(), s = q.p.snapshot();
        eq(s.coins, 0); eq(s.earned, 0); eq(s.victories, 0); eq(s.defeats, 0); eq(s.list.length, 3);
        eq(s.list.map(function (x) { return x.unlocked; }).join(), "true,false,false");
        yes(s.list.every(function (x) { return !x.cleared && x.stars === 0 && x.bestTurns === null && !x.firstClear; }));
        eq(Object.keys(q.s.dump()).length, 0, "reading must not write");
        yes(requirement("standard").indexOf("Training Battle") >= 0 && requirement("elite").indexOf("Standard Battle") >= 0);
        eq(registry.map(function (e) { return e.rewards.coins + "/" + e.rewards.firstClear; }).join(), "50/100,100/200,200/400");
        yes(!validate(Object.assign(copy(registry[0]), { id: "bad", rewards: { coins: -1, firstClear: 0 } })).ok);
      });
      t("5B encounter unlocking", function () {
        var q = P(), p = q.p;
        lose(p, "training"); yes(!p.isUnlocked("standard"), "a defeat must not unlock");
        var r = win(p, "training"); eq(r.unlocked, "standard"); yes(p.isUnlocked("standard") && !p.isUnlocked("elite"));
        eq(win(p, "training").unlocked, null, "unlock is announced once");
        eq(win(p, "standard").unlocked, "elite"); yes(p.isUnlocked("elite"));
        var f = P().p, bad = win(f, "elite"); yes(!bad.ok && f.snapshot().coins === 0, "a locked encounter cannot be settled");
        fresh(); eq(start("standard", { ai: false, vfx: false }), null, "locked encounter must not start"); yes(!UI.isOpen());
      });
      t("5B victory rewards", function () {
        var p = P().p, r = win(p, "training"); eq(r.coins, 50); eq(r.firstClearBonus, 100); eq(r.total, 150); eq(r.balance, 150);
        r = win(p, "standard"); eq(r.coins, 100); eq(r.firstClearBonus, 200); eq(p.snapshot().coins, 450);
        r = win(p, "elite"); eq(r.coins, 200); eq(r.firstClearBonus, 400); eq(p.snapshot().coins, 1050);
        r = win(p, "elite"); eq(r.total, 200); eq(p.snapshot().coins, 1250); eq(p.snapshot().earned, 1250); eq(p.snapshot().victories, 4);
      });
      t("5B defeat gives no rewards", function () {
        var q = P(), p = q.p, r = lose(p, "training"), s = p.snapshot();
        eq(r.total, 0); eq(r.firstClear, false); eq(s.coins, 0); eq(s.earned, 0); eq(s.defeats, 1); eq(s.victories, 0); eq(s.byId.training.losses, 1); yes(!s.byId.training.cleared && !s.byId.standard.unlocked);
        var before = JSON.stringify(q.s.dump()); eq(p.record("training", { outcome: "draw" }).total, 0); eq(JSON.stringify(q.s.dump()), before, "a draw changes nothing");
        eq(win(p, "training").firstClearBonus, 100, "first clear is still available after a defeat");
      });
      t("5B first-clear bonus is claimed once", function () {
        var q = P(), p = q.p; eq(win(p, "training").firstClearBonus, 100); eq(win(p, "training").firstClearBonus, 0);
        var again = reload(q.s); eq(win(again, "training").total, 50, "no bonus after a reload"); eq(again.snapshot().coins, 250); yes(again.snapshot().byId.training.firstClear);
      });
      t("5B duplicate reward prevention", function () {
        var q = P(), p = q.p, a = win(p, "training", 10, 4, "tok-1"), b = win(p, "training", 10, 4, "tok-1");
        yes(!a.duplicate && b.duplicate && b.balance === 150 && p.snapshot().coins === 150 && p.snapshot().victories === 1);
        var c2 = win(reload(q.s), "training", 10, 4, "tok-1"); yes(c2.duplicate && c2.total === 0 && reload(q.s).snapshot().coins === 150, "a stored token blocks replays after a reload");
        eq(win(p, "training", 10, 4, "tok-2").total, 50);
        fresh(); var c = battle("training"); finish(c, "A");
        var node = c.resultView(); for (var i = 0; i < 5; i++) { c.onChange(); yes(c.resultView() === node, "result is cached"); }
        eq(active.snapshot().coins, 150); eq(active.snapshot().victories, 1); eq(doc.querySelectorAll("#gaBattle .pr-box").length, 1);
        eq(c.enemyAct(), false);
      });
      t("5B star rating", function () {
        [[4, 3], [3, 2], [2, 2], [1, 1], [0, 1]].forEach(function (x) { eq(win(P().p, "training", 10, x[0]).stars, x[1], x[0] + " survivors"); });
        var q = P(), p = q.p; eq(win(p, "training", 10, 4).stars, 3);
        var low = win(p, "training", 10, 1); eq(low.stars, 1); eq(low.bestStars, 3); eq(low.newBestStars, false); eq(p.snapshot().byId.training.stars, 3);
        var q2 = P(); win(q2.p, "standard", 10, 1, null); /* locked: rejected */ eq(q2.p.snapshot().byId.standard.stars, 0);
        var q3 = P(), p3 = q3.p; win(p3, "training", 10, 1); eq(win(p3, "training", 10, 2).newBestStars, true); eq(reload(q3.s).snapshot().byId.training.stars, 2);
        fresh(); var c = battle("training"); finish(c, "A"); var n = allies(c); eq(c.settlement.stars, n === 4 ? 3 : n >= 2 ? 2 : 1, "stars follow surviving allies");
      });
      t("5B best performance persistence", function () {
        var q = P(), p = q.p; var r = win(p, "training", 12); yes(r.newBestTurns); eq(r.bestTurns, 12);
        r = win(p, "training", 15); eq(r.newBestTurns, false); eq(r.bestTurns, 12);
        r = win(p, "training", 9); yes(r.newBestTurns); lose(p, "training");
        var s = reload(q.s).snapshot(); eq(s.byId.training.bestTurns, 9); eq(s.byId.training.stars, 3); eq(s.byId.training.wins, 3); eq(s.byId.training.losses, 1);
      });
      t("5B corrupted storage recovery", function () {
        ["{not json", "null", "[]", "42", "\"text\"", "", "{\"coins\":\"abc\",\"enc\":{\"training\":{\"wins\":-5,\"stars\":99,\"bestTurns\":\"x\"},\"standard\":7}}", "{\"coins\":-1,\"enc\":{\"__proto__\":{\"wins\":9}},\"victories\":{}}"].forEach(function (raw) {
          var q = P({ [KEY]: raw }), s = q.p.snapshot();
          yes(s.coins >= 0 && s.byId.training.unlocked && !s.byId.standard.unlocked && !s.byId.elite.unlocked, "bad start for " + raw);
          yes(({}).wins === undefined, "prototype untouched");
          eq(win(q.p, "training").total, 150, "rewards work after recovery");
          var saved = JSON.parse(q.s.dump()[KEY]); yes(saved.v === SCHEMA && saved.coins >= 150, "a valid record is written back");
        });
        var old = P({ [KEY]: "{\"coins\":120,\"enc\":{\"training\":{\"firstClear\":true}}}" }), s = old.p.snapshot();
        yes(s.byId.training.cleared && s.byId.training.stars === 1 && s.byId.standard.unlocked && s.coins === 120, "outdated partial data is repaired");
        eq(win(old.p, "training").firstClearBonus, 0, "a claimed first clear stays claimed");
        var broken = createProgress({ getItem: function () { throw new Error("denied"); }, setItem: function () { throw new Error("quota"); }, removeItem: function () { throw new Error("denied"); } }, KEY);
        var r = win(broken, "training"); yes(r.ok && r.persisted === false && r.balance === 150); eq(win(broken, "training").balance, 200, "progress survives in memory"); eq(broken.snapshot().persistent, false);
        var none = createProgress(null, KEY); eq(win(none, "training").balance, 150); yes(none.reset() && none.snapshot().coins === 0);
      });
      t("5B retry and repeated battles", function () {
        var s = fresh(), c = battle("training"); finish(c, "A"); eq(c.settlement.total, 150);
        doc.querySelector("#gaBattle .ga-retry").click();
        var next = UI.open(); yes(next !== c && c.view.disposed && next.battle.getInfo().actionNumber === 0 && next.settlement === undefined, "retry starts a clean battle");
        eq(active.snapshot().coins, 150, "starting a retry grants nothing");
        finish(next, "A"); eq(next.settlement.firstClearBonus, 0); eq(next.settlement.total, 50); eq(active.snapshot().coins, 200);
        doc.querySelector("#gaBattle .ga-retry").click();
        var third = UI.open(); finish(third, "B"); eq(third.settlement.outcome, "defeat"); eq(active.snapshot().coins, 200); eq(active.snapshot().defeats, 1);
        doc.querySelector("#gaBattle .ga-retry").click();
        var fourth = UI.open(); step(fourth); UI.close(); eq(active.snapshot().coins, 200, "manual exit grants nothing"); eq(active.snapshot().defeats, 1, "manual exit is not a defeat"); eq(active.snapshot().victories, 2);
        eq(JSON.parse(s.dump()[KEY]).coins, 200, "saved to storage");
        var std = battle("standard"); finish(std, "A"); eq(std.settlement.firstClearBonus, 200); eq(active.snapshot().coins, 500); yes(active.isUnlocked("elite"));
      });
      t("5B result screen content", function () {
        fresh(); var c = battle("training"); yes(!modal().querySelector(".pr-box"), "nothing before the battle ends"); finish(c, "A");
        var text = modal().textContent, on = modal().querySelectorAll(".pr-stars span.on").length;
        yes(text.indexOf("Victory") >= 0 && text.indexOf("+50 Arena Coins") >= 0 && text.indexOf("First-clear bonus") >= 0 && text.indexOf("+100 Arena Coins") >= 0, "coins and bonus");
        yes(text.indexOf("Unlocked: Standard Battle") >= 0 && text.indexOf("Arena Coin balance150") >= 0, "unlock and balance"); eq(on, c.settlement.stars); eq(modal().querySelectorAll(".pr-stars span").length, 3);
        yes(!doc.querySelector("#gaBattle .ga-retry").hidden && !doc.querySelector("#gaBattle .ga-leave").hidden, "Retry and Return stay available");
        UI.close(); fresh(); var d = battle("training"); finish(d, "B"); var dt = modal().textContent;
        yes(dt.indexOf("Defeat") >= 0 && dt.indexOf("No Arena Coins are awarded") >= 0 && !modal().querySelector(".pr-stars") && dt.indexOf("+") < 0 && dt.indexOf("balance0") >= 0, "defeat shows no rewards");
        doc.querySelector("#gaBattle .ga-leave").click(); yes(!UI.isOpen());
      });
      t("5B hub shows balance, status and locks", function () {
        var s = fresh(); yes(openSelect());
        var cards = doc.querySelectorAll("#gaPve .pv-card"), go = doc.querySelector("#gaPve .pv-go");
        yes(doc.querySelector("#gaPve .pv-coins").textContent.indexOf("0 Arena Coins") >= 0); eq(cards.length, 3);
        eq(cards[0].getAttribute("data-locked"), "false"); eq(cards[1].getAttribute("data-locked"), "true"); yes(cards[1].textContent.indexOf("Defeat Training Battle to unlock") >= 0 && cards[0].textContent.indexOf("Not cleared") >= 0);
        cards[2].click(); yes(go.disabled && go.textContent.indexOf("Locked") === 0 && screen.selected === "elite"); go.click(); yes(!UI.isOpen() && screen, "locked encounter cannot be started from the hub");
        closeSelect(); win(active, "training", 8, 4);
        yes(openSelect()); cards = doc.querySelectorAll("#gaPve .pv-card"); go = doc.querySelector("#gaPve .pv-go");
        var c0 = cards[0].textContent; yes(c0.indexOf("✔ Cleared") >= 0 && c0.indexOf("Best: 8 turns") >= 0 && c0.indexOf("★★★") >= 0 && c0.indexOf("first clear claimed") >= 0, "status shown");
        yes(doc.querySelector("#gaPve .pv-coins").textContent.indexOf("150 Arena Coins") >= 0); eq(cards[1].getAttribute("data-locked"), "false"); eq(screen.selected, "standard"); yes(go.disabled, "needs 4 characters");
        for (var i = 0; i < 4; i++) doc.querySelector('#gaPve .pv-pick[aria-pressed="false"]').click();
        yes(!go.disabled); go.click(); yes(UI.isOpen() && !doc.getElementById("gaPve")); eq(JSON.parse(s.dump()[KEY]).coins, 150);
      });
      t("5B active battle is never stored as progress", function () {
        var s = fresh(); win(active, "training", 9, 4); var before = JSON.stringify(s.dump());
        var c = battle("standard"); for (var i = 0; i < 6 && !c.finished(); i++) yes(step(c));
        eq(JSON.stringify(s.dump()), before, "nothing is written while a battle is running"); UI.close(); eq(JSON.stringify(s.dump()), before, "leaving mid-battle writes nothing");
        yes(active.snapshot().byId.standard.wins === 0 && !active.snapshot().byId.standard.cleared);
      });
      t("5B data safety and namespace exports", function () {
        var s = fresh(); win(active, "training"); eq(Object.keys(s.dump()).join(), KEY); yes(KEY.indexOf("GachaArena") === 0);
        var ns = root.GachaArena; yes(Object.isFrozen(ns) && Object.isFrozen(ns.PvE) && ns.PvE.version === "5B" && ns.PvE.storageKey === KEY);
        yes(ns.BattleUI && ns.CharacterDB && ns.BattleEngine && ns.CombatVFX && ns.PvE.start === start);
        ["run", "runAll", "runBattleUI", "runCombatVFX", "runPvE", "runPvEProgression"].forEach(function (k) { eq(typeof ns.DevTests[k], "function", k); });
        yes(ns.PvE.list().length === 3 && ns.PvE.list().every(function (e) { return e.rewards && validate(e).ok; }));
      });
      var failed = results.filter(function (r) { return !r.pass; }).length;
      return { passed: results.length - failed, failed: failed, total: results.length, results: results };
    });
  }

  var ns = {}, prevAll = base.DevTests.runAll;
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  root.addEventListener("ga-sync", function () { var n = doc.querySelector("#gaPve:not(.ch):not(.adv-d) .pv-coins"); if (n) n.textContent = "◆ " + active.snapshot().coins + " Arena Coins"; });
  ns.PvE = Object.freeze({ version: "5B", list: function () { return copy(registry); }, validate: validate, register: register, openSelect: openSelect, closeSelect: closeSelect, start: start,
    progress: function () { return active.snapshot(); }, adjust: function (d) { if (d < 0 && root.GASync && !root.GASync.guard()) return { ok: false, balance: active.snapshot().coins }; return active.adjust(d); }, claim: function (k, p, a) { return active.claim(k, p, a); }, isUnlocked: function (id) { return active.isUnlocked(id); }, requirement: requirement, createProgress: createProgress, storageKey: KEY, resetProgress: function () { return liveProgress.reset(); } });
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runPvE: runTests, runPvEProgression: runProgression, runAll: function () {
    var p = prevAll(), u = runTests(), v = runProgression(); return Object.assign({}, p, { passed: p.passed + u.passed + v.passed, failed: p.failed + u.failed + v.failed, total: p.total + u.total + v.total, phase5A: u, phase5B: v });
  } }));

  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* earlier phases stay as they were */ }
})(window);
