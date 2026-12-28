
(function (W) {
  var live = [], JADE = "#4fe3c1", GREEN = "#14966f", GOLD = "#ffd76a", PALE = "#fff8d8", VIO = "#b57bff";
  W.gaTyClear = function () { live.splice(0).forEach(function (s) { clearTimeout(s.t); s.el.remove(); }); };
  W.gaTyFx = function (kind, target, caster) {
    var box = document.querySelector("#gaBattle"), V = W.GachaArena && W.GachaArena.CombatVFX, lv = V ? V.Settings.get() : "full";
    if (!box || !target || lv === "off") return;
    var vw = innerWidth, vh = innerHeight, lite = lv === "reduced" || vw < 640, still = W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches;
    function at(c) {
      var n = c && box.querySelector('.ga-team[data-t="' + c.teamId + '"] .ga-card[data-c="' + c.characterId + '"]');
      if (!n) return { x: vw / 2, y: vh / 2, w: 110, h: 130 };
      var r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }
    var T = at(target), F = at(caster), R = Math.max(46, Math.min(90, F.w * .6));
    function el(tag, a, p) { var n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (var k in a) n.setAttribute(k, a[k]); if (p) p.appendChild(n); return n; }
    var svg = el("svg", { "class": "tyf", "aria-hidden": "true", viewBox: "0 0 " + vw + " " + vh }); box.appendChild(svg);
    function g(p, x, y) { return el("g", x == null ? {} : { transform: "translate(" + x + " " + y + ")" }, p || svg); }
    function an(n, frames, w, d, ease) {
      if (still) { var m = frames[frames.length > 2 ? 1 : frames.length - 1].transform; frames.forEach(function (f) { if (m) f.transform = m; }); }
      n.animate(frames, { delay: w, duration: d, fill: "both", easing: ease || "ease-out" }); return n;
    }
    function show(p, w, d) { return an(g(p), [{ opacity: 0 }, { opacity: 1, offset: .15 }, { opacity: 1, offset: .78 }, { opacity: 0 }], w, d); }
    function pop(p, w, d, from, to, rot) { return an(g(p), [{ opacity: 0, transform: "scale(" + from + ") rotate(0deg)" }, { opacity: 1, offset: .3 }, { opacity: 0, transform: "scale(" + to + ") rotate(" + (rot || 0) + "deg)" }], w, d); }
    function path(p, d, col, sw, fill, op) { return el("path", { d: d, stroke: col, "stroke-width": sw, fill: fill || "none", "stroke-linecap": "round", "stroke-linejoin": "round", opacity: op == null ? 1 : op }, p); }
    function draw(p, d, col, sw, w, dur, op) { var n = path(p, d, col, sw, null, op); n.setAttribute("pathLength", 1); n.style.strokeDasharray = "1 1"; return an(n, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], w, dur); }
    function pt(r, a) { a = (a - 90) * Math.PI / 180; return (r * Math.cos(a)).toFixed(1) + " " + (r * Math.sin(a)).toFixed(1); }
    /* Quạt giấy: mỗi nan mang một nếp giấy, xòe từ giữa rồi sáng lần lượt */
    function fan(p, r, w, span) {
      var n = 9, step = span / (n - 1), i, a, q, rib;
      for (i = 0; i < n; i++) {
        a = -span / 2 + i * step; rib = g(p);
        an(rib, [{ transform: "rotate(0deg)" }, { transform: "rotate(" + a + "deg)" }], w, 380, "cubic-bezier(.2,.9,.3,1.15)");
        q = step / 2 + .6;
        path(rib, "M" + pt(r * .38, -q) + "L" + pt(r, -q) + "Q" + pt(r * 1.05, 0) + " " + pt(r, q) + "L" + pt(r * .38, q) + "Z", GOLD, 1, i % 2 ? GREEN : JADE, .82);
        path(rib, "M0 0V" + -r, "#8a5a18", 2.5);
        an(path(rib, "M0 0V" + -r, PALE, 1.5), [{ opacity: 0 }, { opacity: 1 }], w + 180 + i * 45, 180);
        path(rib, "M" + pt(r * .7, -q * .6) + "Q" + pt(r * .84, 0) + " " + pt(r * .7, q * .6), PALE, 1, null, .6);
      }
      el("circle", { r: r * .06, fill: GOLD, stroke: "#8a5a18" }, p);
    }
    function charm(p, s) {
      var c = g(p); c.setAttribute("transform", "scale(" + s + ")");
      el("rect", { x: -8, y: -15, width: 16, height: 30, rx: 2, fill: "#fff0b0", stroke: JADE, "stroke-width": 1.5 }, c);
      path(c, "M-4-10H4M0-10V-3L-4 1H4L-3 8Q0 12 4 7", "#a3334a", 1.6); return c;
    }
    function sigil(p, r, flat, w, d) {
      var c = show(p, w, d); c = g(c); c.setAttribute("transform", "scale(1 " + flat + ")"); c = g(c);
      an(c, [{ transform: "rotate(0deg) scale(.3)" }, { transform: "rotate(40deg) scale(1)", offset: .3 }, { transform: "rotate(130deg) scale(1.04)" }], w, d, "linear");
      [[1, GOLD, 2.5, "none"], [.88, JADE, 6, "3 9"], [.62, JADE, 1.5, "none"], [.5, GOLD, 4, "14 8 2 8"]].forEach(function (a) { el("circle", { r: r * a[0], fill: "none", stroke: a[1], "stroke-width": a[2], "stroke-dasharray": a[3] }, c); });
      for (var i = 0; i < 8; i++) path(g(c), "M" + pt(r * .7, i * 45 - 7) + "L" + pt(r * .82, i * 45) + "L" + pt(r * .7, i * 45 + 7) + "M" + pt(r * .64, i * 45) + "L" + pt(r * .8, i * 45), PALE, 1.5);
    }
    function jag(x1, y1, x2, y2, amp) { var d = "M" + x1 + " " + y1, i, t, dx = x2 - x1, dy = y2 - y1, l = Math.hypot(dx, dy) || 1, o; for (i = 1; i < 7; i++) { t = i / 7; o = (i % 2 ? 1 : -1) * amp * (.4 + Math.random() * .6); d += "L" + (x1 + dx * t - dy / l * o) + " " + (y1 + dy * t + dx / l * o); } return d + "L" + x2 + " " + y2; }
    function bolt(p, x1, y1, x2, y2, w, d, sw) {
      var c = show(p, w, d), m = jag(x1, y1, x2, y2, 14), i, t;
      draw(c, m, VIO, sw * 3, w, d * .3, .5); draw(c, m, "#eee0ff", sw, w, d * .3);
      for (i = 1; i < 4; i++) { t = i / 4; var x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t; draw(c, jag(x, y, x + (i % 2 ? 34 : -34), y + 16, 7), VIO, sw * .7, w + d * .15, d * .3); }
    }
    function cloud(p, s, col) { var c = g(p); c.setAttribute("transform", "scale(" + s + ")"); path(c, "M-70 12C-78-8-50-18-38-6C-40-38 16-42 20-10C32-30 68-16 56 4C80 0 82 20 60 20H-60C-72 20-76 14-70 12Z", col, 2.5, "#16735f", .55); path(c, "M-38-6C-18-18 2 2-10 10C-20 14-24 2-16 1M20-10C38-14 48 6 36 10C28 12 24 2 32 1", GOLD, 2); }
    /* Đuôi hồ ly năng lượng: thân mềm, viền vàng, lõi sáng, ánh chạy dọc */
    function tail(p, ang, len, w, d, i) {
      var o = g(p); o.setAttribute("transform", "rotate(" + ang + ")"); var c = an(g(show(o, w, d)), [{ transform: "rotate(" + (i % 2 ? 9 : -9) + "deg) scale(.2)" }, { transform: "rotate(" + (i % 2 ? -5 : 5) + "deg) scale(1)", offset: .45 }, { transform: "rotate(" + (i % 2 ? 4 : -4) + "deg) scale(1)" }], w, d, "ease-in-out");
      var k = len / 100; c = g(c); c.setAttribute("transform", "scale(" + k * (i % 2 ? -1 : 1) + " " + k + ")");
      var body = "M0 0C-8-24-34-44-24-72C-18-90 6-84 8-100C38-76 32-54 16-38C6-26 6-12 0 0Z", core = "M0 0C0-28-14-48-6-68C0-82 8-86 8-98";
      path(c, body, JADE, 9, null, .18); path(c, body, GOLD, 1.2, JADE, .38); path(c, "M-2-18C-14-38-22-54-16-70M5-28C18-45 24-64 13-86", PALE, .8, null, .7);
      draw(c, core, PALE, 2.5, w + 150 + i * 70, 500);
    }
    function ride(n, curve, w, d) {
      var L = curve.getTotalLength(), f = [], i, q;
      for (i = 0; i <= 8; i++) { q = curve.getPointAtLength(L * i / 8); f.push({ transform: "translate(" + q.x + "px," + q.y + "px)", opacity: i && i < 8 ? 1 : 0 }); }
      an(n, f, w, d, "ease-in-out");
    }
    function link(w, d) {
      var mx = (F.x + T.x) / 2, my = Math.max(30, Math.min(F.y, T.y) - Math.max(70, Math.abs(T.x - F.x) * .25)), c = show(svg, w, d), m = "M" + F.x + " " + F.y + "Q" + mx + " " + my + " " + T.x + " " + T.y, i, core;
      draw(c, m, GREEN, 16, w, 500, .35); draw(c, m, JADE, 7, w + 60, 500, .8); core = draw(c, m, PALE, 2.5, w + 120, 500);
      draw(c, "M" + F.x + " " + F.y + "Q" + (mx + 36) + " " + (my + 40) + " " + T.x + " " + T.y, GOLD, 1.5, w + 150, 600);
      for (i = 0; i < (lite ? 3 : 6); i++) { var h = g(c); charm(h, .7); ride(h, core, w + 200 + i * 150, 650); }
    }
    function bless(w) {
      var c = g(svg, T.x, T.y), i, n = lite ? 5 : 8;
      sigil(g(c, 0, T.h * .45), T.w * .75, .34, w, 1100);
      charm(pop(c, w, 450, .4, 1.1), 3);
      for (i = 0; i < n; i++) { var a = i * 360 / n, h = an(g(c), [{ opacity: 0, transform: "translate(0px,0px)" }, { opacity: 1, offset: .25 }, { opacity: 0, transform: "translate(" + pt(T.w * .75, a).replace(" ", "px,") + "px)" }], w + 280, 750); charm(h, .8); }
      var orb = path(g(c), "M" + -T.w * .65 + " 10C" + -T.w * .4 + " " + T.h * .65 + " " + T.w * .7 + " " + T.h * .45 + " " + T.w * .62 + " 0S" + -T.w * .3 + " " + -T.h * .65 + " 0 " + -T.h * .45, "none", 0);
      [[12, JADE, .35], [6, JADE, .8], [2, GOLD, 1]].forEach(function (q, j) { draw(show(c, w + 200, 900), orb.getAttribute("d"), q[1], q[0], w + 200 + j * 60, 550, q[2]); });
    }
    function label(x, y, str, size, w, d) {
      var c = show(g(svg, x, y), w, d), t = el("text", { fill: GOLD, "font-size": size }, an(g(c), [{ transform: "scale(1.5)" }, { transform: "scale(1)" }], w, 300)); t.textContent = str;
      draw(c, "M" + -size * 5 + " " + size * .5 + "Q0 " + size * .9 + " " + size * 5 + " " + size * .5, PALE, 2, w + 250, 500);
    }
    var total;
    if (kind === "basic") {
      total = 1400;
      sigil(g(svg, F.x, F.y + F.h * .46), F.w * .65, .32, 0, 800);
      for (var i = 0; i < (lite ? 7 : 12); i++) an(el("circle", { r: 3, fill: i % 3 ? JADE : GOLD }, g(svg, F.x, F.y)), [{ opacity: 0, transform: "translate(" + pt(R * 1.6, i * 61).replace(" ", "px,") + "px)" }, { opacity: 1, offset: .5 }, { opacity: 0, transform: "translate(0px,0px)" }], i * 12, 340, "ease-in");
      fan(show(g(svg, F.x, F.y), 80, 520), R, 100, 140);
      var mx = (F.x + T.x) / 2 + (T.x >= F.x ? -70 : 70), my = (F.y + T.y) / 2 - 60, m = "M" + F.x + " " + F.y + "Q" + mx + " " + my + " " + T.x + " " + T.y, trail = show(svg, 450, 600);
      draw(trail, m, GOLD, 13, 480, 320, .55); draw(trail, m, JADE, 8, 480, 320); var guide = draw(trail, m, PALE, 1.5, 480, 320);
      draw(trail, jag(F.x, F.y, mx, my, 16) + jag(mx, my, T.x, T.y, 16).replace("M", "L"), VIO, 2.5, 520, 320);
      for (var j = 3; j >= 0; j--) { var h = g(svg), s = g(h); s.setAttribute("opacity", [1, .5, .3, .15][j]); var spin = g(s); spin.setAttribute("transform", "rotate(" + (Math.atan2(T.y - F.y, T.x - F.x) * 180 / Math.PI + 90) + ")"); fan(spin, R * .62, 0, 120); ride(h, guide, 500 + j * 55, 340); }
      var hit = g(svg, T.x, T.y);
      draw(show(hit, 820, 450), "M" + -T.w * .7 + " " + T.h * .3 + "Q0 " + -T.h * .85 + " " + T.w * .7 + " " + T.h * .3 + "Q0 " + -T.h * .45 + " " + -T.w * .7 + " " + T.h * .3, PALE, 4, 820, 200);
      bolt(svg, T.x - 24, Math.max(0, T.y - 170), T.x + 10, T.y + T.h * .45, 860, 420, 3.5);
      sigil(hit, T.w * .45, 1, 900, 400);
      for (var k = 0; k < (lite ? 4 : 7); k++) { var z = an(g(hit), [{ opacity: 0, transform: "translate(0px,0px) rotate(0deg)" }, { opacity: 1, offset: .2 }, { opacity: 0, transform: "translate(" + pt(T.w * .7, k * 53).replace(" ", "px,") + "px) rotate(90deg)" }], 980, 400); charm(z, .55); el("circle", { cx: 9, cy: 12, r: 2.5, fill: GOLD }, z); }
    } else if (kind === "skill") {
      total = 2350;
      var back = g(svg, F.x, F.y);
      sigil(back, F.w * .8, 1, 0, 1500);
      [-70, -35, 0, 35, 70].forEach(function (a, i) { tail(back, a, F.h * 1.1, 80 + i * 60, 1500, i); });
      fan(show(g(back, 0, F.h * .2), 0, 1300), R, 50, 150);
      link(600, 1300); bless(1100);
      label(Math.max(75, Math.min(vw - 75, T.x)), Math.max(20, T.y - T.h * .58), "BENEDICTION", 16, 1400, 900);
    } else if (kind === "ult") {
      total = 3900;
      var Fp = g(svg, F.x, F.y), H = Math.min(vw, vh) * .3, cy = vh * .46;
      an(el("rect", { width: vw, height: vh, fill: "#0b2b2a" }, svg), [{ opacity: 0 }, { opacity: .62, offset: .12 }, { opacity: .7, offset: .75 }, { opacity: 0 }], 0, 3800);
      an(el("rect", { width: vw, height: vh, fill: "#2a1247" }, svg), [{ opacity: 0 }, { opacity: .4, offset: .5 }, { opacity: 0 }], 200, 3400);
      svg.appendChild(Fp);
      /* biển mây nhiều lớp */
      [[.96, 1.5, 1, 90], [.86, 1.1, -1, 65], [.14, .7, 1, 40]].forEach(function (l, j) { var row = an(g(show(svg, 800 + j * 150, 2800 - j * 150)), [{ transform: "translateX(" + -l[2] * l[3] + "px)" }, { transform: "translateX(" + l[2] * l[3] + "px)" }], 800, 3000, "linear"); for (var i = 0; i < (lite ? 4 : 7); i++) cloud(g(row, vw * i / (lite ? 3 : 6), vh * l[0] + (i % 2) * 16), l[1], JADE); });
      sigil(Fp, H, 1, 1000, 2500);
      for (var i = 0; i < 8; i++) { var q = pt(H * 1.12, i * 45).split(" "); charm(show(g(Fp, +q[0], +q[1]), 1100 + i * 90, 2300 - i * 90), 1); }
      /* linh hồ bán trong suốt + chín đuôi */
      var spirit = show(Fp, 500, 2900);
      for (var t = 0; t < (lite ? 7 : 9); t++) { var ang = -100 + t * 200 / (lite ? 6 : 8); tail(spirit, ang, H * (1.3 - Math.abs(ang) / 500), 600 + t * 80, 2700 - t * 40, t); if (t % 2 === 0) bolt(spirit, +pt(H, ang).split(" ")[0], +pt(H, ang).split(" ")[1], 0, 0, 1500 + t * 60, 600, 2); }
      var head = g(spirit, 0, -H * .66); head.setAttribute("transform", "translate(0 " + -H * .66 + ") scale(" + H / 130 + ")");
      path(head, "M0 34C-9 28-30 14-34-4L-40-46L-17-27Q0-35 17-27L40-46L34-4C30 14 9 28 0 34Z", GOLD, 2, JADE, .55);
      path(head, "M-33-36L-27-16L-19-23M33-36L27-16L19-23M-23-3Q-14-9-7 1M23-3Q14-9 7 1M0-24L-4-15L0-8L4-15ZM-4 24L0 28L4 24", PALE, 2.2);
      fan(show(Fp, 150, 3250), H * .95, 250, 165);
      for (var p = 0; p < (lite ? 8 : 16); p++) { var st = pt(H * (.7 + p % 4 * .25), p * 47).split(" "), en = pt(H * .25, p * 47 + 170).split(" "), ch = an(g(Fp), [{ opacity: 0, transform: "translate(" + st[0] + "px," + st[1] + "px)" }, { opacity: 1, offset: .25 }, { opacity: 0, transform: "translate(" + en[0] + "px," + en[1] + "px)" }], 200 + p * 80, 1400, "ease-in-out"); if (p % 3) el("circle", { r: 2.5, fill: GOLD }, ch); else charm(ch, .6); }
      label(vw / 2, vh * .2, "AMIDST THE REJOICING CLOUDS", Math.min(32, vw / 22), 1950, 1300);
      /* vung quạt: nhịp dừng ~2.0s rồi sóng cánh cung quét ngang */
      var dir = F.x > vw / 2 ? -1 : 1, wave = an(g(g(svg, 0, cy)), [{ opacity: 0, transform: "translateX(" + (dir > 0 ? -90 : vw + 90) + "px)" }, { opacity: 1, offset: .15 }, { opacity: 0, transform: "translateX(" + (dir > 0 ? vw + 90 : -90) + "px)" }], 2250, 650, "cubic-bezier(.4,0,.3,1)"), hh = vh * .4;
      [[0, GOLD, 16], [-18, JADE, 26], [-44, GREEN, 14], [-70, JADE, 3]].forEach(function (l) { path(wave, "M" + dir * (l[0] - 50) + " " + -hh + "Q" + dir * (l[0] + 90) + " 0 " + dir * (l[0] - 50) + " " + hh, l[1], l[2], null, .75); });
      for (var b = -1; b <= 1; b++) bolt(wave, -30, b * hh * .5 - 60, 30, b * hh * .5 + 60, 2280, 600, 3);
      for (var e = 1; e <= 3; e++) { var gh = g(wave, -dir * e * 75, 0); gh.setAttribute("opacity", .4 - e * .1); charm(gh, 1); fan(g(gh, 0, 45), 46, 0, 130); }
      el("circle", { r: H, fill: "none", stroke: GOLD, "stroke-width": 5 }, pop(Fp, 2250, 600, .2, 2));
      link(2400, 1200); bless(2800);
      var Tp = g(svg, T.x, T.y);
      /* xung hồi năng lượng và hào quang DMG tách biệt */
      for (var n = 0; n < 2; n++) el("ellipse", { rx: T.w * .6, ry: T.h * .6, fill: "none", stroke: JADE, "stroke-width": 4 }, pop(Tp, 2850 + n * 180, 500, 1.6, .2));
      label(Math.max(55, Math.min(vw - 55, T.x)), Math.max(18, T.y - T.h * .58), "+50 ENERGY", 14, 2950, 800);
      for (var u = -2; u <= 2; u++) an(path(g(Tp, u * T.w * .24, T.h * .5), "M0 0Q-9 -28 0 -52Q9 -76 0 -100", u % 2 ? VIO : GOLD, 4), [{ opacity: 0, transform: "scaleY(.1)" }, { opacity: .9, offset: .4 }, { opacity: 0, transform: "scaleY(1.3)" }], 3150 + Math.abs(u) * 70, 600);
      for (var v = 0; v < (lite ? 10 : 20); v++) an(el("circle", { r: 2 + v % 3, fill: GOLD }, g(Fp, (v * 37 % 100 - 50) / 50 * H, (v * 53 % 100 - 50) / 60 * H)), [{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, offset: .3 }, { opacity: 0, transform: "translateY(-55px)" }], 3000 + v % 5 * 60, 600);
    } else { /* zap: tia sét cộng thêm */
      var w = caster && caster.characterId === "hsr.tingyun" ? 900 : 300; total = w + 750;
      var sx = F.x + F.w * .38, sy = F.y - F.h * .25;
      charm(pop(g(svg, sx, sy), w, 300, .6, 2), 1);
      bolt(svg, sx, sy, T.x, T.y, w + 110, 400, 2.5); draw(show(svg, w + 110, 350), jag(sx, sy, T.x, T.y, 8), JADE, 2, w + 110, 120);
      var mark = pop(g(svg, T.x, T.y), w + 240, 420, .5, 1.25);
      path(mark, "M0 20L-18 2L-22-24L-8-14H8L22-24L18 2ZM-11-3L-4 1M11-3L4 1", VIO, 3, "#4fe3c144");
      for (var a = 0; a < 5; a++) bolt(svg, T.x, T.y, T.x + +pt(48, a * 72).split(" ")[0], T.y + +pt(48, a * 72).split(" ")[1], w + 400, 300, 1.5);
    }
    var rec = { el: svg }; rec.t = setTimeout(function () { svg.remove(); var i = live.indexOf(rec); if (i >= 0) live.splice(i, 1); }, total); live.push(rec);
  };
})(window);
