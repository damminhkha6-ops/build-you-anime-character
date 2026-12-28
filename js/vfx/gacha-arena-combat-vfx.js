
/* PHASE 4B — GachaArena.CombatVFX.
   Presentation only. It READS battle log events (the engine stays the single source of truth), turns them into a "scene", and plays the scene on
   an overlay layer. It never calls the engine, never changes combat numbers and never decides what happened.
     Mapper     buildScene(events, resolver)              log events -> scene { groups[] }  (pure, testable)
     Profiles   register(characterId, profile)            per-character visual identity (colors + names of effect recipes)
     Fx         trail / impact / cast / ult / resource / state / summon recipe registries (add recipes here to support new characters)
     Settings   full | reduced | off  (+ prefers-reduced-motion, low-end device hint)
     createStage / createDirector / createPresenter       pooled DOM layer, timed sequencer, and the object BattleUI talks to */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CombatSimulator || base.CombatVFX) return;
  var doc = root.document;
  var ZERO = Object.freeze({ x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 });
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function num(v, d) { return isNum(v) ? v : (d || 0); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function seeded(seed) { var s = (seed >>> 0) || 1; return function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function warn(e) { try { if (root.console && root.console.warn) root.console.warn("[GachaArena.CombatVFX]", e && e.message || e); } catch (x) { /* console unavailable */ } }
  var realClock = { set: function (fn, ms) { return root.setTimeout(fn, ms); }, clear: function (id) { root.clearTimeout(id); } };

  /* ================= settings: effect levels ================= */
  var LEVELS = Object.freeze({
    full: Object.freeze({ id: "full", scale: 1, particles: 1, overlays: true, flash: true, shake: true, rich: true }),
    reduced: Object.freeze({ id: "reduced", scale: 0.6, particles: 0.3, overlays: false, flash: false, shake: false, rich: false }),
    off: Object.freeze({ id: "off", scale: 0, particles: 0, overlays: false, flash: false, shake: false, rich: false })
  });
  var chosen = null, motionForce = null;
  function mediaReduced() {
    if (motionForce !== null) return motionForce;
    try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function lowEnd() { try { var n = root.navigator || {}; return !!((n.deviceMemory && n.deviceMemory <= 2) || (n.hardwareConcurrency && n.hardwareConcurrency <= 2)); } catch (e) { return false; } }
  var Settings = {
    levels: ["full", "reduced", "off"],
    get: function () {
      var s = chosen; if (!s) { try { s = root.localStorage && root.localStorage.getItem("gaFxLevel"); } catch (e) { s = null; } }
      if (!LEVELS[s]) s = lowEnd() ? "reduced" : "full";
      if (s === "full" && mediaReduced()) s = "reduced";            /* the OS accessibility setting always wins over "full" */
      return s;
    },
    set: function (id, persist) { if (!LEVELS[id]) return false; chosen = id; if (persist !== false) { try { if (root.localStorage) root.localStorage.setItem("gaFxLevel", id); } catch (e) { /* storage unavailable */ } } return true; },
    next: function () { var l = Settings.levels, i = l.indexOf(Settings.get()); Settings.set(l[(i + 1) % l.length]); return Settings.get(); },
    level: function () { return LEVELS[Settings.get()]; },
    forceReducedMotion: function (v) { motionForce = v === null || v === undefined ? null : !!v; },   /* test hook; null = follow the browser */
    reset: function () { chosen = null; motionForce = null; }
  };

  /* ================= Mapper: log events -> scene ================= */
  var ACTION_CATS = { basic: 1, skill: 1, ultimate: 1 };
  function labelFromMessage(m) { var r = /(?:gained|lost|spent)\s+\d+\s+(.+?)(?:\s+\(|\s+on\s|\s+—|$)/i.exec(String(m || "")); return r ? r[1] : ""; }
  function buildScene(events, resolver) {
    var ch = resolver && typeof resolver.char === "function" ? resolver.char : function () { return null; };
    var groups = [], cur = null, lastHit = null;
    function open(kind, cat, e) {
      cur = { kind: kind, category: cat, actorId: e.sourceInstanceId || null, actorChar: ch(e.sourceInstanceId || null), skillId: null, skillName: "", enhanced: false, targetIds: [],
              hits: [], heals: [], effects: [], gains: [], states: [], defeats: [], revives: [], hpCosts: [], summoned: [], summonId: null, summonLabel: "", sequence: e.sequenceNumber };
      groups.push(cur); lastHit = null; return cur;
    }
    function need(e) { return cur || open("misc", "misc", e); }
    (events || []).forEach(function (e) {
      if (!e || typeof e.eventType !== "string") return;
      var d = e.data || {}, tid = (e.targetInstanceIds || [])[0] || null, g, T = e.eventType;
      switch (T) {
        case "ACTION_USED":
          g = open("action", ACTION_CATS[d.actionType] ? d.actionType : "skill", e);
          g.skillId = d.skillId || null; g.skillName = d.skillName || ""; g.targetIds = (e.targetInstanceIds || []).slice(); g.enhanced = /enhanced/i.test(String(d.skillId || "")); break;
        case "ENHANCED_ACTION_EMPOWERED": if (cur) cur.enhanced = true; break;
        case "SUMMON_ATTACK":
          g = open("summon", "summon", e); g.summonId = d.summonId || null; g.summonLabel = String(e.message || "").replace(/ attacks .*$/, "") || "Summon"; g.plannedHits = num(d.hits); g.healId = d.healId || null; break;
        case "SUMMON_RESET": case "TURN_STARTED": case "TURN_SKIPPED": case "MATCH_STARTED": case "MATCH_FINISHED": cur = null; lastHit = null; break;
        case "DAMAGE_DEALT":
          g = d.dot ? (cur && cur.kind === "tick" ? cur : open("tick", "tick", e)) : need(e);
          lastHit = { targetId: tid, sourceId: e.sourceInstanceId || null, damage: num(d.damage), hpDamage: num(d.hpDamage), shieldAbsorbed: num(d.shieldAbsorbed), shieldAfter: null, isCrit: !!d.isCrit, superBreak: !!d.superBreak,
                      hpBefore: isNum(d.hpBefore) ? d.hpBefore : null, hpAfter: isNum(d.hpAfter) ? d.hpAfter : null, dot: !!d.dot, effectId: String(d.effectId || ""), immune: !!d.immune, label: String(d.label || ""),
                      splash: /^splash/.test(String(d.label || "")), defeated: false, summonId: d.summonId || null };
          g.hits.push(lastHit); break;
        case "CRITICAL_HIT": if (lastHit && lastHit.targetId === tid) lastHit.isCrit = true; break;
        case "SHIELD_ABSORBED": if (lastHit && lastHit.targetId === tid) { lastHit.shieldAfter = num(d.shieldAfter); lastHit.shieldAbsorbed = num(d.absorbed); } break;
        case "CHARACTER_DEFEATED": g = need(e); if (lastHit && lastHit.targetId === tid) lastHit.defeated = true; g.defeats.push({ targetId: tid, viaHit: !!(lastHit && lastHit.targetId === tid) }); break;
        case "CHARACTER_REVIVED": need(e).revives.push({ targetId: tid, hp: num(d.hp) }); break;
        case "CHARACTER_HEALED": need(e).heals.push({ targetId: tid, healed: num(d.healed), overheal: num(d.overheal), hpAfter: isNum(d.hpAfter) ? d.hpAfter : null }); break;
        case "BUFF_APPLIED": case "DEBUFF_APPLIED":
          need(e).effects.push({ targetId: tid, positive: T === "BUFF_APPLIED", effectId: String(d.effectId || ""), kind: String(d.kind || ""), amount: d.amount, stackCount: num(d.stackCount, 1), action: d.action || "applied", shield: d.kind === "shield" }); break;
        case "EFFECT_BLOCKED": need(e).effects.push({ targetId: tid, blocked: true, positive: false, effectId: String(d.effectId || ""), kind: String(d.kind || ""), amount: null, stackCount: 1, action: "blocked", shield: false }); break;
        case "RESOURCE_GAINED": case "RESOURCE_DRAINED": need(e).gains.push({ targetId: tid, unique: false, resource: d.resource === "sp" ? "sp" : "energy", amount: num(d.amount), label: "", mechanicId: null }); break;
        case "UNIQUE_RESOURCE_GAINED": case "UNIQUE_RESOURCE_SPENT":
          need(e).gains.push({ targetId: tid, unique: true, resource: d.resource || d.mechanicId || "", mechanicId: d.mechanicId || null, amount: num(d.amount), label: labelFromMessage(e.message), max: isNum(d.max) ? d.max : null, after: isNum(d.after) ? d.after : null,
                               full: isNum(d.max) && isNum(d.after) && d.after >= d.max && num(d.amount) > 0, reason: d.reason || null }); break;
        case "HP_CONSUMED": need(e).hpCosts.push({ targetId: tid, amount: num(d.amount), after: isNum(d.after) ? d.after : null }); break;
        case "STATE_ENTERED": case "STATE_EXITED": need(e).states.push({ targetId: tid, state: String(d.state || ""), entered: T === "STATE_ENTERED", reason: d.reason || null }); break;
        case "SUMMON_CREATED": need(e).summoned.push({ ownerId: e.sourceInstanceId || null, summonId: d.summonId || null, label: String(e.message || "").replace(/ was summoned.*$/, "") }); break;
        case "SUMMON_HIT_COUNT_CHANGED": g = need(e); g.gains.push({ targetId: e.sourceInstanceId || null, unique: true, resource: "summon_hits", mechanicId: "summon_hits", amount: num(d.after) - num(d.before), label: "Lightning hits", max: null, after: num(d.after), full: false }); break;
        default: break;
      }
    });
    /* The engine logs some effects of an action (state changes, HP cost, self buffs) just BEFORE its ACTION_USED line: fold such a group into the action that follows. */
    var merged = [];
    groups.forEach(function (g) {
      var prev = merged[merged.length - 1];
      if (g.kind === "action" && prev && prev.kind === "misc" && !prev.hits.length) {
        ["heals", "effects", "gains", "states", "defeats", "revives", "hpCosts", "summoned"].forEach(function (k) { g[k] = prev[k].concat(g[k]); });
        merged.pop();
      }
      merged.push(g);
    });
    groups = merged;
    var scene = { groups: [], hitCount: 0, ultimate: false, summon: false, defeats: [], multiTarget: false };
    groups.forEach(function (g) {
      var any = g.hits.length || g.heals.length || g.effects.length || g.gains.length || g.states.length || g.defeats.length || g.revives.length || g.hpCosts.length || g.summoned.length;
      if (g.kind === "action" || any) {
        if (g.kind === "action" && !g.actorChar && g.actorId) g.actorChar = ch(g.actorId);
        scene.groups.push(g); scene.hitCount += g.hits.length;
        if (g.category === "ultimate") scene.ultimate = true; if (g.kind === "summon") scene.summon = true;
        g.defeats.forEach(function (x) { scene.defeats.push(x.targetId); });
        var seen = {}, n = 0; g.hits.forEach(function (h) { if (!seen[h.targetId]) { seen[h.targetId] = 1; n++; } }); g.distinctTargets = n; if (n > 1) scene.multiTarget = true;
      }
    });
    scene.empty = scene.groups.length === 0;
    return scene;
  }

  /* ================= Profiles: per-character visual identity ================= */
  var Profiles = (function () {
    var map = Object.create(null);
    var generic = { id: "generic", label: "Generic", colors: { main: "#ffd34d", sub: "#9fe8ff", core: "#ffffff", dark: "#120a24" },
                    cast: "generic", trail: "generic", impact: "generic", ult: { bg: "generic", release: "generic" }, resources: {}, states: {}, summon: "generic", particle: ["dia", "sq"] };
    return {
      register: function (characterId, p) { if (!characterId || !p || !p.colors) return false; map[characterId] = Object.assign({}, generic, p, { id: characterId }); return true; },
      get: function (characterId) { return (characterId && map[characterId]) || generic; },
      has: function (characterId) { return !!map[characterId]; },
      ids: function () { return Object.keys(map); }
    };
  })();

  /* ================= Fx recipes ================= */
  var Fx = { trail: {}, impact: {}, cast: {}, ult: {}, resource: {}, state: {}, summon: {} };
  function ring(E, x, y, c, size, dur, extra) { E.s.spawn("fx-ring" + (extra ? " " + extra : ""), x, y, { dur: E.d(dur || 520), vars: { "--c": c, "--s": size + "px" } }); }
  function flash(E, x, y, c, size, dur) { if (E.L.flash) E.s.spawn("fx-flash", x, y, { dur: E.d(dur || 380), vars: { "--c": c, "--s": size + "px" } }); }
  function burst(E, x, y, n, o) {
    n = Math.round(n * E.L.particles); var cols = o.colors || ["#fff"], shape = o.shape || "";
    for (var i = 0; i < n; i++) {
      var a = o.angle != null ? o.angle + (E.rnd() - 0.5) * (o.spread || 1) : (i / n) * 6.2832 + E.rnd() * 0.6, dist = (o.dist || 60) * (0.55 + E.rnd() * 0.7), dur = (o.dur || 520) * (0.8 + E.rnd() * 0.4);
      var rot = shape === "shard" ? a * 57.2958 + 90 : Math.round(E.rnd() * 360);
      E.s.spawn("fx-p " + shape + (o.up ? " up" : ""), x, y, { dur: E.d(dur), vars: { "--dx": Math.round(Math.cos(a) * dist) + "px", "--dy": Math.round(Math.sin(a) * dist) + "px", "--c": cols[i % cols.length], "--sz": Math.round((o.size || 6) * (0.7 + E.rnd() * 0.6)) + "px", "--r": Math.round(rot) + "deg" } });
    }
  }
  function slash(E, x, y, rot, len, th, c, c2, dur) { E.s.spawn("fx-slash", x, y, { dur: E.d(dur || 340), vars: { "--rot": Math.round(rot) + "deg", "--len": Math.round(len) + "px", "--th": th + "px", "--c": c, "--c2": c2 || "#fff" } }); }
  function beam(E, p, q, th, c, c2, dur) { var dx = q.cx - p.cx, dy = q.cy - p.cy; E.s.spawn("fx-beam", p.cx, p.cy, { dur: E.d(dur || 380), vars: { "--len": Math.round(Math.hypot(dx, dy)) + "px", "--rot": Math.atan2(dy, dx).toFixed(3) + "rad", "--th": th + "px", "--c": c, "--c2": c2 || "#fff" } }); }
  function boltPts(E, x0, y0, x1, y1, segs, jit) {
    var pts = [], nx = -(y1 - y0), ny = x1 - x0, nl = Math.hypot(nx, ny) || 1;
    for (var i = 0; i <= segs; i++) { var k = i / segs, px = x0 + (x1 - x0) * k, py = y0 + (y1 - y0) * k; if (i > 0 && i < segs) { var off = (E.rnd() - 0.5) * 2 * jit; px += nx / nl * off; py += ny / nl * off; } pts.push(Math.round(px) + "," + Math.round(py)); }
    return pts.join(" ");
  }
  function bolt(E, x0, y0, x1, y1, c, c2, w, dur, jit) {
    var pts = boltPts(E, x0, y0, x1, y1, 7, jit || 14);
    E.s.spawn("fx-bolt", 0, 0, { dur: E.d(dur || 380), vars: { "--c": c, "--c2": c2 || c }, html: '<svg width="1" height="1"><polyline class="g" points="' + pts + '" stroke-width="' + w * 3 + '"/><polyline points="' + pts + '" stroke-width="' + w + '"/></svg>' });
  }
  var CIRCLE = (function () {
    var s = '<svg viewBox="-50 -50 100 100"><circle r="46"/><circle r="36" class="d"/><circle r="22"/>', i;
    for (i = 0; i < 12; i++) { var a = i * Math.PI / 6; s += '<line x1="' + (Math.cos(a) * 40).toFixed(1) + '" y1="' + (Math.sin(a) * 40).toFixed(1) + '" x2="' + (Math.cos(a) * 46).toFixed(1) + '" y2="' + (Math.sin(a) * 46).toFixed(1) + '"/>'; }
    return s + '<path d="M0-22 L5 0 L0 22 L-5 0Z"/><path d="M-22 0 L0 5 L22 0 L0 -5Z"/></svg>';
  })();
  var HEXAGON = '<svg viewBox="-50 -50 100 100"><polygon points="0,-46 40,-23 40,23 0,46 -40,23 -40,-23"/><polygon points="0,-30 26,-15 26,15 0,30 -26,15 -26,-15" class="d"/></svg>';
  function circle(E, x, y, c, size, dur, rot, html) { E.s.spawn("fx-circle", x, y, { dur: E.d(dur || 700), vars: { "--c": c, "--s": size + "px", "--rot": (rot == null ? 140 : rot) + "deg" }, html: html || CIRCLE }); }
  function pillar(E, x, y, c, w, h, dur) { E.s.spawn("fx-pillar", x, y, { dur: E.d(dur || 420), vars: { "--c": c, "--w": w + "px", "--h": h + "px" } }); }
  function banner(E, x, y, text, c, dur) { E.s.spawn("fx-banner", x, y, { dur: E.d(dur || 1100), vars: { "--c": c }, text: text }); }
  function flow(E, p, q, c, c2, w, dur, bend) {
    var dx = q.cx - p.cx, dy = q.cy - p.cy, nx = -dy, ny = dx, nl = Math.hypot(nx, ny) || 1, k = (bend || 0.28) * Math.hypot(dx, dy);
    var c1x = p.cx + dx * 0.25 + nx / nl * k, c1y = p.cy + dy * 0.25 + ny / nl * k, c2x = p.cx + dx * 0.7 - nx / nl * k, c2y = p.cy + dy * 0.7 - ny / nl * k;
    var d = "M" + Math.round(p.cx) + " " + Math.round(p.cy) + " C" + Math.round(c1x) + " " + Math.round(c1y) + " " + Math.round(c2x) + " " + Math.round(c2y) + " " + Math.round(q.cx) + " " + Math.round(q.cy);
    E.s.spawn("fx-flow", 0, 0, { dur: E.d(dur || 520), html: '<svg width="1" height="1"><path d="' + d + '" pathLength="1" stroke="' + c2 + '" stroke-width="' + w * 2.4 + '" opacity=".35"/><path d="' + d + '" pathLength="1" stroke="' + c + '" stroke-width="' + w + '"/></svg>' });
    if (E.L.rich) E.s.spawn("fx-dhead", 0, 0, { dur: E.d(dur || 520), style: "offset-path:path('" + d + "')", html: '<svg viewBox="0 0 38 24"><path d="M2 12 C10 3 22 3 29 8 L37 12 L29 16 C22 21 10 21 2 12Z" fill="' + c + '"/><path d="M14 6 L20 0 L22 7Z M14 18 L20 24 L22 17Z" fill="' + c2 + '"/><circle cx="27" cy="11" r="1.6" fill="#0b2330"/></svg>' });
  }
  function arrows(E, x, y, up, c) { for (var i = 0; i < 3; i++) E.s.spawn("fx-arrow" + (up ? "" : " dn"), x + (i - 1) * 16, y + 10, { dur: E.d(620 + i * 90), vars: { "--c": c } }); }
  Fx.ring = ring; Fx.burst = burst; Fx.slash = slash; Fx.beam = beam; Fx.bolt = bolt; Fx.circle = circle; Fx.flow = flow; Fx.banner = banner;

  /* ---- generic recipes (fallback for any character without its own profile) ---- */
  Fx.cast.generic = function (E, P, a, o) { ring(E, a.cx, a.cy, P.colors.main, 90, 360, "in"); if (o.enh || o.cat === "skill") burst(E, a.cx, a.cy, 6, { colors: [P.colors.main, P.colors.core], dist: 40, shape: "dia" }); };
  Fx.trail.generic = function (E, P, a, t, o) { beam(E, a, t, o.cat === "basic" ? 5 : 9, P.colors.main, P.colors.core, 300); };
  Fx.impact.generic = function (E, P, t, o) { ring(E, t.cx, t.cy, P.colors.main, o.big ? 130 : 84, 420); flash(E, t.cx, t.cy, P.colors.core, 100, 320); burst(E, t.cx, t.cy, o.big ? 12 : 7, { colors: [P.colors.main, P.colors.sub, P.colors.core], dist: 56, shape: "dia" }); };
  Fx.ult.generic = function (E, P, a, ts) { ts.forEach(function (t, i) { E.later(E.d(i * 70), function () { beam(E, a, t, 16, P.colors.main, P.colors.core, 420); }); }); };
  Fx.resource.generic = function (E, P, t, g) { burst(E, t.cx, t.cy + 6, 6, { colors: [P.colors.main, P.colors.core], dist: 38, shape: "orb", up: true, angle: -1.57, spread: 1.4, size: 5 }); };
  Fx.state.generic = function (E, P, t, s) { ring(E, t.cx, t.cy, P.colors.main, 120, 520); burst(E, t.cx, t.cy, 8, { colors: [P.colors.main, P.colors.core], dist: 50, shape: "dia", up: true, angle: -1.57, spread: 2 }); };
  Fx.summon.generic = function (E, P, owner, label) {
    var x = owner.cx, y = Math.max(34, owner.y - 46);
    E.s.spawn("fx-summon", x, y, { dur: E.d(1000), vars: { "--c": P.colors.main }, html: '<svg viewBox="0 0 84 104"><circle cx="42" cy="46" r="26" fill="' + P.colors.main + '" opacity=".35"/><circle cx="42" cy="46" r="13" fill="' + P.colors.core + '"/></svg><b>' + label + "</b>" });
    ring(E, x, y, P.colors.main, 110, 480); return { x: x, y: y, cx: x, cy: y };
  };

  /* ---- Acheron Skill / Ultimate: layered sword cuts in one SVG node ---- */
  function gq() { var t = root.document && root.document.documentElement.getAttribute("data-gfx"); return t === "low" ? 0.45 : t === "medium" ? 0.7 : 1; }
  var achN = 0;
  function achSeq(E, ult, a, ts) {
    var W = E.W, H = E.H, rich = E.L.rich, m = W < 620 ? 0.62 : 1, k = E.d(1000) / 1000, id = "ach" + (++achN), defs = "", out = "";
    var t = ts[0] || { cx: W / 2, cy: H / 2, w: 80, h: 80 };
    function n(v) { return Math.round(v * 10) / 10; }
    function an(name, at, dur, ease) { return ' style="animation:' + name + " " + Math.round(dur * k) + "ms " + (ease || "linear") + " " + Math.round(at * k) + 'ms both"'; }
    function path(d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '"' + (extra || "") + "/>"; }
    function line(d, c, w, extra) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + n(w) + '" stroke-linecap="round"' + (extra || "") + "/>"; }
    function reach(p) {   /* time fraction at which cubic-bezier(.45,0,.25,1) reaches progress p */
      var lo = 0, hi = 1, u, i; for (i = 0; i < 18; i++) { u = (lo + hi) / 2; if (3 * u * u * (1 - u) + u * u * u < p) lo = u; else hi = u; }
      return 3 * (1 - u) * (1 - u) * u * 0.45 + 3 * (1 - u) * u * u * 0.25 + u * u * u;
    }
    /* layered sword cut: asymmetric profile, heaviest near the target end, drawn through a mask */
    function blade(x0, y0, x1, y1, bend, w, at, hold, sweep) {
      var dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
      var cx = (x0 + x1) / 2 + nx * bend, cy = (y0 + y1) / 2 + ny * bend, gid = id + "b" + defs.length, total = sweep + hold + 300, i;
      function pt(u, f) {
        var o = Math.pow(Math.sin(Math.PI * Math.pow(u, 1.45)), 0.85) * w * f, v = 1 - u;
        return [v * v * x0 + 2 * u * v * cx + u * u * x1 + nx * o, v * v * y0 + 2 * u * v * cy + u * u * y1 + ny * o];
      }
      function xy(p) { return n(p[0]) + " " + n(p[1]); }
      function run(f, u0, u1) { var A = [], j; for (j = 0; j <= 14; j++) A.push(xy(pt(u0 + (u1 - u0) * j / 14, f))); return "M" + A.join("L"); }
      function shape(up, down, jag) {
        var A = [], B = [], j, N = rich ? 30 : 16;
        for (j = 0; j <= N; j++) { A.push(xy(pt(j / N, up))); B.unshift(xy(pt(j / N, -down * (j % 2 ? 1 + E.rnd() * jag : 1 - E.rnd() * jag * 0.4)))); }
        return "M" + A.join("L") + "L" + B.join("L") + "Z";
      }
      function layer(body, extra, kind) { return "<g" + an(kind || "achBody", at, total + (extra || 0), "ease-in-out") + ">" + body + "</g>"; }
      var mid = run(0, 0, 1), body = path(shape(0.85, 1.9, 1.2), "#0b0003") + path(shape(0.7, 1.4, 0.7), "#4a000d") + path(shape(0.55, 1, 0.6), "url(#" + gid + ")");
      if (rich) {
        for (i = 0; i < 4; i++) body += line(run(-0.18 - i * 0.2, 0.08 + i * 0.07, 0.94 - i * 0.03), i % 2 ? "#ff3b50" : "#6d0012", 1.1 + (i % 2 ? 0 : w * 0.06));
        for (i = 0; i < 3; i++) { var u = 0.24 + i * 0.2; body += path(run(-0.42 - i * 0.14, u - 0.12, u + 0.14) + "L" + run(-0.62 - i * 0.14, u + 0.14, u - 0.12).slice(1) + "Z", "#0b0003"); }
      }
      defs += '<linearGradient id="' + gid + '" gradientUnits="userSpaceOnUse" x1="' + n(x0) + '" y1="' + n(y0) + '" x2="' + n(x1) + '" y2="' + n(y1) + '"><stop stop-color="#55000f"/><stop offset=".55" stop-color="#b8001d"/><stop offset=".85" stop-color="#ff1f3d"/><stop offset="1" stop-color="#ff8a95"/></linearGradient>';
      defs += '<mask id="' + gid + 'm" maskUnits="userSpaceOnUse" x="' + -W + '" y="' + -H + '" width="' + W * 3 + '" height="' + H * 3 + '">' + line(mid, "#fff", w * 7 + 16, ' pathLength="1" stroke-dasharray="1 2"' + an("achDraw", at, sweep, "cubic-bezier(.45,0,.25,1)")) + "</mask>";
      var g = layer(line(mid, "#ff1f3d", w * 2.6, ' opacity=".16"'), -120) + layer(body, 180, "achInk") + layer(path(shape(0.55, 0.22, 0.4), "#ff1f3d"), 0) + layer(path(shape(0.57, -0.3, 0), "#fff"), 80, "achEdge");
      if (rich) g += layer(line(run(1.15, 0.06, 0.9), "#fff", 0.9) + line(run(1.6, 0.2, 0.98), "#ff2b47", 1.4) + line(run(-2.3, 0.12, 0.8), "#e3102f", 1), 300, "achInk");
      out += '<g mask="url(#' + gid + 'm)">' + g + "</g>";
      out += "<g" + an("achEcho", at + sweep + hold * 0.6, 600, "ease-in-out") + ">" + line(mid, "#9c0019", w * 0.3, ' stroke-dasharray="' + n(w * 3) + " " + n(w) + '"') + line(run(0.5, 0.1, 0.95), "#ffd0d5", 0.8) + "</g>";
      for (i = 0; i < (rich ? Math.round(9 * m * gq()) : 0); i++) { var q = 0.15 + E.rnd() * 0.75; shard(pt(q, -1.5), ux, uy, 5 + w * 0.45, -nx * (20 + E.rnd() * 40) + ux * 25, -ny * (20 + E.rnd() * 40) + uy * 25, at + sweep + i * 35, i % 3 ? "#e3102f" : "#0b0003", "achPetal"); }
    }
    function shard(p, ux, uy, l, mx, my, at, c, anim) {
      out += '<g transform="translate(' + n(p[0]) + " " + n(p[1]) + ')"><g style="--x:' + n(mx) + "px;--y:" + n(my) + "px;animation:" + anim + " " + Math.round(650 * k) + "ms ease-in-out " + Math.round(at * k) + 'ms both">' + path("M" + n(ux * l) + " " + n(uy * l) + "L" + n(-uy * l * 0.18) + " " + n(ux * l * 0.18) + "L" + n(-ux * l * 0.6) + " " + n(-uy * l * 0.6) + "Z", c) + "</g></g>";
    }
    /* spider lily: recurved petals plus long curled stamens */
    function lily(x, y, r, at) {
      var g = "", i;
      for (i = 0; i < 7; i++) g += '<g transform="rotate(' + n(i * 51.4 + E.rnd() * 16) + ')">' + path("M0 0C" + n(r * 0.4) + " " + n(-r * 0.3) + " " + n(r) + " " + n(-r * 0.3) + " " + n(r * 0.75) + " " + n(r * 0.22) + "C" + n(r * 0.8) + " " + n(-r * 0.1) + " " + n(r * 0.4) + " " + n(-r * 0.1) + " 0 0Z", i % 2 ? "#e3102f" : "#a80019") + line("M0 0Q" + n(r * 1.1) + " " + n(-r * 0.2) + " " + n(r * 1.45) + " " + n(-r * 0.75), "#ff5a6e", 0.8) + "</g>";
      out += '<g transform="translate(' + n(x) + " " + n(y) + ')"><g style="animation:achBloom ' + Math.round(1900 * k) + "ms ease-out " + Math.round(at * k) + 'ms both">' + g + "</g></g>";
    }
    /* crackle that follows a curved trail */
    function crawl(x0, y0, x1, y1, at) { var mx = (x0 + x1) / 2, my = (y0 + y1) / 2; bolt(x0, y0, mx + 9, my - 12, at); bolt(mx + 9, my - 12, x1, y1, at + 70); }
    function bolt(x0, y0, x1, y1, at) {
      var d = "M" + n(x0) + " " + n(y0), i, j;
      for (i = 1; i < 6; i++) { j = (E.rnd() - 0.5) * 26 * m; d += "L" + n(x0 + (x1 - x0) * i / 6 + j) + " " + n(y0 + (y1 - y0) * i / 6 - j); if (i === 3) d += "l" + n(j + 14) + " " + n(-18 * m) + "l8 -4M" + n(x0 + (x1 - x0) / 2 + j) + " " + n(y0 + (y1 - y0) / 2 - j); }
      d += "L" + n(x1) + " " + n(y1);
      var trav = ' pathLength="1" stroke-dasharray="1 2"' + an("achDraw", at, 150, "ease-out");
      out += "<g" + an("achEdge", at, 420, "ease-out") + ">" + line(d, "#e3102f", 3.6, ' opacity=".7"' + trav) + line(d, "#fff", 1.1, trav) + "</g>";
    }
    /* spider-lily petals: recurved slivers drifting along the cut direction */
    function petals(x, y, count, spread, dx, dy, at) {
      for (var i = 0; i < Math.round(count * m * gq()); i++) {
        var px = x + (E.rnd() - 0.5) * spread, py = y + (E.rnd() - 0.5) * spread * 0.6, r = n(E.rnd() * 360);
        out += '<g transform="translate(' + n(px) + " " + n(py) + ')"><g style="--x:' + n(dx * (0.5 + E.rnd())) + "px;--y:" + n(dy * (0.5 + E.rnd())) + "px;animation:achPetal " + Math.round(1100 * k) + "ms ease-out " + Math.round((at + i * 45) * k) + 'ms both">' + path("M0 0C6 -9 17 -8 19 2C13 -3 7 -2 0 0Z", i % 3 ? "#e3102f" : "#ff5a6e", ' transform="rotate(' + r + ')"') + "</g></g>";
      }
    }
    /* contact: white-hot point, jagged corona, streaks along the cut */
    function impact(x, y, ang, r, at) {
      var d = "", i, q, l, deg = n(ang * 57.2958);
      for (i = 0; i < 14; i++) { q = i / 14 * 6.283; l = i % 2 ? r * 0.22 : r * (0.6 + E.rnd() * 0.5); d += (i ? "L" : "M") + n(Math.cos(q) * l * 1.9) + " " + n(Math.sin(q) * l * 0.55); }
      var g = path(d + "Z", "#d9001f") + path("M" + n(-r * 1.5) + " 0Q0 " + n(-r * 0.34) + " " + n(r * 1.5) + " 0Q0 " + n(r * 0.34) + " " + n(-r * 1.5) + " 0Z", "#fff");
      for (i = 0; i < 6; i++) { var y0 = (i - 2.5) * r * 0.16; l = r * (1.6 + E.rnd() * 1.6); g += line("M" + n(r * 0.4) + " " + n(y0) + "L" + n(l) + " " + n(y0 * 2.4), i % 3 ? "#ff2b47" : "#ffd9de", 1.4); }
      var wave = line("M0 " + n(-r * 1.3) + "Q" + n(r * 0.8) + " 0 0 " + n(r * 1.3), "#ff5a6e", 2);
      out += '<g transform="translate(' + n(x) + " " + n(y) + ") rotate(" + deg + ')"><g' + an("achHit", at, 380, "cubic-bezier(.1,.7,.3,1)") + ">" + g + '</g><g style="--x:' + n(r * 1.6) + "px;--y:0px;animation:achWave " + Math.round(340 * k) + "ms ease-out " + Math.round(at * k) + 'ms both">' + wave + "</g></g>";
    }
    var life, i, q;
    if (!ult) {
      var vx = t.cx - a.cx, vy = t.cy - a.cy, D = Math.hypot(vx, vy) || 1, ux = vx / D, uy = vy / D, dir = vx >= 0 ? 1 : -1;
      var R = Math.max(70, t.w, t.h) * (m < 1 ? 0.85 : 1), half = Math.max(R * 1.2, Math.min(D * 0.65, R * 2.4)), bend = -dir * R * 0.5;
      var sx = -uy * bend / 2, sy = ux * bend / 2, x0 = t.cx - ux * half - sx, y0 = t.cy - uy * half - sy, x1 = t.cx + ux * half - sx, y1 = t.cy + uy * half - sy;
      var ang = Math.atan2(vy, vx);
      life = rich ? 1300 : 600;
      var hit = rich ? 560 : 150, go = hit - 200 * reach(0.5);
      if (rich) {
        defs += '<radialGradient id="' + id + 's"><stop offset=".25" stop-color="#050002" stop-opacity=".65"/><stop offset="1" stop-color="#050002" stop-opacity="0"/></radialGradient>';
        out += "<g" + an("achLife", 0, 1150) + ">";
        [[t.cx, t.cy], [a.cx, a.cy]].forEach(function (p) { out += '<ellipse cx="' + n(p[0]) + '" cy="' + n(p[1]) + '" rx="' + n(R * 1.7) + '" ry="' + n(R * 1.3) + '" fill="url(#' + id + 's)"/>'; });
        out += "</g><g" + an("achVeil", 0, 620) + ">";
        out += path("M" + n(a.cx - R * 0.7) + " " + n(a.cy + R * 0.3) + "Q" + n(a.cx) + " " + n(a.cy - R * 1.1) + " " + n(a.cx + R * 0.7) + " " + n(a.cy + R * 0.3) + "Q" + n(a.cx) + " " + n(a.cy - R * 0.85) + " " + n(a.cx - R * 0.7) + " " + n(a.cy + R * 0.3) + "Z", "#c4001f");
        for (i = 0; i < 6; i++) { q = i * 1.05 + 0.4; out += line("M" + n(x0 + Math.cos(q) * R * 0.9) + " " + n(y0 + Math.sin(q) * R * 0.9) + "Q" + n(x0 + Math.cos(q + 1) * R * 0.6) + " " + n(y0 + Math.sin(q + 1) * R * 0.6) + " " + n(x0) + " " + n(y0), i % 3 ? "#e3102f" : "#0b0003", i % 3 ? 1.1 : 3, ' pathLength="1" stroke-dasharray="1 2"' + an("achDraw", 60 + i * 35, 340, "ease-in")); }
        for (i = 0; i < 4; i++) shard([x0, y0], -ux, -uy, 7, -ux * 30 + (E.rnd() - 0.5) * 30, -uy * 30 + (E.rnd() - 0.5) * 30, 200 + i * 40, "#fff", "achPetal");
        out += line("M" + n(x0) + " " + n(y0) + "L" + n(x0 + ux * R) + " " + n(y0 + uy * R), "#fff", 1.6, an("achIn", 200, 240)) + "</g>";
      }
      blade(x0, y0, x1, y1, bend, R * 0.2, go, 280, 200);
      if (!rich) { impact(t.cx, t.cy, ang, R * 0.34, hit); petals(t.cx, t.cy, 3, R * 0.6, ux * 40, -10, hit); }
      if (rich) {
        blade(x0 - uy * R * 0.3, y0 + ux * R * 0.3, x1 - uy * R * 0.1, y1 + ux * R * 0.1, bend * 1.5, R * 0.055, go + 90, 160, 190);
        impact(t.cx, t.cy, ang, R * 0.4, hit);
        bolt(t.cx, t.cy, t.cx + uy * R, t.cy - ux * R, hit + 20); bolt(t.cx, t.cy, t.cx - uy * R * 0.8, t.cy + ux * R * 0.8, hit + 70); crawl(x0, y0, t.cx, t.cy, hit + 160);
        petals(t.cx, t.cy, 8, R, ux * 80, uy * 80 - 10, hit + 30);
        for (i = 0; i < 5; i++) { var h = (i - 2) * R * 0.18; out += "<g" + an("achEcho", 780 + i * 45, 420) + ">" + line("M" + n(t.cx - uy * h + ux * i * 9) + " " + n(t.cy + ux * h + uy * i * 9) + "l" + n(ux * R * 0.7) + " " + n(uy * R * 0.7), "#e3102f", 1) + "</g>"; }
      }
    } else if (!rich) {
      life = 900; blade(-W * 0.05, H * 0.2, W * 1.05, H * 0.8, -H * 0.1, 13 * m, 0, 300, 180); blade(W * 1.05, H * 0.22, -W * 0.05, H * 0.76, H * 0.16, 10 * m, 110, 260, 180); blade(-W * 0.1, H * 0.66, W * 1.1, H * 0.34, H * 0.1, 26 * m, 240, 300, 200); impact(W / 2, H / 2, -0.3, 40 * m, 340);
    } else {
      life = 6200;
      var cx = W / 2, cy = H / 2, S = Math.min(W, H), w = Math.max(16, S * 0.045), er = S * 0.3;
      var ring = function (r, jag) { var A = [], j, rr; for (j = 0; j < 48; j++) { rr = r * (1 + (E.rnd() - 0.5) * jag); A.push(n(cx + Math.cos(j / 7.64) * rr) + " " + n(cy + Math.sin(j / 7.64) * rr)); } return "M" + A.join("L") + "Z"; };
      defs += '<radialGradient id="' + id + 'v"><stop offset=".3" stop-color="#000" stop-opacity=".15"/><stop offset="1" stop-color="#000" stop-opacity=".85"/></radialGradient><radialGradient id="' + id + 'r"><stop stop-color="#ff1030" stop-opacity=".5"/><stop offset="1" stop-color="#ff1030" stop-opacity="0"/></radialGradient>';
      /* A: monochrome domain */
      out += "<g" + an("achVeil", 0, life) + '><rect width="' + W + '" height="' + H + '" fill="url(#' + id + 'v)"/>';
      out += path(ring(er * 1.07, 0.09), "#e9e4e6", ' opacity=".28"') + path(ring(er, 0.03), "#060406", ' opacity=".82"') + line(ring(er * 1.01, 0.04), "#fff", 1.4, ' opacity=".7"');
      for (i = 0; i < 5; i++) out += line("M" + n(cx - er * 0.8) + " " + n(cy + (i - 2) * er * 0.28) + "q" + n(er * 0.8) + " " + n((i % 2 ? -1 : 1) * er * 0.35) + " " + n(er * 1.6) + " 0", "#777075", 1 + i % 3, ' opacity=".25" pathLength="1" stroke-dasharray=".4 .15"' + an("achThread", i * 200, 3000));
      out += "</g>";
      for (i = 0; i < 8; i++) out += line("M" + (i % 2 ? W : 0) + " " + n(H * i / 7) + "Q" + n(cx) + " " + n(H * i / 7) + " " + n(cx) + " " + n(cy), "#c4001f", 1.1, ' pathLength="1" stroke-dasharray="1 2"' + an("achThread", i * 45, 900));
      petals(cx, cy, 10, W * 0.9, 25, 70, 100);
      /* B: descending cut, upper left to lower right */
      var at1 = 1200 - 300 * reach(0.8);
      blade(-W * 0.04, H * 0.14, W * 1.02, H * 0.84, -H * 0.1, w, at1, 2350, 300);
      impact(W * 0.82, H * 0.7, Math.atan2(H * 0.7, W), 34 * m, 1200); petals(W * 0.8, H * 0.69, 6, 50, 90, 60, 1220); lily(W * 0.13, H * 0.8, 34 * m, 950);
      /* C: tighter counter-curve from the opposite side */
      blade(W * 1.03, H * 0.2, -W * 0.02, H * 0.76, H * 0.2, w * 0.68, 1800 - 240 * reach(0.5), 1550, 240);
      impact(cx, cy, 2.6, 46 * m, 1800); crawl(0, H * 0.18, cx, cy, 1850); crawl(W, H * 0.22, cx, cy, 1930); petals(cx, cy, 9, 60, -110, 60, 1820); lily(cx, cy, 40 * m, 1810);
      for (i = 0; i < Math.round(8 * m); i++) { q = E.rnd() * 6.28; shard([cx, cy], Math.cos(q), Math.sin(q), 14, Math.cos(q) * 90, Math.sin(q) * 90, 1800 + i * 12, "#0b0003", "achPetal"); }
      /* D: heavy sweep, two overlapping bodies */
      out += "<g" + an("achLife", 2620, 420) + '><rect width="' + W + '" height="' + H + '" fill="#000" opacity=".45"/></g>';
      blade(-W * 0.18, H * 0.66, W * 1.2, H * 0.34, H * 0.14, w * 2.1, 2650 - 280 * reach(0.5), 700, 280);
      blade(-W * 0.1, H * 0.7, W * 1.14, H * 0.38, H * 0.1, w * 0.8, 2700 - 280 * reach(0.5), 620, 280);
      impact(cx, H * 0.57, -0.2, 62 * m, 2650);
      /* E: compression */
      var f0 = -W * 0.1, g0 = H * 0.82, f1 = W * 1.1, g1 = H * 0.18, ang2 = Math.atan2(g1 - g0, f1 - f0), px = -Math.sin(ang2), py = Math.cos(ang2);
      out += "<g" + an("achVeil", 3200, 800) + '><rect width="' + W + '" height="' + H + '" fill="#000" opacity=".6"/></g>';
      for (i = 0; i < Math.round(12 * m); i++) { var u = E.rnd(), off = (E.rnd() - 0.5) * H * 0.7; shard([f0 + (f1 - f0) * u, g0 + (g1 - g0) * u], Math.cos(ang2), Math.sin(ang2), 12, px * off, py * off, 3200 + i * 8, "#e3102f", "achPull"); }
      out += "<g" + an("achLife", 3300, 640) + ">" + line("M" + n(f0) + " " + n(g0) + "L" + n(f1) + " " + n(g1), "#c4001f", 4, ' pathLength="1" stroke-dasharray="1 2"' + an("achDraw", 3300, 340)) + line("M" + n(f0) + " " + n(g0) + "L" + n(f1) + " " + n(g1), "#fff", 1.2, an("achIn", 3450, 300)) + "</g>";
      crawl(f0, g0, cx, cy, 3450); crawl(cx, cy, f1, g1, 3520);
      /* F: Stygian Resurge */
      out += "<g" + an("achLife", 3850, 1600) + '><rect width="' + W + '" height="' + H + '" fill="url(#' + id + 'r)"/></g>';
      out += '<g style="transform-origin:' + n(cx) + "px " + n(cy) + "px;animation:achBurst " + Math.round(1500 * k) + "ms ease-out " + Math.round(3870 * k) + 'ms both">';
      for (i = 0; i < Math.round(22 * m); i++) { u = E.rnd() - 0.5; q = ang2 + (u < 0 ? -1 : 1) * (0.25 + E.rnd() * 0.9) + (i % 2 ? 3.1416 : 0); var bx = cx + (f1 - f0) * u * 0.8, by = cy + (g1 - g0) * u * 0.8, l = S * (0.2 + E.rnd() * 0.45); out += path("M" + n(bx - Math.cos(ang2) * 11) + " " + n(by - Math.sin(ang2) * 11) + "L" + n(bx + Math.cos(q) * l) + " " + n(by + Math.sin(q) * l) + "L" + n(bx + Math.cos(ang2) * 11) + " " + n(by + Math.sin(ang2) * 11) + "Z", i % 6 === 0 ? "#fff" : i % 3 === 0 ? "#0b0003" : i % 2 ? "#8a0016" : "#e3102f"); }
      out += "</g>";
      blade(f0, g0, f1, g1, -H * 0.03, w * 4.2, 3900 - 190 * reach(0.5), 900, 190);
      blade(f0, g0 + H * 0.05, f1, g1 + H * 0.05, H * 0.2, w * 2.4, 4080, 650, 240);
      [-1, 1].forEach(function (z) { out += '<g style="--x:' + n(px * z * H * 0.45) + "px;--y:" + n(py * z * H * 0.45) + "px;animation:achWave " + Math.round(600 * k) + "ms ease-out " + Math.round(3950 * k) + 'ms both">' + line("M" + n(f0) + " " + n(g0) + "Q" + n(cx + px * z * 60) + " " + n(cy + py * z * 60) + " " + n(f1) + " " + n(g1), "#ff5a6e", 3) + "</g>"; });
      /* G: dissipation */
      for (i = 0; i < Math.round(14 * m); i++) { u = E.rnd(); shard([f0 + (f1 - f0) * u, g0 + (g1 - g0) * u], Math.cos(ang2), Math.sin(ang2), 16, (E.rnd() - 0.5) * 90, 40 + E.rnd() * 80, 4900 + i * 28, i % 4 ? "#c4001f" : "#ff5a6e", "achPetal"); }
      lily(W * 0.24, H * 0.3, 42 * m, 4200); lily(W * 0.76, H * 0.72, 52 * m, 4350); petals(cx, cy, 16, W * 0.9, -60, 100, 4500);
    }
    E.s.spawn("fx-ach" + (ult && rich ? " fx-ach-u" : ""), 0, 0, { dur: E.d(life), vars: { "--k": life * k + "ms" }, html: '<svg width="1" height="1"><defs>' + defs + "</defs>" + out + "</svg>" });
  }

  /* ---- Acheron: dark purple + crimson, lightning, diagonal sword slashes ---- */
  Fx.cast.acheron = function (E, P, a, o) {
    var c = P.colors; ring(E, a.cx, a.cy, c.sub, 100, 340, "in");
    if (E.L.rich) { bolt(E, a.cx - 36, a.cy - 40, a.cx + 8, a.cy + 6, c.core, c.main, 2, 300, 8); if (o.cat !== "basic") bolt(E, a.cx + 34, a.cy - 34, a.cx - 6, a.cy + 12, c.core, c.sub, 2, 340, 8); }
  };
  Fx.trail.acheron = function (E, P, a, t, o) {
    if (o.cat !== "basic") return;
    var c = P.colors;
    if (E.L.rich) { bolt(E, a.cx, a.cy, t.cx, t.cy, c.core, c.main, o.cat === "basic" ? 2 : 3, 300, 18); slash(E, (a.cx + t.cx) / 2, (a.cy + t.cy) / 2, Math.atan2(t.cy - a.cy, t.cx - a.cx) * 57.3 - 28, 120, 3, c.sub, c.core, 280); }
    else beam(E, a, t, 5, c.main, c.core, 260);
  };
  Fx.impact.acheron = function (E, P, t, o) {
    if (o.cat !== "basic") return;
    var c = P.colors, n = o.big ? 4 : o.crit ? 3 : o.splash ? 1 : 2, rots = [-38, 32, -12, 60], i;
    for (i = 0; i < n; i++) (function (i) { E.later(E.d(i * 55), function () { slash(E, t.cx + (E.rnd() - 0.5) * 16, t.cy + (E.rnd() - 0.5) * 12, rots[i] + (E.rnd() - 0.5) * 14, (o.big ? 150 : 108) + i * 10, o.big ? 6 : 4, i % 2 ? c.sub : c.main, "#fff", 330); }); })(i);
    ring(E, t.cx, t.cy, c.sub, o.big ? 120 : 80, 380); flash(E, t.cx, t.cy, c.main, 110, 320);
    burst(E, t.cx, t.cy, o.big ? 14 : 8, { colors: [c.main, c.sub, c.core], dist: 64, shape: "shard", size: 6 });
    if ((o.crit || o.big) && E.L.rich) bolt(E, t.cx + 10, Math.max(0, t.cy - 90), t.cx, t.cy, c.core, c.main, 3, 320, 12);
  };
  Fx.ult.acheron = function () {};   /* drawn by achSeq from the first cue */
  Fx.resource.acheron = function (E, P, t, g) {
    var c = P.colors;
    if (g.reason === "ally_debuff") { ring(E, t.cx, t.cy, c.main, 104, 520); ring(E, t.cx, t.cy, c.sub, 66, 420); flash(E, t.cx, t.cy, c.main, 90, 300); }
    slash(E, t.cx, t.cy - 4, -32, Math.max(60, t.w * 0.9), 4, c.sub, "#fff", 360); slash(E, t.cx, t.cy + 4, 30, Math.max(50, t.w * 0.7), 3, c.main, "#fff", 360);
    burst(E, t.cx, t.cy, 6, { colors: [c.sub, c.main], dist: 36, shape: "dia", up: true, angle: -1.57, spread: 1.6, size: 5 });
    if (g.full) { ring(E, t.cx, t.cy, c.sub, 130, 560); banner(E, t.cx, t.y + 6, "Slashed Dream full", c.sub, 1200); }
  };

  /* ---- Firefly (SAM): canvas cinematics in one pooled node; the loop dies with the node (end / skip / cancel). ---- */
  function ffSeq(E, kind, a, ts) {
    var W = E.W, H = E.H, rich = E.L.rich, t = ts[0] || a, k = E.d(1000) / 1000;
    var life = { basic: 1150, eb: 1400, skill: 2100, enh: 2800, ult: 2900 }[kind];
    var node = E.s.spawn("fx-ff", 0, 0, { dur: E.d(life), html: "<canvas></canvas>" }); if (!node) return;
    var cv = node.el.firstChild, x = cv.getContext && cv.getContext("2d"); if (!x) return;
    var dpr = Math.min(1.5, root.devicePixelRatio || 1), S = Math.max(.6, Math.min(1.2, W / 800)), TAU = 6.2832, T0 = null, T = 0;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;width:" + W + "px;height:" + H + "px";
    var OR = "#ff8a2a", TE = "#2cf2c0", WH = "#fff6dc";
    function cl(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function p(s, e) { return cl((T - s) / (e - s)); }
    function mix(u, v, q) { return u + (v - u) * q; }
    function hash(i) { var v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); }
    function poly(pts, fill) { x.beginPath(); for (var i = 0; i < pts.length; i += 2) x[i ? "lineTo" : "moveTo"](pts[i], pts[i + 1]); x.closePath(); x.fillStyle = fill; x.fill(); }
    function dot(X, Y, r, c, al) { if (r <= 0 || al <= 0) return; x.globalAlpha = al; x.fillStyle = c; x.beginPath(); x.arc(X, Y, r, 0, TAU); x.fill(); x.globalAlpha = 1; }
    function line(X, Y, X2, Y2, c, w, al) { x.globalAlpha = al; x.strokeStyle = c; x.lineWidth = w; x.lineCap = "round"; x.beginPath(); x.moveTo(X, Y); x.lineTo(X2, Y2); x.stroke(); x.globalAlpha = 1; }
    function flame(X, Y, h, w, c, seed) { var sw = Math.sin(T / 70 + seed * 7) * w; x.fillStyle = c; x.beginPath(); x.moveTo(X - w, Y); x.quadraticCurveTo(X - w, Y - h * .5, X + sw, Y - h * (.8 + .2 * Math.sin(T / 50 + seed))); x.quadraticCurveTo(X + w, Y - h * .45, X + w, Y); x.fill(); }
    function boom(X, Y, R, s, d, seed) {
      var q = p(s, s + d); if (q <= 0 || q >= 1) return; var e = 1 - Math.pow(1 - q, 3), i, n = rich ? 14 : 7;
      x.globalCompositeOperation = "lighter";
      dot(X, Y, R * e, "#b5340c", (1 - q) * .7); dot(X, Y, R * e * .65, OR, (1 - q) * .8); dot(X, Y, R * .4 * (1 - q), WH, 1);
      x.globalAlpha = 1 - q; x.strokeStyle = TE; x.lineWidth = 5 * (1 - q) + 1; x.beginPath(); x.ellipse(X, Y, R * 1.5 * e, R * .8 * e, 0, 0, TAU); x.stroke();
      for (i = 0; i < n; i++) { var an = hash(i + seed) * TAU, l = R * (1 + hash(i * 3 + seed)) * e; line(X + Math.cos(an) * l * .7, Y + Math.sin(an) * l * .7, X + Math.cos(an) * l, Y + Math.sin(an) * l, i % 3 ? OR : TE, 3, 1 - q); }
      x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
    }
    /* SAM: each armour piece is separate so the Ultimate can assemble it. asm = 0..1 */
    var PARTS = [
      [[-13,8,-3,8,-6,48,-17,48], [13,8,3,8,6,48,17,48], "#394b55"],
      [[-12,-6,12,-6,8,10,-8,10], null, "#24323b"],
      [[-22,-30,22,-30,11,-4,-11,-4], null, "#617d86"],
      [[-22,-30,-34,-22,-29,6,-20,-10], [22,-30,34,-22,29,6,20,-10], "#8aa6ab"],
      [[-18,-28,-56,-56,-38,-18,-58,-4,-18,-12], [18,-28,56,-56,38,-18,58,-4,18,-12], "#1d9e8c"],
      [[-10,-32,-12,-46,0,-56,12,-46,10,-32,0,-27], null, "#a9c4c6"]];
    function sam(X, Y, sc, al, rot, asm, ghost) {
      x.save(); x.translate(X, Y); x.rotate(rot || 0); x.scale(sc * S, sc * S); x.globalAlpha = al;
      if (!ghost) { flame(-9, 4, -30 - 8 * Math.sin(T / 40), 6, OR, 1); flame(9, 4, -30, 6, OR, 2); }
      PARTS.forEach(function (P, i) {
        var q = asm == null ? 1 : cl(asm * 8 - i); if (!q) return; var off = (1 - q) * (1 - q) * 120;
        [P[0], P[1]].forEach(function (v, side) { if (!v) return; x.save(); x.translate(P[1] ? (side ? off : -off) : 0, P[1] ? 0 : -off); poly(v, ghost || (q < 1 ? WH : P[2])); if (!ghost) { x.strokeStyle = OR; x.lineWidth = 1.2; x.stroke(); } x.restore(); });
      });
      if (!ghost) { poly([-8,-45,8,-45,5,-40,-5,-40], TE); dot(0, -19, 6, TE, al); dot(0, -19, 3, WH, al); }
      x.restore(); x.globalAlpha = 1;
    }
    function sword(X, Y, ang, len) { x.save(); x.translate(X, Y); x.rotate(ang); x.globalCompositeOperation = "lighter"; poly([0,-9,len,0,0,9], "#d3540f"); poly([6,-5,len * .94,0,6,5], TE); poly([8,-2,len * .85,0,8,2], WH); x.restore(); x.globalCompositeOperation = "source-over"; }
    function slash(ang, len, s, d) {
      var q = p(s, s + d), f = p(s + d, s + d + 350); if (!q || f >= 1) return;
      x.save(); x.translate(t.cx, t.cy); x.rotate(ang); x.globalCompositeOperation = "lighter";
      [["#8f2708", 30, 6], [OR, 18, 0], [TE, 9, -7], [WH, 3, 0]].forEach(function (L) { var x0 = -len / 2, x1 = x0 + len * q, w = L[1] * (1 - f); x.globalAlpha = 1 - f; poly([x0, L[2], mix(x0, x1, .6), L[2] - w / 2, x1, L[2], mix(x0, x1, .6), L[2] + w / 2], L[0]); });
      x.restore(); x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
    }
    function lock(X, Y, s, R) {
      var q = p(s, s + 260); if (!q) return; var r = R * (2 - q), i; x.strokeStyle = q < 1 ? TE : OR; x.lineWidth = 2; x.globalAlpha = q;
      for (i = 0; i < 4; i++) { var an = i * TAU / 4 + (1 - q) * 3; x.beginPath(); x.arc(X, Y, r, an + .25, an + 1.1); x.stroke(); line(X + Math.cos(an) * r * .6, Y + Math.sin(an) * r * .6, X + Math.cos(an) * r * 1.3, Y + Math.sin(an) * r * 1.3, TE, 2, q); }
      x.fillStyle = TE; x.font = "700 10px monospace"; x.fillText(q < 1 ? "TRACKING" : "LOCK", X + r * .7, Y - r * .8); x.globalAlpha = 1;
    }
    function missile(X, Y, tx, ty, s, d, seed, R) {
      var q = p(s, s + d); if (q <= 0) return;
      var mx = (X + tx) / 2 + (hash(seed) - .5) * W * .5, my = Math.min(Y, ty) - H * (.12 + hash(seed + 1) * .3);
      function at(u) { var v = 1 - u; return [v * v * X + 2 * v * u * mx + u * u * tx, v * v * Y + 2 * v * u * my + u * u * ty]; }
      if (q < 1) { var prev = at(q * q), i; for (i = 1; i < 7; i++) { var n = at(Math.max(0, q * q - i * .035)); line(prev[0], prev[1], n[0], n[1], i < 3 ? OR : TE, 7 - i, 1 - i / 7); prev = n; } var h = at(q * q); dot(h[0], h[1], 4, WH, 1); }
      boom(tx, ty, R, s + d, 420, seed);
    }
    function veil(al) { x.fillStyle = "rgba(3,12,18," + al + ")"; x.fillRect(0, 0, W, H); }
    var dir = t.cx >= a.cx ? 1 : -1, ang = Math.atan2(t.cy - a.cy, t.cx - a.cx), D = 170 * S;
    var past = { x: t.cx + Math.cos(ang) * D, y: t.cy + Math.sin(ang) * D };
    function draw() {
      var i, q, X, Y;
      if (kind === "basic" || kind === "eb") {
        var eb = kind === "eb", st = eb ? 320 : 80, hit = eb ? 620 : 500;
        veil((eb ? .5 : .25) * (1 - p(life - 300, life)));
        q = p(st, hit); var u = q * q * q, v = p(hit, hit + 170);
        X = v ? mix(t.cx, past.x, v) : mix(a.cx, t.cx, u); Y = v ? mix(t.cy, past.y, v) : mix(a.cy, t.cy, u);
        if (eb && T < st) for (i = 0; i < 8; i++) { var r = 90 * (1 - p(0, st)), an = i * .8; line(a.cx + Math.cos(an) * (r + 25), a.cy + Math.sin(an) * (r + 25), a.cx + Math.cos(an) * r, a.cy + Math.sin(an) * r, i % 2 ? TE : OR, 3, 1); }
        if (q) for (i = eb ? 6 : 3; i > 0; i--) sam(X - Math.cos(ang) * i * (eb ? 38 : 24), Y - Math.sin(ang) * i * (eb ? 38 : 24), .9, .35 * (1 - i / 8) * (1 - p(hit + 100, hit + 300)), dir * .35, null, i % 2 ? TE : OR);
        var al = 1 - p(hit + 180, hit + 360);
        sam(X, Y, .9, al, dir * .35 * p(st, st + 150), null); if (al > 0) sword(X, Y, ang + mix(-1.7 * dir, .5 * dir, p(hit - 130, hit + 60)), (eb ? 130 : 95) * S * p(0, 180) * al);
        slash(ang - .7 * dir, (eb ? 330 : 220) * S, hit - 50, 120); if (eb) slash(ang + .65 * dir, 290 * S, hit + 20, 110);
        if (eb) { slash(ang, 420 * S, hit + 80, 90); for (i = 0; i < 3; i++) boom(t.cx + Math.cos(ang) * (i - 1) * 75 * S, t.cy + Math.sin(ang) * (i - 1) * 75 * S, (i === 1 ? 85 : 55) * S, 750 + i * 90, 450, i * 9); }
        else boom(t.cx, t.cy, 65 * S, hit + 60, 450, 3);
        return;
      }
      if (kind === "ult") {
        var out = 1 - p(2450, 2900); veil(.82 * p(0, 250) * out);
        var move = p(2350, 2800); X = mix(W / 2, a.cx, move); Y = mix(H * .5, a.cy, move); var sc = mix(2.3, .8, move);
        q = p(1850, 2150);
        if (q) for (i = 0; i < (rich ? 26 : 12); i++) { var fx = X + (hash(i) - .5) * 200 * sc * S; flame(fx, Y + 130 * S * sc / 2.3, (90 + hash(i + 4) * 170) * q * S * out, (10 + hash(i + 2) * 16) * S, i % 3 ? (i % 2 ? "rgba(255,138,42,.75)" : "rgba(44,242,192,.7)") : "rgba(190,55,12,.8)", i); }
        sam(X, Y, sc, out, 0, p(150, 1350));
        var cy = Y - 19 * sc * S;
        q = p(1150, 1900);
        if (q && q < 1) for (i = 0; i < (rich ? 34 : 16); i++) { var an2 = hash(i) * TAU, f = (q * 2.2 + hash(i + 7)) % 1, r2 = (1 - f) * 260 * S; line(X + Math.cos(an2) * r2, cy + Math.sin(an2) * r2, X + Math.cos(an2) * (r2 + 26), cy + Math.sin(an2) * (r2 + 26), i % 2 ? TE : OR, 2.5, f); }
        dot(X, cy, (8 + 20 * q) * S * (1 - p(1900, 2100)), WH, q);
        boom(X, cy, 200 * S, 1880, 650, 5);
        q = p(1950, 2150) * out; if (q) { x.globalAlpha = q; x.fillStyle = WH; x.textAlign = "center"; x.font = "900 " + Math.round(22 * S) + "px sans-serif"; x.fillText("COMPLETE COMBUSTION", W / 2, H * .9); x.textAlign = "left"; x.globalAlpha = 1; }
        return;
      }
      var big = kind === "enh", rise = 1 - Math.pow(1 - p(0, 380), 3), back = p(life - 380, life);
      veil((big ? .65 : .35) * p(0, 250) * (1 - back));
      var hx = mix(a.cx, mix(a.cx, W / 2, big ? .7 : .2), rise), hy = mix(a.cy, big ? H * .17 : Math.max(60, a.cy - 150 * S), rise);
      hx = mix(hx, a.cx, back); hy = mix(hy, a.cy, back);
      for (i = 1; i < 4; i++) if (rise < 1) sam(hx, hy + i * 30, 1, .2, 0, null, TE);
      sam(hx, hy, big ? 1.25 : 1, 1 - back, 0, null);
      var open = p(500, 700) * (1 - back);
      [-1, 1].forEach(function (s) { if (!open) return; var bx = hx + s * 48 * S, by = hy - 20 * S; x.save(); x.translate(bx, by); x.rotate(s * .5 * open); poly([-13,-11,13,-11,13,11,-13,11], "#2c4450"); for (var j = 0; j < 4; j++) dot(-6 + (j % 2) * 12, -5 + (j > 1 ? 10 : 0), 3.5 * open, OR, 1); x.restore(); });
      var tg = big ? ts : [t];
      tg.forEach(function (e, j) { if (T < (big ? 2000 : 1500)) lock(e.cx, e.cy, 320 + j * 90, 34 * S); });
      if (!big) {
        for (i = 0; i < (rich ? 8 : 5); i++) missile(hx + (i % 2 ? 48 : -48) * S, hy - 20 * S, t.cx + (hash(i + 3) - .5) * 80, t.cy + (hash(i + 5) - .5) * 60, 750 + i * 60, 450, i * 5 + 1, 32 * S);
        boom(t.cx, t.cy, 115 * S, 1500, 550, 8);
        return;
      }
      for (var w = 0; w < 3; w++) for (i = 0; i < (rich ? 6 : 4); i++) { var e = ts[i % ts.length] || t; missile(hx + (i % 2 ? 48 : -48) * S, hy - 20 * S, e.cx + (hash(i + w * 9) - .5) * 60, e.cy + (hash(i + w * 7) - .5) * 40, 700 + w * 300 + i * 35, 400, w * 30 + i + 2, (26 + w * 9) * S); }
      q = p(1600, 1900); if (q && q < 1) { line(hx, hy, t.cx, t.cy, OR, 34 * S, q); line(hx, hy, t.cx, t.cy, WH, 9 * S, q); }
      boom(t.cx, t.cy, 165 * S, 1900, 700, 11);
      ts.forEach(function (e, j) { boom(e.cx, e.cy, 90 * S, 1980 + j * 60, 600, j + 20); });
      q = p(1900, 2500);
      if (q && q < 1) { x.globalAlpha = 1 - q; [OR, TE].forEach(function (c, j) { x.strokeStyle = c; x.lineWidth = 16 * (1 - q) + 2; x.beginPath(); x.ellipse(t.cx, t.cy, W * q * (1 - j * .2), H * q * .55 * (1 - j * .2), 0, 0, TAU); x.stroke(); }); for (i = 0; i < (rich ? 22 : 10); i++) flame(hash(i) * W, t.cy + 60 * S, (60 + hash(i + 1) * 90) * S * (1 - q), 11 * S, i % 3 ? "rgba(255,138,42,.7)" : "rgba(44,242,192,.6)", i); x.globalAlpha = 1; }
    }
    /* ---- Firefly V2: skill / enhanced / ultimate on a viewport canvas ---- */
    var v2 = (kind === "skill" || kind === "enh" || kind === "ult") && !(root.matchMedia && root.matchMedia("(prefers-reduced-motion:reduce)").matches), ox = 0, oy = 0, vw = W, vh = H, spr = {};
    if (v2) {
      life = { skill: 2500, enh: 3300, ult: 2900 }[kind];
      var rc = cv.getBoundingClientRect(); ox = rc.left; oy = rc.top; vw = root.innerWidth; vh = root.innerHeight;
      cv.width = vw * dpr; cv.height = vh * dpr; cv.style.cssText = "position:fixed;left:0;top:0;pointer-events:none;z-index:2147483300;width:" + vw + "px;height:" + vh + "px";
      document.body.appendChild(cv); setTimeout(function () { cv.remove(); }, E.d(life) + 300);
      [["w", "255,255,255"], ["b", "60,185,255"], ["o", "255,128,30"], ["y", "255,208,80"], ["r", "214,36,28"], ["k", "38,32,44"]].forEach(function (c) {
        var m = document.createElement("canvas"); m.width = m.height = 64; var g = m.getContext("2d"), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, "rgba(" + c[1] + ",1)"); gr.addColorStop(.45, "rgba(" + c[1] + ",.75)"); gr.addColorStop(1, "rgba(" + c[1] + ",0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); spr[c[0]] = m; });
    }
    function blob(c, X, Y, rx, al, ry) { if (al <= 0 || rx <= 0) return; ry = ry || rx; x.globalAlpha = Math.min(1, al); x.drawImage(spr[c], X - rx, Y - ry, rx * 2, ry * 2); x.globalAlpha = 1; }
    function add(on) { x.globalCompositeOperation = on ? "lighter" : "source-over"; }
    function ringE(X, Y, rx, c, w, al) { if (al <= 0) return; x.globalAlpha = al; x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.ellipse(X, Y, rx, rx * .42, 0, 0, TAU); x.stroke(); x.globalAlpha = 1; }
    function blast(X, Y, R, s, d, seed) {
      var q = p(s, s + d); if (q <= 0 || q >= 1) return;
      var e = 1 - Math.pow(1 - q, 3), f = 1 - q, n = rich ? 12 : 7, i, an, l;
      for (i = 0; i < n; i++) { an = hash(seed + i) * TAU; l = R * (.35 + .65 * hash(seed + i + 9)) * e; blob("k", X + Math.cos(an) * l, Y + Math.sin(an) * l * .6 - R * q * .8, R * (.25 + .35 * q), .7 * f * p(s + d * .15, s + d * .4)); }
      add(1);
      blob("o", X, Y + R * .35, R * 2.1, .45 * f, R * .6);
      for (i = 0; i < n; i++) { an = i * TAU / n + hash(seed + i * 3); l = R * (.45 + .5 * hash(seed + i * 5)) * e; var fx = X + Math.cos(an) * l, fy = Y + Math.sin(an) * l * .75 - R * q * q * .5; blob("r", fx, fy, R * .42 * (.6 + e * .5), f); blob(i % 2 ? "o" : "y", fx - Math.cos(an) * R * .1, fy - Math.sin(an) * R * .1, R * .3, f * f * 1.4); }
      blob("b", X, Y, R * (.3 + e * .45), 1.3 * (1 - p(s, s + d * .6))); blob("w", X, Y, R * (.3 + e * .5), 1 - p(s, s + d * .22));
      ringE(X, Y, R * 1.7 * e, "#fff6dc", 7 * f + .5, f); ringE(X, Y, R * 1.3 * e, "#43c6ff", 4 * f + .5, f); ringE(X, Y, R * 2.2 * q, "#ff6a2a", 2, f * .8);
      for (i = 0; i < n * 2; i++) { an = hash(seed + i * 7) * TAU; l = R * (.8 + 1.4 * hash(seed + i * 11)) * e; var px = X + Math.cos(an) * l, py = Y + Math.sin(an) * l * .8 + R * 1.3 * q * q;
        if (i % 4) line(px, py, px - Math.cos(an) * R * .18 * f, py - Math.sin(an) * R * .18 * f, i % 3 ? "#ffd45a" : "#7fdcff", 2, f);
        else { x.globalAlpha = f; poly([px, py - 6, px + 4, py + 3, px - 5, py + 2], "#bfefff"); x.globalAlpha = 1; } }
      add(0);
    }
    function dimAll(c, al) { if (al <= 0) return; x.globalAlpha = Math.min(1, al); x.fillStyle = c; x.fillRect(-ox, -oy, vw, vh); x.globalAlpha = 1; }
    /* shaped, undulating flame: red -> orange -> gold -> blue-white core */
    function tongue(X, Y, len, w, ang, seed, al) {
      if (al <= .02 || len <= 1) return; x.save(); x.translate(X, Y); x.rotate(ang);
      [["#c41a14", 1, 1, .6], ["#ff6a12", .8, .72, .7], ["#ffc93c", .55, .46, .75], ["#c4f2ff", .3, .25, .85]].forEach(function (c, i) {
        var l = len * c[1], h = w * c[2], a1 = Math.sin(T / 85 + seed * 5 + i), a2 = Math.sin(T / 57 + seed * 9 + i * 2);
        x.globalAlpha = Math.min(1, al * c[3]); x.fillStyle = c[0]; x.beginPath(); x.moveTo(0, h * .45);
        x.bezierCurveTo(-h * 1.25, h * .2, -h * (.8 + .4 * a1), -l * .42, -h * .15 + a2 * h * .5, -l * .62);
        x.quadraticCurveTo(-h * .5 * a1, -l * .82, a1 * h * 1.1, -l);
        x.quadraticCurveTo(h * .15, -l * .72, h * .55 + a2 * h * .4, -l * .5);
        x.bezierCurveTo(h * (1.2 + .3 * a2), -l * .28, h * 1.1, h * .25, 0, h * .45); x.fill();
      });
      x.restore(); x.globalAlpha = 1;
    }
    /* curved fire stream: a head with a body of tongues trailing back along the path */
    function stream(X, Y, tx, ty, s, d, seed, sz) {
      var q = p(s, s + d), fade = 1 - p(s + d, s + d + 280); if (q <= 0 || fade <= 0) return;
      var cx = mix(X, tx, .35) + (hash(seed) - .5) * 460 * S, cy = Math.min(Y, ty) - (hash(seed + 1) * 240 - 60) * S, i, u, v, px, py, gx, gy;
      add(1);
      for (i = rich ? 11 : 7; i >= 0; i--) {
        u = q - i * (rich ? .042 : .065); if (u <= 0) continue; u = u * u * (1.6 - .6 * u); v = 1 - u;
        px = v * v * X + 2 * v * u * cx + u * u * tx; py = v * v * Y + 2 * v * u * cy + u * u * ty;
        gx = v * (cx - X) + u * (tx - cx); gy = v * (cy - Y) + u * (ty - cy);
        tongue(px, py, (64 - i * 3) * S * sz, (15 - i) * S * sz, Math.atan2(-gy, -gx) + 1.5708 + Math.sin(T / 70 + i + seed) * .22, seed + i, fade * (1 - i / 15));
      }
      if (q < 1) { blob("o", px, py, 26 * S * sz, .8); blob("w", px, py, 9 * S * sz, 1); }
      add(0);
    }
    /* flames orbiting on a tilted ellipse, leaning along the spin = spiral */
    function swirl(X, Y, rx, ry, n, spin, al, len) {
      if (al <= 0) return; add(1);
      for (var i = 0; i < n; i++) { var an = i * TAU / n + T / spin, dir = spin < 0 ? -1 : 1, dep = .65 + .35 * Math.sin(an);
        tongue(X + Math.cos(an) * rx, Y + Math.sin(an) * ry, len * dep * S, len * .2 * dep * S, Math.atan2(-Math.cos(an) * ry * dir, Math.sin(an) * rx * dir) + 1.5708, i, al * dep);
        if (i % 3 === 0) blob("b", X + Math.cos(an) * rx, Y + Math.sin(an) * ry, len * .3 * S, al * .5); }
      add(0);
    }
    /* flames bursting up from under a target */
    function erupt(X, Y, s, d, wide, high) {
      var q = p(s, s + d); if (q <= 0 || q >= 1) return; var al = Math.min(1, q * 6) * (1 - p(s + d * .55, s + d)), g = 1 - Math.pow(1 - Math.min(1, q * 2.5), 3);
      add(1); blob("o", X, Y, wide * 1.4 * S, al * .7, wide * .4 * S);
      for (var i = 0; i < (rich ? 9 : 5); i++) { var u = i / (rich ? 8 : 4) - .5; tongue(X + u * wide * 1.6 * S, Y, high * S * g * (1 - Math.abs(u) * .9) * (.75 + .45 * hash(i)), wide * .24 * S, u * .5, i + s, al); }
      add(0);
    }
    /* layered explosion plus rolling tongues */
    function fboom(X, Y, R, s, d, seed) {
      blast(X, Y, R, s, d, seed);
      var q = p(s, s + d); if (q <= 0 || q >= 1) return; var e = 1 - Math.pow(1 - q, 3); add(1);
      for (var i = 0; i < (rich ? 13 : 8); i++) { var an = i * TAU / (rich ? 13 : 8) + hash(seed + i) * .6, l = R * .8 * e;
        tongue(X + Math.cos(an) * l * .55, Y + Math.sin(an) * l * .45 - R * q * q * .5, R * (.55 + .6 * hash(seed + i + 2)) * (.35 + e), R * .2 * (1 - q * .5), an + 1.5708 + Math.sin(T / 110 + i) * .5 + q * (i % 2 ? .7 : -.7), seed + i, (1 - q) * 1.2); }
      add(0);
    }
    function drawBig() {
      var i, j, q, ult = kind === "ult", big = kind === "enh", out = 1 - p(life - 450, life), in0 = p(0, 260);
      dimAll("#050a24", (ult ? .88 : big ? .66 : .28) * in0 * out);
      if (big || ult) { add(1); blob("b", vw / 2 - ox, -oy, vw * .9, .32 * in0 * out, vh * .5); blob("o", vw / 2 - ox, vh - oy, vw * .9, .5 * in0 * out, vh * .4); add(0); }
      var X = a.cx, Y = a.cy, aw = a.w || 90, ah = a.h || 70, foot = Y + ah * .55, hit = ult ? 1800 : big ? 1900 : 1400;
      var chg = p(0, ult ? 1600 : big ? 800 : 620) * (1 - p(ult ? 2300 : hit, ult ? 2800 : hit + 350));
      add(1); blob("b", X, Y, aw * (.85 + .3 * chg), chg * .4); blob("o", X, foot, aw * 1.3, chg, aw * .4);
      for (i = 0; i < (rich ? 14 : 8); i++) { q = (T / 520 + hash(i)) % 1; var an = i * 2.4 + q * 3.2, r = (1 - q) * 190 * S;
        tongue(X + Math.cos(an) * r, Y + Math.sin(an) * r * .65, (20 + 34 * q) * S, (5 + 5 * q) * S, an - .5, i, chg * q * (1 - p(hit - 250, hit))); }
      add(0);
      swirl(X, foot, aw * .8, aw * .28, rich ? 12 : 8, 150, chg, 48 + (ult ? 40 * p(500, 1600) : 0));
      if (big || ult) swirl(X, Y - ah * .2, aw * 1.05, aw * .34, rich ? 10 : 6, -190, chg * p(250, 700), 38);
      if (ult) {
        for (i = 0; i < 4; i++) { q = (T / 800 + i / 4) % 1; if (T > 400 && T < hit) swirl(X, foot - q * 210 * S, aw * (.9 - q * .3), aw * .24, rich ? 8 : 5, 120, (1 - q) * p(400, 900), 34); }
        var rise = p(1550, 1850), col = rise * (1 - p(2350, 2800));
        if (col) { add(1); blob("r", X, foot - vh * .45, 150 * S, col, vh * .65 * rise); blob("o", X, foot - vh * .45, 95 * S, col, vh * .65 * rise);
          for (i = 0; i < (rich ? 30 : 16); i++) { q = (T / 480 + hash(i)) % 1; tongue(X + (hash(i + 3) - .5) * 150 * S * (1 - q * .4), foot - q * vh * .85 * rise, (110 + 90 * hash(i + 5)) * S, (20 + 14 * hash(i)) * S * (1 - q * .5), Math.sin(T / 120 + i) * .3, i, col * (1 - q)); }
          blob("w", X, foot - vh * .35, 34 * S, col, vh * .5 * rise); add(0); }
        fboom(X, Y, Math.min(vw, vh) * .34, hit, 900, 5);
        for (i = 0; i < 4; i++) { q = p(hit + i * 130, hit + 650 + i * 130); if (q && q < 1) { add(1); ringE(X, Y, vw * q, ["#fff6dc", "#43c6ff", "#ff9a1f", "#e0301c"][i], 13 * (1 - q) + 1, 1 - q); add(0); } }
        for (i = 0; i < 5; i++) stream(i % 2 ? vw - ox + 80 : -ox - 80, vh * (.25 + .14 * i) - oy, i % 2 ? -ox - 80 : vw - ox + 80, vh * (.75 - .13 * i) - oy, 1950 + i * 90, 520, i + 71, 2.6);
      } else {
        var tg = big ? ts : [t];
        (big ? [1050, 1480, 1900] : [1350]).forEach(function (at, w) {
          var n = big ? (rich ? 7 : 5) : 5, m;
          for (m = 0; m < n; m++) {
            var en = tg[m % tg.length] || t, land = at - (n - 1 - m) * (big ? 30 : 115), tx = en.cx + (hash(m + w * 9) - .5) * 100 * S, ty = en.cy + (hash(m + w * 7 + 2) - .5) * 70 * S;
            stream(X, Y - ah * .3, tx, ty, land - 430, 430, m * 5 + w * 31 + 1, big ? 1.1 + w * .15 : 1);
            fboom(tx, ty, (big ? 44 + w * 10 : 40 + m * 4) * S, land, 540, m + w * 13);
          }
          if (big) { for (m = 0; m < 2; m++) stream(m ? vw - ox + 60 : -ox - 60, t.cy + (w - 1) * 110 * S, m ? -ox - 60 : vw - ox + 60, t.cy - (w - 1) * 70 * S, at - 380 + m * 90, 520, w * 11 + m + 3, 1.7);
            tg.forEach(function (en2, k2) { erupt(en2.cx, en2.cy + 40 * S, at + k2 * 90, 620, 50, 120 + w * 40); }); }
        });
        if (!big) { fboom(t.cx, t.cy, 135 * S, hit, 950, 8); fboom(t.cx, t.cy - 55 * S, 80 * S, hit + 130, 750, 41); erupt(t.cx, t.cy + 40 * S, hit, 900, 80, 170); }
        else {
          erupt(t.cx, t.cy + 45 * S, hit, 1100, 110, 330);
          fboom(t.cx, t.cy, 205 * S, hit, 1150, 11);
          ts.forEach(function (en, k2) { if (k2) fboom(en.cx, en.cy, 95 * S, 1970 + k2 * 120, 780, k2 + 60); });
          q = p(hit, hit + 700); if (q && q < 1) { add(1); ["#fff6dc", "#43c6ff", "#ff7a1f"].forEach(function (c, k3) { ringE(t.cx, t.cy, vw * q * (1 - k3 * .2), c, 13 * (1 - q) + 1, 1 - q); }); add(0); }
        }
      }
      q = p(hit, hit + 250) * out;
      if (q) for (i = 0; i < (rich ? (big || ult ? 48 : 24) : 16); i++) { var u = 1 - (T / 1300 + hash(i)) % 1, ex = hash(i + 5) * vw - ox + Math.sin(T / 300 + i) * 18, ey = u * vh - oy;
        if (i % 3) { add(1); line(ex, ey, ex + Math.sin(T / 90 + i) * 5, ey + 9, i % 2 ? "#ff9a2a" : "#ffd45a", 2.5, q); add(0); } else blob("k", ex, ey, (14 + 18 * hash(i)) * S, q * .5); }
      q = p(hit, hit + 60) * (1 - p(hit + 60, hit + 260)); if (q) dimAll("#fff", q * (ult || big ? .28 : .16));
      /* keep Firefly's own portrait visible while the fire gathers around her */
      if (ult && (T < hit - 100 || T > hit + 450)) x.clearRect(X - aw / 2, Y - ah / 2, aw, ah);
      if (ult) { q = p(1950, 2150) * out; if (q) { x.save(); x.globalAlpha = q; x.textAlign = "center"; x.font = "italic 900 " + Math.round(Math.min(46, vw / 13)) + "px Arial,sans-serif"; x.lineWidth = 6; x.strokeStyle = "#a81e12"; x.fillStyle = "#fff6dc"; var cx = vw / 2 - ox, ty2 = vh * .82 - oy; x.strokeText("COMPLETE COMBUSTION", cx, ty2); x.fillText("COMPLETE COMBUSTION", cx, ty2); line(cx - vw * .35 * q, ty2 + 14, cx + vw * .35 * q, ty2 + 14, "#43c6ff", 3, q); x.restore(); } }
    }

    function frame(now) {
      if (!node.el.isConnected || node.gone) { cv.remove(); return; }
      if (T0 === null) T0 = now; T = (now - T0) / k;
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, vw, vh); x.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
      if (v2) drawBig(); else draw();
      if (T < life) root.requestAnimationFrame(frame); else if (v2) cv.remove();
    }
    root.requestAnimationFrame(frame);
  }

  /* Basic attacks stay light; Skill and Ultimate are drawn by ffSeq from the first cue. */
  Fx.cast.firefly = Fx.trail.firefly = Fx.impact.firefly = function () {};
  Fx.ult.firefly = function () {};
  Fx.state.firefly = function (E, P, t, s) {
    var c = P.colors;
    if (!s.entered) { ring(E, t.cx, t.cy, "#8a0618", 100, 420); burst(E, t.cx, t.cy, 8, { colors: [c.main, "#8a0618", "#777"], dist: 40, shape: "orb", up: true, angle: -1.57, spread: 2, size: 5 }); banner(E, t.cx, t.y + 4, "Combustion ended", c.main, 900); return; }
    ring(E, t.cx, t.cy, "#e3182c", 150, 640);
    banner(E, t.cx, t.y + 6, "Complete Combustion", c.sub, 1500);
  };

  /* ---- Jing Yuan: gold / violet celestial thunder. Every sequence is ONE layered SVG node; all strikes follow logged hits. ---- */
  var jyN = 0, JYV = "#8a4dff", JYD = "#23104a", JYG = "#ffd34d", JYW = "#fff8dc";
  function jyCanvas(E, dur) {
    var k = E.d(1000) / 1000, id = "jy" + (++jyN), rich = E.L.rich;
    function n(v) { return Math.round(v * 10) / 10; }
    var C = { id: id, k: k, n: n, rich: rich && gq() > 0.5, out: "", q: (E.W < 620 ? 0.6 : 1) * E.L.particles * gq() };
    C.an = function (name, at, d, ease) { return ' style="animation:' + name + " " + Math.round(d * k) + "ms " + (ease || "linear") + " " + Math.round(at * k) + 'ms both"'; };
    C.g = function (name, at, d, body, ease) { C.out += "<g" + C.an(name, at, d, ease) + ">" + body + "</g>"; };
    C.path = function (d, fill, extra) { return '<path d="' + d + '" fill="' + fill + '"' + (extra || "") + "/>"; };
    C.line = function (d, c, w, extra) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + n(w) + '" stroke-linejoin="round" stroke-linecap="round"' + (extra || "") + "/>"; };
    C.zig = function (x0, y0, x1, y1, jit, segs) {
      var dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, d = "M" + n(x0) + " " + n(y0), i, o;
      for (i = 1; i < segs; i++) { o = (E.rnd() - 0.5) * 2 * jit; d += "L" + n(x0 + dx * i / segs - dy / l * o) + " " + n(y0 + dy * i / segs + dx / l * o); }
      return d + "L" + n(x1) + " " + n(y1);
    };
    /* violet glow, gold body, white core, plus forks */
    C.bolt = function (x0, y0, x1, y1, w, at, d, forks) {
      var p = C.zig(x0, y0, x1, y1, 8 + w * 3, 8), b = C.line(p, JYV, w * 3.6, ' opacity=".38"') + C.line(p, JYG, w * 1.5) + C.line(p, "#fff", w * 0.55), i, u, fx, fy, f;
      for (i = 0; i < (rich ? forks || 0 : 0); i++) {
        u = 0.18 + E.rnd() * 0.68; fx = x0 + (x1 - x0) * u; fy = y0 + (y1 - y0) * u;
        f = C.zig(fx, fy, fx + (i % 2 ? 1 : -1) * (24 + E.rnd() * 46), fy + 14 + E.rnd() * 38, 9, 5);
        b += C.line(f, i % 2 ? JYG : "#b78bff", 1.6 + w * 0.15);
      }
      C.g("jyFlash", at, d, b);
    };
    C.ring = function (x, y, rx, ry, c, w, at, d) {
      C.out += '<g transform="translate(' + n(x) + " " + n(y) + ')"><g' + C.an("jyRing", at, d, "cubic-bezier(.1,.7,.3,1)") + '><ellipse rx="' + n(rx) + '" ry="' + n(ry) + '" fill="none" stroke="' + c + '" stroke-width="' + w + '"/></g></g>';
    };
    C.glow = function (x, y, rx, ry, at, d, violet) { C.g("jyFlash", at, d, '<ellipse cx="' + n(x) + '" cy="' + n(y) + '" rx="' + n(rx) + '" ry="' + n(ry) + '" fill="url(#' + id + (violet ? "v" : "o") + ')"/>'); };
    /* ancient celestial seal: rings, eight trigrams, interlocked squares, cloud hooks */
    C.seal = function (x, y, r, sq, at, d, spin) {
      var b = '<circle r="' + n(r) + '" fill="url(#' + id + 'v)" opacity=".55"/>', i, j, t = "", h = r * 0.56;
      b += '<g fill="none" stroke="' + JYG + '"><circle r="' + n(r) + '" stroke-width="2.4"/><circle r="' + n(r * 0.92) + '" stroke-width=".8" stroke-dasharray="10 4 2 4"/><circle r="' + n(r * 0.66) + '" stroke-width="1.4"/><circle r="' + n(r * 0.34) + '" stroke="#b78bff" stroke-width="1.6"/>';
      for (i = 0; i < 2; i++) b += '<rect x="' + n(-h * 0.7) + '" y="' + n(-h * 0.7) + '" width="' + n(h * 1.4) + '" height="' + n(h * 1.4) + '" transform="rotate(' + i * 45 + ')" stroke-width="1"/>';
      b += "</g>";
      for (i = 0; i < 8; i++) {
        t = "";
        for (j = 0; j < 3; j++) { var yy = -r * 0.72 - j * r * 0.055; t += (i >> j) & 1 ? "M" + n(-r * 0.09) + " " + n(yy) + "h" + n(r * 0.18) : "M" + n(-r * 0.09) + " " + n(yy) + "h" + n(r * 0.07) + "M" + n(r * 0.02) + " " + n(yy) + "h" + n(r * 0.07); }
        b += '<g transform="rotate(' + i * 45 + ')">' + C.line(t, JYW, 1.8) + (rich ? C.line("M" + n(r * 0.02) + " " + n(-r * 0.4) + "q" + n(r * 0.12) + " " + n(-r * 0.04) + " " + n(r * 0.08) + " " + n(-r * 0.14) + "q" + n(-r * 0.1) + " " + n(-r * 0.04) + " " + n(-r * 0.08) + " " + n(r * 0.06), "#b78bff", 1.4) : "") + "</g>";
      }
      C.out += '<g transform="translate(' + n(x) + " " + n(y) + ") scale(1 " + sq + ')"><g' + C.an(spin < 0 ? "jySealR" : "jySeal", at, d, "ease-out") + ">" + b + "</g></g>";
    };
    C.cloud = function (y, at, d, size) {
      var W = E.W, i, j, x, b, cnt = C.rich ? Math.round(6 * Math.max(0.67, gq())) : 3;
      for (i = 0; i < cnt; i++) {
        x = W * (i + 0.5) / cnt + (E.rnd() - 0.5) * 30; b = "";
        for (j = 0; j < 4; j++) b += '<ellipse cx="' + n(x + (j - 1.5) * size * 0.42) + '" cy="' + n(y + (j % 2 ? -size * 0.14 : size * 0.1)) + '" rx="' + n(size * (0.55 + E.rnd() * 0.2)) + '" ry="' + n(size * 0.34) + '" fill="url(#' + id + 'c)"/>';
        b += C.line("M" + n(x - size * 0.7) + " " + n(y + size * 0.22) + "q" + n(size * 0.35) + " " + n(size * 0.18) + " " + n(size * 0.7) + " 0t" + n(size * 0.6) + " " + n(-size * 0.06), i % 2 ? JYG : "#b78bff", 1.2, ' opacity=".6"');
        C.out += '<g style="--x:' + (i % 2 ? 60 : -60) + "px;animation:jyCloud " + Math.round(d * k) + "ms ease-out " + Math.round((at + i * 40) * k) + 'ms both">' + b + "</g>";
      }
    };
    C.sparks = function (x, y, count, dist, at, d, up) {
      for (var i = 0, m = Math.round(count * C.q); i < m; i++) {
        var a = up ? -3.14 * (0.05 + E.rnd() * 0.9) : E.rnd() * 6.283, r = dist * (0.45 + E.rnd() * 0.65), l = 3 + E.rnd() * 6;
        C.out += '<g transform="translate(' + n(x) + " " + n(y) + ')"><g style="--x:' + n(Math.cos(a) * r) + "px;--y:" + n(Math.sin(a) * r) + "px;animation:jySpark " + Math.round(d * k) + "ms ease-out " + Math.round(at * k) + 'ms both">' + C.line("M0 0L" + n(-Math.cos(a) * l) + " " + n(-Math.sin(a) * l), i % 4 === 3 ? "#b78bff" : i % 2 ? JYW : JYG, 2.2) + "</g></g>";
      }
    };
    C.cracks = function (x, y, r, at, d) {
      var b = "", i, m = rich ? 8 : 5, a, p;
      for (i = 0; i < m; i++) { a = i / m * 6.283 + E.rnd() * 0.5; p = C.zig(x, y, x + Math.cos(a) * r * (0.7 + E.rnd() * 0.5), y + Math.sin(a) * r * 0.36, 7, 4); b += C.line(p, "#12051f", 4.2) + C.line(p, i % 3 ? JYG : "#b78bff", 1.3); }
      C.g("jyHold", at, d, b);
    };
    C.veil = function (at, d, op) { C.g("jyHold", at, d, '<rect width="' + n(E.W) + '" height="' + n(E.H) + '" fill="#0c0420" opacity="' + op + '"/>'); };
    C.spawn = function (extra) {
      var defs = '<defs><radialGradient id="' + id + 'o"><stop stop-color="#fff" stop-opacity=".95"/><stop offset=".3" stop-color="#ffd34d" stop-opacity=".75"/><stop offset=".65" stop-color="#8a4dff" stop-opacity=".35"/><stop offset="1" stop-color="#8a4dff" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="' + id + 'v"><stop stop-color="#8a4dff" stop-opacity=".6"/><stop offset="1" stop-color="#3a1a7a" stop-opacity="0"/></radialGradient>' +
        '<radialGradient id="' + id + 'c"><stop stop-color="#1b0b38" stop-opacity=".92"/><stop offset=".6" stop-color="#3b1d70" stop-opacity=".65"/><stop offset="1" stop-color="#4a2590" stop-opacity="0"/></radialGradient>' +
        '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#fffbe0"/><stop offset=".45" stop-color="#ffd34d"/><stop offset="1" stop-color="#a86a10"/></linearGradient>' +
        '<linearGradient id="' + id + 'b" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#6c3fc8"/><stop offset=".55" stop-color="#2a1260"/><stop offset="1" stop-color="#5a2fb0" stop-opacity="0"/></linearGradient></defs>';
      E.s.spawn("fx-jy" + (extra ? " " + extra : "") + (rich ? "" : " jy-calm"), 0, 0, { dur: E.d(dur), html: '<svg width="' + Math.round(E.W) + '" height="' + Math.round(E.H) + '" viewBox="0 0 ' + Math.round(E.W) + " " + Math.round(E.H) + '">' + defs + C.out + "</svg>" });
      return E.layerBox;
    };
    return C;
  }
  function jyShake(E, at, amp, dur) {
    if (!E.L.shake) return;
    E.later(E.d(at), function () {
      var f = E.layerBox && E.layerBox.querySelector(".ga-field");
      if (f && f.animate) f.animate([{ transform: "translate(0,0)" }, { transform: "translate(" + -amp + "px," + amp / 2 + "px)" }, { transform: "translate(" + amp * 0.8 + "px," + -amp / 2 + "px)" }, { transform: "translate(" + -amp / 3 + "px,1px)" }, { transform: "translate(0,0)" }], { duration: E.d(dur) });
    });
  }
  /* Lightning-Lord: armoured celestial general in a 200 x 240 box. "strikes" are the blade-swing times in ms. */
  function jyLord(C, cx, top, h, at, d, strikes) {
    var n = C.n, P = C.path, L = C.line, G = "url(#" + C.id + "g)", B = "url(#" + C.id + "b)", E1 = ' stroke="' + JYG + '" stroke-width="1.6" stroke-linejoin="round"', s = h / 240, b = "", i, a;
    function both(d0, fill, extra) { return P(d0, fill, extra) + '<g transform="translate(200 0) scale(-1 1)">' + P(d0, fill, extra) + "</g>"; }
    b += '<ellipse cx="100" cy="112" rx="112" ry="124" fill="url(#' + C.id + 'v)"/>';
    /* thunder-drum halo */
    b += '<g fill="none" stroke="' + JYG + '"><circle cx="100" cy="66" r="62" stroke-width="3"/><circle cx="100" cy="66" r="55" stroke-width=".9" stroke-dasharray="8 5"/></g>';
    for (i = 0; i < 9; i++) { a = Math.PI * (0.86 + i * 0.16); b += '<g transform="translate(' + n(100 + Math.cos(a) * 62) + " " + n(66 + Math.sin(a) * 62) + ')"><circle r="8.5" fill="' + JYD + '" stroke="' + JYG + '" stroke-width="2"/>' + L("M0-4a4 4 0 1 1-4 4a2.4 2.4 0 1 1 4 0", JYW, 1.5) + "</g>"; }
    /* heavenly sash, then spirit-storm lower body */
    var sash = "M62 96C10 70 2 132 30 150C50 166 12 186 6 206";
    b += L(sash, JYV, 11, ' opacity=".55"') + L(sash, "#d6bcff", 2.5) + '<g transform="translate(200 0) scale(-1 1)">' + L(sash, JYV, 11, ' opacity=".55"') + L(sash, "#d6bcff", 2.5) + "</g>";
    b += P("M70 148L130 148C142 178 118 190 138 222C112 206 118 232 100 240C90 214 74 232 58 224C86 196 58 180 70 148Z", B, ' opacity=".85"');
    b += L("M80 160C116 176 70 198 108 214S90 232 100 238M122 162C98 188 136 196 118 220", JYG, 2);
    /* war skirt: side tassets and centre plaque */
    b += both("M72 136L56 188L70 180L78 196L96 146Z", B, E1) + P("M88 140H112L118 184L100 202L82 184Z", G, ' stroke="' + JYD + '" stroke-width="2"') + L("M92 152h16M90 164h20M92 176h16M100 146v46", JYD, 1.6);
    /* torso, chest mirror, belt */
    b += P("M64 80L100 72L136 80L126 128L114 142H86L74 128Z", B, E1) + L("M72 90L100 104L128 90M76 112L100 122L124 112M78 124L100 134L122 124", JYG, 1.5);
    b += '<circle cx="100" cy="100" r="10" fill="' + G + '" stroke="' + JYD + '" stroke-width="2"/><circle cx="100" cy="100" r="4" fill="#fff"/>' + P("M74 132H126L122 144H78Z", G) + '<circle cx="100" cy="139" r="7" fill="' + JYD + '" stroke="' + JYG + '" stroke-width="2"/>';
    /* layered beast-head pauldrons */
    b += both("M74 76C58 58 32 66 30 88C40 82 46 84 48 88C36 90 30 100 32 112C42 102 56 102 66 104L78 90Z", G, ' stroke="' + JYD + '" stroke-width="2"');
    b += both("M40 80L22 62L44 70L48 52L58 70Z", JYD, E1) + L("M46 82l8 4M146 86l8-4", "#fff", 3);
    /* left arm and open command hand */
    b += P("M50 98L34 126L44 146L58 138L50 126L66 104Z", B, E1) + P("M34 144L46 138L58 146L54 158L48 150L44 162L40 151L32 158Z", G);
    /* neck guard, mask, crown and pheasant plumes */
    var plume = "M90 30C78 2 46-2 22 14C46 8 66 16 84 40";
    b += P(plume, G, ' stroke="' + JYV + '" stroke-width="2"') + '<g transform="translate(200 0) scale(-1 1)">' + P(plume, G, ' stroke="' + JYV + '" stroke-width="2"') + "</g>";
    b += P("M78 46L68 76L86 72L100 82L114 72L132 76L122 46Z", JYD, E1) + P("M84 40H116L113 62L100 76L87 62Z", "#12062c", E1);
    b += P("M80 44L84 24L92 30L100 8L108 30L116 24L120 44L100 38Z", G, ' stroke="' + JYD + '" stroke-width="1.5"') + '<circle cx="100" cy="30" r="3.5" fill="' + JYV + '"/>';
    b += both("M87 49L97 53L96 56L89 55Z", "#fff") + L("M93 64l7 3 7-3M100 56v7", JYG, 1.3);
    /* right arm holding the celestial glaive */
    b += P("M132 86L164 100L160 122L146 118L150 108L126 100Z", B, E1);
    var gl = L("M152 214L152 40", JYD, 8) + L("M152 214L152 40", G, 4) + L("M152 214L152 40", "#fff", 1);
    gl += P("M152-22C190-2 192 42 158 66C170 40 168 24 156 18L158 48L144 48L144 12C140 2 144-12 152-22Z", G, ' stroke="#fff" stroke-width="2" stroke-linejoin="round"');
    gl += L("M154-8C176 8 178 34 166 50", JYV, 3) + '<circle cx="152" cy="52" r="8" fill="' + JYD + '" stroke="' + JYG + '" stroke-width="2.5"/>' + P("M146 58C134 74 144 84 134 96C154 88 152 70 158 60Z", JYV) + P("M146 214h12l-6 18Z", G);
    gl += '<circle cx="152" cy="114" r="9" fill="' + G + '" stroke="' + JYD + '" stroke-width="2"/>';
    b += '<g class="jyw" style="transform-origin:152px 114px">' + gl + "</g>";
    /* crawling arcs over the armour */
    if (C.rich) for (i = 0; i < 5; i++) C_arc(i);
    function C_arc(i) { var p = C.zig(40 + i * 28, 60 + (i % 3) * 34, 62 + i * 24, 112 + (i % 2) * 44, 9, 5); b += "<g" + C.an("jyFlash", at + 240 + i * 190, 620) + ">" + L(p, JYV, 6, ' opacity=".5"') + L(p, "#fff", 1.4) + "</g>"; }
    C.out += '<g transform="translate(' + n(cx - 100 * s) + " " + n(top) + ") scale(" + n(s * 1000) / 1000 + ')"><g class="jyl" style="transform-origin:100px 230px;animation:jyLord ' + Math.round(d * C.k) + "ms ease-out " + Math.round(at * C.k) + 'ms both">' + b + "</g></g>";
    return { tipX: cx + 52 * s, tipY: top + 4 * s, s: s };
  }
  /* swings the glaive of the node just spawned */
  function jySwing(E, frames, dur) {
    E.later(0, function () {
      var all = E.layerBox && E.layerBox.querySelectorAll(".fx-jy .jyw"), w = all && all[all.length - 1];
      if (E.L.rich && w && w.animate) w.animate(frames, { duration: E.d(dur), fill: "forwards", easing: "linear" });
    });
  }
  function jyMidX(ts, W) { var s = 0; ts.forEach(function (t) { s += t.cx; }); return ts.length ? s / ts.length : W / 2; }

  /* Rifting Zenith: gather -> seals -> darkening sky -> command (the pillars are the per-hit impacts). */
  function jySkill(E, a, ts) {
    var C = jyCanvas(E, 2000), i, ang, x, y, r = Math.max(62, a.w * 0.9);
    C.veil(0, 1900, 0.5);
    C.cloud(Math.max(18, E.H * 0.05), 80, 1800, Math.min(110, E.W * 0.17));
    C.seal(a.cx, a.cy + a.h * 0.3, r * 1.25, 0.42, 0, 1500, 1);
    C.seal(a.cx, a.cy, r * 0.8, 1, 120, 900, -1);
    for (i = 0; i < (C.rich ? 9 : 4); i++) { ang = i / 9 * 6.283 + E.rnd() * 0.4; x = a.cx + Math.cos(ang) * r * 1.7; y = a.cy + Math.sin(ang) * r * 1.4; C.bolt(x, y, a.cx, a.cy, 1.5, 40 + i * 45, 320, 1); }
    C.glow(a.cx, a.cy, r, r, 240, 620);
    C.sparks(a.cx, a.cy + 10, 16, r * 1.5, 220, 800, true);
    C.bolt(a.cx, a.cy - a.h * 0.2, a.cx + (jyMidX(ts, E.W) - a.cx) * 0.4, Math.max(20, E.H * 0.05), 4, 460, 460, 4);
    ts.forEach(function (t, k) { C.seal(t.cx, t.cy + t.h * 0.3, Math.max(40, t.w * 0.62), 0.4, 420 + k * 70, 1100, k % 2 ? -1 : 1); });
    C.spawn();
  }
  /* Lightbringer: flash -> thunderclouds -> Lightning-Lord -> raised glaive -> seals -> divine strike -> aftershocks. */
  function jyUlt(E, a, ts, name) {
    var C = jyCanvas(E, 3200), n = C.n, W = E.W, H = E.H, i, x, y, ang, mx = jyMidX(ts, W), my = 0;
    ts.forEach(function (t) { my += t.cy; }); my = ts.length ? my / ts.length : H / 2;
    var h = Math.min(H * 0.82, W * 1.05, 520), cx = Math.max(h * 0.4, Math.min(W - h * 0.4, a.cx + (W / 2 - a.cx) * 0.6)), top = Math.max(h * 0.1, Math.min(H - h - 4, (my + a.cy) / 2 - h * 0.55));
    C.veil(0, 3150, 0.68);
    if (E.L.flash) C.g("jyFlash", 0, 340, '<rect width="' + n(W) + '" height="' + n(H) + '" fill="#ffdf75" opacity=".42"/>');
    C.cloud(H * 0.06, 120, 2950, Math.min(150, W * 0.24));
    C.cloud(H * 0.17, 300, 2700, Math.min(110, W * 0.18));
    for (i = 0; i < (C.rich ? 5 : 0); i++) { x = W * (0.08 + E.rnd() * 0.84); C.bolt(x, 0, x + (E.rnd() - 0.5) * 120, H * (0.16 + E.rnd() * 0.14), 1.6, 320 + i * 190, 300, 2); }
    C.seal(cx, top + h * 0.3, h * 0.44, 1, 420, 2300, 1);
    C.seal(cx, top + h * 0.3, h * 0.27, 1, 640, 2000, -1);
    C.seal(mx, my, Math.min(W * 0.44, 300), 0.4, 950, 1900, -1);
    var lord = jyLord(C, cx, top, h, 260, 2650, []);
    /* lightning converging on the raised blade */
    var tx = lord.tipX, ty = lord.tipY;
    for (i = 0; i < (C.rich ? 9 : 4); i++) { ang = -3.14 + i / 9 * 6.283; C.bolt(tx + Math.cos(ang) * h * 0.5, ty + Math.sin(ang) * h * 0.34, tx, ty, 1.5, 880 + i * 60, 330, 1); }
    C.glow(tx, ty, h * 0.22, h * 0.22, 1000, 700);
    /* divine slash: tapered crescent plus the descending judgement bolt */
    var R = h * 0.62, sx = cx, sy = top + h * 0.47;
    C.g("jyFlash", 1540, 520, C.path("M" + n(sx + R * 0.45) + " " + n(sy - R * 0.82) + "C" + n(sx - R * 0.9) + " " + n(sy - R * 0.9) + " " + n(sx - R * 1.15) + " " + n(sy + R * 0.1) + " " + n(sx - R * 0.55) + " " + n(sy + R * 0.7) + "C" + n(sx - R * 0.8) + " " + n(sy - R * 0.1) + " " + n(sx - R * 0.45) + " " + n(sy - R * 0.55) + " " + n(sx + R * 0.45) + " " + n(sy - R * 0.82) + "Z", JYW, ' stroke="' + JYV + '" stroke-width="9" stroke-opacity=".7"'));
    C.bolt(mx, -10, mx, my, 9, 1600, 620, 8);
    C.bolt(tx - h * 0.3, ty + h * 0.1, mx, my, 5, 1610, 500, 4);
    /* team-wide explosion */
    C.glow(mx, my, Math.min(W * 0.62, 460), Math.min(H * 0.34, 260), 1680, 900);
    C.glow(mx, my, Math.min(W * 0.3, 210), Math.min(H * 0.3, 220), 1720, 620);
    for (i = 0; i < (C.rich ? 4 : 1); i++) C.ring(mx, my, W * (0.3 + i * 0.14), W * (0.11 + i * 0.05), i % 2 ? "#b78bff" : JYG, 6 - i, 1690 + i * 170, 720);
    C.cracks(mx, my + 30, Math.min(W * 0.48, 320), 1700, 1400);
    ts.forEach(function (t, k) {
      var at = 1900 + k * 110;
      C.bolt(t.cx + (k % 2 ? 34 : -34), -8, t.cx, t.cy, 3.4, at, 420, 3);
      C.ring(t.cx, t.cy + t.h * 0.3, t.w * 0.8, t.w * 0.28, JYG, 3, at, 520);
      C.bolt(t.cx, t.cy, mx, my, 1.4, at + 260, 420, 1);
    });
    C.sparks(mx, my, 40, Math.min(W * 0.5, 330), 1700, 1100);
    C.sparks(mx, my + 40, 24, 180, 2250, 850, true);
    /* title */
    C.g("jyHold", 180, 1300, '<g font-family="Segoe UI,system-ui,sans-serif" font-weight="900" text-anchor="middle" stroke="#1a0838" stroke-width="5" paint-order="stroke"><text x="' + n(W / 2) + '" y="' + n(H * 0.86) + '" font-size="' + n(Math.min(38, W * 0.08)) + '" fill="#ffd34d" letter-spacing="4">' + esc(name).toUpperCase() + '</text><text x="' + n(W / 2) + '" y="' + n(H * 0.86 + 22) + '" font-size="13" fill="#e2d0ff" letter-spacing="3">DIVINE GENERAL · JING YUAN</text></g>');
    C.spawn("jy-ult");
    jySwing(E, [{ transform: "rotate(0deg)", offset: 0 }, { transform: "rotate(0deg)", offset: 0.18 }, { transform: "rotate(22deg)", offset: 0.4 }, { transform: "rotate(30deg)", offset: 0.55 }, { transform: "rotate(-112deg)", offset: 0.62 }, { transform: "rotate(-100deg)", offset: 1 }], 2750);
    jyShake(E, 1700, 9, 420); jyShake(E, 2150, 4, 260);
  }
  /* Lightning-Lord's own attack: it manifests over the field and swings once per logged main hit. */
  function jyLordAttack(E, ts, times, label) {
    var n = times.length, last = n ? times[n - 1] : 600, dur = Math.min(3000, last + 620), C = jyCanvas(E, dur), W = E.W, H = E.H, i, x;
    var h = Math.min(H * 0.46, W * 0.7, 300), cx = Math.max(h * 0.5, Math.min(W - h * 0.5, jyMidX(ts, W))), top = h * 0.11 + 2;
    C.veil(0, dur, Math.min(0.55, 0.2 + n * 0.035));
    C.cloud(Math.max(14, H * 0.04), 0, dur, Math.min(60 + n * 9, W * 0.22));
    if (n >= 6) C.cloud(H * 0.15, 200, dur - 200, Math.min(40 + n * 7, W * 0.17));
    C.seal(cx, top + h * 0.34, h * (0.38 + n * 0.012), 1, 0, dur, 1);
    var lord = jyLord(C, cx, top, h, 0, dur, times);
    C.bolt(cx, -10, cx, top + h * 0.3, 2 + n * 0.3, 0, 420, 3);
    /* swing arcs; the sky storm grows with the hit count */
    times.forEach(function (at, k) {
      var dir = k % 2 ? 1 : -1, r = h * (0.4 + k * 0.012);
      C.g("jyFlash", at - 50, 230, C.line("M" + C.n(cx - dir * r) + " " + C.n(top + h * 0.12) + "Q" + C.n(cx + dir * r * 0.2) + " " + C.n(top + h * 0.1) + " " + C.n(cx + dir * r) + " " + C.n(top + h * 0.78), JYW, 3 + k * 0.5) + C.line("M" + C.n(cx - dir * r * 0.9) + " " + C.n(top + h * 0.2) + "Q" + C.n(cx + dir * r * 0.3) + " " + C.n(top + h * 0.2) + " " + C.n(cx + dir * r * 0.95) + " " + C.n(top + h * 0.86), JYV, 7 + k, ' opacity=".5"'));
      if (C.rich && n >= 8 && k > 1) { x = W * (0.06 + E.rnd() * 0.88); C.bolt(x, 0, x + (E.rnd() - 0.5) * 90, H * (0.2 + E.rnd() * 0.25), 1 + k * 0.16, at + 40, 260, 2); }
    });
    if (times.length) { var end = times[times.length - 1], mx = jyMidX(ts, W), my = ts.length ? ts.reduce(function (sum, t) { return sum + t.cy; }, 0) / ts.length : H / 2; C.glow(mx, my, W * 0.5, H * 0.32, end, 650); for (i = 0; i < 3; i++) C.ring(mx, my, W * (0.25 + i * 0.2), H * (0.1 + i * 0.08), i % 2 ? "#4dd8ff" : "#ffd34d", 7 - i, end + i * 90, 650); C.sparks(mx, my, C.rich ? 28 : 8, W * 0.5, end, 700); }
    if (n) { C.glow(lord.tipX, lord.tipY, h * 0.3, h * 0.3, last - 260, 380); for (i = 0; i < (C.rich ? 5 : 0); i++) C.bolt(lord.tipX + Math.cos(i * 1.26) * h * 0.4, lord.tipY + Math.sin(i * 1.26) * h * 0.3, lord.tipX, lord.tipY, 1.5, last - 270 + i * 25, 250, 1); }
    C.g("jyHold", 0, dur, '<text x="' + C.n(cx) + '" y="' + C.n(top + h + 6) + '" text-anchor="middle" font-family="Segoe UI,system-ui,sans-serif" font-weight="900" font-size="12" letter-spacing="3" fill="#ffd34d" stroke="#1a0838" stroke-width="4" paint-order="stroke">' + esc(label).toUpperCase() + " · " + n + " STRIKE" + (n === 1 ? "" : "S") + "</text>");
    if (times.length >= 10) { C.veil(0, dur, 0.4); for (i = 0; i < (C.rich ? 8 : 3); i++) C.bolt(W * (i + 0.5) / 8, 0, W * (i + 0.5) / 8, H * 0.35, 3, i * 60, 450, 3); C.ring(W / 2, H * 0.6, W * 0.6, H * 0.22, "#ffd34d", 7, times[times.length - 1], 700); C.glow(W / 2, H * 0.55, W * 0.45, H * 0.3, times[times.length - 1], 600); }
    C.spawn("fx-summon jy-lord");
    var frames = [{ transform: "rotate(0deg)", offset: 0 }], prev = 0;
    times.forEach(function (at, k) {
      var up = Math.max(prev + 1, at - (k === n - 1 ? 200 : 70)), hit = Math.max(up + 1, at + 40);
      frames.push({ transform: "rotate(" + (k === n - 1 ? 42 : 20) + "deg)", offset: Math.min(1, up / dur) }, { transform: "rotate(" + (k === n - 1 ? -125 : -70 - (k % 2) * 25) + "deg)", offset: Math.min(1, hit / dur) }); prev = hit;
    });
    frames.push({ transform: "rotate(-40deg)", offset: 1 });
    jySwing(E, frames, dur);
    return { x: lord.tipX, y: lord.tipY, cx: lord.tipX, cy: lord.tipY };
  }
  function jyExtra(E, a, cat) {
    var C = jyCanvas(E, cat === "skill" ? 1700 : 700), W = E.W, H = E.H, i, x, n = C.rich ? 9 : 4;
    if (cat === "basic") {
      C.g("jyFlash", 0, 420, C.path("M" + (a.cx - 55) + " " + (a.cy - 45) + "Q" + (a.cx + 75) + " " + (a.cy - 20) + " " + (a.cx - 30) + " " + (a.cy + 55) + "Q" + (a.cx + 40) + " " + (a.cy - 5) + " " + (a.cx - 55) + " " + (a.cy - 45) + "Z", "#ffd34d", ' stroke="#8a4dff" stroke-width="4"'));
      C.bolt(a.cx - 45, a.cy + 45, a.cx + 45, a.cy - 45, 1.6, 40, 380, 2);
    } else if (cat === "skill") {
      C.veil(0, 1600, 0.45);
      for (i = 0; i < n; i++) { x = W * (i + 0.5) / n; C.bolt(x + (E.rnd() - 0.5) * 80, 0, x, H * (0.45 + E.rnd() * 0.3), 1.5 + (i % 3), 120 + i * 90, 420, 3); C.sparks(x, H * 0.62, 5, 50, 180 + i * 90, 500); }
      for (i = 0; i < 3; i++) C.ring(W / 2, H * 0.62, W * (0.22 + i * 0.14), H * (0.06 + i * 0.04), i % 2 ? "#8a4dff" : "#ffd34d", 4, 250 + i * 250, 750);
    } else if (C.rich && document.body.animate) {
      var d = document.createElement("div"); d.setAttribute("aria-hidden", "true");
      d.style.cssText = "position:fixed;inset:0;z-index:29;pointer-events:none;mix-blend-mode:screen;background:radial-gradient(circle at 50% 35%,#ffd34d99,#6b2fd088 40%,#0878c066 70%,#08001a66)";
      (document.getElementById("gaBattle") || document.body).appendChild(d);
      d.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { opacity: 0.55, offset: 0.75 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }], { duration: E.d(3200) }).onfinish = function () { d.remove(); };
    }
    C.spawn();
  }
  Fx.cast.jingyuan = function (E, P, a, o) {
    var C = jyCanvas(E, 600), i;
    jyExtra(E, a, o.cat === "ultimate" ? "ult" : o.cat);
    C.seal(a.cx, a.cy + a.h * 0.3, Math.max(46, a.w * 0.7), 0.4, 0, 520, 1);
    for (i = 0; i < 3; i++) C.bolt(a.cx + (i - 1) * 46, a.cy - 50, a.cx, a.cy, 1.2, i * 50, 260, 0);
    C.spawn();
  };
  Fx.trail.jingyuan = function (E, P, a, t, o) {
    var C = jyCanvas(E, 560);
    C.bolt(a.cx, a.cy, t.cx, t.cy, o.summon ? 2.4 + (o.tier || 0) * 0.32 + (o.final ? 2 : 0) : 2, 0, o.final ? 520 : 320, o.summon ? 2 + Math.floor((o.tier || 0) / 3) : 1);
    C.spawn();
  };
  Fx.impact.jingyuan = function (E, P, t, o) {
    var C = jyCanvas(E, o.final ? 1200 : 900), x = t.cx, y = t.cy, gy = t.cy + t.h * 0.3, w = Math.max(56, t.w), tier = o.tier || 0, big = o.final || o.big;
    if (o.splash) {   /* small secondary electricity on neighbours */
      if (o.from) C.bolt(o.from.cx, o.from.cy, x, y, 1.1, 0, 300, 1);
      C.glow(x, y, w * 0.36, w * 0.36, 20, 300, true); C.ring(x, y, w * 0.45, w * 0.3, "#b78bff", 2, 20, 340); C.sparks(x, y, 5, 40, 20, 420);
      C.spawn(); return;
    }
    if (o.summon) {
      C.bolt(x + (tier % 2 ? 40 : -40), -10, x, y, 1.6 + tier * 0.34 + (o.final ? 4 : 0), 0, o.final ? 560 : 340, o.final ? 6 : 1 + Math.floor(tier / 3));
    } else if (o.cat === "skill" || o.cat === "ultimate") {
      var bw = w * (big ? 0.34 : 0.26);
      C.g("jyFlash", 0, 520, C.path("M" + C.n(x - bw * 0.35) + " 0H" + C.n(x + bw * 0.35) + "L" + C.n(x + bw) + " " + C.n(gy) + "H" + C.n(x - bw) + "Z", JYV, ' opacity=".35"') + C.path("M" + C.n(x - bw * 0.12) + " 0H" + C.n(x + bw * 0.12) + "L" + C.n(x + bw * 0.4) + " " + C.n(gy) + "H" + C.n(x - bw * 0.4) + "Z", JYG, ' opacity=".55"'));
      C.bolt(x + (E.rnd() - 0.5) * 50, -10, x, gy, big ? 5.5 : 4.2, 0, 460, 5);
      C.bolt(x - w * 0.6, gy, x + w * 0.6, gy - 8, 1.3, 140, 420, 1);
    } else C.bolt(x + 8, Math.max(0, y - 150), x, y, 2.6, 0, 320, 2);
    C.glow(x, y, w * (big ? 1 : 0.65), w * (big ? 0.85 : 0.58), 0, o.final ? 620 : 380);
    C.ring(x, gy, w * (big ? 1.3 : 0.85), w * (big ? 0.46 : 0.3), JYG, big ? 5 : 3, 30, big ? 640 : 460);
    if (o.cat !== "basic") C.cracks(x, gy, w * (big ? 1.1 : 0.75), 40, o.final ? 1100 : 820);
    C.sparks(x, y, big ? 18 : 9 + Math.round(tier / 2), w * (big ? 1.4 : 0.9), 30, 620);
    if (o.final) { C.ring(x, y, w * 1.9, w * 1.1, "#b78bff", 4, 140, 700); C.seal(x, gy, w * 1.05, 0.4, 30, 900, 1); }
    if (o.crit && C.rich) C.bolt(x - w * 0.5, y + 8, x + w * 0.5, y - 10, 1.4, 60, 300, 1);
    C.spawn();
  };
  Fx.ult.jingyuan = function (E, P, a, ts) { jyShake(E, 0, 6, 300); };   /* the strike itself is drawn by jyUlt on the same clock */
  Fx.resource.jingyuan = function (E, P, t, g) {
    var C = jyCanvas(E, 1100), now = g.after || 3, strong = g.amount >= 3, i, a, r = Math.max(44, t.w * (strong ? 0.82 : 0.66));
    for (i = 0; i < (C.rich ? Math.min(10, now) : 3); i++) { a = i / Math.min(10, now) * 6.283; C.bolt(t.cx + Math.cos(a) * r * 1.25, t.cy + Math.sin(a) * r, t.cx, t.cy, (strong ? 1.7 : 1) + now * 0.08, i * 40, 420, strong ? 1 : 0); }
    C.ring(t.cx, t.cy, r, r * 0.75, JYG, strong ? 4 : 2, 240, 600);
    if (strong) { C.seal(t.cx, t.cy, r, 1, 100, 900, -1); C.bolt(t.cx, 0, t.cx, t.cy, 3.5, 260, 460, 3); }
    C.glow(t.cx, t.cy, r * 0.8, r * 0.8, 260, 520, !strong);
    C.sparks(t.cx, t.cy, strong ? 14 : 8, r, 280, 700, true);
    C.spawn();
  };
  Fx.summon.jingyuan = function (E, P, owner, label) {
    var C = jyCanvas(E, 1200), h = Math.min(190, E.W * 0.45), y = Math.max(h * 0.12, owner.y - h * 0.8), x = Math.max(h * 0.5, Math.min(E.W - h * 0.5, owner.cx));
    C.bolt(x, -10, x, y + h * 0.5, 4, 0, 520, 4); C.seal(x, y + h * 0.4, h * 0.42, 1, 0, 1150, 1); jyLord(C, x, y, h, 60, 1100, []);
    C.spawn("fx-summon");
    return { x: x, y: y, cx: x, cy: y + h * 0.3 };
  };

  /* ---- Jinhsi: white / gold / pale cyan, flowing light trails, dragon motif, celestial circles ---- */
  Fx.cast.jinhsi = function (E, P, a, o) { var c = P.colors; circle(E, a.cx, a.cy, c.accent, o.cat === "basic" ? 80 : 110, 520, 100); if (o.enh) circle(E, a.cx, a.cy, c.sub, 150, 640, -120); };
  Fx.trail.jinhsi = function (E, P, a, t, o) {
    var c = P.colors; flow(E, a, t, c.main, c.accent, o.cat === "basic" ? 4 : 6, o.cat === "basic" ? 360 : 460, 0.3);
    if (o.cat !== "basic" || o.enh) flow(E, a, t, c.sub, c.main, 3, 420, -0.3);
    burst(E, a.cx, a.cy, 5, { colors: [c.main, c.sub, c.accent], dist: 44, shape: "orb", size: 5 });
  };
  Fx.impact.jinhsi = function (E, P, t, o) {
    var c = P.colors; circle(E, t.cx, t.cy, c.accent, o.big ? 150 : 100, 640, 130); ring(E, t.cx, t.cy, c.sub, o.big ? 120 : 76, 420);
    flash(E, t.cx, t.cy, c.main, 110, 340); pillar(E, t.cx, t.cy + 16, c.main, o.big ? 40 : 24, o.big ? 200 : 140, 440);
    burst(E, t.cx, t.cy, o.big ? 14 : 8, { colors: [c.main, c.sub, c.accent], dist: 60, shape: "orb", size: 6 });
  };
  Fx.ult.jinhsi = function (E, P, a, ts) {
    var c = P.colors; circle(E, a.cx, a.cy, c.accent, 300, 900, 160); circle(E, a.cx, a.cy, c.sub, 200, 900, -200);
    ts.forEach(function (t, i) { E.later(E.d(i * 80), function () { flow(E, a, t, c.main, c.accent, 7, 520, i % 2 ? 0.34 : -0.34); }); });
  };
  Fx.resource.jinhsi = function (E, P, t, g) {
    var c = P.colors; circle(E, t.cx, t.cy, c.sub, Math.max(70, t.w * 0.8), 620, 90);
    burst(E, t.cx, t.cy + 8, 7, { colors: [c.main, c.sub, c.accent], dist: 44, shape: "orb", up: true, angle: -1.57, spread: 1.6, size: 5 });
    if (g.full) { circle(E, t.cx, t.cy, c.accent, 150, 820, -150); banner(E, t.cx, t.y + 6, "Incandescence full", c.sub, 1200); }
  };

  /* ---- shared recipes: heal / shield / buff / debuff / defeat / energy ---- */
  function healFx(E, t) { ring(E, t.cx, t.cy, "#7dffb0", 90, 520); burst(E, t.cx, t.cy + 10, 9, { colors: ["#7dffb0", "#d6ffe6", "#fff"], dist: 52, shape: "dia", up: true, angle: -1.57, spread: 1.6, size: 6 }); }
  function shieldFx(E, t, col) { circle(E, t.cx, t.cy, col || "#7fe8ff", Math.max(80, t.w * 0.9), 640, 0, HEXAGON); flash(E, t.cx, t.cy, col || "#7fe8ff", 100, 300); }
  function auraFx(E, t, up, c) { ring(E, t.cx, t.cy, c, 80, 460); arrows(E, t.cx, t.cy, up, c); }
  function defeatFx(E, t, P) { var c = (P || Profiles.get()).colors; ring(E, t.cx, t.cy, "#aaa", 100, 520); burst(E, t.cx, t.cy, 14, { colors: [c.main, "#888", "#ddd"], dist: 70, shape: "shard", size: 6 }); }
  function energyFx(E, t, col) { burst(E, t.cx, t.cy + 10, 5, { colors: [col, "#fff"], dist: 34, shape: "orb", up: true, angle: -1.57, spread: 1.4, size: 4 }); }
  Fx.heal = healFx; Fx.shield = shieldFx; Fx.aura = auraFx; Fx.defeat = defeatFx; Fx.energy = energyFx;

  /* ---- ultimate cut-in + energy gathering (character specific through the profile) ---- */
  function cutin(E, P, g, a) {
    var name = g.actorChar ? g.actorChar.characterName : "", html = '<i class="cb"></i><i class="cs"></i><b class="cn">' + esc(name) + '</b><span class="cu">' + esc(g.skillName) + "</span>";
    E.s.spawn("fx-cut bg-" + (P.ult && P.ult.bg || "generic"), 0, 0, { dur: E.d(1500), vars: { "--c": P.colors.main, "--c2": P.colors.core }, html: html });
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function gather(E, P, a, dur) {
    var n = Math.round(14 * E.L.particles), cols = [P.colors.main, P.colors.sub, P.colors.core], i;
    for (i = 0; i < n; i++) { var ang = i / n * 6.2832 + E.rnd(), dist = 90 + E.rnd() * 60; E.s.spawn("fx-gather", a.cx, a.cy, { dur: E.d(dur * (0.75 + E.rnd() * 0.25)), vars: { "--dx": Math.round(Math.cos(ang) * dist) + "px", "--dy": Math.round(Math.sin(ang) * dist) + "px", "--c": cols[i % 3], "--sz": Math.round(5 + E.rnd() * 4) + "px" } }); }
    ring(E, a.cx, a.cy, P.colors.main, 190, dur, "in");
  }
  Fx.cutin = cutin; Fx.gather = gather;

  /* Phase 8B: Kafka - electric threads, magenta / violet / electric blue. */
  var KBLUE = "#4fd8ff";
  Fx.cast.kafka = function (E, P, a, o) { ring(E, a.cx, a.cy, P.colors.sub, 90, 320, "in"); burst(E, a.cx, a.cy, o.cat === "basic" ? 4 : 8, { colors: [P.colors.main, KBLUE], dist: 40, shape: "dia", size: 4 }); };
  Fx.trail.kafka = function (E, P, a, t, o) {
    var c = P.colors;
    if (o.cat === "basic") { bolt(E, a.cx, a.cy, t.cx, t.cy, c.core, c.sub, 3, 220, 18); return; }
    [-0.3, 0.12, 0.34].forEach(function (b, i) { flow(E, a, t, i === 1 ? KBLUE : c.main, c.sub, 2, 420, b); });
  };
  Fx.impact.kafka = function (E, P, t, o) {
    var c = P.colors, s = o.splash ? 0.6 : 1;
    ring(E, t.cx, t.cy, c.sub, 80 * s, 320);
    bolt(E, t.cx - 30 * s, t.cy - 24 * s, t.cx + 26 * s, t.cy + 22 * s, c.core, c.main, 3, 240, 10);
    burst(E, t.cx, t.cy, o.splash ? 3 : 6, { colors: [c.main, c.sub], dist: 46 * s, shape: "dia", size: 4 });
  };
  Fx.ult.kafka = function (E, P, a, ts) {
    var c = P.colors, d = root.document;
    if (E.L.overlays && d && d.body.animate) {
      var v = d.createElement("div"); v.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:29;background:radial-gradient(circle,#3b0a5a55,#0d0220dd)";
      (d.getElementById("gaBattle") || d.body).appendChild(v); v.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], 1300).onfinish = function () { v.remove(); };
    }
    ts.forEach(function (t) { flow(E, a, t, c.main, c.sub, 2, 700, 0.3); flow(E, a, t, KBLUE, c.sub, 2, 700, -0.3); });
    E.later(E.d(450), function () { ts.forEach(function (t) { bolt(E, t.cx + 20, 0, t.cx, t.cy, c.core, c.sub, 5, 420, 24); ring(E, t.cx, t.cy, c.main, 140, 500); flash(E, t.cx, t.cy, c.main, 120, 300); }); });
  };

  /* Phase 8C: gold coins, turquoise Imaginary energy */
  Fx.cast.aventurine = function (E, P, a) { ring(E, a.cx, a.cy, P.colors.sub, 90, 320, "in"); burst(E, a.cx, a.cy, 6, { colors: [P.colors.main, P.colors.sub] }); };
  Fx.trail.aventurine = function (E, P, a, t) { flow(E, a, t, P.colors.main, P.colors.core, 2, 420, 0.25); };
  Fx.impact.aventurine = function (E, P, t) { flash(E, t.cx, t.cy, P.colors.main, 90, 260); ring(E, t.cx, t.cy, P.colors.sub, 80, 360); burst(E, t.cx, t.cy, 8, { colors: [P.colors.main, P.colors.core], shape: "dia", size: 6, dist: 46 }); };
  Fx.ult.aventurine = function (E, P, a, ts) {
    var d = root.document; if (E.L.overlays && d && d.body.animate) { var w = d.createElement("div");
      w.style.cssText = "position:fixed;left:50%;top:42%;width:190px;height:190px;margin:-95px;border-radius:50%;pointer-events:none;z-index:29;border:6px solid #f0c24b;background:repeating-conic-gradient(#f0c24bcc 0 22.5deg,#0e5a4ecc 0 45deg);box-shadow:0 0 0 100vmax #1d160099";
      (d.getElementById("gaBattle") || d.body).appendChild(w); w.animate([{ opacity: 0, transform: "rotate(0deg) scale(.5)" }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0, transform: "rotate(900deg) scale(1.15)" }], { duration: 1100, easing: "ease-out" }).onfinish = function () { w.remove(); }; }
    E.later(E.d(650), function () { ts.forEach(function (t) { flash(E, t.cx, t.cy, P.colors.core, 160, 320); ring(E, t.cx, t.cy, P.colors.main, 150, 500); }); });
  };

  /* ---- register the four playable characters ---- */
  Profiles.register("hsr.acheron", { label: "Acheron", colors: { main: "#a43bff", sub: "#ff2e5f", core: "#ffe2f4", dark: "#17041f" }, cast: "acheron", trail: "acheron", impact: "acheron", ult: { bg: "rift", release: "acheron" },
    resources: { stacks: { fx: "acheron", label: "Slashed Dream" } } });
  Profiles.register("hsr.firefly", { label: "Firefly", colors: { main: "#ff6a2a", sub: "#ffc04d", core: "#fff3df", dark: "#220305" }, cast: "firefly", trail: "firefly", impact: "firefly", ult: { bg: "flare", release: "firefly" },
    states: { complete_combustion: { fx: "firefly" } } });
  Profiles.register("hsr.jing-yuan", { label: "Jing Yuan", colors: { main: "#ffd34d", sub: "#fff3b0", core: "#ffffff", dark: "#2a1c00" }, cast: "jingyuan", trail: "jingyuan", impact: "jingyuan", ult: { bg: "thunder", release: "jingyuan" }, summon: "jingyuan",
    resources: { summon_hits: { fx: "jingyuan", label: "Lightning hits" } } });
  /* ===== Jinhsi VFX: one pooled SVG per action; the stage clears it on skip/cancel ===== */
  var jhN = 0;
  function jhSeq(E, mode, a, ts, stacks) {
    var id = "jh" + (++jhN), k = E.d(1000) / 1000, rich = E.L.rich, W = E.W, H = E.H, o = "", defs, i;
    var G = "#ffd77a", C = "#8fe8ff", WH = "#fffdf0", r = Math.max(46, a.w * 0.8), q = (W < 620 ? 0.6 : 1) * E.L.particles * gq();
    var tier = Math.max(0, Math.min(3, stacks - 3)), tx = 0, ty = 0, dragonNo = 0;
    ts.forEach(function (t) { tx += t.cx / ts.length; ty += t.cy / ts.length; }); if (!ts.length) { tx = a.cx; ty = a.cy; }
    function n(v) { return Math.round(v * 10) / 10; }
    function an(name, at, d, ease) { return ' style="animation:' + name + " " + Math.round(d * k) + "ms " + (ease || "linear") + " " + Math.round(at * k) + 'ms both"'; }
    function put(x, y, name, at, d, body, ease, vars) { o += '<g transform="translate(' + n(x) + " " + n(y) + ')"><g' + an(name, at, d, ease).replace('style="', 'style="' + (vars || "")) + ">" + body + "</g></g>"; }
    function path(d, c, w, x) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + n(w) + '" stroke-linecap="round"' + (x || "") + "/>"; }
    function circ(R, c, w, x) { return '<circle r="' + n(R) + '" fill="none" stroke="' + c + '" stroke-width="' + w + '"' + (x || "") + "/>"; }
    function orb(R) { return '<circle r="' + n(R) + '" fill="url(#' + id + 'o)"/>'; }
    function ring(x, y, R, sq, at, d, dir) {
      var b = circ(R, G, 2) + circ(R * 0.9, C, 1, ' stroke-dasharray="12 5 2 5"') + circ(R * 0.62, WH, 0.8), j, h = R * 0.44;
      for (j = 0; j < 3; j++) b += '<rect x="' + n(-h) + '" y="' + n(-h) + '" width="' + n(2 * h) + '" height="' + n(2 * h) + '" fill="none" stroke="' + G + '" stroke-width=".8" transform="rotate(' + j * 30 + ')"/>';
      for (j = 0; j < 12; j++) b += '<path transform="rotate(' + j * 30 + ')" d="M0 ' + n(-R * 0.9) + "l" + n(R * 0.05) + " " + n(R * 0.09) + "l" + n(-R * 0.05) + " " + n(R * 0.09) + "l" + n(-R * 0.05) + " " + n(-R * 0.09) + 'Z" fill="' + (j % 3 ? G : WH) + '"/>';
      put(x, y, "jhIn", at, d, '<g transform="scale(1 ' + sq + ')"><g class="jh-spin' + (dir < 0 ? " rev" : "") + '">' + b + "</g></g>");
    }
    function motes(x, y, count, dist, at, d, gather) {
      for (var j = 0, m = Math.round(count * q); j < m; j++) {
        var g = E.rnd() * 6.283, R = dist * (0.4 + E.rnd() * 0.7), s = 2 + E.rnd() * 4;
        put(x, y, gather ? "jhSuck" : "jhFly", at + E.rnd() * 160, d, '<path d="M0 ' + n(-s * 2) + "L" + n(s * 0.6) + " 0L0 " + n(s * 2) + "L" + n(-s * 0.6) + ' 0Z" fill="' + [G, WH, C][j % 3] + '"/>', "ease-out", "--x:" + n(Math.cos(g) * R) + "px;--y:" + n(Math.sin(g) * R) + "px;");
      }
    }
    function helix(x, y, R, at, d) {
      [[C, 1], [G, -1]].forEach(function (c) {
        var p = "M" + n(x) + " " + n(y + R), j; for (j = 1; j <= 24; j++) p += "L" + n(x + Math.sin(j / 3.6) * c[1] * R * (1 - j / 34)) + " " + n(y + R - j * R / 11);
        o += "<g" + an("jhIn", at, d) + ">" + path(p, c[0], 2.5, ' pathLength="1" class="jh-dash"' + an("jhDraw", at, d * 0.7)) + "</g>";
      });
    }
    function crescent(R, ang, tint) {
      var d = "M" + n(-R * 0.3) + " " + n(-R) + "Q" + n(R * 1.15) + " 0 " + n(-R * 0.3) + " " + n(R) + "Q" + n(R * 0.45) + " 0 " + n(-R * 0.3) + " " + n(-R) + "Z";
      return '<g transform="rotate(' + n(ang) + ')"><path d="' + d + '" fill="' + (tint || C) + '" opacity=".35" transform="translate(' + n(-R * 0.45) + ' 0) scale(1.15)"/><path d="' + d + '" fill="' + G + '" transform="scale(1.06)"/><path d="' + d + '" fill="' + WH + '" transform="scale(.82)"/></g>';
    }
    function burst(x, y, R, at) {
      var rays = "", j; for (j = 0; j < 14; j++) rays += '<path transform="rotate(' + n(j * 25.7) + ')" d="M' + n(-R * 0.06) + " 0L0 " + n(-R * (j % 2 ? 1.1 : 1.8)) + "L" + n(R * 0.06) + ' 0Z" fill="' + (j % 2 ? C : WH) + '"/>';
      put(x, y, "jhPop", at, 620, rays + orb(R), "ease-out");
      put(x, y, "jhPop", at + 60, 700, circ(R * 1.1, G, 4) + circ(R * 0.85, C, 2), "ease-out");
      put(x, y + R * 0.4, "jhPop", at + 140, 760, '<g transform="scale(1 .34)">' + circ(R * 1.4, WH, 3) + circ(R * 1.7, G, 1.5, ' stroke-dasharray="14 8"') + "</g>", "ease-out");
      motes(x, y, 14, R * 1.8, at, 800);
    }
    /* Sentinel Jue: tapered serpentine body revealed along its spine, head rides the same path */
    function dragon(pts, w, at, draw, life) {
      var L = [], R = [], scales = "", mane = "", N = pts.length - 1, j, p, q2, dx, dy, l, nx, ny, hw, spine = "";
      for (j = 0; j <= N; j++) {
        p = pts[j]; q2 = pts[j < N ? j + 1 : j - 1]; dx = (q2[0] - p[0]) * (j < N ? 1 : -1); dy = (q2[1] - p[1]) * (j < N ? 1 : -1); l = Math.hypot(dx, dy) || 1; nx = -dy / l; ny = dx / l;
        hw = w * (0.12 + 0.88 * Math.min(1, j / N * 1.7));
        L.push(n(p[0] + nx * hw) + " " + n(p[1] + ny * hw)); R.unshift(n(p[0] - nx * hw) + " " + n(p[1] - ny * hw)); spine += (j ? "L" : "M") + n(p[0]) + " " + n(p[1]);
        if (j % 2 === 0 && j > 1) scales += "M" + n(p[0] + nx * hw * 0.8) + " " + n(p[1] + ny * hw * 0.8) + "Q" + n(p[0] + dx / l * hw) + " " + n(p[1] + dy / l * hw) + " " + n(p[0] - nx * hw * 0.8) + " " + n(p[1] - ny * hw * 0.8);
        if (j % 3 === 0 && j > 2) mane += "M" + n(p[0] + nx * hw * 0.8) + " " + n(p[1] + ny * hw * 0.8) + "q" + n(nx * hw * 1.4) + " " + n(ny * hw * 1.4) + " " + n(nx * hw * 1.3 - dx / l * hw * 2) + " " + n(ny * hw * 1.3 - dy / l * hw * 2) + "q" + n(dx / l * hw) + " " + n(dy / l * hw) + " " + n(dx / l * hw * 2.6 - nx * hw) + " " + n(dy / l * hw * 2.6 - ny * hw) + "Z";
      }
      var body = "M" + L.join("L") + "L" + R.join("L") + "Z", claws = "", mid = id + "m" + (dragonNo++);
      [0.34, 0.68].forEach(function (f, i2) { var c = pts[Math.round(N * f)], s = i2 ? 1 : -1; claws += path("M" + n(c[0]) + " " + n(c[1]) + "q" + n(s * w) + " " + n(w) + " " + n(s * w * 1.6) + " " + n(w * 1.7) + "l" + n(s * w * 0.8) + " 0m" + n(-s * w * 0.8) + " 0l" + n(s * w * 0.5) + " " + n(w * 0.6) + "m" + n(-s * w * 0.5) + " " + n(-w * 0.6) + "l0 " + n(w * 0.8), G, w * 0.28); });
      defs += '<mask id="' + mid + '" maskUnits="userSpaceOnUse" x="0" y="0" width="' + n(W) + '" height="' + n(H) + '">' + path(spine, "#fff", w * 7, ' pathLength="1" class="jh-dash"' + an("jhDraw", at, draw)) + "</mask>";
      var h = '<g transform="scale(' + n(w / 11) + ')">' +
        '<path d="M-4-10C-24-30-44-14-62-26C-48-6-56 2-70 8C-46 6-44 20-58 30C-30 26-14 20-2 10Z" fill="' + C + '" opacity=".8"/>' +
        path("M0-10C-6-28-20-34-36-40M-14-30C-14-38-20-44-22-50M6-10C6-26-4-38-14-46", G, 3.5) +
        '<path d="M-12-6C-4-16 10-16 16-9L30-8Q36-2 30 1L14 2L26 9Q16 17 2 12L-12 8Z" fill="url(#' + id + 'g)" stroke="' + WH + '" stroke-width="1"/>' +
        path("M16 3l3 4 3-4 3 4M4-10q6-4 12 1", WH, 1.5) + '<circle cx="9" cy="-6" r="2.6" fill="#fff" stroke="' + C + '" stroke-width="1.5"/>' +
        path("M29-6C46-20 40-34 58-36M29-1C44 8 34 24 52 32M6 12q-2 12-14 16M0 11q-6 8-18 9", WH, 1.4) + "</g>";
      var end = pts[N], pr = pts[N - 1], deg = Math.atan2(end[1] - pr[1], end[0] - pr[0]) * 57.3;
      var head = rich ? "<g>" + h + '<animateMotion path="' + spine + '" rotate="auto" begin="' + Math.round(at * k) + 'ms" dur="' + Math.round(draw * k) + 'ms" calcMode="paced" fill="freeze"/></g>' : '<g transform="translate(' + n(end[0]) + " " + n(end[1]) + ") rotate(" + n(deg) + ')">' + h + "</g>";
      o += "<g" + an("jhIn", at, life) + '><g class="jh-float"><g mask="url(#' + mid + ')">' + path(spine, C, w * 3, ' opacity=".2"') + path(spine, G, w * 2.4, ' opacity=".25"') +
        '<path d="' + mane + '" fill="' + C + '" opacity=".85"/>' + claws + '<path d="' + body + '" fill="url(#' + id + 'g)" stroke="' + WH + '" stroke-width="1.2"/>' + path(scales, "#a9741c", 1.3) + path(spine, WH, w * 0.3, ' opacity=".75"') + "</g>" + head + "</g></g>";
    }
    function curve(f) { var p = [], j; for (j = 0; j <= 56; j++) p.push(f(j / 56)); return p; }
    function veil(at, d, op) { o += "<g" + an("jhIn", at, d) + '><rect width="' + n(W) + '" height="' + n(H) + '" fill="#06141f" opacity="' + op + '"/></g>'; }
    function flash(at, op) { o += "<g" + an("jhFlash", at, 340) + '><rect width="' + n(W) + '" height="' + n(H) + '" fill="#fff3c4" opacity="' + op + '"/></g>'; }
    function move(x0, y0, x1, y1, at, d, body) { put(x0, y0, "jhMove", at, d, body, "ease-in", "--x:" + n(x1 - x0) + "px;--y:" + n(y1 - y0) + "px;"); }
    var ang = Math.atan2(ty - a.cy, tx - a.cx) * 57.3, dur;
    defs = '<radialGradient id="' + id + 'o"><stop stop-color="#fff"/><stop offset=".3" stop-color="#ffe59a" stop-opacity=".9"/><stop offset=".65" stop-color="#8fe8ff" stop-opacity=".4"/><stop offset="1" stop-color="#8fe8ff" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="' + id + 'g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fffdf0"/><stop offset=".5" stop-color="#ffd77a"/><stop offset="1" stop-color="#e9a93a"/></linearGradient>';
    if (mode === "basic") { /* Rejuvenating Glow: impact 380 */
      dur = 950;
      put(a.cx, a.cy, "jhIn", 0, 330, orb(r * 0.6)); motes(a.cx, a.cy, 8, r, 0, 280, true);
      move(a.cx, a.cy, tx, ty, 100, 330, path("M" + n(-r * 1.3) + " " + n(r * 0.25) + "Q" + n(-r * 0.5) + " " + n(-r * 0.1) + " 0 0", "#ffe59a", 3) + crescent(r * 0.55, ang, "#ffe59a"));
      ts.forEach(function (t) { put(t.cx, t.cy, "jhPop", 370, 380, path("M" + n(-r) + " " + n(r * 0.5) + "Q0 0 " + n(r) + " " + n(-r * 0.7), WH, 4) + orb(r * 0.45) + circ(r * 0.6, G, 2), "ease-out"); motes(t.cx, t.cy, 9, r, 380, 520); });
    } else if (mode === "skill") { /* Crescent Divinity: impact 1000 */
      dur = 1900;
      veil(0, 1600, 0.35);
      ring(a.cx, a.cy - a.h * 0.15, r, 1, 100, 950, 1); ring(a.cx, a.cy + a.h * 0.4, r * 1.2, 0.3, 0, 950, -1);
      motes(a.cx, a.cy, 14, r * 2, 0, 600, true); helix(a.cx, a.cy, r, 100, 850); put(a.cx, a.cy, "jhIn", 250, 550, orb(r * 0.8));
      (ts.length ? ts : [{ cx: tx, cy: ty }]).forEach(function (hitT) {   /* one strike per target */
      var tx = hitT.cx, ty = hitT.cy, ang = Math.atan2(ty - a.cy, tx - a.cx) * 57.3;
      move(a.cx, a.cy, tx, ty, 420, 590, path("M" + n(-r * 2.4) + " 0L0 0", G, 7, ' opacity=".5" transform="rotate(' + n(ang) + ')"') + path("M" + n(-r * 3) + " " + n(r * 0.3) + "Q" + n(-r) + " " + n(r * 0.5) + " 0 0M" + n(-r * 3) + " " + n(-r * 0.3) + "Q" + n(-r) + " " + n(-r * 0.5) + " 0 0", C, 2, ' transform="rotate(' + n(ang) + ')"') + crescent(r, ang));
      dragon(curve(function (t) { var w = Math.sin(t * 9.4) * r * 0.7 * (1 - t); return [a.cx + (tx - a.cx) * t - Math.sin(ang / 57.3) * w, a.cy + (ty - a.cy) * t + Math.cos(ang / 57.3) * w]; }), r * 0.11, 380, 620, 1350);
      });
      ts.forEach(function (t) { burst(t.cx, t.cy, r, 990); }); flash(990, 0.22);
    } else if (mode === "enh") { /* Illuminous Epiphany: impact 1800, scaled by consumed stacks */
      dur = 2900;
      var R1 = r * (1 + tier * 0.12), sy = Math.max(r * 0.8, a.cy - r * 1.5);
      veil(0, 2700, 0.5 + tier * 0.05);
      motes(a.cx, a.cy, 18 + tier * 6, r * 3.2, 0, 750, true);
      ring(a.cx, a.cy + a.h * 0.4, R1 * 1.5, 0.32, 150, 1700, 1); ring(a.cx, a.cy, R1 * 1.1, 1, 250, 1500, -1);
      for (i = 0; i < tier; i++) ring(a.cx, a.cy - i * r * 0.25, R1 * (1.35 + i * 0.22), 0.26 + i * 0.08, 400 + i * 130, 1350, i % 2 ? 1 : -1);
      helix(a.cx, a.cy, R1, 200, 1400);
      put(a.cx, sy, "jhIn", 300, 800, orb(R1 * 0.9) + '<g class="jh-spin">' + circ(R1 * 0.55, G, 2, ' stroke-dasharray="3 9"') + circ(R1 * 0.4, WH, 3, ' stroke-dasharray="20 8"') + "</g>");
      (ts.length ? ts : [{ cx: tx, cy: ty }]).forEach(function (hitT, hitNo) {   /* one dragon per target, from opposite sides */
      var tx = hitT.cx, ty = hitT.cy, side = (tx > W / 2 ? -1 : 1) * (hitNo % 2 ? -1 : 1);
      dragon(curve(function (t) { var u = 1 - t; return [tx + side * u * W * 0.3 + Math.sin(t * 9.4) * R1 * 1.3 * u, ty - u * (ty + 30) + Math.sin(t * 6.3) * r * 0.5 * u]; }), r * (0.17 + tier * 0.03), 900, 900, 1500);
      });
      put(tx, Math.max(44, ty - r * 2.1), "jhPop", 1850, 1000, '<text text-anchor="middle" font-size="' + n(Math.min(52, 30 + stacks * 3)) + '" font-weight="900" fill="' + WH + '" stroke="#8a5a0c" stroke-width="5" paint-order="stroke">×' + stacks + " Incandescence</text>", "ease-out");
      ts.forEach(function (t) {
        ring(t.cx, t.cy, r * 1.2, 1, 1620, 420, -1); burst(t.cx, t.cy, R1 * 1.35, 1800);
        for (i = 0; i <= tier; i++) put(t.cx, t.cy, "jhPop", 1900 + i * 140, 800, circ(R1 * (1.5 + i * 0.4), i % 2 ? C : G, 3), "ease-out");
      });
      flash(1800, 0.32 + tier * 0.05);
    } else { /* Purge of Light: beam lands at 2200 */
      dur = 3600;
      var px = W / 2, py = Math.max(52, H * 0.16), big = Math.min(W * 0.2, H * 0.17, 110);
      veil(0, 3400, 0.74);
      [0, 1, 2].forEach(function (j) { put(a.cx, a.cy, "jhPop", j * 220, 900, circ(r * 2.6, C, 1.2, ' stroke-dasharray="2 7"')); });
      ring(px, py, big * 1.5, 0.55, 150, 2500, 1); ring(px, py, big, 0.55, 300, 2300, -1); put(px, py, "jhIn", 350, 2100, orb(big * 1.2));
      put(a.cx, a.cy, "jhIn", 500, 2500, orb(r * 1.1)); helix(a.cx, a.cy, r * 1.2, 500, 1700); motes(a.cx, a.cy, 16, r * 2.6, 300, 900, true);
      dragon(curve(function (t) { var g = -1.57 + t * 7.6, s = Math.min(1, 0.25 + t * 1.3); return [px + Math.cos(g) * W * 0.34 * s, Math.max(28, py + big * 0.3 + Math.sin(g) * big * 0.95 * s + Math.sin(t * 26) * 7)]; }), Math.max(9, big * 0.17), 600, 1400, 2800);
      ts.forEach(function (t, j) {
        ring(t.cx, t.cy + t.h * 0.35, Math.max(44, t.w * 0.75), 0.32, 1350 + j * 80, 1700, j % 2 ? 1 : -1); ring(t.cx, t.cy, r * 0.8, 1, 1550 + j * 80, 800, -1);
        var bw = Math.max(20, t.w * 0.34), beam = function (w, c, op) { return '<path d="M' + n(-w * 0.3) + " 0L" + n(w * 0.3) + " 0L" + n(t.cx - px + w) + " " + n(t.cy - py) + "L" + n(t.cx - px - w) + " " + n(t.cy - py) + 'Z" fill="' + c + '" opacity="' + op + '"/>'; };
        put(px, py, "jhBeam", 2080, 700, beam(bw * 1.5, C, 0.35) + beam(bw, G, 0.7) + beam(bw * 0.4, WH, 1));
        burst(t.cx, t.cy, r * 1.15, 2200 + j * 60);
        put(t.cx, t.cy + t.h * 0.45, "jhRise", 2450 + j * 70, 950, '<rect x="' + n(-bw) + '" y="' + n(-t.h * 2) + '" width="' + n(bw * 2) + '" height="' + n(t.h * 2) + '" rx="' + n(bw) + '" fill="url(#' + id + 'o)"/>' + path("M0 0V" + n(-t.h * 2.2), WH, 3), "ease-out");
        motes(t.cx, t.cy, 8, r * 2, 2700, 850);
      });
      put(tx, ty, "jhPop", 2220, 1100, '<g transform="scale(1 .42)">' + circ(W * 0.5, G, 5) + circ(W * 0.42, C, 2) + "</g>", "ease-out");
      flash(2200, 0.5);
    }
    E.s.spawn("fx-jh" + (rich ? "" : " jh-calm"), 0, 0, { dur: E.d(dur), html: '<svg width="' + Math.round(W) + '" height="' + Math.round(H) + '" viewBox="0 0 ' + Math.round(W) + " " + Math.round(H) + '"><defs>' + defs + "</defs>" + o + "</svg>" });
  }

  /* ===== Kafka VFX: procedural canvas lightning, one shared rAF loop ===== */
  var KF = { list: [], raf: 0, M: "#ff4fb4", V: "#8b3dff", L: "#c9a0ff", W: "#fbf4ff" };
  function kfClamp(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function kfHash(n) { var s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
  function kfTick(now) {
    KF.list = KF.list.filter(function (s) {
      if (!s.cv.isConnected) return false;
      var t = Math.max(0, (now - s.t0) / s.k);
      if (t > s.dur) return false;
      var lpf = root.GaGfx && root.GaGfx.lowPerf();
      if (now - s.last >= (lpf ? Math.max(s.gap || 0, s.dur === Infinity ? 125 : 32) : s.gap)) {
        s.last = now;
        try { s.draw(t); } catch (e) { warn(e); if (s.fail) { try { s.fail(); } catch (x) { warn(x); } } return false; }
      }
      return true;
    });
    KF.raf = KF.list.length ? root.requestAnimationFrame(kfTick) : 0;
  }
  function kfRun(s) {
    s.t0 = root.performance.now(); s.last = 0; KF.list.push(s);
    if (!KF.raf) KF.raf = root.requestAnimationFrame(kfTick);
  }
  function kfPen(g, still) {
    var P = { time: 0 };
    function noise(seed) { var x = still ? 0 : P.time / 70, i = Math.floor(x), f = x - i; return (kfHash(seed + i * 13.7) * (1 - f) + kfHash(seed + (i + 1) * 13.7) * f) * 2 - 1; }
    function line(p, w, c, al) {
      if (p.length < 2 || al <= 0) return;
      g.globalAlpha = al; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(p[0][0], p[0][1]);
      for (var i = 1; i < p.length; i++) g.lineTo(p[i][0], p[i][1]);
      g.stroke();
    }
    function glow(p, w, al) { line(p, w * 5, KF.V, al * 0.18); line(p, w * 2.2, KF.M, al * 0.55); line(p, w * 0.8, KF.W, al); }
    function jag(x1, y1, x2, y2, amp, seed) {
      var l = Math.hypot(x2 - x1, y2 - y1) || 1, nx = (y1 - y2) / l, ny = (x2 - x1) / l, m = Math.max(6, Math.min(16, l / 18 | 0)), p = [], i, f, o;
      for (i = 0; i <= m; i++) { f = i / m; o = (noise(seed + i) + noise(seed * 3 + i * 7) * 0.45) * amp * Math.sin(f * Math.PI); p.push([x1 + (x2 - x1) * f + nx * o, y1 + (y2 - y1) * f + ny * o]); }
      return p;
    }
    /* grows with u, retracts from its tail with out; branches breathe; a pulse runs along it */
    function bolt(x1, y1, x2, y2, w, amp, seed, u, out, al) {
      if (u <= 0 || out >= 1) return;
      var p = jag(x1, y1, x2, y2, amp, seed), n = p.length, a = Math.floor((out || 0) * n), b = Math.ceil(Math.min(1, u) * n), s = p.slice(a, b);
      al = al == null ? 1 : al; glow(s, w, al);
      for (var i = 2; i < s.length - 1; i += 3) {
        var live = 0.5 + 0.5 * Math.sin((still ? 0 : P.time / 90) + seed + i * 2), d = amp * 2.4 * live, q = s[i], an = Math.atan2(y2 - y1, x2 - x1) + (i % 2 ? 1 : -1) * (0.7 + noise(seed + i * 5) * 0.4);
        var ex = q[0] + Math.cos(an) * d, ey = q[1] + Math.sin(an) * d, br = jag(q[0], q[1], ex, ey, amp * 0.45, seed + i * 31);
        glow(br, w * 0.45, al * live);
        if (live > 0.75) glow(jag(br[br.length >> 1][0], br[br.length >> 1][1], ex + noise(i) * d * 0.6, ey + noise(i + 9) * d * 0.6, amp * 0.25, seed + i * 53), w * 0.25, al * live);
      }
      if (s.length > 2) { var j = Math.floor((P.time / 22 + seed) % (s.length - 2)); line(s.slice(j, j + 3), w * 2.6, KF.W, al); }
    }
    function arcs(x, y, rx, ry, count, w, al, seed) {
      for (var i = 0; i < count; i++) {
        var a = P.time / (170 + i * 37) * (i % 2 ? -1 : 1) + i * 6.283 / count, b = a + 0.7 + noise(seed + i) * 0.4;
        bolt(x + Math.cos(a) * rx, y + Math.sin(a) * ry, x + Math.cos(b) * rx, y + Math.sin(b) * ry, w, 9, seed + i * 11, 1, 0, al);
      }
    }
    function crawl(r, al, seed, count) {
      var hw = r.w / 2, hh = r.h / 2;
      function edge(f) { f = ((f % 1) + 1) % 1; var s = f * 4 | 0, q = f * 4 - s; return s === 0 ? [r.cx - hw + q * r.w, r.cy - hh] : s === 1 ? [r.cx + hw, r.cy - hh + q * r.h] : s === 2 ? [r.cx + hw - q * r.w, r.cy + hh] : [r.cx - hw, r.cy + hh - q * r.h]; }
      for (var i = 0; i < count; i++) {
        var f = (still ? 0 : P.time / 1600) + i / count, a = edge(f), b = edge(f + 0.09);
        bolt(a[0], a[1], b[0], b[1], 1.2, 7, seed + i * 17, 1, 0, al);
        var c = edge(f * 0.6 + 0.2), d = edge(f * 0.6 + 0.65), life = (P.time / 420 + i * 0.37) % 1;
        if (i < 2) bolt(c[0], c[1], d[0], d[1], 0.9, 16, seed + i * 41, life * 2, life * 2 - 1, al * 0.8);
      }
    }
    function thread(x1, y1, x2, y2, u, snap, seed) {
      if (u <= 0 || snap >= 1) return;
      var p = [], i, f, vib = Math.sin((still ? 0 : P.time / 28) + seed) * 6 * (1 - snap), sag = 34 * (1 - u);
      for (i = 0; i <= 18; i++) { f = i / 18; p.push([x1 + (x2 - x1) * f, y1 + (y2 - y1) * f + Math.sin(f * Math.PI) * (sag + vib * Math.sin(f * 9))]); }
      var n = Math.ceil(19 * Math.min(1, u)), cut = Math.floor(snap * 10);
      [snap ? p.slice(0, 10 - cut) : p.slice(0, n), snap ? p.slice(9 + cut) : []].forEach(function (s) { line(s, 3, KF.V, 0.3); line(s, 0.9, KF.L, 0.9); });
      if (!snap) { var j = Math.floor((P.time / 40 + seed) % 17); line(p.slice(j, Math.min(n, j + 3)), 2.4, KF.W, 1); }
    }
    function sparks(x, y, count, dist, u, seed, inward) {
      if (u <= 0 || u >= 1) return;
      for (var i = 0; i < count; i++) {
        var a = kfHash(seed + i) * 6.283, d = dist * (0.35 + kfHash(seed + i * 3)), curl = (kfHash(seed + i * 7) - 0.5) * d, p = [], j, v;
        for (j = 0; j < 4; j++) { v = kfClamp(u - j * 0.035); if (inward) v = 1 - v; var e = 1 - (1 - v) * (1 - v), c = Math.sin(e * Math.PI) * curl; p.push([x + Math.cos(a) * d * e - Math.sin(a) * c, y + Math.sin(a) * d * e + Math.cos(a) * c + (inward ? 0 : v * v * 30)]); }
        line(p, 2.4, i % 3 ? KF.M : KF.W, 1 - u);
      }
    }
    function wave(x, y, R, u, squash, seed) {
      if (u <= 0 || u >= 1) return;
      var r = R * (1 - Math.pow(1 - u, 3)), p = [], i, a, q;
      for (i = 0; i <= 36; i++) { a = i / 36 * 6.283; q = r * (1 + noise(seed + i % 36) * 0.09); p.push([x + Math.cos(a) * q, y + Math.sin(a) * q * squash]); }
      glow(p, 3.5 * (1 - u) + 0.5, 1 - u);
    }
    function flare(x, y, R, al) {
      if (al <= 0) return;
      var gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, KF.W); gr.addColorStop(0.2, KF.M); gr.addColorStop(1, "rgba(75,20,160,0)");
      g.globalAlpha = Math.min(1, al); g.fillStyle = gr; g.fillRect(x - R, y - R, R * 2, R * 2);
    }
    function poly(pts, x, y, ang, s, fill, al) {
      g.save(); g.translate(x, y); g.rotate(ang); if (Math.abs(ang) > 1.571) g.scale(1, -1); g.scale(s, s); g.globalAlpha = al; g.fillStyle = fill; g.beginPath();
      pts.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](p[0], p[1]); }); g.closePath(); g.fill(); g.strokeStyle = KF.L; g.lineWidth = 1.4; g.stroke(); g.restore();
    }
    function pistol(x, y, ang, s, al) {
      if (al <= 0) return;
      poly([[-14, -7], [30, -7], [34, -3], [30, 2], [4, 2], [0, 18], [-11, 18], [-7, 3], [-16, -1]], x, y, ang, s, "#1b0830", al);
      for (var i = 0; i < 3; i++) { var o = Math.sin(P.time / 110 + i * 2) * 9; bolt(x + Math.cos(ang) * (i * 12 - 14) * s, y + Math.sin(ang) * (i * 12 - 14) * s - 12 * s, x + Math.cos(ang) * (i * 12 - 4) * s, y + Math.sin(ang) * (i * 12 - 4) * s + (12 + o) * s, 0.9, 7, i * 23 + 5, 1, 0, al); }
    }
    function muzzle(x, y, ang, R, u) {
      if (u <= 0 || u >= 1) return;
      flare(x, y, R, 1 - u);
      poly([[0, -5], [R * 1.5, 0], [0, 5], [R * 0.3, R * 0.55], [-4, 0], [R * 0.3, -R * 0.55]], x, y, ang, 1 - u * 0.5, KF.W, 1 - u);
    }
    /* charged bullet: tail branches and feeder arcs follow the moving head */
    function shot(x1, y1, x2, y2, u, seed, w) {
      if (u <= 0 || u >= 1.5) return;
      var h = Math.min(1, u), x = x1 + (x2 - x1) * h, y = y1 + (y2 - y1) * h, t = kfClamp(u - 0.45), tx = x1 + (x2 - x1) * t, ty = y1 + (y2 - y1) * t, f = 1 - kfClamp((u - 1) * 2);
      bolt(tx, ty, x, y, w, 12, seed, 1, 0, f);
      if (u < 1) { bolt(x, y, x2, y2, w * 0.35, 22, seed + 71, 0.55, 0, 0.7); flare(x, y, 16 * w, 1); arcs(x, y, 9 * w, 9 * w, 3, 0.6, 1, seed); }
    }
    function burst(t, R, u, seed, rays) {
      if (u <= 0 || u >= 1) return;
      flare(t.cx, t.cy, R * (0.6 + u), Math.pow(1 - u, 2) * 1.2);
      for (var i = 0; i < rays; i++) { var a = i * 6.283 / rays + kfHash(seed + i); bolt(t.cx, t.cy, t.cx + Math.cos(a) * R * 1.5, t.cy + Math.sin(a) * R * 1.5, 2.4 * (1 - u * 0.7), 14, seed + i * 19, u * 4, u * 1.6 - 0.6, 1); }
      wave(t.cx, t.cy, R * 1.5, u, 1, seed + 3); sparks(t.cx, t.cy, rays * 2, R * 1.8, u, seed + 9);
    }
    P.line = line; P.bolt = bolt; P.arcs = arcs; P.crawl = crawl; P.thread = thread; P.sparks = sparks; P.wave = wave; P.flare = flare; P.poly = poly; P.pistol = pistol; P.muzzle = muzzle; P.shot = shot; P.burst = burst;
    return P;
  }
  function kfSeq(E, mode, a, ts, img) {
    var d0 = root.document; if (d0 && d0.documentElement && d0.documentElement.classList.contains("fx-off")) return;
    if (!ts.length) ts = [a];
    var dur = { basic: 900, skill: 1900, ult: 3500, fu: 850, det: 850 }[mode], k = E.d(1000) / 1000, rich = E.L.rich, W = E.W, H = E.H;
    var node = E.s.spawn("fx-kf", 0, 0, { dur: E.d(dur), html: "<canvas></canvas>" }), cv = node && node.el.querySelector("canvas"), g = cv && cv.getContext("2d");
    if (!g) return;
    var dpr = Math.min(1.5, root.devicePixelRatio || 1), small = W < 620;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.cssText = "display:block;width:" + W + "px;height:" + H + "px";
    var P = kfPen(g, false), T = ts[0], r = Math.max(42, a.w * 0.6), art = null, C = P;
    if (img && root.Image) { art = new root.Image(); art.src = img; }
    function seg(t, from, len) { return kfClamp((t - from) / len); }
    function hold(t, from, to, f) { return Math.min(seg(t, from, f || 120), 1 - seg(t, to - (f || 120), f || 120)); }
    function veil(al) { g.globalCompositeOperation = "source-over"; g.globalAlpha = al; g.fillStyle = "#0d0220"; g.fillRect(-W, -H, W * 3, H * 3); g.globalCompositeOperation = "lighter"; }
    function figure(x, y, R, al) {
      if (al <= 0) return;
      var hex = [[0, -1.3], [1, -0.65], [1, 0.65], [0, 1.3], [-1, 0.65], [-1, -0.65]];
      C.flare(x, y, R * 2, al * 0.6); g.save(); g.globalCompositeOperation = "source-over"; g.globalAlpha = al; g.beginPath();
      hex.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](x + p[0] * R, y + p[1] * R); }); g.closePath(); g.fillStyle = "#12021f"; g.fill(); g.clip();
      if (art && art.complete && art.naturalWidth) { var s = Math.max(2 * R / art.naturalWidth, 2.6 * R / art.naturalHeight); g.drawImage(art, x - art.naturalWidth * s / 2, y - art.naturalHeight * s / 2, art.naturalWidth * s, art.naturalHeight * s); }
      g.restore(); hex.forEach(function (p, i) { var q = hex[(i + 1) % 6]; C.bolt(x + p[0] * R, y + p[1] * R, x + q[0] * R, y + q[1] * R, 1.3, 6, i * 29, 1, 0, al); });
    }
    function ang(x, y, t) { return Math.atan2(t.cy - y, t.cx - x); }
    function draw(t) {
      var i, n;
      P.time = t; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = "round"; g.globalCompositeOperation = "lighter";
      if (mode === "basic") { /* Midnight Tumult: impact 380 */
        var an = ang(a.cx, a.cy, T), mx = a.cx + Math.cos(an) * r * 0.6, my = a.cy + Math.sin(an) * r * 0.6, al = hold(t, 0, 500, 90);
        C.sparks(a.cx, a.cy, 9, r, seg(t, 0, 230), 1, true); C.pistol(a.cx, a.cy, an, r / 42, al); C.arcs(a.cx, a.cy, r * 0.8, r * 0.45, 3, 1.1, al, 4);
        C.muzzle(mx, my, an, r * 0.6, seg(t, 210, 170)); C.shot(mx, my, T.cx, T.cy, (t - 220) / 160, 8, 1.6);
        C.burst(T, r * 0.7, seg(t, 380, 330), 12, 4); C.crawl(T, hold(t, 420, 890), 14, 3);
      } else if (mode === "skill") { /* Caressing Moonlight: impact 840 */
        veil(0.5 * hold(t, 0, 1800, 250));
        var an2 = ang(a.cx, a.cy, T), grow = seg(t, 180, 320), swing = seg(t, 500, 180), rot = an2 - 1.9 + swing * swing * 2.7, L = r * 1.9 * grow, bl = hold(t, 180, 820, 110);
        C.sparks(a.cx, a.cy, 18, r * 2, seg(t, 0, 480), 3, true);
        for (i = 0; i < 5; i++) { var q = i * 1.256 + t / 300; C.bolt(a.cx + Math.cos(q) * r * 2, a.cy + Math.sin(q) * r * 1.6, a.cx, a.cy, 1, 14, i * 9, seg(t, i * 40, 260), seg(t, 420, 200), 0.9); }
        if (grow && bl) { C.poly([[0, -5], [L * 0.6, -9], [L, -16], [L * 0.86, 0], [L * 0.55, 5], [0, 4]], a.cx, a.cy, rot, 1, "#b266ff", bl * 0.9); C.bolt(a.cx, a.cy, a.cx + Math.cos(rot) * L, a.cy + Math.sin(rot) * L, 2, 13, 31, 1, 0, bl); C.arcs(a.cx, a.cy, L * 0.6, L * 0.45, 4, 1, bl, 37); }
        var tr = seg(t, 580, 260);
        if (t > 580 && t < 920) for (i = 3; i >= 0; i--) {
          var u = kfClamp(tr - i * 0.09), x = a.cx + (T.cx - a.cx) * u, y = a.cy + (T.cy - a.cy) * u, R = r * (1 + u * 0.5), pts = [], j, v;
          for (j = 0; j <= 14; j++) { v = -1.35 + j * 0.193; pts.push([Math.cos(v) * R - R * 0.5, Math.sin(v) * R * 1.25]); }
          for (j = 14; j >= 0; j--) { v = -1.35 + j * 0.193; pts.push([Math.cos(v) * R * 0.62 - R * 0.3, Math.sin(v) * R * 1.2]); }
          C.poly(pts, x, y, an2, 1, i ? KF.V : KF.M, i ? 0.22 : 0.9);
          if (!i) { C.bolt(a.cx, a.cy, x, y, 2.2, 24, 43, 1, kfClamp(tr * 2 - 1), 1); C.bolt(a.cx, a.cy - r * 0.5, x, y - R, 1, 20, 47, 1, 0, 0.8); C.sparks(x, y, 12, r * 1.4, tr, 5); }
        }
        C.burst(T, r * 1.3, seg(t, 840, 600), 51, 9);
        ts.slice(1).forEach(function (s, j) { C.bolt(T.cx, T.cy, s.cx, s.cy, 2.4, 22, 61 + j, seg(t, 880, 160), seg(t, 1300, 300), 1); C.thread(T.cx, T.cy, s.cx, s.cy, seg(t, 920, 200), seg(t, 1500, 250), j + 2); C.burst(s, r * 0.7, seg(t, 960, 450), 67 + j, 5); });
        ts.forEach(function (s, j) { C.crawl(s, hold(t, 900 + j * 60, 1880, 200), 71 + j * 5, small ? 3 : 4); });
      } else if (mode === "ult") { /* Twilight Trill: impact 2300 */
        var px = W / 2, py = Math.max(80, H * 0.3), R2 = Math.max(48, Math.min(W * 0.13, H * 0.13, 100));
        veil(0.84 * hold(t, 0, 3480, 420));
        var zoom = rich ? 1 + 0.09 * seg(t, 600, 1600) - 0.09 * seg(t, 2300, 250) : 1;
        g.translate(px, py); g.scale(zoom, zoom); g.translate(-px, -py);
        var web = hold(t, 250, 2500, 250), WR = Math.max(W, H) * 0.62;
        for (i = 0; i < 10; i++) { var w = i * 0.628 + 0.2, ex = px + Math.cos(w) * WR, ey = py + Math.sin(w) * WR; if (web) { C.thread(px, py, ex, ey, seg(t, 200 + i * 35, 420) * web, seg(t, 2300, 220), i); [0.28, 0.55].forEach(function (f, j) { var w2 = w + 0.628; C.thread(px + Math.cos(w) * WR * f, py + Math.sin(w) * WR * f, px + Math.cos(w2) * WR * f, py + Math.sin(w2) * WR * f, seg(t, 500 + j * 200 + i * 30, 300) * web, seg(t, 2300, 220), i + j * 11); }); } }
        C.sparks(px, py, small ? 18 : 34, W * 0.5, seg(t, 150, 800), 81, true);
        figure(px, py, R2, hold(t, 350, 2400, 260));
        for (i = 0; i < 3; i++) { var o = hold(t, 800 + i * 130, 2300, 200); if (o) C.arcs(px, py, R2 * (1.5 + i * 0.45), R2 * (0.55 + i * 0.2), 5, 1.3, o, 83 + i * 7); }
        var gun = hold(t, 1000, 2300, 160);
        [-1, 1].forEach(function (s) {
          var gx = px + s * R2 * 1.8, gy = py + R2 * 0.7, an3 = ang(gx, gy, T);
          C.pistol(gx, gy, an3, R2 / 38, gun);
          for (var j = 0; j < 14; j++) { var f = j / 14 + t / 600, f2 = f + 0.07, pr = R2 * 0.55; if (gun) C.line([[gx + Math.cos(f * 14) * pr * (1 - j / 18), gy + Math.sin(f * 14) * pr * 0.5 + (j - 7) * 4], [gx + Math.cos(f2 * 14) * pr * (1 - j / 18), gy + Math.sin(f2 * 14) * pr * 0.5 + (j - 6) * 4]], 2, KF.L, gun * 0.7); }
        });
        n = small ? 9 : 12;
        for (i = 0; i < n; i++) {
          var s = i % 2 ? 1 : -1, gx = px + s * R2 * 1.8, gy = py + R2 * 0.7, tg = ts[i % ts.length], at = 1350 + i * 72, an4 = ang(gx, gy, tg);
          C.muzzle(gx + Math.cos(an4) * R2 * 0.8, gy + Math.sin(an4) * R2 * 0.8, an4, R2 * 0.65, seg(t, at, 140));
          C.shot(gx, gy, tg.cx + (kfHash(i) - 0.5) * tg.w * 0.5, tg.cy + (kfHash(i + 4) - 0.5) * tg.h * 0.4, (t - at) / 230, 90 + i * 3, 1.5);
          C.burst(tg, r * 0.45, seg(t, at + 230, 220), 120 + i, 4);
        }
        ts.forEach(function (s, j) {
          var tight = seg(t, 1950, 350);
          if (t > 1950 && t < 2300) for (var m = 0; m < 6; m++) { var w = m * 1.047 + tight * 2, d = r * 2.4 * (1 - tight * 0.75); C.thread(s.cx + Math.cos(w) * d, s.cy + Math.sin(w) * d, s.cx - Math.cos(w + 0.9) * d, s.cy - Math.sin(w + 0.9) * d, 1, 0, m); }
          C.bolt(s.cx - r, -20, s.cx, s.cy, 5, 30, 130 + j, seg(t, 2260, 70), seg(t, 2550, 350), 1);
          C.bolt(px, py, s.cx, s.cy, 3, 34, 140 + j, seg(t, 2300, 90), seg(t, 2650, 300), 1);
          C.burst(s, r * 1.5, seg(t, 2300 + j * 30, 750), 150 + j * 7, small ? 7 : 10);
          var fr = seg(t, 2320, 200), fa = 1 - seg(t, 2800, 500);
          for (var c = 0; c < 6; c++) { var q = c * 1.047 + j, mx = s.cx + Math.cos(q) * r * fr, my = s.cy + Math.sin(q) * r * fr; if (fr && fa > 0) C.line([[s.cx, s.cy], [mx, my], [mx + Math.cos(q + 0.6) * r * fr, my + Math.sin(q + 0.6) * r * fr]], 2, KF.L, fa); }
          if (j) { var p = ts[j - 1]; C.bolt(p.cx, p.cy, s.cx, s.cy, 2.5, 30, 170 + j, seg(t, 2360, 200), seg(t, 2900, 350), 1); }
          C.burst(s, r * 0.8, seg(t, 2780 + j * 70, 380), 180 + j, 5);
          C.crawl(s, hold(t, 2450, 3490, 300), 190 + j * 9, small ? 3 : 5);
        });
        for (i = 0; i < 3; i++) C.wave(T.cx, T.cy, W * (0.45 + i * 0.2), seg(t, 2300 + i * 150, 750), 0.5, 200 + i);
        if (E.L.flash) C.flare(T.cx, T.cy, Math.max(W, H) * 0.7, 0.55 * (1 - seg(t, 2300, 380)) * seg(t, 2280, 30));
        C.sparks(T.cx, T.cy, small ? 20 : 36, W * 0.5, seg(t, 2500, 950), 210);
      } else if (mode === "fu") { /* Gentle but Cruel: shot lands at 200 */
        var side = a.cx > W / 2 ? -1 : 1, slide = 1 - Math.pow(1 - seg(t, 0, 110), 3), fx = a.cx + side * r * 1.4 * slide, fy = Math.max(r, a.cy - r * 0.3), an5 = ang(fx, fy, T), al5 = hold(t, 0, 600, 90);
        figure(fx, fy, r * 0.65, al5);
        for (i = 0; i < 3; i++) if (al5) C.line([[a.cx, fy + (i - 1) * 16], [fx, fy + (i - 1) * 16]], 3 - i, KF.M, (1 - slide) * 0.9);
        var hx = fx + Math.cos(an5) * r * 0.8, hy = fy + Math.sin(an5) * r * 0.8;
        C.pistol(hx, hy, an5, r / 48, al5); C.sparks(hx, hy, 8, r * 0.8, seg(t, 0, 100), 220, true); C.muzzle(hx, hy, an5, r * 0.75, seg(t, 85, 160));
        C.shot(hx, hy, T.cx, T.cy, (t - 90) / 110, 230, 2.2); C.burst(T, r * 0.9, seg(t, 200, 400), 240, 6);
        C.thread(hx, hy, T.cx, T.cy, seg(t, 200, 80), seg(t, 380, 220), 3); C.crawl(T, hold(t, 260, 840), 250, 3);
      } else { /* DoT detonation: energy gathers, threads tighten, burst at 220 */
        var g1 = seg(t, 0, 220), d2 = r * 2.2 * (1 - g1 * 0.8);
        if (t < 220) { C.sparks(T.cx, T.cy, 14, r * 2, g1, 260, true); for (i = 0; i < 5; i++) { var w5 = i * 1.256 + g1 * 2.4; C.thread(T.cx + Math.cos(w5) * d2, T.cy + Math.sin(w5) * d2, T.cx - Math.cos(w5 + 0.8) * d2, T.cy - Math.sin(w5 + 0.8) * d2, 1, 0, i); } }
        var u6 = seg(t, 220, 500);
        if (u6 && u6 < 1) { C.flare(T.cx, T.cy, r * 1.6, 1 - u6 * 2); for (i = 0; i < 4; i++) { var w6 = i * 1.571 + 0.785; C.bolt(T.cx, T.cy, T.cx + Math.cos(w6) * r * 2, T.cy + Math.sin(w6) * r * 2, 4 * (1 - u6), 26, 270 + i * 13, u6 * 6, u6 * 1.4 - 0.4, 1); } C.wave(T.cx, T.cy, r * 1.9, u6, 0.45, 280); C.sparks(T.cx, T.cy, 16, r * 2.2, u6, 290); }
        C.crawl(T, hold(t, 300, 840), 300, 3);
      }
    }
    draw(0);
    kfRun({ cv: cv, k: k, dur: dur, draw: draw, gap: small ? 30 : 0 });
  }
  /* persistent Shock: light ~24 fps loop, stops when the card layer is removed */
  function kfAura(card, cv, calm) {
    var g = cv.getContext && cv.getContext("2d"); if (!g) return;
    var P = kfPen(g, false), seed = Math.random() * 500 | 0;
    function draw(t) {
      var w = card.clientWidth || 120, h = card.clientHeight || 180;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = "round"; g.globalCompositeOperation = "lighter"; P.time = t;
      P.crawl({ cx: w / 2, cy: h / 2, w: w - 6, h: h - 6 }, 0.7, seed, 3);
    }
    draw(0);
    kfRun({ cv: cv, k: calm ? 2 : 1, dur: Infinity, draw: draw, gap: 42 });
  }
  function kfArt(E, id) { var el = E.cardEl(id), i = el && el.querySelector && el.querySelector(".ga-art img"); return i ? i.getAttribute("src") : ""; }

  Profiles.register("wuwa.jinhsi", { label: "Jinhsi", colors: { main: "#f4fbff", sub: "#ffd77a", core: "#ffffff", accent: "#8fe8ff", dark: "#0b2330" }, cast: "jinhsi", trail: "jinhsi", impact: "jinhsi", ult: { bg: "celestial", release: "jinhsi" },
    resources: { incandescence: { fx: "jinhsi", label: "Incandescence" } } });
  /* Phase 8A: own palettes, generic effect recipes until each character's phase. */
  Profiles.register("hsr.kafka", { label: "Kafka", colors: { main: "#ff5fae", sub: "#b26bff", core: "#ffe6f4", dark: "#22041a" }, cast: "kafka", trail: "kafka", impact: "kafka", ult: { release: "kafka" } });
  Profiles.register("hsr.aventurine", { label: "Aventurine", colors: { main: "#f0c24b", sub: "#3fe0c0", core: "#fff8dc", dark: "#1d1600" }, cast: "aventurine", trail: "aventurine", impact: "aventurine", ult: { release: "aventurine" } });
  Profiles.register("genshin.furina", { label: "Furina", colors: { main: "#4fa8ff", sub: "#a8e6ff", core: "#eefaff", dark: "#03142b" } });
  Profiles.register("genshin.mavuika", { label: "Mavuika", colors: { main: "#e8432c", sub: "#ffb12e", core: "#fff8e8", dark: "#170b09" } });
  Profiles.register("wuwa.phoebe", { label: "Phoebe", colors: { main: "#f2d479", sub: "#a9d8ff", core: "#fffdf2", dark: "#0d1226" } });
  Profiles.register("hsr.lucilla", { label: "Lucilla", colors: { main: "#cdd9ff", sub: "#9fb4ee", core: "#ffffff", dark: "#0b1030" } });
  Profiles.register("hsr.suisui", { label: "Suisui", colors: { main: "#5fe0d0", sub: "#9fd8ff", core: "#ffffff", dark: "#06232c" } });
  Profiles.register("wuwa.shorekeeper", { label: "The Shorekeeper", colors: { main: "#8fb8ff", sub: "#a67cff", core: "#ffffff", dark: "#070b24" } });
  Profiles.register("wuwa.zani", { label: "Zani", colors: { main: "#FFD700", sub: "#D4AF37", core: "#FFF9E3", dark: "#241B0A" }, ult: { bg: "zani", release: "generic" } });
  Profiles.register("wuwa.lupa", { label: "Lupa", colors: { main: "#ff4a2a", sub: "#ffa13d", core: "#fff0e0", dark: "#2a0602" } });
  Profiles.register("wuwa.changli", { label: "Changli", colors: { main: "#ff7a45", sub: "#ffc04d", core: "#fff0e0", dark: "#260a02" } });

  /* ===== Phase 8 VFX layers (presentation only; nodes live on the FX stage) ===== */
  function p8(E, cls, x, y, ms, delay, html, vars) { var d = E.d(ms), w = E.d(delay || 0), st = "animation-duration:" + d + "ms;animation-delay:" + w + "ms;", k; for (k in vars || {}) st += k + ":" + vars[k] + ";"; E.s.spawn("p8", x, y, { dur: d + w, html: '<i class="p8-' + cls + '" style="' + st + '">' + (html || "") + "</i>" }); }
  function p8n(E, n) { return Math.max(3, Math.round(n * E.L.particles)); }
  function p8ring(E, x, y, n, r, cls, ms, delay, ch) { for (var i = 0; i < n; i++) { var a = i * 6.283 / n; p8(E, cls, x, y, ms, delay + i * 25, ch, { "--x": Math.round(Math.cos(a) * r) + "px", "--y": Math.round(Math.sin(a) * r) + "px" }); } }
  /* ===== Black Swan VFX: tarot, memory mirrors, crystals. Own nodes on the FX stage (skip / cancel removes them). ===== */
  var BSV = (function () {
    var C = ["#b77cff", "#66d9ff", "#ff7fcf"];
    function put(E, cls, x, y, dur, html, style, vars) { return E.s.spawn("bs " + cls, x, y, { dur: E.d(dur), html: html || "", style: style, vars: vars }); }
    function card(i) { return '<i class="bs-t" style="--c:' + C[i % 3] + '">' + "✦☾◉✧"[i % 4] + "</i>"; }
    function ring(E, x, y, size, dur, c) {
      var k = ""; for (var i = 0; i < 24; i++) k += '<path d="M100 8v' + (i % 3 ? 6 : 13) + '" transform="rotate(' + i * 15 + ' 100 100)"/>';
      put(E, "bs-seal", x, y, dur, '<svg viewBox="0 0 200 200" width="' + size + '" height="' + size + '" fill="none" stroke="' + c + '" stroke-width="2"><circle cx="100" cy="100" r="92"/><circle cx="100" cy="100" r="66" stroke-dasharray="3 7"/><path d="M100 34L157 133H43ZM100 166L43 67H157Z"/>' + k + "</svg>");
    }
    function shards(E, R, n, dist) {
      n = Math.max(4, Math.round(n * E.L.particles));
      for (var i = 0; i < n; i++) { var a = i * 6.283 / n, r = dist * (0.7 + (i % 3) * 0.25); put(E, "bs-shard", R.cx, R.cy, 650, "", "background:" + C[i % 3], { "--dx": Math.round(Math.cos(a) * r) + "px", "--dy": Math.round(Math.sin(a) * r) + "px" }); }
    }
    function fly(E, A, t, i, delay) { put(E, "bs-fly", A.cx, A.cy, 420, card(i), "animation-delay:" + E.d(delay) + "ms", { "--dx": Math.round(t.cx - A.cx) + "px", "--dy": Math.round(t.cy - A.cy) + "px", "--bend": (i % 2 ? 60 : -60) + "px" }); }
    function impact(E, R) { ring(E, R.cx, R.cy, 100, 520, C[0]); shards(E, R, 7, 55); }
    function basic(E, A, ts) { ts.forEach(function (t) { for (var i = 0; i < 3; i++) fly(E, A, t, i, i * 90); E.later(E.d(560), function () { impact(E, t); }); }); }
    function skill(E, A, ts) {
      ring(E, A.cx, A.cy, 150, 700, C[1]);
      ts.forEach(function (t, k) {
        fly(E, A, t, k, k * 80);
        E.later(E.d(450 + k * 80), function () {
          ring(E, t.cx, t.cy, 160, 1100, C[k % 3]);
          for (var i = 0; i < 5; i++) put(E, "bs-orbit", t.cx, t.cy, 1100, card(i), "", { "--a": i * 72 + "deg" });
        });
        E.later(E.d(1350 + k * 60), function () { impact(E, t); put(E, "bs-def", t.cx, t.cy, 800, "⛨<b>DEF ▼</b>"); });
      });
    }
    function ult(E, A, ts, art) {
      var W = E.W || 600, H = E.H || 600, m = Math.min(W, H), O = { cx: W / 2, cy: H / 2 };
      E.s.backdrop("bsv", E.d(3500));
      if (E.L.overlays) {
        
        for (var i = 0; i < 18; i++) put(E, "bs-star", W * ((i * 37) % 100) / 100, H * ((i * 59) % 100) / 100, 2600, "", "animation-delay:" + E.d((i % 6) * 150) + "ms;background:" + C[i % 3]);
        if (art) put(E, "bs-art", O.cx, O.cy, 2000, '<img alt="" src="' + String(art).replace(/"/g, "&quot;") + '">');
        put(E, "bs-title", O.cx, H * 0.14, 2500, "<strong>Bliss of Otherworld's Embrace</strong>");
      }
      ring(E, O.cx, O.cy, m * 0.9, 2700, C[0]);
      E.later(E.d(500), function () {
        ring(E, O.cx, O.cy, m * 0.6, 2000, C[2]);
        var n = E.L.rich ? 12 : 6;
        for (var i = 0; i < n; i++) put(E, "bs-wheel", O.cx, O.cy, 1900, card(i), "", { "--a": i * 360 / n + "deg", "--r": Math.round(m * 0.34) + "px" });
      });
      E.later(E.d(1500), function () { for (var i = 0; i < 6; i++) put(E, "bs-mirror", W * (0.1 + i * 0.16), H * (i % 2 ? 0.7 : 0.3), 1200, "", "animation-delay:" + E.d(i * 70) + "ms"); });
      E.later(E.d(2350), function () { ts.forEach(function (t, i) { fly(E, O, t, i, 0); }); });
      E.later(E.d(2780), function () { put(E, "bs-flash", O.cx, O.cy, 600); ts.forEach(function (t) { impact(E, t); shards(E, t, 9, 90); put(E, "bs-def bs-epi", t.cx, t.cy, 900, "👁<b>Epiphany</b>"); }); });
    }
    function burst(E, R) { ring(E, R.cx, R.cy, 90, 500, C[2]); shards(E, R, 8, 48); }
    function duet(E, R) {
      burst(E, R); ring(E, R.cx, R.cy, 150, 750, "#ff4fb4");
      put(E, "bs-web", R.cx, R.cy, 700, '<svg viewBox="0 0 100 100" width="160" height="160" fill="none" stroke="#e9b3ff" stroke-width="2.5"><path d="M2 14L36 38L26 48L50 50L68 76L64 60L98 88M98 10L64 40L76 50L50 50L30 74L36 58L4 90"/></svg>');
    }
    var b0 = basic, s0 = skill, u0 = ult, i0 = impact, u0b = burst;
    var TAROT = "<u>&#9789;</u><s>&#10022;</s>";
    basic = function (E, A, ts) { b0(E, A, ts); p8(E, "tarot", A.cx, A.cy - 30, 420, 0, TAROT); };
    impact = function (E, R) { i0(E, R); p8ring(E, R.cx, R.cy, p8n(E, 8), 70, "shard", 620, 0); };
    skill = function (E, A, ts) { s0(E, A, ts); for (var i = 0; i < 5; i++) p8(E, "tarot p8-fan", A.cx, A.cy - 20, 800, i * 45, TAROT, { "--a": (i - 2) * 24 + "deg" }); };
    ult = function (E, A, ts, art) {
      u0(E, A, ts, art); var W = E.W || 600, H = E.H || 600, x = W / 2, y = H / 2;
      if (E.L.overlays) p8(E, "gate", x, y, 2400, 150);
      [0.22, 0.5, 0.78].forEach(function (f, i) { p8(E, "tarot p8-giant", W * f, y, 1500, 700 + i * 320, TAROT); });
      p8ring(E, x, y, p8n(E, 10), Math.min(W, H) * 0.38, "wing", 1500, 900, "&#120081;");
      ts.forEach(function (t) { p8(E, "beam", t.cx, t.cy, 520, 2650); p8ring(E, t.cx, t.cy, p8n(E, 12), 95, "dust", 750, 2900); });
    };
    burst = function (E, R) { u0b(E, R); p8(E, "sigil", R.cx, R.cy, 700, 0, "&#128065;"); };
    function cast(E, cat, A, ts, art) { if (cat === "ultimate") ult(E, A, ts, art); else if (cat === "skill") skill(E, A, ts); else basic(E, A, ts); }
    return { cast: cast, impact: impact, burst: burst, duet: duet };
  })();
  Fx.impact.blackswan = function (E, P, t) { BSV.impact(E, t); };
  Profiles.register("hsr.blackswan", { label: "Black Swan", colors: { main: "#b77cff", sub: "#66d9ff", core: "#ffe9fb", dark: "#12052b" }, impact: "blackswan" });
  /* ===== Jiaoqiu VFX: pink-red fox fire, lotus, talismans ===== */
  var JQV = (function () {
    function put(E, cls, x, y, dur, html, vars) { var d = E.d(dur), st = "animation-duration:" + d + "ms;"; for (var k in vars || {}) st += k + ":" + vars[k] + ";"; E.s.spawn("jq", x, y, { dur: d, html: '<i class="' + cls + '" style="' + st + '">' + (html || "") + "</i>" }); }
    function px(n) { return Math.round(n) + "px"; }
    function fly(E, a, b, bend) { put(E, "jq-flame jq-fly", a.cx, a.cy, 450, "", { "--dx": px(b.cx - a.cx), "--dy": px(b.cy - a.cy), "--b": px(bend) }); }
    function lotus(E, x, y, size, dur) { var p = ""; for (var i = 0; i < 8; i++) p += '<path d="M50 50C36 34 40 16 50 4C60 16 64 34 50 50Z" transform="rotate(' + i * 45 + ' 50 50)"/>'; put(E, "jq-lotus", x, y, dur, '<svg width="' + size + '" height="' + size + '" viewBox="0 0 100 100" fill="#ff4f86" fill-opacity=".45" stroke="#ffd0dc">' + p + "</svg>"); }
    function impact(E, t) { put(E, "jq-ring", t.cx, t.cy, 480); var n = Math.max(3, Math.round(8 * E.L.particles)); for (var i = 0; i < n; i++) put(E, "jq-flame jq-burst", t.cx, t.cy, 600, "", { "--dx": px(Math.cos(i * 6.283 / n) * 55), "--dy": px(Math.sin(i * 6.283 / n) * 55 - 15) }); }
    function fox(E, x, y, size, dur) { put(E, "jq-fox", x, y, dur, '<svg width="' + size + '" height="' + size + '" viewBox="0 0 100 100" fill="#ff5c8a" fill-opacity=".8" stroke="#fff0c2" stroke-width="1.5"><path d="M10 8L36 30Q50 24 64 30L90 8L84 52L50 92L16 52Z"/><path d="M28 48l14 5-12 4zM72 48l-14 5 12 4z" fill="#fff6d0"/></svg>'); }
    function cast(E, cat, A, ts, art) {
      var W = E.W || 600, H = E.H || 600, m = Math.min(W, H), O = { cx: W / 2, cy: H / 2 };
      if (cat === "basic") { ts.forEach(function (t) { [-45, 0, 45].forEach(function (b, i) { E.later(E.d(i * 80), function () { fly(E, A, t, b); }); }); E.later(E.d(600), function () { impact(E, t); }); }); return; }
      if (cat === "skill") {
        fox(E, A.cx, A.cy, 120, 800); lotus(E, A.cx, A.cy, 140, 900);
        E.later(E.d(350), function () { ts.forEach(function (t, i) { fly(E, A, t, i % 2 ? 70 : -70); }); });
        E.later(E.d(800), function () { ts.forEach(function (t) { lotus(E, t.cx, t.cy, 130, 1000); impact(E, t); [-30, 0, 30].forEach(function (x) { put(E, "jq-talis", t.cx + x, t.cy, 900, "炙"); }); }); });
        return;
      }
      if (E.L.overlays) {
        put(E, "jq-void", O.cx, O.cy, 3400, "", { width: px(W), height: px(H) });
        if (art) put(E, "jq-art", O.cx, O.cy, 1500, '<img alt="" src="' + String(art).replace(/"/g, "&quot;") + '">');
        put(E, "jq-title", O.cx, H * 0.14, 2600, "Pyrograph Arcanum");
      }
      lotus(E, O.cx, O.cy, m * 0.85, 3000);
      E.later(E.d(500), function () { for (var i = 0; i < 12; i++) put(E, "jq-flame jq-gather", O.cx, O.cy, 1300, "", { "--a": i * 30 + "deg", "--r": px(m * 0.45) }); });
      E.later(E.d(1400), function () { fox(E, O.cx, O.cy, m * 0.5, 1200); for (var i = 0; i < 6; i++) put(E, "jq-talis", W * (0.1 + i * 0.16), H * (i % 2 ? 0.68 : 0.32), 1100, "炙"); });
      E.later(E.d(2350), function () { ts.forEach(function (t, i) { fly(E, O, t, i % 2 ? 50 : -50); }); });
      E.later(E.d(2800), function () { put(E, "jq-flash", O.cx, O.cy, 550); ts.forEach(function (t) { lotus(E, t.cx, t.cy, 170, 700); impact(E, t); }); });
    }
    var c0 = cast;
    cast = function (E, cat, A, ts, art) {
      c0(E, cat, A, ts, art); var W = E.W || 600, H = E.H || 600;
      if (cat === "basic") ts.forEach(function (t) { [0.25, 0.5, 0.75].forEach(function (f, i) { p8(E, "paw", A.cx + (t.cx - A.cx) * f, A.cy + (t.cy - A.cy) * f + (i % 2 ? 12 : -12), 520, i * 110, "&#128062;"); }); p8ring(E, t.cx, t.cy, p8n(E, 8), 60, "petal", 700, 600); });
      else if (cat === "skill") ts.forEach(function (t) { p8(E, "vortex", t.cx, t.cy, 900, 750); p8ring(E, t.cx, t.cy, p8n(E, 10), 65, "petal", 900, 800); });
      else {
        p8ring(E, W / 2, H / 2, p8n(E, 18), Math.min(W, H) * 0.46, "petal", 1600, 100);
        [1700, 2050, 2400].forEach(function (at, i) { p8(E, "wave", W / 2, H / 2, 750, at, "", { "--s": 2 + i }); });
        ts.forEach(function (t) { p8(E, "pillar", t.cx, t.cy, 620, 2800); p8ring(E, t.cx, t.cy, p8n(E, 12), 100, "petal", 850, 2820); });
      }
    };
    return { cast: cast, impact: impact };
  })();
  Fx.impact.jiaoqiu = function (E, P, t) { JQV.impact(E, t); };
  Profiles.register("hsr.jiaoqiu", { label: "Jiaoqiu", colors: { main: "#ff4f86", sub: "#ff9a6b", core: "#ffe6ee", dark: "#2a0511" }, impact: "jiaoqiu" });
  /* ===== Silver Wolf VFX: pixels, glitch and arcade hacking. Nodes belong to the FX stage. No screen shake. ===== */
  var SWV = (function () {
    var C = ["#b58cff", "#4ff3ff", "#ff4fd8"];
    function px(n) { return Math.round(n) + "px"; }
    function put(E, cls, x, y, dur, html, vars, delay) { var d = E.d(dur), st = "animation-duration:" + d + "ms;animation-delay:" + E.d(delay || 0) + "ms;"; for (var k in vars || {}) st += k + ":" + vars[k] + ";"; E.s.spawn("sw", x, y, { dur: d + E.d(delay || 0), html: '<i class="' + cls + '" style="' + st + '">' + (html || "") + "</i>" }); }
    function pixels(E, x, y, n, r, dur, gather) { n = Math.max(4, Math.round(n * E.L.particles)); for (var i = 0; i < n; i++) { var a = i * 6.283 / n, q = r * (0.6 + (i % 3) * 0.25); put(E, gather ? "sw-px sw-in" : "sw-px sw-out", x, y, dur, "", { "--dx": px(Math.cos(a) * q), "--dy": px(Math.sin(a) * q), "--c": C[i % 3] }, (i % 4) * 30); } }
    function shot(E, a, b, i) { put(E, "sw-bullet", a.cx, a.cy, 380, "", { "--dx": px(b.cx - a.cx), "--dy": px(b.cy - a.cy + (i - 1) * 10), "--c": C[i % 3] }, i * 90); }
    function impact(E, t) { pixels(E, t.cx, t.cy, 12, 62, 520); [-18, 4, 22].forEach(function (y, i) { put(E, "sw-glitch", t.cx, t.cy + y, 360, "", { "--c": C[i] }, i * 50); }); }
    function tags(E, t, list) { list.forEach(function (s, i) { put(E, "sw-tag", t.cx, t.cy - 34 + i * 24, 1000, s, { "--c": C[(i + 1) % 3] }, i * 120); }); }
    function panel(E, x, y, dur, lines) { put(E, "sw-panel", x, y, dur, "<b>&#9646; SW://ROOT</b>" + lines.map(function (l, i) { return '<span style="animation-delay:' + E.d(150 + i * 170) + 'ms">' + l + "</span>"; }).join("")); }
    function cast(E, cat, A, ts, art) {
      var W = E.W || 600, H = E.H || 600, O = { cx: W / 2, cy: H / 2 };
      if (cat === "basic") {
        put(E, "sw-lock sw-mini", A.cx, A.cy, 420);
        ts.forEach(function (t) { [0, 1, 2].forEach(function (i) { shot(E, A, t, i); }); E.later(E.d(520), function () { impact(E, t); tags(E, t, ["BUG!"]); }); });
      } else if (cat === "skill") {
        panel(E, O.cx, H * 0.2, 1400, ["&gt; scan --target", "&gt; inject bug.exe", "&gt; implant weakness", "ACCESS GRANTED"]);
        ts.forEach(function (t) {
          E.later(E.d(300), function () { put(E, "sw-lock", t.cx, t.cy, 900); pixels(E, t.cx, t.cy, 14, 100, 600, true); });
          E.later(E.d(900), function () { impact(E, t); put(E, "sw-code", t.cx, t.cy, 700, "0101<br>0xBUG<br>1100"); tags(E, t, ["\u2694 ATK BUG", "\u26E8 DEF BUG", "\u00BB SPD BUG"]); });
        });
      } else {
        put(E, "sw-void", O.cx, O.cy, 3300, "", { width: px(W), height: px(H) });
        if (art) put(E, "sw-art", O.cx, O.cy, 1200, '<img alt="" src="' + String(art).replace(/"/g, "&quot;") + '">');
        put(E, "sw-title", O.cx, H * 0.13, 2500, "USER BANNED");
        ["\u25B2", "\u25CF", "\u25A0", "\u2716", "\u2605", "\u2665", "\u25C6", "\u271A"].forEach(function (g, i) { put(E, "sw-icon", W * (0.08 + i * 0.12), H * (i % 2 ? 0.76 : 0.28), 1500, g, { "--c": C[i % 3] }, 200 + i * 90); });
        E.later(E.d(800), function () { panel(E, O.cx, H * 0.82, 1500, ["&gt; breach firewall", "&gt; delete defense", "&gt; ban user"]); ts.forEach(function (t) { put(E, "sw-lock sw-big", t.cx, t.cy, 1400); }); });
        E.later(E.d(1900), function () { ts.forEach(function (t) { put(E, "sw-hammer", t.cx, t.cy, 550, "BAN"); }); });
        E.later(E.d(2400), function () { ts.forEach(function (t) { impact(E, t); pixels(E, t.cx, t.cy, 24, 150, 750); put(E, "sw-ring", t.cx, t.cy, 650); put(E, "sw-armor", t.cx, t.cy, 900, "\u26E8"); tags(E, t, ["DEF \u25BC\u25BC", "RES \u25BC"]); }); });
      }
    }
    var c0 = cast;
    cast = function (E, cat, A, ts, art) {
      c0(E, cat, A, ts, art); var W = E.W || 600, H = E.H || 600;
      if (cat === "basic") ts.forEach(function (t) { p8(E, "reticle", t.cx, t.cy, 650, 0); [0.3, 0.55, 0.8].forEach(function (f, i) { p8(E, "block", A.cx + (t.cx - A.cx) * f, A.cy + (t.cy - A.cy) * f, 300, 90 + i * 70); }); });
      else if (cat === "skill") ts.forEach(function (t) { p8(E, "reticle", t.cx, t.cy, 900, 200); [-48, -24, 24, 48].forEach(function (dx, i) { p8(E, "stream", t.cx + dx, t.cy, 850, i * 80, "1<br>0<br>1<br>1<br>0"); }); p8(E, "load", t.cx, t.cy + 52, 800, 150, "<u></u>"); });
      else {
        if (E.L.overlays) [[0.2, 0.3], [0.78, 0.26], [0.24, 0.72], [0.76, 0.68]].forEach(function (q, i) { p8(E, "win", W * q[0], H * q[1], 1700, 300 + i * 220, "<b>SW://" + ["SCAN", "BREACH", "INJECT", "PURGE"][i] + "</b><u></u>"); });
        ts.forEach(function (t) { p8(E, "reticle", t.cx, t.cy, 1500, 900); p8ring(E, t.cx, t.cy, p8n(E, 16), 110, "block", 800, 2420); });
      }
    };
    return { cast: cast, impact: impact };
  })();
  Fx.impact.silverwolf = function (E, P, t) { SWV.impact(E, t); };
  Fx.cast.castorice = function (E, P, a, o) {
    ring(E, a.cx, a.cy, P.colors.main, 130, 620, "in"); ring(E, a.cx, a.cy, P.colors.sub, 80, 460, "in");
    burst(E, a.cx, a.cy, o.cat === "basic" ? 6 : 16, { colors: [P.colors.main, P.colors.sub, P.colors.core], dist: 70, shape: "dia", up: true });
  };
  Fx.trail.castorice = function (E, P, a, t, o) { beam(E, a, t, o.cat === "basic" ? 4 : 10, P.colors.main, P.colors.core, 340); burst(E, (a.cx + t.cx) / 2, (a.cy + t.cy) / 2, 5, { colors: [P.colors.sub], dist: 36, shape: "dia" }); };
  Fx.impact.castorice = function (E, P, t, o) {
    ring(E, t.cx, t.cy, P.colors.main, o.big ? 150 : 80, 480); flash(E, t.cx, t.cy, P.colors.sub, o.big ? 130 : 80, 320);
    burst(E, t.cx, t.cy, o.big ? 18 : 9, { colors: [P.colors.main, P.colors.sub, P.colors.core], dist: 64, shape: "shard" });
    E.later(E.d(140), function () { ring(E, t.cx, t.cy, P.colors.sub, o.big ? 100 : 56, 380); });
  };
  Fx.ult.castorice = function (E, P, a, ts) {
    ring(E, a.cx, a.cy, P.colors.sub, 240, 800);
    ts.forEach(function (t, i) { E.later(E.d(i * 90), function () { ring(E, t.cx, t.cy, P.colors.main, 120, 700, "in"); beam(E, a, t, 18, P.colors.main, P.colors.core, 480); }); });
  };
  Profiles.register("hsr.castorice", { label: "Castorice", colors: { main: "#9b5cff", sub: "#e3b8ff", core: "#ffffff", dark: "#12001f" }, cast: "castorice", trail: "castorice", impact: "castorice", ult: { bg: "generic", release: "castorice" }, particle: ["dia", "shard"] });
  Profiles.register("hsr.silverwolf", { label: "Silver Wolf", colors: { main: "#b58cff", sub: "#4ff3ff", core: "#f3ecff", dark: "#0d0522" }, impact: "silverwolf" });
  Profiles.register("wuwa.verina", { label: "Verina", colors: { main: "#d9ef6b", sub: "#3f9b73", core: "#fffbe0", dark: "#0c2118" } });
  Profiles.register("genshin.sara", { label: "Kujou Sara", colors: { main: "#a855f7", sub: "#ffd66b", core: "#ffffff", dark: "#12062a" } });
  Profiles.register("genshin.ronova", { label: "Ronova", colors: { main: "#dc143c", sub: "#4b0f5c", core: "#fff4f6", dark: "#0b0007" } });
  Profiles.register("genshin.yae", { label: "Yae Miko", colors: { main: "#ff8fd0", sub: "#8b4fd6", core: "#fff0fb", dark: "#1a0826" } });
  Profiles.register("wuwa.zhezhi", { label: "Zhezhi", colors: { main: "#6fb8e8", sub: "#2f6f9f", core: "#eef8ff", dark: "#061725" } });
  /* ===== Hysilens VFX: sea, strings and stage. Every node is owned by the FX stage, so skip / cancel removes it. ===== */
  var HYV = (function () {
    var COL = { wind_shear: "#6dffc4", bleed: "#ff4d79", burn: "#ff9a3d", shock: "#c58bff" };
    function put(E, cls, x, y, dur, html, style, vars) { return E.s.spawn("hy " + cls, x, y, { dur: E.d(dur), html: html, style: style, vars: vars }); }
    function svg(w, h, vb, body) { return '<svg width="' + w + '" height="' + h + '" viewBox="' + vb + '" style="left:' + (-w / 2) + "px;top:" + (-h / 2) + 'px" preserveAspectRatio="none">' + body + "</svg>"; }
    function path(d, c, w, cls, delay) { return '<path class="' + (cls || "dr") + '" pathLength="1" d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" style="animation-delay:' + (delay || 0) + 'ms"/>'; }
    function notes(E, x1, y1, x2, y2, n, dur) {
      for (var i = 0; i < n; i++) put(E, "hy-note", x1, y1, dur + i * 45, ["♪", "♫", "♬", "𝄞"][i % 4], "color:" + (i % 2 ? "#8ff7ff" : "#f3b6ff") + ";animation-delay:" + E.d(i * 45) + "ms", { "--dx": Math.round(x2 - x1) + "px", "--dy": Math.round(y2 - y1) + "px", "--b": Math.round((i % 2 ? 1 : -1) * (20 + (i % 3) * 14)) + "px" });
    }
    function drops(E, R, n, color) {
      n = Math.max(3, Math.round(n * E.L.particles));
      for (var i = 0; i < n; i++) { var a = -Math.PI + (i + 0.5) * Math.PI / n, r = 36 + (i % 3) * 16; put(E, "hy-drop", R.cx, R.cy, 620, "", "background:" + color, { "--dx": Math.round(Math.cos(a) * r) + "px", "--dy": Math.round(Math.sin(a) * r) + "px" }); }
    }
    function slash(E, R, big) {
      var w = big ? 190 : 140;
      put(E, "hy-slash", R.cx, R.cy, 520, svg(w, w, "0 0 100 100", path("M8 78C28 20 66 4 94 16", "#3b1d8f", 13) + path("M8 78C28 20 66 4 94 16", "#8ff7ff", 6) + path("M8 78C28 20 66 4 94 16", "#fff", 2) + path("M16 90C44 52 70 40 92 40", "#f3b6ff", 3, "dr", 90)));
    }
    function impact(E, R, o) {
      o = o || {};
      put(E, "hy-hit", R.cx, R.cy, 560, svg(120, 120, "0 0 100 100", '<path d="M50 4L57 40L96 50L57 60L50 96L43 60L4 50L43 40Z" fill="#eaffff"/><path d="M20 20L48 46M80 20L52 46M20 80L48 54M80 80L52 54" stroke="#c58bff" stroke-width="4"/>'));
      put(E, "hy-ripple", R.cx, R.y + R.h * 0.82, 700, svg(150, 56, "0 0 150 56", '<ellipse cx="75" cy="28" rx="70" ry="22" fill="none" stroke="#8ff7ff" stroke-width="3"/><ellipse cx="75" cy="28" rx="46" ry="13" fill="none" stroke="#f3b6ff" stroke-width="2"/>'));
      drops(E, R, o.splash ? 5 : 9, "#8ff7ff");
    }
    function basic(E, A, ts) { ts.forEach(function (t) { put(E, "hy-bow", A.cx, A.cy, 420, "𝄞"); E.later(E.d(150), function () { slash(E, t); notes(E, A.cx, A.cy, t.cx, t.cy, 3, 380); }); }); }
    function skill(E, A, ts) {
      put(E, "hy-ripple", A.cx, A.cy, 800, svg(170, 170, "0 0 100 100", '<circle cx="50" cy="50" r="30" fill="none" stroke="#c58bff" stroke-width="2"/><path d="M14 50A36 36 0 0 1 86 50M6 50A44 44 0 0 1 94 50M86 58A36 36 0 0 1 14 58" fill="none" stroke="#8ff7ff" stroke-width="2.5"/>'));
      var W = E.W || 600, H = E.H || 600;
      ts.forEach(function (t, k) {
        var mx = (A.cx + t.cx) / 2, my = (A.cy + t.cy) / 2, body = "";
        for (var i = -2; i <= 2; i++) body += path("M" + A.cx + " " + (A.cy + i * 7) + "C" + (mx - 90) + " " + (my + i * 14) + " " + (mx + 90) + " " + (my - i * 14) + " " + t.cx + " " + (t.cy + i * 7), i ? (i % 2 ? "#8ff7ff" : "#c58bff") : "#fff", i ? 1.6 : 2.6, "dr", k * 60 + Math.abs(i) * 30);
        put(E, "hy-staff", W / 2, H / 2, 1200, svg(W, H, "0 0 " + W + " " + H, body));
        notes(E, A.cx, A.cy, t.cx, t.cy, E.L.rich ? 7 : 3, 620);
        E.later(E.d(700 + k * 60), function () {
          put(E, "hy-vortex", t.cx, t.cy, 760, svg(140, 140, "0 0 100 100", path("M50 50C58 42 66 56 54 62C38 68 30 46 44 34C62 22 84 40 76 64C66 92 24 90 14 60", "#8ff7ff", 3.5) + path("M50 50C42 58 34 44 46 38C62 32 70 54 56 66C38 78 16 60 24 36C34 8 76 10 86 40", "#c58bff", 3)));
        });
      });
    }
    function ult(E, A, ts, art, name) {
      var W = E.W || 600, H = E.H || 600, size = "width:" + W + "px;height:" + H + "px", m = Math.min(W, H);
      if (E.L.overlays) {
        var lights = '<b class="l1"></b><b class="l2"></b><b class="l3"></b>', staff = "";
        for (var i = 0; i < 5; i++) staff += path("M-20 " + (H * 0.3 + i * 15) + "C" + W * 0.3 + " " + (H * 0.14 + i * 15) + " " + W * 0.65 + " " + (H * 0.52 + i * 15) + " " + (W + 20) + " " + (H * 0.28 + i * 15), i % 2 ? "#8ff7ff" : "#e9c9ff", 1.5, "dr", 500 + i * 70);
        put(E, "hy-sea", 0, 0, 3300, "<u></u><u></u>" + lights, size);
        put(E, "hy-staff", W / 2, H / 2, 3000, svg(W, H, "0 0 " + W + " " + H, staff));
        if (art) put(E, "hy-diva", W * 0.5, H * 0.45, 1900, '<img alt="" src="' + String(art).replace(/"/g, "&quot;") + '">');
        put(E, "hy-title", W / 2, H * 0.17, 2300, "<strong></strong><span>Hysilens</span>");
        for (var n = 0; n < 16; n++) put(E, "hy-bubble", W * ((n * 61) % 100) / 100, H + 20, 2100 + (n % 5) * 180, "", "width:" + (7 + n % 4 * 5) + "px;height:" + (7 + n % 4 * 5) + "px;animation-delay:" + E.d((n % 6) * 140) + "ms", { "--dy": -Math.round(H * (0.55 + (n % 5) / 10)) + "px" });
      }
      var spiral = "";
      for (var a = 0; a < 6; a++) spiral += '<path d="M100 100C128 84 146 112 130 136C104 170 52 150 48 104C44 52 104 20 150 40" transform="rotate(' + a * 60 + ' 100 100)" fill="none" stroke="' + ["#8ff7ff", "#c58bff", "#ff8fd8"][a % 3] + '" stroke-width="' + (a % 2 ? 2 : 4) + '"/>';
      E.later(E.d(650), function () { put(E, "hy-maelstrom", W / 2, H / 2, 2100, svg(m * 1.15, m * 1.15, "0 0 200 200", spiral)); notes(E, W / 2, H / 2, W * 0.1, H * 0.15, 4, 1100); notes(E, W / 2, H / 2, W * 0.9, H * 0.2, 4, 1100); notes(E, W / 2, H / 2, W * 0.5, H * 0.92, 4, 1100); });
      E.later(E.d(1700), function () { ts.forEach(function (t, k) { E.later(E.d(k * 80), function () { slash(E, t, true); }); }); });
      E.later(E.d(2250), function () {
        put(E, "hy-wave", W / 2, H, 1100, svg(W * 1.2, H * 0.8, "0 0 200 120", '<path d="M0 120V70C20 30 46 18 66 36C54 36 48 46 52 56C70 24 108 4 142 24C124 24 116 34 120 46C142 30 176 34 200 66V120Z" fill="#2a1a78" fill-opacity=".85"/><path d="M0 76C20 36 46 24 66 40M52 56C70 24 108 4 142 24M120 46C142 30 176 34 200 66" fill="none" stroke="#bffbff" stroke-width="2.5"/>'));
        ts.forEach(function (t) { put(E, "hy-pillar", t.cx, t.y + t.h, 800, "<i></i>"); });
        if (E.L.flash) put(E, "hy-flash", 0, 0, 480, "", size);
      });
      var el = name && E.layerBox && E.layerBox.querySelector(".hy-title strong"); if (el) el.textContent = name;
    }
    function cast(E, cat, A, ts, art, name) { if (cat === "ultimate") ult(E, A, ts, art, name); else if (cat === "skill") skill(E, A, ts); else basic(E, A, ts); }
    function typeOf(id) { var m = /(wind_shear|bleed|burn|shock)$/.exec(id || ""); return m ? m[1] : "shock"; }
    function mark(E, R, id) {
      var t = typeOf(id), c = COL[t], shape = { wind_shear: "M14 40C40 20 74 24 80 40C86 56 62 62 56 50M10 60C36 46 60 66 90 58", bleed: "M24 14L40 82M46 10L62 88M70 18L82 74", burn: "M50 88C22 80 26 52 44 38C42 52 54 54 54 40C54 28 58 18 66 10C62 32 84 46 76 66C72 80 62 86 50 88Z", shock: "M58 6L28 52H48L36 94L76 40H54L68 6Z" }[t];
      put(E, "hy-mark", R.cx, R.cy, 760, svg(86, 86, "0 0 100 100", '<circle cx="50" cy="50" r="46" fill="#12082acc" stroke="' + c + '" stroke-width="3" stroke-dasharray="14 6"/><path d="' + shape + '" fill="' + (t === "burn" || t === "shock" ? c : "none") + '" stroke="' + c + '" stroke-width="6" stroke-linecap="round"/>'));
    }
    function passive(E, S, R) {
      put(E, "hy-clef", S.cx, S.y + 8, 850, "𝄞");
      put(E, "hy-ripple", S.cx, S.cy, 700, svg(120, 120, "0 0 100 100", '<circle cx="50" cy="50" r="40" fill="none" stroke="#c58bff" stroke-width="3" stroke-dasharray="3 7"/><circle cx="50" cy="50" r="28" fill="none" stroke="#8ff7ff" stroke-width="2"/>'));
      notes(E, S.cx, S.cy, R.cx, R.cy, 3, 560);
    }
    function echo(E, R) {
      put(E, "hy-echo", R.cx, R.cy, 520, svg(110, 110, "0 0 100 100", path("M12 24L88 76", "#fff", 4) + path("M88 24L12 76", "#8ff7ff", 3, "dr", 60) + '<circle cx="50" cy="50" r="22" fill="none" stroke="#c58bff" stroke-width="3"/>') + "<b>♪</b>");
    }
    function tick(E, R, id) { mark(E, R, id); drops(E, R, 5, COL[typeOf(id)]); }
    /* Kafka detonating one of Hysilens' DoTs */
    function duet(E, R) {
      put(E, "hy-duet", R.cx, R.cy, 850, svg(170, 170, "0 0 100 100", path("M4 20L34 44L26 52L50 50L72 74L68 58L96 82", "#ff4fb4", 3.5) + path("M96 18L66 42L74 52L50 50L30 72L34 58L4 82", "#8ff7ff", 3.5, "dr", 80) + path("M50 8A42 42 0 1 1 49.9 8", "#c58bff", 3, "dr", 120)) + "<b>♫ DUET ♫</b>");
      drops(E, R, 10, "#ff8fd8");
    }
    return { cast: cast, impact: impact, mark: mark, passive: passive, echo: echo, tick: tick, duet: duet };
  })();
  Fx.impact.hysilens = function (E, P, t, o) { HYV.impact(E, t, o); };
  Profiles.register("hsr.hysilens", { label: "Hysilens", colors: { main: "#8a6bff", sub: "#8ff7ff", core: "#eafcff", dark: "#0c0630" }, impact: "hysilens" });

  /* ===== Ruan Mei VFX: zither, strings, plum blossoms (presentation only; nodes owned by the FX stage) ===== */
  var RMV = (function () {
    function put(E, cls, x, y, dur, html, delay) { var d = E.d(dur), dl = E.d(delay || 0); E.s.spawn("rm", x, y, { dur: d + dl, html: '<i class="' + cls + '" style="--d:' + d + 'ms;--w:' + dl + 'ms">' + html + "</i>" }); }
    function svg(w, h, body) { return '<svg width="' + w + '" height="' + h + '" viewBox="' + (-w / 2) + " " + (-h / 2) + " " + w + " " + h + '" style="left:' + (-w / 2) + "px;top:" + (-h / 2) + 'px">' + body + "</svg>"; }
    function flower(x, y, r) { var p = ""; for (var i = 0; i < 5; i++) p += '<ellipse cy="' + (-r * .6) + '" rx="' + (r * .48) + '" ry="' + (r * .6) + '" transform="rotate(' + i * 72 + ')"/>'; return '<g transform="translate(' + x + " " + y + ')"><g class="fl">' + p + '<circle r="' + (r * .22) + '" fill="#ffe59a"/></g></g>'; }
    var RUAN = '<g class="ruan"><circle cy="24" r="30" fill="#2f6f68" stroke="#d9fff5" stroke-width="3"/><path d="M-6 -4V-62q6-9 12 0V-4" fill="#7a4a58" stroke="#ffd9e6"/><path class="st" d="M-4 -56V44M0 -56V44M4 -56V44"/></g>';
    function strings(w) { var s = ""; for (var i = 0; i < 4; i++) s += '<path class="st v" style="animation-delay:' + i * 110 + 'ms" d="M' + -w / 2 + " " + (i * 12 - 18) + "Q0 " + (i * 12 - 18) + " " + w / 2 + " " + (i * 12 - 18) + '"/>'; return s; }
    function curve(dx, dy) { return "M0 0Q" + (dx / 2 - dy * .25) + " " + (dy / 2 - Math.abs(dx) * .3 - 40) + " " + dx + " " + dy; }
    function stream(E, a, t, delay) {
      var p = curve(t.cx - a.cx, t.cy - a.cy), h = '<svg width="1" height="1"><path class="dr" pathLength="1" d="' + p + '"/></svg>';
      for (var i = 0; i < 6; i++) h += '<b style="offset-path:path(\'' + p + '\');animation-delay:' + E.d((delay || 0) + i * 55) + 'ms">' + (i % 2 ? "🌸" : "♪") + "</b>";
      put(E, "flow", a.cx, a.cy, 650, h, delay);
    }
    function bloom(E, t, delay) { put(E, "pop", t.cx, t.cy, 650, svg(170, 170, flower(0, 0, 40) + flower(-48, 26, 17) + flower(44, -34, 20)), delay); }
    function branch(E, t, delay, dur) { put(E, "grow", t.cx, t.cy, dur, svg(190, 190, '<path class="br dr" pathLength="1" d="M-70 70C-90 0-55-55 5-70M-72 12L-42-8M-42-48L-5-42M-68 70C-20 85 40 75 72 30"/>' + flower(5, -70, 14) + flower(-42, -8, 11) + flower(-5, -42, 10) + flower(72, 30, 13) + flower(-55, -50, 12)), delay); }
    function ribbon(w, y, c, delay) { return '<path class="dr rib" pathLength="1" style="stroke:' + c + ";animation-delay:" + delay + 'ms" d="M' + -w / 2 + " " + y + "C" + -w / 4 + " " + (y - 160) + " " + w / 4 + " " + (y + 160) + " " + w / 2 + " " + y + '"/>'; }
    function cast(E, cat, a, ts) {
      var W = root.innerWidth || 800, H = root.innerHeight || 600;
      if (cat === "basic") {
        put(E, "pop", a.cx, a.cy, 750, svg(180, 160, RUAN + strings(150)));
        ts.forEach(function (t) { stream(E, a, t, 250); bloom(E, t, 850); });
      } else if (cat === "skill") {
        put(E, "pop", a.cx, a.cy, 1500, svg(Math.min(W, 520), 200, strings(Math.min(W, 520)) + RUAN));
        ts.forEach(function (t, i) { stream(E, a, t, 450 + i * 110); branch(E, t, 850 + i * 130, 1100); put(E, "tag", t.cx, t.cy - 50, 900, "♫ DMG↑ BREAK↑", 1100 + i * 130); });
      } else {
        E.s.backdrop("rmv", E.d(2900));
        put(E, "pop", W / 2, H * .5, 2400, svg(220, 240, '<g transform="scale(1.7)">' + RUAN + "</g>"), 150);
        [0, 1, 2].forEach(function (i) { put(E, "wave", W / 2, H * .5, 1100, svg(W, 340, ribbon(W, -50 + i * 45, ["#aef4e4", "#ffc2d8", "#e9d6ff"][i], 0) + strings(W * .8)), 550 + i * 380); });
        [[.14, .26], [.86, .24], [.16, .78], [.84, .76]].forEach(function (p, i) { branch(E, { cx: W * p[0], cy: H * p[1] }, 500 + i * 150, 2000); });
        var rain = ""; for (var i = 0; i < (W < 600 ? 12 : 24); i++) rain += '<b style="left:' + ((i * 41) % 100 - 50) + "vw;animation-delay:" + E.d(i * 60) + 'ms">' + (i % 3 ? "🌸" : "♫") + "</b>";
        put(E, "rain", W / 2, 0, 2600, rain, 200);
        put(E, "sweep", W / 2, H / 2, 800, "", 2050);
        ts.forEach(function (t, i) { bloom(E, t, 2300 + i * 70); put(E, "tag", t.cx, t.cy - 50, 800, "❄ RES PEN↑", 2350); });
      }
    }
    var c0 = cast;
    cast = function (E, cat, a, ts) {
      c0(E, cat, a, ts); if (!a || !ts.length) return; var W = E.W || 600, H = E.H || 600;
      if (cat === "basic") ts.forEach(function (t) { if (t === a) return; [0.3, 0.55, 0.8].forEach(function (f, i) { p8(E, "plum", a.cx + (t.cx - a.cx) * f, a.cy + (t.cy - a.cy) * f - (i === 1 ? 28 : 8), 420, i * 100); }); p8ring(E, t.cx, t.cy, p8n(E, 6), 54, "crystal", 650, 420); });
      else {
        p8(E, "helix", a.cx, a.cy, 1300, 0, "<b></b><b></b><b></b>");
        ts.forEach(function (t, k) { var dx = t.cx - a.cx, dy = t.cy - a.cy; p8(E, "string", a.cx + dx / 2, a.cy + dy / 2, 1100, 200 + k * 90, "", { width: Math.round(Math.sqrt(dx * dx + dy * dy)) + "px", "--r": Math.atan2(dy, dx) + "rad" }); p8ring(E, t.cx, t.cy, p8n(E, 5), 46, "plum", 900, 500 + k * 90); });
        if (cat === "ultimate") [0, 1, 2].forEach(function (i) { p8ring(E, W / 2, H / 2, p8n(E, 6 + i * 4), Math.min(W, H) * (0.14 + i * 0.13), "plum", 1100, 500 + i * 450); });
      }
    };
    return { cast: cast };
  })();
  Profiles.register("hsr.gallagher", { label: "Gallagher", colors: { main: "#ff5a36", sub: "#ffa13d", core: "#fff0e0", dark: "#2b0805" }, impact: "gallagher" });
  Profiles.register("hsr.ruanmei", { label: "Ruan Mei", colors: { main: "#8fe3d0", sub: "#ffb7d0", core: "#f3fffb", dark: "#0b2a2a" }, impact: "ruanmei" });
  Fx.impact.ruanmei = function (E, P, t) { RMV.cast(E, "basic", t, []); };
  Profiles.register("hsr.fugue", { label: "Fugue", colors: { main: "#ff5a36", sub: "#ffc95c", core: "#fff8ea", dark: "#2a0705" }, impact: "fugue" });
  Profiles.register("hsr.dahlia", { label: "The Dahlia", colors: { main: "#b3124f", sub: "#e8a27c", core: "#fff1ea", dark: "#1c0612" }, impact: "dahlia" });
  Fx.impact.dahlia = function (E, P, t, o) { if (window.gaDlImpact) window.gaDlImpact(t, { cat: o && o.cat, sc: E.L.scale }); };
  Fx.impact.fugue = function (E, P, t) { if (window.gaFgFx) window.gaFgFx("basic", t, [t]); };

  /* ===== Aventurine VFX: procedural casino canvas (presentation only; shares the kfRun rAF loop) ===== */
  var AV = { G: "#f0c24b", H: "#fff3c4", D: "#8a5a0c", E: "#35e0a1", T: "#48d8ff", P: "#9b5cff", B: "#3f7bff" };
  var AVGEM = [AV.E, AV.T, AV.P, AV.B];
  function avPen(g) {
    function path(p, fill, stroke, w) { g.beginPath(); p.forEach(function (q, i) { g[i ? "lineTo" : "moveTo"](q[0], q[1]); }); if (fill) { g.closePath(); g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 1; g.stroke(); } }
    function circ(x, y, r, fill, stroke, w, sy) { if (r <= 0) return; g.beginPath(); g.ellipse(x, y, r, r * (sy || 1), 0, 0, 6.283); if (fill) { g.fillStyle = fill; g.fill(); } if (stroke) { g.strokeStyle = stroke; g.lineWidth = w || 1; g.stroke(); } }
    function al(v) { g.globalAlpha = kfClamp(v); }
    function glow(x, y, r, c, a) { if (a <= 0 || r <= 0) return; var gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, c); gr.addColorStop(1, "rgba(0,0,0,0)"); al(a); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    function poly(x, y, r, n, rot, sy) { var p = [], i; for (i = 0; i <= n; i++) { var a = rot + i * 6.283 / n; p.push([x + Math.cos(a) * r, y + Math.sin(a) * r * (sy || 1)]); } return p; }
    /* poker chip flipping on its own axis: thickness, edge stripes, inlay */
    function chip(x, y, r, spin, a, c) {
      if (a <= 0) return; al(a); var k = Math.cos(spin), w = Math.max(0.12, Math.abs(k));
      g.save(); g.translate(x, y); g.rotate(Math.sin(spin * 0.37) * 0.35); g.scale(w, 1);
      circ(r * 0.22, 0, r, AV.D); circ(0, 0, r, k > 0 ? (c || AV.G) : "#168a66", AV.H, 1);
      for (var i = 0; i < 6; i++) { g.beginPath(); g.arc(0, 0, r * 0.83, i * 1.047, i * 1.047 + 0.42); g.strokeStyle = "#fff"; g.lineWidth = r * 0.26; g.stroke(); }
      circ(0, 0, r * 0.52, "#10241f", AV.H, 1); path(poly(0, 0, r * 0.36, 4, spin * 0.5), AV.G); g.restore();
    }
    /* true 3D die: rotated cube, back faces culled, pips follow each face */
    var FACES = [[[0,0,1],[1,0,0],[0,1,0],1], [[0,0,-1],[-1,0,0],[0,1,0],6], [[1,0,0],[0,0,-1],[0,1,0],3], [[-1,0,0],[0,0,1],[0,1,0],4], [[0,1,0],[1,0,0],[0,0,-1],5], [[0,-1,0],[1,0,0],[0,0,1],2]];
    var PIPS = { 1: [[0,0]], 2: [[-1,-1],[1,1]], 3: [[-1,-1],[0,0],[1,1]], 4: [[-1,-1],[1,-1],[-1,1],[1,1]], 5: [[-1,-1],[1,-1],[0,0],[-1,1],[1,1]], 6: [[-1,-1],[1,-1],[-1,0],[1,0],[-1,1],[1,1]] };
    function die(x, y, s, rx, ry, a) {
      if (a <= 0 || s <= 0) return; var cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
      function R(v) { var y1 = v[1] * cx - v[2] * sx, z1 = v[1] * sx + v[2] * cx; return [v[0] * cy + z1 * sy, y1, z1 * cy - v[0] * sy]; }
      glow(x, y, s * 2.4, "rgba(255,200,70,.75)", a * 0.6); al(a);
      FACES.forEach(function (f) {
        var n = R(f[0]); if (n[2] <= 0.02) return; var u = R(f[1]), v = R(f[2]);
        function pt(i, j) { return [x + (n[0] + u[0] * i + v[0] * j) * s, y + (n[1] + u[1] * i + v[1] * j) * s]; }
        path([pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1)], "hsl(43,88%," + Math.round(34 + n[2] * 34) + "%)", AV.H, 1.2);
        PIPS[f[3]].forEach(function (q) { var o = [], i; for (i = 0; i < 8; i++) o.push(pt(q[0] * 0.52 + Math.cos(i * 0.785) * 0.17, q[1] * 0.52 + Math.sin(i * 0.785) * 0.17)); path(o, "#0d3b2c"); });
      });
    }
    function gem(x, y, r, rot, c, a, lit) {
      if (a <= 0 || r <= 0) return; var k = 0.55 + 0.45 * Math.abs(Math.cos(rot)), top = [x, y - r * 1.35], bot = [x, y + r * 1.35], m = [x + Math.sin(rot) * r * 0.45, y], L = [x - r * k, y], Rt = [x + r * k, y];
      glow(x, y, r * 2.6, c, a * (lit == null ? 0.45 : lit)); al(a);
      [[top, L, m, 0.95], [top, m, Rt, 0.65], [L, bot, m, 0.55], [m, bot, Rt, 0.8]].forEach(function (f) { al(a * f[3]); path([f[0], f[1], f[2]], c, AV.H, 0.8); });
      al(a * (0.5 + 0.5 * Math.sin(rot * 3))); path([top, [x - r * k * 0.5, y - r * 0.4], m], "#fff");
    }
    /* peacock fan: eye feathers */
    function peacock(x, y, R, open, a, t) {
      if (a <= 0 || open <= 0) return;
      for (var i = 0; i < 11; i++) {
        var an = -1.5708 + (i - 5) * 0.3 * open + Math.sin(t / 300 + i) * 0.02, L = R * open * (1 - Math.abs(i - 5) * 0.035), ex = x + Math.cos(an) * L, ey = y + Math.sin(an) * L;
        al(a * 0.8); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(an - 0.16) * L * 0.6, y + Math.sin(an - 0.16) * L * 0.6, ex, ey); g.quadraticCurveTo(x + Math.cos(an + 0.16) * L * 0.6, y + Math.sin(an + 0.16) * L * 0.6, x, y); g.fillStyle = "rgba(24,150,110,.42)"; g.fill(); g.strokeStyle = AV.G; g.lineWidth = 1.2; g.stroke();
        al(a * 0.9); path([[x, y], [ex, ey]], null, AV.H, 1);
        for (var j = 3; j < 8; j++) { var bx = x + (ex - x) * j / 10, by = y + (ey - y) * j / 10; path([[bx + Math.cos(an - 0.8) * L * 0.09, by + Math.sin(an - 0.8) * L * 0.09], [bx, by], [bx + Math.cos(an + 0.8) * L * 0.09, by + Math.sin(an + 0.8) * L * 0.09]], null, AV.E, 1); }
        g.save(); g.translate(x + (ex - x) * 0.84, y + (ey - y) * 0.84); g.rotate(an);
        [[0.085, AV.G], [0.064, AV.E], [0.045, AV.B], [0.022, AV.P]].forEach(function (q) { g.beginPath(); g.ellipse(0, 0, R * q[0], R * q[0] * 0.62, 0, 0, 6.283); g.fillStyle = q[1]; g.fill(); }); g.restore();
      }
    }
    /* roulette: every ring turns independently */
    function wheel(x, y, R, rot, a, sy) {
      if (a <= 0 || R <= 0) return; g.save(); g.translate(x, y); g.scale(1, sy || 1); al(a);
      for (var i = 0; i < 24; i++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, rot + i * 0.2618, rot + (i + 1) * 0.2618); g.closePath(); g.fillStyle = i % 2 ? "#0e5c43" : "#2b1248"; g.fill(); g.strokeStyle = AV.G; g.lineWidth = 1; g.stroke(); }
      circ(0, 0, R * 1.14, null, AV.G, R * 0.07); circ(0, 0, R * 1.2, null, AV.H, 1); circ(0, 0, R * 0.68, "#150b24", AV.G, 3);
      for (i = 0; i < 36; i++) circ(Math.cos(i * 0.1745 - rot * 0.6) * R * 1.14, Math.sin(i * 0.1745 - rot * 0.6) * R * 1.14, R * 0.018, AV.H);
      [[0.58, 6, -1.7], [0.45, 4, 2.3], [0.3, 8, -3]].forEach(function (q) { path(poly(0, 0, R * q[0], q[1], rot * q[2]), null, AV.G, 1.5); path(poly(0, 0, R * q[0], q[1], rot * q[2] + 3.1416 / q[1]), null, AV.E, 0.8); });
      circ(Math.cos(-rot * 1.9) * R * 0.86, Math.sin(-rot * 1.9) * R * 0.86, R * 0.045, "#fff"); g.restore(); gem(x, y, R * 0.13, rot, AV.E, a);
    }
    function bez(p, u) { var v = 1 - u; return [v * v * p[0] + 2 * v * u * p[2] + u * u * p[4], v * v * p[1] + 2 * v * u * p[3] + u * u * p[5]]; }
    function trail(p, u, w, a) {
      if (u <= 0 || a <= 0) return; var i, q = [], v;
      for (i = 0; i <= 14; i++) q.push(bez(p, kfClamp(u - 0.45 + i * 0.45 / 14)));
      for (i = 1; i < q.length; i++) { v = i / 14; al(a * v * 0.45); path([q[i - 1], q[i]], null, AV.E, w * 2.4 * v); al(a * v); path([q[i - 1], q[i]], null, AV.G, w * v); if (i % 2) { al(a * v); path(poly(q[i][0] + Math.sin(i * 7 + u * 20) * w * 2, q[i][1] + Math.cos(i * 5 + u * 17) * w * 2, w * 0.7 * v, 4, u * 9), AV.H); } }
    }
    function shock(x, y, R, u) { if (u <= 0 || u >= 1) return; var r = R * (1 - Math.pow(1 - u, 3)); al(1 - u); path(poly(x, y, r, 10, u * 1.5, 0.6), null, AV.G, 5 * (1 - u) + 0.5); path(poly(x, y, r * 0.75, 6, -u * 2, 0.6), null, AV.E, 2.5); circ(x, y, r * 1.15, null, AV.H, 1, 0.6); }
    function shards(x, y, n, d, u, seed) {
      if (u <= 0 || u >= 1) return;
      for (var i = 0; i < n; i++) {
        var an = kfHash(seed + i) * 6.283, v = d * (0.35 + kfHash(seed + i * 3)), e = 1 - (1 - u) * (1 - u), px = x + Math.cos(an) * v * e, py = y + Math.sin(an) * v * e + u * u * d * 0.5, z = 3 + kfHash(seed + i * 5) * 6;
        al(1 - u); path(poly(px, py, z, 3, u * 9 + i, 0.4 + 0.6 * Math.abs(Math.sin(u * 7 + i))), i % 3 ? AV.G : AVGEM[i % 4], AV.H, 0.7);
      }
    }
    /* chips burst out, fall and bounce on a floor line */
    function scatter(x, y, n, d, u, seed) {
      if (u <= 0 || u >= 1) return;
      for (var i = 0; i < n; i++) { var vx = (kfHash(seed + i) - 0.5) * d * 2.4, hop = Math.abs(Math.sin(u * 3.1416 * (2 + i % 2) + 0.4)) * d * (0.4 + kfHash(seed + i * 2)) * (1 - u); chip(x + vx * u, y + d * 0.55 * Math.min(1, u * 2.5) - hop, 8, u * 16 + i, (1 - u) * 3); }
    }
    return { path: path, circ: circ, al: al, glow: glow, poly: poly, chip: chip, die: die, gem: gem, peacock: peacock, wheel: wheel, bez: bez, trail: trail, shock: shock, shards: shards, scatter: scatter };
  }

  /* DOM-only stand-in when the canvas cannot be used (class fx-kf stays visible under reduced motion). */
  function avFallback(E, mode, a, ts) {
    var box = "transform:translate(-50%,-50%);box-sizing:border-box;border:3px solid #f0c24b;border-radius:14px;box-shadow:inset 0 0 18px #35e0a1,0 0 18px #f0c24b;";
    ts.forEach(function (s) { E.s.spawn("fx-kf av-fb", s.cx, s.cy, { dur: 1600, style: box + "width:" + Math.round(s.w * 0.94) + "px;height:" + Math.round(s.h * 0.94) + "px" }); });
    if (mode !== "basic") E.s.spawn("fx-kf av-fb", a.cx, a.cy, { dur: mode === "ult" ? 3000 : 1600, text: mode === "ult" ? "\u25C6 JACKPOT \u25C6" : "\u25C6", style: box + "padding:6px 14px;background:#1a0d2e;color:#ffe9a6;font:700 20px sans-serif;white-space:nowrap" });
  }

  function avSeq(E, mode, a, ts, times, calm) {
    var R = root.document && root.document.documentElement; if ((R && R.classList.contains("fx-off")) || !ts.length) return false;
    try { if (avCanvas(E, mode, a, ts, times, calm == null ? mediaReduced() : calm)) return true; } catch (e) { warn(e); }
    avFallback(E, mode, a, ts); return false;
  }

  function avCanvas(E, mode, a, ts, times, calm) {
    var dur = { basic: 1400, skill: 2100, ult: 4300, fu: mode === "fu" ? times[times.length - 1] + 1000 : 0 }[mode], W = E.W, H = E.H, lite = !E.L.rich, small = W < 620 || lite;
    if (!(W > 0 && H > 0)) return false;
    var node = E.s.spawn("fx-kf", 0, 0, { dur: dur, html: "<canvas></canvas>" }), cv = node && node.el.querySelector("canvas"), g = cv && cv.getContext && cv.getContext("2d");
    function drop() { if (node && node.el.parentNode) node.el.style.display = "none"; }
    if (!g) { drop(); return false; }
    var dpr = lite ? 1 : Math.min(1.5, root.devicePixelRatio || 1), C = avPen(g), r = Math.max(40, a.w * 0.55), T = ts[0];
    cv.width = W * dpr; cv.height = H * dpr; cv.style.cssText = "display:block;width:" + W + "px;height:" + H + "px";
    function seg(t, f, l) { return kfClamp((t - f) / l); }
    function hold(t, f, to, x) { x = x || 140; return Math.min(seg(t, f, x), 1 - seg(t, to - x, x)); }
    function veil(a2) { C.al(a2); g.fillStyle = "#0a0616"; g.fillRect(0, 0, W, H); }
    function boom(x, y, size, u, seed) {
      if (u <= 0 || u >= 1) return; C.glow(x, y, size * (0.6 + u), "rgba(255,214,90,.95)", (1 - u) * (E.L.flash ? 1 : 0.5)); C.glow(x, y, size * 1.5 * u, "rgba(40,230,160,.7)", 1 - u);
      C.shock(x, y, size * 1.8, u); C.shards(x, y, small ? 12 : 20, size * 1.5, u, seed);
    }
    function draw(t) {
      var i, u;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = "round";
      if (mode === "basic") { /* Straight Bet: release 420, impact 720 */
        var hx = a.cx + (T.cx > a.cx ? 1 : -1) * r * 0.35, hy = a.cy - r * 0.45;
        C.glow(hx, hy, r, "rgba(255,200,60,.8)", hold(t, 100, 460));
        for (i = 0; i < 5; i++) { var an = i * 1.256 + t / 260, d = r * (1 - seg(t, 200, 220) * 0.8); C.chip(a.cx + Math.cos(an) * d, a.cy + Math.sin(an) * d * 0.55, 8, t / 70 + i, hold(t, i * 35, 430, 90)); }
        if (t < 420) { C.chip(hx, hy + Math.sin(t / 40) * 4, 13 * seg(t, 60, 120), t / 38, 1); for (i = 0; i < 3; i++) C.path([[hx - 14 + i * 9, hy + 24], [hx - 6 + i * 8, hy + 8]], null, AV.H, 2); }
        var p = [hx, hy, (hx + T.cx) / 2, Math.min(hy, T.cy) - r * 1.4, T.cx, T.cy]; u = seg(t, 420, 300);
        C.trail(p, u, 6, 1 - seg(t, 720, 130)); if (t >= 420 && t < 720) { var q = C.bez(p, u); C.chip(q[0], q[1], 14, t / 30, 1); }
        boom(T.cx, T.cy, r * 0.8, seg(t, 720, 600), 3); C.scatter(T.cx, T.cy, 3, r, seg(t, 720, 650), 8);
      } else if (mode === "skill") { /* Cornerstone Deluxe: stone beside him, streams land 900-1100 */
        var side = a.cx + a.w * 0.5 + r > W ? -1 : 1, gx = a.cx + side * a.w * 0.5, gy = Math.max(r * 0.9, a.cy), life = hold(t, 0, 1550, 260), form = seg(t, 0, 380), gr = r * 0.28 * form;
        veil(0.3 * hold(t, 0, 1800, 260));
        for (i = 0; i < 8; i++) { var q0 = i * 0.785 + t / 200, d0 = r * 1.4 * (1 - form); if (form < 1) C.shards(gx + Math.cos(q0) * d0, gy + Math.sin(q0) * d0, 2, r * 0.4, 0.2 + form * 0.7, i); }
        var un = seg(t, 260, 420);
        for (i = 0; i < 3; i++) { /* engraved rings, alternate directions */
          var R1 = r * (0.36 + i * 0.14) * un, rot = t / (420 + i * 160) * (i % 2 ? -1 : 1);
          C.al(life * un); C.circ(gx, gy, R1, null, i % 2 ? AV.E : AV.G, 1.6);
          for (var n = 0; n < 16; n++) { var q = rot + n * 0.3927, l = n % 4 ? 4 : 8; C.path([[gx + Math.cos(q) * (R1 - l), gy + Math.sin(q) * (R1 - l)], [gx + Math.cos(q) * R1, gy + Math.sin(q) * R1]], null, AV.H, 1); }
          C.path(C.poly(gx, gy, R1 * 0.9, 3 + i, rot), null, AV.G, 0.8);
        }
        C.gem(gx, gy, gr, t / 190, AV.E, life, 0.35 + 0.65 * seg(t, 200, 500));
        var sw = (t / 520 % 1) * 2 - 1; C.al(life * form * (1 - Math.abs(sw))); C.path([[gx + sw * gr, gy - gr * (1.3 - Math.abs(sw))], [gx + sw * gr * 0.5, gy + gr * (1.2 - Math.abs(sw))]], null, "#fff", 3);
        ts.forEach(function (s, j) {
          var at = 560 + j * 70, m = seg(t, at, 400), p2 = [gx, gy, (gx + s.cx) / 2, Math.min(gy, s.cy) - s.h * (0.5 + 0.2 * (j % 2)), s.cx, s.cy];
          C.trail(p2, m, 6, 1 - seg(t, at + 400, 180));
          if (m > 0 && m < 1) for (i = 0; i < 3; i++) { var fq = C.bez(p2, kfClamp(m - i * 0.12)); C.gem(fq[0], fq[1], 6 - i, t / 70 + i + j, AVGEM[i], 1); }
          var z = seg(t, at + 360, 300), on = hold(t, at + 360, 1900, 180), rx = s.w * 0.49, ry = s.h * 0.49;
          if (on <= 0) return;
          { C.peacock(s.cx, s.cy + ry * 0.55, Math.min(s.h * 0.85, s.w), seg(t, at + 500, 300), hold(t, at + 500, 1880, 220) * 0.8, t); }
          for (var L = 0; L < 3; L++) {
            var k = (0.65 + 0.35 * z) * (1 - L * 0.11), hx = rx * k, hy = ry * k, P = [[s.cx, s.cy - hy], [s.cx + hx, s.cy - hy * 0.6], [s.cx + hx, s.cy + hy * 0.6], [s.cx, s.cy + hy], [s.cx - hx, s.cy + hy * 0.6], [s.cx - hx, s.cy - hy * 0.6], [s.cx, s.cy - hy]];
            C.al(on * (1 - L * 0.22)); C.path(P, L ? null : "rgba(53,224,161,.14)", [AV.G, AV.T, AV.H][L], 2.6 - L * 0.7);
            if (!L) for (i = 0; i < 6; i++) { C.al(on * 0.35); C.path([[s.cx, s.cy], P[i]], null, AV.T, 0.8); }
            var f = (t / 700 + L / 3 + j * 0.2) % 1 * 6, e = f | 0, v = f - e, hxp = P[e][0] + (P[e + 1][0] - P[e][0]) * v, hyp = P[e][1] + (P[e + 1][1] - P[e][1]) * v; C.glow(hxp, hyp, 11, "#fff3c4", on); C.al(on); C.circ(hxp, hyp, 2, "#fff");
          }
          if (s.up) { C.shock(s.cx, s.cy, rx * 1.2, seg(t, at + 380, 450)); C.shards(s.cx, s.cy, 8, rx, seg(t, at + 380, 550), j * 9); }
        });
      } else if (mode === "ult") { /* Roulette Shark: jackpot 1950, dice hit 2600 */
        var cx = W / 2, cy = H * 0.42, WR = Math.min(W * 0.27, H * 0.27, 150), end = 1 - seg(t, 3700, 550);
        veil(0.82 * seg(t, 0, 450) * end);
        for (i = -2; i <= 2; i++) { C.al(0.11 * seg(t, 150, 500) * end); C.path([[cx + i * W * 0.2 - 12, 0], [cx + i * W * 0.2 + 12, 0], [cx + i * W * 0.08 + Math.sin(t / 500 + i) * 40 + 70, H], [cx + i * W * 0.08 + Math.sin(t / 500 + i) * 40 - 70, H]], AV.G); }
        var spin = t / 900 + Math.pow(seg(t, 900, 1000), 2) * 9 + seg(t, 1950, 900) * (2 - seg(t, 1950, 900)) * 5, grow = seg(t, 250, 600);
        C.peacock(cx, cy, WR * 2.1, seg(t, 1950, 300), hold(t, 1950, 3100, 250), t);
        C.wheel(cx, cy, WR * grow * (1 + 0.12 * Math.sin(seg(t, 1950, 260) * 3.1416)), spin, grow * hold(t, 250, 3000, 300));
        for (i = 0; i < (small ? 8 : 14); i++) { var o = i * 0.449 + t / 800; C.chip(a.cx + Math.cos(o) * r * (1.1 + i % 3 * 0.3), a.cy + Math.sin(o) * r * 0.7, 7, t / 110 + i, hold(t, 120 + i * 25, 2000, 200)); }
        var n = small ? 5 : 7;
        for (i = 0; i < n; i++) {
          var an2 = i * 6.283 / n + t / 700 + Math.pow(seg(t, 1000, 950), 2) * 3, ox = cx + Math.cos(an2) * WR * 1.55, oy = cy + Math.sin(an2) * WR * 0.95, go = 2150 + i * 65;
          var p3 = [ox, oy, (ox + T.cx) / 2 + (i % 2 ? 1 : -1) * WR * 1.8, (oy + T.cy) / 2 - WR, T.cx + (kfHash(i) - 0.5) * T.w * 0.6, T.cy + (kfHash(i + 3) - 0.5) * T.h * 0.5];
          u = seg(t, go, 450); var q3 = u ? C.bez(p3, u * u) : [ox, oy];
          if (t > 850 && t < 1950) { C.al(0.5 * seg(t, 1100, 500)); g.beginPath(); g.moveTo(ox, oy); g.quadraticCurveTo(cx, cy - WR * 0.4, cx + Math.cos(an2 + 0.9) * WR * 1.55, cy + Math.sin(an2 + 0.9) * WR * 0.95); g.strokeStyle = AV.G; g.lineWidth = 1.5; g.stroke(); C.gem(cx + Math.cos(-an2 * 1.4) * WR * 1.9, cy + Math.sin(-an2 * 1.4) * WR * 1.2, 7, t / 120 + i, AVGEM[i % 4], seg(t, 900, 300)); }
          C.trail(p3, u * u, 7, 1 - seg(t, go + 450, 150));
          if (u > 0 && u < 1) { var qc = C.bez(p3, Math.max(0, u * u - 0.2)); C.chip(qc[0] + 10, qc[1] - 8, 8, t / 40 + i, 1); }
          if (u < 1) C.die(q3[0], q3[1], (small ? 11 : 15) * seg(t, 850 + i * 55, 250), t / 260 + i + u * 9, t / 330 + i * 2 + u * 7, 1);
          else boom(q3[0], q3[1], r * 0.45, seg(t, go + 450, 350), 20 + i);
        }
        if (E.L.flash) C.glow(cx, cy, Math.max(W, H) * 0.7, "rgba(255,215,90,.9)", 0.6 * seg(t, 1930, 80) * (1 - seg(t, 2010, 350)));
        boom(T.cx, T.cy, r * 2, seg(t, 2600, 900), 41); C.shock(T.cx, T.cy, W * 0.6, seg(t, 2700, 800)); C.shock(T.cx, T.cy, W * 0.85, seg(t, 2900, 800)); C.scatter(T.cx, T.cy, small ? 9 : 16, r * 2, seg(t, 2620, 1450), 60);
        var J = hold(t, 2750, 3900, 220), jy = Math.max(r, T.cy - r * 1.3);
        if (J) { C.al(J); C.path(C.poly(T.cx, jy, r * 0.95, 8, t / 600), "#1a0d2e", AV.G, 4); for (i = -1; i <= 1; i++) C.gem(T.cx + i * r * 0.45, jy, r * 0.16, t / 200 + i, [AV.T, AV.E, AV.P][i + 1], J); }
        for (i = 0; i < 10; i++) C.gem(T.cx + Math.cos(i * 0.628 + t / 600) * r * 2 * seg(t, 2700, 900), T.cy + Math.sin(i * 0.628 + t / 600) * r * 1.3 * seg(t, 2700, 900), 6, t / 100 + i, AVGEM[i % 4], hold(t, 2750, 4200, 400));
      } else { /* Blind Bet follow-up: one die per logged hit, times[i] = its impact */
        var bx = a.cx, by = Math.max(r, a.cy - r * 0.4), last = times[times.length - 1];
        C.wheel(bx, by, r * 1.15 * seg(t, 0, 350), t / 140, 0.85 * hold(t, 0, last + 500, 250));
        for (i = 0; i < ts.length; i++) {
          var tg = ts[i], hit = times[i], go2 = hit - 300, sx = bx + Math.cos(i * 1.256 - 1.57) * r * 1.5, sy = by + Math.sin(i * 1.256 - 1.57) * r * 1.1, lvl = 1 + i * 0.13;
          var ex = tg.cx + (kfHash(i + 2) - 0.5) * tg.w * 0.4, ey = tg.cy + (kfHash(i + 6) - 0.5) * tg.h * 0.3;
          var p4 = [sx, sy, (sx + ex) / 2 + (i % 2 ? 110 : -110), Math.min(sy, ey) - 60 - i * 14, ex, ey];
          u = seg(t, go2, 300); C.trail(p4, u, 5 * lvl, 1 - seg(t, hit, 180)); var q4 = u ? C.bez(p4, u) : [sx, sy];
          if (t < hit) C.die(q4[0], q4[1], 12 * seg(t, 60 + i * 50, 200), t / 90 + i, t / 120 + i * 2, 1);
          else { /* ricochet: hop off the card, then dissolve into gold */
            var v = seg(t, hit, 520); if (v < 1) C.die(ex + (i % 2 ? 1 : -1) * v * r * 1.3, ey - Math.abs(Math.sin(v * 6.283)) * r * (1 - v), 12 * (1 - v), t / 80 + i, t / 100, 1 - v);
            boom(ex, ey, r * 0.55 * lvl, seg(t, hit, 450), 70 + i * 5);
            if (i && ts[i - 1].cx !== tg.cx) { var pv = ts[i - 1], ln = [pv.cx, pv.cy, (pv.cx + tg.cx) / 2, Math.min(pv.cy, tg.cy) - 80, tg.cx, tg.cy]; C.trail(ln, seg(t, hit - 120, 260) * 1.3, 4, 1 - seg(t, hit + 180, 220)); }
          }
        }
        var F = ts[ts.length - 1];
        boom(F.cx, F.cy, r * 1.6, seg(t, last, 800), 90); C.scatter(F.cx, F.cy, small ? 6 : 10, r * 1.4, seg(t, last, 900), 95); C.peacock(F.cx, F.cy, r * 1.5, seg(t, last, 250), hold(t, last, last + 850, 200), t);
        C.shards(bx, by, 24, r * 2, seg(t, last + 250, 600), 99);
      }
      g.globalAlpha = 1;
    }
    try {
      if (calm) {   /* reduced motion: still key frames that cross-fade; nothing travels, spins or flashes */
        var stills = { basic: [[0, 800]], skill: [[0, 500], [700, 1350]], ult: [[0, 1700], [1500, 2450], [2700, 3200]], fu: [[0, times && times[times.length - 1] + 150]] }[mode];
        cv.style.transition = "opacity .25s";
        stills.forEach(function (f, i) {
          if (!i) { draw(f[1]); return; }
          E.later(f[0] - 250, function () { cv.style.opacity = "0"; });
          E.later(f[0], function () { try { draw(f[1]); cv.style.opacity = "1"; } catch (e) { warn(e); drop(); avFallback(E, mode, a, ts); } });
        });
        return true;
      }
      draw(0);
    } catch (e) { drop(); throw e; }
    kfRun({ cv: cv, k: 1, dur: dur, draw: draw, gap: small ? 30 : 0, fail: function () { drop(); avFallback(E, mode, a, ts); } });
    return true;
  }

  /* Cornerstone Deluxe cast: living allies from the resolved targets (plus any logged marker), checked against battle state. */
  function avCast(E, g, A) {
    var seen = {}, list = [];
    g.targetIds.concat(g.effects.filter(function (x) { return x.effectId === "av_wager" && !x.blocked; }).map(function (x) { return x.targetId; })).forEach(function (id) {
      var u = E.unit(id); if (seen[id] || (u && u.defeated)) return; seen[id] = 1;
      var rc = E.rect(id), was = E.before(id), up = was == null || !u || u.shield > was;
      list.push({ id: id, cx: rc.cx, cy: rc.cy, w: rc.w, h: rc.h, up: up, shield: u && u.shield });
    });
    if (!list.length) list.push({ cx: A.cx, cy: A.cy, w: A.w, h: A.h, up: false });
    avSeq(E, "skill", A, list);
    list.forEach(function (s, j) {
      if (s.id && s.shield != null) E.later(960 + j * 70, function () { E.display(s.id, { shield: s.shield }); });
    });
  }

  /* Persistent card layer: Fortified Wager shield (value driven) + Blind Bet dice. st = { v, max, bet, need, destroy } */
  function avAura(card, cv, st, calm) {
    var g = cv.getContext && cv.getContext("2d"); if (!g) return null;
    var C = avPen(g), now = 0, born = null, hitAt = -1e9, breakAt = null;
    function draw(t) {
      now = t; if (born === null) born = 0;
      var w = card.clientWidth || 120, h = card.clientHeight || 180, x = w / 2, y = h / 2, i, T = calm ? 800 : t;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = "round";
      var p = kfClamp(st.v / (st.max || 1)), on = calm ? 1 : kfClamp(t / 420), rip = calm ? 1 : kfClamp((t - hitAt) / 480);
      if (st.v > 0) {
        var k = 0.45 + p * 0.55, shield = function (m) { var rx = (w / 2 - m) * (0.7 + 0.3 * on), ry = (h / 2 - m) * (0.7 + 0.3 * on); return [[x, y - ry], [x + rx, y - ry * 0.62], [x + rx, y + ry * 0.62], [x, y + ry], [x - rx, y + ry * 0.62], [x - rx, y - ry * 0.62], [x, y - ry]]; };
        var P = shield(4), sweep = (T / 2200 % 1) * (w + h) * 1.4 - h * 0.4;
        C.al(0.1 * k * on); C.path(P, "#35e0a1");
        g.save(); g.beginPath(); P.forEach(function (q, j) { g[j ? "lineTo" : "moveTo"](q[0], q[1]); }); g.clip();
        C.al(0.22 * k); C.path([[sweep, 0], [sweep + 18, 0], [sweep - h * 0.5 + 18, h], [sweep - h * 0.5, h]], "#c8fff0"); g.restore();
        C.al(k * on); C.path(P, null, AV.G, 1 + p * 2.4); C.al(k * 0.6 * on); C.path(shield(9), null, AV.T, 1);
        for (i = 0; i < 2 + Math.round(p * 3); i++) { var f = (T / 2600 + i / (2 + Math.round(p * 3))) * 6 % 6, s = f | 0, q = f - s, a0 = P[s], a1 = P[s + 1]; C.al(on); C.circ(a0[0] + (a1[0] - a0[0]) * q, a0[1] + (a1[1] - a0[1]) * q, 2.4, AV.H); C.glow(a0[0] + (a1[0] - a0[0]) * q, a0[1] + (a1[1] - a0[1]) * q, 9, "#f0c24b", k); }
        C.al(0.45 * k * on); C.path(C.poly(x, y, w * 0.3, 6, T / 1800), null, AV.G, 1); C.path(C.poly(x, y, w * 0.2, 4, -T / 1400), null, AV.E, 1);
        C.gem(x, 10, 6, T / 600, AV.E, k * on);
        /* cracks deepen as the value falls */
        for (i = 0; i < (p < 0.2 ? 5 : p < 0.45 ? 3 : p < 0.7 ? 1 : 0); i++) { var sx = i % 2 ? w - 5 : 5, sy = h * (0.2 + i * 0.15), d = i % 2 ? -1 : 1; C.al(0.85); C.path([[sx, sy], [sx + d * w * 0.14, sy + 9], [sx + d * w * 0.19, sy - 4], [sx + d * w * 0.34, sy + 13]], null, "#fff", 1.2); }
        if (rip < 1) { C.al(1 - rip); C.path(shield(4 + rip * 14), "rgba(255,240,180,.22)", "#fff", 3); C.shock(x, y, w * 0.7, rip); C.shards(x, y, 9, w * 0.5, rip, 5); }
      }
      if (breakAt !== null) { var b = kfClamp((t - breakAt) / 700); C.shards(x, y, 34, w * 0.75, b, 17); C.shock(x, y, w * 0.8, b); if (b >= 1) { breakAt = null; if (!st.bet && !st.v) cv.parentNode && cv.parentNode.remove(); } }
      if (st.bet > 0) {
        var full = st.bet >= st.need, n = Math.min(5, Math.ceil(st.bet / 2));
        if (full) { C.wheel(x, h * 0.42, w * 0.34, T / 500, 0.38, 0.55); C.al(0.9); C.path(C.poly(x, h * 0.42, w * 0.47, 5, -T / 700, 0.6), null, AV.H, 1.5); }
        for (i = 0; i < n; i++) { var an = i * 6.283 / n + T / (1400 - st.bet * 90); C.die(x + Math.cos(an) * w * 0.38, h * 0.42 + Math.sin(an) * h * 0.2, 5 + st.bet * 0.3, T / 400 + i, T / 520 + i, 0.95); C.chip(x + Math.cos(an + 0.6) * w * 0.42, h * 0.42 + Math.sin(an + 0.6) * h * 0.24, 4.5, T / 200 + i, 0.4 + st.bet / 14); }
      }
      g.globalAlpha = 1;
    }
    draw(0);
    var loop = { cv: cv, k: 1, dur: Infinity, draw: draw, gap: 50 };
    if (!calm) kfRun(loop);
    return { calm: calm, update: function (v, max, bet) {
      if (v > st.v && !st.v) born = now; else if (v < st.v) { if (v > 0) hitAt = now; else if (st.destroy && !calm) breakAt = now; }
      st.v = v; st.max = max; st.bet = bet; if (calm) draw(0);
      return v > 0 || bet > 0 || breakAt !== null;
    }, st: st };
  }

  /* ================= Stage: pooled overlay layer ================= */
  function createStage(layer, o) {
    o = o || {}; var clk = o.clock || realClock, pool = [], active = [], numbers = {}, MAX = o.max || 140, destroyed = false;
    function measure(el) {
      if (!el || !layer || !el.getBoundingClientRect) return ZERO;
      var r = el.getBoundingClientRect(), l = layer.getBoundingClientRect();
      return { x: r.left - l.left, y: r.top - l.top, w: r.width, h: r.height, cx: r.left - l.left + r.width / 2, cy: r.top - l.top + r.height / 2 };
    }
    function size() { var l = layer && layer.getBoundingClientRect ? layer.getBoundingClientRect() : null; return { w: l && l.width || 0, h: l && l.height || 0 }; }
    function release(entry) {
      if (entry.gone) return; entry.gone = true; clk.clear(entry.timer);
      var i = active.indexOf(entry); if (i >= 0) active.splice(i, 1);
      if (entry.owner && numbers[entry.owner]) { var j = numbers[entry.owner].indexOf(entry); if (j >= 0) numbers[entry.owner].splice(j, 1); }
      var n = entry.el; if (n.parentNode) n.parentNode.removeChild(n);
      if (entry === bg) bg = null;
      if (!entry.keep && pool.length < 80) pool.push(n);
    }
    function spawn(cls, x, y, p) {
      if (destroyed || !layer || active.length >= MAX || (window.GaGfx && !window.GaGfx.allow(cls, active.length))) return null; p = p || {};
      var n = pool.pop() || doc.createElement("div"), k;
      n.className = "fxe " + cls; n.style.cssText = ""; n.textContent = "";
      n.style.left = Math.round(x) + "px"; n.style.top = Math.round(y) + "px"; n.style.setProperty("--d", p.dur + "ms");
      if (p.vars) for (k in p.vars) n.style.setProperty(k, p.vars[k]);
      if (p.style) n.style.cssText += ";" + p.style;
      if (p.html) n.innerHTML = p.html; else if (p.text != null) n.textContent = p.text;
      layer.appendChild(n);
      var entry = { el: n, gone: false, owner: p.owner || null, timer: 0 };
      entry.timer = clk.set(function () { release(entry); }, Math.max(1, p.dur) + 80); active.push(entry);
      return entry;
    }
    var SLOT_X = [0, -22, 22, -11, 11];
    function number(targetId, rect, text, kind, value) {
      var list = numbers[targetId] || (numbers[targetId] = []);
      if (list.length >= 6) {                                   /* anti-overlap: too many live numbers on one target -> merge into the newest one of the same kind */
        for (var i = list.length - 1; i >= 0; i--) if (list[i].kind === kind && value != null && list[i].value != null) { list[i].value += value; list[i].el.textContent = kind === "heal" ? "+" + Math.round(list[i].value) : String(Math.round(list[i].value)); return list[i]; }
        return null;
      }
      var slot = list.length % 5, e = spawn("fx-num " + kind, rect.cx + SLOT_X[slot], Math.max(14, rect.y + 10 - slot * 17), { dur: 1100, text: text, owner: targetId });
      if (e) { e.kind = kind; e.value = value == null ? null : value; list.push(e); }
      return e;
    }
    /* full-viewport cinematic backdrop: a sibling right under the FX layer (position:fixed), so effect scaling/translation cannot shrink it */
    var bg = null;
    function backdrop(kind, dur) {
      if (destroyed || !layer || !layer.parentNode) return null;
      if (bg) release(bg);
      var n = doc.createElement("div"); n.className = "ga-ultbg " + kind; n.setAttribute("aria-hidden", "true"); n.style.setProperty("--d", dur + "ms");
      layer.parentNode.insertBefore(n, layer);
      var entry = bg = { el: n, gone: false, owner: null, timer: 0, keep: true };
      entry.timer = clk.set(function () { release(entry); }, Math.max(1, dur) + 80); active.push(entry);
      return entry;
    }
    function clear() { active.slice().forEach(release); numbers = {}; }
    function destroy() { clear(); destroyed = true; pool.length = 0; }
    return { spawn: spawn, backdrop: backdrop, number: number, measure: measure, size: size, clear: clear, destroy: destroy, activeCount: function () { return active.length; }, poolSize: function () { return pool.length; } };
  }

  /* ================= Director: compiles a scene into timed cues and plays it ================= */
  var CARD_CLASSES = ["fx-actor", "fx-charge", "fx-dash", "fx-hit", "fx-die"];
  function createDirector(o) {
    var clk = o.clock || realClock, S = o.stage, H = o.hooks, cur = null, seq = 0;
    function cancelRun(run, reason, silent) {
      if (!run || run.finished) return; run.finished = true;
      run.timers.forEach(function (id) { clk.clear(id); }); run.timers.length = 0;
      Object.keys(run.touched).forEach(function (id) { var el = H.cardEl(id); if (el) { CARD_CLASSES.forEach(function (c) { el.classList.remove(c); }); ["--fx-dx", "--fx-dy", "--fx-bx", "--fx-by", "--fxc"].forEach(function (v) { el.style.removeProperty(v); }); } });
      if (reason !== "done") { S.clear(); if (window.gaDlClear) window.gaDlClear(); }
      if (cur === run) cur = null;
      if (!silent && run.done) { try { run.done(reason); } catch (e) { warn(e); } }
    }
    function play(scene, done) {
      if (cur) cancelRun(cur, "replaced", true);
      var L = o.level(), run = { id: ++seq, finished: false, timers: [], touched: {}, done: done, reason: null };
      cur = run;
      var handle = { skip: function () { cancelRun(run, "skipped"); }, cancel: function () { cancelRun(run, "cancelled", true); }, isActive: function () { return !run.finished; }, id: run.id };
      try {
        var sz = S.size(), E = { L: L, s: S, W: sz.w, H: sz.h, rnd: seeded(0x9E3779B9 ^ (scene.hitCount * 131 + run.id)), pos: {}, cues: [], vis: L.scale > 0,
          d: function (ms) { return Math.max(1, Math.round(ms * (L.scale || 1))); } };
        E.later = function (ms, fn) { var id = clk.set(function () { var i = run.timers.indexOf(id); if (i >= 0) run.timers.splice(i, 1); if (run.finished) return; try { fn(); } catch (e) { warn(e); } }, Math.max(0, ms)); run.timers.push(id); return id; };
        E.layerBox = o.box || null;
        E.cardEl = function (id) { return H.cardEl(id); };
        E.cardOn = function (id, cls, color) { var el = H.cardEl(id); if (!el) return; run.touched[id] = 1; el.classList.add(cls); if (color) el.style.setProperty("--fxc", color); };
        E.cardOff = function (id, cls) { var el = H.cardEl(id); if (el) el.classList.remove(cls); };
        E.cardPulse = function (id, cls, ms, color) { E.cardOn(id, cls, color); E.later(ms, function () { E.cardOff(id, cls); }); };
        E.cardVec = function (id, a, b) { var el = H.cardEl(id); if (el) { run.touched[id] = 1; el.style.setProperty("--fx-dx", Math.round(a) + "px"); el.style.setProperty("--fx-dy", Math.round(b) + "px"); el.style.setProperty("--fx-bx", Math.round(-a * 0.25) + "px"); el.style.setProperty("--fx-by", Math.round(-b * 0.25) + "px"); } };
        E.charOf = function (id) { return H.charOf ? H.charOf(id) : null; };
        E.unit = function (id) { return H.unit ? H.unit(id) : null; };
        E.before = function (id) { return H.before ? H.before(id) : null; };
        E.artRect = function (id) { var el = H.cardEl(id), art = el && el.querySelector ? el.querySelector(".ga-art") : null; return art ? S.measure(art) : E.rect(id); };
        E.display = function (id, patch) { try { H.display(id, patch); } catch (e) { warn(e); } };
        E.rect = function (id) { return E.pos[id] || ZERO; };
        var ids = {}; scene.groups.forEach(function (g) {
          [g.actorId].concat(g.targetIds).forEach(function (i) { if (i) ids[i] = 1; });
          ["hits", "heals", "effects", "gains", "states", "defeats", "revives", "hpCosts"].forEach(function (k) { g[k].forEach(function (x) { if (x.targetId) ids[x.targetId] = 1; }); });
          g.summoned.forEach(function (x) { if (x.ownerId) ids[x.ownerId] = 1; });
        });
        Object.keys(ids).forEach(function (i) { E.pos[i] = S.measure(H.cardEl(i)); });
        var end = 0; scene.groups.forEach(function (g) { end = compileGroup(E, g, end) + (L.scale ? Math.round(110 * L.scale) : 0); });
        var budget = 6500 * (E.av ? 1 : L.scale || 1);   /* Aventurine scenes keep real-time length so hits stay in sync with the canvas */
        if (end > budget && L.scale > 0) {                                                                       /* never let a very long chain run past the budget */
          var f = budget / end; E.cues.forEach(function (c) { c.t = Math.round(c.t * f); }); end = Math.round(end * f);
        }
        E.cues.sort(function (a, b) { return a.t - b.t; });
        if (L.scale === 0) {                                                                                      /* "off": numbers + HP updates only, immediately */
          E.cues.forEach(function (c) { if (c.num) { try { c.fn(); } catch (e) { warn(e); } } });
          cancelRun(run, "done"); return handle;
        }
        E.cues.forEach(function (c) { E.later(c.t, c.fn); });
        run.timers.push(clk.set(function () { cancelRun(run, "done"); }, end + 60));
        run.total = end;
      } catch (e) { warn(e); cancelRun(run, "error"); }
      return handle;
    }
    return { play: play, cancel: function () { if (cur) cancelRun(cur, "cancelled", true); }, isActive: function () { return !!cur && !cur.finished; } };
  }

  /* ---- compile one group into cues ---- */
  function numText(n) { return String(Math.round(n)); }
  function effectLabel(x) { var k = (x.kind || x.effectId || "effect").replace(/_/g, " ").toUpperCase(); return k + (x.positive ? " ▲" : " ▼") + (x.stackCount > 1 ? " ×" + x.stackCount : ""); }
  function compileGroup(E, g, T0) {
    var L = E.L, sc = L.scale || 1, cues = E.cues, cat = g.category, A = E.rect(g.actorId), maxT = T0;
    var P = Profiles.get(g.actorChar && g.actorChar.characterId);
    var jh = P.impact === "jinhsi" && g.kind === "action" && !!ACTION_CATS[cat];
    var kf = P.impact === "kafka" && g.kind === "action" && !!ACTION_CATS[cat];
    var hy = P.impact === "hysilens" && g.kind === "action" && !!ACTION_CATS[cat];
    var fg = P.impact === "fugue" && g.kind === "action" && !!ACTION_CATS[cat];
    var rm = P.impact === "ruanmei" && g.kind === "action" && !!ACTION_CATS[cat];
    var bs = P.impact === "blackswan" && g.kind === "action" && !!ACTION_CATS[cat];
    var jq = P.impact === "jiaoqiu" && g.kind === "action" && !!ACTION_CATS[cat];
      var sw = P.impact === "silverwolf" && g.kind === "action" && !!ACTION_CATS[cat];
    var av = P.impact === "aventurine" && g.kind === "action" && !!ACTION_CATS[cat] && E.L.scale > 0, avFu = 0, avAt = 0;
    if (av) E.av = true;
    /* The Dahlia: her own action (dl), or a partner's action she is fuelling (dlAlly). Presentation only. */
    var dl = P.impact === "dahlia" && g.kind === "action" && !!ACTION_CATS[cat], dlCard = E.cardEl(g.actorId), dlMate = null, dlFF = false;
    var dlPartner = !!(g.actorChar && g.kind === "action" && ((g.actorChar.statusEffects || []).some(function (e) { return e.effectId === "dl_partner"; }) || (dlCard && dlCard.classList && dlCard.classList.contains("dl-partner"))));
    if (dlPartner && !dl && E.layerBox && E.vis) { dlMate = E.layerBox.querySelector('.ga-team[data-t="' + g.actorChar.teamId + '"] .ga-card[data-c="hsr.dahlia"]:not(.dead)'); if (dlMate) { dlMate = E.s.measure(dlMate); if (!dlMate.w) dlMate = null; } else dlMate = null; }
    var dlAlly = !!dlMate, dlOn = dl || dlAlly, dlBroke = {};
    if (dlAlly) dlFF = g.actorChar.characterId === "hsr.firefly";
    if (dl) E.av = true;   /* real-time length so the cinematic and the damage numbers stay in step */
    var dlMain = dl || dlAlly ? targetsOf(g.hits.filter(function (h) { return h.label !== "Follow-up"; })) : [];
    function dlBar(id) { var el = E.cardEl(id), b = el && el.querySelectorAll ? el.querySelectorAll(".ga-bar") : []; for (var i = 0; i < b.length; i++) if (b[i].querySelector("b")) { var m = E.s.measure(b[i]); return m.w ? m : null; } return null; }
    function cue(dt, fn, isNum) { var t = Math.round(T0 + dt); cues.push({ t: t, fn: fn, num: !!isNum }); if (t > maxT) maxT = t; return t; }
    function vis(fn) { return function () { if (E.vis) fn(); }; }
    function recipe(kind, name) { return Fx[kind][name] || Fx[kind].generic; }
    function profOf(id) { return Profiles.get(E.charOf(id)); }
    function dlTimes(ids) { var at = (3500 + 500) , prevHit = null, first = {}; g.hits.forEach(function (h) { if (prevHit) at += h.splash ? 20 : (prevHit.targetId === h.targetId ? 110 : 75); if (first[h.targetId] == null) first[h.targetId] = at; prevHit = h; }); return ids.map(function (id, k) { return first[id] != null ? first[id] : 4000 + k * 75; }); }
    function targetsOf(hits) { var seen = {}, out = []; hits.forEach(function (h) { if (!seen[h.targetId]) { seen[h.targetId] = 1; out.push(h.targetId); } }); return out; }
    function hitCue(t, h, o) {
      var R = E.rect(h.targetId), TP = profOf(h.targetId);
      var avHit = E.L.scale > 0 && (h.label === "follow-up" ? profOf(h.sourceId).impact === "aventurine" : av);
      cue(t, vis(function () {
        var KP = h.label === "follow-up" || h.label === "detonation" ? profOf(h.sourceId) : null;
        if (h.label === "echo") HYV.echo(E, R);
        else if (h.dot && h.effectId === "bs_arcana") { if (h.label === "detonation" && P.impact === "kafka") BSV.duet(E, R); else BSV.burst(E, R); }
        else if (h.dot && /^hys_/.test(h.effectId)) { if (h.label === "detonation" && P.impact === "kafka") HYV.duet(E, R); else HYV.tick(E, R, h.effectId); }
        else if (h.label === "Follow-up" && profOf(h.sourceId).impact === "dahlia") { if (window.gaDlImpact) window.gaDlImpact(R, { cat: "follow", sc: L.scale }); }
        else if (h.label === "Break" && dlOn) { if (window.gaDlCue) window.gaDlCue("break", R, dlBar(h.targetId), { sc: L.scale }); }
        else if (h.label === "follow-up" && avHit) { /* drawn by avSeq */ }
        else if (h.label === "follow-up") { var S = E.rect(h.sourceId); if (KP.impact !== "kafka") bolt(E, S.cx, S.cy, R.cx, R.cy, KP.colors.core, KP.colors.main, 4, 260, 20); recipe("impact", KP.impact)(E, KP, R, { cat: "basic" }); banner(E, R.cx, R.y, KP.impact === "aventurine" ? "Follow-up · Blind Bet" : "Follow-up · Shock", KP.colors.main, 800); }
        else if (h.label === "detonation") { if (!h.immune && (h.damage > 0 || h.shieldAbsorbed > 0)) { if (KP.impact !== "kafka" && P.impact !== "kafka") recipe("impact", KP.impact)(E, KP, R, { cat: "skill" }); banner(E, R.cx, R.y, "Detonate", "#b26bff", 700); } }
        else if (h.dot) { ring(E, R.cx, R.cy, "#ff7ab0", 64, 360); burst(E, R.cx, R.cy, 4, { colors: ["#ff7ab0", "#fff"], dist: 30, shape: "dia", size: 4 }); }
        else if (!jh && !avHit && !o.pet) recipe("impact", P.impact)(E, P, R, o);
        if (L.shake && !h.dot) E.cardPulse(h.targetId, "fx-hit", 280, P.colors.main);
        if (dlAlly && !h.dot && !h.immune && h.label !== "Break" && h.label !== "Follow-up" && !h.superBreak && window.gaDlImpact) window.gaDlImpact(R, { cat: "assist", sc: L.scale, ff: dlFF });
        if (!h.dot && !h.immune && window.gaDlReact) window.gaDlReact(E.cardEl(h.targetId), "wilt");
      }));
      cue(t, function () {
        var cls = (h.dot ? "dot" : h.isCrit ? "crit" : "dmg") + (g.kind === "summon" ? " sm" : "") + (h.splash ? " small" : "");
        if (window.gaFgHit) window.gaFgHit(h, R, A, g.actorChar);
        
        if (h.immune) E.s.number(h.targetId, R, "Immune", "imm", null);
        else E.s.number(h.targetId, R, (h.superBreak ? "🔥 SUPER BREAK " : "") + (g.kind === "summon" && P.summon === "jingyuan" && h.isCrit ? "CRIT " : "") + numText(h.damage) + (h.isCrit ? "!" : "") + (o.ramp ? " ▲+" + o.ramp + "%" : ""), h.superBreak ? cls + " sbk" : cls, h.damage);
        if (h.shieldAbsorbed > 0) E.s.number(h.targetId, R, "Shield −" + numText(h.shieldAbsorbed), "shd", null);
        var patch = {}; if (h.hpAfter != null) patch.hp = h.hpAfter; if (h.shieldAfter != null) patch.shield = h.shieldAfter;
        E.display(h.targetId, patch);
        if (window.gaHit) window.gaHit(h);
      }, true);
      if (h.defeated) cue(t + 150 * sc, function () { E.display(h.targetId, { defeated: true, hp: 0 }); if (E.vis) { E.cardOn(h.targetId, "fx-die"); defeatFx(E, R, TP); } }, true);
    }
    var hits = g.hits, tgts = targetsOf(hits), t = 0, petHealAt = 0;
    if (g.kind === "action" && ACTION_CATS[cat]) {
      var prep = (cat === "ultimate" ? 820 : cat === "skill" ? 300 : 170) * sc, travel = (cat === "ultimate" ? 380 : cat === "skill" ? 260 : 210) * sc;
      var first = E.rect(tgts[0] || g.targetIds[0]), big = cat === "ultimate", enh = g.enhanced;
      var ff = P.impact === "firefly";
      if (ff && !big) { var fk = cat === "basic" ? (enh ? "eb" : "basic") : (enh ? "enh" : "skill"); prep = { basic: 320, eb: 460, skill: 900, enh: 1300 }[fk] * sc; travel = { basic: 250, eb: 310, skill: 500, enh: 600 }[fk] * sc; }   /* room for ignition and launch; presentation timing only */
      var jy = P.impact === "jingyuan" && cat !== "basic";
      if (jy) { prep = (big ? 1500 : 700) * sc; travel = (big ? 200 : 160) * sc; }   /* room for the thunder to gather; presentation timing only */
      var jm = big ? "ult" : enh ? "enh" : cat === "skill" ? "skill" : "basic";
      if (kf) { prep = { basic: 220, skill: 620, ult: 2000 }[cat] * sc; travel = { basic: 160, skill: 220, ult: 300 }[cat] * sc; }
      if (jh) { prep = { basic: 170, skill: 700, enh: 1500, ult: 1900 }[jm] * sc; travel = (jm === "basic" ? 210 : 300) * sc; }
      if (av) { prep = { basic: 420, skill: 700, ultimate: 2150 }[cat] * sc; travel = { basic: 300, skill: 200, ultimate: 450 }[cat] * sc; prep /= sc; travel /= sc; }   /* presentation timing only */
      if (dl) { prep = { basic: 720, skill: 2320, ultimate: 3500 }[cat] * sc; travel = { basic: 480, skill: 260, ultimate: 500 }[cat] * sc; }   /* The Dahlia; presentation timing only */
      if (hy) { prep = { basic: 240, skill: 800, ultimate: 2350 }[cat] * sc; travel = { basic: 180, skill: 200, ultimate: 300 }[cat] * sc; }
      if (g.actorChar && g.actorChar.characterId === "hsr.hiyuki" && g.ownSkill) {   /* Hiyuki VFX sync; presentation timing only */
        var hk = String(g.skillId).slice(7), cine = hk === "ult" || hk === "liberation";
        prep = (cine ? 3100 : hk === "skill" ? 1150 : hk === "jade" ? 1150 : 340) * sc; travel = (cine || hk === "skill" || hk === "jade" ? 200 : 190) * sc;
        cue((cine ? 4500 : hk === "skill" || hk === "jade" ? 2300 : 1100) * sc, function () {});
      }
      cue(0, vis(function () { E.cardOn(g.actorId, "fx-actor", P.colors.main); }));
      var ach = P.impact === "acheron" && cat !== "basic";
      if (ach) cue(0, vis(function () { achSeq(E, big, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); })); }));
      else if (jy) {
        cue(0, vis(function () { var rs = (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }); if (big) jyUlt(E, A, rs, g.skillName); else jySkill(E, A, rs); }));
        cue((big ? 3000 : 1500) * sc, function () {});
      }
      else if (jh) {
        var used = 0; g.gains.forEach(function (x) { if (x.mechanicId === "incandescence" && x.targetId === g.actorId && x.amount < 0) used -= x.amount; });
        cue(0, vis(function () { jhSeq(E, jm, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }), used || 3); if (jm !== "basic") banner(E, A.cx, A.y, g.skillName + (jm === "enh" ? " · ×" + (used || 3) : ""), "#ffd77a", jm === "enh" ? 1500 : 900); }));
        cue({ basic: 950, skill: 1900, enh: 2900, ult: 3600 }[jm] * sc, function () {});
      }
      else if (av) {
        cue(0, vis(function () {
          if (cat === "skill") avCast(E, g, A);
          else avSeq(E, big ? "ult" : cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }));
          if (cat !== "basic") banner(E, A.cx, A.y, g.skillName, "#f0c24b", 900);
        }));
        cue({ basic: 1400, skill: 2100, ultimate: 4300 }[cat], function () {});
        if (L.shake && big) cue(prep + travel, vis(function () {
          var f = E.layerBox && E.layerBox.querySelector(".ga-field");
          if (f && f.animate) f.animate([{ transform: "none" }, { transform: "translate(-7px,3px)" }, { transform: "translate(5px,-3px)" }, { transform: "none" }], { duration: 340 });
        }));
      }
      else if (bs) {
        cue(0, vis(function () { BSV.cast(E, cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }), kfArt(E, g.actorId)); if (cat === "skill") banner(E, A.cx, A.y, g.skillName, "#d9b3ff", 1100); }));
        cue({ basic: 900, skill: 1900, ultimate: 3500 }[cat] * sc, function () {});
      }
      else if (sw) {
        cue(0, vis(function () { SWV.cast(E, cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }), kfArt(E, g.actorId)); if (cat !== "ultimate") banner(E, A.cx, A.y, g.skillName, "#c9a8ff", 1100); }));
        cue({ basic: 850, skill: 1700, ultimate: 3300 }[cat] * sc, function () {});
      }
      else if (jq) {
        cue(0, vis(function () { JQV.cast(E, cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }), kfArt(E, g.actorId)); if (cat === "skill") banner(E, A.cx, A.y, g.skillName, "#ff9ab8", 1100); }));
        cue({ basic: 800, skill: 1500, ultimate: 3400 }[cat] * sc, function () {});
      }
      else if (dl) {
        cue(0, vis(function () {
          var ids = dlMain.length ? dlMain : g.targetIds;
          if (window.gaDlFx) window.gaDlFx(cat, A, ids.map(function (id) { return E.rect(id); }), { sc: sc, at: (prep + travel) / sc, times: cat === "ultimate" ? dlTimes(ids) : null });
          if (cat !== "basic") banner(E, A.cx, A.y, g.skillName, "#ffc4b0", 1100);
        }));
        cue({ basic: 1900, skill: 3100, ultimate: 5600 }[cat] * sc, function () {});   /* keeps the run alive through the aftermath */
      }
      else if (fg) {
        cue(0, vis(function () { if (window.gaFgFx) window.gaFgFx(cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); })); if (cat !== "basic") banner(E, A.cx, A.y, g.skillName, "#ffd27a", 1100); }));
        cue({ basic: 750, skill: 1500, ultimate: 2830 }[cat] * sc, function () {});
      }
      else if (rm) {
        cue(0, vis(function () { RMV.cast(E, cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); })); if (cat !== "basic") banner(E, A.cx, A.y, g.skillName, "#aef4e4", 1100); }));
        cue({ basic: 1100, skill: 2100, ultimate: 2900 }[cat] * sc, function () {});
      }
      else if (hy) {
        cue(0, vis(function () { HYV.cast(E, cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }), kfArt(E, g.actorId), g.skillName); if (window.GA_P7) window.GA_P7.hy(E, cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); })); if (cat === "skill") banner(E, A.cx, A.y, g.skillName, "#8ff7ff", 1100); }));
        cue({ basic: 1000, skill: 1900, ultimate: 3500 }[cat] * sc, function () {});
      }
      else if (kf) {
        cue(0, vis(function () { kfSeq(E, big ? "ult" : cat, A, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); }), kfArt(E, g.actorId)); if (cat !== "basic") banner(E, A.cx, A.y, g.skillName, "#ff4fb4", 900); }));
        cue({ basic: 900, skill: 1900, ultimate: 3500 }[cat] * sc, function () {});
        if (L.shake && cat !== "basic") cue(prep + travel, vis(function () {
          var f = E.layerBox && E.layerBox.querySelector(".ga-field"), m = big ? 7 : 4;
          if (f && f.animate) f.animate([{ transform: "none" }, { transform: "translate(" + -m + "px,3px)" }, { transform: "translate(" + m + "px,-2px)" }, { transform: "none" }], { duration: big ? 340 : 220 });
        }));
      }
      else if (big && L.overlays && !g.ownCine) { cue(0, vis(function () { cutin(E, P, g, A); })); cue(120 * sc, vis(function () { gather(E, P, A, 640); })); }
      else if (big && !g.ownCine) cue(0, vis(function () { banner(E, A.cx, A.y, g.skillName, P.colors.main, 900); }));
      else if (L.rich && !ff && !big && !g.ownSkill) cue(prep * 0.25, vis(function () { recipe("cast", P.cast)(E, P, A, { cat: cat, enh: enh }); }));
      if (ff) {
        var fa = E.artRect(g.actorId);
        cue(0, vis(function () { ffSeq(E, big ? "ult" : cat === "basic" ? (enh ? "eb" : "basic") : enh ? "enh" : "skill", fa, (tgts.length ? tgts : g.targetIds).map(function (id) { return E.rect(id); })); }));
        cue((big ? 2900 : cat === "basic" ? (enh ? 1400 : 1150) : enh ? 3300 : 2500) * sc, function () {});   /* keeps the run alive until the flames settle */
        if (L.shake) cue(big ? 1800 * sc : prep + travel, vis(function () {
          var box = E.layerBox, field = box && box.querySelector(".ga-field");
          if (field && field.animate) field.animate([{ transform: "translate(0,0)" }, { transform: "translate(-6px,3px)" }, { transform: "translate(5px,-3px)" }, { transform: "translate(-3px,1px)" }, { transform: "translate(0,0)" }], { duration: enh || big ? 360 : 220 });
        }));
      }
      if (hits.length) {
        cue(prep * 0.55, vis(function () { if (L.rich && !g.ownSkill && !dl && !jy && !kf && !hy && !bs && !jq && !sw && !av && !(jh && cat !== "basic")) { E.cardVec(g.actorId, (first.cx - A.cx) * 0.34, (first.cy - A.cy) * 0.34); E.cardOn(g.actorId, "fx-charge"); } }));
        cue(prep, vis(function () {
          if (L.rich && !g.ownSkill && !jy && !kf && !hy && !bs && !jq && !sw && !av && !(jh && cat !== "basic")) { E.cardOff(g.actorId, "fx-charge"); E.cardOn(g.actorId, "fx-dash"); }
          if (jh || kf || av || hy || bs || jq || sw || dl) return;
          if (big) { if (!g.ownCine) recipe("ult", P.ult && P.ult.release)(E, P, A, tgts.map(function (id) { return E.rect(id); })); }
          else if (jy || g.ownSkill) return;                          /* the sky answers: pillars are drawn by each hit */
          else if (tgts.length > 1) tgts.forEach(function (id, k) { E.later(E.d(k * 60), function () { recipe("trail", P.trail)(E, P, A, E.rect(id), { cat: cat, enh: enh }); }); });
          else recipe("trail", P.trail)(E, P, A, first, { cat: cat, enh: enh });
        }));
        var tI = prep + travel, prev = null, step = (cat === "basic" ? 130 : 110) * sc, dlFu = 0;
        if (dlAlly && E.vis) {
          var allyFrom = dlFF ? E.artRect(g.actorId) : A, allyTo = dlMain.map(function (id) { return E.rect(id); });
          cue(0, vis(function () { if (window.gaDlCue) window.gaDlCue("link", dlMate, A, { sc: sc, ff: dlFF }); if (window.gaDlReact) window.gaDlReact(E.cardEl(g.actorId), "partner"); }));
          var allyGo = Math.max(0, Math.min(prep, tI - 260 * sc));
          cue(allyGo, vis(function () { if (window.gaDlCue) window.gaDlCue("assist", allyFrom, allyTo, { sc: sc, ff: dlFF, from: 0, to: Math.max(200, tI - allyGo) }); }));
        }
        hits.forEach(function (h) {
          if (prev) tI += h.splash ? 20 * sc : (prev.targetId === h.targetId ? step : (jy && !big ? 140 : 75) * sc);
          if (h.label === "follow-up" && E.L.scale > 0 && profOf(h.sourceId).impact === "aventurine") {
            E.av = true;
            if (!avFu) {
              var fl = hits.filter(function (x) { return x.label === "follow-up" && x.sourceId === h.sourceId; }), times = fl.map(function (x, i) { return 700 + i * 240; });
              tI += 120 * sc; avAt = tI;
              cue(avAt, vis(function () { var S = E.rect(h.sourceId); avSeq(E, "fu", S, fl.map(function (x) { return E.rect(x.targetId); }), times); banner(E, S.cx, S.y, "Follow-up · Blind Bet", "#f0c24b", 1100); }));
              cue(avAt + times[times.length - 1] + 1000, function () {});
            }
            tI = avAt + 700 + avFu++ * 240;
          }
          if (h.label === "detonation" && kf && !(prev && prev.label === "detonation")) tI += 320 * sc;
          if (h.label === "follow-up" && profOf(h.sourceId).impact === "kafka") { tI += 160 * sc; (function (x, at) { cue(at, vis(function () { kfSeq(E, "fu", E.rect(x.sourceId), [E.rect(x.targetId)], kfArt(E, x.sourceId)); })); })(h, tI - 200 * sc); }
          if (h.label === "detonation" && (kf || profOf(h.sourceId).impact === "kafka") && !h.immune && (h.damage > 0 || h.shieldAbsorbed > 0)) (function (x, at) { cue(at, vis(function () { kfSeq(E, "det", E.rect(x.targetId), [E.rect(x.targetId)], ""); })); })(h, tI - 220 * sc);
          if (h.label === "Follow-up" && profOf(h.sourceId).impact === "dahlia" && L.scale > 0) {   /* talent: leave room for the seal to light before each of her hits */
            tI += (dlFu ? 150 : 320) * sc;
            (function (x, at, k) { var lead = 340 * sc; cue(at - lead, vis(function () { if (window.gaDlCue) window.gaDlCue("talent", E.rect(x.sourceId), E.rect(x.targetId), { sc: sc, dur: lead, i: k }); })); })(h, tI, dlFu++);
          }
          if (dlOn && h.superBreak && !h.immune) (function (x, at) { var lead = Math.min(320 * sc, at); cue(at - lead, vis(function () { if (window.gaDlCue) window.gaDlCue("super", E.rect(x.targetId), null, { sc: sc, lead: lead, ff: dlFF }); })); })(h, tI);
          hitCue(tI, h, { cat: cat, big: big, crit: h.isCrit, enh: enh, splash: h.splash }); prev = h;
        });
        t = tI + 180 * sc;
        cue(t, vis(function () { E.cardOff(g.actorId, "fx-dash"); E.cardOff(g.actorId, "fx-charge"); }));
        cue(t + 260 * sc, vis(function () { E.cardOff(g.actorId, "fx-actor"); }));
        t += 140 * sc;
      } else {
        cue(prep * 0.5, vis(function () { if (L.rich) E.cardOn(g.actorId, "fx-charge"); }));
        t = prep + 80 * sc; cue(t, vis(function () { E.cardOff(g.actorId, "fx-charge"); }));
        cue(t + 360 * sc, vis(function () { E.cardOff(g.actorId, "fx-actor"); }));
      }
      if (ach && L.rich) t = Math.max(t, T0 + (big ? 6200 : 1200) * sc);   /* only the end of the run moves; hit timing is unchanged */
    } else if (g.kind === "summon" && P.summon === "jingyuan") {
      /* one swing per logged main hit; splash hits ride along with their main strike */
      var lord = window.GachaArena.CharacterDB.get(g.actorChar.characterId), ramp = (lord && lord.uniqueMechanics[0].config.hitRamp) || 0;
      var mains = hits.filter(function (h) { return !h.splash; }), count = mains.length, gap = clamp(1500 / Math.max(1, count), 150, 260), times = [], from = null, tip = null, k = -1, at0 = 0;
      mains.forEach(function (h, i) { times.push(520 + i * gap + (i === count - 1 && count > 1 ? 180 : 0)); });
      cue(0, vis(function () { tip = jyLordAttack(E, targetsOf(hits).map(function (id) { return E.rect(id); }), times, g.summonLabel || "Lightning-Lord"); }));
      hits.forEach(function (h) {
        var o = { cat: "skill", big: false, crit: h.isCrit, enh: false, splash: h.splash, summon: true }, R = E.rect(h.targetId);
        if (!h.splash) {
          k++; at0 = times[k] * sc; from = R; o.tier = k; o.final = k === count - 1;
          var nth = /^hit (\d+)\//.exec(h.label || ""); if (nth) o.ramp = Math.round((nth[1] - 1) * ramp * 100);
          cue(at0, vis(function () { recipe("trail", P.trail)(E, P, tip || A, R, o); if (o.final) jyShake(E, 100, count >= 8 ? 10 : 5, 360); }));
          hitCue(at0 + 100 * sc, h, o);
        } else { o.from = from; hitCue(at0 + 140 * sc, h, o); }
      });
      t = ((count ? times[count - 1] : 520) + 520) * sc;
      cue(t, function () {});
    } else if (g.kind === "summon") {
      var lbl = g.summonLabel || "Summon", sumPos = null, stepS = clamp(1700 / Math.max(1, hits.length), 90, 220) * sc, sFx = recipe("summon", P.summon);
      var pet = /^(Netherwing|Evey|Little Ica)$/.test(lbl), psc = Math.max(0.8, sc);
      cue(0, vis(function () { if (pet) window.gaPetFx(E, lbl, targetsOf(hits).map(function (id) { return E.rect(id); }), g.healId ? E.rect(g.healId) : null, { sc: psc, owner: A, enemy: g.actorChar && g.actorChar.teamId === "B" }); else sumPos = sFx(E, P, A, lbl); }));
      t = 520 * sc;
      if (pet) {   /* each logged hit / heal is shown when the pet's strike lands; presentation timing only */
        var plan = window.gaPetPlan[lbl], petIds = targetsOf(hits), lastAt = 0;
        hits.forEach(function (h) { var at = plan.hit(petIds.indexOf(h.targetId), petIds.length) * psc; lastAt = Math.max(lastAt, at); hitCue(at, h, { cat: "skill", big: false, crit: h.isCrit, enh: false, splash: false, summon: true, pet: true }); });
        petHealAt = plan.heal * psc;
        t = Math.max(plan.dur * psc, lastAt + 300); cue(t, function () {});
      }
      else hits.forEach(function (h) {
        var R = E.rect(h.targetId), at = t + (h.splash ? 20 * sc : 0);
        if (!h.splash) cue(at, vis(function () { recipe("trail", P.trail)(E, P, sumPos || A, R, { cat: "skill", enh: false, summon: true }); }));
        hitCue(at + 130 * sc, h, { cat: "skill", big: false, crit: h.isCrit, enh: false, splash: h.splash, summon: true });
        if (!h.splash) t += stepS;
      });
      t += 380 * sc;
    } else if (g.kind === "tick") {
      hits.forEach(function (h, k) { hitCue(k * 220 * sc, h, { cat: "basic", big: false, crit: false, enh: false, splash: true, tick: true }); });
      t = hits.length * 220 * sc + 160 * sc;
    } else {
      hits.forEach(function (h, k) { hitCue(k * 180 * sc, h, { cat: "basic", big: false, crit: h.isCrit, enh: false, splash: true }); });
      t = hits.length * 180 * sc + 100 * sc;
    }
    /* ---- everything else this group caused (every item comes from a logged event) ---- */
    var post = t;
    function nextSlot() { var s = post; post += 130 * sc; return s; }
    g.hpCosts.forEach(function (x) { var R = E.rect(x.targetId); cue(60 * sc, function () { E.s.number(x.targetId, R, "−" + numText(x.amount) + " HP", "hp", null); if (x.after != null) E.display(x.targetId, { hp: x.after }); }, true); });
    g.heals.forEach(function (x) {
      var R = E.rect(x.targetId), s = petHealAt || nextSlot(); cue(s, vis(function () { if (!petHealAt) healFx(E, R); }));
      cue(s, function () { if (x.healed > 0) E.s.number(x.targetId, R, "+" + numText(x.healed), "heal", x.healed); if (x.hpAfter != null) E.display(x.targetId, { hp: x.hpAfter }); }, true);
    });
    var hySang = false;
    g.effects.forEach(function (x) {
      if (!x.blocked && /^hys_(wind_shear|bleed|burn|shock)$/.test(x.effectId || "")) {
        var HR = E.rect(x.targetId), hs = nextSlot(), src = null;
        if (!hySang && !hy) { hySang = true; Object.keys(E.pos).forEach(function (id) { if (!src && E.charOf(id) === "hsr.hysilens") src = id; }); if (!src && E.layerBox) { var n = E.layerBox.querySelector('.ga-card[data-c="hsr.hysilens"]'); if (n) { var pr = E.s.measure(n); if (pr.w) cue(hs, vis(function () { HYV.passive(E, pr, HR); })); } } else if (src) (function (S0) { cue(hs, vis(function () { HYV.passive(E, S0, HR); })); })(E.rect(src)); }
        cue(hs, vis(function () { HYV.mark(E, HR, x.effectId); }));
        return;
      }
      if (hy && !x.blocked && /^hys_(zone|zone_def|zone_atk|undertow|field)$/.test(x.effectId || "")) return; /* the cinematic already shows these */
      var R = E.rect(x.targetId), s = nextSlot(), zg = x.shield && g.actorChar && g.actorChar.characterId === "wuwa.zani" ? "#FFD700" : null, col = x.blocked ? "#bbb" : x.shield ? zg || "#7fe8ff" : x.positive ? "#9dff8a" : "#d98bff";
      cue(s, vis(function () { if (x.blocked) ring(E, R.cx, R.cy, col, 70, 360); else if (x.shield) shieldFx(E, R, zg); else if (!(av && x.effectId === "av_wager")) auraFx(E, R, x.positive, col); }));
      cue(s, function () { E.s.number(x.targetId, R, x.blocked ? "Blocked" : x.effectId === "av_wager" && E.before(x.targetId) != null && E.unit(x.targetId) && E.unit(x.targetId).shield <= E.before(x.targetId) ? "Refreshed" : x.shield || x.effectId === "av_wager" ? "Shield" : effectLabel(x), x.blocked ? "imm" : x.positive ? "buff" : "debuff", null); }, true);
    });
    g.gains.forEach(function (x) {
      var R = E.rect(x.targetId), s = nextSlot();
      if (x.unique) {
        var pr = profOf(x.targetId), res = pr.resources && pr.resources[x.mechanicId], lab = (res && res.label) || x.label || "Resource", up = x.amount > 0;
        cue(s, vis(function () { if (up) recipe("resource", res && res.fx)(E, pr, R, x); }));
        cue(s, function () { var ally = x.reason === "ally_debuff"; E.s.number(x.targetId, R, (up ? "+" : "−") + numText(Math.abs(x.amount)) + " " + (ally ? "Ultimate · " : "") + lab + (x.full ? " MAX" : ""), "res", null); if (ally) E.display(x.targetId, {}); }, true);
      } else {
        var isE = x.resource === "energy", up2 = x.amount > 0;
        cue(s, vis(function () { if (up2) energyFx(E, R, isE ? "#ffe27a" : "#9fc4ff"); }));
        cue(s, function () { E.s.number(x.targetId, R, (up2 ? "+" : "−") + numText(Math.abs(x.amount)) + (isE ? " Energy" : " SP"), isE ? "en" : "sp", null); }, true);
      }
    });
    g.states.forEach(function (x) {
      var R = E.rect(x.targetId), s = nextSlot(), pr = profOf(x.targetId), st = pr.states && pr.states[x.state];
      cue(s, vis(function () { recipe("state", st && st.fx)(E, pr, R, x); }));
    });
    g.summoned.forEach(function (x) { var s = nextSlot(), R = E.rect(x.ownerId), pr = profOf(x.ownerId); cue(s, vis(function () { recipe("summon", pr.summon)(E, pr, R, x.label || "Summon"); })); });
    g.revives.forEach(function (x) {
      var R = E.rect(x.targetId), s = nextSlot(); cue(s, vis(function () { healFx(E, R); circle(E, R.cx, R.cy, "#fff3b0", 120, 640, 90); }));
      cue(s, function () { E.s.number(x.targetId, R, "Revived", "heal", null); E.display(x.targetId, { hp: x.hp, defeated: false }); }, true);
    });
    g.defeats.forEach(function (x) {
      if (x.viaHit) return; var R = E.rect(x.targetId), s = nextSlot();
      cue(s, function () { E.display(x.targetId, { defeated: true, hp: 0 }); if (E.vis) { E.cardOn(x.targetId, "fx-die"); defeatFx(E, R, profOf(x.targetId)); } }, true);
    });
    if (T0 + Math.max(t, post) > maxT) maxT = T0 + Math.max(t, post);
    return maxT + 160 * sc;
  }

  /* ================= Presenter: what BattleUI talks to ================= */
  function createPresenter(o) {
    var stage = createStage(o.layer, { clock: o.clock }), dir, charOf = o.charOf || function () { return null; };
    var hooks = { cardEl: o.cardEl, display: o.display, unit: charOf, before: o.before, charOf: function (id) { var c = charOf(id); return c ? c.characterId : null; } };
    dir = createDirector({ stage: stage, box: o.layer && o.layer.parentNode, clock: o.clock, level: o.level || Settings.level, hooks: hooks });
    return {
      stage: stage, director: dir,
      play: function (scene, done) { return dir.play(scene, done); },
      cancel: function () { dir.cancel(); stage.clear(); },
      destroy: function () { dir.cancel(); stage.destroy(); },
      isActive: function () { return dir.isActive(); }
    };
  }

  var CombatVFX = Object.freeze({ version: "4B.1", Settings: Settings, Profiles: Profiles, kfAura: kfAura, avAura: avAura, Fx: Fx, LEVELS: LEVELS, buildScene: buildScene, createStage: createStage, createDirector: createDirector, createPresenter: createPresenter, ZERO: ZERO });
  var ns = {}; Object.keys(base).forEach(function (k) { ns[k] = base[k]; }); ns.CombatVFX = CombatVFX;
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: BattleUI then runs without effects */ }
})(window);
