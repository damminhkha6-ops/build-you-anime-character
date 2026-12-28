
/* PHASE 5: profile, history, leaderboard, result screen. Client-side only, NOT server-authoritative. */
(function (root) {
  "use strict";
  var base = root.GachaArena, R = base && base.Ranked;
  if (!R) return;
  var doc = root.document, FEE = 500, QK = "GachaArena:Ranked:p5q";
  var TIERS = "Bronze Silver Gold Platinum Diamond Master Grandmaster Challenger".split(" ");
  var COL = "#c9824a #c7d0dc #ffd34d #4fe0c0 #6ab8ff #c07bff #ff5a7a #fff2a8".split(" ");
  function T(en, vi) { var l; try { l = root.localStorage.getItem("ayc_lang"); } catch (e) {} return l === "en" ? en : vi; }
  function get(k) { try { return JSON.parse(root.localStorage.getItem(k)); } catch (e) { return null; } }
  function put(k, v) { try { root.localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function el(tag, parent, text, cls, fn) { var n = doc.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; if (fn) { n.type = "button"; n.onclick = fn; } parent.appendChild(n); return n; }
  function tix(rp) { return Math.min(7, Math.floor(rp / 400)); }
  function label(rp) { return R.tier({ rp: rp }); }
  function icon(p, rp, cls) { var n = el("span", p, TIERS[tix(rp)].slice(0, rp >= 2400 && rp < 2800 ? 2 : 1), "p5-icon " + (cls || "")); n.style.setProperty("--c", COL[tix(rp)]); return n; }
  /* Next step: each division is 100 RP below Master, then 400 RP per tier. */
  function step(rp) { if (rp >= 2800) return null; var s = rp < 2000 ? 100 : 400, lo = Math.floor(rp / s) * s; return { lo: lo, hi: lo + s }; }
  function bar(parent, from, to) {
    var s = step(to), i = el("i", el("div", parent, null, "p5-bar"));
    var pct = function (v) { return s ? Math.max(0, Math.min(100, (v - s.lo) / (s.hi - s.lo) * 100)) + "%" : "100%"; };
    i.style.width = pct(from); setTimeout(function () { i.style.width = pct(to); }, 80);
    el("small", parent, s ? to + " / " + s.hi + " RP · " + T("need ", "còn ") + (s.hi - to) : to + " RP · MAX");
  }
  function sdk() { return root.AycFirebase.ensure().then(function () { return { db: root.firebase.database(), uid: root.firebase.auth().currentUser.uid }; }); }
  function myName() { try { return (root.localStorage.getItem("GachaArena:Ranked:name") || "Player").slice(0, 16); } catch (e) { return "Player"; } }
  function rate(w, n) { return (n ? Math.round(100 * w / n) : 0) + "%"; }
  function publish(c) {
    var p = R.profile(), n = p.wins + p.losses + p.draws;
    if (!n) return Promise.resolve();
    return c.db.ref("gachaRanked/leaderboard/" + c.uid).set({ name: myName(), rp: p.rp, wins: p.wins, games: n, at: root.firebase.database.ServerValue.TIMESTAMP });
  }
  /* One transaction on the player's own node: a match ID already stored is never counted again (tabs, reloads, retries). */
  function flush() {
    return sdk().then(function (c) {
      var q = get(QK) || {};
      return Promise.all(Object.keys(q).filter(function (k) { return q[k].uid === c.uid; }).map(function (k) {
        var e = q[k], id = e.id;
        return c.db.ref("gachaRanked/p5/" + c.uid).transaction(function (v) {
          v = v || {}; var h = v.h || {};
          if (h[id]) return;
          h[id] = e.rec;
          v.best = Math.max(v.best || 0, e.streak); v.peak = Math.max(v.peak || 0, e.peak);
          v.coins = (v.coins || 0) + (e.rec.o === "win" ? e.rec.coins : 0);
          Object.keys(h).sort(function (a, b) { return h[b].at - h[a].at; }).slice(30).forEach(function (old) { delete h[old]; });
          v.h = h; return v;
        }, undefined, false).then(function () { var now = get(QK) || {}; delete now[k]; put(QK, now); });
      })).then(function () { return publish(c); }).then(function () { return c; });
    });
  }

  var box;
  function close() { if (box) box.remove(); box = null; }
  function panel(title) {
    close();
    box = el("div", doc.body); box.id = "gaP5"; box.setAttribute("data-noi18n", ""); box.setAttribute("data-nv-keep", ""); box.setAttribute("role", "dialog");
    var w = el("div", box, null, "p5-wrap"); el("h2", w, title); return w;
  }
  var NAMES = { win: ["Victory", "Chiến thắng"], loss: ["Defeat", "Thất bại"], draw: ["Draw", "Hòa"], surrender: ["Surrender", "Đầu hàng"], void: ["Voided", "Trận bị hủy"] };
  function word(o) { return T(NAMES[o][0], NAMES[o][1]); }
  function signed(n) { return (n > 0 ? "+" : "") + n; }
  function team(parent, title, ids) { el("p", parent, title + ": " + (ids || []).map(function (id) { var c = base.CharacterDB.get(id); return c ? c.name : id; }).join(" · ")); }
  function details(w, r) {
    el("p", w, "RP " + r.before + " → " + r.after + " (" + signed(r.after - r.before) + ")", r.after < r.before ? "down" : "up");
    el("p", w, "Arena Coins: " + T("received ", "nhận ") + r.coins + " · " + T("net ", "ròng ") + signed(r.coins - FEE));
    team(w, T("Your team", "Đội bạn"), r.mine); team(w, T("Opponent", "Đối thủ"), r.theirs);
    el("small", w, T("Duration ", "Thời lượng ") + Math.floor(r.dur / 60) + "m " + r.dur % 60 + "s · " + new Date(r.at).toLocaleString() + " · ID " + r.id);
  }

  function result(r) {
    var w = panel(word(r.o)); box.classList.add("p5-" + r.o);
    var a = tix(r.before), b = tix(r.after), moved = label(r.before) !== label(r.after), up = r.after > r.before;
    if (moved) el("h3", w, up ? T("RANK PROMOTION", "THĂNG HẠNG") : T("RANK DEMOTION", "TỤT HẠNG"), up ? "up" : "down");
    var big = icon(w, r.after, "big " + (moved && up ? "promo" : moved ? "demo" : ""));
    if (moved && up) for (var i = 0; i < 12; i++) { var s = el("b", big, null, "p5-spark"); s.style.setProperty("--a", i * 30 + "deg"); }
    el("p", w, moved || a !== b ? label(r.before) + " → " + label(r.after) : label(r.after));
    bar(w, r.before, r.after);
    details(w, r);
    var go = function (next) { close(); if (R.battle && R.battle.done) R.battle.done(); if (next) next(); };
    el("button", w, T("Back to Ranked", "Về Ranked"), null, function () { go(); });
    el("button", w, T("Match History", "Lịch sử đấu"), null, history);
    el("button", w, T("Find Next Match", "Tìm trận tiếp"), null, function () {
      if (base.PvE.progress().coins < FEE) return;
      go(function () { R.online.open(); R.online.find(); });
    }).disabled = base.PvE.progress().coins < FEE;
    if (base.PvE.progress().coins < FEE) el("p", w, T("You need 500 Arena Coins.", "Bạn cần 500 Arena Coins."));
  }

  function record(b, info, res) {
    var d = b.data, o = info.o, p = R.profile(), foe = b.side === "A" ? b.m.b : b.m.a, at = res.at || b.api.now();
    if (!info.paid && !info.coins) return;
    if (o === "loss" && res.type === "surrender") o = "surrender";
    var rec = { id: b.id, at: at, o: o, foe: foe.name, foeRp: foe.rp, mine: b.side === "A" ? d.ta : d.tb, theirs: b.side === "A" ? d.tb : d.ta,
      before: Math.max(0, p.rp - info.delta), after: p.rp, coins: info.coins, dur: Math.max(0, Math.round((at - d.at) / 1000)) };
    var k = b.api.uid + ":" + b.id, seen = "GachaArena:Ranked:p5seen:" + k;
    if (get(seen)) return;
    put(seen, 1);
    var q = get(QK) || {}; q[k] = { uid: b.api.uid, id: b.id, rec: rec, streak: p.streak, peak: p.peak }; put(QK, q);
    result(rec);
    flush().catch(function () {}); /* stays queued and is retried the next time a panel opens */
  }

  function load(title, fn) {
    var w = panel(title); el("button", w, T("Back", "Quay lại"), null, close);
    var body = el("div", w), me = box;
    var run = function () {
      body.textContent = T("Loading…", "Đang tải…");
      flush().then(function (c) { return fn(c, function () { body.textContent = ""; return box === me ? body : doc.createElement("div"); }); })
        .catch(function (e) { body.textContent = T("Could not load: ", "Không tải được: ") + e.message; el("button", body, T("Retry", "Thử lại"), null, run); });
    };
    run(); return { run: run, w: w };
  }
  function history() {
    load(T("Match History", "Lịch sử đấu"), function (c, clear) {
      return c.db.ref("gachaRanked/p5/" + c.uid + "/h").once("value").then(function (v) {
        var h = v.val() || {}, body = clear(), ids = Object.keys(h).sort(function (a, b) { return h[b].at - h[a].at; }).slice(0, 30);
        if (!ids.length) el("p", body, T("No Ranked matches yet.", "Chưa có trận Ranked nào."));
        ids.forEach(function (id) {
          var r = h[id], d = el("details", body, null, "p5-" + r.o);
          var s = el("summary", d, word(r.o) + " · " + r.foe + " (" + label(r.foeRp) + ") · ");
          el("span", s, signed(r.after - r.before) + " RP", r.after < r.before ? "down" : "up");
          details(d, r);
        });
      });
    });
  }
  function leaderboard() {
    var x = load(T("Leaderboard · Top 100", "Bảng xếp hạng · Top 100"), function (c, clear) {
      var ref = c.db.ref("gachaRanked/leaderboard"), rp = R.profile().rp;
      var rows = function (snap) { var v = snap.val() || {}; return Object.keys(v).map(function (k) { var o = v[k]; o.uid = k; return o; })
        .sort(function (a, b) { return b.rp - a.rp || b.wins - a.wins || (a.uid < b.uid ? -1 : 1); }); };
      return ref.orderByChild("rp").limitToLast(100).once("value").then(function (snap) {
        var top = rows(snap), mine = top.map(function (o) { return o.uid; }).indexOf(c.uid);
        var draw = function (body, o, pos) {
          var d = el("div", body, null, "p5-row top" + pos + (o.uid === c.uid ? " me" : ""));
          el("b", d, "#" + pos); icon(d, o.rp); el("span", d, o.name).setAttribute("data-gfu", o.uid); root.GFont && root.GFont.scan(d);
          el("small", d, label(o.rp) + " · " + o.rp + " RP · " + rate(o.wins, o.games) + " · " + o.games + T(" games", " trận"));
        };
        var show = function (pos, self) {
          var body = clear();
          if (!top.length) el("p", body, T("No ranked players yet.", "Chưa có người chơi xếp hạng."));
          top.forEach(function (o, i) { draw(body, o, i + 1); });
          el("h3", body, T("Your position", "Vị trí của bạn"));
          if (self) draw(body, self, pos); else el("p", body, T("Play a match to be ranked.", "Hãy đấu một trận để được xếp hạng."));
        };
        if (mine >= 0) return show(mine + 1, top[mine]);
        return ref.child(c.uid).once("value").then(function (me) {
          if (!me.val()) return show(0, null);
          /* reads only the players at or above your RP */
          return ref.orderByChild("rp").startAt(me.val().rp).once("value").then(function (s) {
            var all = rows(s), i = all.map(function (o) { return o.uid; }).indexOf(c.uid);
            show(i + 1, all[i]);
          });
        });
      });
    });
    el("button", x.w, "⟳ Refresh", null, x.run);
  }
  function profile() {
    load(T("Ranked Profile", "Hồ sơ Rank"), function (c, clear) {
      return c.db.ref("gachaRanked/p5/" + c.uid).once("value").then(function (v) {
        var x = v.val() || {}, p = R.profile(), n = p.wins + p.losses + p.draws, body = clear(), peak = Math.max(p.peak, x.peak || 0);
        icon(body, p.rp, "big"); var h3 = el("h3", body); el("span", h3, myName()).setAttribute("data-gfu", c.uid); el("span", h3, " · " + label(p.rp)); root.GFont && root.GFont.scan(h3); bar(body, p.rp, p.rp);
        [[T("Matches", "Tổng trận"), n], [T("Wins", "Thắng"), p.wins], [T("Losses", "Thua"), p.losses], [T("Draws", "Hòa"), p.draws],
          [T("Win rate", "Tỉ lệ thắng"), rate(p.wins, n)], [T("Win streak", "Chuỗi thắng"), p.streak], [T("Best streak", "Chuỗi cao nhất"), Math.max(x.best || 0, p.streak)],
          [T("Highest rank", "Rank cao nhất"), label(peak)], [T("Arena Coins from wins", "Coins thắng Ranked"), x.coins || 0]
        ].forEach(function (r) { el("p", body, r[0] + ": " + r[1]); });
      });
    });
  }
  function menu(w) {
    var d = el("div", w); d.setAttribute("data-noi18n", "");
    el("button", d, T("Profile", "Hồ sơ"), null, profile);
    el("button", d, T("Match History", "Lịch sử đấu"), null, history);
    el("button", d, T("Leaderboard", "Bảng xếp hạng"), null, leaderboard);
  }
  R.p5 = { menu: menu, record: record };
})(window);
