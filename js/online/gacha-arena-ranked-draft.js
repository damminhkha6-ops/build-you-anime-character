
(function (root) {
  "use strict";
  var base = root.GachaArena, R = base && base.Ranked;
  if (!R) return;
  var DB = base.CharacterDB, GRACE = 60000, cur = null;
  var BAN = [0, 1, 4, 5]; /* same order as local Ranked: even step = A, odd step = B */
  function limit(i) { return BAN.indexOf(i) >= 0 ? 20000 : 30000; }
  function free(d) { return DB.getAll().map(function (c) { return c.id; }).filter(function (id) { var u = d.log || {}; return !Object.keys(u).some(function (k) { return u[k] === id; }); }).sort(); }
  /* Timeout choice depends only on match and step, so every client gets the same one. */
  function autoId(d, mid) { var h = 0, f = free(d), k = mid + ":" + d.step, i; for (i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) >>> 0; return f[h % f.length]; }
  function apply(d, who, id, step, t, mid, stamp) {
    if (!d || d.status !== "drafting" || d.step !== step) return;
    if (id === null) { if (t < d.turnAt + limit(step)) return; id = autoId(d, mid); }
    else if (who !== (step % 2 ? d.b : d.a) || t >= d.turnAt + limit(step)) return;
    if (free(d).indexOf(id) < 0) return;
    d.log = d.log || {}; d.log["s" + step] = id; d.step++; d.turnAt = stamp;
    if (d.step === 12) { d.status = "ready"; d.phase = "READY_FOR_BATTLE"; d.teams = { a: [2, 6, 8, 10].map(function (i) { return d.log["s" + i]; }), b: [3, 7, 9, 11].map(function (i) { return d.log["s" + i]; }) }; }
    return d;
  }
  function T(en, vi) { var l; try { l = root.localStorage.getItem("ayc_lang"); } catch (e) {} return l === "en" ? en : vi; }
  function tx(c, fn) { return c.node.transaction(function (d) { return d === null ? null : fn(d); }, undefined, false).catch(function (e) { c.error = e.message; render(c); }); }
  function act(c, id) { var step = c.d.step; tx(c, function (d) { return apply(d, c.api.uid, id, step, c.api.now(), c.x.id, root.firebase.database.ServerValue.TIMESTAMP); }); }

  function enter(x, api) {
    if (cur && cur.x === x) return render(cur);
    var c = cur = { x: x, api: api, node: api.ref("drafts/" + x.id), d: null, shown: 0 }, m = x.match, me = api.uid;
    var mine = c.node.child("online/" + me), info = root.firebase.database().ref(".info/connected"), stamp = root.firebase.database.ServerValue.TIMESTAMP;
    function fail(e) { c.error = e.message; render(c); }
    c.node.transaction(function (d) { return d || { a: m.a.uid, b: m.b.uid, step: 0, turnAt: 0, status: "waiting" }; }, undefined, false).then(function () {
      if (x !== api.current && cur !== c) return;
      var onValue = c.node.on("value", function (v) { c.d = v.val(); render(c); }, fail);
      var onNet = info.on("value", function (v) {
        if (!v.val()) return;
        /* Both players gone past the grace period: void, nobody is punished. */
        c.node.once("value").then(function (s) {
          var o = (s.val() || {}).online || {}, old = function (u) { return typeof o[u] === "number" && api.now() - o[u] >= GRACE; };
          if (old(m.a.uid) && old(m.b.uid)) return tx(c, function (d) { if (d.status === "waiting" || d.status === "drafting") { d.status = "void"; return d; } });
        }).then(function () {
          return mine.onDisconnect().set(stamp).then(function () { mine.set(true); c.node.child("paid/" + me).set(true); });
        }).catch(fail);
      });
      var timer = setInterval(function () { tick(c); }, 500);
      x.off.push(function () { clearInterval(timer); c.node.off("value", onValue); info.off("value", onNet); mine.set(stamp).catch(function () {}); if (cur === c) cur = null; });
    }).catch(fail);
    render(c);
  }
  function tick(c) {
    var d = c.d; if (!d || cur !== c) return;
    var t = c.api.now(), other = d.a === c.api.uid ? d.b : d.a, gone = (d.online || {})[other];
    if (d.status === "waiting" && d.paid && d.paid[d.a] && d.paid[d.b]) return tx(c, function (v) { if (v.status === "waiting") { v.status = "drafting"; v.turnAt = root.firebase.database.ServerValue.TIMESTAMP; return v; } });
    if ((d.status === "waiting" || d.status === "drafting") && typeof gone === "number" && t - gone >= GRACE && (d.online || {})[c.api.uid] === true)
      return tx(c, function (v) { if ((v.status === "waiting" || v.status === "drafting") && typeof (v.online || {})[other] === "number") { v.status = "abandoned"; v.loser = other; return v; } });
    if (d.status !== "drafting") return;
    if (c.clock) c.clock.textContent = Math.max(0, Math.ceil((d.turnAt + limit(d.step) - t) / 1000)) + "s";
    if (c.net) c.net.textContent = typeof gone === "number" ? T("Opponent disconnected: ", "Đối thủ mất kết nối: ") + Math.max(0, Math.ceil((gone + GRACE - t) / 1000)) + "s" : "";
    if (t >= d.turnAt + limit(d.step) + 300) act(c, null);
  }
  function el(tag, cls, parent, text) { var n = document.createElement(tag); n.className = cls || ""; if (text != null) n.textContent = text; if (tag === "button") n.type = "button"; parent.appendChild(n); return n; }
  function card(parent, id, cls, tag) { var n = el(tag || "div", "bp-card " + cls, parent); if (id) { if (base.Images) base.Images.mount(el("span", "", n), id, "portrait"); el("span", "", n, DB.get(id).name); } return n; }
  function render(c) {
    if (cur !== c) return;
    var d = c.d, m = c.x.match, me = c.api.uid;
    if (d && d.status === "ready" && R.battle) return R.battle.enter(c.x, c.api);
    var w = R.shell();
    el("button", "", w, T("Back", "Quay lại")).onclick = c.api.leave;
    if (c.error) el("p", "", w, T("Firebase error (check Rules): ", "Lỗi Firebase (kiểm tra Rules): ") + c.error);
    if (!d) return el("p", "bp-top", w, T("WAITING…", "ĐANG CHỜ…"));
    var over = d.status === "abandoned" || d.status === "void";
    if (over) {
      if (d.loser !== me && c.api.ledger(c.x.id) === "paid") { c.api.ledger(c.x.id, "refunded"); base.PvE.adjust(500); }
      c.api.ref("players/" + me + "/activeMatch").transaction(function (v) { return v === c.x.id ? null : v; });
      return el("p", "bp-top", w, d.status === "void" ? T("Draft voided. Entry refunded.", "Trận bị hủy. Đã hoàn phí.") : d.loser === me ? T("You abandoned the match. Forfeit.", "Bạn đã bỏ trận. Xử thua.") : T("Opponent abandoned. Your entry is refunded.", "Đối thủ bỏ trận. Bạn được hoàn phí."));
    }
    if (window.gaCosVs) window.gaCosVs(w, [d.a, d.b]);
    var turn = d.step % 2 ? d.b : d.a, ban = BAN.indexOf(d.step) >= 0, ready = d.status === "ready", live = d.status === "drafting";
    el("p", "bp-top", w, ready ? T("COMPLETED · VS · READY_FOR_BATTLE", "HOÀN TẤT · VS · SẴN SÀNG CHIẾN ĐẤU") : !live ? T("WAITING for both players", "ĐANG CHỜ cả hai người chơi") : (ban ? "BAN" : "PICK") + " · " + (turn === me ? T("YOUR TURN", "LƯỢT CỦA BẠN") : T("WAITING for opponent", "ĐANG CHỜ đối thủ")));
    c.clock = live ? el("div", "bp-top bp-clock", w) : null; c.net = el("p", "bp-top", w);
    var log = d.log || {}, fresh = d.step > c.shown ? log["s" + (d.step - 1)] : null; c.shown = d.step;
    [["a", "A", [2, 6, 8, 10]], ["b", "B", [3, 7, 9, 11]]].forEach(function (t) {
      el("b", "", w, m[t[0]].name + (m[t[0]].uid === me ? T(" (you)", " (bạn)") : ""));
      var row = el("div", "bp-slots", w);
      t[2].forEach(function (i) { var id = log["s" + i]; card(row, id, t[1] + (id && id === fresh ? " bp-new" : "")); });
    });
    var grid = el("div", "rk-roster", w), used = {};
    Object.keys(log).forEach(function (k) { var i = +k.slice(1); used[log[k]] = BAN.indexOf(i) >= 0 ? "X" : i % 2 ? "B" : "A"; });
    DB.getAll().forEach(function (ch) {
      var b = card(grid, ch.id, (used[ch.id] || "") + (ch.id === fresh ? " bp-new" : ""), "button");
      b.disabled = !live || turn !== me || !!used[ch.id]; b.onclick = function () { act(c, ch.id); };
    });
    if (base.SkillInfo) base.SkillInfo.bar(w, w.parentNode);
    tick(c);
  }
  R.draft = { enter: enter, apply: apply, autoId: autoId };
})(window);
