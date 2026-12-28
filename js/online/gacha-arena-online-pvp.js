
/* Online PvP (2 players): lockstep. The host validates and commits every action; both clients run the same seeded battle from that log. Data: /gaPvp/CODE.
Add this block inside "rules" in Firebase, beside "rooms":
      "gaPvp": {
    "$c": {
      ".read": "auth != null && (!data.exists() || data.child('status').val() === 'lobby' || data.child('players/p0/uid').val() === auth.uid || data.child('players/p1/uid').val() === auth.uid)",
      ".write": "auth != null && ((!newData.exists() && data.child('host').val() === auth.uid && data.child('status').val() !== 'playing') || (newData.exists() && (!data.exists() || (data.child('updated').val() < now - 21600000 && data.child('players/p0/online').val() !== true && data.child('players/p1/online').val() !== true)) && newData.child('host').val() === auth.uid && newData.child('players/p0/uid').val() === auth.uid && newData.child('status').val() === 'lobby' && newData.child('updated').val() === now && !newData.child('players/p1').exists() && !newData.child('seed').exists() && !newData.child('actions').exists() && !newData.child('intent').exists() && !newData.child('result').exists() && !newData.child('banned').exists()))",
      ".validate": "$c.matches(/^[A-HJ-NP-Z2-9]{6}$/) && newData.hasChildren(['host','status','updated','players'])",
      "host": {
        ".validate": "newData.isString()"
      },
      "updated": {
        ".validate": "newData.isNumber()"
      },
      "seed": {
        ".write": "auth != null && root.child('gaPvp/'+$c+'/host').val() === auth.uid && root.child('gaPvp/'+$c+'/status').val() === 'lobby' && newData.exists()",
        ".validate": "newData.isNumber()"
      },
      "status": {
        ".write": "auth != null && data.exists() && newData.exists() && root.child('gaPvp/'+$c+'/host').val() === auth.uid",
        ".validate": "newData.val() === data.val() || (data.val() === 'lobby' && newData.val() === 'closed') || (newData.val() === 'lobby' && !newData.parent().child('seed').exists()) || (data.val() === 'lobby' && newData.val() === 'playing' && newData.parent().child('seed').exists() && root.child('gaPvp/'+$c+'/players/p0/ready').val() === true && root.child('gaPvp/'+$c+'/players/p1/ready').val() === true)"
      },
      "players": {
        "$p": {
          ".write": "auth != null && (($p === 'p0' || $p === 'p1') && ((data.child('uid').val() === auth.uid && newData.child('uid').val() === auth.uid) || ($p === 'p1' && ((!data.exists() && newData.child('uid').val() === auth.uid && root.child('gaPvp/'+$c+'/status').val() === 'lobby' && root.child('gaPvp/'+$c+'/host').val() !== auth.uid && !root.child('gaPvp/'+$c+'/banned/'+auth.uid).exists()) || (!newData.exists() && root.child('gaPvp/'+$c+'/status').val() === 'lobby' && (data.child('uid').val() === auth.uid || root.child('gaPvp/'+$c+'/host').val() === auth.uid))))))",
          ".validate": "newData.hasChildren(['uid','name','team','ready','online'])",
          "uid": {
            ".validate": "newData.isString() && (!data.exists() || newData.val() === data.val())"
          },
          "name": {
            ".validate": "newData.isString() && newData.val().length <= 16 && (root.child('gaPvp/'+$c+'/status').val() !== 'playing' || newData.val() === data.val())"
          },
          "team": {
            ".validate": "newData.isString() && newData.val().length <= 200 && (newData.val() === data.val() || !data.exists() || (root.child('gaPvp/'+$c+'/status').val() === 'lobby' && newData.parent().child('ready').val() === false))"
          },
          "ready": {
            ".validate": "newData.isBoolean() && (newData.val() === data.val() || (!data.exists() && newData.val() === false) || (root.child('gaPvp/'+$c+'/status').val() === 'lobby' && (newData.val() === false || newData.parent().child('team').val().matches(/^[^,]+,[^,]+,[^,]+,[^,]+$/))))"
          },
          "online": {
            ".validate": "newData.isBoolean()"
          },
          "$o": {
            ".validate": false
          },
          "seen": {
            ".validate": "newData.val() === now || newData.val() === data.val()"
          },
          "since": {
            ".validate": "newData.val() === now || newData.val() === data.val()"
          }
        }
      },
      "banned": {
        "$u": {
          ".write": "auth != null && root.child('gaPvp/'+$c+'/host').val() === auth.uid && root.child('gaPvp/'+$c+'/status').val() === 'lobby' && $u !== auth.uid",
          ".validate": "newData.val() === true"
        }
      },
      "intent": {
        ".write": "auth != null && ((newData.exists() && root.child('gaPvp/'+$c+'/players/p1/uid').val() === auth.uid && root.child('gaPvp/'+$c+'/status').val() === 'playing' && !root.child('gaPvp/'+$c+'/result').exists() && !root.child('gaPvp/'+$c+'/desync').exists()) || (!newData.exists() && root.child('gaPvp/'+$c+'/host').val() === auth.uid && root.child('gaPvp/'+$c+'/status').val() === 'playing'))",
        ".validate": "newData.hasChildren(['u','n','k','t']) && newData.child('u').val() === auth.uid && newData.child('n').isString() && newData.child('n').val().matches(/^a+$/) && (newData.child('k').val() === 'basic' || newData.child('k').val() === 'skill' || newData.child('k').val() === 'ultimate') && newData.child('t').isString() && newData.child('t').val().length <= 40",
        "$o": {
          ".validate": "$o === 'u' || $o === 'n' || $o === 'k' || $o === 't'"
        }
      },
      "actions": {
        "$n": {
          ".write": "auth != null && !data.exists() && newData.exists() && root.child('gaPvp/'+$c+'/host').val() === auth.uid && root.child('gaPvp/'+$c+'/status').val() === 'playing' && !root.child('gaPvp/'+$c+'/result').exists() && !root.child('gaPvp/'+$c+'/desync').exists()",
          ".validate": "$n.matches(/^a+$/) && $n.length <= 600 && newData.hasChildren(['u','k','t','h','p']) && newData.child('h').isString() && (newData.child('k').val() === 'basic' || newData.child('k').val() === 'skill' || newData.child('k').val() === 'ultimate') && newData.child('t').isString() && newData.child('t').val().length <= 40 && (newData.child('u').val() === auth.uid || (newData.child('u').val() === root.child('gaPvp/'+$c+'/players/p1/uid').val() && root.child('gaPvp/'+$c+'/intent/n').val() === $n && root.child('gaPvp/'+$c+'/intent/k').val() === newData.child('k').val() && root.child('gaPvp/'+$c+'/intent/t').val() === newData.child('t').val())) && newData.child('p').isString() && (($n === 'a' && newData.child('p').val() === '') || ($n !== 'a' && newData.child('p').val() + 'a' === $n && root.child('gaPvp/'+$c+'/actions/' + newData.child('p').val()).exists()))"
        }
      },
      "result": {
        ".write": "auth != null && !data.exists() && newData.exists() && root.child('gaPvp/'+$c+'/status').val() === 'playing' && !root.child('gaPvp/'+$c+'/desync').exists() && ((newData.child('type').val() === 'combat' && root.child('gaPvp/'+$c+'/host').val() === auth.uid && root.child('gaPvp/'+$c+'/actions/a').exists()) || (newData.child('type').val() === 'surrender' && ((newData.child('w').val() === 'B' && root.child('gaPvp/'+$c+'/players/p0/uid').val() === auth.uid) || (newData.child('w').val() === 'A' && root.child('gaPvp/'+$c+'/players/p1/uid').val() === auth.uid))) || (newData.child('type').val() === 'timeout' && ((newData.child('w').val() === 'A' && root.child('gaPvp/'+$c+'/players/p0/uid').val() === auth.uid && root.child('gaPvp/'+$c+'/players/p1/online').val() === false && root.child('gaPvp/'+$c+'/players/p1/seen').val() < now - 180000 && root.child('gaPvp/'+$c+'/players/p0/since').val() < now - 180000) || (newData.child('w').val() === 'B' && root.child('gaPvp/'+$c+'/players/p1/uid').val() === auth.uid && root.child('gaPvp/'+$c+'/players/p0/online').val() === false && root.child('gaPvp/'+$c+'/players/p0/seen').val() < now - 180000 && root.child('gaPvp/'+$c+'/players/p1/since').val() < now - 180000))))",
        ".validate": "newData.hasChildren(['w','type']) && (newData.child('w').val() === 'A' || newData.child('w').val() === 'B' || (newData.child('type').val() === 'combat' && newData.child('w').val() === 'draw'))"
      },
      "$x": {
        ".validate": false
      },
      "desync": {
        ".write": "auth != null && !data.exists() && root.child('gaPvp/'+$c+'/status').val() === 'playing' && (root.child('gaPvp/'+$c+'/players/p0/uid').val() === auth.uid || root.child('gaPvp/'+$c+'/players/p1/uid').val() === auth.uid)",
        ".validate": "newData.val() === true"
      }
    }
  }
*/
(function (W) {
  "use strict";
  var B = W.GachaArena, D = W.document, play = D.querySelector("#nvGachaHub .ga-play");
  if (!B || !B.BattleUI || !play) return;
  var UI = B.BattleUI, DB = B.CharacterDB, box, db, uid, ref, code, R, ctl, n, sending, timer, conn, picks = [], note = "", busy = false;
  var TS = function () { return W.firebase.database.ServerValue.TIMESTAMP; };
  function el(tag, parent, text, fn) { var e = D.createElement(tag); if (text != null) e.textContent = text; if (fn) e.onclick = fn; parent.appendChild(e); return e; }
  function fail(e) { note = "Connection or permission error: " + (e && e.message || e); busy = false; draw(); }
  var open = el("button", D.querySelector("#nvGachaHub .gh-card.online"), "Online PvP", function () {
    if (box || UI.isOpen()) return;
    box = el("div", D.body); box.id = "gaOn"; box.setAttribute("data-noi18n", ""); box.setAttribute("data-nv-keep", "");
    note = "Connecting…"; draw();
    W.AycFirebase.ensure().then(function () { db = W.firebase.database(); uid = W.firebase.auth().currentUser.uid; note = ""; draw(); if (!ref && saved()) join(saved()); }).catch(fail);
  });
  open.className = "ga-pvp";
  var VOID = "Match void: the two games went out of sync. No winner.", offset = 0, claimed = 0, askedAt = 0, LIMIT = 180000, gone = 0, online = false, KEY = "ga_pvp_room", asked = "", backlog = 0;
  W.addEventListener("load", function () { try { if (W.localStorage.getItem(KEY)) open.click(); } catch (e) {} });
  el("style", D.head, "#gaOn{position:fixed;inset:0;z-index:2147483200;overflow:auto;background:#0d0920;color:#f4effc;font:15px/1.5 'Segoe UI',sans-serif;padding:16px}#gaOn>*{max-width:560px;margin:8px auto;display:block}#gaOn button,#gaOn input{font:inherit;padding:8px 12px;border-radius:8px;border:1px solid #7a5cff;background:#21164a;color:inherit;margin:3px}#gaOn button[aria-pressed=true]{background:#6b46e5}#gaOn button:disabled{opacity:.4}#gaOnBar{position:fixed;top:env(safe-area-inset-top,0);left:50%;transform:translateX(-50%);z-index:2147483300;background:#21164a;color:#fff;padding:2px 10px;border-radius:0 0 8px 8px;font:12px sans-serif;pointer-events:none;white-space:nowrap}body.ga-online .ga-retry,body.ga-online .ga-teams{display:none!important}");
  function me() { var p = R && R.players || {}; return p.p0 && p.p0.uid === uid ? "p0" : p.p1 && p.p1.uid === uid ? "p1" : null; }
  function mine(name) { return { uid: uid, name: name, team: picks.join(","), ready: false, online: true }; }
  function name() { var i = box.querySelector("input"); var v = (i && i.value.replace(/[<>&"'`]/g, "").trim().slice(0, 16)) || "Player"; try { W.localStorage.setItem("ayc_online_name", v); } catch (e) {} return v; }
  function create() {
    if (busy) return;
    var A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", nm = name(), left = 5;
    busy = true; note = ""; draw();
    (function attempt() {
      var c = ""; for (var i = 0; i < 6; i++) c += A[Math.floor(Math.random() * A.length)];
      function retry(e) { if (--left > 0) attempt(); else fail(e || "could not reserve a room code"); }
      db.ref("gaPvp/" + c).transaction(function (cur) { return cur ? undefined : { host: uid, status: "lobby", updated: TS(), players: { p0: mine(nm) } }; }, undefined, false)
        .then(function (r) { if (!r.committed) return retry(); busy = false; watch(c); }, function (e) { if (/permission_denied/i.test(e && (e.code || e.message))) retry(e); else fail(e); })
        .catch(fail);
    })();
  }
  function join(c) {
    var nm = name(); c = c.toUpperCase().trim(); if (!/^[A-HJ-NP-Z2-9]{6}$/.test(c)) return fail("invalid room code");
    busy = true;
    db.ref("gaPvp/" + c).once("value").then(function (s) {
      var v = s.val(); if (!v || v.status === "closed") throw new Error("room not found");
      R = v; if (me()) return;
      if (v.players.p1 || v.status !== "lobby") throw new Error("room is full or already started");
      return db.ref("gaPvp/" + c + "/players/p1").set(mine(nm));
    }).then(function () { busy = false; watch(c); }).catch(function (e) { if (e.message === "room not found") forget(); fail(e); });
  }
  function watch(c) {
    stop(); code = c; ref = db.ref("gaPvp/" + c); note = "";
    try { W.localStorage.setItem(KEY, c); } catch (e) {}
    ref.on("value", function (s) {
      var v = s.val(), p = v && v.players || {};
      if (!v || v.status === "closed" || !(p.p0 && p.p0.uid === uid || p.p1 && p.p1.uid === uid)) { if (ctl && ctl.finished() && !(v && v.status === "closed")) return; forget(); return end("The room was closed or you were removed."); }
      R = v;
      if (v.desync) { forget(); return end(VOID); }
      var res = v.result; if (res && res.type !== "combat") { forget(); return end((res.w === (me() === "p0" ? "A" : "B") ? "You win: your opponent " : "You lose: you ") + (res.type === "surrender" ? "surrendered." : "timed out.")); }
      if (!conn) { conn = db.ref(".info/connected"); conn.on("value", presence); }
      draw(); sync();
    }, fail);
    timer = setInterval(sync, 350);
  }
  function presence(s) { if (s.val()) db.ref(".info/serverTimeOffset").once("value").then(function (x) { offset = x.val() || 0; }); online = !!s.val(); if (!online || !me()) return; var o = ref.child("players/" + me()); o.onDisconnect().update({ online: false, seen: TS() }).then(function () { o.update({ online: true, since: TS() }); }).catch(fail); }
  function stop() {
    if (ref) { ref.off(); if (me()) ref.child("players/" + me()).onDisconnect().cancel(); }
    if (conn) conn.off("value", presence);
    clearInterval(timer); ref = conn = null; sending = false;
    if (ctl) { ctl = null; UI.close(); }
    if (box) box.hidden = false; D.body.classList.remove("ga-online"); var bar = D.getElementById("gaOnBar"); if (bar) bar.remove();
  }
  function end(msg) { stop(); R = null; code = ""; note = msg; draw(); }
  function K(i) { return "a".repeat(i + 1); } /* unary ids: rules can require the predecessor */
  function record(res) { return ref.child("result").transaction(function (cur) { return cur ? undefined : res; }, undefined, false).catch(fail); }
  function leave() {
    var who = me(), r = ref, old = R, over = ctl && ctl.finished(), msg = "";
    if (r && old && old.status === "playing" && !over && !old.result && !old.desync) { record({ w: who === "p0" ? "B" : "A", type: "surrender" }); msg = "You surrendered."; }
    forget(); stop(); R = null; code = ""; note = msg;
    if (r && old && old.status === "lobby") (who === "p0" ? r.remove() : r.child("players/p1").remove()).catch(fail);
    draw();
  }
  function forget() { try { W.localStorage.removeItem(KEY); } catch (e) {} }
  function saved() { try { return W.localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  function legal(t) { var x = String(t || "").split(","); return x.length === 4 && x.every(function (id, i) { return DB.get(id) && x.indexOf(id) === i; }); }
  function start() {
    var p = R.players;
    if (!p.p1 || !legal(p.p0.team) || !legal(p.p1.team)) return fail("both players need 4 different characters");
    ref.update({ seed: Math.floor(Math.random() * 2147483647), status: "playing" }).catch(fail);
  }
  var SKIP = /^(matchId|battleLog|createdAt|updatedAt|completedAt|timestamp)$/;
  function stable(v) {
    if (v === null || typeof v !== "object") return JSON.stringify(v) || "null";
    if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
    return "{" + Object.keys(v).filter(function (k) { return !SKIP.test(k); }).sort().map(function (k) { return JSON.stringify(k) + ":" + stable(v[k]); }).join(",") + "}";
  }
  function hash(battle) { /* whole battle state: HP, energy, SP, shields, effects, cooldowns, timeline, resources, summons */
    var t = stable(battle.getSnapshot()), h = 2166136261, i;
    for (i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
    return (h >>> 0).toString(16) + ":" + t.length;
  }
  W.GA_pvpHash = hash;
  function digest() { return hash(ctl.battle); }
  function abort() { var r = ref; forget(); end(VOID); if (r) r.child("desync").set(true).catch(function () {}); }
  function valid(k, t) { if (k !== "basic" && k !== "skill" && k !== "ultimate" && k !== "special") return false; var o = ctl.option(k); return !o.reason && o.targets.indexOf(t) >= 0; }
  function commit(u, k, t) {
    sending = true;
    ref.child("actions/" + K(n)).transaction(function (cur) { return cur ? undefined : { u: u, k: k, t: t, h: digest(), p: "a".repeat(n) }; }, undefined, false)
      .then(function () { sending = false; }).catch(function (e) { sending = false; fail(e); });
  }
  function begin() {
    var p = R.players, m = me();
    n = 0; gone = 0; note = ""; sending = false; asked = ""; backlog = Object.keys(R.actions || {}).length; box.hidden = true; D.body.classList.add("ga-online");
    ctl = UI.open({ local: true, side: m === "p0" ? "A" : "B", uids: { A: p.p0.uid, B: p.p1.uid }, seed: R.seed, teams: { A: p.p0.team.split(","), B: p.p1.team.split(",") } });
    var apply = ctl.choose;
    ctl.apply = function (a) { var keep = ctl.seat; ctl.seat = ctl.actor().teamId; var ok = !ctl.select(a.k) ? null : apply(a.t).ok; ctl.seat = keep; if (ctl.onChange) ctl.onChange(); return ok; };
    ctl.choose = function (target) {
      var k = ctl.view.selected, key = K(n);
      if (!ctl.can(ctl.actor()) || !k || ctl.view.animating || R.actions && R.actions[key] || !valid(k, target)) return { ok: false };
      note = ""; if (me() === "p0") { if (!sending) commit(uid, k, target); }
      else if (asked !== key || Date.now() - askedAt > 8000) { asked = key; askedAt = Date.now(); ref.child("intent").set({ u: uid, n: key, k: k, t: target }).catch(function (e) { asked = ""; fail(e); }); }
      return { ok: true };
    };
  }
  function sync() {
    if (ctl && !UI.isOpen()) return leave();
    if (!R || R.status !== "playing" || !R.players.p1) return;
    if (!ctl) { if (UI.isOpen()) return; begin(); }
    var log = R.actions || {};
    while (log[K(n)] && !ctl.finished()) {
      if (ctl.view.animating) { if (!log[K(n + 1)]) break; ctl.skip(); }
      var ok = undefined, a = log[K(n)], actor = ctl.actor(), owner = actor && R.players[actor.teamId === "A" ? "p0" : "p1"];
      var why = !owner || owner.uid !== a.u ? "wrong player" : a.h !== digest() ? "state differs " + a.h + " / " + digest() : (ok = ctl.apply(a)) === false ? "move refused" : "";
      if (why) { var info = " [move " + (n + 1) + ", " + (actor ? actor.characterName : "?") + ", " + a.k + ": " + why + "]", keep = VOID; VOID += info; abort(); VOID = keep; return; }
      if (ok === null) break;
      n++;
      if (n <= backlog && ctl.view.animating) ctl.skip(); /* restore after refresh without re-animating */
    }
    var q = R.intent, foe = ctl.actor();
    if (me() === "p0" && !sending && !ctl.view.animating && !ctl.finished() && q && q.n === K(n) && !log[q.n] && q.u === R.players.p1.uid && foe && foe.teamId === "B") {
      if (valid(q.k, q.t)) commit(q.u, q.k, q.t);
      else ref.child("intent").remove().catch(fail);
    }
    if (me() === "p1" && asked === K(n) && !q) { asked = ""; note = "Move rejected, choose again."; }
    if (ctl.finished() && !log[K(n)]) {
      var res = R.result, h = digest(), w = ctl.winner() || "draw";
      if (!res && me() === "p0") record({ w: w, type: "combat", h: h });
      else if (res && res.type === "combat" && (res.h !== h || res.w !== w)) return abort();
    }
    var mineNow = R.players[me()], foeNow = R.players[me() === "p0" ? "p1" : "p0"];
    if (online && !mineNow.online) ref.child("players/" + me()).update({ online: true, since: TS() }).catch(fail);
    var left = LIMIT - (Date.now() + offset - Math.max(foeNow.seen || 0, mineNow.since || 0));
    if (online && !foeNow.online && foeNow.seen && mineNow.since && !R.result && !ctl.finished() && left < -1000 && Date.now() - claimed > 5000) { claimed = Date.now(); record({ w: me() === "p0" ? "A" : "B", type: "timeout" }); }
    var bar = D.getElementById("gaOnBar") || el("div", D.body); bar.id = "gaOnBar";
    var o = R.players[me() === "p0" ? "p1" : "p0"], t = ctl.actor();
    bar.textContent = "Room " + code + " · " + (note ? note : !o.online ? "Opponent offline" + (o.seen ? ", timeout in " + Math.max(0, Math.ceil(left / 1000)) + "s" : "") : ctl.finished() ? "Match over" : t && ctl.can(t) ? "Your turn" : "Waiting for " + o.name);
  }
  function draw() {
    if (!box) return;
    var old = box.querySelector("input"), val = old ? old.value : "";
    if (!old) { try { val = W.localStorage.getItem("ayc_online_name") || ""; } catch (e) {} }
    box.textContent = "";
    el("button", box, "Back", function () { leave(); box.remove(); box = null; });
    el("h2", box, "Gacha Arena: Online PvP"); if (note) el("p", box, note);
    if (!db) return;
    var m = me(), p = R && R.players || {};
    if (!ref) { var i = el("input", box); i.placeholder = "Your name"; i.value = val; i.maxLength = 16; }
    else {
      var h = el("p", box, "Room " + code + " · " + Object.keys(p).length + "/2 players ");
      el("button", h, "Copy code", function () { navigator.clipboard.writeText(code); });
      if (window.gaCosVs) window.gaCosVs(box, [p.p0 && p.p0.uid, p.p1 && p.p1.uid]);
      ["p0", "p1"].forEach(function (k) {
        var x = p[k], row = el("div", box, x ? (k === "p0" ? "★ Host " : "") + x.name + (k === m ? " (you)" : "") + " · " + (!x.online ? "offline" : x.ready ? "ready" : "choosing") : "Waiting for a player…");
        if (x && k === "p1" && m === "p0") el("button", row, "Kick", function () { var u = x.uid; ref.child("banned/" + u).set(true).then(function () { return ref.child("players/p1").remove(); }).catch(fail); });
      });
    }
    var ready = ref && m && p[m].ready;
    if (m) picks = p[m].team ? p[m].team.split(",") : [];
    var list = el("div", box); el("p", list, "Choose 4 characters (" + picks.length + "/4)");
    DB.getAll().forEach(function (c) {
      var on = picks.indexOf(c.id) >= 0, b = el("button", list, c.name, function () {
        if (on) picks.splice(picks.indexOf(c.id), 1); else if (picks.length < 4) picks.push(c.id);
        if (ref) ref.child("players/" + me() + "/team").set(picks.join(",")).catch(fail); else draw();
      });
      b.setAttribute("aria-pressed", on); b.disabled = !!ready;
    });
    var act = el("div", box);
    if (!ref) {
      el("button", act, "Create Room", create).disabled = busy;
      var j = el("input", act); j.placeholder = "Room code"; j.id = "gaOnCode"; j.maxLength = 6; j.value = code || saved();
      j.oninput = function () { code = j.value; };
      el("button", act, "Join / Rejoin", function () { join(j.value); }).disabled = busy;
    } else {
      el("button", act, ready ? "Not ready" : "Ready", function () { ref.child("players/" + m + "/ready").set(!ready).catch(fail); }).disabled = picks.length !== 4;
      if (m === "p0") el("button", act, "Start match", start).disabled = !(p.p1 && p.p0.ready && p.p1.ready && p.p0.online && p.p1.online);
      el("button", act, "Leave Room", leave);
    }
  }
})(window);
