
/* Brant VFX: visuals only. Every node removes itself. */
(function (w) {
  var D = document, uid = 0;
  var css = ".brx,.brx-u{position:fixed;pointer-events:none;z-index:2147483300}.brx{width:0;height:0}.brx>*{position:absolute;left:0;top:0;translate:-50% -50%}"
    + ".brx-u{inset:0;overflow:hidden;pointer-events:auto;z-index:2147483301;cursor:pointer}.brx-u>*{position:absolute;pointer-events:none}"
    + ".brx-bg{position:absolute;inset:0}.brx-st{background:radial-gradient(ellipse at 50% 75%,#5a1430,#22061f 55%,#090208)}"
    + ".brx-sea{background:linear-gradient(#10031c,#4a0a1e 62%,#8a1d18 63%,#1c0310)}"
    + ".brx-cur{top:-2%;height:104%;width:52%;background:repeating-linear-gradient(90deg,#2b020c 0,#8d0f28 4%,#c01d35 6%,#5c0617 10%,#2b020c 13%);box-shadow:0 0 40px #000;border-bottom:8px solid #e5b84c}"
    + ".brx-val{left:-2%;top:0;width:104%;height:11%;background:radial-gradient(circle at 50% 0,#b5172f 62%,#4a0412 70%,transparent 72%) 0 0/12.5% 100%;filter:drop-shadow(0 4px 0 #e5b84c)}"
    + ".brx-arch{inset:3% 4%;border:3px double #e5b84c;border-radius:45% 45% 0 0/18% 18% 0 0;box-shadow:inset 0 0 50px #e5b84c44}"
    + ".brx-sp{top:-15%;width:38vmax;height:125%;transform-origin:50% 0;background:linear-gradient(#fff0b599,#ffc24a11 85%,transparent);clip-path:polygon(46% 0,54% 0,100% 100%,0 100%);mix-blend-mode:screen}"
    + ".brx-mid{left:50%;top:48%;translate:-50% -50%}";
  var st = D.createElement("style"); st.textContent = css; D.head.appendChild(st);
  function el(cls, par, html, style) { var n = D.createElement("div"); n.className = cls; if (html) n.innerHTML = html; if (style) n.style.cssText = style; n.setAttribute("aria-hidden", "true"); n.setAttribute("data-nv-keep", ""); par.appendChild(n); return n; }
  function an(n, frames, dur, delay, keep, ease) {
    if (!n.animate) { n.remove(); return; }
    if (!keep) n.style.opacity = 0;
    var a = n.animate(frames, { duration: dur, delay: delay || 0, fill: keep ? "both" : "forwards", easing: ease || "cubic-bezier(.2,.7,.3,1)" });
    if (!keep) a.onfinish = function () { n.remove(); };
  }
  function svg(vb, size, body) { return '<svg viewBox="' + vb + '" width="' + size + '" style="overflow:visible;display:block">' + body + "</svg>"; }
  function at(p, html, frames, dur, delay, par) {
    var n = el("brx", par || D.body, html); n.style.left = p.x + "px"; n.style.top = p.y + "px";
    an(n.firstChild, frames, dur, delay);
    setTimeout(function () { n.remove(); }, dur + (delay || 0) + 60);
  }
  function T(s, r, o, x, y) { return { transform: "translate(" + (x || 0) + "px," + (y || 0) + "px) rotate(" + (r || 0) + "deg) scale(" + s + ")", opacity: o }; }
  /* crescent blade: wine edge, orange fire, gold, white core, torn flame tongues */
  function moon(size) {
    var d = "M10 150C40 10 170-20 230 90C160 30 80 45 10 150Z";
    return svg("0 0 240 160", size, '<path d="' + d + '" fill="#7a0c3a" stroke="#4b1560" stroke-width="22" stroke-linejoin="round" opacity=".75"/><path d="' + d + '" fill="#ff5a1a" stroke="#ff3b14" stroke-width="10"/><path d="' + d + '" fill="#ffcf52"/><path d="M28 118C65 30 165 10 213 70C150 30 90 45 28 118Z" fill="#fffbe6"/><path d="M38 88L2 92 34 108ZM70 48L42 30 82 40ZM130 16L118-12 148 14ZM190 36L206 8 204 50Z" fill="#ff8a1e"/>');
  }
  function slash(p, size, rot, delay, par) { at(p, moon(size), [T(.3, rot - 70, 0), T(1.1, rot, 1), T(1.2, rot + 15, .9), T(1.35, rot + 30, 0)], 460, delay, par); }
  function sparks(p, n, dist, delay, par) {
    for (var i = 0; i < n; i++) {
      var a = i / n * 6.283 + Math.random() * .5, r = dist * (.55 + Math.random() * .7), deg = a * 57.3;
      at(p, '<i style="display:block;width:' + (8 + i % 3 * 7) + 'px;height:3px;border-radius:3px;background:linear-gradient(90deg,transparent,' + (i % 3 ? "#ffd45c" : "#ff5a1f") + ',#fff)"></i>',
        [T(1, deg, 1), T(1.4, deg, 1, Math.cos(a) * r * .7, Math.sin(a) * r * .7), T(.3, deg, 0, Math.cos(a) * r, Math.sin(a) * r + 24)], 620, delay, par);
    }
  }
  function ring(p, size, color, delay, par) { at(p, '<i style="display:block;width:' + size + 'px;height:' + size + 'px;border-radius:50%;border:5px solid ' + color + ';box-shadow:0 0 18px ' + color + ',inset 0 0 18px ' + color + '"></i>', [T(.1, 0, 1), T(1, 0, .8), T(1.25, 0, 0)], 600, delay, par); }
  function flash(p, size, delay, par) { at(p, '<i style="display:block;width:' + size + 'px;height:' + size + 'px;border-radius:50%;background:radial-gradient(#fff 0 12%,#ffe48a 26%,#ff5a1acc 45%,#8a0f4a55 60%,transparent 70%)"></i>', [T(.2, 0, 0), T(1, 0, 1), T(1.3, 0, 0)], 480, delay, par); }
  function scar(p, rot, delay) { at(p, '<i style="display:block;width:130px;height:5px;background:linear-gradient(90deg,transparent,#ff5a1f,#fff,#ffcf52,transparent);box-shadow:0 0 10px #ff5a1f"></i>', [T(.1, rot, 0), T(1, rot, 1), T(1, rot, .9), T(1.1, rot, 0)], 700, delay); }
  function impact(p, k, delay, n, par) { flash(p, 140 * k, delay, par); ring(p, 130 * k, "#ffb52e", delay + 40, par); sparks(p, n, 90 * k, delay, par); }
  function spot(p, delay, dur) { at({ x: p.x, y: p.y - 110 }, '<i style="display:block;width:150px;height:280px;background:linear-gradient(#fff3bccc,#ffb52e22);clip-path:polygon(40% 0,60% 0,100% 100%,0 100%)"></i>', [{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: .8, offset: .75 }, { opacity: 0 }], dur, delay); }
  function coil(p, delay) {
    [["#ffcf52", 0], ["#e0232f", 60], ["#ff7a1a", 120]].forEach(function (c, i) {
      at(p, svg("-60 -60 120 120", 150, '<ellipse rx="52" ry="20" fill="none" stroke="' + c[0] + '" stroke-width="5" stroke-dasharray="90 30" stroke-linecap="round"/>'), [T(1.5, c[1], 0), T(1, c[1] + 180, 1), T(.6, c[1] + 420, 0, 0, -20)], 750, delay + i * 70);
    });
  }
  function chain(a, b, delay, par) {
    var dx = b.x - a.x, dy = b.y - a.y, len = Math.max(80, Math.hypot(dx, dy)), r = Math.atan2(dy, dx) * 57.3, links = "";
    for (var x = 8; x < len; x += 24) links += '<ellipse cx="' + x + '" cy="9" rx="15" ry="7"/><path d="M' + (x + 8) + ' 9h8"/>';
    at({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, svg("0 0 " + len + " 18", len, '<g fill="none" stroke="#ffc94a" stroke-width="3.5">' + links + "</g>"), [T(.1, r, 0), T(1, r, 1), T(1, r, 1), T(1, r, 0)], 620, delay, par);
  }
  function support(list, delay, heal, shield, par) {
    list.forEach(function (p) {
      ring(p, 110, "#ffd76a", delay, par);
      if (shield) at(p, svg("0 0 80 90", 84, '<path d="M40 3L75 16V46C73 68 59 80 40 87C21 80 7 68 5 46V16Z" fill="#ffb52e33" stroke="#ffd76a" stroke-width="4"/><path d="M40 13L65 23V46C63 61 53 70 40 76C27 70 17 61 15 46V23Z" fill="none" stroke="#e0232f" stroke-width="2"/>'), [T(1.6, 0, 0), T(1, 0, 1), T(1.05, 0, .9), T(1.2, 0, 0)], 950, delay, par);
      if (heal) [-28, 4, 30].forEach(function (x, i) { at(p, svg("0 0 20 20", 18, '<path d="M7 1h6v6h6v6h-6v6H7v-6H1V7h6Z" fill="#fff3b0" stroke="#ff8a1e" stroke-width="2"/>'), [T(.4, 0, 0, x, 25), T(1, 0, 1, x, 0), T(.7, 0, 0, x, -48)], 800, delay + i * 110, par); });
    });
  }
  var live = null;
  function ult(o) {
    if (live) live();
    var W = w.innerWidth, H = w.innerHeight, m = Math.min(W, H), n = o.lite ? 14 : 28;
    var box = el("brx-u", D.body), c = { x: W / 2, y: H * .48 };
    var timer = setTimeout(function () { close(); }, 5800);
    function close() { clearTimeout(timer); box.remove(); if (live === close) live = null; }
    live = close; box.onclick = close;
    function show(node, delay, dur, frames) { an(node, frames || [{ opacity: 0 }, { opacity: 1 }], dur || 500, delay, true); return node; }
    var bg = el("brx-bg", box), stage = el("brx-bg brx-st", bg), sea = el("brx-bg brx-sea", bg);
    an(bg, [{ opacity: 0 }, { opacity: 1, offset: .07 }, { opacity: 1, offset: .67 }, { opacity: .5, offset: .73 }, { opacity: .5 }], 5700, 0, true, "linear"); show(sea, 2000, 600);
    /* ship, masts, sails, rigging */
    show(el("", sea, svg("0 0 400 260", "100%", '<g fill="#0c0110" stroke="#0c0110"><path d="M40 190H370L330 235H90Z"/><path d="M128 40V190M215 8V190M300 55V190" stroke-width="7"/><path d="M132 55Q200 80 137 130ZM220 25Q310 70 224 140ZM304 70Q365 100 308 150Z"/><path fill="none" stroke-width="2" d="M40 190L128 40 215 8 300 55 370 190M215 8L90 190M215 8L340 190"/></g>'), "position:absolute;left:50%;bottom:30%;translate:-50% 0;width:min(96vw,860px)"), 2100, 1700, [T(.9, -1.5, 0, 0, 40), T(1, 1.2, .9), ]);
    [["#8a1731", 25, 0], ["#4a0b3a", 14, 1], ["#1e0418", 0, 2]].forEach(function (v) {
      var d = "M0 40"; for (var i = 0; i < 12; i++) d += "q50 " + (i % 2 ? 34 : -34) + " 100 0"; d += "V200H0Z";
      var wave = el("", sea, '<svg viewBox="0 0 1200 200" preserveAspectRatio="none" width="100%" height="100%"><path d="' + d + '" fill="' + v[0] + '" stroke="#ff8a2e" stroke-width="2"/></svg>', "position:absolute;left:-25%;width:150%;height:24%;bottom:" + v[1] / 2 + "%");
      an(wave, [{ transform: "translateX(" + (v[2] % 2 ? -8 : 8) + "%)" }, { transform: "translateX(" + (v[2] % 2 ? 8 : -8) + "%)" }], 3800, 2000, true, "ease-in-out");
    });
    el("brx-arch", stage);
    [["10%", 34], ["62%", -34]].forEach(function (v) { var s = el("brx-sp", box, "", "left:calc(" + v[0] + " - 5vmax)"); an(s, [{ transform: "rotate(" + v[1] + "deg)", opacity: 0 }, { transform: "rotate(" + -v[1] / 3 + "deg)", opacity: .9, offset: .35 }, { transform: "rotate(" + (c.x > 0 ? v[1] / 2.6 : 0) + "deg)", opacity: .7, offset: .65 }, { transform: "rotate(0deg)", opacity: 0 }], 3600, 500, true, "ease-in-out"); });
    for (var i = 0; i < n; i++) an(el("", box, "", "left:" + Math.random() * 100 + "%;top:" + (30 + Math.random() * 70) + "%;width:4px;height:4px;border-radius:50%;background:#ffe9a0;box-shadow:0 0 8px #ffb52e"), [{ opacity: 0, transform: "translateY(0)" }, { opacity: 1, offset: .4 }, { opacity: 0, transform: "translate(" + (Math.random() * 60 - 30) + "px,-160px)" }], 2200 + i * 50, i * 90, true);
    /* hero: database portrait when present, otherwise the troupe's anchor crest */
    var sz = Math.round(m * .46), inner = o.img
      ? '<img alt="" style="width:100%;height:100%;object-fit:cover;object-position:50% 20%">'
      : svg("0 0 100 100", "100%", '<rect width="100" height="100" fill="#3a0718"/><g fill="none" stroke="#ffd76a" stroke-width="5" stroke-linecap="round"><circle cx="50" cy="22" r="8"/><path d="M50 30V84M33 43H67M18 60Q24 86 50 85Q76 86 82 60"/></g>');
    var hero = el("brx-mid", box, inner, "width:" + sz + "px;height:" + sz * 1.2 + "px;border:3px solid #ffd76a;border-radius:50% 50% 12px 12px;overflow:hidden;box-shadow:0 0 45px #ff5a1a,0 30px 40px #000a");
    if (o.img) hero.firstChild.src = o.img;
    an(hero, [{ opacity: 0, transform: "scale(.82)", filter: "brightness(.1)" }, { opacity: 1, transform: "scale(1)", filter: "brightness(1)", offset: .25 }, { opacity: 1, transform: "scale(1.14)", offset: .82 }, { opacity: 0, transform: "scale(1.4)", filter: "brightness(2.5)" }], 2800, 800, true);
    [1.45, 1.75, 2.05].forEach(function (k, j) {
      var r = el("brx-mid", box, svg("-50 -50 100 100", sz * k, '<circle r="46" fill="none" stroke="' + ["#ffd76a", "#e0232f", "#ff7a1a"][j] + '" stroke-width="' + (2.2 - j * .5) + '" stroke-dasharray="40 12 8 12" stroke-linecap="round"/>'));
      an(r, [{ opacity: 0, transform: "rotate(0deg) scale(1.3)" }, { opacity: 1, offset: .25 }, { opacity: 1, offset: .75 }, { opacity: 0, transform: "rotate(" + (j % 2 ? -400 : 400) + "deg) scale(.35)" }], 2500, 1000 + j * 150, true, "ease-in");
    });
    /* converging embers, then the blade lights up */
    for (i = 0; i < n; i++) { var a = i / n * 6.283; at(c, '<i style="display:block;width:7px;height:7px;border-radius:50%;background:#ffd45c;box-shadow:0 0 10px #ff5a1a"></i>', [T(1.6, 0, 0, Math.cos(a) * m * .7, Math.sin(a) * m * .7), T(1, 0, 1, Math.cos(a + .7) * m * .35, Math.sin(a + .7) * m * .35), T(.2, 0, 0)], 1000, 2200 + i * 18, box); }
    var blade = '<path d="M14 6L20 0 26 6 24 170H16Z" fill="#fff3c4" stroke="#ff7a1a" stroke-width="3"/><path d="M20 12V165" stroke="#fff" stroke-width="3" stroke-dasharray="22 14"/><path d="M0 170Q20 158 40 170L34 180H6ZM16 180H24V215H16Z" fill="#e5b84c"/>';
    at({ x: c.x + sz * .65, y: c.y }, svg("0 0 40 215", m * .09, blade), [T(.5, -30, 0, 0, 60), T(1, 25, 1), T(1.15, 35, 1), T(1.4, -110, 0, -sz, 0)], 1500, 2100, box);
    /* the great cut */
    var big = Math.max(W, m) * 1.05;
    flash(c, m * 1.3, 3400, box);
    at(c, moon(big), [T(.2, -110, 0), T(1, -8, 1), T(1.08, 4, 1), T(1.3, 22, 0)], 900, 3400, box);
    at(c, moon(big * .8), [T(.2, 70, 0), T(1, 172, .8), T(1.3, 200, 0)], 800, 3520, box);
    sparks(c, n, m * .65, 3480, box); ring(c, m, "#e0232f", 3500, box);
    /* impact: reveal the battlefield so the struck targets read clearly */
    
    o.hit.forEach(function (p, j) { var d = 3900 + j * 80; impact(p, 2, d, o.lite ? 8 : 16, box); ring(p, 320, "#ff5a1a", d + 160, box); slash(p, 230, j % 2 ? 140 : -15, d, box); });
    at({ x: c.x, y: H * .8 }, svg("0 0 400 80", W * 1.2, '<path d="M0 80Q30 10 55 55Q80-10 110 50Q150 5 170 58Q200-15 230 55Q260 8 290 52Q325-8 345 56Q375 15 400 80Z" fill="#ff5a1acc" stroke="#ffd45c" stroke-width="3"/>'), [T(.3, 0, 0), T(1, 0, .9), T(1.15, 0, 0, 0, 30)], 900, 3950, box);
    support(o.allies, 4350, true, true, box);
    /* curtains: closed, open on the hero, close at the end, then part into the battle */
    [["left:-1%", -100], ["right:-1%", 100]].forEach(function (v) {
      var cu = el("brx-cur", box, "", v[0]), off = "translateX(" + v[1] + "%)", part = "translateX(" + v[1] * .84 + "%)";
      an(cu, [{ transform: off, offset: 0 }, { transform: "translateX(0%)", offset: .07 }, { transform: "translateX(0%)", offset: .13 }, { transform: part, offset: .28 }, { transform: off, offset: .36 }, { transform: off, offset: .82 }, { transform: "translateX(0%)", offset: .9 }, { transform: off, offset: 1 }], 5700, 0, true, "ease-in-out");
    });
    el("brx-val", box);
    an(box, [{ opacity: 1 }, { opacity: 1, offset: .93 }, { opacity: 0 }], 5700, 0, true, "linear");
  }
  w.GA_BRFX = function (kind, o) {
    var f = o.from, t = o.hit[0], n = o.lite ? 7 : 14, ang = Math.atan2(t.y - f.y, t.x - f.x) * 57.3;
    if (kind === "ult") return ult(o);
    if (kind === "basic") {
      [[-25, 150, 0], [155, 160, 190], [35, 260, 430]].forEach(function (s, i) {
        slash(t, s[1], s[0], s[2]); scar(t, s[0], s[2] + 100); impact(t, i === 2 ? 1.5 : .65, s[2] + 120, i === 2 ? n + 6 : 5);
      });
    } else if (kind === "fua") {
      spot(f, 250, 800); chain(f, t, 420); slash(t, 210, 160, 620); impact(t, 1.1, 720, n);
      support(o.allies, 800, true, false);
    } else {
      var big = kind === "skill_enhanced", k = big ? 1.5 : 1, hit = 1000;
      spot(f, 0, 1100); coil(f, 150);
      if (big) coil(f, 420); else chain(f, t, 560);
      at(f, moon(170 * k), [T(.4, ang, 0), T(1, ang + 40, 1), T(1.1, ang + 25, 1, (t.x - f.x) * .75, (t.y - f.y) * .75 - 60), T(1.3, ang + 80, 0, t.x - f.x, t.y - f.y)], 520, 620);
      impact(t, 1.3 * k, hit, n + 4); slash(t, 230 * k, -20, hit); slash(t, 190 * k, 120, hit + 140); scar(t, 40, hit + 150); scar(t, -40, hit + 220);
      impact(t, .8 * k, hit + 260, n);
      support(o.allies, hit + 200, big, true);
    }
  };
})(window);
