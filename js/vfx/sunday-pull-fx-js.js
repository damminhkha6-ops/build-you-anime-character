
(function (W) {
  function badge(unit, lines, dy) {
    var box = document.querySelector("#gaBattle"), V = W.GachaArena && W.GachaArena.CombatVFX;
    if (!box || !unit || (V && V.Settings.get() === "off")) return;
    var n = box.querySelector('.ga-team[data-t="' + unit.teamId + '"] .ga-card[data-c="' + unit.characterId + '"]');
    var r = n ? n.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
    var el = document.createElement("div"); el.className = "su-pull"; el.setAttribute("role", "status");
    lines.forEach(function (t) { var b = document.createElement("b"); b.textContent = t; el.appendChild(b); });
    el.style.left = Math.max(90, Math.min(innerWidth - 90, r.left + r.width / 2)) + "px"; el.style.top = (r.top + r.height * dy) + "px";
    box.appendChild(el); setTimeout(function () { el.remove(); }, 2000);
  }
  W.gaSuPullFx = function (target, summonNames) {
    var vi = document.documentElement.lang === "vi";
    badge(target, ["⏩ " + (vi ? "Đẩy hành động 100%" : "Action Advance 100%")].concat(summonNames.map(function (n) { return "⚡ " + n + (vi ? " được kéo theo" : " pulled too"); })), .45);
  };
  W.gaSuSpFx = function (caster) { badge(caster, ["✦ +1 SP"], .35); };
})(window);
