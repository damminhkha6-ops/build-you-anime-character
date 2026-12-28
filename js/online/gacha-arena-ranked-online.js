
(function (root) {
  "use strict";
  var base = root.GachaArena, R = base && base.Ranked;
  if (!R) return;
  var doc = root.document, FEE = 500, ACCEPT = 20000, STALE = 15000, MAXWAIT = 300000;
  var db, uid, off = 0, s = null, note = "", mem = {};
  var now = function () { return Date.now() + off; };
  var ref = function (p) { return db.ref("gachaRanked/" + p); };
  var noop = function () {};
  function store(k, v) { try { if (v === undefined) return root.localStorage.getItem(k) || (root.GASync && root.GASync.accountMode() ? null : mem[k]); root.localStorage.setItem(k, v); } catch (e) {} if (v !== undefined) mem[k] = v; return mem[k]; }
  function ledger(id, v) { var k = "GachaArena:Ranked:fee:" + uid + ":" + id; return v ? store(k, v) : store(k); }
  function el(tag, parent, text, click) { var n = doc.createElement(tag); if (text != null) n.textContent = text; if (tag === "button") { n.type = "button"; n.onclick = click; } parent.appendChild(n); return n; }
  function myName() { return (store("GachaArena:Ranked:name") || "Player-" + String(uid || "").slice(0, 4)).slice(0, 16); }

  function connect() {
    return root.AycFirebase.ensure().then(function () {
      db = root.firebase.database(); uid = root.firebase.auth().currentUser.uid;
      return db.ref(".info/serverTimeOffset").once("value");
    }).then(function (v) { off = v.val() || 0; });
  }
  function syncProfile() {
    return ref("players/" + uid).once("value").then(function (v) {
      var r = v.val() || {}, p = R.profile();
      var games = function (x) { return (x.wins || 0) + (x.losses || 0) + (x.draws || 0); };
      if (!(root.GASync && root.GASync.accountMode()) && games(r) > games(p)) {   /* tài khoản: bản đồng bộ là chính */ p = { rp: r.rp || 0, wins: r.wins || 0, losses: r.losses || 0, draws: r.draws || 0, streak: r.streak || 0, peak: r.peak || 0 }; R.saveProfile(p); }
      return ref("players/" + uid).update(Object.assign({ name: myName() }, p)).then(function () { return r.activeMatch; });
    });
  }

  function stop() {
    if (!s) return;
    var x = s; s = null;
    clearInterval(x.timer);
    x.off.forEach(function (f) { f(); });
  }
  function leave() {
    var x = s; stop();
    if (!x || !db) return;
    if (x.queued) { ref("matchmaking/" + uid).onDisconnect().cancel(); ref("matchmaking/" + uid).remove().catch(noop); }
    if (x.match && x.match.status === "pending") setStatus(x.id, "pending", "cancelled");
  }
  function setStatus(id, from, to) {
    return ref("matches/" + id + "/status").transaction(function (c) { return c === null ? null : c === from ? to : undefined; }, undefined, false).catch(noop);
  }
  function fresh() { leave(); s = { off: [], sid: Math.random().toString(36).slice(2), view: "menu", tick: 0 }; return s; }
  function listen(x, r, fn, fail) { var h = r.on("value", function (v) { if (s === x) fn(v.val()); }, fail); x.off.push(function () { r.off("value", h); }); }

  function open() {
    if (base.BattleUI.isOpen()) return;
    var x = fresh(); note = "Connecting…"; draw();
    connect().then(function () { return root.GASync && root.GASync.whenReady(); }).then(syncProfile).then(function (active) {
      if (s !== x) return;
      note = ""; draw();
      if (active) return ref("matches/" + active).once("value").then(function (v) {
        var m = v.val();
        if (s !== x || !m) return;
        if (ledger(active) === "settled") return ref("players/" + uid + "/activeMatch").remove().catch(noop);
        if (m.status === "confirmed" || (m.status === "pending" && now() < m.createdAt + ACCEPT) || ledger(active) === "paid") watch(x, active);
      }, noop);
    }).catch(function (e) { if (s === x) { note = "Cannot connect: " + e.message; draw(); } });
  }

  function find(checked, locked) {
    if (!db || !uid) return open();
    if (!locked && root.GASync && root.GASync.accountMode()) return root.GASync.rankLock().then(function (ok) { if (ok) find(checked, true); });
    if (base.PvE.progress().coins < FEE) { note = "You need " + FEE + " Arena Coins to search."; return draw(); }
    if (!checked) return ref("players/" + uid + "/activeMatch").once("value").then(function (v) {
      var id = v.val();
      if (!id) return find(true, true);
      return Promise.all([ref("matches/" + id + "/status").once("value"), ref("drafts/" + id + "/status").once("value"), ref("battles/" + id + "/at").once("value").then(function (b) { return !!b.val(); }, function () { return false; })]).then(function (r) {
        if (ledger(id) !== "settled" && (r[2] || r[0].val() === "confirmed" && r[1].val() !== "abandoned" && r[1].val() !== "void")) watch(fresh(), id); else find(true, true);
      });
    }).catch(function (e) { note = "Search failed: " + e.message; draw(); });
    var x = fresh(), q = ref("matchmaking/" + uid);
    x.view = "search"; x.start = now(); x.rp = R.profile().rp; note = ""; draw();
    var mine = { uid: uid, sid: x.sid, name: myName(), rp: x.rp, joinedAt: x.start, ts: x.start, state: "searching" };
    q.transaction(function (c) { return c && c.sid !== x.sid && now() - c.ts < STALE ? undefined : mine; }, undefined, false).then(function (res) {
      if (s !== x) { if (res.committed) q.remove().catch(noop); return; }
      if (!res.committed) { fresh(); note = "This account is already searching in another tab."; return draw(); }
      x.queued = true; q.onDisconnect().remove();
      listen(x, q, function (e) {
        if (x.id) return; // already in a match: removing our own queue entry is expected
        if (!e || e.sid !== x.sid) { fresh(); note = "You left the queue (connection lost or opened elsewhere)."; return draw(); }
        if (e.state === "matched" && !x.id) watch(x, e.matchId);
      });
      x.timer = setInterval(function () { searchTick(x); }, 1000);
    }).catch(function (err) { if (s === x) { fresh(); note = "Search failed: " + err.message; draw(); } });
  }
  function range(joined) { return 100 + Math.floor(Math.max(0, now() - joined) / 10000) * 100; }
  function searchTick(x) {
    if (s !== x || x.id) return;
    draw();
    if (now() - x.start > MAXWAIT) { fresh(); note = "Search expired. Try again."; return draw(); }
    if (++x.tick % 3) return;
    ref("matchmaking/" + uid).update({ ts: now() }).catch(noop);
    if (!x.busy) pair(x);
  }
  /* Only the smaller UID claims the larger one, so two players never claim each other. */
  function pair(x) {
    var q = ref("matchmaking/" + uid), id, locked = false, opp;
    x.busy = true;
    return ref("matchmaking").once("value").then(function (v) {
      var all = v.val() || {};
      opp = Object.keys(all).map(function (k) { return all[k]; }).filter(function (o) {
        if (o.uid === uid) return false;
        if (now() - o.ts > 60000) { ref("matchmaking/" + o.uid).remove().catch(noop); return false; }
        return o.uid > uid && o.state === "searching" && now() - o.ts < STALE && Math.abs(o.rp - x.rp) <= Math.max(range(x.start), range(o.joinedAt));
      }).sort(function (a, b) { return Math.abs(a.rp - x.rp) - Math.abs(b.rp - x.rp); })[0];
      if (!opp || s !== x || x.id) return;
      return q.transaction(function (c) { if (c === null) return null; if (c.sid !== x.sid || c.state !== "searching") return; c.state = "claiming"; return c; }, undefined, false).then(function (r) {
        if (!r.committed || !r.snapshot.val() || s !== x) return;
        locked = true; id = ref("matches").push().key;
        return ref("matches/" + id).set({ a: { uid: uid, name: myName(), rp: x.rp }, b: { uid: opp.uid, name: opp.name, rp: opp.rp }, status: "pending", createdAt: root.firebase.database.ServerValue.TIMESTAMP }).then(function () {
          return ref("matchmaking/" + opp.uid).transaction(function (c) { if (c === null) return null; if (c.sid !== opp.sid || c.state !== "searching") return; c.state = "matched"; c.matchId = id; c.by = uid; return c; }, undefined, false);
        }).then(function (r2) {
          var ok = r2.committed && r2.snapshot.val() && r2.snapshot.val().matchId === id;
          if (ok && s === x) { locked = false; return q.update({ state: "matched", matchId: id }); }
          return setStatus(id, "pending", "cancelled");
        });
      });
    }).catch(noop).then(function () {
      x.busy = false;
      if (locked && s === x) return q.update({ state: "searching" }).catch(noop);
    });
  }

  function watch(x, id) {
    x.id = id; x.view = "match"; clearInterval(x.timer);
    if (!root.GASync || !root.GASync.accountMode()) return follow(x, id);
    root.GASync.rankLock().then(function (ok) {
      if (s !== x) return;
      if (ok) return follow(x, id);
      fresh(); note = "This account is already in a Ranked match on another device."; draw();
    });
  }
  function follow(x, id) {
    var path = ref("matches/" + id);
    ref("players/" + uid).update({ activeMatch: id }).catch(noop);
    x.timer = setInterval(function () {
      if (s !== x || !x.match || x.match.status !== "pending") return;
      if (now() >= x.match.createdAt + ACCEPT) setStatus(id, "pending", "cancelled");
      draw();
    }, 500);
    listen(x, path, function (m) {
      if (!m) return;
      var first = !x.match; x.match = m;
      var st = path.child("status");
      if (first) {
        if (x.queued) { x.queued = false; ref("matchmaking/" + uid).onDisconnect().cancel(); ref("matchmaking/" + uid).remove().catch(noop); }
        if (m.status === "pending") st.onDisconnect().set("cancelled");
      }
      if (m.status === "pending" && m.accept && m.accept[m.a.uid] && m.accept[m.b.uid]) setStatus(id, "pending", "confirmed");
      if (m.status !== "pending") st.onDisconnect().cancel();
      if (m.status === "confirmed" && !ledger(id)) {
        ref("drafts/" + id + "/paid/" + uid).once("value").then(function (v) {
          if (s !== x || ledger(id)) return;
          if (v.val() || base.PvE.adjust(-FEE).ok) { ledger(id, "paid"); draw(); } else if (!root.GASync || root.GASync.canWrite()) setStatus(id, "confirmed", "void");
        }).catch(noop);
      }
      if ((m.status === "void" || m.status === "cancelled") && ledger(id) === "paid") {
        var refund = function () { if (ledger(id) === "paid") { ledger(id, "refunded"); base.PvE.adjust(FEE); draw(); } };
        ref("battles/" + id + "/at").once("value").then(function (v) { if (!v.val()) return refund(); if (s === x) { x.hasBattle = true; draw(); } }, refund);
      }
      draw();
    }, function () { fresh(); note = "Match is no longer available."; draw(); });
  }
  function accept() { if (base.PvE.progress().coins >= FEE) ref("matches/" + s.id + "/accept/" + uid).set(true).catch(noop); }

  function draw() {
    if (!s) return;
    var m = s.match;
    if (R.battle && R.battle.owns(s.id)) return;
    var api = { ref: ref, uid: uid, now: now, ledger: ledger, leave: function () { leave(); R.lobby(); }, voidMatch: function () { setStatus(s.id, "confirmed", "void"); } };
    if (m && s.hasBattle && ledger(s.id) === "paid" && R.battle) return R.battle.enter(s, api);
    /* chỉ vào Draft khi server đã xác nhận việc trừ phí */
    if (m && m.status === "confirmed" && ledger(s.id) === "paid" && R.draft && !(root.GASync && root.GASync.unconfirmed())) return R.draft.enter(s, api);
    var w = R.shell(), p = R.profile(), coins = base.PvE.progress().coins; w.classList.add("rk-online");
    el("button", w, "Back", function () {
      if (m && m.status === "confirmed") setStatus(s.id, "confirmed", "void").then(function () { fresh(); R.lobby(); });
      else { leave(); R.lobby(); }
    });
    el("h2", w, "Ranked Online");
    el("p", w, R.tier(p) + " · " + p.rp + " RP · " + coins + " Arena Coins");
    if (note) el("p", w, note);
    if (s.view === "menu") {
      if (R.p5) R.p5.menu(w);
      var input = el("input", w); input.value = myName(); input.maxLength = 16; input.setAttribute("aria-label", "Player name");
      input.onchange = function () { if (input.value.trim()) store("GachaArena:Ranked:name", input.value.trim()); };
      el("button", el("p", w), "Find Match", function () { find(); }).disabled = !uid || coins < FEE;
      if (coins < FEE) el("p", w, "You need " + FEE + " Arena Coins to search.");
    } else if (s.view === "search" || !m) {
      var t = Math.floor((now() - (s.start || now())) / 1000);
      el("p", w, "Searching " + Math.floor(t / 60) + ":" + ("0" + t % 60).slice(-2) + " · ±" + range(s.start || now()) + " RP");
      el("button", w, "Cancel", function () { fresh(); draw(); });
    } else {
      [m.a, m.b].forEach(function (u) { el("p", w, u.name + (u.uid === uid ? " (you)" : "") + " · " + R.tier(u) + " · " + u.rp + " RP" + (m.accept && m.accept[u.uid] ? " · Accepted" : "")); });
      if (m.status === "pending") {
        el("p", w, "Match found. " + Math.max(0, Math.ceil((m.createdAt + ACCEPT - now()) / 1000)) + "s");
        el("button", w, "Accept", accept).disabled = coins < FEE || !!(m.accept && m.accept[uid]);
        el("button", w, "Decline", function () { setStatus(s.id, "pending", "cancelled"); });
      } else if (m.status === "confirmed") {
        el("p", w, "Waiting for Draft (Phase 3). Entry of " + FEE + " coins paid.");
        el("p", w, "Draft is not available yet. Leaving cancels the match and refunds both players.");
        el("button", w, "Leave and refund", function () { setStatus(s.id, "confirmed", "void"); });
      } else {
        el("p", w, m.status === "void" ? "Match closed. Any entry fee you paid was refunded." : "Match cancelled: declined, timed out or disconnected. No coins were taken.");
        el("button", w, "Find Match", function () { find(); }).disabled = coins < FEE;
      }
    }
  }

  root.gaRankBusy = function () {
    var m = s && s.match, b = R.battle && R.battle.state();
    return !!(R.localBusy && R.localBusy()) || !!(b && !b.end) || !!(s && (s.view === "search" || (s.view === "match" && (!m || m.status === "pending" || m.status === "confirmed"))));
  };
  root.gaRankYield = function () {
    if (R.battle && R.battle.drop) R.battle.drop();
    if (s) { stop(); if (R.lobby) R.lobby(); }
  };
  root.addEventListener("ga-sync-flushed", function () { if (s && s.match && s.match.status === "confirmed") draw(); });
  root.addEventListener("ga-sync", function () { if (s && doc.querySelector("#gaRank .rk-online") && doc.activeElement.tagName !== "INPUT") draw(); });
  R.online = { open: open, find: find, leave: leave, accept: accept, state: function () { return s; }, pair: pair };
  var play = doc.querySelector("#nvGachaHub .ga-play");
  var card = doc.querySelector("#nvGachaHub .gh-card.online"); /* right under Online PvP */
  if (card) el("button", card, "Ranked Online", open).className = "ga-rank";
})(window);
