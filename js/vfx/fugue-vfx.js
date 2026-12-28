
/* Fugue VFX module: one canvas, visual only. It never touches battle state. */
(function (W) {
  var cv, cx, raf = 0, list = [], superAt = 0, timers = [];
  var JADE = "#ff3b1f", BLUE = "#ff7a18", VIO = "#ffb52e", PALE = "#fff3d6", TAU = Math.PI * 2;
  function level() { var V = W.GachaArena && W.GachaArena.CombatVFX, l = V ? V.Settings.get() : "full"; return l === "off" || (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) ? 0 : l === "reduced" || W.innerWidth < 640 ? 0.5 : 1; }
  function clear() { cancelAnimationFrame(raf); raf = 0; list = []; superAt = 0; timers.forEach(clearTimeout); timers = []; if (cv) cv.remove(); cv = null; }
  function scene(delay, dur, draw) {
    if (!level()) return;
    if (!cv) {
      cv = document.createElement("canvas"); cv.className = "fg-cv"; cv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:10050";
      var d = Math.min(W.devicePixelRatio || 1, 1.5); cv.width = W.innerWidth * d; cv.height = W.innerHeight * d; (document.querySelector("#gaBattle") || document.body).appendChild(cv); cx = cv.getContext("2d"); cx.scale(d, d);
    }
    list.push({ at: performance.now() + delay, dur: dur, draw: draw }); if (!raf) raf = requestAnimationFrame(frame);
  }
  function frame(now) {
    if (!cv || !cv.isConnected || !level()) return clear();
    cx.clearRect(0, 0, W.innerWidth, W.innerHeight);
    list = list.filter(function (s) { var p = (now - s.at) / s.dur; if (p >= 1) return false; if (p >= 0) { cx.save(); cx.globalCompositeOperation = "lighter"; s.draw(p, now / 1000); cx.restore(); } return true; });
    if (list.length) raf = requestAnimationFrame(frame); else clear();
  }
  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(v) { v = cl(v); return 1 - Math.pow(1 - v, 3); }
  function env(p, a, b) { return cl(Math.min(p / a, (1 - p) / b)); }
  function glow(x, y, r, col, a) { if (r <= 0 || a <= 0) return; var g = cx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, "transparent"); cx.globalAlpha = cl(a); cx.fillStyle = g; cx.fillRect(x - r, y - r, r * 2, r * 2); }
  function flame(x, y, s, t, a, col) {
    glow(x, y, s * 2, col || JADE, a * 0.5);
    [[1, col || JADE], [0.65, BLUE], [0.35, PALE]].forEach(function (k, i) { var r = s * k[0], w = Math.sin(t * 9 + x + i) * r * 0.5; cx.globalAlpha = cl(a); cx.fillStyle = k[1]; cx.beginPath(); cx.moveTo(x + w, y - r * 2.2); cx.bezierCurveTo(x + r * 0.2, y - r, x + r * 1.3, y, x, y + r * 0.8); cx.bezierCurveTo(x - r * 1.3, y, x - r * 0.5, y - r, x + w, y - r * 2.2); cx.fill(); });
  }
  /* A layered tail: soft violet rim, jade body, pale core. */
  function tail(x, y, ang, len, sway, a) {
    if (len < 2 || a <= 0) return;
    cx.save(); cx.translate(x, y); cx.rotate(ang);
    var g = cx.createLinearGradient(0, 0, 0, -len); g.addColorStop(0, "#c4150c11"); g.addColorStop(0.55, JADE); g.addColorStop(0.85, VIO); g.addColorStop(1, PALE);
    [[0.2, 0.35], [0.13, 0.55], [0.045, 0.9]].forEach(function (k) { var w = len * k[0], s = sway * len * 0.28; cx.globalAlpha = a * k[1]; cx.fillStyle = g; cx.beginPath(); cx.moveTo(0, 0); cx.bezierCurveTo(-w, -len * 0.3, -w + s, -len * 0.7, s * 1.3, -len); cx.bezierCurveTo(w + s * 1.4, -len * 0.7, w, -len * 0.3, 0, 0); cx.fill(); });
    cx.restore();
  }
  function tails(x, y, len, t, open, a) { for (var i = 0; i < 9; i++) { var o = ease(open * 1.8 - i * 0.1); tail(x, y, (i - 4) * 0.34 * o, len * o * (1 - Math.abs(i - 4) * 0.035), Math.sin(t * 2.2 + i * 0.9), a); } }
  function path(pts) { cx.beginPath(); pts.forEach(function (q, i) { cx[i ? "lineTo" : "moveTo"](q[0], q[1]); }); }
  function fox(x, y, s, a) {
    glow(x, y, s * 1.6, VIO, a * 0.5); cx.save(); cx.translate(x, y); cx.scale(s / 50, s / 50); cx.globalAlpha = cl(a); cx.lineJoin = "round";
    path([[-42, -52], [-14, -20], [0, -26], [14, -20], [42, -52], [36, 0], [46, 10], [18, 22], [0, 46], [-18, 22], [-46, 10], [-36, 0]]); cx.closePath(); cx.fillStyle = "#a3170c99"; cx.fill(); cx.strokeStyle = JADE; cx.lineWidth = 2.5; cx.stroke();
    cx.strokeStyle = PALE; cx.lineWidth = 3; [-1, 1].forEach(function (m) { path([[m * 27, -3], [m * 16, 6], [m * 7, 6]]); cx.stroke(); path([[m * 35, -40], [m * 29, -14], [m * 18, -20]]); cx.stroke(); }); path([[0, -18], [-6, -8], [0, 2], [6, -8], [0, -18]]); cx.stroke();
    cx.restore();
  }
  /* Ancient seal: two rotating polygons with characters, not a plain circle. */
  function seal(x, y, r, rot, a, squash) {
    if (r < 3 || a <= 0) return; cx.save(); cx.translate(x, y); cx.scale(1, squash || 1); cx.rotate(rot); cx.globalAlpha = cl(a); cx.lineWidth = 1.4;
    [[r, 8, JADE], [r * 0.78, 4, VIO], [r * 0.78, 4, VIO], [r * 0.5, 9, BLUE]].forEach(function (k, j) { var o = j === 2 ? TAU / 8 : 0, pts = []; for (var i = 0; i <= k[1]; i++) pts.push([Math.cos(i / k[1] * TAU + o) * k[0], Math.sin(i / k[1] * TAU + o) * k[0]]); cx.strokeStyle = k[2]; path(pts); cx.stroke(); });
    cx.fillStyle = PALE; cx.font = Math.max(8, r * 0.13) + "px serif"; cx.textAlign = "center"; "狐灵云火符仙命归".split("").forEach(function (c) { cx.rotate(TAU / 8); cx.fillText(c, 0, -r * 0.86); }); cx.restore();
  }
  function petals(x, y, n, rad, p, a) { for (var i = 0; i < n; i++) { var q = i * 2.399, d = rad * ease(p) * (0.55 + (i % 5) * 0.11); cx.save(); cx.translate(x + Math.cos(q) * d, y + Math.sin(q) * d + p * p * 50); cx.rotate(q + p * 5); cx.globalAlpha = cl(a); cx.fillStyle = [JADE, VIO, BLUE, PALE][i % 4]; cx.beginPath(); cx.ellipse(0, 0, 7 * (1 - p * 0.5), 2.5, 0, 0, TAU); cx.fill(); cx.restore(); } }
  function paw(x, y, a) { glow(x, y, 36, JADE, a * 0.6); cx.globalAlpha = cl(a); cx.fillStyle = PALE; [[0, 7, 11, 9], [-14, -6, 5, 7], [-5, -13, 5, 7], [6, -13, 5, 7], [15, -6, 5, 7]].forEach(function (k) { cx.beginPath(); cx.ellipse(x + k[0], y + k[1], k[2], k[3], 0, 0, TAU); cx.fill(); }); }
  function cracks(x, y, r, a) { cx.globalAlpha = cl(a); cx.strokeStyle = JADE; cx.lineWidth = 2; for (var i = 0; i < 7; i++) { var q = i * 0.9, pts = [[x, y]]; for (var k = 1; k < 5; k++) pts.push([x + Math.cos(q + Math.sin(i * 7 + k * 5) * 0.3) * r * k / 4, y + Math.sin(q + Math.sin(i * 7 + k * 5) * 0.3) * r * k / 11]); path(pts); cx.stroke(); } }
  function wave(x, y, r, a) { cx.globalAlpha = cl(a); [[JADE, 6, 1], [VIO, 3, 0.8], [PALE, 1, 0.62]].forEach(function (k) { cx.strokeStyle = k[0]; cx.lineWidth = k[1]; cx.beginPath(); cx.ellipse(x, y, r * k[2], r * k[2] * 0.45, 0, 0, TAU); cx.stroke(); }); }
  function arc(A, B, u, bend) { var mx = (A.cx + B.cx) / 2 - (B.cy - A.cy) * bend, my = (A.cy + B.cy) / 2 + (B.cx - A.cx) * bend, v = 1 - u; return [v * v * A.cx + 2 * v * u * mx + u * u * B.cx, v * v * A.cy + 2 * v * u * my + u * u * B.cy]; }
  function stream(A, B, u, bend, size, t, a) { for (var i = 14; i >= 0; i--) { var q = cl(u - i * 0.022), c = arc(A, B, q, bend); flame(c[0] + Math.sin(q * 18 + t * 8) * i * 0.6, c[1], size * (1 - i / 18), t, a * (1 - i / 16), i % 3 ? JADE : VIO); } }
  function burst(B, n, r) { return function (p, t) { var x = B.cx, y = B.cy, a = 1 - p; glow(x, y, r * (0.5 + p), JADE, a * 0.7); wave(x, y + 20, r * 1.4 * ease(p), a); petals(x, y, n, r * 1.3, p, a); for (var i = 0; i < 5; i++) flame(x + Math.cos(i * 1.26) * r * 0.6 * ease(p), y + Math.sin(i * 1.26) * r * 0.4 - p * 30, 9 * a, t, a); }; }

  function basic(A, T, n) {
    scene(0, 380, function (p, t) { var x = A.cx + 25, y = A.cy; flame(x, y, 16 * ease(p), t, env(p, 0.2, 0.15)); for (var i = 0; i < 6; i++) { var q = i + p * 5; seal(x + Math.cos(q) * 34 * (1.3 - p * 0.5), y + Math.sin(q) * 22, 8, q, env(p, 0.2, 0.15)); } });
    T.forEach(function (B) {
      scene(320, 430, function (p, t) { var u = p * p * (3 - 2 * p), h = arc(A, B, u, 0.28); stream(A, B, u, 0.28, 12, t, 1); fox(h[0], h[1], 22, env(p, 0.15, 0.1)); });
      scene(750, 650, burst(B, Math.round(26 * n), 70));
      scene(800, 900, function (p) { paw(B.cx, B.cy, env(p, 0.1, 0.5)); for (var i = 0; i < 14 * n; i++) glow(B.cx + Math.sin(i * 9) * 55, B.cy + Math.cos(i * 5) * 40 - p * 45, 4, PALE, (1 - p) * 0.8); });
    });
  }
  function skill(A, T, n) {
    scene(0, 1500, function (p, t) {
      var a = env(p, 0.15, 0.2), x = A.cx, y = A.cy;
      seal(x, y + 45, 80 * ease(p * 3), t * 0.8, a, 0.34); fox(x, y - 55, 55 * ease(p * 2.5 - 0.3), a * 0.65); tails(x, y + 25, 130, t, p * 1.7 - 0.2, a * 0.8); flame(x + 28, y - 5, 14 * ease(p * 4), t, a);
    });
    T.forEach(function (B) {
      [-0.35, 0.05, 0.4].forEach(function (bend, i) { scene(550 + i * 90, 550, function (p, t) { stream(A, B, ease(p), bend, 8, t, env(p, 0.1, 0.2)); }); });
      scene(1000, 800, function (p, t) { var a = env(p, 0.2, 0.3); for (var s = 0; s < 2; s++) for (var i = 0; i < 22; i++) { var q = i * 0.22 + p * 9 + s * Math.PI; glow(B.cx + Math.cos(q) * 62, B.cy + 55 - i * 5 * ease(p * 1.6), 8 - i * 0.2, s ? VIO : JADE, a); } fox(B.cx, B.cy - 80 - 8 * p, 24 * ease(p * 2.5), a); });
      scene(1480, 800, function (p, t) { var a = 1 - p; glow(B.cx, B.cy, 110, JADE, env(p, 0.15, 0.85) * 0.55); seal(B.cx, B.cy + 50, 45 + 50 * ease(p), -t, a, 0.34); petals(B.cx, B.cy, Math.round(20 * n), 95, p, a); });
    });
  }
  function ult(A, T, n) {
    var w = W.innerWidth, h = W.innerHeight, S = Math.min(w, h), C = { cx: w / 2, cy: h * 0.42 };
    scene(0, 3900, function (p) { var g = cx.createRadialGradient(A.cx, A.cy, 40, A.cx, A.cy, Math.max(w, h)); g.addColorStop(0, "transparent"); g.addColorStop(0.35, "#210403bb"); g.addColorStop(1, "#0e0202ee"); cx.globalCompositeOperation = "source-over"; cx.globalAlpha = env(p, 0.12, 0.2) * 0.9; cx.fillStyle = g; cx.fillRect(0, 0, w, h); });
    /* 1: opening */
    scene(0, 1100, function (p, t) { var a = env(p, 0.2, 0.2); glow(A.cx, A.cy, 100, JADE, a * 0.65); seal(A.cx, A.cy + 40, 90 * ease(p), t, a, 0.34); for (var i = 0; i < 24 * n; i++) flame(w * ((i * 0.618) % 1), h - (p * h * 0.7 + i * 37 % (h * 0.4)), 4 + i % 4, t, a * 0.8, i % 2 ? JADE : VIO); });
    /* 2 and 3: nine tails, spirit fox, gathering */
    scene(650, 1750, function (p, t) {
      var a = env(p, 0.08, 0.06), x = C.cx, y = C.cy, g = ease((p - 0.55) / 0.45);
      tails(x, y + S * 0.16, S * 0.56, t, p * 1.6, a * 0.55);
      if (p > 0.45) { seal(x, y, S * 0.34, t * 0.7, g * a * 0.7); seal(x, y, S * 0.22, -t * 1.3, g * a * 0.45); for (var i = 0; i < 40 * n; i++) { var u = (p * 2.6 + i * 0.137) % 1, q = i * 2.399, d = S * 0.55 * (1 - u); glow(x + Math.cos(q + u * 2) * d, y + Math.sin(q + u * 2) * d, 6, i % 2 ? PALE : JADE, u * a); } for (var k = 0; k < 3; k++) { var v = (p * 3 + k / 3) % 1; wave(x, y, S * 0.45 * (1 - v), v * g * a); } glow(x, y, S * 0.14 * g, JADE, g * a * 0.35); }
      cx.globalCompositeOperation = "source-over"; fox(x, y, S * 0.15 * ease(p * 2 - 0.4), a);
    });
    /* 4: divine strike; impact lands as the damage numbers start */
    T.forEach(function (B, j) {
      scene(2350, 500, function (p, t) { var u = p * p, c = arc(C, B, u, j % 2 ? 0.2 : -0.2); stream(C, B, u, j % 2 ? 0.2 : -0.2, S * 0.028, t, 1); tail(c[0], c[1], Math.atan2(B.cy - C.cy, B.cx - C.cx) - Math.PI / 2, S * 0.18, Math.sin(t * 6), 0.8); fox(c[0], c[1], S * 0.07, 1); seal(c[0], c[1], S * 0.08, t * 6, 0.6); });
      scene(2830, 800, burst(B, Math.round(36 * n), 120));
      scene(2830, 1200, function (p) { cracks(B.cx, B.cy + 45, 130 * ease(p * 3), 1 - p); wave(B.cx, B.cy + 45, 190 * ease(p), 1 - p); });
    });
    /* 5: aftermath */
    scene(2900, 1300, function (p, t) { var a = 1 - p; for (var i = 0; i < 9; i++) for (var k = 0; k < 6 * n; k++) { var q = (i - 4) * 0.34, d = S * 0.06 * (k + 1); glow(C.cx + Math.sin(q) * d + Math.sin(k * 7 + i) * 30 * p, C.cy + S * 0.12 - Math.cos(q) * d - p * 60, 7, k % 2 ? VIO : JADE, a); } seal(C.cx, C.cy, S * 0.3, t * 0.3, a * a * 0.5); T.forEach(function (B) { flame(B.cx, B.cy + 35, 10 * a, t, a); }); });
  }
  W.gaFgFx = function (cat, A, T) { var n = level(); if (!n || !A) return; T = (T || []).filter(Boolean); (cat === "ultimate" ? ult : cat === "skill" ? skill : basic)(A, T, n); };
  function breakFx(B) {
    scene(0, 1200, function (p, t) { var a = env(p, 0.1, 0.35), x = B.cx, y = B.cy; for (var i = 0; i < 6; i++) { var q = i / 6 * TAU + p * 2, d = 110 - 55 * ease(p * 2); seal(x + Math.cos(q) * d, y + Math.sin(q) * d * 0.7, 12, q, a); } flame(x, y + 10, 26 * ease(p * 2.2 - 0.3), t, a); fox(x, y - 20, 30 * ease(p * 3), a * 0.8); cracks(x, y - 55, 80 * ease(p * 4), 1 - p); });
  }
  function atCard(card, fn) { var r = card.getBoundingClientRect(); if (r.width) fn({ cx: r.left + r.width / 2, cy: r.top + r.height / 2 }); }
  W.gaFgShatter = function (card) { atCard(card, function (B) { scene(0, 700, function (p) { fox(B.cx, B.cy, 34 + 30 * p, 1 - p); cracks(B.cx, B.cy, 100 * ease(p * 3), 1 - p); }); scene(120, 800, burst(B, 20, 85)); }); };
  /* Card state sync, called on every card refresh (local and online guest alike). */
  W.gaFgCard = function (card, ch) {
    function has(id) { return !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === id; }); }
    var pray = has("fg_pray"), be = pray || has("fg_open"), au = card.querySelector(":scope > .fg-au"), mark = has("fg_cloud") && has("ga_broken");
    if (be && !au) { au = document.createElement("span"); au.className = "fg-au"; au.innerHTML = '<i></i><i style="animation-delay:-.9s"></i><i style="animation-delay:-1.8s"></i><i style="animation-delay:-2.7s"></i>'; card.appendChild(au); }
    if (au) { if (!be) au.remove(); else { au.classList.toggle("fg-be", !pray); var b = au.querySelector("b"), want = pray || has("fg_sb"); if (want && !b) au.appendChild(document.createElement("b")); else if (!want && b) b.remove(); } }
    if (mark && !card.classList.contains("fg-mark")) atCard(card, breakFx);
    card.classList.toggle("fg-mark", mark); card.classList.toggle("fg-def", has("fg_def"));
  };
  /* Per damage number: aura reaction and queued Super Break. Display only. */
  W.gaFgHit = function (hit, B, A, actor) {
    var box = document.querySelector("#gaBattle"); if (!level() || !box || !B || !box.querySelector('.ga-card[data-c="hsr.fugue"]')) return;
    var me = actor && box.querySelector('.ga-team[data-t="' + actor.teamId + '"] .ga-card[data-c="' + actor.characterId + '"]');
    if (A && me && me.classList.contains("fg-pray")) scene(0, 450, function (p, t) { stream(A, B, ease(p), -0.18, 6, t, 1 - p); seal(A.cx, A.cy, 48 + 20 * p, t * 4, 1 - p); });
    if (!hit.superBreak) return;
    var now = performance.now(), wait = Math.max(0, superAt - now); if (wait > 1500) return; superAt = now + wait + 500;
    scene(wait, 850, function (p, t) {
      var a = env(p, 0.1, 0.3), x = B.cx - 120 + 240 * ease(p), y = B.cy + Math.sin(p * 6) * 14;
      seal(B.cx, B.cy, 62, t * 3, a); flame(x - 28, y, 9, t, a, VIO); fox(x, y, 24, a); if (p > 0.35) burst(B, 16, 75)((p - 0.35) / 0.65, t);
      cx.globalCompositeOperation = "source-over"; cx.globalAlpha = a; cx.textAlign = "center"; cx.font = "italic 900 " + (21 + 12 * (1 - ease(p * 4))) + "px sans-serif"; cx.lineWidth = 5; cx.strokeStyle = "#4a0600"; cx.strokeText("SUPER BREAK", B.cx, B.cy - 62 - 10 * p); cx.fillStyle = PALE; cx.shadowColor = VIO; cx.shadowBlur = 14; cx.fillText("SUPER BREAK", B.cx, B.cy - 62 - 10 * p);
    });
  };
  W.gaFgStats = function () { return { scenes: list.length, canvas: document.querySelectorAll(".fg-cv").length }; };
})(window);
