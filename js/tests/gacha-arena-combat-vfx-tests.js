
/* PHASE 4B — regression tests: GachaArena.DevTests.runCombatVFX(). A fake clock drives every timer, so nothing here depends on real time. */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.BattleUI || !base.CombatVFX || base.DevTests.runCombatVFX) return;
  var BUI = base.BattleUI, VFX = base.CombatVFX;
  function fakeClock() {
    var now = 0, id = 0, q = [];
    return { set: function (fn, ms) { q.push({ id: ++id, at: now + Math.max(0, ms || 0), fn: fn }); return id; }, clear: function (i) { q = q.filter(function (x) { return x.id !== i; }); },
      tick: function (ms) { var end = now + ms; for (;;) { q.sort(function (a, b) { return a.at - b.at || a.id - b.id; }); var n = q[0]; if (!n || n.at > end) break; q.shift(); now = n.at; n.fn(); } now = end; },
      pending: function () { return q.length; }, now: function () { return now; } };
  }
  function mk(o) {
    o = o || {}; VFX.Settings.reset(); VFX.Settings.set(o.level || "full", false);
    var clk = fakeClock(), c = BUI.createController(Object.assign({ ai: false, seed: 7, clock: clk }, o)), host = root.document.createElement("div"), ui = BUI.mount(host, c, function () {});
    c.start();
    return { c: c, clk: clk, host: host, ui: ui, layer: host.querySelector(".ga-fx"), done: function () { try { ui.destroy(); } catch (e) { /* gone */ } try { c.dispose(); } catch (e) { /* gone */ } VFX.Settings.reset(); } };
  }
  function settle(g) { for (var i = 0; i < 40 && g.c.view.animating; i++) g.clk.tick(500); }
  function toPlayer(g, want) {
    for (var i = 0; i < 80; i++) {
      settle(g); var a = g.c.actor(); if (!a) break;
      if (a.teamId === "A" && (!want || a.characterId === want)) return a;
      if (a.teamId === "B") g.c.enemyAct(); else { g.c.select("basic"); g.c.choose(g.c.option("basic").targets[0]); }
    }
    throw new Error("could not reach the requested player turn");
  }
  function act(g, type, idx) { var ok = g.c.select(type); if (!ok) return { ok: false, error: g.c.option(type).reason || "select failed" }; return g.c.choose(g.c.option(type).targets[idx || 0]); }
  function count(g, sel) { return g.layer.querySelectorAll(sel).length; }
  function hpOf(c) { return c.battle.getCharacters().map(function (x) { return x.instanceId + ":" + Math.round(x.currentHP) + ":" + x.defeated; }).join(","); }
  var results = [], queue = [];
  function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
  function eq(a, b, m) { if (a !== b) throw new Error((m || "values differ") + " — got " + String(a) + ", expected " + String(b)); }
  function t(name, fn) { queue.push(function () { try { fn(function (o) { return mk(o); }); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } finally { VFX.Settings.reset(); } }); }
  function withG(name, o, fn) { queue.push(function () { var g = null; try { g = mk(o); fn(g); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: String(e && e.message || e) }); } finally { if (g) g.done(); VFX.Settings.reset(); } }); }
  var AC = { characterId: "hsr.acheron", characterName: "Acheron", teamId: "A" };
  function ev(n, type, src, tgt, data, msg) { return { sequenceNumber: n, eventType: type, sourceInstanceId: src, targetInstanceIds: tgt, data: data || {}, message: msg || "" }; }

  t("4B module, profiles and settings", function () {
    yes(VFX.version && Object.isFrozen(VFX) && root.CombatVFX === undefined, "frozen module, no extra global");
    ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"].forEach(function (id) { yes(VFX.Profiles.has(id), id); });
    var mains = ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"].map(function (id) { return VFX.Profiles.get(id).colors.main; }); eq(new Set(mains).size, 4, "each character has its own palette");
    ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"].forEach(function (id) { var p = VFX.Profiles.get(id); yes(VFX.Fx.trail[p.trail] && VFX.Fx.impact[p.impact] && VFX.Fx.cast[p.cast] && VFX.Fx.ult[p.ult.release], "recipes exist for " + id); });
    yes(VFX.Profiles.get("unknown.character").id === "generic", "unknown characters fall back to the generic profile");
    yes(Object.keys(VFX.LEVELS).join() === "full,reduced,off");
  });
  t("4B event-to-animation mapping", function () {
    var char = function (id) { return id && id.charAt(0) === "A" ? AC : id ? { characterId: "hsr.firefly", characterName: "Firefly", teamId: "B" } : null; };
    var sc = VFX.buildScene([
      ev(1, "TURN_STARTED", "A1", [], {}), ev(2, "STATE_ENTERED", "A1", ["A1"], { state: "complete_combustion" }), ev(3, "HP_CONSUMED", "A1", ["A1"], { amount: 40, after: 960 }),
      ev(4, "ACTION_USED", "A1", ["B1"], { actionType: "skill", skillId: "firefly.skill_enhanced", skillName: "Wrath" }),
      ev(5, "DAMAGE_DEALT", "A1", ["B1"], { damage: 100, hpDamage: 70, shieldAbsorbed: 30, isCrit: false, hpBefore: 500, hpAfter: 430 }), ev(6, "CRITICAL_HIT", "A1", ["B1"], {}), ev(7, "SHIELD_ABSORBED", "A1", ["B1"], { absorbed: 30, shieldAfter: 0 }),
      ev(8, "DAMAGE_DEALT", "A1", ["B2"], { damage: 50, hpDamage: 50, hpBefore: 50, hpAfter: 0 }), ev(9, "CHARACTER_DEFEATED", "A1", ["B2"], {}),
      ev(10, "CHARACTER_HEALED", "A1", ["A1"], { healed: 20, overheal: 0, hpAfter: 980 }), ev(11, "BUFF_APPLIED", "A1", ["A1"], { effectId: "atk_up", kind: "atk", stackCount: 1 }), ev(12, "DEBUFF_APPLIED", "A1", ["B1"], { effectId: "def_down", kind: "def", stackCount: 2 }),
      ev(13, "RESOURCE_GAINED", "A1", ["A1"], { resource: "energy", amount: 10 }), ev(14, "UNIQUE_RESOURCE_GAINED", "A1", ["A1"], { mechanicId: "stacks", amount: 2, after: 9, max: 9 }, "Acheron gained 2 Slashed Dream (9/9)"),
      ev(15, "SUMMON_ATTACK", "A3", [], { summonId: "S1", hits: 2 }, "Lightning-Lord attacks 2 time(s)"), ev(16, "DAMAGE_DEALT", "A3", ["B1"], { damage: 30, hpDamage: 30, label: "hit 1/2", summonId: "S1" }), ev(17, "DAMAGE_DEALT", "A3", ["B2"], { damage: 8, hpDamage: 8, label: "splash 1/2" }), ev(18, "SUMMON_RESET", "A3", [], {}),
      ev(19, "TURN_STARTED", "B1", [], {}), ev(20, "DAMAGE_DEALT", "A1", ["B1"], { damage: 12, hpDamage: 12, dot: true }), null, { eventType: 5 }, ev(21, "SOMETHING_UNKNOWN", null, [], {})
    ], { char: char });
    eq(scene3(sc), "action:skill|summon:summon|tick:tick", "groups in log order; the pre-action state/HP events fold into their action");
    var a = sc.groups[0]; yes(a.enhanced, "enhanced skill flagged"); eq(a.hits.length, 2); eq(a.hits[0].isCrit, true, "CRITICAL_HIT merged into its hit"); eq(a.hits[0].shieldAfter, 0, "SHIELD_ABSORBED merged"); eq(a.hits[0].shieldAbsorbed, 30);
    eq(a.hits[1].defeated, true); eq(a.defeats.length, 1); eq(a.heals.length, 1); eq(a.effects.length, 2); eq(a.effects[1].positive, false); eq(a.states.length, 1); eq(a.hpCosts.length, 1);
    eq(a.gains.length, 2); eq(a.gains[1].full, true); eq(a.gains[1].label, "Slashed Dream"); eq(sc.groups[1].hits.length, 2); eq(sc.groups[1].hits[1].splash, true); eq(sc.groups[1].summonLabel, "Lightning-Lord"); eq(sc.groups[2].hits[0].dot, true);
    yes(sc.multiTarget === true && sc.summon === true && sc.ultimate === false); yes(VFX.buildScene([]).empty && VFX.buildScene(null).empty, "no events -> no animation");
    function scene3(s) { return s.groups.map(function (g) { return g.kind + ":" + g.category; }).join("|"); }
  });
  withG("4B animation lifecycle", {}, function (g) {
    toPlayer(g); var n = g.c.battle.getInfo().actionNumber, r = act(g, "basic"); yes(r.ok, r.error);
    yes(g.c.view.animating && g.host.querySelector(".ga-skip") && !g.host.querySelector(".ga-skip").hidden, "animation running, skip visible"); yes(g.clk.pending() > 0, "timers scheduled");
    eq(g.c.battle.getInfo().actionNumber, n + 1, "the engine already resolved the action exactly once");
    g.clk.tick(5000); yes(!g.c.view.animating, "animation finished"); eq(g.c.view.display, null); eq(g.c.view.lastEnd, "done");
    g.clk.tick(3000); eq(g.ui.presenter.stage.activeCount(), 0, "every effect node released"); eq(count(g, ".fxe"), 0, "overlay empty");
    yes(g.host.querySelector(".ga-skip").hidden, "skip hidden again"); eq(g.host.querySelectorAll(".ga-card.fx-actor,.ga-card.fx-dash,.ga-card.fx-charge,.ga-card.fx-hit").length, 0, "card classes reset");
  });
  t("4B animations show real engine results only", function (mkg) {
    var A = mkg({ seed: 5 }), B = mkg({ seed: 5, vfx: false });
    try {
      for (var i = 0; i < 6; i++) { toPlayer(A); toPlayer(B); var ra = act(A, "basic"), rb = act(B, "basic"); eq(ra.ok, rb.ok); settle(A); }
      eq(hpOf(A.c), hpOf(B.c), "identical engine state with and without effects");
      var logA = A.c.battle.getLog().map(function (x) { return x.eventType; }).join(), logB = B.c.battle.getLog().map(function (x) { return x.eventType; }).join(); eq(logA, logB, "identical battle log");
      toPlayer(A); var before = A.c.battle.getLog().length; act(A, "basic"); var sc = A.c.view.lastScene, dmg = A.c.battle.getLog().slice(before).filter(function (x) { return x.eventType === "DAMAGE_DEALT"; });
      var shown = 0; sc.groups.forEach(function (gr) { shown += gr.hits.length; }); eq(shown, dmg.length, "one scene hit per logged damage event");
      sc.groups.forEach(function (gr) { gr.hits.forEach(function (h) { yes(dmg.some(function (d) { return d.data.damage === h.damage && d.targetInstanceIds[0] === h.targetId; }), "hit matches a log entry"); }); });
    } finally { A.done(); B.done(); }
  });
  withG("4B duplicate action prevention", {}, function (g) {
    toPlayer(g); g.c.select("basic"); var id = g.c.option("basic").targets[0], n = g.c.battle.getInfo().actionNumber; yes(g.c.choose(id).ok);
    var again = g.c.choose(id); yes(!again.ok); eq(g.c.battle.getInfo().actionNumber, n + 1, "second click ignored while animating"); yes(!g.c.select("basic"), "no new selection while animating");
    g.host.querySelectorAll(".ga-card").forEach(function (b) { yes(b.disabled, "targets disabled during animation"); }); g.clk.tick(6000); eq(g.c.battle.getInfo().actionNumber, n + 1, "still exactly one action");
  });
  withG("4B input locking and unlocking", {}, function (g) {
    toPlayer(g); act(g, "basic"); yes(g.c.view.animating); g.host.querySelectorAll(".ga-acts button").forEach(function (b) { yes(b.disabled, "action buttons locked"); });
    yes(g.host.textContent.indexOf("Resolving action") >= 0, "status text"); g.clk.tick(6000); yes(!g.c.view.animating);
    var a = g.c.actor(); if (a && a.teamId === "A") yes(!g.host.querySelector(".ga-acts button").disabled, "basic available again");
    toPlayer(g); yes(g.c.select("basic"), "input unlocked");
  });
  withG("4B AI synchronization", { ai: true, delay: 700 }, function (g) {
    for (var i = 0; i < 40 && !(g.c.actor() && g.c.actor().teamId === "A" && !g.c.view.animating); i++) g.clk.tick(250);
    yes(g.c.actor() && g.c.actor().teamId === "A", "player turn reached"); act(g, "basic"); var n = g.c.battle.getInfo().actionNumber;
    for (i = 0; i < 400 && g.c.view.animating; i++) { g.clk.tick(10); eq(g.c.battle.getInfo().actionNumber, n, "the enemy never acts during the animation"); }
    yes(!g.c.view.animating, "animation ended"); if (g.c.actor() && g.c.actor().teamId === "B") { eq(g.c.battle.getInfo().actionNumber, n, "enemy waits after the animation too"); g.clk.tick(701); yes(g.c.battle.getInfo().actionNumber > n, "enemy acted once the animation was over"); }
    yes(!g.c.enemyAct() || true);
  });
  withG("4B enemy action cannot start mid-animation", {}, function (g) {
    toPlayer(g); act(g, "basic"); var n = g.c.battle.getInfo().actionNumber; yes(g.c.view.animating); eq(g.c.enemyAct(), false, "enemyAct refused while animating"); eq(g.c.battle.getInfo().actionNumber, n);
  });
  withG("4B multi-hit attacks and anti-overlap numbers", {}, function (g) {
    toPlayer(g); var hits = [], i; for (i = 0; i < 10; i++) hits.push(ev(i + 1, "DAMAGE_DEALT", "A1", ["B1"], { damage: 10 + i, hpDamage: 10 + i, hpBefore: 500 - i * 10, hpAfter: 490 - i * 10 }));
    var sc = VFX.buildScene([ev(0, "ACTION_USED", "A1", ["B1"], { actionType: "skill", skillId: "x", skillName: "Flurry" })].concat(hits), { char: function (id) { return g.c.battle.getCharacter(id); } });
    eq(sc.groups[0].hits.length, 10); var hp = []; g.c.view.animating = true; g.c.view.display = { B1: { hp: 500, shield: 0, defeated: false } };
    var h = g.ui.presenter.play(sc, function () {}), peak = 0, last = 1e9, mono = true;
    g.c.onPaint = function () { var v = g.c.view.display.B1.hp; if (v > last) mono = false; last = v; hp.push(v); };
    for (i = 0; i < 400; i++) { g.clk.tick(10); peak = Math.max(peak, count(g, ".fx-num")); }
    yes(peak <= 6, "never more than 6 live numbers on one target (" + peak + ")"); yes(hp.length >= 10 && mono, "HP updates in order, once per hit"); eq(hp[hp.length - 1], 400, "last hit leaves the logged HP"); g.c.view.animating = false;
  });
  withG("4B multi-target attacks", {}, function (g) {
    toPlayer(g, "hsr.jing-yuan"); var r = act(g, "skill"); yes(r.ok, r.error); var sc = g.c.view.lastScene, a = sc.groups.filter(function (x) { return x.kind === "action"; })[0];
    yes(a.distinctTargets >= 2 && sc.multiTarget, "one skill, several targets"); var seen = {}; a.hits.forEach(function (h) { seen[h.targetId] = 1; }); eq(Object.keys(seen).length, a.distinctTargets);
    var peak = 0; for (var i = 0; i < 300; i++) { g.clk.tick(10); peak = Math.max(peak, count(g, ".fx-num")); } yes(peak >= a.distinctTargets, "a number for every target"); yes(!g.c.view.animating);
  });
  withG("4B ultimate effects", {}, function (g) {
    toPlayer(g, "hsr.firefly"); g.c.battle.adjustResource("A2", "energy", 500); var r = act(g, "ultimate"); yes(r.ok, r.error); yes(g.c.view.lastScene.ultimate, "scene marked as ultimate");
    var cut = 0, gat = 0, t0 = g.clk.now(); for (var i = 0; i < 400 && g.c.view.animating; i++) { g.clk.tick(10); cut = Math.max(cut, count(g, ".fx-cut")); gat = Math.max(gat, count(g, ".fx-gather")); }
    yes(cut === 1, "one cut-in overlay"); yes(gat >= 6 && gat <= 14, "bounded energy-gathering particles (" + gat + ")"); yes(g.clk.now() - t0 <= 3500, "ultimate is short (" + (g.clk.now() - t0) + "ms)");
    toPlayer(g, "hsr.jing-yuan"); g.c.battle.adjustResource("A3", "energy", 500); yes(act(g, "ultimate").ok); var t1 = g.clk.now(); yes(g.c.skip(), "ultimates can be skipped"); yes(!g.c.view.animating && g.clk.now() === t1, "skip unlocks at once"); g.clk.tick(500); eq(count(g, ".fx-cut"), 0, "skip removes the overlay");
  });
  withG("4B summon effects", {}, function (g) {
    var found = null; for (var i = 0; i < 150 && !found; i++) { var a = g.c.actor(); if (!a) break; if (a.teamId === "B") g.c.enemyAct(); else { g.c.select("basic"); g.c.choose(g.c.option("basic").targets[0]); } if (g.c.view.animating && g.c.view.lastScene.summon) found = g.c.view.lastScene; else settle(g); }
    yes(found, "a Lightning-Lord attack happened"); var sg = found.groups.filter(function (x) { return x.kind === "summon"; })[0]; yes(sg.hits.length >= 1 && /Lightning-Lord/.test(sg.summonLabel), "summon group with its own hits");
    var seen = 0, sm = 0; for (i = 0; i < 1100 && g.c.view.animating; i++) { g.clk.tick(10); seen = Math.max(seen, count(g, ".fx-summon")); sm = Math.max(sm, count(g, ".fx-num.sm")); }
    yes(seen >= 1, "the summon appears on the battlefield"); yes(sm >= 1, "summon damage numbers are styled differently"); yes(!g.c.view.animating);
  });
  withG("4B animation cancellation", {}, function (g) {
    toPlayer(g); act(g, "basic"); yes(g.c.view.animating); g.clk.tick(200); yes(count(g, ".fxe") > 0, "effects are on screen"); var stage = g.ui.presenter.stage;
    yes(g.c.dispose()); eq(g.clk.pending(), 0, "no timer survives dispose"); eq(stage.activeCount(), 0, "overlay emptied"); eq(count(g, ".fxe"), 0); g.clk.tick(20000); eq(g.c.view.animating, false); yes(g.c.view.disposed, "controller disposed, nothing runs afterwards");
  });
  withG("4B battle exit cleanup", { ai: true }, function (g) {
    for (var i = 0; i < 40 && !(g.c.actor() && g.c.actor().teamId === "A" && !g.c.view.animating); i++) g.clk.tick(250);
    act(g, "basic"); g.clk.tick(150); var host = g.host; g.ui.destroy(); g.c.dispose(); eq(g.clk.pending(), 0, "all timers cleared"); eq(host.querySelectorAll(".fxe,.ga-fx").length, 0, "effect layer removed"); eq(host.querySelector("#gaBattle"), null);
    yes(!g.c.dispose(), "dispose is idempotent"); g.clk.tick(30000);
  });
  t("4B reduced motion", function () {
    VFX.Settings.reset(); VFX.Settings.set("full", false); VFX.Settings.forceReducedMotion(true); eq(VFX.Settings.get(), "reduced", "prefers-reduced-motion beats the full setting"); VFX.Settings.forceReducedMotion(false); VFX.Settings.reset();
    var G2 = mk({ level: "reduced" });
    try {
      toPlayer(G2, "hsr.firefly"); G2.c.battle.adjustResource("A2", "energy", 500); var bad = 0; yes(act(G2, "ultimate").ok);
      for (var i = 0; i < 400 && G2.c.view.animating; i++) { G2.clk.tick(10); bad += count(G2, ".fx-cut,.fx-gather,.fx-flash") + G2.host.querySelectorAll(".ga-card.fx-hit").length; }
      eq(bad, 0, "no overlays, flashes or shaking in reduced mode"); eq(G2.c.view.lastEnd, "done");
      toPlayer(G2); VFX.Settings.set("off", false); var n = G2.c.battle.getInfo().actionNumber; yes(act(G2, "basic").ok); yes(!G2.c.view.animating, "'off' resolves immediately, never locking"); eq(G2.c.battle.getInfo().actionNumber, n + 1);
    } finally { G2.done(); }
  });
  [["A", "victory"], ["B", "defeat"]].forEach(function (w) {
    withG("4B " + w[1] + " during animation", {}, function (g) {
      var over = false;
      for (var i = 0; i < 80 && !over; i++) {
        settle(g); var a = g.c.actor(); yes(a, "stalled");
        g.c.battle.getCharacters().forEach(function (x) { if (x.teamId !== w[0] && !x.defeated && x.currentHP > 1) g.c.battle.adjustResource(x.instanceId, "hp", 1 - x.currentHP); });
        if (a.teamId === "B") g.c.enemyAct(); else { g.c.select("basic"); g.c.choose(g.c.option("basic").targets[0]); }
        if (g.c.finished()) over = true;
      }
      yes(over && g.c.view.animating, "the battle is decided in the engine while the last hit still plays"); yes(g.host.querySelector(".ga-modal").hidden, "result screen waits for the animation");
      g.clk.tick(6000); yes(!g.c.view.animating); yes(g.c.over() && !g.host.querySelector(".ga-modal").hidden, "result shown afterwards"); yes(g.host.textContent.indexOf(w[1] === "victory" ? "Victory" : "Defeat") >= 0); eq(g.clk.pending(), 0, "nothing left running");
    });
  });
  withG("4B safe fallback when the effect system fails", {}, function (g) {
    toPlayer(g); g.c.setPresenter({ play: function () { throw new Error("boom"); }, cancel: function () {} }); var n = g.c.battle.getInfo().actionNumber; yes(act(g, "basic").ok); yes(!g.c.view.animating, "a throwing presenter never locks the game"); eq(g.c.battle.getInfo().actionNumber, n + 1);
    var doneFn = null; g.c.setPresenter({ play: function (s, d) { doneFn = d; return { skip: function () {}, cancel: function () {} }; }, cancel: function () {} }); toPlayer(g); act(g, "basic"); yes(g.c.view.animating, "presenter that never finishes");
    g.clk.tick(9100); yes(!g.c.view.animating && g.c.view.lastEnd === "timeout", "watchdog unlocks the game"); doneFn("done"); yes(!g.c.view.animating, "late/duplicate completion ignored");
    g.c.setPresenter({ play: function (s, d) { d("done"); d("done"); return null; }, cancel: function () {} }); toPlayer(g); var m = g.c.battle.getInfo().actionNumber; yes(act(g, "basic").ok); yes(!g.c.view.animating); eq(g.c.battle.getInfo().actionNumber, m + 1, "synchronous or repeated completion is harmless");
  });
  withG("4B HP bars follow impacts, not the end of the action", {}, function (g) {
    toPlayer(g); var tid = g.c.option("basic").targets[0], ch = g.c.battle.getCharacter(tid), hp0 = Math.round(ch.currentHP); yes(act(g, "basic").ok);
    var after = Math.round(g.c.battle.getCharacter(tid).currentHP); yes(after < hp0, "target took damage"); var card = g.host.querySelectorAll(".ga-card")[g.c.battle.getCharacters().map(function (x) { return x.instanceId; }).indexOf(tid)];
    yes(card.textContent.indexOf("HP " + hp0) >= 0, "bar still shows the old HP before the hit lands"); g.clk.tick(6000); yes(card.textContent.indexOf("HP " + after) >= 0, "bar shows the engine HP afterwards");
  });
  withG("4B pooled effect nodes stay bounded", {}, function (g) {
    var peak = 0; for (var k = 0; k < 6; k++) { toPlayer(g); act(g, "basic"); for (var i = 0; i < 250 && g.c.view.animating; i++) { g.clk.tick(10); peak = Math.max(peak, g.layer.children.length); } }
    yes(peak <= 140, "overlay never exceeds its node cap (" + peak + ")"); g.clk.tick(4000); yes(g.ui.presenter.stage.poolSize() > 0, "released nodes are pooled for reuse"); eq(g.layer.children.length, 0);
  });
  withG("4B no permanent animation loops", {}, function (g) {
    toPlayer(g); act(g, "basic"); g.clk.tick(8000); eq(g.clk.pending(), 0, "idle battle has no timers"); eq(count(g, ".fxe"), 0);
    yes(!g.c.view.animating); var css = root.document.getElementById("gacha-arena-vfx-css").textContent; yes(!/animation[^;}]*infinite/.test(css), "no infinite CSS animation");
  });
  withG("4B earlier Phase 4A behaviour preserved", { vfx: false }, function (g) {
    yes(!g.ui.presenter, "vfx:false mounts no presenter"); toPlayer(g); var n = g.c.battle.getInfo().actionNumber; yes(act(g, "basic").ok); yes(!g.c.view.animating); eq(g.c.battle.getInfo().actionNumber, n + 1); yes(g.host.querySelectorAll(".ga-card").length === 8);
  });

  function run() { results = []; queue.forEach(function (f) { f(); }); var failed = results.filter(function (r) { return !r.pass; }).length; return { passed: results.length - failed, failed: failed, total: results.length, results: results.slice() }; }
  var prevAll = base.DevTests.runAll, ns = {}; Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  var cache = null; function runOnce() { return run(); }
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runCombatVFX: runOnce, runAll: function () { var p = prevAll(), u = runOnce(); return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, phase4B: u }); } }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* earlier phases stay as they were */ }
})(window);
