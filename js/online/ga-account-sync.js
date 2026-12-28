
/* ===== CROSS-DEVICE ACCOUNT SYNC =====
   Firebase (gachaUsers/{uid}/save) là nguồn dữ liệu chính của tài khoản; localStorage chỉ là cache.
   Mọi tính năng vẫn đọc/ghi localStorage như cũ. Lớp này bắt các lần ghi dữ liệu tài khoản, đổi thành "thao tác"
   (trước -> sau), rồi áp dụng thao tác đó lên bản trên server bằng transaction (cộng dồn, chống nhận trùng).
   Khách (chưa đăng nhập) không bị ảnh hưởng. Logic chạy phía client: đây KHÔNG phải chống gian lận. */
(function (W) {
  "use strict";
  var LS;
  try { LS = W.localStorage; LS.getItem("ayc_acc_meta"); } catch (e) { return; }
  var SP = W.Storage.prototype, rawSet = SP.setItem, rawRemove = SP.removeItem;
  var META = "ayc_acc_meta", GUEST = "ayc_acc_guest", FLAG = "ayc_acc_v2:", BOX = "ayc_acc_outbox:", BACK = "ayc_acc_backup:";
  var FEE = "GachaArena:Ranked:fee:";
  var K = { pve: "GachaArena:PvE:progress", rank: "GachaArena:Ranked:profile:v1", name: "GachaArena:Ranked:name", online: "ayc_online_name", pity: "ayc_gacha_pity2",
    shop: "GachaArena:shop", adv: "GachaArena:Adventure", login: "GachaArena:login", weekly: "GachaArena:weekly", boss: "GachaArena:bossDamage" };
  var KEYS = Object.keys(K).map(function (k) { return K[k]; });

  function set(k, v) { rawSet.call(LS, k, v); }
  function del(k) { rawRemove.call(LS, k); }
  function J(s, d) { try { var v = JSON.parse(s); return v && typeof v === "object" ? v : d || {}; } catch (e) { return d || {}; } }
  function T(en, vi) { return LS.getItem("ayc_lang") === "en" ? en : vi; }
  function n(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function meta() { return J(LS.getItem(META)); }
  /* Chủ của cache trên máy này, chỉ khi máy đã đối chiếu xong với server. */
  function owner() { var m = meta(); return m.owner && LS.getItem(FLAG + m.owner) ? m.owner : ""; }
  function accountMode() { var m = meta(); return !!(m.on || m.owner); }

  /* ---------- đọc / ghi cache ---------- */
  function localMap(uid) {
    var o = {};
    KEYS.forEach(function (k) { var v = LS.getItem(k); if (v !== null) o[k] = v; });
    var pre = FEE + uid + ":";
    for (var i = 0; uid && i < LS.length; i++) { var k = LS.key(i); if (k.indexOf(pre) === 0) o["fee:" + k.slice(pre.length)] = LS.getItem(k); }
    return o;
  }
  function materialize(uid, data) {
    var changed = false, pre = FEE + uid + ":", want = {};
    Object.keys(data).forEach(function (k) { if (k.indexOf("fee:") === 0) want[pre + k.slice(4)] = data[k]; else if (KEYS.indexOf(k) >= 0) want[k] = data[k]; });
    var have = KEYS.slice();
    for (var i = 0; i < LS.length; i++) if (LS.key(i).indexOf(pre) === 0) have.push(LS.key(i));
    have.forEach(function (k) { if (!(k in want) && LS.getItem(k) !== null) { del(k); changed = true; } });
    Object.keys(want).forEach(function (k) { if (LS.getItem(k) !== want[k]) { set(k, want[k]); changed = true; } });
    return changed;
  }

  /* ---------- gộp một thao tác vào dữ liệu server. Trả null = từ chối cả thao tác ---------- */
  function sum(out, b, a, key, min) { var d = n(a[key]) - n(b[key]); if (!d) return true; var v = n(out[key]) + d; if (v < (min || 0)) return false; out[key] = v; return true; }
  function streak(out, b, a) { var x = n(a.streak), y = n(b.streak); if (x !== y) out.streak = x > y ? n(out.streak) + x - y : x; }
  /* mức nâng cấp: chỉ hợp lệ nếu server vẫn đang ở mức mà máy này nhìn thấy (chống mua trùng) */
  function levels(out, b, a, field) {
    var A = a[field] || {}, B = b[field] || {};
    return Object.keys(A).every(function (k) {
      if (n(A[k]) === n(B[k])) return true;
      var o = out[field] || (out[field] = {}); if (n(o[k]) !== n(B[k])) return false; o[k] = A[k]; return true;
    });
  }
  function fields(out, b, a, field) {
    var A = a[field] || {}, B = b[field] || {}, keys = Object.keys(Object.assign({}, A, B));
    keys.forEach(function (k) { if (same(A[k], B[k])) return; var o = out[field] || (out[field] = {}); if (A[k] === undefined) delete o[k]; else o[k] = A[k]; });
  }
  function firstClearBonus(id) {
    var G = W.GachaArena, e = G && G.PvE && G.PvE.list().filter(function (x) { return x.id === id; })[0];
    return e && e.rewards ? n(e.rewards.firstClear) : 0;
  }
  var MERGE = {
    pve: function (s, b, a) {
      var out = copy(s), extra = 0;
      var A = a.enc || {}, B = b.enc || {};
      Object.keys(A).forEach(function (id) {
        var x = A[id], y = B[id] || {}; if (same(x, y)) return;
        var enc = out.enc || (out.enc = {}), r = enc[id] || (enc[id] = { wins: 0, losses: 0, bestTurns: null, stars: 0, firstClear: false });
        r.wins = n(r.wins) + n(x.wins) - n(y.wins); r.losses = n(r.losses) + n(x.losses) - n(y.losses);
        r.stars = Math.max(n(r.stars), n(x.stars));
        if (x.bestTurns && (!r.bestTurns || x.bestTurns < r.bestTurns)) r.bestTurns = x.bestTurns;
        if (x.firstClear && !y.firstClear) { if (r.firstClear) extra += firstClearBonus(id); r.firstClear = true; }
      });
      var ok = ["claim"].every(function () {
        var c = a.claim || {}, p = b.claim || {};
        return ["daily", "weekly"].every(function (k) {
          if (n(c[k]) <= n(p[k])) return true;
          var o = out.claim || (out.claim = { daily: 0, weekly: 0 }); if (n(o[k]) >= n(c[k])) return false; o[k] = c[k]; return true;
        });
      });
      if (!ok) return null;
      var coins = n(a.coins) - n(b.coins), earned = n(a.earned) - n(b.earned);
      if (extra) { coins -= extra; earned -= extra; }
      if (coins) { if (n(out.coins) + coins < 0) return null; out.coins = Math.min(1e9, n(out.coins) + coins); }
      if (earned) out.earned = Math.min(1e9, Math.max(0, n(out.earned) + earned));
      sum(out, b, a, "victories"); sum(out, b, a, "defeats"); streak(out, b, a);
      var add = (a.settled || []).filter(function (t) { return (b.settled || []).indexOf(t) < 0 && (out.settled || []).indexOf(t) < 0; });
      if (add.length) out.settled = (out.settled || []).concat(add).slice(-20);
      out.v = a.v || out.v || 1;
      return out;
    },
    rank: function (s, b, a) {
      var out = copy(s);
      ["wins", "losses", "draws"].forEach(function (k) { sum(out, b, a, k); });
      var d = n(a.rp) - n(b.rp); if (d) out.rp = Math.max(0, n(out.rp) + d);
      streak(out, b, a); out.peak = Math.max(n(out.peak), n(a.peak), n(out.rp));
      return out;
    },
    shop: function (s, b, a) {
      var out = copy(s), add = (a.own || []).filter(function (i) { return (b.own || []).indexOf(i) < 0; });
      if (add.some(function (i) { return (out.own || []).indexOf(i) >= 0; })) return null;   /* đã mua ở máy khác: không trừ tiền lần hai */
      out.own = (out.own || []).concat(add);
      if (!levels(out, b, a, "up")) return null;
      fields(out, b, a, "eq"); fields(out, b, a, "chars");
      if ((a.img || "") !== (b.img || "")) out.img = a.img || "";
      return out;
    },
    adv: function (s, b, a) {
      var out = copy(s);
      if (n(a.cleared) > n(b.cleared)) { if (n(out.cleared) !== n(b.cleared)) return null; out.cleared = a.cleared; }
      if (!sum(out, b, a, "credits") || !levels(out, b, a, "up")) return null;
      sum(out, b, a, "earned");
      if (n(a.day) > n(out.day)) { out.day = a.day; out.used = n(a.used); }
      else if (n(a.day) === n(out.day)) {
        var d = n(a.used) - (n(b.day) === n(a.day) ? n(b.used) : 0);
        if (d > 0 && n(out.used) + d > 2) return null;
        out.used = Math.max(0, n(out.used) + d);
      }
      if (!same(a.team, b.team)) out.team = a.team;
      return out;
    },
    login: function (s, b, a) {
      if (same(a, b)) return s;
      if (s.month === a.month && (n(s.count) >= n(a.count) || s.last === a.last)) return null;   /* ngày này đã nhận rồi */
      return copy(a);
    },
    weekly: function (s, b, a) {
      if (same(a, b) || n(a.n) < n(s.n)) return s;
      if (n(a.n) > n(s.n)) return copy(a);
      var d = n(a.used) - (n(b.n) === n(a.n) ? n(b.used) : 0);
      if (d > 0 && n(s.used) + d > 3) return null;
      return { n: a.n, used: Math.max(0, n(s.used) + d) };
    },
    boss: function (s, b, a) {
      if (same(a, b) || n(a.n) < n(s.n)) return s;
      var ok = Object.keys(a.d || {}).every(function (id) {
        var cur = n(s.n) === n(a.n) ? n((s.d || {})[id]) : 0, was = n(b.n) === n(a.n) ? n((b.d || {})[id]) : 0;
        return n(a.d[id]) === was || cur === was;
      });
      return ok ? { n: a.n, d: Object.assign({}, n(s.n) === n(a.n) ? s.d : {}, a.d) } : null;
    },
    pity: function (s, b, a) {
      var out = copy(s);
      Object.keys(a).forEach(function (k) { if (n(a[k]) !== n(b[k])) out[k] = n(a[k]) === 0 ? 0 : Math.max(0, n(out[k]) + n(a[k]) - n(b[k])); });
      return out;
    }
  };
  var TYPE = {}; Object.keys(K).forEach(function (t) { TYPE[K[t]] = t; });
  function applyOp(data, op) {
    var out = Object.assign({}, data);
    var keys = Object.keys(op.c);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], b = op.c[k][0], a = op.c[k][1];
      if (k.indexOf("fee:") === 0) {   /* phí Rank: none -> paid -> refunded | settled, mỗi bước đúng một lần */
        if (a === "paid") { if (out[k]) return null; } else if (out[k] !== "paid") return null;
        out[k] = a; continue;
      }
      var type = TYPE[k]; if (!type || a === null) continue;
      if (!MERGE[type]) { out[k] = a; continue; }   /* tên người chơi */
      var cur = J(out[k]), m = MERGE[type](cur, J(b), J(a));
      if (!m) return null;
      out[k] = JSON.stringify(m);
    }
    return out;
  }

  /* ---------- hàng đợi thao tác (được lưu lại để không mất khi tải lại trang) ---------- */
  var pending = null;
  function outbox(uid) { try { return JSON.parse(LS.getItem(BOX + uid)) || []; } catch (e) { return []; } }
  function saveBox(uid, list) { if (list.length) set(BOX + uid, JSON.stringify(list)); else del(BOX + uid); }
  function newId() { return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
  function capture(k, before, after) {
    var uid = owner(); if (!uid) return;
    var key = KEYS.indexOf(k) >= 0 ? k : k.indexOf(FEE + uid + ":") === 0 ? "fee:" + k.slice((FEE + uid + ":").length) : "";
    if (!key || before === after) return;
    /* các lần ghi trong cùng một lượt chạy đồng bộ (vd. trừ Coins + thêm vật phẩm) là MỘT thao tác nguyên tử */
    if (!pending) { pending = { uid: uid, id: newId(), c: {} }; Promise.resolve().then(commit); }
    if (!pending.c[key]) pending.c[key] = [before, after]; else pending.c[key][1] = after;
  }
  function commit() {
    var p = pending; pending = null; if (!p) return;
    var list = outbox(p.uid); list.push({ id: p.id, c: p.c }); saveBox(p.uid, list);
    status(); flush();
  }
  SP.setItem = function (k, v) {
    if (this !== LS) return rawSet.call(this, k, v);
    var before = LS.getItem(k); rawSet.call(this, k, v);
    capture(String(k), before, String(v));
  };

  /* ---------- kết nối, listener, transaction ---------- */
  var S = { uid: "", ref: null, lockRef: null, server: null, connected: false, ready: false, error: "", conflict: false, flushing: false, offset: 0, offs: [], starting: null };
  var dev = newId();
  function db() { return W.firebase.database(); }
  function TS() { return W.firebase.database.ServerValue.TIMESTAMP; }
  function limit(p) { return Promise.race([p, new Promise(function (_, no) { setTimeout(function () { no({ code: "network-timeout" }); }, 10000); })]); }
  function read(path) { return limit(db().ref(path).once("value")).then(function (s) { return s.val(); }); }
  function parseSave(v) {
    if (!v) return null;
    var data = JSON.parse(v.data);   /* lỗi JSON => ném lỗi, KHÔNG coi là tài khoản mới */
    if (!data || typeof data !== "object") throw new Error("bad-save");
    return data;
  }
  function state() {
    if (!accountMode()) return "guest";
    if (W.navigator.onLine === false || (S.ref && !S.connected)) return "offline";
    if (S.error) return "error";
    if (S.conflict || !S.ready || pending || S.flushing || (S.uid && outbox(S.uid).length)) return "syncing";
    return "synced";
  }
  function canWrite() { return !accountMode() || (S.ready && S.connected && !S.error && !S.conflict && W.navigator.onLine !== false); }
  var LABEL = { synced: ["Synced", "Đã đồng bộ", "#5dff9b"], syncing: ["Syncing", "Đang đồng bộ", "#ffd34d"], offline: ["Offline", "Mất mạng", "#aaa"], error: ["Sync Error", "Lỗi đồng bộ", "#ff6275"] };
  var badge = null;
  function flushed() { try { W.dispatchEvent(new W.Event("ga-sync-flushed")); } catch (e) {} }
  function unconfirmed() { var u = owner(); return !!u && (!!pending || outbox(u).length > 0); }
  function whenReady() {
    return new Promise(function (ok, no) {
      var t = 0, i;
      if (!accountMode() || canWrite()) return ok();
      i = setInterval(function () { if (canWrite()) { clearInterval(i); ok(); } else if (++t > 60) { clearInterval(i); no(new Error(T("Account data is not synced yet.", "Dữ liệu tài khoản chưa đồng bộ xong."))); } }, 250);
    });
  }
  function status() {
    var D = W.document; if (!D.body) return;
    var st = state();
    if (st === "guest") { if (badge) badge.hidden = true; return; }
    if (!badge) {
      badge = D.createElement("button"); badge.id = "gaSyncBadge"; badge.type = "button"; badge.setAttribute("data-noi18n", ""); badge.setAttribute("data-nv-keep", "");
      badge.style.cssText = "position:fixed;left:8px;bottom:calc(58px + env(safe-area-inset-bottom,0px));z-index:2147483150;font:700 11px/1.2 'Segoe UI',sans-serif;background:#17102ee8;border:1px solid #4b3d80;border-radius:20px;padding:4px 9px;cursor:pointer";
      badge.onclick = function () { if (state() === "error") retry(); else if (S.conflict) resolveDialog(); };
      D.body.appendChild(badge);
    }
    var l = LABEL[st], text = "● " + T(l[0], l[1]) + (st === "error" ? T(" · tap to retry", " · bấm để thử lại") : "");
    badge.hidden = !!D.querySelector("#gaBattle") && st === "synced";
    badge.style.color = l[2];
    if (badge.textContent !== text) badge.textContent = text;
    badge.title = S.error;
  }
  function toast(t) {
    var D = W.document; if (!D.body) return;
    var el = D.createElement("div"); el.setAttribute("role", "alert"); el.setAttribute("data-noi18n", ""); el.textContent = t;
    el.style.cssText = "position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483640;max-width:90vw;background:#3a1420;color:#fff;border:2px solid #ff6275;border-radius:12px;padding:10px 16px;font:700 14px system-ui";
    D.body.appendChild(el); setTimeout(function () { el.remove(); }, 4200);
  }
  function guard() {
    if (canWrite()) return true;
    toast(T("Cannot confirm with the server yet. Try again when Synced.", "Chưa xác nhận được với server. Hãy thử lại khi trạng thái là Đã đồng bộ."));
    return false;
  }
  function changed() { try { W.dispatchEvent(new W.Event("ga-sync")); } catch (e) { console.warn(e); } }
  function failed(e) { S.error = String((e && (e.code || e.message)) || e); console.warn("[sync]", S.error); status(); changed(); }

  function render() {
    if (!S.ready || !S.uid || !S.server || owner() !== S.uid) return;
    commit();
    var data = parseSave(S.server);
    outbox(S.uid).forEach(function (op) { if (!(S.server.ops && S.server.ops[op.id])) data = applyOp(data, op) || data; });
    if (materialize(S.uid, data)) changed();
  }
  function onServer(snap) {
    var v = snap.val();
    if (!v) { if (S.ready) failed({ code: "save-missing" }); return; }   /* không bao giờ ghi mặc định đè lên */
    S.server = v;
    try { render(); S.error = ""; } catch (e) { return failed(e); }
    status();
  }

  function flush() {
    if (S.flushing || !S.ready || !S.connected || !S.uid || owner() !== S.uid) return Promise.resolve();
    var uid = S.uid, op = outbox(uid)[0], ref = S.ref;
    if (!op) { status(); return Promise.resolve(); }
    S.flushing = true; status();
    var rejected = false;
    return ref.transaction(function (cur) {
      rejected = false;
      if (cur === null) return cur;
      if (cur.ops && cur.ops[op.id]) return;                      /* đã áp dụng (retry) */
      var data = applyOp(parseSave(cur), op);
      if (!data) { rejected = true; return; }
      var ops = Object.assign({}, cur.ops); ops[op.id] = Date.now();
      Object.keys(ops).sort(function (a, b) { return ops[b] - ops[a]; }).slice(200).forEach(function (k) { delete ops[k]; });
      return { v: 2, rev: n(cur.rev) + 1, data: JSON.stringify(data), ops: ops, updated: TS(), device: dev };
    }, undefined, false).then(function (r) {
      S.flushing = false;
      if (S.uid !== uid) return;
      var v = r.snapshot.val();
      if (!v) throw { code: "save-missing" };
      saveBox(uid, outbox(uid).filter(function (x) { return x.id !== op.id; }));
      S.server = v; S.error = "";
      if (rejected) toast(T("Already done on another device, or not enough balance. Latest data loaded.", "Thao tác đã được thực hiện ở thiết bị khác hoặc không đủ số dư. Đã tải dữ liệu mới nhất."));
      render(); status();
      if (!outbox(uid).length) flushed();
      return flush();
    }).catch(function (e) { S.flushing = false; failed(e); });
  }

  /* ---------- sao lưu + đối chiếu dữ liệu cũ ---------- */
  function backup(uid, data) {
    if (!Object.keys(data).length) return;
    var pre = BACK + uid + ":", list = [];
    for (var i = 0; i < LS.length; i++) if (LS.key(i).indexOf(pre) === 0) list.push(LS.key(i));
    list.sort();
    if (list.length && J(LS.getItem(list[list.length - 1])).data === JSON.stringify(data)) return;
    set(pre + Date.now(), JSON.stringify({ at: Date.now(), data: JSON.stringify(data) }));
    list.slice(1, -1).forEach(del);   /* giữ bản đầu tiên + 2 bản mới nhất */
  }
  function backups(uid) {
    var pre = BACK + uid + ":", list = [];
    for (var i = 0; i < LS.length; i++) if (LS.key(i).indexOf(pre) === 0) list.push(LS.key(i));
    return list.sort().map(function (k) { var v = J(LS.getItem(k)); return { at: v.at, data: J(v.data) }; });
  }
  function summary(d) {
    var p = J(d[K.pve]), r = J(d[K.rank]), s = J(d[K.shop]), a = J(d[K.adv]), l = J(d[K.login]);
    function total(o) { return Object.keys(o || {}).reduce(function (t, k) { return t + n(o[k]); }, 0); }
    return [
      ["Arena Coins", n(p.coins)], [T("PvE wins", "Trận PvE thắng"), n(p.victories)],
      ["Rank RP", n(r.rp)], [T("Ranked W/L/D", "Rank Thắng/Thua/Hòa"), n(r.wins) + "/" + n(r.losses) + "/" + n(r.draws)],
      [T("Cosmetics owned", "Cosmetic đã mua"), (s.own || []).length], [T("Challenge upgrade levels", "Cấp nâng cấp Challenge"), total(s.up)],
      [T("Adventure level", "Ải Adventure"), n(a.cleared)], ["Upgrade Credits", n(a.credits)], [T("Adventure upgrades", "Cấp nâng cấp Adventure"), total(a.up)],
      [T("Daily login days", "Ngày điểm danh"), l.month ? l.month + ": " + n(l.count) : "0"]
    ];
  }
  function meaningful(d) { return summary(d).some(function (x) { return String(x[1]) !== "0" && x[1] !== "0/0/0"; }); }
  /* Khác nhau ở những mục server đang có; mục server chưa từng lưu (bản cũ không đồng bộ Shop/Adventure) lấy từ máy. */
  function differs(server, local) {
    var a = summary(server), b = summary(Object.assign({}, server, local));
    return a.some(function (x, i) { return String(x[1]) !== String(b[i][1]); }) && meaningful(local);
  }
  /* Lấy "win" làm chính; chỉ hợp nhất những thứ an toàn (sở hữu, cờ đã nhận) - không bao giờ cộng tiền hai bản. */
  function union(win, other) {
    var out = Object.assign({}, other, win);
    function both(key, fn) { if (win[key] === undefined || other[key] === undefined) return; var w = J(win[key]); fn(w, J(other[key])); out[key] = JSON.stringify(w); }
    both(K.shop, function (w, o) {
      w.own = (w.own || []).concat((o.own || []).filter(function (i) { return (w.own || []).indexOf(i) < 0; }));
      Object.keys(o.up || {}).forEach(function (k) { (w.up || (w.up = {}))[k] = Math.max(n(w.up[k]), n(o.up[k])); });
      if (!w.img && o.img) w.img = o.img;
    });
    both(K.pve, function (w, o) {
      ["daily", "weekly"].forEach(function (k) { if (o.claim && n(o.claim[k])) (w.claim || (w.claim = {}))[k] = Math.max(n(w.claim[k]), n(o.claim[k])); });
      Object.keys(o.enc || {}).forEach(function (id) { var x = o.enc[id], r = (w.enc || (w.enc = {}))[id]; if (!r) return; r.firstClear = r.firstClear || x.firstClear; r.stars = Math.max(n(r.stars), n(x.stars)); });
    });
    Object.keys(other).forEach(function (k) { if (k.indexOf("fee:") === 0 && other[k] !== "paid") out[k] = other[k]; });
    return out;
  }
  function createSave(data) {
    return limit(S.ref.transaction(function (cur) { return cur ? undefined : { v: 2, rev: 1, data: JSON.stringify(data), updated: TS(), device: dev }; }, undefined, false));
  }
  function adopt(uid, data) {
    var m = meta(); m.on = true; m.owner = uid; delete m.last; delete m.rev; set(META, JSON.stringify(m));
    materialize(uid, data);
    set(FLAG + uid, "1");
    S.conflict = false; S.ready = true;
  }
  function attach() {
    var fn = function (s) { onServer(s); };
    S.ref.on("value", fn, failed);
    var ref = S.ref; S.offs.push(function () { ref.off("value", fn); });
  }
  var choose = null;
  function reconcile(uid) {
    var m = meta(), mine = !m.owner || m.owner === uid;
    var local = mine ? localMap(uid) : {};
    return read("gachaUsers/" + uid + "/save").then(function (v) {
      if (S.uid !== uid) return;
      if (v && LS.getItem(FLAG + uid) && m.owner === uid) {   /* máy đã đối chiếu: server luôn thắng + phát lại thao tác đang chờ */
        S.server = v; S.ready = true; render(); attach(); return flush();
      }
      var legacy = v ? Promise.resolve(null) : read("gachaAccounts/" + uid);
      return legacy.then(function (old) {
        if (S.uid !== uid) return;
        var server = v ? parseSave(v) : old ? parseSave(old) : null;   /* dữ liệu hỏng => ném lỗi */
        if (server) delete server["GachaArena:Ranked:p5q"], delete server["GachaArena:Ranked:resume"];
        if (!m.owner && mine) set(GUEST, JSON.stringify(local));       /* giữ save khách cho lúc đăng xuất */
        if (mine) backup(uid, local);
        var cached = !!LS.getItem(FLAG + uid);                          /* đăng nhập lại: dữ liệu khách không được đè tài khoản */
        var finish = function (data, rev) {
          var write = v
            ? (same(data, parseSave(v)) ? Promise.resolve(null) : replace(data, rev))
            : createSave(data);
          return write.then(function (r) {
            if (r && !r.committed) { S.conflict = false; S.starting = null; return restart(); }   /* server vừa đổi: tải lại và so sánh lại */
            return read("gachaUsers/" + uid + "/save").then(function (now) {
              if (S.uid !== uid || !now) throw { code: "save-missing" };
              S.server = now; adopt(uid, parseSave(now)); attach(); changed(); status(); return flush();
            });
          });
        };
        if (!server) return finish(mine ? local : {}, 0);              /* server xác nhận chưa có gì */
        if (!mine || (cached && !m.owner)) return finish(server, v && v.rev);
        if (!differs(server, local)) return finish(union(server, local), v && v.rev);
        S.conflict = true; status();
        choose = { uid: uid, server: server, local: local, at: (v || old || {}).updated, localAt: n(m.localAt),
          done: function (useLocal) {
            choose = null; var now = localMap(uid); backup(uid, now);   /* gồm cả phần chơi thêm khi "Để sau" */
            return finish(useLocal ? union(now, server) : union(server, now), v && v.rev).catch(failed); } };
        resolveDialog();
      });
    });
  }
  /* ghi đè có kiểm tra revision: nếu server đã đổi thì hủy */
  function replace(data, rev) {
    return limit(S.ref.transaction(function (cur) {
      if (cur === null) return cur;
      if (n(cur.rev) !== n(rev)) return;
      return { v: 2, rev: n(rev) + 1, data: JSON.stringify(data), ops: cur.ops || null, updated: TS(), device: dev };
    }, undefined, false));
  }
  function resolveDialog() {
    var c = choose, D = W.document; if (!c || !D.body) return;
    var old = D.getElementById("gaSyncDlg"); if (old) old.remove();
    var box = D.createElement("div"); box.id = "gaSyncDlg"; box.setAttribute("role", "dialog"); box.setAttribute("data-noi18n", ""); box.setAttribute("data-nv-keep", "");
    box.style.cssText = "position:fixed;inset:0;z-index:2147483630;overflow:auto;background:#0b0818;color:#f4effc;font:14px/1.5 'Segoe UI',sans-serif;padding:16px";
    var w = D.createElement("div"); w.style.cssText = "max-width:520px;margin:auto"; box.appendChild(w);
    function el(tag, parent, text, css) { var e = D.createElement(tag); if (text != null) e.textContent = text; if (css) e.style.cssText = css; parent.appendChild(e); return e; }
    el("h2", w, T("Two different saves found", "Phát hiện hai bản lưu khác nhau"));
    el("p", w, T("Choose which one is the official account save. Coins are never added together. Owned cosmetics from both are kept. A backup of this device stays on this device.",
      "Hãy chọn bản chính thức của tài khoản. Coins không bị cộng dồn. Cosmetic đã mua ở cả hai bản đều được giữ. Bản sao lưu của thiết bị này vẫn nằm trên máy."));
    var tb = el("table", w, null, "width:100%;border-collapse:collapse;text-align:center");
    function row(cells, hi) { var tr = el("tr", tb, null, hi ? "background:#ffd34d26" : ""); cells.forEach(function (x, i) { el(i ? "td" : "th", tr, String(x), "border:1px solid #4b3d80;padding:4px 6px"); }); }
    function when(t) { return t ? new Date(t).toLocaleString() : T("unknown", "không rõ"); }
    row(["", "Firebase", T("This device", "Thiết bị này")]);
    row([T("Last updated", "Cập nhật lúc"), when(c.at), when(c.localAt)]);
    var a = summary(c.server), b = summary(Object.assign({}, c.server, c.local));
    a.forEach(function (x, i) { row([x[0], x[1], b[i][1]], String(x[1]) !== String(b[i][1])); });
    var btn = "display:block;width:100%;margin-top:10px;min-height:46px;border-radius:10px;border:2px solid #ffd34d;background:#2a1c4d;color:#fff;font:700 14px system-ui;cursor:pointer";
    var armed = "";
    function pick(label, useLocal) {
      var x = el("button", w, label, btn); x.type = "button"; x.setAttribute("data-pick", useLocal ? "local" : "server");
      x.onclick = function () {
        if (armed !== label) { armed = label; [].forEach.call(w.querySelectorAll("[data-pick]"), function (y) { y.textContent = y.dataset.label; }); x.textContent = T("Tap again to confirm: ", "Bấm lần nữa để xác nhận: ") + label; return; }
        if (!S.connected) return toast(T("You are offline.", "Bạn đang mất mạng."));
        box.remove(); c.done(useLocal);
      };
      x.dataset.label = label;
    }
    pick(T("Use the Firebase save", "Dùng bản trên Firebase"), false);
    pick(T("Use this device's save", "Dùng bản trên thiết bị này"), true);
    var dl = el("button", w, T("Download both saves (backup file)", "Tải file sao lưu cả hai bản"), btn); dl.type = "button";
    dl.onclick = function () {
      var a2 = D.createElement("a"); a2.href = W.URL.createObjectURL(new W.Blob([JSON.stringify({ firebase: c.server, device: c.local })], { type: "application/json" }));
      a2.download = "gacha-backup.json"; a2.click();
    };
    var later = el("button", w, T("Decide later (spending stays locked)", "Để sau (tạm khóa tiêu Coins / nhận thưởng)"), btn); later.type = "button"; later.onclick = function () { box.remove(); };
    D.body.appendChild(box);
  }
  /* Khôi phục từ bản sao lưu nằm trên CHÍNH thiết bị này */
  function restore() {
    var uid = S.uid, list = uid ? backups(uid) : [];
    if (!list.length) return toast(T("No backup on this device.", "Thiết bị này không có bản sao lưu."));
    if (!guard()) return;
    var b = list[0], cur = parseSave(S.server), rev = S.server.rev;
    choose = { uid: uid, server: cur, local: b.data, at: S.server.updated, localAt: b.at, done: function (useLocal) {
      choose = null; if (!useLocal) return Promise.resolve();
      backup(uid, cur);
      return replace(union(b.data, cur), rev).then(function (r) { if (!r.committed) toast(T("Data changed meanwhile. Try again.", "Dữ liệu vừa thay đổi. Hãy thử lại.")); }).catch(failed);
    } };
    resolveDialog();
  }

  /* ---------- khóa Rank: một tài khoản chỉ một trận tại một thời điểm ---------- */
  var LOCK_TTL = 45000, held = false, beat = 0;
  function takeLock() {
    var ref = S.lockRef, now = Date.now() + S.offset;
    return limit(ref.transaction(function (c) { return c && c.dev !== dev && now - c.ts < LOCK_TTL ? undefined : { dev: dev, ts: now }; }, undefined, false))
      .then(function (r) { return r.committed; });
  }
  function release() {
    clearInterval(beat); beat = 0;
    if (!held || !S.lockRef) return Promise.resolve();
    held = false; var ref = S.lockRef;
    ref.onDisconnect().cancel();
    return ref.transaction(function (c) { return c === null ? c : c.dev === dev ? null : undefined; }, undefined, false).catch(function () {});
  }
  function rankLock() {
    if (!accountMode()) return Promise.resolve(true);
    if (!guard()) return Promise.resolve(false);
    return takeLock().then(function (ok) {
      if (!ok) { toast(T("This account is already in a Ranked match on another device.", "Tài khoản này đang ở trong trận Rank trên thiết bị khác.")); return false; }
      held = true; S.lockRef.onDisconnect().remove();
      clearInterval(beat);
      var idle = 0;
      beat = setInterval(function () {
        if (W.gaRankBusy && !W.gaRankBusy()) { if (++idle >= 2) release(); return; }
        idle = 0;
        if (!S.connected) return;
        takeLock().then(function (still) { if (!still) { held = false; clearInterval(beat); if (W.gaRankYield) W.gaRankYield(); toast(T("Ranked continues on another device.", "Trận Rank đã được tiếp tục trên thiết bị khác.")); } }, function () {});
      }, 5000);
      return true;
    }, function (e) { failed(e); return false; });
  }

  /* ---------- vòng đời ---------- */
  function stop() {
    release();
    S.offs.splice(0).forEach(function (f) { f(); });
    S.uid = ""; S.ref = S.lockRef = S.server = null; S.ready = false; S.error = ""; S.conflict = false; S.flushing = false; S.starting = null; choose = null;
    var d = W.document.getElementById("gaSyncDlg"); if (d) d.remove();
    status();
  }
  function start(user) {
    if (!user || user.isAnonymous) return Promise.resolve();
    if (S.uid === user.uid && S.starting) return S.starting;
    if (S.uid) stop();
    var uid = S.uid = user.uid;
    S.ref = db().ref("gachaUsers/" + uid + "/save"); S.lockRef = db().ref("gachaUsers/" + uid + "/lock");
    var info = db().ref(".info/connected"), off = db().ref(".info/serverTimeOffset");
    var onNet = function (s) { S.connected = !!s.val(); status(); if (S.connected) { if (S.ready) flush(); else if (S.error) retry(); } };
    var onOff = function (s) { S.offset = s.val() || 0; };
    info.on("value", onNet); off.on("value", onOff);
    S.offs.push(function () { info.off("value", onNet); off.off("value", onOff); });
    var timer = setInterval(function () { status(); if (S.ready && !S.flushing && S.connected && outbox(uid).length) { S.error = ""; flush(); } }, 3000);
    S.offs.push(function () { clearInterval(timer); });
    status();
    return (S.starting = reconcile(uid).catch(failed));
  }
  function retry() {
    var u = W.firebase && W.firebase.auth().currentUser;
    if (!u || u.isAnonymous) return Promise.resolve();
    stop(); return start(u);
  }
  var restarts = 0;
  function restart() { return ++restarts > 5 ? Promise.resolve(failed({ code: "busy" })) : retry(); }
  /* Đổi người đăng nhập (kể cả từ tab khác): hủy listener, không để dữ liệu tài khoản cũ lọt sang. */
  function authChanged(user) {
    var m = meta();
    if (user && !user.isAnonymous) {
      if (m.owner && m.owner !== user.uid) { stop(); backup(m.owner, localMap(m.owner)); leaveCache(m.owner); set(META, JSON.stringify({ on: true })); W.location.reload(); return Promise.resolve(); }
      m.on = true; set(META, JSON.stringify(m)); return start(user);
    }
    if (S.uid || m.owner) { stop(); if (m.owner) { backup(m.owner, localMap(m.owner)); leaveCache(m.owner); } W.location.reload(); }
    else if (m.on) { del(META); status(); }
  }
  function leaveCache(uid) {
    materialize(uid, J(LS.getItem(GUEST)));
    del(GUEST); del(META);
  }
  function logout() {
    commit();
    return flush().then(function () {
      if (S.uid && (outbox(S.uid).length || S.flushing)) throw { code: "network-unsaved" };
      var uid = meta().owner; if (uid) backup(uid, localMap(uid));
      stop();
      if (uid) leaveCache(uid); else del(META);
      return W.firebase.auth().signOut().then(function () { W.location.reload(); });
    });
  }

  W.addEventListener("online", function () { status(); if (S.ready) flush(); });
  W.addEventListener("offline", status);
  W.addEventListener("pagehide", function () { commit(); var uid = meta().owner; if (uid) { var m = meta(); m.localAt = Date.now(); set(META, JSON.stringify(m)); } });
  /* tab khác trên cùng máy ghi thêm thao tác / đăng xuất */
  W.addEventListener("storage", function (e) { if (e.key === BOX + S.uid) flush(); else if (e.key && KEYS.indexOf(e.key) >= 0) changed(); });

  W.GASync = { authChanged: authChanged, logout: logout, retry: retry, state: state, canWrite: canWrite, guard: guard, accountMode: accountMode,
    rankLock: rankLock, whenReady: whenReady, unconfirmed: unconfirmed, hasConflict: function () { return !!S.conflict; }, rankRelease: release, restore: restore, resolve: resolveDialog, hasBackup: function () { return !!S.uid && backups(S.uid).length > 0; },
    label: function () { var l = LABEL[state()]; return l ? T(l[0], l[1]) : ""; }, error: function () { return S.error; }, _apply: applyOp };
})(window);
