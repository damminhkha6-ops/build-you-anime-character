
(function (W, D) {
  "use strict";
  var G = W.GachaArena; if (!G || !G.PvE || !G.BattleUI) return;
  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function el(t, p, text, css) { var n = D.createElement(t); if (text != null) n.textContent = text; if (css) n.style.cssText = css; if (p) p.appendChild(n); return n; }
  function btn(p, text, fn, css) { var b = el("button", p, text, "font:inherit;color:#fff;background:#1f1738;border:2px solid #4b3d80;border-radius:10px;padding:8px;min-height:44px;cursor:pointer;" + (css || "")); b.type = "button"; b.onclick = fn; return b; }
  function toast(t) { var n = el("div", D.body, t, "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483600;background:#3a2c08;color:#ffe9a8;border:2px solid #ffd34d;border-radius:12px;padding:10px 16px;font:700 14px system-ui"); setTimeout(function () { n.remove(); }, 2600); }
  W.gaPay = function (base, why) { var n = Math.round(base * (1 + (W.gaShopCoin ? W.gaShopCoin() : 0))); if (G.PvE.adjust(n).ok) toast(why + ": +" + n + " Arena Coins"); return n; };
  W.gaMatchPay = function (c) { if (!c.encounter && !c.ranked) W.gaPay(60, "Match finished"); };

  var box = null;
  function close() { if (box) box.remove(); box = null; }
  function screen(title) {
    close();
    box = el("div", D.body, null, "position:fixed;inset:0;z-index:2147483200;overflow:auto;background:#0d0a1c;color:#f4effc;font:15px/1.4 system-ui,sans-serif;padding:16px");
    box.setAttribute("data-nv-keep", "");
    var w = el("div", box, null, "max-width:760px;margin:auto");
    btn(w, "← Back", close); el("h2", w, title); el("p", w, "Arena Coins: " + G.PvE.progress().coins);
    return w;
  }
  function grid(p, min) { return el("div", p, null, "display:grid;gap:8px;grid-template-columns:repeat(auto-fill,minmax(" + min + "px,1fr))"); }

  /* Daily login: each real day you log in claims the next square of this month. */
  function calendar() {
    var d = new Date(), month = d.getFullYear() + "-" + (d.getMonth() + 1), today = d.getDate(), days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    var s = load("GachaArena:login", {}); if (s.month !== month) s = { month: month, count: 0, last: 0 };
    var w = screen("Daily login: " + d.toLocaleString("en-US", { month: "long", year: "numeric" })), g = grid(w, 82);
    box.setAttribute("data-cal", "1");
    el("p", w, "Log in once a day to claim the next reward. The calendar resets each month.");
    for (var i = 1; i <= days; i++) (function (i) {
      var pay = i === days ? 4500 : i % 7 === 0 ? 1500 : 300 + i * 30, done = i <= s.count, ready = i === s.count + 1 && s.last !== today;
      var b = btn(g, "Day " + i + " · " + (done ? "✓ Claimed" : pay + " 🪙"), function () {
        if (W.GASync && !W.GASync.guard()) return;
        var f = load("GachaArena:login", {}); if (f.month === month && f.last === today) return calendar();
        if (!save("GachaArena:login", { month: month, count: i, last: today })) return toast("Could not save. Nothing claimed.");
        G.PvE.adjust(pay); toast("Day " + i + ": +" + pay + " Arena Coins"); calendar();
      }, ready ? "border-color:#ffd34d;background:#3a2c08" : done ? "opacity:.5" : "");
      b.disabled = !ready;
    })(i);
  }

  /* Daily Login button in the Gacha Arena menu */
  var play = D.querySelector("#nvGachaHub .ga-play");
  if (play) {
    var open = el("button", D.getElementById("nvGachaHub"), "Daily Login");
    open.type = "button"; open.className = "ga-pvp"; open.setAttribute("data-th", "daily"); open.onclick = calendar;
    el("style", D.head, '#nvGachaHub{position:relative}@media(max-width:760px){#nvGachaHub{padding-top:100px!important}}#nvGachaHub button[data-th=daily]{position:absolute;right:12px;top:12px;z-index:50;width:auto;margin:0;padding:10px 14px;min-height:44px;cursor:pointer;font:800 14px/1 system-ui,sans-serif;box-shadow:0 4px 14px #0008;color:#2b1b00;border:2px solid #fff1b8;border-radius:12px;background:linear-gradient(135deg,#ffd34d,#ff9f43)}#nvGachaHub button[data-th=daily]::before{content:"📅 "}');
  }
  W.addEventListener("ga-sync", function () { if (box && box.getAttribute("data-cal")) calendar(); });
  W.gaDaily = { calendar: calendar };
})(window, document);
