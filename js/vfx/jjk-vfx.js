
(function () {
  var busy = {};
  window.gaJjkFx = function (type, host) {
    if (busy[type] || !host.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    busy[type] = 1;
    var big = type === "MAHO_SUMMON" || type === "MAHO_SLASH", dur = big ? 1800 : 1000, root = document.createElement("div");
    root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:60";
    host.appendChild(root);
    function add(css, frames, delay, d, text) {
      var n = document.createElement("i"); n.style.cssText = "position:absolute;opacity:0;font-style:normal;" + css; if (text) n.textContent = text;
      root.appendChild(n); n.animate(frames, { duration: d || dur * 0.6, delay: delay || 0, easing: "ease-out", fill: "forwards" });
    }
    function f(a, b, mid) { return [{ transform: a, opacity: 0 }, { opacity: mid == null ? 1 : mid, offset: 0.4 }, { transform: b, opacity: 0 }]; }
    function veil(c) { add("inset:0;background:radial-gradient(circle,transparent 10%," + c + " 85%)", f("scale(1.3)", "scale(1)", 0.85), 0, dur); }
    function ring(c, delay) { add("left:50%;top:50%;width:60vmin;height:60vmin;margin:-30vmin;border:3px solid " + c + ";border-radius:50%;box-shadow:0 0 24px " + c, f("scale(.1)", "scale(2)"), delay); }
    function bits(c, n, rise) { for (var i = 0; i < n; i++) { var x = (i * 37) % 100; add("left:" + x + "%;top:" + (rise ? 85 : 55) + "%;width:" + (4 + i % 4 * 3) + "px;height:" + (4 + i % 3 * 4) + "px;background:" + c, f("translate(0,0)", "translate(" + ((x - 50) * 1.5) + "px," + (-60 - i % 5 * 35) + "px) rotate(220deg)"), 200 + i * 20); } }
    function line(css, c, delay) { add("left:-10%;width:120%;height:5px;background:linear-gradient(90deg,transparent," + c + ",#fff," + c + ",transparent);box-shadow:0 0 16px " + c + ";" + css, [{ clipPath: "inset(0 100% 0 0)", opacity: 1 }, { clipPath: "inset(0 0 0 0)", opacity: 1, offset: 0.35 }, { clipPath: "inset(0 0 0 0)", opacity: 0 }], delay); }
    function wheel(size) { add("left:50%;top:45%;font-size:" + size + "vmin;line-height:1;color:#f4d88a;text-shadow:0 0 24px #c99b35", f("translate(-50%,-50%) rotate(0) scale(.4)", "translate(-50%,-50%) rotate(225deg) scale(1.15)"), 0, dur, "☸"); }
    if (type === "MAHO_SUMMON") { veil("#05010d"); wheel(45); ring("#8b5cf6", 500); ring("#f4d88a", 800); bits("#120826", 24, true); }
    else if (type === "MAHO_POWER") { wheel(16); ring("#ef4444", 80); }
    else if (type === "MAHO_HEMO") { line("top:50%;transform:rotate(-18deg)", "#dc2626", 0); bits("#b91c1c", 10, false); }
    else if (type === "MAHO_ADAPT") { wheel(22); ring("#f4d88a", 150); }
    else if (type === "MAHO_QUAKE") { veil("#3a2410"); [62, 70, 78].forEach(function (y, i) { line("top:" + y + "%;transform:rotate(" + (i * 5 - 5) + "deg)", "#e0a458", i * 90); }); ring("#e0a458", 200); ring("#fff2d0", 350); bits("#8a6a48", 26, true); }
    else if (type === "MAHO_SLASH") { veil("#150020"); line("top:48%;height:9px;transform:rotate(-22deg)", "#e879f9", 300); line("top:54%;transform:rotate(-22deg)", "#67e8f9", 430); add("inset:0;background:#fff", f("none", "none", 0.45), 450, 300); ring("#e879f9", 600); bits("#f5d0fe", 22); }
    else if (type === "MG_NUE") { veil("#111043"); [20, 50, 76].forEach(function (x, i) { add("left:" + x + "%;top:0;width:34px;height:80%;background:#c4b5fd;clip-path:polygon(55% 0,100% 0,55% 45%,85% 45%,15% 100%,40% 55%,10% 55%)", f("translateY(-60%)", "translateY(10%)"), 150 + i * 110, 500); }); bits("#818cf8", 14); }
    else if (type === "MG_ELEPHANT") { veil("#062a4a"); [0, 1, 2].forEach(function (i) { add("left:-20%;width:140%;height:45%;bottom:" + (-12 + i * 7) + "%;border-radius:45% 55% 0 0;background:rgba(56,160,230,.45);border-top:4px solid #cffafe", f("translate(-18%,80%)", "translate(12%,10%)"), i * 140); }); bits("#a5f3fc", 22, true); }
    else { veil("#0b0620"); bits("#4c1d95", 14, true); }
    setTimeout(function () { root.remove(); busy[type] = 0; }, dur + 600);
  };
})();
