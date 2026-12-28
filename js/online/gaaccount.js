
/* Phase 6: account (Firebase Auth). Dữ liệu đồng bộ: xem GASync (gachaUsers/{uid}); /gachaAccounts chỉ còn được đọc để chuyển đổi. Passwords are never stored. */
(function (W) {
  "use strict";
  var D = W.document, LS, META = "ayc_acc_meta";
  try { LS = W.localStorage; LS.getItem(META); } catch (e) { return; }
  var user = null, busy = false, note = "", box = null, fab, submitting = false, watching = false;
  function T(en, vi) { return LS.getItem("ayc_lang") === "en" ? en : vi; }
  function meta() { try { return JSON.parse(LS.getItem(META)) || {}; } catch (e) { return {}; } }
  function inGame() { return !!D.querySelector("#gaBattle,#gaPvp,#gaPve,#gaRank"); }
  function official() { return !!user && !user.isAnonymous; }
  function say(t) { note = t; draw(); }
  function fail(e) {
    var c = String((e && (e.code || e.message)) || "").toLowerCase();
    var M = [["email-already", "Email already registered. Use Log in.", "Email đã được đăng ký. Hãy bấm Đăng nhập."],
      ["credential-already", "Email already registered. Use Log in.", "Email đã được đăng ký. Hãy bấm Đăng nhập."],
      ["invalid-email", "Invalid email.", "Email không hợp lệ."], ["weak-password", "Password needs at least 6 characters.", "Mật khẩu cần ít nhất 6 ký tự."],
      ["wrong-password", "Wrong email or password.", "Sai email hoặc mật khẩu."], ["invalid-credential", "Wrong email or password.", "Sai email hoặc mật khẩu."], ["user-not-found", "Wrong email or password.", "Sai email hoặc mật khẩu."],
      ["too-many", "Too many attempts. Try again later.", "Thử quá nhiều lần. Hãy đợi một lát."],
      ["operation-not-allowed", "Email/Password sign-in is not enabled in Firebase.", "Chưa bật Email/Password trong Firebase."],
      ["permission", "Cloud Save denied. Add the Firebase Rules.", "Cloud Save bị từ chối. Cần thêm Firebase Rules."],
      ["unsaved", "Some changes are not on the server yet. Reconnect before logging out.", "Còn thay đổi chưa lên server. Hãy kết nối mạng rồi mới đăng xuất."],
      ["network", "No connection. Try again.", "Mất mạng. Hãy thử lại."]];
    var m = M.filter(function (x) { return c.indexOf(x[0]) >= 0; })[0];
    say("⚠ " + (m ? T(m[1], m[2]) : T("Failed: ", "Lỗi: ") + c));
  }
  function connect() {
    return W.AycFirebase.ensure().then(function () {
      var a = W.firebase.auth();
      user = a.currentUser; return a;
    });
  }
  /* Một listener đăng nhập duy nhất; việc đồng bộ dữ liệu nằm trong GASync. */
  function follow() {
    return connect().then(function (auth) {
      if (watching) return;
      watching = true;
      auth.onAuthStateChanged(function (u) { user = u; if (!submitting) W.GASync.authChanged(u); draw(); });
    });
  }

  function submit(kind, name, email, pass) {
    if (busy) return;
    if (!email || (kind !== "reset" && !pass) || (kind === "register" && !name)) return say("⚠ " + T("Fill in all fields.", "Hãy điền đủ thông tin."));
    say("…");
    submitting = kind !== "reset";
    connect().then(function (a) {
      if (kind === "reset") return a.sendPasswordResetEmail(email).then(function () { say("✓ " + T("Reset email sent (check spam).", "Đã gửi email đặt lại mật khẩu (xem cả thư rác).")); });
      if (kind === "login") return a.signInWithEmailAndPassword(email, pass).then(done);
      var cred = W.firebase.auth.EmailAuthProvider.credential(email, pass), u = a.currentUser;
      var made = u && u.isAnonymous ? u.linkWithCredential(cred) : a.createUserWithEmailAndPassword(email, pass);   /* linking keeps the UID */
      return made.then(function (r) {
        LS.setItem("GachaArena:Ranked:name", name); LS.setItem("ayc_online_name", name);
        return r.user.updateProfile({ displayName: name }).then(function () { return r.user.getIdToken(true); }).then(done);
      });
    }).catch(function (e) { submitting = false; fail(e); });
    function done() { var m = meta(); m.on = true; LS.setItem(META, JSON.stringify(m)); W.location.reload(); }
  }
  function logout() {
    if (busy) return;
    busy = true; say("…");
    W.GASync.logout().then(function () { busy = false; }, function (e) { busy = false; fail(e); });
  }

  function el(tag, parent, text, fn) { var n = D.createElement(tag); if (text) n.textContent = text; if (fn) { n.type = "button"; n.onclick = fn; } parent.appendChild(n); return n; }
  function field(w, label, type, auto) { var l = el("label", w, label), i = el("input", l); i.type = type; i.autocomplete = auto; return i; }
  var mode = "login", view = "";
  function profile(w) {
    var G = W.GachaArena, a = W.GAAdventure && W.GAAdventure.load(), s = W.GachaShop;
    if (s) { s.chip(w); el("p", w, T("Items owned: ", "Vật phẩm đã mua: ") + s.load().own.length); }
    if (G && G.PvE) el("p", w, "◆ " + G.PvE.progress().coins + " Arena Coins");
    if (a) { el("p", w, "⬢ " + a.credits + " Upgrade Credits"); el("p", w, "Adventure: " + a.cleared + "/20"); el("p", w, T("Adventure upgrade levels: ", "Tổng cấp nâng cấp Adventure: ") + Object.keys(a.up).reduce(function (n, k) { return n + a.up[k]; }, 0)); }
  }
  W.gaAccount = { open: function () { open(); }, official: function () { return official(); } };
  function label() { return "👤 " + (official() ? (user.displayName || user.email) + (W.GASync.state() === "synced" ? " ✓" : " …") : T("Account", "Tài khoản")); }
  function draw() {
    if (fab) fab.textContent = label();
    if (!box) return;
    var old = [].map.call(box.querySelectorAll("input"), function (i) { return i.value; });
    box.textContent = "";
    var w = el("div", box);
    el("button", w, "✕", function () { box.remove(); box = null; });
    if (official()) {
      el("h2", w, user.displayName || "Player");
      el("p", w, user.email);
      el("button", w, "👤 Profile", function () { view = view ? "" : "p"; draw(); });
      el("button", w, "🛒 Shop", function () { if (!W.GachaShop) return; box.remove(); box = null; W.GachaShop.open("all", open); });
      if (view) profile(w);
      el("p", w, T("Logged in. Sync status: ", "Đã đăng nhập. Đồng bộ: ") + W.GASync.label() + (W.GASync.error() ? " (" + W.GASync.error() + ")" : ""));
      el("button", w, T("Sync now", "Đồng bộ ngay"), function () { W.GASync.retry().then(draw).catch(fail); });
      if (W.GASync.hasConflict()) el("button", w, T("Resolve data conflict", "Xử lý khác biệt dữ liệu"), W.GASync.resolve);
      if (W.GASync.hasBackup()) el("button", w, T("Restore this device's old backup", "Khôi phục bản sao lưu cũ của máy này"), function () { W.GASync.restore(); });
      el("button", w, T("Log out", "Đăng xuất"), logout);
    } else {
      var reg = mode === "register";
      el("h2", w, reg ? T("Create account", "Đăng ký") : T("Log in", "Đăng nhập"));
      el("p", w, T("Not logged in. Playing as guest.", "Chưa đăng nhập. Đang chơi với tư cách khách."));
      var n = reg ? field(w, T("Player name", "Tên người chơi"), "text", "nickname") : null;
      if (n) n.maxLength = 16;
      var e = field(w, "Email", "email", "email"), p = field(w, T("Password", "Mật khẩu"), "password", reg ? "new-password" : "current-password");
      var all = w.querySelectorAll("input"); if (old.length === all.length) old.forEach(function (v, i) { all[i].value = v; });
      var go = function () { submit(mode, n ? n.value.replace(/[<>&"'`]/g, "").trim() : "", e.value.trim(), p.value); };
      p.onkeydown = function (ev) { if (ev.key === "Enter") go(); };
      el("button", w, reg ? T("Create account", "Đăng ký") : T("Log in", "Đăng nhập"), go);
      el("button", w, reg ? T("I have an account", "Đã có tài khoản") : T("Create account", "Tạo tài khoản mới"), function () { mode = reg ? "login" : "register"; note = ""; draw(); });
      if (!reg) el("button", w, T("Forgot password", "Quên mật khẩu"), function () { submit("reset", "", e.value.trim(), ""); });
    }
    el("p", w, note).setAttribute("role", "status");
  }
  function open() {
    if (box) return;
    box = el("div", D.body); box.id = "gaAcc"; box.setAttribute("data-noi18n", ""); box.setAttribute("data-nv-keep", ""); box.setAttribute("role", "dialog");
    box.onkeydown = function (e) { e.stopPropagation(); };
    note = ""; draw();
    connect().then(draw).catch(fail);
  }
  function boot() {
    el("style", D.head, "#gaAccBtn,#gaAcc button{font:700 14px/1.3 'Segoe UI',sans-serif;color:#f4effc;background:#17102e;border:2px solid #4b3d80;border-radius:12px;min-height:44px;padding:8px 12px;cursor:pointer}" +
      "#gaAccBtn{position:fixed;left:8px;bottom:calc(8px + env(safe-area-inset-bottom,0px));z-index:2147483150;max-width:60vw;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}" +
      "#gaAcc{position:fixed;inset:0;z-index:2147483300;overflow:auto;background:rgba(7,5,15,.94);color:#f4effc;font:14px/1.4 'Segoe UI',sans-serif;padding:max(16px,env(safe-area-inset-top,0px)) 12px}" +
      "#gaAcc>div{max-width:360px;margin:auto;display:flex;flex-direction:column;gap:10px;overflow-wrap:anywhere}#gaAcc>div>button:first-child{align-self:flex-end}#gaAcc h2,#gaAcc p{margin:0}" +
      "#gaAcc input{display:block;box-sizing:border-box;width:100%;margin-top:4px;font-size:16px;padding:10px;border-radius:10px;border:2px solid #4b3d80;background:#0d0a1c;color:#fff}#gaAcc :focus-visible{outline:3px solid #ffd34d}");
    fab = el("button", D.body, " ", open); fab.id = "gaAccBtn"; fab.setAttribute("data-noi18n", ""); fab.setAttribute("data-nv-keep", "");
    draw();
    if (meta().on) follow().then(draw).catch(fail);
    setInterval(function () {
      fab.hidden = inGame(); fab.textContent = label();
      if (meta().on && !watching) follow().catch(function () {});          /* Firebase chưa tải được: thử lại */
    }, 3000);
    W.addEventListener("ga-sync", function () { if (box && official()) draw(); });
  }
  if (D.readyState === "complete") boot(); else W.addEventListener("load", boot);
})(window);
