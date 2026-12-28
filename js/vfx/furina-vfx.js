
/* Furina combat VFX: visual only. One canvas inside #gaBattle; every frame is a function of time, so skip/cancel just removes it. */
(function (root) {
  "use strict";
  var PI = Math.PI, TAU = PI * 2, NAVY = "3,16,44", SAPH = "38,104,220", CYAN = "112,218,255", WHITE = "238,250,255", GOLD = "240,205,120";
  var KIND = { "furina.basic": { dur: 1.5, hit: .6 }, "furina.skill": { dur: 4.6, hit: 2.7 }, "furina.ult": { dur: 7, hit: 4.7 } };
  function c(rgb, a) { return "rgba(" + rgb + "," + Math.max(0, Math.min(1, a)) + ")"; }
  function seg(t, a, b) { return Math.max(0, Math.min(1, (t - a) / (b - a))); }
  function ease(p) { return 1 - Math.pow(1 - p, 3); }
  function rnd(i) { var v = Math.sin(i * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); }

  function play(o) {
    var doc = root.document, box = o.box, K = KIND[o.skillId], lv = o.level;
    if (!K || !box || lv === "off" || doc.documentElement.classList.contains("fx-off")) return null;
    var calm = lv !== "full" || !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var cv = doc.createElement("canvas"), g = cv.getContext && cv.getContext("2d"); if (!g) return null;
    var br = box.getBoundingClientRect(), W = br.width || root.innerWidth || 360, H = br.height || root.innerHeight || 640, dpr = Math.min(1.5, root.devicePixelRatio || 1);
    cv.className = "fu-vfx"; cv.setAttribute("aria-hidden", "true"); cv.width = W * dpr; cv.height = H * dpr;
    cv.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;z-index:29;pointer-events:none";
    box.appendChild(cv);
    function pt(id, fx, fy) {
      var e = id && o.cardEl(id), r = e && e.getBoundingClientRect();
      return r && r.width ? { x: r.left - br.left + r.width / 2, y: r.top - br.top + r.height / 2 } : { x: W * fx, y: H * fy };
    }
    var me = pt(o.actorId, .5, o.team === "B" ? .28 : .68), dir = o.team === "B" ? 1 : -1;
    var foes = (o.targets || []).map(function (id, i) { return pt(id, .2 + .2 * i, o.team === "B" ? .68 : .28); });
    if (!foes.length) foes = [{ x: W / 2, y: H / 2 + dir * H * .22 }];
    var mid = foes.reduce(function (a, f) { return { x: a.x + f.x / foes.length, y: a.y + f.y / foes.length }; }, { x: 0, y: 0 });
    var S = Math.max(.6, Math.min(1.35, Math.min(W, H) / 560)), N = calm ? .45 : W < 600 ? .65 : 1, speed = calm ? .55 : 1;

    function add() { g.globalCompositeOperation = "lighter"; }
    function normal() { g.globalCompositeOperation = "source-over"; }
    function ell(x, y, rx, ry, col, w) { g.beginPath(); g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
    function glow(x, y, r, rgb, a) { if (r <= 0 || a <= 0) return; var q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c(rgb, a)); q.addColorStop(1, c(rgb, 0)); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
    function drop(x, y, r, ang, a) { g.save(); g.translate(x, y); g.rotate(ang); g.beginPath(); g.moveTo(-r * 3, 0); g.quadraticCurveTo(0, -r, r, 0); g.quadraticCurveTo(0, r, -r * 3, 0); g.fillStyle = c(CYAN, a); g.fill(); g.fillStyle = c(WHITE, a); g.fillRect(-r * .2, -r * .4, r * .7, r * .5); g.restore(); }
    function bubble(x, y, r, a) { ell(x, y, r, r, c(CYAN, a), 1.2); g.fillStyle = c(WHITE, a); g.beginPath(); g.arc(x - r * .35, y - r * .35, r * .22, 0, TAU); g.fill(); }
    /* tapered flowing ribbon along fn(u) */
    function ribbon(fn, head, len, width, a) {
      [[SAPH, 2.4, .45], [CYAN, 1.1, .8], [WHITE, .3, .95]].forEach(function (L) {
        var prev = null;
        for (var i = 0; i <= 22; i++) {
          var k = i / 22, u = head - len * (1 - k); if (u < 0 || u > 1) { prev = null; continue; }
          var p = fn(u); if (prev) { g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(p.x, p.y); g.lineCap = "round"; g.strokeStyle = c(L[0], a * L[2] * k); g.lineWidth = width * L[1] * Math.sin(PI * (.08 + k * .84)); g.stroke(); }
          prev = p;
        }
      });
    }
    function spiral(x, y, rad, rise, t, n, a) {
      for (var s = 0; s < n; s++) ribbon(function (u) { var q = u * TAU * 1.7 + s * TAU / n + t * 2.2, r = rad * (1 - u * .45); return { x: x + Math.cos(q) * r, y: y - u * rise + Math.sin(q) * r * .28 }; }, seg(t, s * .1, 1.2 + s * .1) * 1.5, .6, 5 * S, a);
    }
    function splash(x, y, p, size, seed) {
      if (p <= 0 || p >= 1) return; var a = 1 - p, e = ease(p), i;
      add(); glow(x, y, size * (.5 + e), CYAN, a * .7);
      for (i = 0; i < 3; i++) { var q = ease(seg(p, i * .12, 1)); ell(x, y + size * .2, size * q * (1.5 - i * .25), size * q * (.5 - i * .08), c(i ? CYAN : WHITE, a * .9), (3 - i) * S); }
      for (i = 0; i < 9; i++) { var dx = (i - 4) / 4 * size * (.4 + e * .7), hh = size * (1.1 - Math.abs(i - 4) * .14) * Math.sin(PI * Math.min(1, p * 1.25)); g.beginPath(); g.moveTo(x + dx * .3, y + size * .2); g.quadraticCurveTo(x + dx * .6, y - hh, x + dx, y - hh * .65); g.strokeStyle = c(i % 2 ? CYAN : WHITE, a * .85); g.lineWidth = 4 * S * a; g.stroke(); }
      for (i = 0; i < 26 * N; i++) { var an = -PI * rnd(i + seed), v = size * (1 + rnd(i + seed + 50) * 1.6), vx = Math.cos(an) * v, vy = Math.sin(an) * v; drop(x + vx * p, y + vy * p + size * 2.2 * p * p, (1.5 + rnd(i) * 2.5) * S, Math.atan2(vy + size * 4.4 * p, vx), a); }
    }
    function shoot(from, to, p, bend, w) {
      if (p <= 0 || p >= 1.35) return;
      var cx = (from.x + to.x) / 2 + bend, cy = (from.y + to.y) / 2 - Math.abs(bend) * .4;
      function f(u) { var v = 1 - u; return { x: v * v * from.x + 2 * v * u * cx + u * u * to.x, y: v * v * from.y + 2 * v * u * cy + u * u * to.y + Math.sin(u * 14) * 5 * S * v }; }
      add(); ribbon(f, p, .45, w, 1);
      if (p < 1) { var h = f(p); glow(h.x, h.y, w * 5, CYAN, .8); bubble(h.x, h.y, w * 1.5, 1); for (var i = 1; i < 8 * N; i++) { var q = f(Math.max(0, p - i * .045)); drop(q.x + (rnd(i) - .5) * w * 5, q.y + (rnd(i + 9) - .5) * w * 5, 2 * S, Math.atan2(to.y - from.y, to.x - from.x), 1 - i / 9); } }
    }
    function theatre(x, y, r, t, a) {
      add(); glow(x, y, r * 1.4, SAPH, a * .45);
      g.save(); g.translate(x, y); g.scale(1, .34);
      [[1, GOLD, 2.5], [.86, CYAN, 1.5], [.55, WHITE, 1]].forEach(function (L) { ell(0, 0, r * L[0], r * L[0], c(L[1], a), L[2]); });
      for (var i = 0; i < 12; i++) { var q = i * TAU / 12 + t * .8, px = Math.cos(q) * r * .7, py = Math.sin(q) * r * .7; g.save(); g.translate(px, py); g.rotate(q + PI / 2); g.beginPath(); g.moveTo(0, -r * .13); g.quadraticCurveTo(r * .1, r * .04, 0, r * .08); g.quadraticCurveTo(-r * .1, r * .04, 0, -r * .13); g.strokeStyle = c(i % 3 ? CYAN : GOLD, a); g.lineWidth = 2; g.stroke(); g.restore(); }
      g.restore();
    }
    function bubbles(x, y, spread, rise, t, a, n) { add(); for (var i = 0; i < n * N; i++) { var k = (t * (.25 + rnd(i) * .4) + rnd(i + 3)) % 1; bubble(x + (rnd(i + 7) - .5) * spread + Math.sin(t * 3 + i) * 6, y - k * rise, (1.5 + rnd(i + 11) * 5) * S, a * Math.sin(PI * k)); } }

    /* Salon Members, drawn in a 100 x 100 space centred on 0,0 */
    function body(x, y, s, a, draw, rgb) {
      if (a <= 0) return; add(); glow(x, y, 75 * s, rgb, .5 * a); normal(); g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha = a; g.lineCap = g.lineJoin = "round";
      var q = g.createLinearGradient(0, -45, 0, 45); q.addColorStop(0, c(WHITE, .97)); q.addColorStop(.45, c(rgb, .95)); q.addColorStop(1, c(SAPH, .9)); g.fillStyle = q; g.strokeStyle = q; draw(); g.restore();
    }
    function path(d, fill) { var p = new Path2D(d); if (fill) g.fill(p); g.lineWidth = 2; g.save(); g.strokeStyle = c(WHITE, .9); g.stroke(p); g.restore(); }
    function eye(x, y) { g.save(); g.fillStyle = c(NAVY, 1); g.beginPath(); g.arc(x, y, 3.5, 0, TAU); g.fill(); g.fillStyle = "#fff"; g.fillRect(x, y - 2, 2, 2); g.restore(); }
    function seahorse(t) {
      var w = Math.sin(t * 7) * 4;
      path("M-8-30C6-42 24-30 18-16L40-10L38-3L14-5C4 2 22 8 16 26C12 40-2 40-6 34C-20 46-28 24-12 22C-2 22-4 32-11 30C-10 34 4 36 6 24C8 10-14 6-14-10C-15-20-12-26-8-30Z", true);
      path("M-12-12Q" + (-34 - w) + " -6 -13 8Q-20-2-12-12Z", true);
      path("M-6-31L-10-46L0-36L6-48L9-34L20-40L15-27", false); eye(8, -22);
    }
    function usher(t) {
      for (var i = 0; i < 6; i++) { var x = -25 + i * 10, w = Math.sin(t * 6 + i) * 9; g.beginPath(); g.moveTo(x * .7, 8); g.quadraticCurveTo(x + w, 28, x * 1.4 - w, 36); g.quadraticCurveTo(x * 1.6, 44, x * 1.6 + 6, 37); g.lineWidth = 7; g.stroke(); }
      path("M-28 10C-34-34 34-34 28 10C16 20-16 20-28 10Z", true); eye(-10, -2); eye(10, -2);
      g.save(); g.translate(5, -24); g.rotate(.18); g.fillStyle = c(NAVY, 1); g.fillRect(-18, -2, 36, 5); g.fillRect(-11, -24, 22, 22); g.fillStyle = c(GOLD, 1); g.fillRect(-11, -9, 22, 4); g.restore();
    }
    function crab(t) {
      var snap = .25 + Math.abs(Math.sin(t * 8)) * .45;
      [-1, 1].forEach(function (s) {
        g.save(); g.scale(s, 1); g.lineWidth = 5;
        for (var i = 0; i < 3; i++) { g.beginPath(); g.moveTo(20, 8 + i * 6); g.quadraticCurveTo(40, 6 + i * 9, 40 + Math.sin(t * 9 + i) * 3, 26 + i * 7); g.stroke(); }
        g.lineWidth = 8; g.beginPath(); g.moveTo(22, 2); g.quadraticCurveTo(40, 2, 38, -16); g.stroke(); g.translate(38, -24);
        [-snap, snap].forEach(function (k) { g.save(); g.rotate(k); path("M-4 8C-16-6-8-24 2-26C0-14 6-4 4 8Z", true); g.restore(); }); g.restore();
      });
      path("M-30 6C-24-22 24-22 30 6C20 26-20 26-30 6Z", true); eye(-9, -6); eye(9, -6);
      g.fillStyle = c(GOLD, 1); path("M0-19L-14-27V-11ZM0-19L14-27V-11Z", true);
    }
    function burstAll(t, at, size) { foes.forEach(function (f, i) { splash(f.x, f.y, seg(t, at + i * .07, at + .9 + i * .07), size * S, i * 31); }); }

    function basic(t) {
      var fade = 1 - seg(t, .5, .8);
      add(); theatre(me.x, me.y + 24 * S, 46 * S, t, seg(t, 0, .2) * fade);
      for (var i = 0; i < 3; i++) ribbon(function (u) { var q = u * TAU + i * TAU / 3 + t * 5, r = 55 * S * (1 - u * .8); return { x: me.x + Math.cos(q) * r, y: me.y + Math.sin(q) * r * .7 }; }, t * 3, .7, 4 * S, fade);
      foes.forEach(function (f) { shoot(me, f, seg(t, .22, .6) + seg(t, .6, .8) * .35, 110 * S, 7 * S); });
      burstAll(t, .6, 52);
    }
    function skill(t) {
      var out = 1 - seg(t, 3.5, 4.3);
      normal(); g.fillStyle = c(NAVY, .42 * seg(t, 0, .4) * out); g.fillRect(0, 0, W, H);
      theatre(me.x, me.y + 30 * S, 120 * S * ease(seg(t, 0, .6)), t, out);
      add(); spiral(me.x, me.y + 30 * S, 85 * S, 170 * S, t, 3, out);
      bubbles(me.x, me.y + 30 * S, 240 * S, 230 * S, t, out, 34);
      [[seahorse, -1, .7, CYAN, "Surintendante Chevalmarin"], [usher, 0, 1.15, "120,160,255", "Gentilhomme Usher"], [crab, 1, 1.6, "90,235,235", "Mademoiselle Crabaletta"]].forEach(function (m, i) {
        var p = ease(seg(t, m[2], m[2] + .5)); if (!p) return;
        var hop = i === 2 ? -Math.abs(Math.sin(t * 6)) * 14 : Math.sin(t * (3 + i) + i * 2) * 9;
        var x = Math.max(50 * S, Math.min(W - 50 * S, me.x + m[1] * Math.min(125 * S, W * .3))), y = me.y + dir * (i === 1 ? 105 : 55) * S + (1 - p) * 70 * S + hop * S;
        var lunge = Math.sin(PI * seg(t, 2.2 + i * .15, 2.7 + i * .15)) * 28 * S;
        y += dir * lunge;
        body(x, y, S * (.4 + .6 * p), p * out, function () { m[0](t); }, m[3]);
        splash(x, y + 20 * S, seg(t, m[2], m[2] + .8), 42 * S, i * 7);
        add(); g.font = "italic 700 " + Math.round(11 * S + 1) + "px serif"; g.textAlign = "center"; g.fillStyle = c(GOLD, seg(t, m[2] + .1, m[2] + .4) * (1 - seg(t, m[2] + 1, m[2] + 1.4))); g.fillText(m[4], x, y - 52 * S);
        var f = foes[i % foes.length];
        [0, .28].forEach(function (d) { var a = 2.25 + i * .15 + d; shoot({ x: x, y: y }, d ? foes[(i + 1) % foes.length] : f, seg(t, a, a + .45) + seg(t, a + .45, a + .65) * .35, (i - 1 || .4) * 120 * S, (i === 1 ? 9 : 6) * S); });
      });
      burstAll(t, 2.75, 60); burstAll(t, 3.15, 95);
      add(); for (var k = 0; k < 40 * N; k++) { var f = foes[k % foes.length], q = seg(t, 3.1 + rnd(k) * .3, 4.6); if (q > 0) bubble(f.x + (rnd(k + 2) - .5) * 130 * S, f.y + (rnd(k + 4) - .5) * 60 * S - q * 70 * S, (1 + rnd(k) * 3) * S, 1 - q); }
    }
    function furina(x, y, s, a, t) {
      body(x, y, s, a, function () {
        var w = Math.sin(t * 3) * 6;
        path("M-10-6Q-20 26 " + (-38 - w) + " 58Q-18 46-6 54L0 30L6 54Q20 44 " + (38 + w) + " 60Q20 26 10-6Z", true);
        path("M-8 30L-10 74M8 30L13 72", false);
        path("M-9-6L-7 30H7L9-6Q0-12-9-6Z", true);
        path("M-9-4Q-30 4-40-" + (18 + w) + "M9-4Q22 12 30 24", false);
        path("M-15-26C-16-48 16-48 15-26Q22-4 " + (24 + w) + " 10Q8 2 10-18Q0-8-10-18Q-8 2 " + (-24 - w) + " 8Q-22-6-15-26Z", true);
        g.save(); g.translate(8, -44); g.rotate(.32); g.fillStyle = c(NAVY, 1); g.fillRect(-13, -2, 26, 4); g.fillRect(-8, -20, 16, 19); g.fillStyle = c(GOLD, 1); g.fillRect(-8, -8, 16, 3); g.restore();
      }, CYAN);
    }
    function ult(t) {
      var out = 1 - seg(t, 5.9, 7), dark = seg(t, 0, .7) * out, cx = W / 2, fy = H * .66, rise = ease(seg(t, .6, 1.7)), i;
      normal(); var bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, c("1,6,22", .96 * dark)); bg.addColorStop(1, c("6,40,92", .92 * dark)); g.fillStyle = bg; g.fillRect(0, 0, W, H);
      /* opera house: arches and stage floor */
      add(); for (i = 0; i < 3; i++) { var aw = W * (.46 - i * .09), top = H * (.2 + i * .06); g.beginPath(); g.moveTo(cx - aw, fy); g.lineTo(cx - aw, top + aw * .5); g.quadraticCurveTo(cx - aw, top, cx, top - 40 * S); g.quadraticCurveTo(cx + aw, top, cx + aw, top + aw * .5); g.lineTo(cx + aw, fy); g.strokeStyle = c(i ? CYAN : GOLD, rise * out * (.6 - i * .12)); g.lineWidth = (4 - i) * S; g.stroke(); }
      theatre(cx, fy + 45 * S, Math.min(W * .46, 270 * S) * rise, t, out);
      /* water curtains */
      [-1, 1].forEach(function (side) {
        for (var j = 0; j < 7; j++) { var bx = cx + side * (W * .52 - j * W * .035 * rise + (1 - rise) * -W * .5), sw = Math.sin(t * 2 + j) * 12 * S; g.beginPath(); g.moveTo(bx, 0); g.bezierCurveTo(bx + sw, H * .3, bx - sw, H * .6, bx + side * 30 * S + sw, H); g.strokeStyle = c(j % 2 ? SAPH : CYAN, .3 * rise * out); g.lineWidth = W * .028; g.stroke(); g.strokeStyle = c(WHITE, .35 * rise * out); g.lineWidth = 1.2; g.stroke(); }
      });
      var spot = seg(t, 1.3, 1.8) * out, sg = g.createLinearGradient(0, 0, 0, fy); sg.addColorStop(0, c(WHITE, .5 * spot)); sg.addColorStop(1, c(CYAN, .1 * spot)); g.fillStyle = sg; g.beginPath(); g.moveTo(cx - 18 * S, 0); g.lineTo(cx + 18 * S, 0); g.lineTo(cx + 115 * S, fy + 45 * S); g.lineTo(cx - 115 * S, fy + 45 * S); g.fill();
      var fx = cx, yy = fy - 40 * S - Math.sin(t * 2) * 5 * S;
      add(); spiral(fx, fy + 40 * S, 120 * S, 250 * S, t - 2, 4, seg(t, 2, 2.4) * out);
      furina(fx, yy, 1.5 * S * (.85 + .15 * ease(seg(t, 1.4, 2.2))), seg(t, 1.4, 1.9) * out, t);
      var cr = ease(seg(t, 2.7, 3.7)), ky = yy - 115 * S;
      if (cr) { add(); glow(fx, ky, 80 * S, GOLD, .45 * cr * out); ell(fx, ky + 16 * S, 46 * S * cr, 12 * S * cr, c(GOLD, out), 3 * S);
        for (i = 0; i < 7; i++) { var dx = (i - 3) * 15 * S * cr, hh = (i % 2 ? 22 : 38 - Math.abs(i - 3) * 4) * S * cr; g.beginPath(); g.moveTo(fx + dx - 8 * S, ky + 18 * S); g.quadraticCurveTo(fx + dx, ky, fx + dx, ky - hh); g.quadraticCurveTo(fx + dx, ky, fx + dx + 8 * S, ky + 18 * S); g.strokeStyle = c(i % 2 ? CYAN : WHITE, cr * out); g.lineWidth = 2.5 * S; g.stroke(); drop(fx + dx, ky - hh - 6 * S, 3 * S, PI / 2, cr * out); } }
      /* spectral audience */
      var au = ease(seg(t, 2.4, 3.8)); normal();
      for (i = 0; i < 26; i++) { var row = i % 2, ax = (i + .5) / 26 * W, ay = H - (row ? 58 : 24) * S * au + (1 - au) * 70 + Math.sin(t * 2.5 + i) * 4, r = (11 - row * 2) * S; g.beginPath(); g.arc(ax, ay - r * 1.9, r, 0, TAU); g.ellipse(ax, ay + r, r * 1.8, r * 2.1, 0, PI, TAU); g.fillStyle = c(row ? SAPH : NAVY, .75 * au * out); g.fill(); g.strokeStyle = c(CYAN, .5 * au * out); g.lineWidth = 1; g.stroke(); }
      bubbles(cx, H, W, H * .9, t, seg(t, 2.2, 3) * out, 55);
      add(); var ta = seg(t, 1.8, 2.3) * (1 - seg(t, 4.2, 4.6));
      g.font = "italic 700 " + Math.max(20, Math.min(46, W * .065)) + "px serif"; g.textAlign = "center"; g.shadowColor = c(CYAN, 1); g.shadowBlur = 18; g.fillStyle = c(WHITE, ta); g.fillText("Let the People Rejoice", cx, H * .13); g.shadowBlur = 0;
      /* great wave */
      var far = Math.hypot(W, H) * .65;
      for (i = 0; i < 4; i++) { var p = seg(t, 4 + i * .2, 5.6 + i * .2); if (p <= 0 || p >= 1) continue; var rad = far * ease(p), a = 1 - p;
        ell(cx, yy, rad, rad * .55, c(SAPH, a * .6), 34 * S * a); ell(cx, yy, rad, rad * .55, c(WHITE, a), 3 * S);
        for (var j = 0; j < 6; j++) ribbon(function (u) { var q = u * TAU / 3 + j * TAU / 6 + p * 2 + i, rr = rad * (1 + Math.sin(u * 12 + t * 6) * .06); return { x: cx + Math.cos(q) * rr, y: yy + Math.sin(q) * rr * .55 }; }, 1, 1, 6 * S * a, a);
        for (j = 0; j < 34 * N; j++) { var an = j / 34 * TAU / N + i; drop(cx + Math.cos(an) * rad * 1.05, yy + Math.sin(an) * rad * .58, 3 * S, an, a); } }
      splash(cx, fy, seg(t, 4.65, 6), 190 * S, 5); burstAll(t, 4.75, 100);
      if (!calm) { add(); g.fillStyle = c(WHITE, .5 * Math.sin(PI * seg(t, 4.6, 5))); g.fillRect(0, 0, W, H); }
      add(); var rain = seg(t, 5, 5.6) * out;
      for (i = 0; i < 90 * N && rain; i++) { var yr = (rnd(i) * H + (t - 5) * (70 + rnd(i + 1) * 110)) % H, xr = rnd(i + 2) * W + Math.sin(t + i) * 8; if (i % 4) drop(xr, yr, (1 + rnd(i + 3) * 2) * S, PI / 2, rain * .8); else bubble(xr, yr, 3 * S, rain); }
    }

    var draw = o.skillId === "furina.ult" ? ult : o.skillId === "furina.skill" ? skill : basic, raf = 0, t0 = null, dead = false;
    function stop() { if (dead) return; dead = true; if (raf) root.cancelAnimationFrame(raf); raf = 0; cv.remove(); }
    function frame(now) {
      if (dead) return; if (t0 === null) t0 = now; var t = (now - t0) / 1000 / speed;
      if (t >= K.dur || !cv.isConnected) return stop();
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); normal(); g.globalAlpha = 1; draw(t); normal();
      raf = root.requestAnimationFrame(frame);
    }
    raf = root.requestAnimationFrame(frame);
    return { stop: stop, dur: K.dur * speed * 1000, hit: K.hit * speed * 1000 };
  }
  root.GA_FurinaVFX = Object.freeze({ play: play });
})(typeof window !== "undefined" ? window : globalThis);
