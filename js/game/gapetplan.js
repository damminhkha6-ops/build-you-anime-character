
/* ===== Pet turn VFX: Little Ica / Evey / Netherwing =====
   One canvas per pet turn on the battle FX layer (Skip / cancel removes it, which also ends the frame loop).
   Presentation only: damage and healing numbers come from the battle log at the times in gaPetPlan. */
(function () {
  var TAU = Math.PI * 2;
  window.gaPetPlan = {
    "Little Ica": { dur: 1700, hit: function () { return 950; }, heal: 1400 },
    "Evey":       { dur: 1850, hit: function () { return 1060; }, heal: 0 },
    "Netherwing": { dur: 2250, hit: function (i, n) { return 1300 + i * Math.min(70, 210 / n); }, heal: 0 }
  };
  var LOOK = {
    "Little Ica": { icon: "🦄", a: "#6fd3ff", b: "#ffd76a", c: "#ff9ccf", title: "Sunny Breeze · Celestial Rainbow Assault", dim: "8,30,60" },
    "Evey":       { icon: "🪼", a: "#ff2f5e", b: "#8b3dff", c: "#eef2ff", title: "Jellyfish Pulse · Abyssal Memory Execution", dim: "10,0,8" },
    "Netherwing": { icon: "🐉", a: "#9b4dff", b: "#ff9ad5", c: "#7d8cff", title: "Netherwing · Dragon's Final Eclipse", dim: "6,0,18" }
  };
  var RAINBOW = ["#ff8fc4", "#ffb36b", "#ffe66d", "#9dffb0", "#7fe3ff", "#a9a2ff"];
  function clamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function seg(t, a, b) { return clamp((t - a) / (b - a)); }
  function out(u) { return 1 - Math.pow(1 - u, 3); }
  function inn(u) { return u * u * u; }
  function mix(a, b, u) { return a + (b - a) * u; }
  function life(t, a, b, f) { f = f || 120; return Math.min(seg(t, a, a + f), 1 - seg(t, b - f, b)); }
  function bez(p0, p1, p2, u) { var v = 1 - u; return { x: v * v * p0.x + 2 * v * u * p1.x + u * u * p2.x, y: v * v * p0.y + 2 * v * u * p1.y + u * u * p2.y }; }
  function rnd(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  /* ---- drawing tools bound to one canvas ---- */
  function tools(g, low) {
    var P = {};
    P.n = function (k) { return low ? Math.max(3, Math.round(k * 0.45)) : k; };
    P.a = function (v) { g.globalAlpha = clamp(v); };
    P.add = function (on) { g.globalCompositeOperation = on ? "lighter" : "source-over"; };
    P.glow = function (x, y, r, col, al) {
      if (al <= 0 || r <= 0) return; P.a(al); g.drawImage(GaP2.sprite([0, col, 0.4, col + "88", 1, col + "00"]), x - r, y - r, r * 2, r * 2);
    };
    P.ring = function (x, y, rx, ry, col, w, al, rot, a0, a1) {
      if (al <= 0 || rx <= 0.5 || ry <= 0.5) return; g.strokeStyle = col;
      [[3.5, 0.25], [1, 1]].forEach(function (l) { P.a(al * l[1]); g.lineWidth = w * l[0]; g.beginPath(); g.ellipse(x, y, rx, ry, rot || 0, a0 || 0, a1 == null ? TAU : a1); g.stroke(); });
    };
    P.line = function (pts, col, w, al) {
      if (al <= 0 || pts.length < 2) return; g.strokeStyle = col; g.lineJoin = g.lineCap = "round"; P.a(al); g.lineWidth = w;
      g.beginPath(); pts.forEach(function (p, i) { if (i) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); }); g.stroke();
    };
    P.zap = function (x0, y0, x1, y1, col, w, al, seed, amp) {
      var pts = [], i, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
      for (i = 0; i <= 8; i++) { var j = i % 8 ? (rnd(seed + i) - 0.5) * (amp || 18) : 0; pts.push({ x: x0 + dx * i / 8 - dy / l * j, y: y0 + dy * i / 8 + dx / l * j }); }
      P.line(pts, col, w * 3, al * 0.35); P.line(pts, "#fff", w * 0.8, al);
    };
    P.shape = function (x, y, rot, s, col, al, path) {
      if (al <= 0) return; g.save(); g.translate(x, y); g.rotate(rot); g.scale(s, s); P.a(al); g.fillStyle = col; g.beginPath(); path(); g.fill(); g.restore();
    };
    P.star = function (x, y, r, col, al, rot) { P.shape(x, y, rot || 0, r, col, al, function () { g.moveTo(0, -1); g.quadraticCurveTo(0, 0, 1, 0); g.quadraticCurveTo(0, 0, 0, 1); g.quadraticCurveTo(0, 0, -1, 0); g.quadraticCurveTo(0, 0, 0, -1); }); };
    P.petal = function (x, y, rot, r, col, al) { P.shape(x, y, rot, r, col, al, function () { g.moveTo(-1, 0); g.quadraticCurveTo(0, -0.6, 1, 0); g.quadraticCurveTo(0, 0.6, -1, 0); }); };
    P.shard = function (x, y, rot, r, col, al) { P.shape(x, y, rot, r, col, al, function () { g.moveTo(0, -1.3); g.lineTo(0.55, 0.2); g.lineTo(-0.1, 1); g.lineTo(-0.5, -0.1); g.closePath(); }); };
    P.feather = function (x, y, rot, r, col, al) { P.petal(x, y, rot, r, col, al); P.line([{ x: x - Math.cos(rot) * r, y: y - Math.sin(rot) * r }, { x: x + Math.cos(rot) * r, y: y + Math.sin(rot) * r }], "#cfefff", 1, al); };
    P.cloud = function (x, y, r, al) { if (al <= 0) return; P.a(al); g.fillStyle = "#fff"; g.beginPath(); [[-0.8, 0.15, 0.55], [0, -0.15, 0.8], [0.8, 0.2, 0.5], [0.1, 0.3, 0.6]].forEach(function (c) { g.moveTo(x + c[0] * r + c[2] * r, y + c[1] * r); g.arc(x + c[0] * r, y + c[1] * r, c[2] * r, 0, TAU); }); g.fill(); };
    P.text = function (s, x, y, size, col, al, weight) { if (al <= 0) return; P.a(al); g.font = (weight || 900) + " " + size + "px 'Segoe UI',system-ui,sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 3; g.strokeStyle = "#07030f"; g.strokeText(s, x, y); g.fillStyle = col; g.fillText(s, x, y); };
    /* the pet token; flip = face right, halo = glow colour */
    P.pet = function (icon, x, y, size, al, flip, rot, halo) {
      if (al <= 0 || size <= 1) return; g.save(); g.translate(x, y); g.rotate(rot || 0); if (flip) g.scale(-1, 1); P.a(al);
      g.font = Math.round(size) + "px 'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff";
      if (halo && !low) { g.shadowColor = halo; g.shadowBlur = 24; } g.fillText(icon, 0, 0); g.restore();
    };
    /* space cracks: branching lines that grow with u */
    P.cracks = function (x, y, r, u, col, al, seed) {
      if (al <= 0 || u <= 0) return;
      for (var i = 0; i < P.n(9); i++) {
        var q = i / P.n(9) * TAU + rnd(seed + i), pts = [{ x: x, y: y }], px = x, py = y;
        for (var k = 1; k <= 4; k++) { if (k / 4 > u + 0.25) break; q += (rnd(seed + i * 7 + k) - 0.5) * 1.1; px += Math.cos(q) * r / 4 * Math.min(1, u * 1.3); py += Math.sin(q) * r / 4 * Math.min(1, u * 1.3); pts.push({ x: px, y: py }); }
        P.line(pts, col, 5, al * 0.4); P.line(pts, "#fff", 1.3, al);
      }
    };
    /* radial burst of particles with gravity; kind draws each piece */
    P.burst = function (x, y, count, dist, u, seed, kind, cols, size) {
      if (u <= 0 || u >= 1) return;
      for (var i = 0; i < P.n(count); i++) {
        var q = i / P.n(count) * TAU + rnd(seed + i), d = out(u) * dist * (0.55 + rnd(seed + i + 40) * 0.7);
        P[kind](x + Math.cos(q) * d, y + Math.sin(q) * d + u * u * dist * 0.35, q + u * 5 * (i % 2 ? 1 : -1), size * (1 - u * 0.5), cols[i % cols.length], 1 - inn(u));
      }
    };
    return P;
  }

  /* ---------------- Little Ica: rainbow, clouds, feathers, healing bloom ---------------- */
  function ica(g, P, t, S) {
    var T = S.targets[0], H = S.home, k = S.k, dir = S.dir;
    var rise = out(seg(t, 0, 250)), back = out(seg(t, 1180, 1650));
    var start = { x: H.x, y: H.y - 46 * k * rise }, orb = { x: start.x + dir * 52 * k, y: start.y };
    var ctrl = { x: (start.x + T.cx) / 2, y: Math.min(start.y, T.cy) - 90 * k };
    var dash = inn(seg(t, 650, 950)), pos = t < 650 ? start : t < 1180 ? bez(start, ctrl, { x: T.cx, y: T.cy }, dash) : bez({ x: T.cx, y: T.cy }, ctrl, H, back);
    var i, q, u;
    /* rainbow magic circle + orbiting clouds */
    var m = life(t, 0, 950, 200), mr = 62 * k * out(seg(t, 0, 300));
    P.add(true);
    for (i = 0; i < 6; i++) P.ring(H.x, H.y + 30 * k, mr - i * 4 * k, (mr - i * 4 * k) * 0.34, RAINBOW[i], 2.4, m);
    for (i = 0; i < P.n(12); i++) { q = i / P.n(12) * TAU + t / 500; P.star(H.x + Math.cos(q) * mr * 0.78, H.y + 30 * k + Math.sin(q) * mr * 0.27, 5 * k, "#fff", m, q); }
    P.add(false);
    for (i = 0; i < 4; i++) { q = i * TAU / 4 + t / 260; P.cloud(start.x + Math.cos(q) * 66 * k, start.y + Math.sin(q) * 22 * k, 15 * k, m * 0.85); }
    /* wings of light, spreading wider during the charge */
    var w = life(t, 60, 1150, 180), spread = out(seg(t, 80, 420));
    P.add(true);
    [-1, 1].forEach(function (s) {
      for (var j = 0; j < P.n(7); j++) {
        var ang = (s < 0 ? Math.PI : 0) + s * (-0.75 + j * 0.2) * spread + Math.sin(t / 90 + j) * 0.05, len = (46 + 34 * spread - j * 4) * k;
        var mid = { x: pos.x + Math.cos(ang) * len * 0.6, y: pos.y + Math.sin(ang) * len * 0.6 - 16 * k }, end = { x: pos.x + Math.cos(ang) * len, y: pos.y + Math.sin(ang) * len };
        var pts = []; for (var n = 0; n <= 6; n++) pts.push(bez(pos, mid, end, n / 6));
        P.line(pts, j % 2 ? "#ffe9a8" : "#bfeaff", 6 * k, w * 0.35); P.line(pts, "#fff", 1.6, w);
        P.petal(end.x, end.y, ang, 12 * k, j % 2 ? "#ffd1e8" : "#fff", w * 0.9);
      }
    });
    /* rainbow orb with gyroscope rings and inward stars */
    var c = seg(t, 250, 650), oa = life(t, 250, 960, 80), o = t < 650 ? orb : { x: pos.x + dir * 30 * k, y: pos.y };
    if (oa > 0) {
      var R = (8 + 24 * out(c)) * k * (1 + 0.08 * Math.sin(t / 35));
      P.glow(o.x - 5, o.y, R * 2, "#ff9ccf", oa * 0.55); P.glow(o.x + 5, o.y, R * 2, "#6fd3ff", oa * 0.55);
      P.glow(o.x, o.y, R * 1.3, "#ffffff", oa * (0.5 + 0.5 * c));
      for (i = 0; i < 4; i++) P.ring(o.x, o.y, R * (1.35 + i * 0.22), R * (0.45 + i * 0.1), RAINBOW[(i * 2) % 6], 1.8, oa, t / (170 + i * 60) * (i % 2 ? -1 : 1) + i);
      for (i = 0; i < P.n(18); i++) { u = (seg(t, 250, 660) * 2.2 + rnd(i)) % 1; q = rnd(i + 9) * TAU; var d = (1 - u) * 110 * k; if (t < 680) P.star(o.x + Math.cos(q + u) * d, o.y + Math.sin(q + u) * d, (2 + 4 * u) * k, i % 3 ? "#fff" : "#ffe66d", u * oa, q); }
    }
    /* rainbow trail, spiral wind and afterimages along the dash */
    var tr = life(t, 660, 1200, 90);
    if (tr > 0) {
      var head = dash, tail = Math.max(0, seg(t, 780, 1150));
      for (i = 0; i < 6; i++) {
        var pts = []; for (var n = 0; n <= 20; n++) { var p = bez(start, ctrl, { x: T.cx, y: T.cy }, mix(tail, head, n / 20)); pts.push({ x: p.x, y: p.y + (i - 2.5) * 5.5 * k }); }
        P.line(pts, RAINBOW[i], 5.5 * k, tr * 0.85);
      }
      [0, Math.PI].forEach(function (ph) { var sp = []; for (var n = 0; n <= 36; n++) { var v = mix(tail, head, n / 36), p = bez(start, ctrl, { x: T.cx, y: T.cy }, v); sp.push({ x: p.x + Math.cos(v * 26 + ph - t / 60) * 10 * k, y: p.y + Math.sin(v * 26 + ph - t / 60) * 26 * k }); } P.line(sp, "#e8fbff", 1.6, tr * 0.9); });
    }
    P.add(false);
    if (t > 660 && t < 960) for (i = 4; i > 0; i--) { var gp = bez(start, ctrl, { x: T.cx, y: T.cy }, inn(seg(t - i * 38, 650, 950))); P.pet(S.look.icon, gp.x, gp.y, 56 * k, 0.4 - i * 0.07, dir > 0); }
    /* impact: flower of light, giant rainbow ring, crystals and feathers */
    var im = seg(t, 950, 1330);
    if (im > 0 && im < 1) {
      P.add(true); P.glow(T.cx, T.cy, 110 * k * out(im), "#ffffff", 1 - im);
      for (i = 0; i < 8; i++) { q = i * TAU / 8 + im * 0.6; var L = 62 * k * out(seg(t, 950, 1110)); P.petal(T.cx + Math.cos(q) * L * 0.55, T.cy + Math.sin(q) * L * 0.55, q, L * 0.6, i % 2 ? "#ffc2e2" : "#fff2b0", 1 - inn(im)); }
      for (i = 0; i < 6; i++) P.ring(T.cx, T.cy, (30 + i * 7 + 150 * out(im)) * k, (30 + i * 7 + 150 * out(im)) * k * 0.82, RAINBOW[i], 3, (1 - im) * 0.95);
      P.ring(T.cx, T.cy, 190 * k * out(seg(t, 1010, 1330)), 66 * k * out(seg(t, 1010, 1330)), "#fff", 2, 1 - im);
      P.add(false);
      P.burst(T.cx, T.cy, 14, 120 * k, im, 3, "shard", ["#e6fbff", "#9fe6ff", "#ffd6ec"], 9 * k);
      P.burst(T.cx, T.cy, 12, 150 * k, im, 77, "feather", ["#fff", "#ffe9f4"], 14 * k);
    }
    /* healing bloom on the healed ally */
    var A = S.heal;
    if (A && t > 1150) {
      var fy = A.cy + A.h * 0.28, mid2 = { x: (T.cx + A.cx) / 2, y: Math.min(T.cy, A.cy) - 80 * k };
      var hp = out(seg(t, 1180, 1400)), link = life(t, 1180, 1700, 140);
      P.add(true);
      var lp = []; for (i = 0; i <= 24; i++) lp.push(bez({ x: pos.x, y: pos.y }, mid2, { x: A.cx, y: A.cy }, i / 24 * hp));
      P.line(lp, "#9dffcf", 9 * k, link * 0.3); P.line(lp, "#fff", 2, link * 0.9);
      for (i = 0; i < P.n(16); i++) { u = seg(t, 1160 + i * 9, 1400 + i * 9); if (u > 0 && u < 1) { var hh = bez({ x: T.cx, y: T.cy }, { x: mid2.x + (rnd(i) - 0.5) * 90, y: mid2.y + (rnd(i + 2) - 0.5) * 60 }, { x: A.cx, y: A.cy }, u); P.star(hh.x, hh.y, 5 * k, RAINBOW[i % 6], 1, u * 6); } }
      var bl = out(seg(t, 1360, 1530)), ba = life(t, 1360, 1700, 100);
      for (i = 0; i < 7; i++) { q = -Math.PI / 2 + (i - 3) * 0.48; P.petal(A.cx + Math.cos(q) * 30 * k * bl, fy + Math.sin(q) * 18 * k * bl, q, 32 * k * bl, i % 2 ? "#b8ffd9" : "#ffd1ea", ba * 0.9); }
      for (i = 0; i < 2; i++) { u = seg(t, 1380 + i * 90, 1650 + i * 50); P.ring(A.cx, fy, A.w * 0.7 * out(u), A.w * 0.24 * out(u), i ? "#ffe66d" : "#9dffcf", 3, u > 0 ? 1 - u : 0); }
      for (i = 0; i < P.n(10); i++) { u = seg(t, 1430 + i * 12, 1700); if (u > 0) P.star(A.cx + (rnd(i + 5) - 0.5) * A.w * 0.75, fy - u * 90 * k, 6 * k, i % 2 ? "#fff" : "#ffe66d", 1 - u, u * 3); }
      P.add(false);
    }
    var pa = t < 950 ? seg(t, 0, 120) : t < 1180 ? 1 - seg(t, 950, 1010) + seg(t, 1100, 1180) : 1 - seg(t, 1600, 1700);
    P.pet(S.look.icon, pos.x, pos.y + Math.sin(t / 110) * 3, mix(40, 62, rise) * k, pa, t < 1180 ? dir > 0 : dir < 0, dash > 0 && dash < 1 ? dir * 0.25 : 0, "#bfeaff");
  }

  /* ---------------- Evey: black lake, tentacles, memory orb, three different pulses ---------------- */
  function evey(g, P, t, S) {
    var T = S.targets[0], H = S.home, k = S.k, dir = S.dir, i, q, u;
    var rise = out(seg(t, 40, 320)) * (1 - inn(seg(t, 1500, 1850))), water = H.y + 40 * k;
    var E = { x: H.x, y: water + 22 * k - 86 * k * rise + Math.sin(t / 150) * 3 }, core = { x: E.x, y: E.y + 2 };
    /* black lake + ripples */
    var lk = out(seg(t, 0, 260)) * (1 - inn(seg(t, 1560, 1850)));
    if (lk > 0) {
      g.fillStyle = "#050006"; P.a(0.92); g.beginPath(); g.ellipse(H.x, water, 100 * k * lk, 26 * k * lk, 0, 0, TAU); g.fill();
      P.add(true); P.ring(H.x, water, 100 * k * lk, 26 * k * lk, "#ff2f5e", 1.6, 0.8);
      for (i = 0; i < 4; i++) { u = ((t / 620) + i / 4) % 1; P.ring(H.x, water, (20 + 120 * u) * k * lk, (5 + 31 * u) * k * lk, i % 2 ? "#8b3dff" : "#ff2f5e", 1.4, (1 - u) * 0.8); }
      P.add(false);
    }
    /* tentacles: unfurl, sway, retract */
    var ten = out(seg(t, 120, 520)) * (1 - seg(t, 1450, 1720));
    if (ten > 0) {
      P.add(true);
      for (i = 0; i < P.n(9); i++) {
        var f = i / (P.n(9) - 1) - 0.5, pts = [];
        for (var n = 0; n <= 14; n++) { var v = n / 14 * ten; pts.push({ x: E.x + f * (26 + 150 * v) * k + Math.sin(v * 7 - t / 130 + i) * 13 * v * k, y: E.y + 14 * k + (v * 74 - Math.abs(f) * v * v * 80) * k + Math.cos(v * 5 - t / 170 + i) * 6 * v * k }); }
        P.line(pts, i % 2 ? "#8b3dff" : "#ff2f5e", 6 * k, 0.35); P.line(pts, i % 2 ? "#d7b8ff" : "#ffb3c4", 1.5, 0.9);
        var tip = pts[pts.length - 1]; P.glow(tip.x, tip.y, 8 * k, "#ff2f5e", ten);
      }
      P.add(false);
    }
    /* memory orb: shards, petals, runes, counter rings, warped space, then collapse */
    var mc = life(t, 300, 760, 90), sq = 1 - 0.7 * inn(seg(t, 580, 700));
    if (mc > 0) {
      var R = (10 + 24 * out(seg(t, 300, 600))) * k * sq;
      for (i = 0; i < 3; i++) { var wp = []; for (var n = 0; n <= 40; n++) { q = n / 40 * TAU; var rr = (70 + i * 20) * k * sq * (1 + 0.07 * Math.sin(q * 6 + t / 60 + i * 2)); wp.push({ x: core.x + Math.cos(q) * rr, y: core.y + Math.sin(q) * rr }); } P.line(wp, "#c9a6ff", 1, mc * 0.4); }
      g.fillStyle = "#12000a"; P.a(mc * 0.85); g.beginPath(); g.arc(core.x, core.y, R * 1.25, 0, TAU); g.fill();
      P.add(true); P.glow(core.x, core.y, R * 2.2, "#ff2f5e", mc); P.glow(core.x, core.y, R, "#eef2ff", mc * seg(t, 500, 700));
      [["#ff2f5e", 1.55, 1], ["#3a0a50", 1.9, -1], ["#ff5c7c", 2.3, 1]].forEach(function (r, j) { g.setLineDash([14, 9]); g.lineDashOffset = -r[2] * t / (9 + j * 4); P.ring(core.x, core.y, R * r[1], R * r[1] * (0.62 + j * 0.14), r[0], 3, mc, r[2] * t / 420); g.setLineDash([]); });
      for (i = 0; i < P.n(9); i++) { q = i / P.n(9) * TAU + t / 230; P.shard(core.x + Math.cos(q) * 68 * k * sq, core.y + Math.sin(q) * 48 * k * sq, q * 2, 9 * k, i % 2 ? "#dfe6ff" : "#ff6b88", mc * 0.9); }
      for (i = 0; i < P.n(8); i++) { q = -i / P.n(8) * TAU - t / 310; P.petal(core.x + Math.cos(q) * 90 * k * sq, core.y + Math.sin(q) * 60 * k * sq, q, 8 * k, "#c0123f", mc); }
      for (i = 0; i < 6; i++) { q = i / 6 * TAU + t / 520; P.text("ᚱᛟᚦᛉᛞᛃ"[i], core.x + Math.cos(q) * 54 * k, core.y + Math.sin(q) * 54 * k, 13 * k, "#eef2ff", mc, 400); }
      P.add(false);
    }
    P.add(true); u = seg(t, 670, 800); if (u > 0 && u < 1) { P.glow(core.x, core.y, 120 * k * u, "#ffffff", 1 - u); P.ring(core.x, core.y, 100 * k * u, 100 * k * u, "#ff2f5e", 3, 1 - u); }
    var ang = Math.atan2(T.cy - core.y, T.cx - core.x), dist = Math.hypot(T.cx - core.x, T.cy - core.y);
    function at(v, off) { return { x: core.x + Math.cos(ang) * dist * v - Math.sin(ang) * (off || 0), y: core.y + Math.sin(ang) * dist * v + Math.cos(ang) * (off || 0) }; }
    /* pulse 1: red-black wave ring that passes through */
    u = seg(t, 700, 860);
    if (u > 0 && u < 1) for (i = 0; i < 4; i++) { var v = u * 1.3 - i * 0.09; if (v < 0) continue; var p = at(v); P.add(false); P.ring(p.x, p.y, 13 * k * (1 + v), 34 * k * (1 + v), "#14000a", 8, 1 - u * 0.5, ang); P.add(true); P.ring(p.x, p.y, 13 * k * (1 + v), 34 * k * (1 + v), "#ff2f5e", 3, (1 - i * 0.2) * (1 - inn(u)), ang); }
    /* pulse 2: violet-red lance with a twin helix trail */
    u = seg(t, 830, 990);
    if (u > 0 && u < 1) {
      var tipv = out(u), tip2 = at(tipv);
      [1, -1].forEach(function (s) { var hx = []; for (var n = 0; n <= 22; n++) { var v = tipv * (0.35 + 0.65 * n / 22); hx.push(at(v, s * Math.sin(n * 0.9 - t / 30) * 12 * k)); } P.line(hx, "#8b3dff", 3, 0.9); });
      P.line([at(Math.max(0, tipv - 0.5)), tip2], "#ff2f5e", 11 * k, 0.55); P.line([at(Math.max(0, tipv - 0.35)), tip2], "#fff", 3, 1);
      P.shape(tip2.x, tip2.y, ang, 30 * k, "#ffd9e2", 1, function () { g.moveTo(1.3, 0); g.lineTo(-0.5, -0.42); g.lineTo(-0.1, 0); g.lineTo(-0.5, 0.42); g.closePath(); });
    }
    /* pulse 3: seed flies in an arc, then a black lotus opens */
    u = seg(t, 940, 1060);
    if (u > 0 && u < 1) { var sp = []; for (i = 0; i <= 12; i++) sp.push(bez(core, { x: (core.x + T.cx) / 2, y: Math.min(core.y, T.cy) - 70 * k }, { x: T.cx, y: T.cy }, u * i / 12)); P.line(sp, "#3d0030", 12 * k, 0.9); P.line(sp, "#ff7a9c", 2.5, 1); var s3 = sp[sp.length - 1]; P.glow(s3.x, s3.y, 20 * k, "#8b3dff", 1); }
    var lo = seg(t, 1060, 1480);
    if (lo > 0 && lo < 1) {
      var o = out(seg(t, 1060, 1230));
      [[10, 74, "#12000f", "#ff2f5e", 0], [8, 50, "#2a0030", "#c58bff", 0.4]].forEach(function (l) {
        for (i = 0; i < l[0]; i++) { q = i / l[0] * TAU + l[4] + lo * 0.5; var L = l[1] * k * o, px = T.cx + Math.cos(q) * L * 0.55, py = T.cy + Math.sin(q) * L * 0.42; P.add(false); P.petal(px, py, q, L * 0.55, l[2], 1 - inn(lo)); P.add(true); P.line([{ x: T.cx, y: T.cy }, { x: T.cx + Math.cos(q) * L, y: T.cy + Math.sin(q) * L * 0.76 }], l[3], 1.6, 1 - lo); }
      });
      P.glow(T.cx, T.cy, 60 * k, "#ffffff", 1 - seg(t, 1060, 1200));
    }
    /* memory shatter: cracks, glass, red ice, cold fog */
    var sh = seg(t, 1100, 1450);
    if (sh > 0 && sh < 1) {
      P.cracks(T.cx, T.cy, 110 * k, out(sh), "#ff2f5e", 1 - inn(sh), 19); P.cracks(T.cx, T.cy, 80 * k, out(sh), "#8b3dff", 1 - sh, 57);
      for (i = 0; i < P.n(10); i++) { q = i / P.n(10) * TAU; var L = 56 * k * out(seg(t, 1100, 1220)); P.shard(T.cx + Math.cos(q) * L, T.cy + Math.sin(q) * L * 0.7, q + Math.PI / 2, 15 * k, i % 2 ? "#ff3b5c" : "#ffb3c4", 1 - sh); }
      P.ring(T.cx, T.cy + T.h * 0.25, 130 * k * out(sh), 40 * k * out(sh), "#ff2f5e", 4, 1 - sh);
      P.burst(T.cx, T.cy, 16, 130 * k, sh, 31, "shard", ["#eef2ff", "#ff6b88", "#b58bff"], 8 * k);
      P.add(false);
      for (i = 0; i < P.n(9); i++) P.glow(T.cx + (rnd(i) - 0.5) * T.w * (0.8 + sh), T.cy + T.h * 0.2 + (rnd(i + 3) - 0.5) * 30 - sh * 20, (22 + 26 * sh) * k, i % 2 ? "#2b0b3d" : "#14000f", life(t, 1120, 1600, 140) * 0.7);
    }
    /* shards return to Evey */
    P.add(true);
    for (i = 0; i < P.n(14); i++) { u = seg(t, 1420 + i * 10, 1700 + i * 8); if (u > 0 && u < 1) { var rp = bez({ x: T.cx + (rnd(i) - 0.5) * 90, y: T.cy + (rnd(i + 1) - 0.5) * 70 }, { x: (T.cx + E.x) / 2 + (rnd(i + 2) - 0.5) * 120, y: Math.min(T.cy, E.y) - 80 * k }, E, inn(u)); P.shard(rp.x, rp.y, u * 8, 6 * k, i % 2 ? "#eef2ff" : "#ff6b88", 1 - u * 0.4); } }
    P.glow(E.x, E.y, 55 * k, "#ff2f5e", 0.55 * rise);
    P.add(false);
    g.save(); g.beginPath(); g.rect(0, 0, S.W, water + 10 * k * (1 - rise)); g.clip();
    P.pet(S.look.icon, E.x, E.y - (t > 700 && t < 1100 ? Math.sin((t - 700) / 130 * Math.PI) * 6 : 0), 66 * k, seg(t, 40, 180) * (1 - seg(t, 1760, 1850)), dir > 0, 0, "#ff2f5e");
    g.restore();
  }

  /* ---------------- Netherwing: dragon awakening, quantum core, wide beams, cataclysm ---------------- */
  function lily(P, g, x, y, r, u, al) {
    if (u <= 0 || al <= 0) return;
    P.line([{ x: x, y: y + r }, { x: x, y: y }], "#3c6b4f", 1.6, al);
    for (var i = 0; i < 7; i++) {
      var a = -Math.PI / 2 + (i - 3) * 0.5, c = { x: x + Math.cos(a) * r * u, y: y + Math.sin(a) * r * 1.25 * u }, e = { x: x + Math.cos(a) * r * 1.5 * u, y: y + Math.sin(a) * r * 0.55 * u + 2 }, pts = [];
      for (var n = 0; n <= 7; n++) pts.push(bez({ x: x, y: y }, c, e, n / 7));
      P.line(pts, "#ff4f9a", 2.4, al); P.line([{ x: x, y: y }, { x: x + Math.cos(a) * r * 1.15 * u, y: y + Math.sin(a) * r * 1.5 * u }], "#ffd0ea", 0.9, al); P.glow(x + Math.cos(a) * r * 1.15 * u, y + Math.sin(a) * r * 1.5 * u, 3, "#ffffff", al);
    }
  }
  function circle(P, g, x, y, r, ry, t, al) {
    if (al <= 0 || r <= 1) return;
    P.ring(x, y, r, r * ry, "#9b4dff", 3, al); P.ring(x, y, r * 0.82, r * 0.82 * ry, "#7d8cff", 1.4, al); P.ring(x, y, r * 0.55, r * 0.55 * ry, "#ff9ad5", 1.4, al);
    for (var tri = 0; tri < 2; tri++) { var pts = []; for (var i = 0; i <= 3; i++) { var q = i * TAU / 3 + tri * Math.PI + t / 700; pts.push({ x: x + Math.cos(q) * r * 0.82, y: y + Math.sin(q) * r * 0.82 * ry }); } P.line(pts, "#cdbbff", 1.2, al * 0.8); }
    for (var j = 0; j < P.n(16); j++) { var a = j / P.n(16) * TAU - t / 600; P.text("✦◇ᛉ✧"[j % 4], x + Math.cos(a) * r * 0.91, y + Math.sin(a) * r * 0.91 * ry, Math.max(8, r * 0.09), "#e8dcff", al, 400); }
  }
  function netherwing(g, P, t, S) {
    var H = S.home, k = S.k, dir = S.dir, ts = S.targets, i, q, u;
    var size = Math.min(S.W * 0.34, S.H * 0.24, 170), aw = out(seg(t, 0, 350)), gone = seg(t, 1800, 2250);
    var D = { x: H.x, y: H.y - 24 * k + Math.sin(t / 190) * 4 };
    var lift = out(seg(t, 350, 700)) - out(seg(t, 850, 950)), mouth = { x: D.x + dir * size * 0.62, y: D.y - size * 0.18 - lift * size * 0.12 };
    var tx = 0, ty = 0; ts.forEach(function (x) { tx += x.cx / ts.length; ty += x.cy / ts.length; });
    /* magic circle under the dragon, spider lilies, rising souls */
    var floor = D.y + size * 0.52, ma = life(t, 0, 2150, 260);
    P.add(true); circle(P, g, D.x, floor, size * 0.95 * aw, 0.3, t, ma); P.add(false);
    var fl = life(t, 80, 2100, 300);
    for (i = 0; i < P.n(11); i++) lily(P, g, D.x + (i / P.n(11) - 0.45) * size * 2.3, floor + (rnd(i) - 0.3) * size * 0.3, (9 + rnd(i + 7) * 7) * k, out(seg(t, 90 + i * 25, 420 + i * 25)), fl);
    P.add(true);
    for (i = 0; i < P.n(12); i++) { u = (t / 1000 + rnd(i)) % 1; var sx = D.x + (rnd(i + 3) - 0.5) * size * 2 + Math.sin(u * 8 + i) * 8, sy = floor - u * size * 1.3; P.glow(sx, sy, 7 * k, "#c9b8ff", ma * (1 - u)); P.line([{ x: sx, y: sy }, { x: sx - Math.sin(u * 8 + i) * 6, y: sy + 14 }], "#e8dcff", 1.2, ma * (1 - u) * 0.7); }
    /* space cracks behind the dragon, closing at the end */
    P.cracks(D.x - dir * size * 0.2, D.y - size * 0.15, size * 1.15, out(seg(t, 500, 850)) * (1 - seg(t, 1750, 2150)), "#9b4dff", life(t, 500, 2150, 220) * 0.85, 7);
    /* wings: open, beat during the attack, fold at the end */
    var open = out(seg(t, 60, 380)) * (1 - inn(seg(t, 1750, 2100))), flap = Math.sin(t / 130) * 0.08 - 0.25 * (out(seg(t, 850, 950)) - seg(t, 1100, 1300));
    function wing(ox, oy, s, al, scale) {
      var root = { x: ox + s * size * 0.12, y: oy }, pts = [], n = 4;
      for (var j = 0; j <= n; j++) { var a = -1.25 + j * 0.42 + flap, L = size * (1.15 - j * 0.13) * scale * (0.25 + 0.75 * open); pts.push({ x: root.x + s * Math.cos(a) * L, y: root.y + Math.sin(a) * L }); }
      var gr = g.createLinearGradient(root.x, root.y, pts[1].x, pts[1].y); gr.addColorStop(0, "#12002b"); gr.addColorStop(1, "#6b2bd6");
      P.a(al * 0.72); g.fillStyle = gr; g.beginPath(); g.moveTo(root.x, root.y); g.lineTo(pts[0].x, pts[0].y);
      for (var m = 1; m <= n; m++) g.quadraticCurveTo(root.x + (pts[m - 1].x + pts[m].x - 2 * root.x) * 0.3, root.y + (pts[m - 1].y + pts[m].y - 2 * root.y) * 0.3, pts[m].x, pts[m].y);
      g.closePath(); g.fill();
      pts.forEach(function (p) { P.line([root, p], "#c49bff", 1.8, al); P.glow(p.x, p.y, 7 * k, "#ff9ad5", al); });
    }
    if (open > 0) { wing(D.x, D.y - 6, -1, 1 - gone, 1); wing(D.x, D.y - 6, 1, 1 - gone, 1); }
    /* afterimages of head and wings during the assault */
    if (t > 850 && t < 1350) for (i = 3; i > 0; i--) { var off = dir * i * 20 * k; wing(D.x - off, D.y - 6, -dir, 0.14, 1.05); P.pet(S.look.icon, D.x - off, D.y - lift * size * 0.1, size * 0.9, 0.22 - i * 0.05, dir > 0); }
    P.glow(D.x, D.y, size * 0.8, "#7b2cff", 0.7 * aw * (1 - gone));
    P.pet(S.look.icon, D.x + dir * size * 0.08 * (out(seg(t, 850, 940)) - seg(t, 1200, 1500)), D.y - lift * size * 0.1, size * (0.5 + 0.5 * aw), aw * (1 - gone), dir > 0, -dir * lift * 0.28, "#a855f7");
    /* electricity over body and wings */
    var el = life(t, 400, 1300, 100);
    if (el > 0) for (i = 0; i < P.n(9); i++) { var sd = Math.floor(t / 70) * 13 + i * 31; q = rnd(sd) * TAU; P.zap(D.x + (rnd(sd + 1) - 0.5) * size * 0.5, D.y + (rnd(sd + 2) - 0.5) * size * 0.4, D.x + Math.cos(q) * size, D.y + Math.sin(q) * size * 0.65, i % 2 ? "#9b4dff" : "#ff9ad5", 1.6, el * 0.85, sd, 24); }
    /* quantum core in front of the mouth */
    var cg = out(seg(t, 350, 820)), ca = life(t, 350, 1330, 90), cr = size * 0.27 * cg * (1 + 0.06 * Math.sin(t / 30));
    if (ca > 0 && cr > 1) {
      for (i = 0; i < P.n(20); i++) { u = (seg(t, 350, 880) * 2 + rnd(i + 11)) % 1; q = rnd(i) * TAU + u * 3; var d = (1 - u) * size * 1.2; if (t < 880) P.petal(mouth.x + Math.cos(q) * d, mouth.y + Math.sin(q) * d, q + 1.6, 7 * k, i % 3 ? "#ff6fb5" : "#c9a6ff", u * ca); }
      P.glow(mouth.x, mouth.y, cr * 2.6, "#9b4dff", ca);
      P.add(false); P.a(ca * 0.9); g.fillStyle = "#0a0016"; g.beginPath(); g.arc(mouth.x, mouth.y, cr * 1.05, 0, TAU); g.fill(); P.add(true);
      P.glow(mouth.x, mouth.y, cr, "#ffffff", ca);
      for (i = 0; i < 4; i++) P.ring(mouth.x, mouth.y, cr * (1.35 + i * 0.28), cr * (0.45 + i * 0.2), ["#cdbbff", "#ff9ad5", "#7d8cff", "#9b4dff"][i], 2, ca, t / (200 + i * 70) * (i % 2 ? -1 : 1) + i);
    }
    /* wide beams to every real target: black edge, violet body, white core, wave layers */
    ts.forEach(function (T, n) {
      var hitAt = S.plan.hit(n, ts.length), grow = out(seg(t, 870 + n * 40, hitAt)), ba = life(t, 870, 1620, 130);
      if (grow <= 0 || ba <= 0) return;
      var mid = { x: (mouth.x + T.cx) / 2, y: (mouth.y + T.cy) / 2 - (30 + n * 16) * k * (n % 2 ? -1 : 1) }, pts = [];
      for (var j = 0; j <= 24; j++) pts.push(bez(mouth, mid, { x: T.cx, y: T.cy }, grow * j / 24));
      var wd = Math.min(34, 46 / Math.sqrt(ts.length) + 8) * k * (1 - 0.6 * seg(t, 1450, 1620)) * (1 + 0.1 * Math.sin(t / 25));
      P.add(false); P.line(pts, "#07000f", wd * 1.6, ba * 0.85); P.add(true);
      P.line(pts, "#6a1fd0", wd * 1.15, ba * 0.9); P.line(pts, "#c084ff", wd * 0.66, ba); P.line(pts, "#ffffff", wd * 0.3, ba);
      [0, 2.1, 4.2].forEach(function (ph, w) { P.line(pts.map(function (p, j) { return { x: p.x, y: p.y + Math.sin(j * 0.8 - t / 45 + ph) * wd * 0.85 }; }), ["#ff9ad5", "#7d8cff", "#e8dcff"][w], 1.6, ba * 0.85); });
      for (var m = 0; m < P.n(9); m++) { u = (t / 260 + m / P.n(9)) % 1; if (u > grow) continue; var p = bez(mouth, mid, { x: T.cx, y: T.cy }, u); P.petal(p.x, p.y + Math.sin(u * 14 + m) * wd, u * 9 + m, 9 * k, m % 2 ? "#ff5fa8" : "#ffd0ea", ba); }
    });
    /* cataclysm: shattered space, great circle, shockwaves, white flash then violet dark */
    var cat = seg(t, 1300, 1850);
    if (cat > 0 && cat < 1) {
      P.add(false); P.a(life(t, 1380, 1780, 90) * 0.42); g.fillStyle = "#12002b"; g.fillRect(S.field.x, S.field.y, S.field.w, S.field.h); P.add(true);
      circle(P, g, tx, ty, Math.min(S.W * 0.42, 210) * out(seg(t, 1300, 1500)), 0.62, t * 2, life(t, 1300, 1800, 100));
      for (i = 0; i < 3; i++) { u = seg(t, 1300 + i * 80, 1700 + i * 80); if (u > 0) P.ring(tx, ty, S.W * (0.15 + i * 0.12) * out(u) + 10, S.H * (0.08 + i * 0.05) * out(u) + 5, i === 1 ? "#ff9ad5" : "#9b4dff", 6 - i, 1 - u); }
      ts.forEach(function (T, n) {
        var v = seg(t, S.plan.hit(n, ts.length), 1850); if (v <= 0 || v >= 1) return;
        P.cracks(T.cx, T.cy, 105 * k, out(Math.min(1, v * 2)), "#7d8cff", 1 - inn(v), 101 + n * 9);
        P.glow(T.cx, T.cy, 95 * k * (0.4 + out(v)), "#ffffff", 1 - seg(v, 0, 0.45)); P.glow(T.cx, T.cy, 120 * k * out(v), "#9b4dff", 1 - v);
        P.ring(T.cx, T.cy, 100 * k * out(v), 100 * k * out(v), "#e8dcff", 3, 1 - v);
        P.burst(T.cx, T.cy, 12, 125 * k, v, 201 + n, "shard", ["#e8dcff", "#9b4dff", "#7d8cff"], 9 * k);
        P.burst(T.cx, T.cy, 14, 160 * k, v, 301 + n, "petal", ["#ff5fa8", "#ffd0ea"], 9 * k);
      });
    }
    /* return: falling petals, core dissolving into particles */
    P.add(true);
    for (i = 0; i < P.n(18); i++) { u = seg(t, 1650 + i * 15, 2250); if (u > 0) P.petal(tx + (rnd(i) - 0.5) * S.W * 0.5 + Math.sin(u * 6 + i) * 18, ty - 90 * k + u * 170 * k + rnd(i + 4) * 40, u * 5 + i, 7 * k, i % 2 ? "#ff7ab8" : "#ffd0ea", 1 - u); }
    for (i = 0; i < P.n(16); i++) { u = seg(t, 1300, 1900); if (u > 0 && u < 1) { q = rnd(i + 50) * TAU; P.star(mouth.x + Math.cos(q) * u * 90 * k, mouth.y + Math.sin(q) * u * 70 * k, 5 * k, i % 2 ? "#cdbbff" : "#ff9ad5", 1 - u, q); } }
    P.add(false);
  }

  /* timeline feedback: pulsing frame on the pet's chip, name pop-up, light thread to the pet */
  function timeline(g, P, t, S) {
    var c = S.chip; if (!c) return;
    var a = life(t, 0, S.plan.dur, 180), pulse = 0.5 + 0.5 * Math.sin(t / 90), col = S.look.a;
    P.add(true);
    g.strokeStyle = col; [[9, 0.25], [4, 0.6], [1.5, 1]].forEach(function (l) { P.a(a * l[1]); g.lineWidth = l[0]; g.beginPath(); if (g.roundRect) g.roundRect(c.x - 2 - pulse * 2, c.y - 2 - pulse * 2, c.w + 4 + pulse * 4, c.h + 4 + pulse * 4, c.h); else g.rect(c.x - 2, c.y - 2, c.w + 4, c.h + 4); g.stroke(); });
    P.glow(c.cx, c.cy, c.w * 0.65, col, a * 0.35 * pulse);
    var th = life(t, 0, 750, 160), grow = out(seg(t, 0, 320));
    if (th > 0) { var pts = [], p0 = { x: c.cx, y: c.y + c.h }, p2 = S.home; for (var i = 0; i <= 20; i++) pts.push(bez(p0, { x: c.cx, y: (p0.y + p2.y) / 2 }, p2, grow * i / 20)); P.line(pts, col, 5, th * 0.3); P.line(pts, "#fff", 1.2, th * 0.8); var e = pts[pts.length - 1]; P.star(e.x, e.y, 9, "#fff", th, t / 100); }
    P.add(false);
    var name = S.look.icon + " " + S.name, x = Math.max(66, Math.min(S.W - 66, c.cx)), y = c.y + c.h + 16, pa = life(t, 40, 1000, 140);
    if (pa > 0) { P.a(pa * 0.92); g.fillStyle = "#0b0718"; g.strokeStyle = col; g.lineWidth = 1.5; g.beginPath(); if (g.roundRect) g.roundRect(x - 58, y - 11, 116, 22, 11); else g.rect(x - 58, y - 11, 116, 22); g.fill(); g.stroke(); P.text(name, x, y, 12, "#fff", pa); }
  }

  var DRAW = { "Little Ica": ica, "Evey": evey, "Netherwing": netherwing };
  window.gaPetFx = function (E, name, targets, heal, o) {
    var plan = window.gaPetPlan[name]; if (!plan || !targets.length || !E.L.scale) return;
    var sc = o.sc, W = E.W, H = E.H, box = E.layerBox;
    var entry = E.s.spawn("fx-petfx", 0, 0, { dur: Math.round(plan.dur * sc), style: "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;animation:none;transform:none;opacity:1" });
    if (!entry) return;
    var cv = document.createElement("canvas"), dpr = Math.min(window.devicePixelRatio || 1, E.L.rich && GaP2.tier() !== "low" ? 1.5 : 1);
    cv.className = "ga-p2"; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.cssText = "position:absolute;left:0;top:0;width:" + W + "px;height:" + H + "px";
    entry.el.appendChild(cv);
    var g = cv.getContext("2d"); if (!g) return;
    var low = !E.L.rich || GaP2.tier() === "low" || (navigator.hardwareConcurrency || 8) <= 4, P = tools(g, low);
    var fieldEl = box && box.querySelector(".ga-field"), field = fieldEl ? E.s.measure(fieldEl) : { x: 0, y: 0, w: W, h: H };
    var k = Math.max(0.62, Math.min(1.15, W / 900)), A = o.owner, tx = 0;
    targets.forEach(function (t) { tx += t.cx / targets.length; });
    var home = { x: Math.max(80 * k, Math.min(W - 80 * k, A.cx)), y: Math.max(field.y + 50 * k, A.cy - 18) };
    var chip = null, chips = box ? box.querySelectorAll(".ga-chip") : [];
    for (var i = 0; i < chips.length && !chip; i++) if (chips[i].textContent.indexOf(name) >= 0 && chips[i].classList.contains("e") === !!o.enemy) chip = chips[i];
    if (chip && chip.parentNode) { var ln = chip.parentNode; ln.scrollLeft += chip.getBoundingClientRect().left - ln.getBoundingClientRect().left - ln.clientWidth / 2 + chip.offsetWidth / 2; }
    var S = { name: name, plan: plan, look: LOOK[name], targets: targets, heal: heal, home: home, k: k, W: W, H: H, field: field, dir: tx >= home.x ? 1 : -1, chip: chip ? E.s.measure(chip) : null };
    var calm = false; try { calm = matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { /* unknown */ }
    if (E.L.shake && !calm && fieldEl && fieldEl.animate) fieldEl.animate([{ transform: "scale(1)" }, { transform: "scale(" + (name === "Netherwing" ? 1.04 : 1.025) + ")", offset: 0.3 }, { transform: "scale(" + (name === "Netherwing" ? 1.03 : 1.015) + ")", offset: 0.75 }, { transform: "scale(1)" }], { duration: plan.dur * sc, easing: "ease-in-out" });
    var t0 = performance.now();
    function frame(now) {
      if (!cv.isConnected) return;                       /* finished, skipped or battle closed */
      var t = (now - t0) / sc;
      if (t < plan.dur && GaP2.skip(cv, now)) return requestAnimationFrame(frame);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H);
      if (t >= plan.dur) return;
      P.a(life(t, 0, plan.dur, 260) * (name === "Netherwing" ? 0.5 : name === "Evey" ? 0.42 : 0.22)); g.fillStyle = "rgb(" + S.look.dim + ")"; g.fillRect(field.x, field.y, field.w, field.h);
      DRAW[name](g, P, t, S);
      timeline(g, P, t, S);
      P.text(S.look.title, W / 2, field.y + field.h - 10, Math.max(10, Math.min(14, W / 34)), "#fff", life(t, 100, plan.dur - 100, 200));
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  };
})();
