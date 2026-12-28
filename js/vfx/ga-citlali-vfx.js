
/* Citlali VFX: visuals only. Every temporary node removes itself. */
(function (w) {
  var D = document, PI = Math.PI;
  var P = 'M0-44L13-10 6 44-10 30-13-8Z';
  function svg(n, b) { return '<svg viewBox="-50 -50 100 100" width="' + n + '" style="overflow:visible;display:block">' + b + '</svg>'; }
  function path(d, fill, st, sw, x) { return '<path d="' + d + '" fill="' + fill + '" stroke="' + (st || 'none') + '" stroke-width="' + (sw || 0) + '" ' + (x || '') + '/>'; }
  function shard(n, c) { return svg(n, path(P, c || '#bda2ff', '#fff', 2) + path('M0-44L-13-8-10 30 0 8Z', '#8fe9f5', 0, 0, 'opacity=".8"') + path('M0-44L6 44', 'none', '#ffd0ec', 2)); }
  function glyph(n) { var s = '<circle r="47" fill="none" stroke="#ff9fd0" stroke-width="1.5"/><circle r="36" fill="none" stroke="#8fe9f5" stroke-dasharray="9 4 2 4" stroke-width="3"/>'; for (var i = 0; i < 8; i++) s += '<g transform="rotate(' + i * 45 + ')">' + path('M-6-44L0-37 6-44M-4-31H4L0-24Z', 'none', '#e8dcff', 2) + '</g>'; return svg(n, s + path('M0-23L20 12H-20ZM0 23L-20-12H20Z', 'none', '#b69cff', 1.5)); }
  function spirit(n) { var h = path('M6-4Q26-40 46-30L34-12 48 0 26 8 32 30Q14 26 6 10Z', '#8d6ee8aa', '#f2e9ff', 2); return svg(n, h + '<g transform="scale(-1 1)">' + h + '</g>' + path('M0-30L13-6 0 30-13-6Z', '#8fe9f5', '#fff', 2) + path('M-5-8L-2-4M5-8L2-4', 'none', '#3b1c6e', 3) + path('M-4-30L-12-46M4-30L12-46', 'none', '#ff9fd0', 2)); }
  function skull(n) { return svg(n, path('M-34-8Q-32-40 0-42 32-40 34-8L24 10 20 30 8 24 0 34-8 24-20 30-24 10Z', '#9b7ee8bb', '#f4ecff', 1.5) + path('M-23-10L-6-4-12 8-23 3ZM23-10L6-4 12 8 23 3ZM0 7L5 17H-5Z', '#1a0d3a', '#8fe9f5', 1.5) + path('M-30-28L-48-48-18-38M30-28L48-48 18-38M-8-42L0-58 8-42', '#8fe9f588', '#fff', 1)); }
  function el(cls, par, html) { var n = D.createElement('div'); n.className = cls; if (html) w.GA_html(n, html); n.setAttribute('aria-hidden', 'true'); n.setAttribute('data-noi18n', ''); (par || D.body).appendChild(n); return n; }
  function T(x, y, s, r, o, off) { var k = { transform: 'translate(' + x + 'px,' + y + 'px) scale(' + s + ') rotate(' + r + 'deg)', opacity: o }; if (off != null) k.offset = off; return k; }
  /* one animated sprite at point p; u = parent overlay (optional) */
  function at(p, html, f, dur, delay, u) {
    var o = el('cix', u, html), n = o.firstElementChild; o.style.left = p.x + 'px'; o.style.top = p.y + 'px';
    if (!n || !n.animate) return o.remove();
    n.style.opacity = 0;
    n.animate(f, { duration: dur, delay: delay || 0, fill: 'forwards', easing: 'ease-in-out' }).onfinish = function () { o.remove(); };
  }
  function burst(p, d, n, u) { for (var i = 0; i < n; i++) { var a = i * 2 * PI / n, r = 45 + i % 3 * 22, c = Math.cos(a) * r, s = Math.sin(a) * r; at(p, shard(10 + i % 3 * 5), [T(0, 0, 1, i * 50, 1), T(c, s - 18, .8, i * 50 + 150, 1, .6), T(c * 1.2, s + 24, .2, i * 50 + 260, 0)], 620, d, u); } }
  function mist(p, d, col, u) { for (var i = -2; i < 3; i++) at({ x: p.x + i * 22, y: p.y + 24 }, svg(70, path('M-45 8Q-36-18-12-8 0-30 20-10 44-14 45 8 10 22-45 8Z', col || '#d9f6ff55')), [T(0, 8, .4, 0, 0), T(i * 6, -8, 1, 0, .9, .35), T(i * 22, -34, 1.6, 0, 0)], 1100, d + Math.abs(i) * 60, u); }
  function frost(p, d, size, u) { var s = ''; for (var i = 0; i < 6; i++) s += '<g transform="rotate(' + i * 60 + ')">' + path('M0 0V-46M0-18L-10-29M0-18L10-29M0-32L-7-40M0-32L7-40', 'none', '#bff4ff', 2) + '</g>'; var o = '<div style="transform:scaleY(.4)">' + svg(size, s) + '</div>'; at({ x: p.x, y: p.y + 34 }, o, [T(0, 0, .1, 0, 0), T(0, 0, 1, 0, 1, .25), T(0, 0, 1, 0, .8, .7), T(0, 0, 1.1, 0, 0)], 1300, d, u); }
  /* quadratic curve from a to b, bent sideways; the shard faces its direction of travel */
  function arc(a, b, bend, d, size, u) {
    var x = b.x - a.x, y = b.y - a.y, L = Math.hypot(x, y) || 1, cx = x / 2 - y / L * bend, cy = y / 2 + x / L * bend, f = [];
    for (var i = 0; i <= 10; i++) { var t = i / 10, q = 2 * (1 - t) * t; f.push(T(q * cx + t * t * x, q * cy + t * t * y, 1, Math.atan2((1 - t) * cy + t * (y - cy), (1 - t) * cx + t * (x - cx)) * 180 / PI + 90, i ? 1 : 0)); }
    at(a, shard(size), f, 480, d, u);
  }
  function erupt(p, d, u, lite) {
    [0, -30, 30, -52, 52].slice(0, lite ? 3 : 5).forEach(function (dx, i) { var h = i ? 74 - i * 7 : 112; at({ x: p.x + dx, y: p.y + 40 - h / 2 }, shard(h, i % 2 ? '#d6a6f5' : '#a98cff'), [T(0, h / 2, .05, 0, 0), T(0, -8, 1.15, dx / 3, 1, .22), T(0, 0, 1, dx / 3, 1, .75), T(0, 0, 1.08, dx / 3, 0)], 850, d + i * 45, u); });
    frost(p, d, 190, u); burst(p, d + 640, lite ? 5 : 9, u);
    at({ x: p.x + 20, y: p.y - 15 }, glyph(60), [T(0, 0, .2, 0, 0), T(0, 0, 1.3, 40, 1, .3), T(0, 0, 2, 90, 0)], 500, d + 420, u);
  }
  function shields(o, d, u) {
    o.allies.forEach(function (p) {
      at(p, glyph(120), [T(0, 0, .2, 0, 0), T(0, 0, 1, 90, 1, .4), T(0, 0, 1.15, 150, 0)], 900, d, u);
      for (var i = 0; i < 6; i++) { var a = i * PI / 3, c = Math.cos(a), s = Math.sin(a); at(p, shard(24), [T(c * 110, s * 110, 1, i * 60, 0), T(c * 46, s * 56, 1, i * 60 + 180, 1, .65), T(c * 40, s * 50, .6, i * 60 + 200, 0)], 750, d + i * 35, u); }
    });
  }
  function cinematic(o) {
    var W = w.innerWidth, H = w.innerHeight, u = el('cix-u'), M = { x: W / 2, y: H * .3 }, S = Math.min(W, H), vi = D.documentElement.lang === 'vi', timer;
    function done() { clearTimeout(timer); u.remove(); }
    u.onclick = done; timer = setTimeout(done, 3450);
    function an(n, f, dur, d) { if (n.animate) n.animate(f, { duration: dur, delay: d || 0, fill: 'both' }); }
    an(u, [{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .9 }, { opacity: 0 }], 3450);
    el('cix-star', u);
    /* 1: portrait, sigils, companion gathering Cryo */
    at({ x: W / 2, y: H * .44 }, glyph(S * .85), [T(0, 0, .3, 0, 0), T(0, 0, 1, 60, .8, .3), T(0, 0, 1.2, 130, 0)], 1400, 0, u);
    var fr = el('cix-frame', u), inner = el('', fr, o.img ? '' : spirit(150)); if (o.img) inner.style.backgroundImage = 'url("' + o.img.replace(/["\\]/g, '') + '")';
    an(fr, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)', offset: .2 }, { opacity: 1, transform: 'scale(1.05)', offset: .8 }, { opacity: 0, transform: 'scale(1.25)' }], 1250);
    var sp = { x: W * .8, y: H * .28 };
    at(sp, spirit(S * .24), [T(W * .2, 80, .3, 20, 0), T(0, 0, 1, -8, 1, .4), T(-10, -16, 1.1, 8, 1, .8), T(M.x - sp.x, M.y - sp.y, .2, 0, 0)], 1350, 150, u);
    var i, n = w.GaP2 && GaP2.tier() === 'low' ? 14 : o.lite ? 24 : 60;
    for (i = 0; i < n; i++) { var a = i * 2.4, r = S * (.35 + i % 5 * .08); at(M, shard(8 + i % 4 * 3), [T(Math.cos(a) * r, Math.sin(a) * r, 1, i * 30, 0), T(Math.cos(a + 1) * r * .5, Math.sin(a + 1) * r * .5, 1, i * 30 + 180, 1, .6), T(0, 0, .2, i * 30 + 360, 0)], 1000, 550 + i % 12 * 45, u); }
    /* 2: spirit skull, concentric circles, descending strike */
    [.95, .7, .46].forEach(function (k, j) { at(M, glyph(S * k), [T(0, 0, .1, 0, 0), T(0, 0, 1, j % 2 ? -90 : 90, .9, .35), T(0, 0, 1.05, j % 2 ? -180 : 180, .7, .75), T(0, 0, 1.5, j % 2 ? -220 : 220, 0)], 1500, 1000 + j * 110, u); });
    at(M, skull(S * .5), [T(0, 30, .3, 0, 0), T(0, 0, 1, 0, 1, .35), T(0, -26, 1.08, 0, 1, .62), T(0, H * .16, 1.3, 0, 1, .78), T(0, H * .2, 1.5, 0, 0)], 1350, 1250, u);
    var name = el('cix-name', u); name.textContent = vi ? 'Sắc Lệnh Quang Huy Quấn Quýt' : 'Edict of Entwined Splendor'; an(name, [{ opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .8 }, { opacity: 0 }], 1700, 1000);
    /* 3: rain, eruption, staggered secondary blasts, lingering mist */
    o.hit.forEach(function (p, j) {
      for (var k = -1; k < 2; k++) arc(M, { x: p.x + k * 24, y: p.y }, k * 110, 2000 + j * 60 + (k + 1) * 50, 46, u);
      erupt(p, 2420 + j * 90, u, o.lite);
      burst({ x: p.x + (j % 2 ? -34 : 34), y: p.y - 30 }, 2850 + j * 100, 5, u);
      mist(p, 2600 + j * 60, '#c9b6ff55', u);
    });
    shields(o, 2500, u);
  }
  w.GA_CIFX = function (kind, o) {
    if (!o.from) return;
    var f = o.from, n = o.lite ? 5 : 9, side = { x: f.x + 52, y: f.y - 50 };
    if (/^ult/.test(kind)) return cinematic(o);
    if (kind === 'basic') {
      o.hit.forEach(function (p, j) {
        for (var i = 0, m = o.lite ? 3 : 5; i < m; i++) {
          var a = i * 2 * PI / m, fr = [];
          for (var k = 0; k <= 8; k++) { var b = a + k * .55; fr.push(T(Math.cos(b) * 56, Math.sin(b) * 34, k ? 1 : .2, b * 180 / PI + 180, k ? 1 : 0)); }
          at(f, shard(26), fr, 450, j * 40);
          arc({ x: f.x + Math.cos(a + 4.4) * 56, y: f.y + Math.sin(a + 4.4) * 34 }, p, (i - (m - 1) / 2) * 60, 430 + i * 55 + j * 40, 30);
        }
        burst(p, 960 + j * 40, n); mist(p, 940); frost(p, 940, 130);
      });
    } else if (kind === 'skill') {
      [1, .7].forEach(function (k, i) { at(side, '<div style="transform:scaleX(.65)">' + glyph(150 * k) + '</div>', [T(0, 0, 0, 0, 0), T(0, 0, 1, i ? -120 : 120, 1, .3), T(0, 0, 1, i ? -240 : 240, 1, .75), T(0, 0, 0, i ? -300 : 300, 0)], 1200, i * 90); });
      at(side, spirit(86), [T(0, 20, 0, -90, 0), T(0, 0, 1.3, 10, 1, .35), T(0, -10, 1, -6, 1, .8), T(0, -20, .9, 0, 0)], 1150, 250);
      o.allies.forEach(function (p, i) { frost(p, 500 + i * 70, 150); });
      shields(o, 600);
      o.hit.forEach(function (p, i) { arc(side, p, 90, 700 + i * 60, 40); erupt(p, 1150 + i * 60, null, true); });
    } else if (kind === 'itz') {
      at(side, spirit(80), [T(-20, 10, .5, -20, 0), T(0, -10, 1.2, 10, 1, .3), T(14, 4, 1, -10, 1, .75), T(30, -20, .6, 0, 0)], 1200);
      o.hit.forEach(function (p, i) { [-1, 1].forEach(function (s) { arc(side, p, s * 100, 350 + i * 80 + (s + 1) * 60, 28); }); burst(p, 950 + i * 80, o.lite ? 4 : 7); mist(p, 930 + i * 80); });
    } else if (kind === 'melt') {
      o.hit.forEach(function (p) {
        var flame = svg(64, path('M0-44Q30-10 20 18 12 40-6 36-30 28-20 0-14 8-8 8-16-18 0-44Z', '#ff7a3c', '#ffd36b', 4));
        at(p, flame, [T(-90, 20, .6, -30, 0), T(-40, 4, 1.1, 60, 1, .5), T(0, 0, 1.3, 90, 0)], 420);
        at(p, shard(64), [T(90, -20, .6, -120, 0), T(40, -4, 1.1, -100, 1, .5), T(0, 0, 1.3, -90, 0)], 420);
        at(p, svg(130, path('M0-48L9-14 40-34 20-4 48 6 16 12 28 42 2 20-20 46-14 12-46 18-20-2-42-28-10-14Z', '#ff9fc8aa', '#ffe08a', 3)), [T(0, 0, .1, 0, 0), T(0, 0, 1.2, 20, 1, .3), T(0, 0, 1.6, 35, 0)], 600, 380);
        for (var i = 0; i < 6; i++) at({ x: p.x + (i - 2.5) * 16, y: p.y }, svg(14, path('M0-40Q34 8 0 32-34 8 0-40Z', i % 2 ? '#ffc0dd' : '#9ff0ff')), [T(0, 0, 1, 0, 0), T(0, 6, 1, 0, 1, .2), T((i - 2.5) * 6, 56, .4, 0, 0)], 800, 420 + i * 30);
        mist(p, 420, '#fff0f599');
        at(p, '<b style="font:900 24px/1 sans-serif;color:#fff;letter-spacing:.1em;text-shadow:0 0 8px #ff5fa8,0 0 16px #ffb347,0 2px 3px #000">MELT</b>', [T(0, 0, 2.4, -8, 0), T(0, -20, 1, 0, 1, .2), T(0, -32, 1.05, 0, 1, .75), T(0, -54, .9, 0, 0)], 1300, 380);
      });
    } else if (kind === 'crack' || kind === 'shatter' || kind === 'fade') {
      o.hit.forEach(function (p) {
        if (kind === 'fade') { at(p, svg(110, path('M0-46L36-24V24L0 46-36 24V-24Z', '#b69cff33', '#f4ecff', 2)), [T(0, 0, 1, 0, .8), T(0, -18, 1.25, 8, 0)], 700); mist(p, 0); return; }
        at(p, svg(90, path('M-6-44L6-14-10 2 10 18-2 44M6-14L30-26M10 18L-22 32M-10 2L-34-8', 'none', '#fff', 3)), [T(0, 0, .5, 0, 0), T(0, 0, 1.1, 0, 1, .2), T(0, 0, 1, 0, 0)], 550);
        if (kind === 'shatter') { burst(p, 120, n + 5); mist(p, 150); }
      });
    }
  };
  var poly = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='46' height='54'%3E%3Cpath d='M23 0L46 13V40L23 54 0 40V13ZM0 13L23 27 46 13M23 27V54' fill='none' stroke='%23e8dcff' stroke-opacity='.3'/%3E%3C/svg%3E\")";
  var gem = 'content:"";position:absolute;width:9px;height:18px;background:linear-gradient(#fff,#a98cff,#8fe9f5);clip-path:polygon(50% 0,100% 40%,50% 100%,0 40%);animation:ciBob 1.8s ease-in-out infinite alternate';
  var st = D.createElement('style');
  st.textContent = '.cix,.cix-u{position:fixed;pointer-events:none;z-index:2147483300}.cix{width:0;height:0}.cix>*{position:absolute;left:0;top:0;translate:-50% -50%}'
    + '.cix-u{inset:0;overflow:hidden;pointer-events:auto;z-index:2147483301;cursor:pointer;background:radial-gradient(circle at 50% 25%,#6a3a9e,transparent 60%),linear-gradient(#0d0724,#2a1650 55%,#10243f)}.cix-u>*{position:absolute;pointer-events:none}.cix-u>.cix{position:absolute}'
    + '.cix-star{inset:0;background:radial-gradient(1.5px 1.5px at 20px 30px,#fff,transparent),radial-gradient(1px 1px at 90px 110px,#cfe,transparent),radial-gradient(1.5px 1.5px at 150px 60px,#fbd,transparent);background-size:170px 150px}'
    + '.cix-frame{left:50%;top:44%;width:min(52vmin,330px);aspect-ratio:3/4;translate:-50% -50%;clip-path:polygon(50% 0,62% 8%,100% 18%,90% 50%,96% 82%,50% 100%,4% 82%,10% 50%,0 18%,38% 8%);background:linear-gradient(150deg,#fff,#ff9fd0,#9d7ee8,#7fe0f0);padding:6px}'
    + '.cix-frame>div{width:100%;height:100%;clip-path:inherit;background:#1b1038 center/cover no-repeat;display:grid;place-items:center}'
    + '.cix-name{left:0;right:0;bottom:9%;text-align:center;color:#f4ecff;font:700 clamp(18px,4.5vw,34px)/1.3 Times New Roman,serif;text-shadow:0 0 14px #9d7ee8}'
    + '.ci-glass,.ci-wisp,.ci-sig,.ci-pyr{position:absolute;pointer-events:none;display:none}'
    + '.ci-sh>.ci-glass{display:block;inset:-4px;border-radius:14px;border:2px solid #e8dcff;background:linear-gradient(115deg,transparent 40%,#fff5 50%,transparent 60%) 0 0/300% 100%,' + poly + ',#8d6ee822;box-shadow:inset 0 0 18px #b69cff,0 0 12px #8fe9f5;animation:ciShim 3s linear infinite}'
    + '.ci-sh>.ci-glass::before{' + gem + ';left:-7px;top:22%}.ci-sh>.ci-glass::after{' + gem + ';right:-7px;bottom:18%;animation-delay:-.9s}'
    + '.ci-crk>.ci-glass{border-style:dashed;filter:drop-shadow(0 0 2px #fff) brightness(1.3)}'
    + '.ci-iz>.ci-wisp{display:block;right:-10px;top:-14px;width:34px;height:34px;animation:ciBob 2.2s ease-in-out infinite alternate}.ci-iz>.ci-wisp>svg{width:34px}'
    + '.ci-aur>.ci-sig,.ci-res>.ci-pyr{display:block;left:8%;right:8%;bottom:-7px;height:14px;border-radius:50%;border:2px solid #8fe9f5;box-shadow:0 0 8px #8fe9f5}'
    + '.ci-res>.ci-pyr{border:2px dashed #b98cff;bottom:-11px;font:700 10px/1 sans-serif;color:#e6d4ff;text-align:center}'
    + '@keyframes ciShim{from{background-position:150% 0,0 0,0 0}to{background-position:-150% 0,0 0,0 0}}@keyframes ciBob{to{transform:translateY(7px) rotate(12deg)}}@media(prefers-reduced-motion:reduce){.ci-sh>.ci-glass,.ci-sh>.ci-glass::before,.ci-sh>.ci-glass::after,.ci-iz>.ci-wisp{animation:none}}';
  D.head.appendChild(st);
  w.GA_CIFX.spirit = spirit;
})(window);
