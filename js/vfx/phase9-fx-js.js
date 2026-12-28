
(function (W, D) {
  var C = ["#ff3d6e", "#f3c65f", "#b45cff", "#fff"], lastHall = 0;
  function make(level, z) {
    if (level === "off" || !D.querySelector("#gaBattle") || (W.matchMedia && W.matchMedia("(prefers-reduced-motion: reduce)").matches)) return null;
    var el = D.createElement("div"), N = level === "reduced" ? 0.45 : W.innerWidth < 640 ? 0.6 : 1, end = 0, timer = 0; el.className = "p9l"; el.setAttribute("aria-hidden", "true"); if (z) el.style.zIndex = z; D.body.appendChild(el);
    function add(cls, p, ms, delay, text, v) {
      var n = D.createElement("i"), k; delay = delay || 0; n.className = cls; n.textContent = text || "";
      n.style.left = p.x + "px"; n.style.top = p.y + "px"; for (k in v || {}) n.style.setProperty(k, v[k]);
      n.style.animationDuration = ms + "ms"; n.style.animationDelay = delay + "ms"; el.appendChild(n);
      if (ms + delay > end) { end = ms + delay; clearTimeout(timer); timer = setTimeout(function () { el.remove(); }, end + 80); }
    }
    add.ring = function (cls, p, n, r, ms, delay) { n = Math.max(3, Math.round(n * N)); for (var i = 0; i < n; i++) { var a = i * 6.283 / n; add(cls, p, ms, (delay || 0) + i * 20, "", { "--x": Math.round(Math.cos(a) * r) + "px", "--y": Math.round(Math.sin(a) * r) + "px", "--c": C[i % 4] }); } };
    add.to = function (cls, a, b, ms, delay, text) { add(cls, a, ms, delay, text, { "--x": (b.x - a.x) + "px", "--y": (b.y - a.y) + "px" }); };
    add.line = function (a, b, delay) { var dx = b.x - a.x, dy = b.y - a.y; add("line", { x: a.x + dx / 2, y: a.y + dy / 2 }, 900, delay, "", { width: Math.sqrt(dx * dx + dy * dy) + "px", rotate: Math.atan2(dy, dx) + "rad" }); };
    return add;
  }
  function mid(n) { if (!n) return null; var r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function safe(f) { try { f(); } catch (e) { if (W.console) W.console.warn("phase9 fx", e); } }

  var S = W.gaSpk;
  if (S && S.play) { var sp = S.play; S.play = function (kind, caster, targets, spEl, level) {
    var out = sp.apply(this, arguments);
    safe(function () {
      var a = mid(caster), ts = (targets || []).map(mid).filter(Boolean), add = a && make(level, 2147483300); if (!add) return;
      var hit = S.timing(kind, level).hit, O = { x: W.innerWidth / 2, y: W.innerHeight / 2 };
      if (kind === "basic") ts.forEach(function (t) { [0, 1, 2].forEach(function (i) { add.to("card", a, t, 480, i * 80, "\u2660\u2665\u2666".charAt(i)); }); add.ring("conf", t, 14, 80, 650, hit); });
      else if (kind === "skill") ts.forEach(function (t) { add("spot", { x: t.x, y: W.innerHeight * 0.35 }, hit + 500, 0); [-52, 52].forEach(function (dx, i) { add("mask", { x: t.x + dx, y: t.y }, 1000, i * 150, "\u25D5\u203F\u25D5"); }); add.line(a, t, hit - 450); add.ring("conf", t, 12, 75, 700, hit); });
      else {
        var h = W.innerWidth; add("curtain", { x: h * 0.25, y: 0 }, 1500, 0, "", { top: "50vh", "--x": -h * 0.55 + "px" }); add("curtain", { x: h * 0.75, y: 0 }, 1500, 0, "", { top: "50vh", "--x": h * 0.55 + "px" });
        add("mask big", O, 2200, hit * 0.3, "\u25D5\u203F\u25D5");
        add.ring("card", O, 12, Math.min(W.innerWidth, W.innerHeight) * 0.36, 1600, hit * 0.45);
        [0, 1, 2].forEach(function (b) { add.ring("conf", { x: h * (0.25 + b * 0.25), y: O.y - (b === 1 ? 110 : 20) }, 16, 110, 850, hit * 0.75 + b * 230); });
        ts.forEach(function (t) { add.line(O, t, hit - 250); add("mask", t, 900, hit, "\u2605"); });
      }
    });
    return out;
  }; }

  var G = W.GA_GallagherVFX;
  if (G && G.play) { var gp = G.play; G.play = function (kind, o) {
    var out = gp.apply(this, arguments);
    safe(function () {
      var a = o.from, ts = (o.to || []).filter(Boolean), add = a && make(o.level); if (!add) return;
      if (kind === "basic") ts.forEach(function (t) { add("claw", t, 480, 280); });
      else if (kind === "basic_enhanced") ts.forEach(function (t) { add("claw big", t, 420, 250); add("claw", t, 420, 420, "", { scale: "-1.7 1.7" }); add.ring("drop", t, 8, 0, 500, 450); });
      else if (kind === "skill" || kind === "sip") { if (kind === "skill") add("glass", { x: a.x, y: a.y - 55 }, 1100, 0); ts.forEach(function (t) { [0, 1, 2].forEach(function (i) { add.to("drop", a, t, 650, 350 + i * 110); }); add("glass", t, 700, 950); }); }
      else if (kind === "ult") { var O = { x: W.innerWidth / 2, y: W.innerHeight / 2 }; add("bar", O, 2400, 0); add("hound", O, 1300, 450); ts.forEach(function (t, i) { add("claw big", t, 600, 1550 + i * 70); add.ring("drop", t, 10, 0, 500, 1800); }); }
    });
    return out;
  }; }

  var U = W.gaSuFx;
  if (U) W.gaSuFx = function (kind, caster, target, link) {
    var out = U.apply(this, arguments);
    safe(function () {
      var box = D.querySelector("#gaBattle"), V = W.GachaArena && W.GachaArena.CombatVFX;
      function at(c) { return mid(box && c && box.querySelector('.ga-team[data-t="' + c.teamId + '"] .ga-card[data-c="' + c.characterId + '"]')); }
      var a = at(caster), t = at(target), add = a && t && make(V ? V.Settings.get() : "full", 99991); if (!add) return;
      if (kind === "basic") { [0, 1, 2].forEach(function (i) { add.to("feather", a, t, 500, i * 90); }); add("halo", t, 600, 450, "", { "--w": "90px" }); add.ring("feather", t, 7, 60, 650, 470); return; }
      [-1, 1].forEach(function (s) { add("wing", { x: a.x + s * 60, y: a.y - 18 }, 1400, 0, "", { "--s": -s, "--g": "120deg", scale: kind === "ult" ? "1.7" : "1" }); });
      add.line(a, t, 300); add("halo", { x: t.x, y: t.y - 48 }, 1100, 550, "", { "--w": "76px" }); add.ring("feather", t, 8, 65, 900, 800);
      if (kind === "ult") {
        if (Date.now() - lastHall > 1500) { lastHall = Date.now(); var x = W.innerWidth / 2, y = W.innerHeight / 2; [-1, -0.55, 0.55, 1].forEach(function (f) { add("arch", { x: x + f * Math.min(x * 0.85, 330), y: y }, 2300, 0); }); [280, 200, 120].forEach(function (w, i) { add("halo", { x: x, y: y - 150 + i * 30 }, 1900, i * 220, "", { "--w": w + "px" }); }); add.ring("feather", { x: x, y: y }, 24, Math.min(x, y), 1400, 1300); }
        add("beam", { x: t.x, y: t.y / 2 }, 1200, 800, "", { "--h": t.y + "px" });
      }
    });
    return out;
  };
})(window, document);
