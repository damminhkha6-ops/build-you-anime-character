
/* PHASE 4 — Ranked online battle. Lockstep: both clients run the same seeded engine over one shared, ordered action log
   at gachaRanked/battles/{matchId}. No combat rules live here. This is NOT server-authoritative: see GA_RANKED_RULES notes. */
(function (root) {
  "use strict";
  var base = root.GachaArena, R = base && base.Ranked;
  if (!R || !base.BattleUI) return;
  var doc = root.document, UI = base.BattleUI, FEE = 500, PRIZE = 1000, TURN = 45000, GRACE = 60000, SLACK = 15000, B = null;
  var RESUME = "GachaArena:Ranked:resume", KINDS = ["basic", "skill", "ultimate", "special", "auto"];
  function T(en, vi) { var l; try { l = root.localStorage.getItem("ayc_lang"); } catch (e) {} return l === "en" ? en : vi; }
  function get(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }
  function put(k, v) { try { if (v === null) root.localStorage.removeItem(k); else root.localStorage.setItem(k, v); } catch (e) {} }
  function el(tag, parent, text, fn) { var n = doc.createElement(tag); if (text != null) n.textContent = text; if (tag === "button") { n.type = "button"; n.onclick = fn; } parent.appendChild(n); return n; }
  function TS() { return root.firebase.database.ServerValue.TIMESTAMP; }
  function hashText(s) { var h = 2166136261, i; for (i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
  function me() { return B.api.uid; }
  function foe() { return B.side === "A" ? B.m.b.uid : B.m.a.uid; }
  function now() { return B.api.now(); }

  function enter(x, api) {
    if (B && B.id === x.id) return;
    if (B) detach();
    var m = x.match;
    var b = B = { id: x.id, x: x, api: api, m: m, side: m.a.uid === api.uid ? "A" : "B", node: api.ref("battles/" + x.id), data: null, ctl: null, n: 0, pending: 0, ready: false, connected: false, end: null, bad: false, result: null, off: [], error: "" };
    put(RESUME, "1");
    x.off.push(function () { if (B === b) detach(); });
    waiting();
    var draft = api.ref("drafts/" + x.id);
    /* Create once. A second creator is rejected by the Rules, which is harmless. */
    b.node.child("at").once("value").then(function (v) {
      if (v.val()) return;
      return draft.child("teams").once("value").then(function (t) {
        var teams = t.val();
        if (!teams) throw new Error("draft teams missing");
        return b.node.set({ a: m.a.uid, b: m.b.uid, ta: teams.a, tb: teams.b, at: TS() }).catch(function (e) {
          return b.node.child("at").once("value").then(function (w) { if (!w.val()) throw e; });
        });
      });
    }).then(function () {
      if (B !== b) return;
      var h = b.node.on("value", function (v) { if (B !== b) return; b.data = v.val(); tick(); }, fail);
      b.off.push(function () { b.node.off("value", h); });
      var seed = b.node.child("seeds/" + me());
      seed.once("value").then(function (v) { if (v.val() == null) return seed.set(Math.floor(Math.random() * 2147483647)); }).catch(fail);
      var info = root.firebase.database().ref(".info/connected"), hi = info.on("value", function (v) { if (B === b) presence(!!v.val()); });
      b.off.push(function () { info.off("value", hi); });
      var timer = setInterval(tick, 300);
      b.off.push(function () { clearInterval(timer); });
    }).catch(fail);
    function fail(e) { if (B !== b) return; b.error = String(e && e.message || e); if (!b.ctl) waiting(); }
  }

  function waiting() {
    var b = B; if (!b || b.ctl) return;
    var w = R.shell();
    el("h2", w, "Ranked");
    if (!b.error) { if (window.gaCosVs) window.gaCosVs(w, [b.m.a.uid, b.m.b.uid]); el("p", w, T("Starting the online battle…", "Đang vào trận online…")); }
    else {
      el("p", w, T("Could not open the battle. Check that the Phase 4 Firebase Rules are published: ", "Không mở được trận. Hãy kiểm tra đã publish Firebase Rules Phase 4: ") + b.error);
      el("button", w, T("Retry", "Thử lại"), function () { var x = b.x, api = b.api; detach(); enter(x, api); });
      el("button", w, T("Cancel match and refund both", "Hủy trận và hoàn phí cả hai"), function () { var v = b.api.voidMatch; detach(); v(); });
    }
    el("button", el("p", w), T("Back", "Quay lại"), function () { b.api.leave(); });
  }

  function detach() {
    var b = B; if (!b) return;
    B = null;
    b.off.forEach(function (f) { try { f(); } catch (e) {} });
    if (b.ready) {
      var on = b.node.child("online/" + b.api.uid);
      on.onDisconnect().cancel();
      if (!b.result && !b.end) on.set(TS()).catch(function () {});
    }
    var bar = doc.getElementById("gaRkBar"); if (bar) bar.remove();
    if (b.ctl && UI.isOpen()) UI.close();
  }

  /* Reconnect: decide a missed 60s grace period BEFORE marking ourselves online again. */
  function presence(up) {
    var b = B; b.connected = up; b.ready = false;
    if (!up) return;
    var mine = b.node.child("online/" + me());
    setTimeout(function () { /* let the listener resync first */
      if (B !== b || !b.connected) return;
      b.node.once("value").then(function (v) {
        var d = v.val(); if (!d || B !== b) return;
        var o = d.online || {}, a = o[me()], c = o[foe()];
        if (!d.result && typeof a === "number" && now() - a >= GRACE) {
          var both = c !== true && (typeof c !== "number" || c - a < GRACE);
          return send(both ? "void" : "forfeit", both ? "draw" : b.side === "A" ? "B" : "A");
        }
      }).then(function () {
        if (B !== b) return;
        return mine.onDisconnect().set(TS()).then(function () { return mine.set(true); }).then(function () { b.ready = true; });
      }).catch(function (e) { b.error = e.message; });
    }, 1200);
  }

  function send(type, w, h) {
    var b = B, res = { type: type, w: w, u: me(), at: TS() };
    if (h) res.h = h;
    b.pending++;
    return b.node.child("result").set(res).catch(function () { /* someone else decided first */ }).then(function () { b.pending--; });
  }

  function start() {
    var b = B, d = b.data, s = d.seeds || {};
    if (b.ctl || d.result && d.result.type !== "combat" && !d.head) return;
    if (s[b.m.a.uid] == null || s[b.m.b.uid] == null) return;
    if (UI.isOpen()) return;
    R.close();
    var seed = hashText([b.id, d.at, s[b.m.a.uid], s[b.m.b.uid]].join("|"));
    var view = {
      paint: paint,
      turn: function (name) { return T(name + "’s turn", "Lượt của " + name); },
      title: function () { var e = b.end; if (!e) return T("Saving result…", "Đang lưu kết quả…"); return e.o === "win" ? T("Victory", "Chiến thắng") : e.o === "loss" ? T("Defeat", "Thất bại") : e.o === "draw" ? T("Draw", "Hòa") : T("Match voided", "Trận bị hủy"); }
    };
    b.node_result = doc.createElement("div"); b.node_result.setAttribute("data-noi18n", "");
    b.ctl = UI.open({ local: true, side: b.side, ranked: true, uids: { A: b.m.a.uid, B: b.m.b.uid }, seed: seed, teams: { A: d.ta, B: d.tb }, names: { A: b.m.a.name, B: b.m.b.name }, online: view,
      resultView: function () { return b.node_result; }, onExit: exit });
    var c = b.ctl, choose = c.choose;
    b.raw = choose; b.finished = c.finished; b.winner = c.winner;
    c.finished = function () { return !!b.end || b.finished(); };
    c.winner = function () { return b.end ? (b.end.side || null) : b.winner(); };
    c.hold = function () { return false; }; /* opening a popup must never stall the shared battle */
    c.choose = function (target) {
      var k = c.view.selected;
      if (!k || !canAct() || !c.can(c.actor())) return { ok: false, error: "Busy" };
      var o = c.option(k);
      if (o.reason || o.targets.indexOf(target) < 0) return { ok: false, error: o.reason || "Invalid target" };
      c.view.selected = null;
      act(k, target);
      c.onChange();
      return { ok: true };
    };
    var box = doc.getElementById("gaBattle"); if (box && b.side === "B") box.classList.add("rk-side-b");
    c.onChange();
  }

  function canAct() {
    var b = B, d = b.data, ck = d && d.clock;
    return !!(b.ready && b.connected && !b.pending && !b.end && !b.bad && !d.result && !b.ctl.view.animating && (d.head ? d.head.n : 0) === b.n && ck && ck.n === b.n && ck.nx === me() && now() < ck.at + TURN);
  }

  /* One log entry and the head move together; the Rules accept exactly one writer per sequence number. */
  function act(k, t) {
    var b = B, key = "s" + b.n, up = {};
    up["log/" + key] = { i: b.n, u: me(), c: b.ctl.actor().instanceId, k: k, t: t, h: root.GA_pvpHash(b.ctl.battle), at: TS() };
    up.head = { n: b.n + 1, k: key, at: TS() };
    b.pending++;
    b.node.update(up).catch(function () {}).then(function () { b.pending--; });
  }

  /* true = applied, null = try again shortly, false = the two games disagree */
  function apply(e) {
    var b = B, c = b.ctl, a = c.actor();
    if (!a || e.i !== b.n || e.c !== a.instanceId || KINDS.indexOf(e.k) < 0) return false;
    var owner = a.teamId === "A" ? b.m.a.uid : b.m.b.uid;
    if (e.k !== "auto" && e.u !== owner) return false;
    if (e.h !== root.GA_pvpHash(c.battle)) return false;
    var seat = c.seat, ok;
    c.seat = a.teamId;
    if (e.k === "auto") ok = c.autoAct();
    else ok = c.select(e.k) ? b.raw(e.t).ok : false;
    c.seat = seat;
    if (c.onChange) c.onChange();
    return ok;
  }

  function desync() {
    var b = B; if (b.bad) return;
    b.bad = true;
    if (!b.data.result) send("desync", "draw");
  }

  function tick() {
    var b = B; if (!b || !b.data) return;
    var d = b.data;
    if (!b.ctl) {
      start();
      if (B !== b) return;
      if (!b.ctl) {
        if (d.result) return finish(d.result.type === "combat" ? { type: "desync", w: "draw" } : d.result);
        claim();
        return;
      }
    }
    if (!UI.isOpen()) return detach();
    if (b.end) return bar();
    var c = b.ctl;
    if (b.pending) return bar();
    /* 1. apply every confirmed action, in order. Older ones (reload) are applied without replaying their animation. */
    var total = d.head ? d.head.n : 0;
    while (!b.bad && b.n < total && !b.finished()) {
      if (c.view.animating) { if (total - b.n < 2) break; c.skip(); }
      var e = (d.log || {})["s" + b.n], ok = e ? apply(e) : false;
      if (ok === null) break;
      if (!ok) { desync(); break; }
      b.n++;
      if (b.n < total && c.view.animating) c.skip();
    }
    if (b.bad) return d.result ? finish(d.result) : bar();
    var caught = b.n >= total || b.finished();
    /* 2. results */
    if (d.result) {
      if (!caught || c.view.animating) return bar();
      return finish(d.result);
    }
    bar();
    if (!caught || c.view.animating) return;
    if (b.finished()) {
      if (b.ready) send("combat", b.winner() || "draw", root.GA_pvpHash(c.battle));
      return;
    }
    if (claim()) return;
    if (!b.ready || !b.connected) return;
    /* 3. turn clock: starts only when the actor has finished watching the animation (15s fallback by the opponent). */
    var a = c.actor(); if (!a) return;
    var owner = a.teamId === "A" ? b.m.a.uid : b.m.b.uid, ck = d.clock, last = d.head ? d.head.at : d.at;
    if (!ck || ck.n < b.n) {
      if (owner === me() || now() >= last + SLACK + 500) {
        b.pending++;
        b.node.child("clock").set({ n: b.n, nx: owner, at: TS() }).catch(function () {}).then(function () { b.pending--; });
      }
      return;
    }
    if (ck.nx !== owner) return desync();
    /* 4. timeout: the owner sends the automatic action; the opponent backs it up if the owner is away. */
    if (now() >= ck.at + TURN + (owner === me() ? 300 : 2500)) act("auto", "");
  }

  function claim() {
    var b = B, d = b.data, o = d.online || {}, c = o[foe()];
    if (!b.ready || !b.connected || b.pending || d.result || o[me()] !== true) { if (b.ready && b.connected && o[me()] !== true && !d.result) b.node.child("online/" + me()).set(true).catch(function () {}); return false; }
    var since = typeof c === "number" ? c : c === undefined ? d.at : null;
    if (since === null || now() - since < GRACE + 500) return false;
    send("timeout", b.side);
    return true;
  }

  function finish(res) {
    var b = B; if (b.end || b.settling) return;
    var o, side = null, type = res.type, c = b.ctl;
    /* A battle that the log already decided stays decided, whatever was written afterwards. */
    if (!b.bad && c && b.finished() && type !== "desync") {
      side = b.winner();
      if (type === "combat" && (res.w !== (side || "draw") || res.h !== root.GA_pvpHash(c.battle))) type = "desync";
      o = type === "desync" ? "void" : !side ? "draw" : side === b.side ? "win" : "loss";
    } else if (b.bad || type === "desync" || type === "void" || type === "combat") o = "void";
    else { side = res.w; o = side === b.side ? "win" : "loss"; }
    if (o === "void") side = null;
    b.settling = true;
    settle(o, type).then(function (info) {
      if (B !== b) return;
      b.end = { o: info.o, side: side, type: type, info: info }; b.result = res;
      put(RESUME, null);
      b.node.child("online/" + me()).onDisconnect().cancel();
      if (c) { c.skip(); renderResult(); c.onChange(); bar(); }
      else finishedScreen();
      if (R.p5) R.p5.record(b, info, res);
    }).catch(function (e) { b.error = e.message; setTimeout(function () { b.settling = false; }, 3000); });
  }

  /* Exactly once: local ledger + one write-once server claim per player. */
  function settle(o, type) {
    var b = B, id = b.id, uid = me(), api = b.api, KEY = "GachaArena:Ranked:settle:" + uid + ":" + id, saved;
    try { saved = JSON.parse(get(KEY)); } catch (e) {}
    /* tài khoản: mọi thiết bị dùng chung token; server chỉ nhận một lần chuyển phí paid -> settled */
    saved = saved || { t: root.GASync && root.GASync.accountMode() ? "acc-" + String(id).slice(-16) : Math.random().toString(36).slice(2) + Date.now().toString(36) };
    put(KEY, JSON.stringify(saved));
    var flag = b.node.child("settled/" + uid);
    return flag.transaction(function (c) { return c ? undefined : saved.t; }, undefined, false).then(function (r) {
      var mine = r.snapshot.val() === saved.t;
      try { saved = JSON.parse(get(KEY)) || saved; } catch (e) {}
      if (api.ledger(id) === "paid") {
        api.ledger(id, "settled");
        var info = { o: o, coins: 0, delta: 0, paid: mine };
        if (mine) {
          var gain = o === "win" ? PRIZE : o === "loss" ? 0 : FEE, res = base.PvE.adjust(gain);
          var rank = o === "void" ? null : R.settle(o);
          info.coins = gain; info.delta = rank ? rank.delta : 0;
        }
        saved.info = info; put(KEY, JSON.stringify(saved));
      }
      var p = R.profile();
      api.ref("players/" + uid).update(p).catch(function () {});
      api.ref("players/" + uid + "/activeMatch").transaction(function (v) { return v === id ? null : v; });
      return saved.info || { o: o, coins: 0, delta: 0, paid: false };
    });
  }

  function lines(parent) {
    if (window.gaCosVs && B.m) window.gaCosVs(parent, [B.m.a.uid, B.m.b.uid]);
    var e = B.end, i = e.info, p = R.profile(), why = {
      surrender: T("Surrender", "Đầu hàng"), timeout: T("A player was disconnected for more than 60s", "Một người chơi mất kết nối quá 60 giây"),
      forfeit: T("A player was disconnected for more than 60s", "Một người chơi mất kết nối quá 60 giây"),
      void: T("Both players were disconnected", "Cả hai người chơi mất kết nối"), desync: T("The two games went out of sync", "Hai máy bị lệch trạng thái"),
      combat: T("Battle finished", "Trận đấu kết thúc") };
    el("p", parent, why[e.type] || why.combat);
    el("p", parent, "RP: " + (i.delta >= 0 ? "+" : "") + i.delta + " · " + R.tier(p) + " · " + p.rp + " RP");
    el("p", parent, (i.o === "draw" || i.o === "void" ? T("Entry refunded: +", "Hoàn phí: +") : T("Coins received: +", "Coins nhận được: +")) + i.coins + " Arena Coins");
    el("p", parent, T("Balance: ", "Số dư: ") + base.PvE.progress().coins + " Arena Coins");
    if (!i.paid) el("p", parent, T("This result was already settled.", "Kết quả này đã được thanh toán trước đó."));
  }
  function renderResult() { var n = B.node_result; n.textContent = ""; n.className = "pr-box"; lines(n); }
  function finishedScreen() {
    var w = R.shell(), o = B.end.o;
    el("h2", w, o === "win" ? T("Victory", "Chiến thắng") : o === "loss" ? T("Defeat", "Thất bại") : o === "draw" ? T("Draw", "Hòa") : T("Match voided", "Trận bị hủy"));
    lines(w);
    el("button", w, T("Return to Ranked Lobby", "Về sảnh Ranked"), toLobby);
  }
  function toLobby() { var api = B.api; detach(); api.leave(); }

  function exit() {
    var b = B; if (!b) { UI.close(); return; }
    if (b.end) return toLobby();
    if (b.ctl.finished() || b.data.result) return;
    if (!b.connected) { b.error = T("You are offline.", "Bạn đang mất mạng."); return; }
    send("surrender", b.side === "A" ? "B" : "A");
  }

  /* Text owned by the online battle, painted on top of the shared battle UI. */
  function paint(ui) {
    var b = B; if (!b || !b.ctl) return;
    function set(n, v) { if (n.textContent !== v) n.textContent = v; }
    set(ui.leave, b.end ? T("Exit", "Thoát") : T("Surrender", "Đầu hàng"));
    if (ui.over) { set(ui.title, b.ctl.online.title()); set(ui.stats, ""); set(ui.yes, T("Return to Ranked Lobby", "Về sảnh Ranked")); ui.yes.disabled = !b.end; }
    else {
      ui.yes.disabled = false;
      set(ui.title, T("Surrender this Ranked match? You lose RP and the entry fee.", "Đầu hàng trận Ranked này? Bạn mất RP và phí vào trận."));
      set(ui.yes, T("Surrender", "Đầu hàng")); set(ui.no, T("Keep fighting", "Tiếp tục đánh"));
    }
  }

  function bar() {
    var b = B; if (!b || !b.ctl) return;
    var n = doc.getElementById("gaRkBar");
    if (b.end) { if (n) n.remove(); return; }
    if (!n) { n = el("div", doc.body); n.id = "gaRkBar"; n.setAttribute("data-noi18n", ""); n.setAttribute("data-nv-keep", ""); n.setAttribute("role", "status"); el("b", n); el("span", n); }
    var d = b.data, ck = d.clock, a = b.ctl.actor(), o = (d.online || {})[foe()], left = ck && ck.n === b.n ? Math.max(0, Math.ceil((ck.at + TURN - now()) / 1000)) : null, msg;
    var since = typeof o === "number" ? o : o === undefined ? d.at : null;
    if (!b.connected) msg = T("Connection lost. Reconnecting (60s limit)…", "Mất mạng. Đang kết nối lại (tối đa 60 giây)…");
    else if (since !== null) msg = T("Opponent disconnected: ", "Đối thủ mất kết nối: ") + Math.max(0, Math.ceil((since + GRACE - now()) / 1000)) + "s";
    else if (b.error) msg = b.error;
    else if (b.ctl.view.animating || left === null) msg = T("Resolving…", "Đang xử lý…");
    else msg = a && b.ctl.can(a) ? T("Your turn", "Lượt của bạn") : T("Opponent’s turn", "Lượt đối thủ");
    var num = n.firstChild; num.textContent = left === null ? "–" : left + "s"; num.className = left !== null && left <= 10 ? "low" : "";
    if (n.lastChild.textContent !== msg) n.lastChild.textContent = msg;
  }

  var lang = doc.getElementById("langBtn");
  if (lang) lang.addEventListener("click", function () { setTimeout(function () { if (B && B.ctl && B.ctl.onChange) { if (B.end) renderResult(); B.ctl.onChange(); bar(); } }, 0); });
  root.addEventListener("load", function () { if (get(RESUME) && R.online) R.online.open(); });
  R.battle = { drop: function () { if (B) { detach(); if (UI.isOpen()) UI.close(); } }, done: function () { if (B && B.end) toLobby(); }, enter: enter, owns: function (id) { return !!B && B.id === id; }, state: function () { return B; } };
})(window);
