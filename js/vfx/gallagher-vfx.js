
(function (W) {
  "use strict";
  var D = W.document, cv, g, raf = 0, list = [], T = Math.PI * 2;
  var DUR = { basic: 1, basic_enhanced: 1.8, skill: 1.9, ult: 2.8, sip: .9 };
  function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ph(t, a, b) { return cl((t - a) / (b - a)); }
  function ease(v) { return 1 - Math.pow(1 - v, 3); }
  function rnd(i) { var x = Math.sin(i * 91.7) * 4375.5; return x - Math.floor(x); }
  function mix(a, b, u, lift) { return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u - Math.sin(Math.PI * u) * (lift || 0) }; }
  function shape(pts, fill, stroke, w) { g.beginPath(); pts.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](p[0], p[1]); }); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 2; g.stroke(); } }
  function ice(x, y, s, r) { g.save(); g.translate(x, y); g.rotate(r); shape([[-s, -s * .7], [s * .7, -s], [s, s * .7], [-s * .7, s]], "rgba(220,245,255,.65)", "#fff", 1.5); g.restore(); }
  function drop(x, y, r, a) { g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = "#ff4a2e"; g.beginPath(); g.moveTo(-r * 3, 0); g.quadraticCurveTo(0, -r, r, 0); g.quadraticCurveTo(0, r, -r * 3, 0); g.fill(); g.restore(); }
  /* tapered flowing liquid from a to b, drawn between tail and head */
  function stream(a, b, head, w, lift, t) {
    if (head <= 0 || head >= 1.5) return; g.lineCap = "round";
    [["#8f1209", 1.5], ["#ff4a2e", 1], ["#ffc27a", .35]].forEach(function (l) {
      for (var i = 0; i < 16; i++) { var u = Math.min(1, head) - i * .03, v = u - .03; if (v < 0 || head - i * .03 > 1.45) continue;
        var p = mix(a, b, u, lift), q = mix(a, b, v, lift); g.strokeStyle = l[0]; g.lineWidth = Math.max(1, w * l[1] * (1 - i / 17));
        g.beginPath(); g.moveTo(p.x, p.y + Math.sin(u * 18 - t * 12) * 5); g.lineTo(q.x, q.y + Math.sin(v * 18 - t * 12) * 5); g.stroke(); }
    });
  }
  function splash(p, v, R, n) { if (v <= 0 || v >= 1) return; g.globalAlpha = 1 - v;
    for (var i = 0; i < n; i++) { var a = i * T / n + rnd(i), d = R * (.4 + rnd(i + 2) * .7) * ease(v); drop(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d + v * v * 30, 3 + rnd(i + 5) * 4, a); }
    var pts = []; for (i = 0; i < 24; i++) { var q = i * T / 24, r = R * ease(v) * (i % 2 ? .65 : 1); pts.push([p.x + Math.cos(q) * r, p.y + Math.sin(q) * r * .7]); }
    shape(pts, null, "#ffa13d", 7 * (1 - v)); g.globalAlpha = 1; }
  function glass(x, y, s, fill, t, a) { if (a <= 0) return; g.save(); g.translate(x, y); g.scale(s, s); g.globalAlpha = a;
    g.save(); g.beginPath(); g.moveTo(-34, -30); g.lineTo(34, -30); g.lineTo(0, 10); g.closePath(); g.clip(); var top = 10 - 36 * fill;
    g.fillStyle = "#e52d1c"; g.beginPath(); g.moveTo(-40, 14); for (var i = -40; i <= 40; i += 8) g.lineTo(i, top + Math.sin(i * .12 + t * 9) * 3); g.lineTo(40, 14); g.fill();
    for (i = 0; i < 3; i++) ice(Math.cos(t * 5 + i * 2.1) * 13, top + 8 + Math.sin(t * 5 + i * 2.1) * 4, 6, t * 3 + i); g.restore();
    shape([[-34, -30], [34, -30], [0, 10]], null, "#ffe8d6", 3); g.beginPath(); g.moveTo(0, 10); g.lineTo(0, 34); g.moveTo(-18, 35); g.lineTo(18, 35); g.stroke(); g.restore(); }
  function fist(x, y, s, a) { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.shadowColor = "#ff4a2e"; g.shadowBlur = 16;
    shape([[-20, -13], [10, -15], [20, -8], [20, 10], [10, 16], [-20, 13]], "#ffa13d", "#fff0e0", 2);
    for (var i = -7; i < 14; i += 7) { g.beginPath(); g.moveTo(8, i); g.lineTo(20, i); g.stroke(); } g.restore(); }
  function cross(p, v) { if (v <= 0 || v >= 1) return; g.globalAlpha = Math.sin(Math.PI * v); g.fillStyle = "#b9ffb0";
    for (var i = 0; i < 4; i++) { var x = p.x + (i - 1.5) * 20, y = p.y + 20 - v * (40 + rnd(i) * 35); g.fillRect(x - 6, y - 2, 12, 4); g.fillRect(x - 2, y - 6, 4, 12); } g.globalAlpha = 1; }
  function punch(e, t, big, lite) {
    var o = e.from, p = e.to[0]; if (!p) return; var k = big ? 1.5 : 1, hit = big ? .95 : .48, ang = Math.atan2(p.y - o.y, p.x - o.x);
    var charge = ph(t, 0, hit * .5), dash = ph(t, hit * .5, hit), pos = mix(o, p, dash * dash);
    if (t < hit) { /* 1 gather, 2 swirl, 3 dash */
      for (var j = 0; j < (big ? 3 : 1); j++) stream({ x: pos.x + Math.cos(t * 12 + j * 2) * 55, y: pos.y + Math.sin(t * 12 + j * 2) * 35 }, pos, charge * 1.2, 9 * k, 30, t);
      if (dash > 0) stream(o, p, dash, 18 * k, 0, t);
      fist(pos.x, pos.y, (.5 + charge * .6) * k, ang);
    }
    splash(p, ph(t, hit, hit + .55), 80 * k, lite ? 8 : 18); /* 4 impact */
    if (big && t > hit) { var v = ph(t, hit, hit + .5); g.globalAlpha = 1 - v;
      for (var i = 0; i < 12; i++) { var a = i * T / 12 + rnd(i), d = 25 + 130 * ease(v); g.save(); g.translate(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d); g.rotate(a + v * 6); shape([[0, -13], [7, 7], [-6, 4]], "rgba(215,240,255,.7)", "#fff", 1); g.restore(); }
      g.globalAlpha = 1; e.team.forEach(function (m) { stream(p, m, ph(t, 1.15, 1.6) * 1.4, 8, 60, t); cross(m, ph(t, 1.35, 1.8)); }); }
  }
  var FX = {
    basic: function (e, t, w, h, lite) { punch(e, t, false, lite); },
    basic_enhanced: function (e, t, w, h, lite) { punch(e, t, true, lite); },
    skill: function (e, t) { var o = e.from, p = e.to[0] || o, gx = o.x, gy = o.y - 55, a = 1 - ph(t, 1.2, 1.5);
      glass(gx, gy, 1.2 * ease(ph(t, 0, .3)), ph(t, .2, .75), t, a); /* 1 glass, 2 mix */
      for (var i = 0; i < 2; i++) if (t < .9) stream({ x: gx + (i ? 75 : -75), y: gy - 40 }, { x: gx, y: gy - 20 }, ph(t, .2 + i * .15, .75 + i * .1) * 1.3, 8, 30, t);
      stream({ x: gx, y: gy }, p, ph(t, .85, 1.35) * 1.4, 14, 80, t); /* 3 deliver */
      splash(p, ph(t, 1.3, 1.75), 55, 9); cross(p, ph(t, 1.3, 1.9));
      var c = ph(t, 1.35, 1.85); if (c > 0 && c < 1) { g.globalAlpha = 1 - c; for (i = 0; i < 3; i++) { var y = p.y + 40 - c * 90 + i * 12; g.strokeStyle = "#dff8ff"; g.lineWidth = 4 - i; g.beginPath(); g.moveTo(p.x - 40, y + 10); g.quadraticCurveTo(p.x, y - 12, p.x + 40, y + 10); g.stroke(); } g.globalAlpha = 1; } },
    ult: function (e, t, w, h, lite) { var a = ph(t, 0, .25) * (1 - ph(t, 2.45, 2.8)), cx = w / 2, by = h * .62, s = Math.min(1.5, w / 420), i;
      g.fillStyle = "rgba(22,4,2," + .8 * a + ")"; g.fillRect(0, 0, w, h);
      /* 1 bar counter */
      g.save(); g.globalAlpha = a; g.translate(0, (1 - ease(ph(t, 0, .4))) * h * .4);
      for (i = 0; i < 11; i++) { var bx = w * (i + .5) / 11; g.fillStyle = ["#7a1d10", "#b3541e", "#5b2a3c"][i % 3]; g.fillRect(bx - 9, by - 150, 18, 46); g.fillRect(bx - 4, by - 170, 8, 22); }
      g.fillStyle = "#ffa13d"; g.fillRect(0, by - 104, w, 5); g.fillRect(0, by + 36, w, 8); g.fillStyle = "#3a140b"; g.fillRect(0, by + 44, w, h - by);
      /* 2 shake */
      if (t < 1.25) { g.save(); g.translate(cx + Math.sin(t * 34) * 16 * s, by - 45 + Math.cos(t * 27) * 9); g.rotate(Math.sin(t * 34) * .45); g.scale(s, s);
        shape([[-24, -34], [24, -34], [17, 45], [-17, 45]], "rgba(200,215,225,.55)", "#fff", 3); shape([[-20, 0], [20, -8], [15, 41], [-15, 41]], "#e52d1c"); shape([[-18, -34], [-12, -55], [12, -55], [18, -34]], "#cfd8df", "#fff", 2);
        for (i = 0; i < 4; i++) ice(Math.sin(t * 23 + i * 2) * 11, 12 + Math.cos(t * 31 + i) * 20, 6, t * 8 + i); g.restore(); }
      /* 3 pour */
      else { glass(cx, by - 5, s * 1.3, ph(t, 1.3, 1.75), t, 1); if (t < 1.75) stream({ x: cx - 70 * s, y: by - 130 * s }, { x: cx, y: by - 35 }, ph(t, 1.25, 1.55) * 1.4, 13, 45, t); }
      g.restore();
      /* 4 wave sweeps the enemy team, 5 Besotted marks */
      e.to.forEach(function (p, i) { stream({ x: cx, y: by - 40 }, p, ph(t, 1.7 + i * .08, 2.15 + i * .08) * 1.4, 26, 90, t); splash(p, ph(t, 2.1 + i * .08, 2.6 + i * .08), 85, lite ? 8 : 16);
        var m = ph(t, 2.15 + i * .08, 2.4 + i * .08); if (m > 0) glass(p.x, p.y - 45, .7 * ease(m), .8, t, a); });
      g.globalAlpha = a * ph(t, .3, .6); g.fillStyle = "#ffe0c0"; g.textAlign = "center"; g.font = "italic 800 " + Math.min(38, w * .075) + "px serif"; g.fillText("Champagne Etiquette", cx, h * .18); g.globalAlpha = 1; },
    sip: function (e, t) { var p = e.to[0]; splash(e.from, ph(t, 0, .3), 30, 6); stream(e.from, p, ph(t, .1, .6) * 1.4, 8, 55, t); glass(p.x, p.y - 30, .5, 1 - ph(t, .45, .75), t, ph(t, .3, .45) * (1 - ph(t, .7, .9))); cross(p, ph(t, .45, .9)); }
  };
  function clear() { if (raf) W.cancelAnimationFrame(raf); raf = 0; list.length = 0; if (cv) cv.remove(); cv = null; }
  function frame() { raf = 0; if (!cv || !cv.isConnected) return clear(); var w = W.innerWidth, h = W.innerHeight, lite = list.some(function (e) { return e.lite; }), r = Math.min(W.devicePixelRatio || 1, w < 700 ? 1.25 : 1.75), now = performance.now();
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h);
    list = list.filter(function (e) { var t = (now - e.t0) / 1000; if (t >= DUR[e.kind]) return false; g.save(); FX[e.kind](e, t, w, h, e.lite); g.restore(); return true; });
    if (list.length) raf = W.requestAnimationFrame(frame); else clear(); }
  function play(kind, o) { if (!FX[kind] || !o.from) return;
    if (!cv || !cv.isConnected) { clear(); cv = D.createElement("canvas"); cv.setAttribute("aria-hidden", "true"); cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:70"; (o.host || D.body).appendChild(cv); g = cv.getContext("2d"); }
    list.push({ kind: kind, from: o.from, to: (o.to || []).filter(Boolean), team: (o.team || []).filter(Boolean), t0: performance.now(), lite: o.level === "reduced" || !!(W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches) });
    if (!raf) raf = W.requestAnimationFrame(frame); }
  W.GA_GallagherVFX = { play: play, clear: clear };
})(window);
