
(function (root) {
  "use strict";
  var TAU = Math.PI * 2, PINK = "#F472B6", PALE = "#E9D5FF", VIO = "#9333EA", BRI = "#C084FC", WHITE = "#FFF1FA", GOLD = "#FFD68A";
  var cv, g, W, H, raf = 0, list = [], low, calm;
  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(t, a, b) { return cl((t - a) / (b - a)); }
  function env(t, a, b, f) { f = f || 250; return Math.min(seg(t, a, a + f), 1 - seg(t, b - f, b)); }
  function ease(k) { return 1 - Math.pow(1 - k, 3); }
  function rnd(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function stop() { cancelAnimationFrame(raf); raf = 0; list = []; if (cv) cv.remove(); cv = null; }
  function ensure() {
    low = innerWidth < 700; calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (cv) return;
    cv = document.createElement("canvas"); cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:2147483300;pointer-events:none";
    var d = Math.min(devicePixelRatio || 1, low ? 1.25 : 1.6); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d;
    g = cv.getContext("2d"); g.setTransform(d, 0, 0, d, 0, 0); document.body.appendChild(cv);
  }
  function tick(now) {
    if (!g) return;
    g.clearRect(0, 0, W, H);
    list = list.filter(function (s) { var t = now - s.start; if (t >= s.dur) return false; if (t >= 0) { g.save(); try { s.draw(t); } catch (e) { g.restore(); console.warn("YaeFX", e); return false; } g.restore(); } return true; });
    if (list.length && !document.hidden) raf = requestAnimationFrame(tick); else stop();
  }
  function add(dur, draw, delay) { ensure(); list.push({ start: performance.now() + (delay || 0), dur: dur, draw: draw }); if (!raf) raf = requestAnimationFrame(tick); }
  function glow(x, y, r, col, a) { if (r <= 0 || a <= 0) return; var q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, "transparent"); g.save(); g.globalAlpha *= cl(a); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); }
  function line(pts, col, w, a) { g.save(); g.globalAlpha *= cl(a); g.strokeStyle = col; g.lineWidth = w; g.lineCap = g.lineJoin = "round"; g.beginPath(); pts.forEach(function (p, i) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); g.stroke(); g.restore(); }
  function jag(x1, y1, x2, y2, amp, seed) { var p = [[x1, y1]], n = 11, dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy) || 1; for (var i = 1; i < n; i++) { var k = i / n, o = (rnd(seed + i) - .5) * amp * Math.sin(k * Math.PI) * 2; p.push([x1 + dx * k - dy / L * o, y1 + dy * k + dx / L * o]); } p.push([x2, y2]); return p; }
  /* sét phân nhánh: glow hồng, viền tím, lõi trắng */
  function bolt(x1, y1, x2, y2, w, a, seed, br, grow) {
    var p = jag(x1, y1, x2, y2, Math.hypot(x2 - x1, y2 - y1) * .09, seed); p = p.slice(0, Math.max(2, Math.ceil(p.length * (grow == null ? 1 : grow))));
    g.save(); g.globalCompositeOperation = "lighter";
    line(p, PINK, w * 4, a * .22); line(p, VIO, w * 2, a * .75); line(p, WHITE, w * .6, a);
    for (var i = 0; i < br; i++) { var s = p[1 + (i * 3) % (p.length - 1)]; if (!s) continue; var q = jag(s[0], s[1], s[0] + (rnd(seed + i * 7) - .5) * w * 30, s[1] + rnd(seed + i) * w * 16, w * 4, seed + i * 31); line(q, BRI, w, a * .7); line(q, WHITE, w * .25, a); }
    g.restore();
  }
  function petal(x, y, s, rot, col, a) { g.save(); g.globalAlpha *= cl(a); g.translate(x, y); g.rotate(rot); g.scale(1, .55 + Math.abs(Math.sin(rot * 1.7)) * .45); g.fillStyle = col; g.beginPath(); g.moveTo(0, s); g.bezierCurveTo(-s, s * .2, -s * .7, -s, -s * .15, -s * .72); g.lineTo(0, -s * .48); g.lineTo(s * .15, -s * .72); g.bezierCurveTo(s * .7, -s, s, s * .2, 0, s); g.fill(); g.restore(); }
  function burst(x, y, k, n, R, seed) { if (calm || k <= 0 || k >= 1) return; n = low ? n >> 1 : n; for (var i = 0; i < n; i++) { var an = rnd(seed + i) * TAU, r = R * ease(k) * (.3 + rnd(i + 9)); petal(x + Math.cos(an) * r + k * k * 40, y + Math.sin(an) * r * .7 + k * k * 70, 3 + rnd(i) * 6, an + k * 7, i % 3 ? PINK : PALE, 1 - k); } }
  /* gió: 3 lớp xa, giữa, gần */
  function wind(t, a) { if (calm) return; for (var i = 0, n = low ? 30 : 70; i < n; i++) { var z = i % 3, v = .04 + z * .04, x = (rnd(i) * W + t * v) % (W + 40) - 20, y = (rnd(i + 3) * H + t * v * .4 + Math.sin(t / 500 + i) * 18) % H; petal(x, y, 2.5 + z * 3, t / 400 + i, z === 2 ? PINK : "#F9A8D4", a * (.35 + z * .25)); } }
  function ring(x, y, r, col, w, a, flat) { if (r <= 0 || a <= 0) return; g.save(); g.globalAlpha *= cl(a); g.globalCompositeOperation = "lighter"; g.strokeStyle = col; g.beginPath(); g.ellipse(x, y, r, r * (flat || 1), 0, 0, TAU); g.lineWidth = w * 3; g.globalAlpha *= .25; g.stroke(); g.globalAlpha *= 4; g.lineWidth = w; g.stroke(); g.restore(); }
  /* pháp trận hoa anh đào + phù chú xoay ngược chiều */
  function circle(x, y, r, t, a, flat) {
    if (r <= 2 || a <= 0) return; g.save(); g.translate(x, y); g.scale(1, flat || 1);
    ring(0, 0, r, BRI, 2, a); ring(0, 0, r * .78, PINK, 1, a); ring(0, 0, r * .42, GOLD, 1, a * .7);
    g.globalAlpha *= cl(a); g.font = Math.max(8, r * .11) + "px serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = PALE;
    "狐雷桜神社鳴殺生".split("").concat("八重神子".split("")).forEach(function (c, i) { var an = i / 12 * TAU + t / 1400; g.fillText(c, Math.cos(an) * r * .89, Math.sin(an) * r * .89); });
    for (var i = 0; i < 5; i++) { var an = i / 5 * TAU - t / 900; petal(Math.cos(an) * r * .28, Math.sin(an) * r * .28, r * .27, an + Math.PI / 2, PINK, .4); }
    g.restore();
  }
  /* linh hồ vector: đuôi, thân, đầu, tai, mắt */
  function fox(x, y, s, t, tails, a) {
    if (a <= 0) return; g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha *= cl(a); g.globalCompositeOperation = "lighter";
    glow(0, -20, 130, VIO, .5);
    for (var i = 0; i < tails; i++) {
      var u = tails > 1 ? i / (tails - 1) - .5 : .3, sway = Math.sin(t / 420 + i) * 18, ex = u * 310 + sway, ey = -125 + Math.abs(u) * 130;
      var q = g.createLinearGradient(0, 40, ex, ey); q.addColorStop(0, VIO); q.addColorStop(.7, PINK); q.addColorStop(1, WHITE);
      g.fillStyle = q; g.beginPath(); g.moveTo(0, 48); g.bezierCurveTo(u * 120 - 45, 45, ex - 48, ey + 75, ex, ey); g.bezierCurveTo(ex + 35, ey + 70, u * 100 + 35, 65, 0, 62); g.globalAlpha *= .55; g.fill(); g.globalAlpha /= .55;
      line([[0, 50], [u * 120, 25 + sway * .3], [ex * .8, ey + 40], [ex, ey]], PALE, 1.2, .7); petal(ex + sway, ey - 8, 6, t / 200 + i, PINK, .9);
    }
    function shape(d, fill) { var p = new Path2D(d); g.fillStyle = fill; g.globalAlpha *= .6; g.fill(p); g.globalAlpha /= .6; g.strokeStyle = PALE; g.lineWidth = 2; g.stroke(p); }
    shape("M-30 0C-50 30-48 62-28 82L-16 58 0 84 16 58 28 82C48 62 50 30 30 0Z", VIO);
    shape("M-24-48L-50-112-10-72Q0-76 10-72L50-112 24-48 46-34 22-24 0 12-22-24-46-34Z", "#a855f7");
    shape("M-27-60L-40-95-17-70ZM27-60L40-95 17-70Z", PINK);
    shape("M-26-42L-7-35-22-31ZM26-42L7-35 22-31Z", WHITE);
    shape("M0-68L6-57 0-46-6-57Z", GOLD);
    g.restore();
    if (s > .5) for (var j = 0; j < 3; j++) bolt(x - 40 * s, y + (j * 30 - 20) * s, x + 40 * s, y + (30 - j * 35) * s, 1.4, a * .8, j * 9 + (t / 90 | 0), 1);
  }
  function text(str, x, y, size, a) { g.save(); g.globalAlpha *= cl(a); g.font = "700 " + size + "px Times New Roman,serif"; g.textAlign = "center"; g.shadowColor = VIO; g.shadowBlur = 16; g.fillStyle = WHITE; g.fillText(str, x, y, W * .94); g.restore(); }
  function cracks(x, y, R, k, a, seed) { for (var i = 0; i < 9; i++) { var an = i / 9 * TAU + rnd(seed + i), r = R * ease(k); bolt(x, y, x + Math.cos(an) * r, y + Math.sin(an) * r * .28, 1.6, a, seed + i * 11, 1); } }

  function basic(m, p) {
    add(1100, function (t) {
      circle(m.x, m.y + 36, 52, t, env(t, 0, 700), .38);
      var ox = m.x + 34, oy = m.y - 8, k = ease(seg(t, 350, 700)), x = ox + (p.x - ox) * k, y = oy + (p.y - oy) * k - Math.sin(k * Math.PI) * 50;
      glow(ox, oy, 30, PINK, env(t, 50, 500, 150)); for (var i = 0; i < 3; i++) petal(ox + Math.cos(t / 120 + i * 2) * 26, oy + Math.sin(t / 120 + i * 2) * 26, 5, t / 90, PALE, env(t, 0, 450));
      if (t > 300 && t < 720) { for (var j = 1; j < 6; j++) glow(x - (p.x - ox) * j * .035, y - (p.y - oy) * j * .035, 22 - j * 2, j % 2 ? PINK : VIO, .7 - j * .1); fox(x, y, .36, t, 3, 1); }
      var h = seg(t, 700, 1100); if (h > 0) { glow(p.x, p.y, 70, BRI, 1 - h); ring(p.x, p.y, 90 * ease(h), PINK, 3, 1 - h); circle(p.x, p.y, 36, t, 1 - h); cracks(p.x, p.y + 34, 90, h, 1 - h, 5); burst(p.x, p.y, h, 24, 90, 2); }
    });
  }
  function summon(m, n) {
    ensure(); n = n || 1; /* W, H phải có trước khi tính vị trí */
    var d = { x: Math.min(W - 40, m.x + 70), y: m.y + 26 };
    add(1900, function (t) {
      var k = ease(seg(t, 0, 500)), x = m.x + (d.x - m.x) * k;
      if (t < 600) { fox(x, m.y - 10, .34, t, 3, env(t, 0, 600, 150)); bolt(m.x, m.y, x, d.y, 2, 1 - seg(t, 300, 600), t / 80 | 0, 2); burst(m.x, m.y, t / 600, 14, 60, 4); }
      circle(d.x, d.y, 62 * ease(seg(t, 250, 800)), t, env(t, 250, 1900), .38);
      var h = 100 * ease(seg(t, 650, 1100)), a = env(t, 650, 1800);
      g.globalCompositeOperation = "lighter"; line([[d.x, d.y], [d.x, d.y - h]], VIO, 22, a * .35); line([[d.x, d.y], [d.x, d.y - h]], WHITE, 3, a);
      var open = ease(seg(t, 950, 1400)); for (var i = 0; i < 8; i++) { var an = i / 8 * TAU + t / 900; petal(d.x + Math.cos(an) * 30 * open, d.y - 70 + Math.sin(an) * 30 * open, 15 * open, an - Math.PI / 2, i % 2 ? PINK : PALE, a); }
      glow(d.x, d.y - 70, 36, WHITE, a * open);
      var w = seg(t, 1300, 1900); ring(d.x, d.y - 40, 110 * w, PINK, 3, 1 - w); burst(d.x, d.y - 70, w, 20, 100, 8);
      text("Sesshou Sakura " + n + "/3", d.x, d.y + 28, 13, env(t, 1200, 1900));
    });
    if (n === 3) add(1800, function (t) {
      var p = [[m.x - 80, m.y + 30], [m.x, m.y - 90], [m.x + 80, m.y + 30]], a = env(t, 0, 1800);
      p.forEach(function (q, i) { var r = p[(i + 1) % 3]; bolt(q[0], q[1], r[0], r[1], 2.2, a, i * 13 + (t / 100 | 0), 2); circle(q[0], q[1], 30, t, a); ring(q[0], q[1], 80 * seg(t, 100, 900), BRI, 2, 1 - seg(t, 100, 900)); });
      text("GRAND SACRED SAKURA", W / 2, H * .18, low ? 20 : 30, a);
    }, 1500);
  }
  function strike(m, p, n) {
    n = n || 1;
    add(1500, function (t) {
      var ch = env(t, 0, 600, 200); glow(m.x, m.y - 30, 45 + n * 8, BRI, ch); circle(m.x, m.y - 30, 26 + n * 6, t * 3, ch);
      var mk = env(t, 250, 1100, 200); circle(p.x, p.y + 30, 45 + n * 12, t, mk, .38); ring(p.x, p.y - 90, 30 + n * 10, VIO, 2, mk, .3); if (n === 3) circle(p.x, H * .09, 90, t, env(t, 250, 1100), .35);
      if (t > 620 && t < 1100) { var a = 1 - seg(t, 850, 1100); bolt(p.x + 25, -20, p.x, p.y, 1.5 + n * 1.6, a, 3 + (t / 70 | 0), n * 2, seg(t, 620, 720)); if (n > 1) bolt(p.x - 50, -20, p.x, p.y, n, a * .6, 40 + (t / 90 | 0), n); }
      var h = seg(t, 720, 1500); if (h > 0) { glow(p.x, p.y, 50 + n * 35, PINK, 1 - h); for (var i = 0; i < 5; i++) { var an = i / 5 * TAU; ring(p.x + Math.cos(an) * 40 * ease(h), p.y + Math.sin(an) * 40 * ease(h), (30 + n * 18) * ease(h), PINK, 2, 1 - h); } cracks(p.x, p.y + 34, 50 + n * 40, h, 1 - h, 9); burst(p.x, p.y, h, 12 * n, 60 + n * 30, 6); }
    });
    add(700, function (t) { var k = seg(t, 0, 700), x = m.x + 40 * (1 - k), y = m.y - 60 * Math.sin(k * Math.PI); glow(x, y, 16, PINK, 1); line([[m.x + 40, m.y], [x, y]], PALE, 2, 1 - k); burst(x, y, k, 8, 30, 3); }, 900);
  }
  /* Ultimate: đền -> linh hồ -> hấp thụ -> hội tụ -> Tenko -> n đợt -> tái sinh */
  function ult(m, targets, n) {
    ensure(); n = n || 0;
    var sp = calm ? .55 : 1, A = 1600, B = 3000, C = 4400, D = 6000, I = 6250, WV = 7300, STEP = 1100, R = WV + n * STEP, END = R + 1900;
    var cx = W / 2, base = H * .82, foot = H * .68, fs = Math.min(W / 420, H / 520, 1.7), my = H * .22, mr = Math.min(W, H) * .17;
    var pts = targets.length ? targets : [{ x: cx, y: H * .4 }];
    function torii(x, y, s, a) { g.save(); g.globalAlpha *= a; g.translate(x, y); g.scale(s, s); g.fillStyle = "#3b0d45"; g.strokeStyle = BRI; g.lineWidth = 1.5; [[-62, -130, 14, 130], [48, -130, 14, 130], [-78, -108, 156, 11]].forEach(function (r) { g.fillRect.apply(g, r); g.strokeRect.apply(g, r); }); var p = new Path2D("M-100-148Q0-128 100-148L92-130Q0-114-92-130Z"); g.fill(p); g.stroke(p); g.restore(); }
    function impact(k, x, y, big) { if (k <= 0 || k >= 1) return; glow(x, y, 120 + big * 220, BRI, 1 - k); [WHITE, VIO, PINK].forEach(function (c, i) { var q = seg(k, i * .13, .7 + i * .15); ring(x, y, (90 + big * W * .5) * ease(q), c, 5 - i, 1 - q, .45); }); cracks(x, y + 20, 80 + big * 260, k, 1 - k, 21); burst(x, y, k, 20 + big * 50, 140 + big * 260, 12); }
    add(END * sp, function (raw) {
      var t = raw / sp, a = env(t, 0, END, 600), z = 1 + .08 * ease(seg(t, 0, B));
      g.globalAlpha = a; var sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#0d0318"); sky.addColorStop(.55, "#4C1D70"); sky.addColorStop(1, "#240B38"); g.fillStyle = sky; g.fillRect(0, 0, W, H);
      g.translate(cx, H / 2); g.scale(z, z); g.translate(-cx, -H / 2);
      var moon = 1 + .4 * env(t, WV + 2 * STEP, R, 200) * (n === 3 ? 1 : 0); glow(cx, my, mr * 2.6 * moon, PINK, .55); g.fillStyle = "#f9cfee"; g.beginPath(); g.arc(cx, my, mr, 0, TAU); g.fill();
      for (var c = 0; c < 10; c++) glow(cx + Math.cos(c / 10 * TAU + t / 2600) * mr * 2.1, my + Math.sin(c / 10 * TAU + t / 2600) * mr * .9, mr * .9, "#240B38", .8);
      if ((t / 130 | 0) % 7 === 0) bolt(cx - mr * 2, my, cx - mr * .4, my + mr * .7, 1.2, .9, t / 130 | 0, 2);
      for (var i = 0; i < 4; i++) torii(cx, H * (.52 + i * .1), (.45 + i * .38) * Math.min(1, W / 700 + .25), .3 + i * .18);
      [-1, 1].forEach(function (s) { var x = cx + s * W * .38; g.fillStyle = "#1a0826"; g.fillRect(x - 6, base - 50, 12, 50); g.fillRect(x - 20, base - 74, 40, 24); glow(x, base - 62, 44, BRI, .9); });
      wind(t, a);
      circle(cx, foot, W * (low ? .42 : .24) * ease(seg(t, A, A + 800)), t, seg(t, A, A + 300), .3);
      var fa = seg(t, A + 200, A + 1100) * (1 - seg(t, R, R + 1200)), max = n === 3 ? 1 + .18 * seg(t, B, C) : 1;
      var roar = env(t, I - 200, I + 500, 150);
      fox(cx, H * .46 - 20 * seg(t, C, D) - 14 * roar, fs * max * (.8 + .2 * ease(fa)), t, 9, fa);
      var sh = seg(t, A + 700, A + 1500); ring(cx, H * .5, W * .6 * sh, PINK, 4, 1 - sh); burst(cx, H * .5, sh, 40, W * .4, 30);
      /* dáng Yae: ấn chú giữa hai tay */
      glow(cx, foot - 45, 40 + 20 * seg(t, B, C), WHITE, env(t, A, R));
      for (var j = 0; j < n; j++) {
        var sx = cx + (j - (n - 1) / 2) * W * .27, sy = H * .7, k = seg(t, B + j * 250, B + 700 + j * 250);
        if (t < C && k < 1) { circle(sx, sy, 34, t * 3, 1, .4); line([[sx, sy], [sx, sy - 60]], VIO, 9, 1 - k); for (var q = 0; q < 6; q++) petal(sx + Math.cos(q) * 20, sy - 60 + Math.sin(q) * 20, 11 * (1 - k), q, PINK, 1); }
        if (k > 0 && t < C + 300) for (var e = 0; e < 14; e++) { var u = cl(k * 1.6 - e * .045); if (u > 0 && u < 1) glow(sx + (cx - sx) * u + Math.sin(u * 9 + j * 2) * 45 * (1 - u), sy - 60 + (foot - 45 - sy + 60) * u, 14, e % 2 ? PINK : BRI, 1); }
      }
      if (n === 3) text("MAXIMUM KITSUNE POWER", cx, H * .9, low ? 18 : 28, env(t, B + 500, C + 300));
      var sa = env(t, C, R + 400), grow = ease(seg(t, C, D - 200));
      circle(cx, my, mr * 1.7 * grow, -t, sa, .55); circle(cx, my, mr * 1.2 * grow, t * 2, sa, .55);
      if (t > C && t < I) { for (var s = 0; s < 6; s++) bolt(cx + Math.cos(s) * W * .6, my + Math.sin(s) * H * .5, cx, my, 1.6, grow * .8, s * 17 + (t / 90 | 0), 2); var orb = mr * .7 * grow * (t > D ? 1 - seg(t, D, I) * .4 : 1); glow(cx, my, orb * 2.4, VIO, 1); glow(cx, my, orb, WHITE, 1); for (var h = 0; h < 3; h++) ring(cx, my, orb * 1.5, PALE, 1.5, .8, Math.abs(Math.sin(t / 250 + h))); if (!calm) for (var f = 0; f < 20; f++) glow(rnd(f) * W, H - (t * .15 + rnd(f + 1) * H) % (H * .6), 5, BRI, .9); }
      g.globalAlpha = a * (1 - .35 * env(t, D, I, 100)); text(t < A ? "Đền Narukami" : "Great Secret Art: Tenko Kenshin", cx, H * .07, low ? 17 : 26, env(t, 200, WV)); g.globalAlpha = a;
      if (t > I && t < WV) { var l = 1 - seg(t, I + 600, WV), w = Math.min(W * .05, 34); g.globalCompositeOperation = "lighter"; bolt(cx, -40, cx, base, w * (.8 + .2 * Math.sin(t / 30)), l, t / 60 | 0, 7, seg(t, I, I + 160)); g.globalCompositeOperation = "source-over"; line([[cx, my - mr], [cx - 14, my], [cx + 10, my + mr * .4], [cx, my + mr]], WHITE, 4, l); }
      impact(seg(t, I + 160, WV + 200), cx, foot, 1);
      for (var v = 0; v < n; v++) {
        var t0 = WV + v * STEP, lk = env(t, t0, t0 + STEP, 150); if (lk <= 0) continue; var hit = seg(t, t0 + 350, t0 + STEP);
        if (v === 0) { fox(cx, H * .13, .5, t, 0, lk); }
        if (v === 1) circle(cx, H * .17, Math.min(W * .4, 210) * ease(seg(t, t0, t0 + 350)), t * 3, lk, .4);
        if (v === 2) { circle(cx, my, mr * 2.4, t * 6, lk, .55); fox(cx, H * .46, fs * 1.25, t * 2, 9, lk * .8); }
        pts.forEach(function (p, i) {
          if (t < t0 + 250 || hit >= .7) return; var al = 1 - hit / .7, sd = v * 97 + i * 13 + (t / 70 | 0);
          if (v === 0) bolt(p.x - W * .12, -20, p.x, p.y, 5, al, sd, 3);
          if (v === 1) for (var b = -1; b < 2; b++) bolt(p.x + b * 90, -20, p.x, p.y, 3.5, al, sd + b * 5, 4);
          if (v === 2 && !i) bolt(cx, -40, cx, base, 30, al, sd, 8);
          if (v === 2) bolt(cx, my, p.x, p.y, 7, al, sd + 3, 5);
          if (v === 1) for (var o = 0; o < 8; o++) petal(p.x + Math.cos(o + t / 90) * 55, p.y + Math.sin(o + t / 90) * 25, 8, t / 80 + o, PINK, al);
          impact(hit, p.x, p.y, 0);
        });
        if (v === 2) { impact(hit, cx, foot, 1); circle(cx, H * .5, Math.min(W, H) * .42 * ease(hit), t, 1 - seg(t, t0 + 850, t0 + STEP)); }
        text(["Kitsune Thunder", "Sakura Lightning", "Divine Thunder Judgment"][v], cx, H * .93, low ? 18 : 28, lk);
      }
      if (t > R) { var rb = seg(t, R, R + 1400); burst(cx, H * .4, rb, 80, W * .55, 50); for (var y = 0; y < n; y++) { var x = cx + (y - (n - 1) / 2) * W * .27, up = ease(seg(t, R + y * 200, R + 800 + y * 200)); circle(x, H * .7, 45, t, up, .4); line([[x, H * .7], [x, H * .7 - 70 * up]], BRI, 8, up); glow(x, H * .7 - 70, 40, WHITE, up); for (var o = 0; o < 7; o++) petal(x + Math.cos(o * .9 + t / 500) * 24 * up, H * .7 - 70 + Math.sin(o * .9 + t / 500) * 24 * up, 12 * up, o, PINK, 1); if (y) bolt(x - W * .27, H * .7 - 70, x, H * .7 - 70, 2, seg(t, R + 1100, R + 1400), y * 8 + (t / 100 | 0), 1); } if (n) text("SACRED SAKURA REBIRTH", cx, H * .2, low ? 20 : 30, env(t, R + 300, END)); }
    });
    cv.style.pointerEvents = "auto"; cv.title = "Chạm để bỏ qua"; cv.onclick = stop;
    setTimeout(function () { if (cv) cv.style.pointerEvents = "none"; }, END * sp);
  }
  root.GA_YaeFX = { basic: basic, summon: summon, strike: strike, ult: ult, stop: stop };
})(window);
