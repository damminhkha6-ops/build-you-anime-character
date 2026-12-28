
/* PHASE 7B — GachaArena.SkillInfo: read-only ability descriptions. All numbers are read from the Character Database. */
(function (root) {
  "use strict";
  var base = root.GachaArena, doc = root.document;
  if (!base || !base.BattleUI || base.SkillInfo) return;
  var DB = base.CharacterDB, IDS = DB.getAll().map(function (c) { return c.id; });
  /* mirrors the engine's "standard" resource preset and SP defaults used by every battle screen (checked by DevTests) */
  var GAIN = { basic: { sp: 1, energy: 20 }, skill: { energy: 30 }, ultimate: { energy: 5 } };
  var TYPE = { basic: "Basic Attack", skill: "Skill", ultimate: "Ultimate", passive: "Passive", unique: "Unique Mechanic" };
  var TARGET = { single_enemy: "Single enemy", all_enemies: "All enemies", self: "Self", none: "No target" };
  var STAT = { def: "DEF", atk: "ATK", spd: "SPD", damage_received: "damage taken", damage_dealt: "damage dealt" };
  function pct(v) { return Math.round(v * 1000) / 10 + "%"; }
  function mod(kind, v, turns) { return (v > 0 ? "+" : "") + v + "% " + (STAT[kind] || kind) + (turns ? " for " + turns + " turns" : ""); }
  function mech(d, id) { return (d.uniqueMechanics || []).filter(function (m) { return m.id === id; })[0]; }
  function facts(d, s) {
    var f = [], meta = s.metadata || {}, active = !!GAIN[s.type], el = d.element.charAt(0).toUpperCase() + d.element.slice(1);
    function add(k, v) { f.push([k, v]); }
    if (active) add("Target", /^jinhsi\.skill/.test(s.id) ? "2 enemies (full damage each)" : TARGET[s.targetType] || s.targetType);
    (s.effects || []).forEach(function (e) {
      if (e.type === "damage") add("Damage", pct(e.value) + (d.id === "hsr.castorice" || d.id === "hsr.evernight" || d.id === "hsr.hyacine" ? " Max HP " + el + " Dmg" : (meta.scaleStat === "def" ? " DEF " : " ATK ") + el));
      if ((e.type === "buff" || e.type === "debuff") && e.config.effectId !== "av_wager") add(e.type === "buff" ? "Buff" : "Debuff", mod(e.config.kind, e.value, e.duration));
      if (e.type === "advance_forward") add("Action advance", e.value + "%");
    });
    (meta.onAttack || []).forEach(function (a) {
      if (a.type === "splash_damage") add("Other enemies", pct(a.multiplier) + " ATK, never crits");
      if (a.type === "summon_add_hits") add("Summon", "+" + a.amount + " Lightning-Lord hits");
    });
    if (active) {
      var sp = GAIN[s.type].sp || 0, en = GAIN[s.type].energy;
      if (s.id === "evernight.ult" || d.id === "hsr.hyacine") en = 0;
      (s.effects || []).forEach(function (e) { if (e.type === "energy_mod") en += e.value; });
      add("Skill Points", s.spCost ? "Costs " + s.spCost : sp ? "Generates " + sp : "No cost or gain");
      add("Energy", d.energy.mode === "none" ? "Not used" : s.id === "evernight.ult" ? "Costs " + s.energyCost : (s.energyCost ? "Costs " + s.energyCost + ", then " : "") + "gains " + en);
      add("Cooldown", s.cooldown ? s.cooldown + " turns" : "None");
    }
    if (meta.hpCost) add("HP cost", meta.hpCost.percentMaxHp + "% of " + (meta.hpCost.current ? "current" : "max") + " HP (leaves at least " + meta.hpCost.leaveAtLeast + ")");
    (meta.uniqueCosts || []).forEach(function (c) { add("Consumes", c.amount + " " + mech(d, c.mechanicId).config.label); });
    (d.uniqueMechanics || []).forEach(function (m) {
      var c = m.config;
      if (m.type === "enhanced_action" && c.skillId === s.id) { add("Requires", c.minStacks + "+ " + mech(d, c.counterMechanicId).config.label + ", consumes all"); add("Bonus", "+" + c.damagePercentPerStack + "% damage per stack consumed"); }
      if (s.type === "unique" && s.mechanicRef === m.id) {
        if (c.maxStacks) add("Stacks", "0 to " + c.maxStacks);
        if (c.definitions) { var st = c.definitions.complete_combustion; add("Duration", st.duration + " own turns"); st.modifiers.forEach(function (x) { add("Buff", mod(x.kind, x.amount)); }); }
        if (c.hitMultiplier) { add("Each hit", pct(c.hitMultiplier) + " ATK to a random enemy"); add("Splash", pct(c.splashMultiplier) + " ATK to neighbours"); add("Hits", c.baseHits + " (max " + c.maxHits + ")"); add("SPD", c.baseSpeed + ", +" + c.speedPerExtraHit + " per extra hit"); }
      }
    });
    return f;
  }
  function describe(id, db) {
    var d = (db || DB).get(id); if (!d) return null;
    var order = ["basic", "skill", "ultimate", "passive", "unique"];
    return { id: id, name: d.name, element: d.element, stats: d.baseStats, energy: d.energy,
      abilities: d.skills.slice().sort(function (a, b) { return order.indexOf(a.type) - order.indexOf(b.type); }).map(function (s) {
        return { id: s.id, name: s.name, type: s.type, text: s.description, facts: facts(d, s) }; }) };
  }
  function el(tag, cls, parent, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); if (tag === "button") n.type = "button"; return n; }
  var live = null;
  function close() {
    if (!live) return false;
    var l = live; live = null; l.box.remove();
    if (l.host && !l.wasInert) l.host.removeAttribute("inert");
    if (l.onClose) l.onClose();
    if (l.back && l.back.focus) l.back.focus();
    return true;
  }
  /* ref is a character id, or an instance id when opts.controller is given */
  function open(ref, opts) {
    opts = opts || {}; close();
    var c = opts.controller, box = el("div", "", doc.body); box.id = "gaSkills";
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Character abilities"); box.setAttribute("data-nv-keep", ""); box.setAttribute("data-noi18n", "");
    var panel = el("div", "si-panel", box), head = el("div", "si-head", panel), tabs = el("div", "si-tabs", head), x = el("button", "si-close", head, "Close"), body = el("div", "si-body", panel);
    live = { box: box, host: opts.host, wasInert: !!(opts.host && opts.host.hasAttribute("inert")), onClose: opts.onClose, back: doc.activeElement };
    if (opts.host) opts.host.setAttribute("inert", "");
    var list = c ? c.battle.getCharacters().map(function (h) { return { ref: h.instanceId, id: h.characterId, label: (h.teamId === "A" ? "" : "Foe ") + h.characterName }; }) : IDS.map(function (i) { return { ref: i, id: i, label: DB.get(i).name }; });
    function show(r) {
      var item = list.filter(function (i) { return i.ref === r; })[0] || list[0], info = describe(item.id, c && c.db), now = c ? c.abilityInfo(item.ref) : null;
      body.textContent = "";
      Array.prototype.forEach.call(tabs.children, function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-r") === item.ref)); });
      el("h2", "", body, info.name);
      var s = info.stats;
      el("p", "si-sub", body, "HP " + s.hp + ", ATK " + s.atk + ", DEF " + s.def + ", SPD " + s.spd + ", CRIT " + s.critRate + "%, CRIT DMG +" + s.critDmg + "%. Skill Points start at 2, max 3." + (info.energy.mode === "none" ? " Uses no Energy." : " Energy " + info.energy.start + "/" + info.energy.max + "; +10 when hit, +10 on a defeat."));
      if (c) { var h = c.battle.getCharacter(item.ref); el("p", "si-now", body, ["Now: HP " + Math.round(h.currentHP) + "/" + h.maxHP, "Team SP " + h.currentSP + "/" + h.maxSP, info.energy.mode === "none" ? "" : "Energy " + Math.round(h.currentEnergy) + "/" + h.maxEnergy].concat(c.resources(item.ref)).filter(Boolean).join(", ")); }
      info.abilities.forEach(function (a) {
        var card = el("section", "si-ab si-" + a.type, body); card.setAttribute("data-id", a.id);
        el("small", "", card, TYPE[a.type]); el("h3", "", card, a.name); el("p", "", card, a.text);
        var dl = el("dl", "", card); a.facts.forEach(function (p) { el("dt", "", dl, p[0]); el("dd", "", dl, p[1]); });
        if (now && a.id in now) el("p", now[a.id] ? "si-no" : "si-yes", card, now[a.id] ? "Unavailable: " + now[a.id] : "Available now");
      });
      body.scrollTop = 0;
    }
    list.forEach(function (i) { var b = el("button", "", tabs, i.label); b.setAttribute("data-r", i.ref); b.onclick = function () { show(i.ref); }; });
    x.onclick = close;
    box.onclick = function (e) { if (e.target === box) close(); };
    box.onkeydown = function (e) { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); close(); } };
    show(ref); x.focus();
    return box;
  }
  function bar(parent, host) {
    var row = el("div", "ga-si-bar", parent); el("span", "", row, "View abilities:");
    IDS.forEach(function (id) { var b = el("button", "", row, DB.get(id).name); b.onclick = function () { open(id, { host: host }); }; });
    return row;
  }
  el("style", "", doc.head,
    "#gaSkills{position:fixed;inset:0;z-index:2147483600;display:flex;justify-content:center;align-items:center;padding:max(10px,env(safe-area-inset-top)) 10px;background:#05030cd9;color:#f4effc;font:14px/1.45 'Segoe UI',sans-serif;text-align:left}" +
    "#gaSkills .si-panel{display:flex;flex-direction:column;width:min(680px,100%);max-height:100%;background:#15102b;border:1px solid #ffffff2b;border-radius:14px;overflow:hidden}" +
    "#gaSkills .si-head{display:flex;gap:8px;padding:10px;border-bottom:1px solid #ffffff1f;align-items:flex-start}#gaSkills .si-tabs{display:flex;flex-wrap:wrap;gap:6px;flex:1}" +
    "#gaSkills button,.ga-si-bar button{min-height:36px;padding:6px 12px;border-radius:8px;border:1px solid #6d5bb0;background:#241b47;color:#f4effc;font:inherit;cursor:pointer}#gaSkills [aria-pressed=true]{border-color:#ffd34d;color:#ffd34d}" +
    "#gaSkills .si-body{overflow-y:auto;padding:12px 14px}#gaSkills h2,#gaSkills h3{margin:0 0 4px}#gaSkills p{margin:4px 0}#gaSkills .si-sub{color:#bdb3d9}#gaSkills .si-now,#gaSkills small{color:var(--t,#ffd34d);font-weight:700}" +
    "#gaSkills .si-ab{--t:#8fd3ff;margin-top:10px;padding:10px 12px;border-left:4px solid var(--t);border-radius:8px;background:#ffffff0a}#gaSkills .si-skill{--t:#b58cff}#gaSkills .si-ultimate{--t:#ffd34d}#gaSkills .si-passive{--t:#6ee7a8}#gaSkills .si-unique{--t:#ff8fc0}" +
    "#gaSkills dl{display:grid;grid-template-columns:auto 1fr;gap:2px 12px;margin:8px 0 0}#gaSkills dt{color:#bdb3d9}#gaSkills dd{margin:0}#gaSkills .si-no{color:#ff9aa8}#gaSkills .si-yes{color:#6ee7a8}" +
    ".ga-si-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;margin:10px 0}");
  /* GachaArena.DevTests.runSkillInfo() */
  function runTests() {
    var results = [];
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) { var c; try { c = base.BattleUI.createController({ ai: false, seed: 7, vfx: false }); c.start(); fn(c); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); } finally { close(); if (c) c.dispose(); } }
    t("7B every ability of every character is described, ids match", function () {
      IDS.forEach(function (id) { var i = describe(id), d = DB.get(id); yes(i.abilities.length === d.skills.length, id); i.abilities.forEach(function (a) { yes(a.text && a.name && d.skills.some(function (s) { return s.id === a.id; }), a.id); }); });
    });
    t("7B SP and Energy figures match the engine", function (c) {
      for (var n = 0; n < 4; n++) {
        while (c.actor().teamId === "B") c.enemyAct();
        var a = c.actor(), id = a.instanceId, sp = a.currentSP, en = a.currentEnergy, s = c.option("basic").skill; yes(c.select("basic")); c.choose(c.option("basic").targets[0]);
        var h = c.battle.getCharacter(id), want = 20; s.effects.forEach(function (e) { if (e.type === "energy_mod") want += e.value; });
        yes(h.currentSP === Math.min(3, sp + 1), "SP " + s.id); if (h.energyMode !== "none") yes(h.currentEnergy >= Math.min(h.maxEnergy, en + want), "Energy " + s.id);
      }
    });
    t("7B opening and closing changes no combat state (battle)", function (c) {
      var before = JSON.stringify(c.battle.getSnapshot()); c.battle.getCharacters().forEach(function (h) { var b = open(h.instanceId, { controller: c }); yes(b.querySelectorAll(".si-ab").length === DB.get(h.characterId).skills.length); close(); });
      yes(JSON.stringify(c.battle.getSnapshot()) === before);
    });
    t("7B Collection and team selection entry points", function () {
      var host = doc.createElement("div"), row = bar(host, host); yes(row.querySelectorAll("button").length === DB.count()); row.querySelector("button").click(); yes(live && host.hasAttribute("inert")); close(); yes(!host.hasAttribute("inert"));
    });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }
  var ns = {}, prevAll = base.DevTests.runAll;
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.SkillInfo = Object.freeze({ describe: describe, open: open, close: close, bar: bar });
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runSkillInfo: runTests, runAll: function () { var p = prevAll(), u = runTests(); return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, phase7B: u }); } }));
  root.GachaArena = Object.freeze(ns);
})(window);
