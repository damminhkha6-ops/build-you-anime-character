
/* GachaArena.DevTests.runPhase8C(): offline, fresh local battles only. */
(function (root) {
  "use strict";
  var ns = root.GachaArena; if (!ns || !ns.DevTests) return;
  var base = ns.DevTests, K = "hsr.aventurine";
  function run() {
    var UI = ns.BattleUI || ns.UI, out = [], J = "wuwa.jinhsi";
    function eq(a, b, m) { if (a !== b) throw new Error((m || "") + " expected " + b + ", got " + a); }
    function t(name, fn) { try { fn(); out.push({ name: name, pass: true }); } catch (e) { out.push({ name: name, pass: false, error: String(e.message || e) }); } finally { UI.close(); } }
    function open(o) {
      o = o || {}; var c = UI.open({ local: !o.ai, encounter: o.ai ? { playerTeam: [J, "hsr.firefly"], enemyTeam: [K, "hsr.acheron"] } : null, vfx: false, seed: o.seed || 7, teams: o.teams || { A: [K, "hsr.acheron"], B: [o.foe || J, "hsr.firefly"] } });
      c.dev.battle.getCharacters().forEach(function (x) { c.dev.battle.setCurrentStat(x.instanceId, "critRate", 0); }); return c;
    }
    function all(c) { return c.dev.battle.getCharacters(); }
    function id(c, ch) { return all(c).filter(function (x) { return x.characterId === ch; })[0].instanceId; }
    function G(c, i) { return c.dev.battle.getCharacter(i); }
    function set(c, i, k, v) { c.dev.battle.setResource(i, k, v); }
    function heal(c) { all(c).forEach(function (x) { if (x.alive) set(c, x.instanceId, "hp", x.maxHP); }); }
    function fx(c, i, k) { return G(c, i).statusEffects.filter(function (e) { return e.effectId === k; })[0]; }
    function pool(c, i) { var e = fx(c, i, "av_wager"); return e ? e.metadata.pool : 0; }
    function bet(c, i) { var e = fx(c, i, "av_bet"); return e ? e.stackCount : 0; }
    function act(c, type, target) { c.confirmHandover(); var op = c.option(type); if (op.reason || !c.select(type) || !c.choose(target || op.targets[0]).ok) throw new Error("cannot " + type + " " + (op.reason || "")); }
    function turnOf(c, i) { for (var n = 0; n < 60; n++) { c.confirmHandover(); heal(c); if (c.actor().instanceId === i) return; act(c, "basic"); } throw new Error("no turn"); }
    function followHits(c, from) { return c.dev.battle.getLog().slice(from).filter(function (l) { return l.data && l.data.label === "follow-up"; }); }
    function prime(c, a, n) { c.dev.engine.applyEffect({ targetId: a, sourceId: a, kind: "healing_received", amount: 0.001, effectId: "av_bet", duration: "permanent", stackBehavior: "stack", maxStacks: 10 }); c.dev.battle.updateEffect(fx(c, a, "av_bet").effectInstanceId, { stackCount: n }); }
    t("Basic: exact DEF damage, +1 SP, +20 Energy", function () { [[160, 100], [320, 200]].forEach(function (v) { var c = open(), a = id(c, K), f = id(c, J); turnOf(c, a); c.dev.battle.setCurrentStat(a, "def", v[0]); c.dev.battle.setCurrentStat(f, "def", 60); set(c, a, "sp", 1); set(c, a, "energy", 0); var hp = G(c, f).currentHP; act(c, "basic", f); eq(hp - G(c, f).currentHP, v[1], "damage"); eq(G(c, a).currentSP, 2, "sp"); eq(G(c, a).currentEnergy, 20, "energy"); UI.close(); }); });
    t("Technique once; Skill cost, amount and cap beside other shields", function () { var c = open(), a = id(c, K), m = id(c, "hsr.acheron"); eq(G(c, m).shield, 80); eq(pool(c, m), 80); turnOf(c, a); set(c, m, "shield", pool(c, m) + 500); var own = pool(c, m); set(c, a, "sp", 3); set(c, a, "energy", 0); act(c, "skill"); eq(G(c, a).currentSP, 2); eq(G(c, a).currentEnergy, 30); eq(pool(c, m), Math.min(320, own + 136)); eq(G(c, m).shield, 500 + pool(c, m));
      turnOf(c, a); set(c, a, "sp", 3); act(c, "skill"); eq(pool(c, m), 320, "cap"); eq(G(c, m).shield, 820); eq(c.dev.engine.getTriggers().filter(function (h) { return /av_technique/.test(h.id); })[0].fired, 1, "technique"); });
    t("Absorb, overflow and removal of only the unused Wager", function () { var c = open(), m = id(c, "hsr.acheron"), hp = G(c, m).currentHP; set(c, m, "shield", 580); c.dev.engine.dealDamage({ targetId: m, amount: 30 }); eq(pool(c, m), 50); eq(G(c, m).shield, 550); var e = fx(c, m, "av_wager").effectInstanceId; c.dev.engine.removeEffect(e); eq(G(c, m).shield, 500); c.dev.engine.removeEffect(e); eq(G(c, m).shield, 500, "repeat"); c.dev.engine.dealDamage({ targetId: m, amount: 510 }); eq(G(c, m).shield, 0); eq(G(c, m).currentHP, hp - 10); });
    t("Natural expiry keeps other shields", function () { var c = open(), m = id(c, "hsr.acheron"); set(c, m, "shield", 580); var from = c.dev.battle.getLog().length; for (var i = 0; i < 60 && fx(c, m, "av_wager"); i++) { c.confirmHandover(); heal(c); if (c.actor().characterId === K) set(c, c.actor().instanceId, "sp", 0); act(c, "basic"); }
      eq(!!fx(c, m, "av_wager"), false, "expired"); var taken = c.dev.battle.getLog().slice(from).reduce(function (n, l) { return n + (l.eventType === "SHIELD_ABSORBED" && l.targetInstanceIds[0] === m ? l.data.absorbed : 0); }, 0); eq(G(c, m).shield, 500 - Math.max(0, taken - 80)); });
    t("Ultimate: exact damage, vulnerability, 3 Blind Bet, Energy", function () { var c = open(), a = id(c, K), f = id(c, J); turnOf(c, a); c.dev.battle.setCurrentStat(f, "def", 60); set(c, a, "energy", 110); var hp = G(c, f).currentHP, n = bet(c, a); act(c, "ultimate", f); eq(hp - G(c, f).currentHP, 207); eq(bet(c, a), n + 3); eq(fx(c, f, "av_vuln").value.amount, 15); eq(G(c, a).currentEnergy, 5); });
    t("Threshold: 5 hits of 25, stacks spent, no recursion, no resources", function () { var c = open(), a = id(c, K), f = id(c, J); turnOf(c, f); all(c).forEach(function (x) { if (x.teamId === "B") c.dev.battle.setCurrentStat(x.instanceId, "def", 60); }); prime(c, a, 6); set(c, a, "shield", 2000); var from = c.dev.battle.getLog().length, sp = G(c, a).currentSP; act(c, "basic", a); var h = followHits(c, from); eq(h.length, 5, "hits"); h.forEach(function (l) { eq(l.data.damage, 25); }); eq(bet(c, a), 0); eq(G(c, a).currentSP, sp); });
    t("AoE gives one stack; Kafka DoT uses shields without stacks", function () { var c = open({ foe: "hsr.kafka" }), a = id(c, K), k = id(c, "hsr.kafka"); turnOf(c, k); all(c).forEach(function (x) { if (x.teamId === "A") set(c, x.instanceId, "shield", 2000); }); set(c, k, "energy", 120); var n = bet(c, a); act(c, "ultimate"); eq(bet(c, a), n + 1); var from = c.dev.battle.getLog().length; n = bet(c, a); c.confirmHandover(); eq(c.dev.battle.getLog().slice(0, from).some(function (l) { return l.data && l.data.effectId === "kafka_shock"; }), true, "shock ticked"); eq(bet(c, a), n); });
    t("Defeated Aventurine gets no stacks or follow-up", function () { var c = open(), a = id(c, K), f = id(c, J); turnOf(c, f); prime(c, a, 6); c.dev.engine.dealDamage({ targetId: a, amount: 99999 }); var from = c.dev.battle.getLog().length; act(c, "basic"); eq(followHits(c, from).length, 0); eq(bet(c, a), 0); });
    t("AI: Skill when needed, Ultimate first, else Basic", function () { [["skill", 0, 0], ["ultimate", 110, 0], ["basic", 0, 300]].forEach(function (v) { var c = open({ ai: true }), a = id(c, K), i = 0; while (c.actor().instanceId !== a && i++ < 40) { heal(c); if (c.actor().teamId === "B") c.enemyAct(); else act(c, "basic"); }
        set(c, a, "sp", 3); set(c, a, "energy", v[1]); all(c).forEach(function (x) { if (x.teamId === "B") set(c, x.instanceId, "shield", v[2]); }); eq(c.enemyAct(), true); eq(c.dev.battle.getLog({ eventType: "ACTION_USED" }).pop().data.actionType, v[0]); UI.close(); }); });
    t("Offline battles finish without trigger errors", function () { [1, 2, 3].forEach(function (s) { var c = open({ seed: s, foe: "hsr.kafka" }); for (var i = 0; i < 800 && !c.finished(); i++) { c.confirmHandover(); act(c, ["ultimate", "skill", "basic"].filter(function (x) { return !c.option(x).reason; })[0]); all(c).forEach(function (x) { eq(x.shield >= 0 && x.shield <= 320, true, "shield range"); }); } eq(c.finished(), true, "finished"); eq(c.dev.battle.getLog({ eventType: "TRIGGER_ERROR" }).length, 0); UI.close(); }); });
    t("Descriptions match values", function () { var x = ns.SkillInfo.describe(K).abilities.map(function (a) { return a.text; }).join(" "); ["100% DEF", "250% DEF + 150", "180% DEF", "+15%", "25% DEF", "capped at 500% DEF", "shields all living allies for 50% DEF"].forEach(function (v) { eq(x.indexOf(v) >= 0, true, v); }); });
    return { total: out.length, passed: out.filter(function (r) { return r.pass; }).length, failed: out.filter(function (r) { return !r.pass; }), results: out };
  }
  root.GachaArena = Object.freeze(Object.assign({}, ns, { DevTests: Object.freeze(Object.assign({}, base, { runPhase8C: run })) }));
})(window);
