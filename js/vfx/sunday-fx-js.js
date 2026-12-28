
(function (W) {
  var live = [], seq = 0;
  function clear() { live.splice(0).forEach(function (s) { clearTimeout(s.t); s.el.remove(); }); }
  W.gaSuClear = clear;
  W.gaSuFx = function (kind, caster, target, link) {
    var box = document.querySelector("#gaBattle"), V = W.GachaArena && W.GachaArena.CombatVFX, lv = V ? V.Settings.get() : "full";
    if (!box || lv === "off" || !caster || !target) return;
    clear();
    var vw = innerWidth, vh = innerHeight, sm = vw < 640, lite = lv === "reduced", N = lite ? .45 : sm ? .65 : 1, id = "sx" + (++seq);
    function at(c) {
      var n = box.querySelector('.ga-team[data-t="' + c.teamId + '"] .ga-card[data-c="' + c.characterId + '"]');
      if (!n) return { x: vw / 2, y: vh / 2, w: 120, h: 96 };
      var r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
    }
    var S = at(caster), T = at(target), C = { x: vw / 2, y: vh * .46 }, u = Math.min(vw, vh);
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "sx"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("viewBox", "0 0 " + vw + " " + vh);
    function url(n) { return "url(#" + id + n + ")"; }
    function stops(a) { return a.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '" stop-opacity="' + (s[2] == null ? 1 : s[2]) + '"/>'; }).join(""); }
    var G = url("g"), F = url("f"), GOLD = "#ffd56b", PEARL = "#fffaf0", SKY = "#a9d8ff", VIO = "#b79cff";
    svg.innerHTML = '<defs><linearGradient id="' + id + 'f">' + stops([[0, GOLD], [.35, PEARL], [.75, "#dcecff"], [1, VIO]]) + '</linearGradient>' +
      '<linearGradient id="' + id + 't" x1="0" y1="0" x2="0" y2="1">' + stops([[0, "#fff"], [.55, "#fff0b8"], [1, "#e9ab35"]]) + '</linearGradient>' +
      '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="1" y2="0">' + stops([[0, SKY, 0], [.3, SKY, .5], [.5, "#fff", .95], [.7, GOLD, .55], [1, GOLD, 0]]) + '</linearGradient>' +
      '<radialGradient id="' + id + 'g">' + stops([[0, "#fff"], [.25, "#ffe9a3", .85], [.6, GOLD, .3], [1, GOLD, 0]]) + '</radialGradient>' +
      '<radialGradient id="' + id + 'k">' + stops([[0, "#4d55a8", .45], [.55, "#171a4a", .75], [1, "#03040f", .93]]) + '</radialGradient></defs>';
    box.appendChild(svg);
    function el(tag, at_, parent) { var n = document.createElementNS("http://www.w3.org/2000/svg", tag); for (var k in at_) n.setAttribute(k, at_[k]); (parent || svg).appendChild(n); return n; }
    /* Lớp có vị trí + animation riêng theo mốc thời gian */
    function layer(p, anim, d, w, parent) {
      var o = el("g", { transform: "translate(" + (p ? p.x : 0) + " " + (p ? p.y : 0) + ")" }, parent);
      return el("g", { "class": "a", style: "--k:" + anim + ";--d:" + d + "s;--w:" + w + "s" }, o);
    }
    function spin(g, s, rev) { return el("g", { "class": "spin" + (rev ? " rev" : ""), style: "--s:" + s + "s" }, g); }
    function circ(g, r, col, sw, dash) { return el("circle", { r: r, fill: "none", stroke: col, "stroke-width": sw, "stroke-dasharray": dash || "none" }, g); }
    function line(g, d, col, sw, o) { return el("path", { d: d, fill: "none", stroke: col, "stroke-width": sw, "stroke-linecap": "round", opacity: o == null ? 1 : o }, g); }
    function polar(r, a) { return (Math.cos(a) * r).toFixed(1) + " " + (Math.sin(a) * r).toFixed(1); }
    function glow(g, r) { el("circle", { r: r, fill: G }, g); }
    function starD(n, R, r) { var d = "M"; for (var i = 0; i < n * 2; i++) d += polar(i % 2 ? r : R, i * Math.PI / n - Math.PI / 2) + (i < n * 2 - 1 ? "L" : "Z"); return d; }
    function star(g, n, R, r, fill, stroke) { return el("path", { d: starD(n, R, r), fill: fill, stroke: stroke || "none", "stroke-width": 1.5 }, g); }
    function cross(g, x, y, s, col) { line(g, "M" + x + " " + (y - s) + "v" + s * 2.4 + "M" + (x - s * .7) + " " + y + "h" + s * 1.4, col, Math.max(1.5, s * .22)); }
    function feather(g, len) {
      var k = len / 70, f = el("g", { transform: "scale(" + k + " " + k + ")" }, g);
      el("path", { d: "M0 0C12 -8 34 -12 56 -8Q70 -5 72 1Q62 10 42 9C24 9 9 6 0 0Z", fill: F, stroke: GOLD, "stroke-width": 1.1 / k }, f);
      line(f, "M3 0Q34 -3 66 0M24 -1l9 -7M38 -1l10 -6M26 0l9 7M42 0l9 6", "#d9a84a", .7 / k, .8);
      return f;
    }
    function wings(p, span, d, w, parent) {
      [1, -1].forEach(function (side) {
        var o = el("g", { transform: "translate(" + p.x + " " + p.y + ") scale(" + side * span / 260 + " " + span / 260 + ")" }, parent);
        var g = el("g", { "class": "a", style: "--k:sxWing;--d:" + d + "s;--w:" + w + "s" }, o);
        el("ellipse", { cx: 110, cy: -35, rx: 165, ry: 100, fill: G, opacity: .4 }, g);
        function row(n, fn) { for (var i = 0; i < n; i++) { var q = fn(i), h = el("g", { transform: "translate(" + q[0] + " " + q[1] + ") rotate(" + q[2] + ")" }, g); feather(h, q[3]); } }
        row(lite ? 6 : 9, function (i) { var k = lite ? i * 1.5 : i; return [150 - k * 8, -82 + k * 4, -34 + k * 12, 128 - k * 5]; });
        row(lite ? 5 : 8, function (i) { var k = lite ? i * 1.5 : i; return [92 - k * 11, -68 + k * 8, 58 + k * 5, 98 - k * 6]; });
        row(lite ? 6 : 10, function (i) { var k = lite ? i * 1.6 : i; return [148 - k * 15, -82 + k * 8, 36 + k * 6, 52 - k]; });
        line(g, "M0 8C35 -38 85 -92 158 -84", PEARL, 5); line(g, "M0 8C35 -38 85 -92 158 -84", GOLD, 1.5);
      });
    }
    function halo(p, rx, d, w) {
      var g = layer(p, "sxHold", d, w);
      [[1, GOLD, 9, .35], [1, PEARL, 3, 1], [1.3, SKY, 1.2, .8]].forEach(function (a) { el("ellipse", { rx: rx * a[0], ry: rx * a[0] * .28, fill: "none", stroke: a[1], "stroke-width": a[2], opacity: a[3] }, g); });
      for (var i = -2; i <= 2; i++) cross(g, i * rx * .45, -rx * .42 - (2 - Math.abs(i)) * rx * .14, rx * .09, PEARL);
    }
    /* Vòng thánh nhiều tầng: tự vẽ, quay ngược chiều nhau */
    function sigil(g, R, speed) {
      var a = spin(g, speed || 9), b = spin(g, (speed || 9) * .7, true), i, q;
      [[R, GOLD, 2.5], [R * .9, PEARL, 1]].forEach(function (c) { circ(a, c[0], c[1], c[2]).setAttribute("pathLength", 1); a.lastChild.setAttribute("class", "draw"); });
      for (i = 0; i < 12; i++) { q = i * Math.PI / 6; var h = el("g", { transform: "translate(" + polar(R * .95, q) + ") rotate(" + (i * 30 + 90) + ")" }, a); if (i % 3) star(h, 4, R * .045, R * .012, PEARL); else cross(h, 0, -R * .015, R * .05, GOLD); }
      circ(b, R * .76, SKY, 1.4, "2 7"); circ(b, R * .66, VIO, 1, "26 9 4 9");
      star(b, 6, R * .72, R * .415, "none", GOLD).setAttribute("opacity", .75);
      circ(a, R * .36, PEARL, 1.2, "5 5");
    }
    function clock(g, R, fast) {
      circ(g, R, SKY, 2); circ(g, R * 1.12, VIO, 1, "1 6");
      for (var i = 0; i < 12; i++) { var q = i * Math.PI / 6; line(g, "M" + polar(R * .84, q) + "L" + polar(R * .97, q), i % 3 ? PEARL : GOLD, i % 3 ? 1.5 : 3.5); }
      line(spin(g, fast), "M0 8V" + -R * .78, PEARL, 2.5); line(spin(g, fast * 6), "M0 6V" + -R * .52, GOLD, 4);
      el("circle", { r: 4, fill: GOLD }, g);
    }
    function note(g, x, y, s) { var n = el("g", { transform: "translate(" + x + " " + y + ") scale(" + s + ")" }, g); el("ellipse", { rx: 6, ry: 4.2, transform: "rotate(-22)", fill: PEARL, stroke: GOLD }, n); line(n, "M5.500 -2V-24Q14 -20 13 -10", "#ffe7a0", 2); }
    function burst(p, R, w) {
      glow(layer(p, "sxBurst", .6, w), R);
      var a = layer(p, "sxBurst", .75, w); star(a, 8, R, R * .14, url("t"), GOLD);
      var b = layer(p, "sxBurst", .9, w + .06); el("g", { transform: "rotate(22)" }, b); star(b.lastChild, 8, R * .72, R * .1, SKY).setAttribute("opacity", .8);
      star(layer(p, "sxBurst", .55, w), 4, R * 1.5, R * .05, "#fff");
      [[1.2, GOLD, 5], [1.65, SKY, 2], [2.1, VIO, 1.5]].forEach(function (c, i) { circ(layer(p, "sxWave", .75, w + i * .1), R * c[0], c[1], c[2]); });
    }
    function beam(p, wide, d, w) {
      var g = layer({ x: p.x, y: -20 }, "sxBeam", d, w), h = p.y + p.h / 2 + 20;
      el("rect", { x: -wide, y: 0, width: wide * 2, height: h, fill: url("b") }, g);
      el("rect", { x: -wide * .16, y: 0, width: wide * .32, height: h, fill: "#fff", opacity: .65 }, g);
      el("ellipse", { cy: h, rx: wide * 1.3, ry: wide * .34, fill: G }, g);
    }
    function move(n, frames, d, w) { if (n.animate) n.animate(frames, { duration: d * 1000, delay: w * 1000, fill: "both", easing: "linear" }); }
    function bez(a, b, bend) { var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; var c = { x: mx - dy / l * bend, y: my + dx / l * bend - Math.abs(bend) * .4 }; return { a: a, b: b, c: c, d: "M" + a.x + " " + a.y + "Q" + c.x + " " + c.y + " " + b.x + " " + b.y }; }
    function along(B, t, wig, ph) { var s = 1 - t, x = s * s * B.a.x + 2 * s * t * B.c.x + t * t * B.b.x, y = s * s * B.a.y + 2 * s * t * B.c.y + t * t * B.b.y, dx = s * (B.c.x - B.a.x) + t * (B.b.x - B.c.x), dy = s * (B.c.y - B.a.y) + t * (B.b.y - B.c.y), l = Math.hypot(dx, dy) || 1, o = (wig || 0) * Math.sin(t * 18 + ph) * Math.sin(Math.PI * t); return [x - dy / l * o, y + dx / l * o, Math.atan2(dy, dx) * 57.3]; }
    function ride(n, B, d, w, wig, ph, fadeEnd) { var f = []; for (var i = 0; i <= 14; i++) { var q = along(B, i / 14, wig, ph || 0); f.push({ offset: i / 14, transform: "translate(" + q[0] + "px," + q[1] + "px) rotate(" + q[2] + "deg)", opacity: i === 0 || (i === 14 && fadeEnd !== false) ? 0 : 1 }); } n.style.opacity = 0; move(n, f, d, w); }
    /* Liên kết nhiều lớp: quầng xanh, viền vàng, lõi trắng + hạt và lông vũ chạy dọc */
    function tether(a, b, bend, w, d) {
      var B = bez(a, b, bend), g = layer(null, "sxFade", d, w);
      [[SKY, 18, .28], [VIO, 10, .4], [GOLD, 5, .9], ["#fff", 1.8, 1]].forEach(function (s) { var p = line(g, B.d, s[0], s[1], s[2]); p.setAttribute("pathLength", 1); p.setAttribute("class", "draw"); p.style.cssText = "--d:.45s;--w:" + w + "s"; });
      [1, -1].forEach(function (z) { var pts = ""; for (var i = 0; i <= 24; i++) { var q = along(B, i / 24, z * 11, 0); pts += (i ? "L" : "M") + q[0].toFixed(1) + " " + q[1].toFixed(1); } line(g, pts, z > 0 ? PEARL : SKY, 1, .75); });
      for (var k = 0; k < Math.round(14 * N); k++) { var m = el("g", {}, g); if (k % 3) { glow(m, 8); el("circle", { r: 2, fill: "#fff" }, m); } else feather(m, 24); ride(m, B, .75, w + .15 + k * .065, k % 3 ? 14 : 8, k); }
    }
    function drift(n, area, w, d, up) {
      for (var i = 0; i < Math.round(n * N); i++) {
        var x = area.x + (Math.random() - .5) * area.w, y = area.y + (Math.random() - .5) * area.h, o = el("g", {}), r = Math.random() * 360, dy = (up ? -1 : 1) * (50 + Math.random() * 90);
        if (up) { el("circle", { r: 1.5 + Math.random() * 2, fill: "#ffe59a" }, o); el("circle", { r: 7, fill: G, opacity: .6 }, o); } else feather(o, 18 + Math.random() * 20);
        o.style.opacity = 0;
        move(o, [{ transform: "translate(" + x + "px," + y + "px) rotate(" + r + "deg)", opacity: 0 }, { offset: .25, opacity: 1 }, { offset: .7, opacity: .85 }, { transform: "translate(" + (x + (Math.random() - .5) * 70) + "px," + (y + dy) + "px) rotate(" + (r + 90) + "deg)", opacity: 0 }], d * (.7 + Math.random() * .3), w + Math.random() * d * .25);
      }
    }
    function title(p, lines, size, d, w) {
      var g = layer(p, "sxTitle", d, w), clip = el("clipPath", { id: id + "c" }, g), bar = el("rect", { x: 0, y: -size * 2, width: size * 2, height: size * 5, transform: "skewX(-20)" }, clip);
      function write(fill, parent) { lines.forEach(function (s, i) { var t = el("text", { y: i * size * 1.18, "font-size": size, fill: fill }, parent); t.textContent = s; }); }
      el("ellipse", { cy: size * (lines.length - 1) * .5, rx: size * 7, ry: size * 1.7, fill: "#100c30", opacity: .55 }, g);
      write(url("t"), g); write("#fff", el("g", { "clip-path": url("c") }, g));
      move(bar, [{ transform: "translateX(" + -size * 8 + "px) skewX(-20deg)" }, { transform: "translateX(" + size * 8 + "px) skewX(-20deg)" }], .8, w + .35);
      [-1, 1].forEach(function (z) { line(g, "M" + z * size * 1.2 + " " + -size * 1.15 + "H" + z * size * 5, GOLD, 1.5); });
      star(g, 4, size * .4, size * .09, PEARL).setAttribute("transform", "translate(0 " + -size * 1.15 + ")");
    }
    /* Ban phước lên đồng minh: vòng thánh dưới chân, cánh, cột sáng, viền vàng */
    function bless(w, d, span) {
      var floor = layer({ x: T.x, y: T.y + T.h * .48 }, "sxHold", d, w); var fl = el("g", { transform: "scale(1 .3)" }, floor); sigil(fl, Math.max(52, T.w * .72), 6);
      wings({ x: T.x, y: T.y - T.h * .1 }, span, d, w + .08);
      beam(T, Math.max(32, T.w * .42), d, w);
      var g = layer(T, "sxFade", d, w + .2);
      [[GOLD, 9, .35, 4], [PEARL, 2, 1, 4], [SKY, 1, .8, 9]].forEach(function (a) { el("rect", { x: -T.w / 2 - a[3], y: -T.h / 2 - a[3], width: T.w + a[3] * 2, height: T.h + a[3] * 2, rx: 12, fill: "none", stroke: a[0], "stroke-width": a[1], opacity: a[2], pathLength: 1, "class": "draw", style: "--w:" + (w + .2) + "s" }, g); });
      halo({ x: T.x, y: T.y - T.h * .5 - 14 }, Math.max(22, T.w * .2), d, w + .15);
    }
    /* Summon không có thẻ riêng trên sân: hiện ấn triệu hồi ngay trên thẻ chủ nhân */
    function summon(w, d) {
      if (!link) return;
      var P = { x: Math.max(48, Math.min(vw - 48, T.x + T.w * .46)), y: Math.max(56, T.y - T.h * .5 - 58) };
      tether(T, P, 36, w, d);
      var g = layer(P, "sxHold", d, w + .35); glow(g, 34); sigil(g, 32, 4); star(g, 4, 17, 4, url("t"), GOLD);
      el("text", { y: 48, "font-size": 10, fill: PEARL }, g).textContent = "SUMMON";
      circ(layer(P, "sxWave", .8, w + .45), 58, SKY, 3);
    }
    var total, i, q;
    if (kind === "basic") {
      total = 1.5;
      var back = layer({ x: S.x, y: S.y - 8 }, "sxHold", .8, 0); glow(back, 60); sigil(back, 46, 5);
      for (i = 0; i < Math.round(8 * N); i++) { q = i * 6.283 / Math.round(8 * N); var m = el("g", {}); if (i % 2) feather(m, 24); else cross(m, 0, 0, 7, PEARL); m.style.opacity = 0; move(m, [{ transform: "translate(" + (S.x + Math.cos(q) * 85) + "px," + (S.y + Math.sin(q) * 85) + "px) rotate(" + q * 57 + "deg)", opacity: 0 }, { offset: .4, opacity: 1 }, { transform: "translate(" + S.x + "px," + S.y + "px) rotate(" + (q * 57 + 120) + "deg)", opacity: 0 }], .4, i * .012); }
      var path = bez(S, T, 45), trail = layer(null, "sxFade", .55, .35);
      [[SKY, 14, .25], [GOLD, 6, .7], ["#fff", 2, 1]].forEach(function (s) { var p = line(trail, path.d, s[0], s[1], s[2]); p.setAttribute("pathLength", 1); p.setAttribute("class", "draw"); p.style.cssText = "--d:.33s;--w:.35s"; });
      for (i = 0; i < Math.round(9 * N); i++) { var h = el("g", {}); glow(h, 6); el("circle", { r: 1.8, fill: i % 2 ? SKY : "#fff" }, h); ride(h, path, .33, .38 + i * .022, 18, i * 1.6); }
      var lance = el("g", {}); glow(lance, 24); el("path", { d: "M34 0L4 -9L-52 0L4 9Z", fill: url("t"), stroke: GOLD }, lance);
      [[-34, 3, 52], [-34, -3, -52]].forEach(function (a) { var f = el("g", { transform: "translate(8 0) rotate(" + (180 + a[2] * .5) + ")" }, lance); feather(f, 48); });
      ride(lance, path, .33, .35, 0, 0);
      burst(T, Math.max(44, T.w * .48), .66); drift(14, { x: T.x, y: T.y, w: 60, h: 40 }, .72, .7, true); drift(6, { x: T.x, y: T.y, w: 90, h: 50 }, .7, .75);
    } else if (kind === "skill") {
      total = 2.5;
      var aura = layer(S, "sxHold", 1.5, 0); glow(aura, Math.max(70, S.w * .7)); sigil(aura, Math.max(58, S.w * .55), 8);
      wings({ x: S.x, y: S.y - 10 }, Math.min(vw * .34, 230), 1.6, .05); halo({ x: S.x, y: S.y - S.h * .5 - 16 }, 30, 1.6, .15);
      if (target !== caster && target.instanceId !== caster.instanceId) tether(S, T, sm ? 65 : 110, .4, 1.3);
      bless(.85, 1.55, Math.min(vw * .3, 200));
      var ty = T.y > vh * .5 ? T.y - T.h * .5 - (sm ? 74 : 105) : T.y + T.h * .5 + (sm ? 70 : 95), size = sm ? 17 : 28;
      title({ x: Math.max(size * 7, Math.min(vw - size * 7, T.x)), y: ty }, ["DIVINE BENEDICTION"], size, 1.15, 1);
      /* Action Advance: đồng hồ thiên thể quay nhanh + xung đẩy tới trước */
      if (target.instanceId !== caster.instanceId) {
        clock(layer(T, "sxHold", .8, 1.6), Math.max(38, Math.min(T.h * .55, 70)), .35);
        var dir = T.y > vh / 2 ? -1 : 1;
        for (i = 0; i < 3; i++) { var ch = layer(null, "sxFade", .5, 1.75 + i * .12), c2 = el("g", {}, ch); line(c2, "M" + -T.w * .35 + " 0L0 " + dir * 22 + "L" + T.w * .35 + " 0", i ? GOLD : PEARL, 6 - i); move(c2, [{ transform: "translate(" + T.x + "px," + T.y + "px)" }, { transform: "translate(" + T.x + "px," + (T.y + dir * (T.h * .5 + 55)) + "px)" }], .5, 1.75 + i * .12); }
        circ(layer(T, "sxWave", .6, 1.85), T.w, GOLD, 5);
      }
      summon(1.15, 1.25); drift(12, { x: T.x, y: T.y - 40, w: T.w * 2, h: 70 }, 1.2, 1.2);
    } else {
      total = 4;
      /* 1. The Silent Prayer */
      el("rect", { width: vw, height: vh, fill: url("k") }, layer(null, "sxFade", 3.9, 0));
      var pray = layer(S, "sxHold", 1.3, .05); glow(pray, 110); sigil(pray, Math.max(70, u * .16), 10);
      drift(34, { x: vw / 2, y: vh * .65, w: vw, h: vh * .7 }, 0, 3, true);
      beam(S, Math.max(34, S.w * .4), 1.3, .1);
      /* 2. Celestial Ascension */
      var R = Math.min(u * .34, 270);
      var mandala = layer(C, "sxHold", 2.6, .55); glow(mandala, R * .9); sigil(mandala, R, 14);
      for (i = 0; i < 3; i++) { var or = el("g", { transform: "rotate(" + (i * 60 - 30) + ") scale(1 .34)" }, mandala), sp = spin(or, 4 + i * 2, i % 2); circ(sp, R * (1.18 + i * .1), [SKY, GOLD, VIO][i], 3, "90 14 8 14"); el("circle", { cx: R * (1.18 + i * .1), r: 7, fill: "#fff" }, sp); }
      wings({ x: C.x, y: C.y + u * .02 }, Math.min(vw * .52, vh * .68, 540), 2.55, .6);
      halo({ x: C.x, y: C.y - R * .62 }, R * .3, 2.4, .85);
      var core = layer(C, "sxHold", 2.3, .8); star(core, 8, R * .34, R * .07, url("t"), GOLD); cross(core, 0, -R * .1, R * .16, "#fff");
      [[S, 90], [{ x: 0, y: vh * .75 }, -80], [{ x: vw, y: vh * .75 }, 80]].forEach(function (a, k) { var B = bez(a[0], C, a[1]); for (var j = 0; j < Math.round(9 * N); j++) { var m = el("g", {}); glow(m, 10); el("circle", { r: 2.5, fill: k % 2 ? SKY : GOLD }, m); ride(m, B, .7, .65 + j * .07, 16, j); } });
      /* 3. Grand Symphony */
      for (i = 0; i < 9; i++) { var rx = (i + .5) / 9 * vw, ray = layer({ x: rx, y: -30 }, "sxFade", 1.7, 1.25 + (i % 3) * .14); el("path", { d: "M-5 0H5L" + ((rx - vw / 2) * .3 + 34) + " " + vh + "h-68Z", fill: G, opacity: .42 }, ray); }
      var staff = layer(null, "sxFade", 1.9, 1.2);
      [[.14, 1], [.84, -1]].forEach(function (s) {
        var y0 = vh * s[0], A = 30 * s[1], d;
        for (var j = 0; j < 5; j++) { d = "M-20 " + (y0 + j * 8) + "C" + vw * .25 + " " + (y0 - A * 2 + j * 8) + " " + vw * .65 + " " + (y0 + A * 2 + j * 8) + " " + (vw + 20) + " " + (y0 + j * 8); var p = line(staff, d, j === 2 ? GOLD : SKY, 1.2, .75); p.setAttribute("pathLength", 1); p.setAttribute("class", "draw"); p.style.cssText = "--d:.8s;--w:" + (1.2 + j * .05) + "s"; }
        for (var k = 0; k < Math.round(9 * N); k++) { var nt = el("g", {}, staff); note(nt, 0, 0, sm ? .9 : 1.3); var x = vw * (k + .5) / Math.round(9 * N); move(nt, [{ transform: "translate(" + (x - 30) + "px," + (y0 + 20) + "px)" }, { transform: "translate(" + (x + 30) + "px," + (y0 - 8 - (k % 3) * 9) + "px)" }], 1.9, 1.2); }
      });
      [[.14, .24], [.86, .76], [.88, .2]].forEach(function (p, k) { clock(layer({ x: vw * p[0], y: vh * p[1] }, "sxHold", 1.6, 1.35 + k * .12), u * (.07 - k * .012), 2.5); });
      circ(layer(C, "sxWave", 1.4, 1.4), Math.max(vw, vh) * .65, GOLD, 7);
      drift(24, { x: vw / 2, y: vh * .3, w: vw, h: vh * .5 }, 1.3, 2);
      /* 4. Divine Revelation */
      if (!lite) el("rect", { width: vw, height: vh, fill: G, opacity: .55 }, layer(null, "sxFade", .3, 1.95));
      burst(C, u * .26, 1.95);
      circ(layer(C, "sxWave", .9, 2.2), Math.max(vw, vh) * .75, PEARL, 3);
      var fs = Math.max(19, Math.min(58, vw / 17));
      title({ x: vw / 2, y: C.y + Math.min(R * .45, vh * .16) }, ["ODE TO CARESS", "AND CICATRIX"], fs, 1.35, 1.95);
      /* 5. Blessing Transfer: hồi năng lượng (xanh, hút vào) tách biệt với buff (vàng/tím, dâng lên) */
      tether(C, T, sm ? 55 : 120, 2.55, 1.05);
      bless(2.8, 1.15, Math.min(vw * .38, 250));
      for (i = 0; i < 3; i++) { var en = layer(T, "sxHold", .5, 2.95 + i * .18), shrink = el("g", {}, en); circ(shrink, T.w * .7, "#6fe0ff", 4, "10 5"); move(shrink, [{ transform: "scale(1.5)" }, { transform: "scale(.2)" }], .5, 2.95 + i * .18); }
      for (i = 0; i < 3; i++) { var bf = layer({ x: T.x, y: T.y + T.h * .5 }, "sxFade", .65, 3.1 + i * .16), up = el("g", {}, bf); el("ellipse", { rx: T.w * .65, ry: 12, fill: "none", stroke: i % 2 ? VIO : GOLD, "stroke-width": 4 }, up); move(up, [{ transform: "translateY(0)" }, { transform: "translateY(" + (-T.h - 20) + "px)" }], .65, 3.1 + i * .16); }
      summon(2.95, 1);
      /* 6. Afterglow */
      drift(20, { x: T.x, y: T.y - 80, w: Math.min(vw, 420), h: 120 }, 2.9, 1.1);
      var after = layer(C, "sxBurst", 1, 2.9); circ(after, R * .4, GOLD, 2, "3 9");
    }
    var s = { el: svg };
    s.t = setTimeout(function () { svg.remove(); var k = live.indexOf(s); if (k >= 0) live.splice(k, 1); }, total * 1000 + 100);
    live.push(s);
  };
})(window);
