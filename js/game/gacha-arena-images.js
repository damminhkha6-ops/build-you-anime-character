
/* PHASE 7A: character images (config, local overrides, fallback, Collection + manager) */
(function (root) {
  "use strict";
  var base = root.GachaArena, doc = root.document;
  if (!base || !base.CharacterDB || base.Images) return;
  var DB = base.CharacterDB, KEY = "gachaArena.images.v1", KINDS = ["portrait", "full"];
  /* Default artwork: put a relative path or https URL here, keyed by character ID. */
  var CONFIG = {
    "wuwa.cartethyia.fleurdelys": { portrait: "", full: "", color: "#3d5fd0" },
    "jjk.mahoraga":  { portrait: "", full: "", color: "#cbd5e1" },
    "hsr.acheron":   { portrait: "", full: "", color: "#b24dff" },
    "hsr.firefly":   { portrait: "", full: "", color: "#1fbf85" },
    "hsr.jing-yuan": { portrait: "", full: "", color: "#4a86d8" },
    "hsr.castorice": { portrait: "", full: "", color: "#8a5cd6" },
    "wuwa.cartethyia": { portrait: "", full: "", color: "#1f9e8f" }, "hsr.cyrene": { portrait: "", full: "", color: "#e06bb5" }, "wuwa.phrolova": { portrait: "", full: "", color: "#9b1d5a" },
  "hsr.hyacine": { portrait: "", full: "", color: "#8fd3ff" },
  "hsr.lingsha": { portrait: "", full: "", color: "#ff8a3d" },
  "hsr.evernight": { portrait: "", full: "", color: "#b0234f" },
    "wuwa.jinhsi":   { portrait: "", full: "", color: "#c99a1e" },
    "hsr.kafka":      { portrait: "", full: "", color: "#c2387f" },
    "hsr.aventurine": { portrait: "", full: "", color: "#b8912b" },
    "genshin.furina": { portrait: "", full: "", color: "#2f7fd6" },
    "wuwa.changli":   { portrait: "", full: "", color: "#d9572b" },
    "wuwa.zani": { portrait: "", full: "", color: "#D4AF37" },
    "genshin.mavuika": { portrait: "", full: "", color: "#c8382a" },
    "genshin.citlali": { portrait: "", full: "", color: "#8a6fd1" },
    "genshin.xilonen": { portrait: "", full: "", color: "#e0a526" },
    "hsr.lucilla": { portrait: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23131a44'/%3E%3Cpath d='M62 18a34 34 0 1 0 18 56a30 30 0 0 1-18-56z' fill='%23dce5ff'/%3E%3Cpath d='M70 34l7 14-7 14-7-14z' fill='%239fc4ff'/%3E%3C/svg%3E" },
    "hsr.suisui": { portrait: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%230c3a48'/%3E%3Ccircle cx='50' cy='54' r='22' fill='%23f6d3c0'/%3E%3Cpath d='M22 70Q14 12 50 14Q86 12 78 70L68 44Q48 48 40 34L30 48Z' fill='%23a8f0ea'/%3E%3Ctext x='50' y='94' font-size='24' text-anchor='middle' fill='%23e8fffb'%3E%E2%9D%84%E2%99%AA%3C/text%3E%3C/svg%3E", full: "", color: "#3fc8c0" },
    "hsr.hiyuki": { portrait: "", full: "", color: "#7fd4ff" },
    "wuwa.phoebe": { portrait: "", full: "", color: "#c9b25a" },
    "wuwa.brant":     { portrait: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%234a120c'/%3E%3Ccircle cx='50' cy='50' r='22' fill='%23f2c6a0'/%3E%3Cpath d='M22 38Q50 2 78 38Q50 26 22 38Z' fill='%23d8321f'/%3E%3Cpath d='M14 38Q50 20 86 38L80 44Q50 32 20 44Z' fill='%23f0b429'/%3E%3Ctext x='50' y='94' font-size='26' text-anchor='middle' fill='%23ffd36b'%3E%E2%9A%93%3C/text%3E%3C/svg%3E", full: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%234a120c'/%3E%3Ccircle cx='50' cy='50' r='22' fill='%23f2c6a0'/%3E%3Cpath d='M22 38Q50 2 78 38Q50 26 22 38Z' fill='%23d8321f'/%3E%3Cpath d='M14 38Q50 20 86 38L80 44Q50 32 20 44Z' fill='%23f0b429'/%3E%3Ctext x='50' y='94' font-size='26' text-anchor='middle' fill='%23ffd36b'%3E%E2%9A%93%3C/text%3E%3C/svg%3E", color: "#e8541f" },
    "wuwa.lupa":      { portrait: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%232a0602'/%3E%3Cpath d='M20 12L38 34H62L80 12L84 52L66 72L50 90L34 72L16 52Z' fill='%23ff4a2a'/%3E%3Cpath d='M30 48L44 54L32 58ZM70 48L56 54L68 58ZM43 72H57L50 82Z' fill='%23ffd08a'/%3E%3C/svg%3E", full: "", color: "#e0391c" },
    "hsr.hysilens":   { portrait: "", full: "", color: "#5b45c9" },
"hsr.gallagher":  { portrait: "", full: "", color: "#c8432b" },
    "hsr.tingyun":    { portrait: "", full: "", color: "#d99a1e" },
    "hsr.sparkle":    { portrait: "", full: "", color: "#d94a6a" },
    "hsr.yaoguang":   { portrait: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23103c3a'/%3E%3Ccircle cx='50' cy='50' r='36' fill='none' stroke='%23f3d27a' stroke-width='3'/%3E%3Cpath d='M30 34h40M30 44h16m8 0h16M30 56h40M30 66h16m8 0h16' stroke='%23fff5dc' stroke-width='5'/%3E%3C/svg%3E", full: "", color: "#2fb8a0" },
    "hsr.sparxie":    { portrait: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100' shape-rendering='crispEdges'%3E%3Crect width='100' height='100' fill='%232a0a22'/%3E%3Crect x='10' y='16' width='80' height='62' fill='%23ff3f8e'/%3E%3Crect x='14' y='20' width='72' height='54' fill='%23421033'/%3E%3Cpath d='M50 24L57 41L75 42L61 54L66 71L50 61L34 71L39 54L25 42L43 41Z' fill='%23ffd34d'/%3E%3Cpath d='M50 36L55 47L50 56L45 47Z' fill='%23ff6a1f'/%3E%3Crect x='14' y='80' width='28' height='12' fill='%23ff2d2d'/%3E%3Crect x='19' y='84' width='4' height='4' fill='%23fff'/%3E%3Crect x='62' y='82' width='6' height='6' fill='%23ff3f8e'/%3E%3Crect x='72' y='82' width='6' height='6' fill='%23ff3f8e'/%3E%3Crect x='66' y='86' width='8' height='6' fill='%23ff3f8e'/%3E%3C/svg%3E", full: "", color: "#ff3f8e" },
    "hsr.sunday":     { portrait: "", full: "", color: "#c9b36a" },
    "hsr.ruanmei":    { portrait: "", full: "", color: "#3f9f8f" },
    "hsr.dahlia":     { portrait: "", full: "", color: "#b3124f" },
    "hsr.fugue":      { portrait: "", full: "", color: "#c8402a" },
    "hsr.blackswan":  { portrait: "", full: "", color: "#7b3fc4" },
    "hsr.jiaoqiu":    { portrait: "", full: "", color: "#d63d6b" },
    "hsr.silverwolf": { portrait: "", full: "", color: "#7a5cd6" },
    "genshin.sara":   { portrait: "", full: "", color: "#7c3aed" },
    "genshin.ronova": { portrait: "", full: "", color: "#8f1028" },
    "genshin.yae":    { portrait: "", full: "", color: "#b0529f" },
    "wuwa.zhezhi":    { portrait: "", full: "", color: "#2f6f9f" },
    "wuwa.shorekeeper": { portrait: "", full: "", color: "#5a78e8" },
    "wuwa.verina":    { portrait: "", full: "", color: "#6f9f2f" }
  };

  function validUrl(u) {
    if (typeof u !== "string" || !u || u.length > 2048 || /[\s<>"'\\]/.test(u)) return false;
    if (/^https?:\/\/[^\/]+/i.test(u)) return true;
    return !/^[a-z][a-z0-9+.\-]*:/i.test(u) && u.indexOf("//") !== 0 && /\.(png|jpe?g|webp|gif|avif|svg)(\?.*)?$/i.test(u);
  }
  function validData(u) { return typeof u === "string" && /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+\/=]+$/i.test(u); }

  /* SHARED IMAGES: REQUIRED FIREBASE SETUP (one time)
     1. Realtime Database > Rules: ADD these two keys inside your existing "rules" object. Keep your room rules.
        A root-level ".write" that allows everyone would override them, so remove it if you have one.
        "gachaAdmins": { "$uid": { ".read": "auth != null && auth.uid === $uid", ".write": false } },
        "gachaImages": { ".read": "auth != null",
          ".write": "auth != null && root.child('gachaAdmins').child(auth.uid).val() === true",
          "$id": { "$kind": { ".validate": "($kind === 'portrait' || $kind === 'full') && newData.child('url').isString() && newData.child('url').val().length <= 200000" } } }
     2. Open Character Collection, copy your player ID, then in the Database add gachaAdmins/<that ID> = true (boolean).
        The ID belongs to this browser; add one entry for every admin device. Clearing site data creates a new ID.
     3. OPTIONAL Firebase Storage (needs the Blaze plan): put your real bucket name in STORAGE_BUCKET and use rules:
        match /gachaImages/{file} { allow read: if true;
          allow write: if request.auth.uid in ['ADMIN_ID'] && (request.resource == null ||
            (request.resource.size < 3000000 && request.resource.contentType.matches('image/.*'))); }
        With STORAGE_BUCKET empty, uploads are compressed (under 200 KB) and saved in the Realtime Database. */
  var STORAGE_BUCKET = "", MAX_DATA = 200000, CACHE = "gachaArena.images.shared.v1";
  function fbKey(id) { return id.replace(/\./g, ","); }
  function okValue(u) { return validUrl(u) || (validData(u) && u.length <= MAX_DATA); }

  /* backend: subscribe(cb) -> unsubscribe, write(key, kind, record|null, done), admin(), online() */
  function createStore(backend, known, config, cache, changed) {
    var data = {}, off = null;
    function apply(v) {
      var next = {};
      known.forEach(function (id) {
        KINDS.forEach(function (k) {
          var r = v && v[fbKey(id)] && v[fbKey(id)][k];
          if (r && okValue(r.url)) (next[id] = next[id] || {})[k] = r;
        });
      });
      data = next;
    }
    try { apply(JSON.parse(cache.getItem(CACHE) || "{}")); } catch (e) {}
    function own(id, k) { return data[id] && data[id][k] && data[id][k].url || ""; }
    function write(id, k, record, done) {
      if (known.indexOf(id) < 0 || KINDS.indexOf(k) < 0) return done("Unknown character or image type.");
      if (!backend.admin()) return done("Only an admin can change shared images.");
      if (!backend.online()) return done("You are offline. Reconnect and try again.");
      backend.write(fbKey(id), k, record, done);
    }
    return {
      start: function () {
        if (off) return;
        off = backend.subscribe(function (v) {
          apply(v);
          try { cache.setItem(CACHE, JSON.stringify(v || {})); } catch (e) {}
          changed();
        });
      },
      stop: function () { if (off) off(); off = null; },
      record: function (id, k) { return data[id] && data[id][k] || null; },
      get: function (id, k) {
        var other = k === "full" ? "portrait" : "full", c = config[id] || {};
        return own(id, k) || c[k] || own(id, other) || c[other] || "";
      },
      isCustom: function (id, k) { return !!own(id, k); },
      set: function (id, k, url, path, done) {
        if (!okValue(url)) return done("Enter an http(s) image URL or a relative image path.");
        var r = { url: url, t: Date.now() }; if (path) r.path = path;
        write(id, k, r, done);
      },
      restore: function (id, k, done) { write(id, k, null, done); }
    };
  }

  /* One load attempt per URL: results (including failures) are cached, so nothing retries in a loop. */
  function createLoader(Img) {
    var cache = new Map();
    return function (url, done) {
      var hit = cache.get(url);
      if (hit) { if (hit.wait) hit.wait.push(done); else done(hit.ok); return; }
      hit = { wait: [done] }; cache.set(url, hit);
      var im = new Img();
      function end(ok) { var w = hit.wait; hit.wait = null; hit.ok = ok; if (ok) hit.img = im; im.onload = im.onerror = null; w.forEach(function (f) { f(ok); }); }
      im.onload = function () { end(true); }; im.onerror = function () { end(false); };
      im.src = url;
    };
  }

  var cache = { getItem: function () { return null; }, setItem: function () {} };
  try { cache = root.localStorage || cache; } catch (e) {}
  var net = { admin: false, online: false, uid: "", state: "Connecting…", ready: null };
  function connect() {
    if (net.ready) return net.ready;
    var F = root.AycFirebase;
    net.ready = (F ? F.ensure() : Promise.reject(new Error("Firebase unavailable"))).then(function () {
      net.uid = root.firebase.auth().currentUser.uid;
      var db = root.firebase.database();
      db.ref(".info/connected").on("value", function (s) { net.online = !!s.val(); net.state = net.online ? "" : "Offline: showing saved images."; notify(); });
      db.ref("gachaAdmins/" + net.uid).on("value", function (s) { net.admin = s.val() === true; notify(); }, function () { net.admin = false; notify(); });
      return db;
    });
    net.ready.catch(function () { net.ready = null; net.state = "Offline: showing saved images."; notify(); });
    return net.ready;
  }
  var backend = {
    admin: function () { return net.admin; }, online: function () { return net.online; },
    subscribe: function (cb) {
      var ref = null, dead = false;
      var fn = function (s) { cb(s.val()); };
      connect().then(function (db) {
        if (dead) return;
        ref = db.ref("gachaImages");
        ref.on("value", fn, function () { net.state = "Shared images are blocked by the database rules."; ref = null; store.stop(); notify(); });
      }, function () { store.stop(); });
      return function () { dead = true; if (ref) ref.off("value", fn); };
    },
    write: function (key, kind, record, done) {
      var fail = function (e) { done(/permission/i.test(e && (e.code || e.message)) ? "Permission denied by Firebase rules." : "Save failed. Please try again."); };
      connect().then(function (db) {
        if (record) record.by = net.uid;
        db.ref("gachaImages/" + key + "/" + kind).set(record).then(function () { done(); }, fail);
      }, fail);
    }
  };
  var ids = DB.getAll().map(function (c) { return c.id; }).concat("jjk.mahoraga", "wuwa.cartethyia.fleurdelys"), load = createLoader(root.Image), listeners = [];
  var store = createStore(backend, ids, CONFIG, cache, function () { notify(); });
  function notify() {
    Array.prototype.forEach.call(doc.querySelectorAll("[data-gacha-id]"), function (n) {
      var id = n.getAttribute("data-gacha-id"), kind = n.getAttribute("data-gacha-kind");
      if (n.getAttribute("data-src") !== source(id, kind)) mount(n, id, kind);
    });
    listeners.forEach(function (f) { f(); });
  }
  function bucket() { return root.firebase.app().storage("gs://" + STORAGE_BUCKET); }
  function removeFile(path) { if (path && STORAGE_BUCKET && root.firebase.storage) bucket().ref(path).delete().catch(function () {}); }
  function withStorage() { return connect().then(function () { return root.firebase.storage ? null : root.AycFirebase.load(root.AycFirebase.sdk + "firebase-storage-compat.js"); }); }
  /* Upload or URL assignment, then remove the file it replaced. progress(percent) is Storage only. */
  function save(id, kind, value, progress, done) {
    var old = store.record(id, kind), oldPath = old && old.path;
    function finish(path) { return function (err) { if (err) removeFile(path); else removeFile(oldPath); done(err); }; }
    if (value === null) return withOld(function () { store.restore(id, kind, finish()); });
    if (!STORAGE_BUCKET || value.indexOf("data:") !== 0) return withOld(function () { store.set(id, kind, value, null, finish()); });
    if (!net.admin || !net.online) return done("Only an online admin can upload.");
    var failed = function () { done("Upload failed. Check your connection and Storage rules."); };
    withStorage().then(function () {
      var path = "gachaImages/" + fbKey(id) + "-" + kind + "-" + Date.now(), ref = bucket().ref(path), task = ref.putString(value, "data_url");
      task.on("state_changed", function (s) { progress(Math.round(100 * s.bytesTransferred / s.totalBytes)); }, failed, function () {
        ref.getDownloadURL().then(function (url) { store.set(id, kind, url, path, finish(path)); }, failed);
      });
    }, failed);
    function withOld(go) { if (oldPath) withStorage().then(go, go); else go(); }
  }

  function source(id, kind) {
    var u = store.get(id, kind);
    if (u) return u;
    var db = id === "wuwa.cartethyia.fleurdelys" ? "" : DB.getImage(id, kind === "full" ? "combat" : "icon");
    return db && db.indexOf("data:") !== 0 ? db : "";
  }
  function el(tag, cls, parent, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); if (tag === "button") n.type = "button"; return n; }
  function mount(node, id, kind) {
    var c = id === "wuwa.cartethyia.fleurdelys" ? { name: "Fleurdelys" } : DB.get(id), url = source(id, kind);
    node.classList.add("ga-img"); node.style.setProperty("--ga", (CONFIG[id] || {}).color || "#6d5bb0");
    node.textContent = (c ? c.name : "?").slice(0, 2);
    node.setAttribute("data-src", url); node.setAttribute("data-gacha-id", id); node.setAttribute("data-gacha-kind", kind);
    if (url) load(url, function (ok) {
      if (!ok || node.getAttribute("data-src") !== url) return;
      var img = el("img"); img.alt = c ? c.name : ""; img.decoding = "async";
      img.onerror = function () { img.onerror = null; img.remove(); };
      img.src = url; node.appendChild(img);
    });
  }

  function readFile(file, max, done) {
    if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 12e6) return done(null, "Choose a PNG, JPEG, WebP or GIF under 12 MB.");
    var url = root.URL.createObjectURL(file), im = new root.Image();
    im.onerror = function () { root.URL.revokeObjectURL(url); done(null, "That file is not a readable image."); };
    im.onload = function () {
      var r = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), cv = el("canvas");
      cv.width = Math.max(1, Math.round(im.naturalWidth * r)); cv.height = Math.max(1, Math.round(im.naturalHeight * r));
      root.URL.revokeObjectURL(url);
      try {
        cv.getContext("2d").drawImage(im, 0, 0, cv.width, cv.height);
        var out, q = 0.88, tries = 0;
        do {
          out = cv.toDataURL("image/webp", q);
          if (out.indexOf("data:image/webp") !== 0) out = cv.toDataURL("image/png");
          if (STORAGE_BUCKET || out.length <= MAX_DATA) return done(out);
          var small = el("canvas"); small.width = Math.ceil(cv.width * 0.82); small.height = Math.ceil(cv.height * 0.82);
          small.getContext("2d").drawImage(cv, 0, 0, small.width, small.height); cv = small; q = Math.max(0.6, q - 0.06);
        } while (++tries < 10);
        done(null, "This image is too detailed to share. Try a smaller one or use a URL.");
      } catch (e) { done(null, "This image could not be processed."); }
    };
    im.src = url;
  }

  var screen = null;
  function close() {
    if (!screen) return;
    var s = screen; screen = null; listeners.length = 0; s.box.remove();
    if (s.nav) s.nav.removeAttribute("inert");
    if (s.back && s.back.focus) s.back.focus();
  }
  function open() {
    if (screen || doc.querySelector("#gaBattle, #gaPve, #gaPvp")) return false;
    var box = el("div", "", doc.body), current = null; box.id = "gaColl";
    ["data-nv-keep", "data-noi18n"].forEach(function (a) { box.setAttribute(a, ""); });
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Character Collection");
    screen = { box: box, nav: doc.getElementById("navRoot"), back: doc.activeElement };
    if (screen.nav) screen.nav.setAttribute("inert", "");
    var wrap = el("div", "co-wrap", box), back = el("button", "", wrap, "Back"), body = el("div", "", wrap);
    if (window.GachaArena.SkillInfo) window.GachaArena.SkillInfo.bar(wrap, box);
    back.onclick = function () { if (current) { var was = current; grid(); var b = body.querySelector('[data-id="' + was + '"]'); if (b) b.focus(); } else close(); };
    function grid() {
      current = null; listeners.length = 0; body.textContent = ""; el("h2", "", body, "Character Collection");
      var list = el("div", "co-grid", body);
      var all = DB.getAll(); all.splice(all.map(function (c) { return c.id; }).indexOf("jjk.megumi") + 1, 0, DB.get("jjk.mahoraga"));
      var ct = DB.get("wuwa.cartethyia"); all.splice(all.map(function (c) { return c.id; }).indexOf(ct.id) + 1, 0, Object.assign({}, ct, { id: "wuwa.cartethyia.fleurdelys", name: "Fleurdelys" }));
      all.forEach(function (c) {
        var b = el("button", "", list); b.setAttribute("data-id", c.id); b.style.setProperty("--ga", (CONFIG[c.id] || {}).color || "#6d5bb0");
        mount(el("span", "", b), c.id, "portrait"); el("b", "", b, c.name);
        b.onclick = function () { detail(c.id); };
      });
    }
    function detail(id) {
      var c = DB.get(id === "wuwa.cartethyia.fleurdelys" ? "wuwa.cartethyia" : id), s = c.baseStats; if (id !== c.id) c = Object.assign({}, c, { name: "Fleurdelys" }); current = id; body.textContent = ""; el("h2", "", body, c.name);
      var cols = el("div", "co-detail", body), art = el("div", "co-full", el("div", "", cols)), side = el("div", "", cols);
      mount(art, id, "full");
      el("p", "", side, c.gameName + ", " + c.element + ", " + (c.metadata.roleLabel || String(c.primaryRole).replace(/_/g, " ")) + ", " + c.rarity + "-star");
      if (c.metadata.placeholderKit) el("p", "", side, c.description);
      el("p", "", side, "HP " + s.hp + " · ATK " + s.atk + " · DEF " + s.def + " · SPD " + s.spd);
      var msg;
      function say(t) { msg.textContent = t; }
      var bar = el("progress", "", side); bar.max = 100; bar.hidden = true;
      var controls = [], busy = false;
      function live() { return screen && screen.box === box && current === id; }
      function apply(kind, value, text) {
        busy = true; refresh(); bar.hidden = false; bar.removeAttribute("value"); say("Saving…");
        save(id, kind, value, function (p) { if (live()) { bar.value = p; say("Uploading " + p + "%"); } }, function (err) {
          if (!live()) return;
          busy = false; bar.hidden = true; refresh(); say(err || text);
        });
      }
      KINDS.forEach(function (kind) {
        var label = kind === "full" ? "Full-body artwork" : "Portrait", f = el("fieldset", "", side); el("legend", "", f, label);
        var input = el("input", "", f); input.type = "url"; input.placeholder = "Image URL"; input.setAttribute("aria-label", label + " URL");
        el("button", "", f, "Use URL").onclick = function () {
          var u = input.value.trim();
          if (!validUrl(u)) return say("Enter an http(s) image URL or a relative image path.");
          say("Loading image…");
          load(u, function (ok) { if (live()) { if (ok) apply(kind, u, "Image shared with all players."); else say("That URL did not load as an image."); } });
        };
        var up = el("label", "co-file", f, "Upload"), file = el("input", "", up); file.type = "file"; file.accept = "image/png,image/jpeg,image/webp,image/gif";
        file.onchange = function () {
          if (!file.files[0]) return;
          say("Preparing image…");
          readFile(file.files[0], kind === "full" ? 900 : 448, function (out, err) { if (live()) { if (out) apply(kind, out, "Image shared with all players."); else say(err); } });
          file.value = "";
        };
        var reset = el("button", "", f, "Restore default"); reset.onclick = function () { apply(kind, null, "Default restored for all players."); };
        controls.push({ box: f, reset: reset, kind: kind });
      });
      var who = el("p", "", side); who.style.wordBreak = "break-all";
      msg = el("p", "", side); msg.setAttribute("role", "status");
      function refresh() {
        controls.forEach(function (c) { c.box.hidden = !net.admin; c.box.disabled = busy || !net.online; c.reset.disabled = !store.isCustom(id, c.kind); });
        who.textContent = [net.state, net.admin ? "" : "Shared images can only be changed by an admin." + (net.uid ? " Your player ID: " + net.uid : "")].join(" ");
      }
      listeners.length = 0; listeners.push(refresh); refresh();
      back.focus();
    }
    box.onkeydown = function (e) { e.stopPropagation(); if (e.key === "Escape") back.onclick(); };
    store.start(); grid(); back.focus();
    return true;
  }

  var card = doc.querySelector("#nvGachaHub .gh-card.coll");
  if (card) {
    [".gh-soon", ".gh-lock", ".gh-plan"].forEach(function (q) { var n = card.querySelector(q); if (n) n.remove(); });
    card.querySelector(".gh-cd").textContent = "View your characters and set their artwork.";
    el("button", "ga-play-coll", card, "Open collection").onclick = open;
  }

  /* Sync only while the player is in Gacha Arena. */
  var enter = doc.getElementById("nvGacha"), leave = doc.getElementById("nvBack2");
  store.start(); /* bản độc lập: vào thẳng Gacha Arena */
  if (leave) leave.addEventListener("click", function () { store.stop(); });

  /* ---- tests: GachaArena.DevTests.runImages() (in-memory fake only, never real Firebase) ---- */
  function runImages() {
    var results = [], A = ids[0], U = "https://example.com/a.png", V = "img/b.webp";
    function fake() {
      var f = { db: {}, subs: [], isAdmin: true, isOnline: true,
        admin: function () { return f.isAdmin; }, online: function () { return f.isOnline; },
        subscribe: function (cb) { f.subs.push(cb); cb(f.db); return function () { f.subs.splice(f.subs.indexOf(cb), 1); }; },
        write: function (key, kind, rec, done) { var n = f.db[key] = f.db[key] || {}; if (rec) n[kind] = rec; else delete n[kind]; f.subs.forEach(function (cb) { cb(f.db); }); done(); } };
      return f;
    }
    function mem() { var m = {}; return { getItem: function (k) { return m[k] || null; }, setItem: function (k, v) { m[k] = v; } }; }
    function mk(b, c) { var s = createStore(b, ids, {}, c || mem(), function () {}); s.start(); return s; }
    function put(s, url) { var out = "none"; s.set(A, "portrait", url, null, function (e) { out = e || ""; }); return out; }
    function t(name, fn) { try { if (!fn()) throw new Error("assertion failed"); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: e.message }); } }
    t("7A.1 metadata", function () { var b = fake(); put(mk(b), U); var r = b.db[fbKey(A)].portrait; return r.url === U && r.t > 0 && fbKey(A).indexOf(".") < 0; });
    t("7A.1 replacement", function () { var s = mk(fake()); put(s, U); put(s, V); return s.get(A, "portrait") === V; });
    t("7A.1 restoration", function () { var s = mk(fake()); put(s, U); s.restore(A, "portrait", function () {}); return s.get(A, "portrait") === "" && !s.isCustom(A, "portrait"); });
    t("7A.1 synchronization and cleanup", function () { var b = fake(), x = mk(b), y = mk(b); put(x, U); var seen = y.get(A, "full") === U; y.stop(); put(x, V); return seen && y.get(A, "full") === U && b.subs.length === 1; });
    t("7A.1 unauthorized", function () { var b = fake(); b.isAdmin = false; var s = mk(b); return put(s, U) !== "" && !b.db[fbKey(A)]; });
    t("7A.1 offline fallback", function () { var b = fake(), c = mem(); put(mk(b, c), U); var off = fake(); off.isOnline = false; off.subscribe = function () { return function () {}; }; var s = mk(off, c); return s.get(A, "portrait") === U && put(s, V) !== ""; });
    t("7A.1 invalid values", function () { var s = mk(fake()); return ["", "javascript:alert(1)", "data:image/png;base64," + new Array(MAX_DATA).join("A")].every(function (u) { return put(s, u) !== ""; }); });
    t("7A.1 missing image", function () { return mk(fake()).get(A, "full") === ""; });
    t("7A.1 failed URL loads once", function () {
      var made = 0, l = createLoader(function () { made++; var self = this; Object.defineProperty(this, "src", { set: function () { self.onerror(); } }); });
      l(U, function () {}); l(U, function () {}); return made === 1;
    });
    t("7A.1 character IDs", function () { return Object.keys(CONFIG).sort().join() === ids.slice().sort().join(); });
    t("8A every character can hold shared portrait and full artwork", function () {
      var b = fake(), x = mk(b), y = mk(b);
      return ids.every(function (id) { return KINDS.every(function (k) { var u = "img/" + id + "-" + k + ".png", err = "none"; x.set(id, k, u, null, function (e) { err = e || ""; }); return err === "" && y.get(id, k) === u; }); });
    });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }

  var ns = {}; Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.Images = Object.freeze({ config: CONFIG, mount: mount, get: source, open: open, close: close });
  var prev = base.DevTests.runAll;
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runImages: runImages, runAll: function () {
    var p = prev(), u = runImages();
    return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, results: (p.results || []).concat(u.results) });
  } }));
  root.GachaArena = Object.freeze(ns);
})(window);
