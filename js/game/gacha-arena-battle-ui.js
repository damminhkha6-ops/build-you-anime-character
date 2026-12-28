
/* PHASE 4A — GachaArena.BattleUI. Reads BattleState, acts only through BattleEngine; no combat rules live here. */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CombatSimulator || base.BattleUI) return;
  var IDS = ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"], TYPES = ["basic", "skill", "ultimate"];
  var LABEL = { basic: "Basic Attack", skill: "Skill", ultimate: "Ultimate" };
  function err(r) { return (r && (r.error || (r.errors && r.errors[0] && r.errors[0].message))) || "Action failed"; }

  /* ---- engine adapter + battle UI state ---- */
  function createController(o) {
    o = o || {};
    var db = o.characterDB || base.CharacterDB;
    var local = !!o.local, enc = o.encounter || null, rules = (enc && enc.rules) || {};
    function team(id, name, ids, sp) { return { teamId: id, teamName: name, characters: (ids || IDS).map(function (c, i) { var spec = { characterId: c, instanceId: id + (i + 1) }; if (sp != null) spec.startSP = sp; return spec; }) }; }
    var made = base.BattleState.create({ mode: enc || local ? "team_battle" : "test", characterDB: db, teams: [team("A", o.names ? o.names.A : local ? "Player 1" : "Your team", local ? o.teams.A : enc && enc.playerTeam, rules.playerStartSP), team("B", o.names ? o.names.B : local ? "Player 2" : "Enemy team", local ? o.teams.B : enc && enc.enemyTeam, rules.enemyStartSP)], logLimit: 500 });
    if (!made.ok) throw new Error(err(made));
    var battle = made.battle;
    /* Encounter modifiers change only this battle's enemy instances, before the engine attaches. */
    var mods = (enc && enc.enemyModifiers) || {};
    battle.getCharacters().forEach(function (ch) {
      if (ch.teamId !== "B") return;
      function must(r) { if (!r.ok) throw new Error(err(r)); }
      if (mods.hp) { var hp = Math.round(ch.maxHP * mods.hp); must(battle.setResourceMax(ch.instanceId, "hp", hp)); must(battle.setResource(ch.instanceId, "hp", hp)); }
      ["atk", "def"].forEach(function (k) { if (mods[k]) must(battle.setCurrentStat(ch.instanceId, k, Math.round(ch.currentStats[k] * mods[k]))); });
    });
    if (o.boost) o.boost(battle);
    var at = base.CharacterSkills.attachEngine(battle, { rng: base.BattleEngine.createSeededRng(o.seed == null ? Date.now() : o.seed).rng, resourceRules: "standard" }, { characterDB: db });
    if (!at.ok) throw new Error(err(at));
    var engine = at.engine, session = at.session, timer = 0, guard = 0, busy = false, token = 0, handle = null, presenter = null, held = false;
    var clk = o.clock || { set: function (f, ms) { return setTimeout(f, ms); }, clear: function (id) { clearTimeout(id); } };
    /* Phase 4B: view.animating = a combat presentation is running (input locked, AI waiting); view.display = per-character HP/shield/defeated shown while it runs */
    var view = { turn: null, selected: null, message: "", disposed: false, animating: false, display: null };
    var c = { ranked: !!o.ranked, online: o.online || null, names: o.names || null, encounter: enc, battle: battle, db: db, view: view, onChange: null, onPaint: null, clock: clk, vfx: o.vfx !== false, fxSeq: 0 };
    /* Phase 5B: optional result hook. The provider runs at most once per battle (its answer is cached), so repeated renders can never settle twice. */
    c.resultView = typeof o.resultView === "function" ? function () {
      if (c._rv === undefined) { c._rv = null; try { c._rv = o.resultView(c) || null; } catch (e) { c._rv = null; } }
      return c._rv;
    } : null;
    function changed() { if (c.onChange) c.onChange(); }
    /* Phase 5C: in local PvP both teams are human. "seat" is the team whose player confirmed the device; handover is derived, so it needs no timers. */
    c.local = local; c.seat = o.side || null; c.uids = o.uids || null;
    c.can = function (a) { return !!a && a.teamId === (local ? c.seat : "A"); };
    c.handover = function () { if (o.side || !local || view.disposed || view.animating || c.finished()) return null; var a = c.actor(); return a && a.teamId !== c.seat ? a.teamId : null; };
    c.confirmHandover = function () { var t = c.handover(); if (!t) return false; c.seat = t; view.message = ""; changed(); return true; };
    c.finished = function () { return !view.disposed && (c.timeUp || battle.getInfo().status === "finished"); };
    /* Optional per-character action limit (weekly boss). Every turn a player character gets counts, extra turns included. */
    c.limit = o.limit || 0; c.used = {}; c.timeUp = false;
    function spent() { return battle.getCharacters().every(function (x) { return x.teamId !== "A" || x.defeated || !/^A[1-4]$/.test(x.instanceId) || (c.used[x.instanceId] || 0) >= c.limit; }); }
    c.actor = function () { if (view.disposed) return null; var id = battle.getInfo().currentActorId; return id ? battle.getCharacter(id) : null; };
    function advance() {
      view.selected = null; view.turn = null;
      for (var i = 0; i < 100 && !c.finished(); i++) {
        if (c.limit && spent()) { c.timeUp = true; break; }
        var s = engine.startTurn();
        if (!s.ok) { view.message = err(s); break; }
        if (s.battleFinished) break;
        if (s.defeatedAtTurnStart) continue;
        if (c.limit && /^A[1-4]$/.test(s.actorId)) {
          if ((c.used[s.actorId] || 0) >= c.limit) { battle.setMeta(s.actorId, { outOfActions: true }); var w = engine.skipTurn(); if (!w.ok) { view.message = err(w); break; } continue; }
          c.used[s.actorId] = (c.used[s.actorId] || 0) + 1;
        }
        if (s.mustSkip) { var k = engine.skipTurn(); if (!k.ok) { view.message = err(k); break; } continue; }
        view.turn = s; if (s.extraTurn && battle.getCharacter(s.actorId).metadata.jhExtra) view.message = "⚡ Extra Action! " + battle.getCharacter(s.actorId).characterName + ": choose Basic Attack or Skill."; break;
      }
    }
    /* The enemy only acts after the current presentation is over (settle() is the single place that schedules the AI). */
    function settle() {
      clk.clear(timer); timer = 0; if (view.disposed || view.animating || held) return;
      var a = c.actor();
      if (a && a.teamId === "B" && !local && o.ai !== false) timer = clk.set(c.enemyAct, o.delay == null ? 700 : o.delay);
      else if (a && a.teamId === "A" && c.auto && !c.finished()) timer = clk.set(c.autoTurn, o.delay == null ? 700 : o.delay);
    }
    function snapshot() { var m = {}; battle.getCharacters().forEach(function (ch) { m[ch.instanceId] = { hp: ch.currentHP, shield: ch.shield || 0, defeated: !!ch.defeated }; }); return m; }
    function logTail() { var l = battle.getLog(); return l.length ? l[l.length - 1].sequenceNumber : 0; }
    function newEvents() { var out = battle.getLog({ sinceSequence: c.fxSeq }).filter(function (x) { return x.sequenceNumber > c.fxSeq; }); if (out.length) c.fxSeq = out[out.length - 1].sequenceNumber; return out; }
    function finishPresentation(my, why) {
      if (my !== token || !view.animating) return false;            /* stale or duplicate completion: ignored */
      clk.clear(guard); guard = 0; handle = null; view.animating = false; view.display = null; view.lastEnd = why || "done";
      changed(); settle(); return true;
    }
    /* Furina: run her canvas VFX first, start the normal presenter (HP, numbers) at her impact frame, unlock when both are done. */
    function sparklePlay(scene, my) {
      var g = (scene.groups || []).filter(function (x) { return x.kind === "action" && /^sparkle\.(skill|ult)$/.test(String(x.skillId)); })[0];
      if (!g || !c.sparkleStage) return null;
      var fx = null; try { fx = c.sparkleStage(g); } catch (e) { fx = null; }
      if (!fx) return null;
      var sub = null, t1, t2;
      t1 = clk.set(function () { if (my !== token || !view.animating) return; view.display = {}; changed(); }, fx.hit);   /* buff becomes visible on impact */
      t2 = clk.set(function () {
        if (my !== token || !view.animating) return; fx.stop();
        var rest = scene.groups.filter(function (x) { return x !== g && (x.kind === "action" || x.kind === "summon"); });
        if (!rest.length) return finishPresentation(my, "done");
        try { sub = presenter.play(Object.assign({}, scene, { groups: rest }), function (why) { finishPresentation(my, why); }); } catch (e) { finishPresentation(my, "error"); }
      }, fx.dur);
      function quit(how) { clk.clear(t1); clk.clear(t2); fx.stop(); if (sub && sub[how]) sub[how](); else if (how === "skip") finishPresentation(my, "skipped"); }
      return { skip: function () { quit("skip"); }, cancel: function () { quit("cancel"); } };
    }

    function furinaPlay(scene, my) {
      var g = (scene.groups || []).filter(function (x) { return x.kind === "action" && /^furina\./.test(String(x.skillId)); })[0];
      if (!g || !c.furinaStage || !root.GA_FurinaVFX) return null;
      var me = battle.getCharacter(g.actorId), foes = battle.getCharacters().filter(function (x) { return me && x.teamId !== me.teamId && !(view.display[x.instanceId] || {}).defeated; }).map(function (x) { return x.instanceId; });
      var aim = g.skillId === "furina.basic" && g.targetIds.length ? g.targetIds : foes, fu = null;
      try { fu = c.furinaStage({ skillId: g.skillId, actorId: g.actorId, team: me && me.teamId, targets: aim }); } catch (e) { fu = null; }
      if (!fu) return null;
      var h = null, shown = false, timed = false, t1, t2;
      function end() { if (shown && timed) { fu.stop(); finishPresentation(my, "done"); } }
      function quit(how) { clk.clear(t1); clk.clear(t2); fu.stop(); if (h && h[how]) h[how](); }
      t1 = clk.set(function () { if (my !== token || !view.animating) return; try { h = presenter.play(Object.assign({}, scene, { ultimate: false, groups: scene.groups.map(function (x) { return x.category === "ultimate" ? Object.assign({}, x, { category: "skill" }) : x; }) }), function () { shown = true; end(); }); } catch (e) { shown = true; end(); } }, fu.hit);
      t2 = clk.set(function () { timed = true; end(); }, fu.dur);
      return { skip: function () { quit("skip"); }, cancel: function () { quit("cancel"); } };
    }
    /* Megumi: VFX chạy trước, HP/số sát thương hiện đúng khung va chạm. Chỉ đọc log, không đổi cơ chế. */
  function megumiPlay(scene, evs, my) {
    if (!c.megumiStage) return null;
    var act = evs.filter(function (x) { return x.eventType === "ACTION_USED" && /^(megumi\.(basic|skill|serpent|elephant|mahoraga|ult|chimera)|maho\.(basic|skill|ult))/.test(String((x.data || {}).skillId)); })[0], jobs = [];
    function uniq(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }
    if (act) {
      var kind = act.data.skillId.split(".")[1], me = act.sourceInstanceId;
      var tg = uniq([].concat.apply([], evs.filter(function (x) { return x.eventType === "DAMAGE_DEALT" && x.sourceInstanceId === me && !(x.data || {}).dot; }).map(function (x) { return x.targetInstanceIds; })));
      if (kind === "mahoraga") kind = "maho"; if (kind === "serpent") kind = "basic"; if (kind === "elephant") kind = "ult";
          if (act.data.skillId === "maho.basic") kind = "strike"; if (act.data.skillId === "maho.skill") kind = "quake"; if (act.data.skillId === "maho.ult") kind = "slash";
      jobs.push({ kind: kind, skill: act.data.skillId, actor: me, targets: tg.length ? tg : act.targetInstanceIds });
    }
    var shocked = uniq(evs.filter(function (x) { return x.eventType === "DAMAGE_DEALT" && x.data && x.data.dot && x.data.effectId === "mg_shock"; }).map(function (x) { return x.targetInstanceIds[0]; }));
    if (shocked.length) jobs.push({ kind: "shock", targets: shocked });
    var adapted = uniq(evs.filter(function (x) { return x.eventType === "MAHO_ADAPT"; }).map(function (x) { return x.targetInstanceIds[0]; }));
        if (adapted.length) jobs.push({ kind: "adapt", targets: adapted });
        var dodges = evs.filter(function (x) { return x.eventType === "MG_DODGE"; });
    if (!jobs.length && !dodges.length) return null;
    var live = [], waits = [], h = null, shown = false, timed = false, impact = 0, dur = 0;
    function start(j) { var f = null; try { f = c.megumiStage(j); } catch (e) { f = null; } if (f) live.push(f); return f; }
    jobs.forEach(function (j) { var f = start(j); if (f) { impact = Math.max(impact, f.impact); dur = Math.max(dur, f.dur); } });
    if (!live.length && !dodges.length) return null;
    function end() { if (shown && timed) finishPresentation(my, "done"); }
    function quit(how) { waits.forEach(clk.clear); live.forEach(function (f) { f.stop(); }); if (h && h[how]) h[how](); else if (how === "skip") finishPresentation(my, "skip"); }
    waits.push(clk.set(function () {
      if (my !== token || !view.animating) return;
      dodges.forEach(function (x) { start({ kind: "dodge", actor: x.sourceInstanceId, targets: x.targetInstanceIds }); });
      var sc = Object.assign({}, scene, { ultimate: false, groups: scene.groups.map(function (g) { return g.category === "ultimate" && /^(megumi\.|maho\.ult)/.test(String(g.skillId)) ? Object.assign({}, g, { category: "skill" }) : g; }) });
      try { h = presenter.play(sc, function () { shown = true; end(); }); } catch (e) { finishPresentation(my, "error"); }
    }, impact));
    waits.push(clk.set(function () { timed = true; end(); }, Math.max(dur, impact + (dodges.length ? 1200 : 0))));
    return { skip: function () { quit("skip"); }, cancel: function () { quit("cancel"); } };
  }
  /* Asmoday: VFX first, the normal presenter (HP, numbers) starts at her impact frame. Visual only. */
  function asmodayPlay(scene, my) {
    var g = (scene.groups || []).filter(function (x) { return x.kind === "action" && /^asmoday\./.test(String(x.skillId)); })[0];
    if (!g || !root.AsmodayVFX) return null;
    var fx = null; try { fx = root.AsmodayVFX.play(g.skillId === "asmoday.ult" ? "ult" : g.skillId.split(".")[1], g.actorId, g.targetIds); } catch (e) { fx = null; }
    if (!fx) return null;
    var h = null, shown = false, timed = false, t1, t2;
    function end() { if (shown && timed) finishPresentation(my, "done"); }
    function quit(how) { clk.clear(t1); clk.clear(t2); fx.stop(); if (h && h[how]) h[how](); else if (how === "skip") finishPresentation(my, "skipped"); }
    t1 = clk.set(function () { if (my !== token || !view.animating) return; try { h = presenter.play(Object.assign({}, scene, { ultimate: false, groups: scene.groups.map(function (x) { return x.category === "ultimate" ? Object.assign({}, x, { category: "skill" }) : x; }) }), function () { shown = true; end(); }); } catch (e) { finishPresentation(my, "error"); } }, fx.impact);
    t2 = clk.set(function () { timed = true; end(); }, fx.dur);
    return { skip: function () { quit("skip"); }, cancel: function () { quit("cancel"); } };
  }
  function present(before) {
    var scene = null, evs = [];
    if (presenter && base.CombatVFX) {
        evs = newEvents();
        if (evs.length) { try { scene = base.CombatVFX.buildScene(evs, { char: function (id) { return id ? battle.getCharacter(id) : null; } }); } catch (e) { scene = null; } }
      }
      if (!scene || scene.empty) { settle(); return; }               /* nothing to show (or the effect system failed): the engine state is simply shown */
      if (window.gaTyFx && base.CombatVFX.Settings.get() !== "off" && scene.groups.some(function (g) { return g.skillId === "tingyun.ult"; })) scene = Object.assign({}, scene, { ultimate: false, groups: scene.groups.map(function (g) { return g.skillId === "tingyun.ult" ? Object.assign({}, g, { category: "skill" }) : g; }) });
      if (window.gaSuFx && base.CombatVFX.Settings.get() !== "off" && scene.groups.some(function (g) { return g.skillId === "sunday.ult"; })) scene = Object.assign({}, scene, { ultimate: false, groups: scene.groups.map(function (g) { return g.skillId === "sunday.ult" ? Object.assign({}, g, { category: "skill" }) : g; }) });
      if (c.ownCinematic) scene.groups.forEach(function (g) { g.ownCine = g.kind === "action" && g.category === "ultimate" && c.ownCinematic(g); g.ownSkill = g.kind === "action" && /^(mavuika\.(skill|bike)|xilonen\.skill|hiyuki\.\w+|castorice\.\w+|lingsha\.\w+)$/.test(g.skillId) && c.ownCinematic(g); });
      var my = ++token; view.animating = true; view.display = before; view.lastScene = scene;
      clk.clear(guard); guard = clk.set(function () { finishPresentation(my, "timeout"); }, o.maxAnimation || 9000);   /* the game can never stay locked */
      var h = null;
      try { h = sparklePlay(scene, my) || furinaPlay(scene, my) || megumiPlay(scene, evs, my) || asmodayPlay(scene, my) || presenter.play(scene, function (why) { finishPresentation(my, why); }); } catch (e) { finishPresentation(my, "error"); return; }
      if (view.animating && my === token) handle = h;
    }
    c.option = function (type) {
      if (!globalThis.GA_TEST) return optionOf(type);
      globalThis.GA_T = true; try { return optionOf(type); } finally { globalThis.GA_T = false; }
    };
    function optionOf(type) {
      var a = c.actor(), r = { type: type, skill: null, targets: [], single: false, reason: null };
      if (!a || c.finished()) { r.reason = "No turn in progress"; return r; }
      var status = {}; (session.getAbilityStatus(a.instanceId).abilities || []).forEach(function (x) { status[x.skillId] = x; });
      var list = (db.get(a.characterId).skills || []).filter(function (s) { var sid = a.characterId === "genshin.mavuika" ? "mavuika.bike" : a.characterId === "wuwa.phoebe" ? "phoebe.switch" : "megumi.mahoraga"; if (globalThis.gaMgHidden(a, s.id)) return false; return type === "special" ? s.id === sid : s.type === type && s.id !== sid; });
      var s = list.filter(function (x) { return !status[x.id] || status[x.id].uniqueRequirementsMet; })[0];
      if (globalThis.GA_T) s = list.filter(function (x) { return x.id === view.testSkill; })[0] || list[0];
      if (!s) { r.reason = list[0] && status[list[0].id] ? status[list[0].id].reason : "Not available"; r.skill = list[0] || null; return r; }
      r.skill = s;
      var tt = s.targetType, cost = s.energyCost != null ? s.energyCost : type === "ultimate" ? a.ultimateEnergyCost : 0;
      var rs = view.turn && view.turn.restrictions;
      r.single = tt === "single_enemy" || tt === "single_ally" || tt === "dead_ally";
      r.targets = battle.getCharacters().filter(function (t) {
        var mine = t.teamId === a.teamId, live = t.alive && !t.defeated;
        if (tt === "dead_ally") return mine && !live;
        if (!live) return false;
        if (s.id === "aha.skill" && t.instanceId === a.instanceId) return false;
        return tt === "self" ? t.instanceId === a.instanceId : (tt === "single_enemy" || tt === "all_enemies") ? !mine : mine;
      }).map(function (t) { return t.instanceId; });
      if (rs && rs.blocked[type]) r.reason = "Blocked by " + rs.blockedBy[type];
      else if ((a.cooldowns[s.id] || 0) > 0) r.reason = (s.id === "maho.ult" ? "CD " : "Cooldown: ") + a.cooldowns[s.id];
      else if (a.currentSP < (s.spCost || 0)) r.reason = "Needs " + s.spCost + " SP";
      else if (cost > 0 && a.currentEnergy < cost) r.reason = "Needs " + cost + " Energy";
      else if (!r.targets.length) r.reason = "No valid target";
      if (a.metadata.jhExtra && type === "ultimate") r.reason = "Extra Action: Basic or Skill only";
       if (a.metadata.phSwitched && (type === "ultimate" || type === "special")) r.reason = type === "special" ? "Already switched this turn" : "Bonus action: Basic or Skill only";
      if (type === "special" && a.characterId === "wuwa.phoebe") {
        if (!a.metadata.phSwitched) r.reason = rs && rs.blocked.ultimate ? "Blocked by " + rs.blockedBy.ultimate : null;
      } else if (type === "special" && a.characterId !== "genshin.mavuika") {
        var miss = globalThis.gaMgMissing(a, battle.getCharacters());
      r.cost = globalThis.gaMgCost(a);
      if (rs && rs.blocked.ultimate) miss.unshift("Ultimate unlocked");
      r.reason = miss.length ? "Needs: " + miss.join(", ") : null;
      }
      if (!r.reason) r.reason = globalThis.gaSpxReason(a, s.id);
      if (s.id === "maho.ult" && !r.reason) { var st = a.metadata.maho; if (st.pts < 6) r.reason = "Adaptation " + st.pts + "/6"; }
      if (globalThis.GA_T) r.reason = r.targets.length ? null : "No valid target";
      return r;
    };
    /* Phase 7B: read-only availability of every ability of one battle character. */
    c.abilityInfo = function (id) {
      var ch = battle.getCharacter(id), out = {}, used = {}, a = c.actor(), mine = !!a && a.instanceId === id;
      if (!ch || view.disposed) return out;
      (session.getAbilityStatus(id).abilities || []).forEach(function (x) {
        var s = db.get(ch.characterId).skills.filter(function (k) { return k.id === x.skillId; })[0], w = [];
        if (!s) return;
        var rs = mine && view.turn && view.turn.restrictions;
        if (ch.defeated) w.push("Defeated");
        if (!x.uniqueRequirementsMet) w.push(x.reason);
        else if (s.id === "phoebe.switch") { if (ch.metadata.phSwitched) w.push("Already switched this turn"); }
        else if (s.id === "mavuika.bike") {}
        else if (used[x.type]) w.push("Replaced by " + used[x.type]); else used[x.type] = x.name;
        if (ch.metadata.phSwitched && s.id === "phoebe.ult") w.push("Bonus action: Basic or Skill only");
        if (ch.currentSP < (s.spCost || 0)) w.push("Needs " + s.spCost + " SP");
        if (s.energyCost > 0 && ch.currentEnergy < s.energyCost) w.push("Needs " + s.energyCost + " Energy");
        if (ch.cooldowns[s.id] > 0) w.push("Cooldown: " + ch.cooldowns[s.id]);
        if (rs && rs.blocked[x.type]) w.push("Blocked by " + rs.blockedBy[x.type]);
        if (!mine) w.push("Not this character’s turn");
        out[s.id] = w.join("; ");
      });
      return out;
    };
    c.select = function (type) {
      var a = c.actor(); if (!c.can(a) || busy || held || view.animating) return false;
      view.testSkill = null;
      var op = c.option(type);
      if (op.reason) { view.message = op.reason; view.selected = null; changed(); return false; }
      view.selected = type; view.message = ""; changed(); return true;
    };
    function perform(type, targetId) {
      var op = c.option(type);
      if (op.reason) return { ok: false, error: op.reason };
      if (op.targets.indexOf(targetId) < 0) return { ok: false, error: "Invalid target" };
      var act = { type: type }, a = c.actor(); if (type === "special" && a.characterId === "genshin.mavuika") { act.type = "skill"; act.skillId = "mavuika.bike"; } else if (type === "special") { act.type = "ultimate"; act.skillId = a.characterId === "wuwa.phoebe" ? "phoebe.switch" : "megumi.mahoraga"; } if (op.single) act.targetId = targetId;
      if (!globalThis.GA_TEST) return engine.executeAction(act);
      act.skillId = op.skill.id;
      globalThis.GA_T = true; try { return engine.executeAction(act); } finally { globalThis.GA_T = false; }
    }
    function commit(type, targetId) {
      if (busy || held || view.animating || view.disposed) return { ok: false, error: "Busy" };
      busy = true;
      try {
        var before = presenter ? snapshot() : null, a0 = c.actor(), o0 = c.option(type), pre = { s: o0.skill ? o0.skill.name : "", a: a0 ? a0.characterName : "" };
        var r = perform(type, targetId);
        if (r.ok) {
          view.lastSkill = pre.s; view.lastActor = pre.a;
          if (r.turnContinues) { if (/^sparxie\./.test(r.skillId)) { view.selected = null; view.message = ""; } else if (/^megumi\./.test(r.skillId)) { view.selected = null; view.message = r.skillName + "! Megumi acts again: Basic, Skill or Ultimate."; } else { view.selected = null; view.message = "✠ Switched to " + (r.form === "absolution" ? "Absolution" : "Confession") + "! Phoebe may act again: Basic or Skill."; }}
          else { view.message = ""; advance(); }
          if (!/^sparxie\.(skill|farm)$/.test(r.skillId)) present(before); else if (c.auto) settle();
        } else view.message = err(r);
        return r;
      } finally { busy = false; changed(); }
    }
    /* A target click counts once: the selection is cleared by the turn change. */
    c.cancel = function () { if (view.disposed || view.animating || !view.selected) return false; view.selected = null; view.message = ""; changed(); return true; };
    c.choose = function (targetId) {
      var a = c.actor();
      if (!c.can(a) || !view.selected) return { ok: false, error: "Choose an action first" };
      return commit(view.selected, targetId);
    };
    c.dev = { battle: battle, engine: engine };
    /* Ranked online turn timeout. Deterministic: first legal ability (Basic first), lowest-HP target, then instance id. */
    c.autoAct = function () {
      if (view.disposed || view.animating || busy || held || c.finished() || !c.actor()) return null;
      var order = ["basic", "skill", "ultimate", "special"];
      for (var i = 0; i < order.length; i++) {
        var op = c.option(order[i]); if (op.reason) continue;
        var t = op.targets.slice().sort(function (x, y) { return battle.getCharacter(x).currentHP - battle.getCharacter(y).currentHP || (x < y ? -1 : 1); })[0];
        if (commit(order[i], t).ok) return true;
      }
      var k = engine.skipTurn(); if (!k.ok) return false;
      advance(); changed(); settle(); return true;
    };
    globalThis.gaTest = {
      restoreDummy: function () {
        if (c.finished() || view.disposed || busy || view.animating) return;
        battle.getCharacters().forEach(function (d) { if (d.characterId === "test.dummy" && d.alive && !d.defeated) battle.setResource(d.instanceId, "hp", d.maxHP); });
        changed();
      },
      skills: function () {
        var a = c.actor(); if (!a || c.finished() || view.disposed || !c.can(a)) return [];
        return db.get(a.characterId).skills.filter(function (s) { return s.type !== "passive" && s.type !== "unique"; }).map(function (s) {
          return { id: s.id, name: s.name, type: /^(megumi\.mahoraga|mavuika\.bike|phoebe\.switch)$/.test(s.id) ? "special" : s.type, on: view.testSkill === s.id }; });
      },
      pick: function (id, type) {
        var a = c.actor(); if (!a || !c.can(a) || busy || held || view.animating) return;
        view.testSkill = id; var op = c.option(type);
        view.selected = op.reason ? null : type; view.message = op.reason || (op.skill.name + ": tap a target"); changed();
      }
    };
    /* Auto Battle: the same AI that plays the enemy also plays your team while c.auto is on. */
    c.auto = false;
    c.setAuto = function (on) {
      c.auto = !!on && !local;
      if (c.auto) view.selected = null;
      var a = c.actor();
      if (a && a.teamId === "A") { clk.clear(timer); timer = 0; view.message = ""; }
      if (c.auto) settle();
      changed();
    };
    c.autoTurn = function () { return c.auto ? c.enemyAct(true) : false; };
    c.enemyAct = function (forAuto) {
      var auto = forAuto === true;
      clk.clear(timer); timer = 0;
      if (local || held || view.disposed || view.animating || busy) return false;     /* never act in the middle of an animation or another action */
      var a = c.actor(); if (!a || a.teamId !== (auto ? "A" : "B")) return false;
      var order = (a.characterId === "jjk.megumi" || c.phoebeWants(a) ? ["special"] : []).concat(["ultimate", "skill", "basic"]);
      if (a.characterId === "genshin.mavuika") order = ["ultimate"].concat(a.metadata.mvC > 0 || a.metadata.mvNS > 0 ? ["basic"] : [battle.getActiveCharacters().filter(function (x) { return x.teamId !== a.teamId && !x.defeated; }).length > 1 ? "skill" : "special", "basic"]);
      for (var i = 0; i < order.length; i++) {
        var op = c.option(order[i]); if (op.reason) continue;
        var kafka = a.characterId === "hsr.kafka", dots = function (id) { return battle.getCharacter(id).statusEffects.filter(function (e) { return e.effectType === "damage_over_time"; }).length; };
        if (kafka && order[i] === "skill" && !op.targets.some(dots) && !c.option("basic").reason) continue;
        if (a.characterId === "hsr.aventurine" && order[i] === "skill" && !c.option("basic").reason && !battle.getActiveCharacters(a.teamId).some(function (x) { return x.shield < a.currentStats.def * root.GA_AV_CFG.aiLow; })) continue;
        if (a.characterId === "hsr.gallagher" && order[i] === "skill" && !c.option("basic").reason && !battle.getActiveCharacters(a.teamId).some(function (x) { return x.currentHP < x.maxHP * 0.7; })) continue;
        if (a.characterId === "hsr.aha" && order[i] === "skill" && !c.option("basic").reason && battle.getActiveCharacters(a.teamId).some(function (x) { return !x.defeated && x.metadata.ahaEm === a.instanceId; })) continue;
        var ty = (a.characterId === "hsr.aha" || a.characterId === "hsr.tingyun" || a.characterId === "hsr.sunday" || a.characterId === "hsr.sparkle") && order[i] !== "basic", tyv = function (id) { var x = battle.getCharacter(id); return (id === a.instanceId ? 0 : 1e4) + x.currentStats.atk - (order[i] === "ultimate" && x.maxEnergy ? 500 * x.currentEnergy / x.maxEnergy : 0); };
        if (a.characterId === "hsr.tingyun" && order[i] === "skill" && !c.option("basic").reason && op.targets.some(function (id) { return battle.getCharacter(id).statusEffects.some(function (e) { return e.effectId === "ty_bene"; }); })) continue;
        if (a.characterId === "hsr.sparxie" && order[i] === "skill" && !c.option("basic").reason && !(a.metadata.spxT > 0) && (a.metadata.spxL ? a.currentSP <= 1 || a.metadata.spxS >= 8 : a.currentSP < 2)) continue;
        if (a.characterId === "genshin.furina" && !c.furinaWants(a, order[i])) continue;
        if (a.characterId === "genshin.citlali" && order[i] === "skill" && !c.option("basic").reason && a.metadata.ciIz > 0 && battle.getActiveCharacters(a.teamId).every(function (x) { return x.defeated || x.metadata.ciShield > 0; })) continue;
        if (a.characterId === "wuwa.changli" && !c.changliWants(a, order[i])) continue;
        if (a.characterId === "wuwa.lupa" && order[i] === "ultimate" && a.uniqueState.wolflame.values.stacks > 2 && !c.option("basic").reason) continue;
        if (a.characterId === "genshin.xilonen" && !c.option("basic").reason) {
          if (order[i] === "skill" && a.metadata.xlB) continue;
          if (order[i] === "ultimate" && a.metadata.xlSup && (a.metadata.xlR > 0 || battle.getActiveCharacters(a.teamId).every(function (x) { return x.defeated || x.currentHP > x.maxHP * 0.7; }))) continue;
        }
        if (a.characterId === "hsr.lucilla" && order[i] === "skill") {
          var luv = function (id) { var x = battle.getCharacter(id), d = db.get(x.characterId); return x.currentStats.atk + (x.characterId === "hsr.hiyuki" ? 10000 : d && d.primaryRole === "main_dps" ? 2000 : 0) - (id === a.instanceId ? 50000 : 0); };
          var lt = op.targets.slice().sort(function (x, y) { return luv(y) - luv(x); })[0];
          var fresh = battle.getCharacter(lt).statusEffects.some(function (e) { return e.effectId === "lu_dmg" && e.remainingTurns > 1; });
          if (fresh && !(a.metadata.lu && a.metadata.lu.n >= 3) && !c.option("basic").reason) continue;
          if (commit("skill", lt).ok) return true; continue;
        }
        if (a.characterId === "hsr.suisui" && order[i] === "skill") {
          var suv = function (id) { var x = battle.getCharacter(id), d = db.get(x.characterId), on = x.statusEffects.some(function (e) { return e.effectId === "su_dmg" && e.remainingTurns > 1; });
            return x.currentStats.atk + (x.characterId === "hsr.hiyuki" ? 10000 : d && d.primaryRole === "main_dps" ? 2000 : 0) - (on ? 20000 : 0) - (id === a.instanceId ? 50000 : 0); };
          var sb = op.targets.slice().sort(function (x, y) { return suv(y) - suv(x); })[0];
          if (suv(sb) < 0 && !c.option("basic").reason && !(a.metadata.su && a.metadata.su.r >= 3)) continue;
          if (commit("skill", sb).ok) return true; continue;
        }
        var t = op.targets.slice().sort(function (x, y) { if (ty) return tyv(y) - tyv(x); if (kafka && dots(y) !== dots(x)) return dots(y) - dots(x); return battle.getCharacter(x).currentHP - battle.getCharacter(y).currentHP; })[0];
        if (commit(order[i], t).ok) return true;
      }
      if (auto) { if (engine.skipTurn().ok) { advance(); changed(); settle(); return true; } c.auto = false; changed(); return false; }
      view.message = "The enemy has no legal action. Exit and start a new battle."; changed(); return false;
    };
    /* Confession while a Zani ally stands, otherwise Absolution. A ready Ultimate is cast first (it cannot follow a switch). */
    c.phoebeWants = function (me) {
      if (me.characterId !== "wuwa.phoebe" || me.metadata.phSwitched || !c.option("ultimate").reason) return false;
      var zani = battle.getActiveCharacters(me.teamId).some(function (x) { return x.characterId === "wuwa.zani" && !x.defeated; });
      return me.uniqueState.state.values.state !== (zani ? "confession" : "absolution");
    };
    c.lord = function (id) { var r = session.getSummons(id); return ((r && r.summons) || []).filter(function (x) { return x.summonType === "lightning_lord"; })[0] || null; };
    c.changli = function (id) { var u = battle.getCharacter(id).uniqueState.enflamement; return u && u.values && u.values.stacks || 0; };
    /* Enhanced first at full stacks; Skill and Ultimate only while they would not waste stacks. Basic is never vetoed. */
    c.changliWants = function (me, type) {
      if (type === "basic" || c.option("basic").reason) return true;
      var n = c.changli(me.instanceId); return type === "ultimate" ? n <= 2 : n <= 2 || n >= root.GA_CL_CFG.max;
    };
    c.furina = function (id) { var e = battle.getCharacter(id).statusEffects.filter(function (x) { return x.effectId === "fu_state"; })[0]; return e && e.metadata; };
    c.furinaWants = function (me, type) {
      var K = root.GA_FU_CFG, st = c.furina(me.instanceId), mates = battle.getActiveCharacters(me.teamId).map(function (x) { return x.currentHP * 100 / x.maxHP; }), min = Math.min.apply(null, mates);
      if (type === "ultimate") return !me.statusEffects.some(function (e) { return e.effectId === "fu_burst"; });
      if (type !== "skill") return true;
      var mode = st ? st.mode : "ousia";
      return mode === "ousia" ? min < K.low : min >= K.safe;
    };
    c.hold = function (on) { on = !!on; if (view.disposed || held === on) return false; held = on; if (on) { clk.clear(timer); timer = 0; } else settle(); return true; };
    c.winner = function () { return c.finished() ? (battle.getResult() || {}).winnerTeamId || null : null; };
    c.timeline = function () { var t = engine.getTimelineOrder(); return t.ok ? t.order : []; };
    c.summonName = function (sid) { var m = (session.getSummons().summons || []).filter(function (s) { return s.summonId === sid; })[0]; return m && m.label; };
    c.resources = function (id) {
      var out = (session.getUniqueResources(id).resources || []).filter(function (r) { return r.type !== "summon_companion"; }).map(function (r) { return r.label + (r.label === "Enflamement" ? ": " : " ") + r.current + (r.max != null ? "/" + r.max : ""); });
      var me = battle.getCharacter(id), fx = function (k) { return me.statusEffects.filter(function (e) { return e.effectId === k; })[0]; };
      if (me.characterId === "hsr.hyacine") {
        var x = me.metadata; if (x.hyI) out.push("🌈 Little Ica · Charge " + (x.hyC || 0) + "/3"); out.push("Healing +" + (x.hyB || 0) * 5 + "%");
      }
      if (me.characterId === "hsr.evernight") { out.push("Memory " + (me.metadata.evM == null ? 2 : me.metadata.evM) + "/6"); if (me.metadata.evOn) out.push("🪼 Evey · Echo " + (me.metadata.evE || 0) + "/3"); if (me.metadata.evN) out.push("🌙 Eternal Night " + me.metadata.evN + "t"); }
      if (me.characterId === "genshin.xilonen") { var I = { geo: "🟡Geo", pyro: "🔴Pyro", hydro: "🔵Hydro", cryo: "❄Cryo", electro: "🟣Electro" }; out.push("Nightsoul " + (me.metadata.xlNS || 0) + "/90"); if (me.metadata.xlB) out.push("🛼 Blade Roller (" + me.metadata.xlT + ")"); if (me.metadata.xlS) out.push(me.metadata.xlS.map(function (e) { return I[e]; }).join(" "), "Ult: " + (me.metadata.xlSup ? "Healing" + (me.metadata.xlR ? " (" + me.metadata.xlR + ")" : "") : "Damage")); if (fx("xl_def")) out.push("🛡 DEF +20% (" + fx("xl_def").remainingTurns + "t)"); }
      ["geo", "pyro", "hydro", "cryo", "electro"].forEach(function (e) { if (fx("xl_res_" + e)) out.push("▼ " + e.toUpperCase() + " RES -30% (" + fx("xl_res_" + e).remainingTurns + ")"); });
      if (me.characterId === "hsr.hiyuki") { var hy = globalThis.gaHy(me); out.push("Dedication " + hy.d + "/3", "Snowforged Blade " + hy.s + "/3", "Snow Rust " + Math.min(3, hy.r.length) + "/3"); if (hy.f > 0) out.push("❄ Foreclaimed Self (" + hy.f + ")"); if (hy.v) out.push("Inward Vision ready"); }
    if (me.characterId === "hsr.lucilla") { var ln = (me.metadata.lu && me.metadata.lu.n) || 0; out.push("☾ Silver Covenant " + ln + "/3" + (ln >= 3 ? " ★" : "")); }
    if (me.characterId === "hsr.suisui") { var sr = me.metadata.su && me.metadata.su.r != null ? me.metadata.su.r : battle.getActiveCharacters(me.teamId).some(function (x) { return x.characterId === "hsr.hiyuki"; }) ? 2 : 1; out.push("❄ Frozen Resonance " + sr + "/3" + (sr >= 3 ? " ★" : "")); }
    if (me.metadata.gc && me.metadata.gc.n) out.push("❄ Glacio Chafe " + me.metadata.gc.n + "/6");
    if (me.characterId === "genshin.citlali") { out.push("✦ Nightsoul " + (me.metadata.ciNS || 0) + "/" + root.GA_CI_CFG.nsMax); if (me.metadata.ciIz > 0) out.push("Itzpapa " + me.metadata.ciIz); }
      if (me.metadata.ciShield > 0 && fx("ci_shield")) out.push("💠 Opal Shield " + Math.round(me.metadata.ciShield) + " (" + fx("ci_shield").remainingTurns + "t)");
      if (fx("ci_cryo")) out.push("❄ Cryo Aura (" + fx("ci_cryo").remainingTurns + ")");
      if (fx("ci_pyres")) out.push("❄ Pyro RES -20% (" + fx("ci_pyres").remainingTurns + ")");
      if (me.characterId === "hsr.aventurine") out.push("Blind Bet " + (fx("av_bet") ? fx("av_bet").stackCount : 0) + "/" + root.GA_AV_CFG.need);
      if (fx("av_vuln")) out.push("Vulnerable +" + fx("av_vuln").value.amount + "% (" + fx("av_vuln").remainingTurns + ")");
      if (fx("av_wager") && fx("av_wager").metadata.pool > 0) out.push("Wager " + fx("av_wager").metadata.pool + " (" + fx("av_wager").remainingTurns + "t)");
      if (me.characterId === "genshin.furina") {
        var f = c.furina(id) || { mode: "ousia", n: 0 }, br = fx("fu_burst"), K = root.GA_FU_CFG, cd = me.cooldowns["furina.skill"] || 0;
        out.push(f.mode === "ousia" ? "Ousia · 🦀🐙🐎 Salon Members" : "Pneuma · 🎶 Singer of Many Waters", "Fanfare " + f.n + "/" + K.max + " (+" + f.n * K.per * (br ? K.burst : 1) + "% team dmg)", br ? "🌊 Revelry " + br.remainingTurns + "t" : "Ult " + Math.round(me.currentEnergy) + "/" + K.ultCost, cd ? "Mode CD " + cd : "Mode ready");
      }
      if (me.characterId === "wuwa.lupa") out.push("🐺 Wolflame " + (me.uniqueState.wolflame.values.stacks || 0) + "/4" + (me.uniqueState.wolflame.values.stacks >= 4 ? " · Descent READY" : ""));
      if (me.metadata.lpFua > 0) out.push("🐺 FUA +25% " + me.metadata.lpFua + "t");
      if (fx("lupa_hunt")) out.push("🔥 Hunt DMG +15%");
      if (me.characterId === "wuwa.changli") { if (c.changli(id) >= root.GA_CL_CFG.max) out.push("🔥 Enhanced READY"); var cl = me.cooldowns["changli.skill"] || 0; out.push(cl > 0 ? "Skill CD " + cl : "Skill ready"); }
      if (fx("jq_roast")) out.push("🔥 Ashen Roast " + fx("jq_roast").stackCount + "/" + root.GA_JQ_CFG.max);
      if (me.characterId === "genshin.yae") out.push("🌸 Sakura " + (fx("yae_sk") ? fx("yae_sk").metadata.t.length + "/3 (" + fx("yae_sk").metadata.t.join(",") + " lượt)" : "0/3"));
      if (me.characterId === "wuwa.zhezhi") out.push("🐦 Ink Spirits " + (fx("zz_ink") ? fx("zz_ink").stackCount : 0) + "/" + root.GA_ZZ_CFG.max);
      if (fx("sk_cr")) { var skk = c.battle.getCharacter(fx("sk_cr").sourceInstanceId), skl = (skk && skk.metadata.skLeft) || 0; out.push("🦋 CRIT +20%" + (fx("sk_cd") ? " · CRIT DMG +40%" : "") + " (" + skl + "t)"); }
      if (me.characterId === "wuwa.shorekeeper") out.push("✦ Stellarealm " + (me.metadata.skLeft ? me.metadata.skLeft + "t" + (me.metadata.skEvo ? " ★" : " " + (me.metadata.skCasts || 0) + "/2") : "—"));
      if (me.characterId === "wuwa.shorekeeper") out.push(me.metadata.skSkip ? "🌊 Tidal Return: Cooldown / Hồi chiêu" : "🌊 Tidal Return: Ready / Sẵn sàng");
      if (me.metadata.zGuard > 0) out.push("🛡 Counter / Phản đòn " + me.metadata.zGuard + "/3");
      if (fx("vr_atk")) out.push("🌿 ATK +15% (" + fx("vr_atk").remainingTurns + "t)");
      if (fx("vr_dmg")) out.push("🌼 DMG +15% (" + fx("vr_dmg").remainingTurns + "t)");
      if (fx("vr_photo")) out.push("☘ Photosynthesis (" + fx("vr_photo").remainingTurns + "t)");
      if (me.characterId === "wuwa.verina") out.push(c.battle.getLog({ eventType: "VERINA_SAVE" }).some(function (l) { return l.sourceInstanceId === me.instanceId; }) ? "🌸 Grace of Life 0/1" : "🌸 Grace of Life 1/1");
      if (fx("zz_manifest")) out.push("🖌 Skill DMG +" + root.GA_ZZ_CFG.skillBuff + "% (" + fx("zz_manifest").remainingTurns + "t)");
      if (fx("zz_bloom")) out.push("🎨 DMG +" + root.GA_ZZ_CFG.teamBuff + "% (" + fx("zz_bloom").remainingTurns + "t)");
      if (fx("jq_field")) out.push("🏮 Pyrograph Arcanum " + fx("jq_field").remainingTurns);
      if (me.characterId === "hsr.blackswan") out.push("🔮 Arcana ≤" + root.GA_BS_CFG.max);
      if (me.characterId === "hsr.hysilens") { out.push("🎼 Resonance " + (fx("hys_resonance") ? fx("hys_resonance").stackCount : 0) + "/" + root.GA_HY_CFG.resMax); if (fx("hys_field")) out.push("🌊 Zone " + fx("hys_field").remainingTurns + "t"); var hcd = me.cooldowns["hysilens.skill"] || 0; out.push(hcd > 0 ? "Skill CD " + hcd : "Skill ready"); }
      var st = session.getState(id); if (st.ok && st.active) out.push(st.label + " (" + st.remaining + ")");
      (session.getSummons(id).summons || []).forEach(function (s) { if (s.active) out.push(s.label + (s.hits != null ? " ×" + s.hits : "")); });
      return out;
    };
    c.start = function () { var r = engine.start(); if (r.ok) { advance(); c.fxSeq = logTail(); settle(); } else view.message = err(r); changed(); return r; };
    c.setPresenter = function (p) { presenter = p || null; c.fxSeq = logTail(); return true; };
    c.setDisplay = function (id, patch) { if (!view.animating || !view.display) return false; view.display[id] = Object.assign({}, view.display[id], patch); if (c.onPaint) c.onPaint(id); return true; };
    c.skip = function () { if (!view.animating) return false; if (window.gaSuClear) window.gaSuClear(); if (window.gaTyClear) window.gaTyClear(); if (handle) { try { handle.skip(); } catch (e) { /* fall through */ } } return finishPresentation(token, "skipped") || true; };
    c.stateLeft = function (id) { var st = session.getState(id); return st && st.ok && st.active ? st.remaining : null; };
    c.over = function () { return c.finished() && !view.animating; };
    c.stateOf = function (id) { var st = session.getState(id); return st && st.ok && st.active ? String(st.state || st.stateName || "") : ""; };
    c.dispose = function () {
      if (view.disposed) return false; clk.clear(timer); clk.clear(guard); timer = guard = 0; token++;
      if (handle) { try { handle.cancel(); } catch (e) { /* already gone */ } handle = null; }
      if (presenter) { try { presenter.cancel(); } catch (e) { /* already gone */ } presenter = null; }
      if (window.gaSuClear) window.gaSuClear(); if (window.gaTyClear) window.gaTyClear(); view.animating = false; view.display = null; view.disposed = true; c.onChange = null; c.onPaint = null; session.dispose(); if (battle.dispose) battle.dispose(); return true;
    };
    return c;
  }

  /* ================= VFX EVENT HUB =================
     Combat Engine -> Combat Log -> vfxNormalize() -> one dispatcher (in mount) -> character VFX.
     Real log entry fields: logId, sequenceNumber, turnNumber, actionNumber, eventType, sourceInstanceId,
     targetInstanceIds, message, data {skillId, actionType, emp, ...}, timestamp. Never read any other name, never parse message.
     A new character only needs: GA_VFX.register(characterId, { name, ownUlt, run: function (events, api) {} }).  */
  root.GA_VFX_DEBUG = false;   /* true = print every VFX decision to the console */
  var VFX_CUSTOM = Object.create(null), vfxWarned = Object.create(null);
  root.GA_VFX = { normalize: vfxNormalize, register: function (characterId, route) { if (!characterId || !route || typeof route.run !== "function") return false; VFX_CUSTOM[characterId] = route; return true; } };
  /* characters whose VFX are started outside the log dispatcher */
  var VFX_ELSEWHERE = { "hsr.yaoguang": "yaoguang-vfx (card refresh)", "hsr.sparxie": "sparxie-vfx (card refresh)", "hsr.aha": "aha-vfx (card refresh)", "genshin.furina": "GA_FurinaVFX (present)", "jjk.megumi": "gaMegumiFx (present)", "jjk.mahoraga": "gaMegumiFx (present)", "hsr.tingyun": "gaTyFx (engine hook)", "hsr.sunday": "gaSuFx (engine hook)" };
  function vfxNormalize(e, battle) {
    var d = e.data || {}, actorId = e.sourceInstanceId || null, me = actorId ? battle.getCharacter(actorId) : null, ids = (e.targetInstanceIds || []).slice();
    var skillId = d.skillId ? String(d.skillId) : "", allies = [], enemies = [];
    if (me) battle.getCharacters().forEach(function (x) { if (!x.defeated) (x.teamId === me.teamId ? allies : enemies).push(x.instanceId); });
    function mine(id) { var x = battle.getCharacter(id); return !!(me && x && x.teamId === me.teamId); }
    return { sequence: e.sequenceNumber, eventType: e.eventType, actorId: actorId, characterId: me ? me.characterId : null, teamId: me ? me.teamId : null,
             skillId: skillId, action: skillId.slice(skillId.indexOf(".") + 1), actionType: d.actionType || null,
             targetIds: ids, allyTargetIds: ids.filter(mine), enemyTargetIds: ids.filter(function (i) { return !mine(i); }), allies: allies, enemies: enemies,
             empowered: !!d.emp || /enhanced/.test(skillId), data: d, raw: e };
  }
  function vfxProfile(characterId) { var P = base.CombatVFX || (root.GachaArena && root.GachaArena.CombatVFX); return P && characterId ? P.Profiles.get(characterId) : null; }
  function vfxReport(ev, handler, reason) {
    if (!root.GA_VFX_DEBUG || !root.console) return;
    var p = vfxProfile(ev.characterId);
    root.console.log("[GA VFX]", { raw: ev.raw, characterId: ev.characterId, skillId: ev.skillId, actionType: ev.actionType, targetIds: ev.targetIds, empowered: ev.empowered, profile: p ? p.id : null, handler: handler, reason: reason || null });
  }
  function vfxWarn(key, msg, err) { if (vfxWarned[key] && !err) return; vfxWarned[key] = 1; if (root.console) root.console.warn("[GA VFX] " + msg, err || ""); }
  function vfxReducedMotion() { try { return !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; } }

  /* ---- rendering ---- */
  function el(tag, cls, parent, text) { var n = root.document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function set(n, v) { if (n.textContent !== v) n.textContent = v; }
  function mount(host, c, onExit, onRetry, onTeams) {
    var box = el("div", "", host); box.id = "gaBattle"; box.setAttribute("data-nv-keep", ""); box.setAttribute("data-noi18n", ""); box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Gacha Arena battle");
    if (c.local) box.className = "ga-local";
    var seatName = function (t) { return c.names ? c.names[t] : t === "A" ? "Player 1" : "Player 2"; };
    var top = el("div", "ga-top", box), exit = el("button", "", top, "Exit battle"), line = el("div", "ga-line", top);
    var mute = el("button", "ga-fxbtn", top); mute.type = "button"; if (window.gaMahoMuteButton) window.gaMahoMuteButton(mute);
    var skip = el("button", "ga-skip", top, "Skip"), fxBtn = el("button", "ga-fxbtn", top), VFX = base.CombatVFX; var autoBtn = el("button", "ga-fxbtn ga-autobtn", top); autoBtn.type = "button"; autoBtn.hidden = !!c.local;
    autoBtn.onclick = function () { root.gaAutoOn = !c.auto; c.setAuto(root.gaAutoOn); };
    if (root.gaAutoOn) c.setAuto(true);
    skip.type = "button"; fxBtn.type = "button"; skip.hidden = true; fxBtn.hidden = !VFX || !c.vfx;
    var abil = el("button", "ga-abil", top, "Abilities"); abil.type = "button"; abil.onclick = function () { var S = window.GachaArena.SkillInfo, a = c.actor(); if (!S) return; c.infoOpen = true; c.hold(true); S.open(a ? a.instanceId : "A1", { controller: c, host: box, onClose: function () { c.infoOpen = false; render(); } }); };
    var mid = el("div", "ga-mid", box), field = el("div", "ga-field", mid), cards = {}, seen = 0; el("i", "ga-sky", field); el("i", "ga-floor", field);
    var teams = { B: null, A: null }; ["A", "B"].forEach(function (t) { teams[t] = el("div", "ga-team", field); teams[t].setAttribute("data-t", t); });
    c.battle.getCharacters().forEach(function (ch) {
      var slot = el("div", "ga-slot", teams[ch.teamId]), card = el("button", "ga-card", slot); card.type = "button"; card.setAttribute("data-c", ch.characterId); if (window.gaSkin && typeof c !== "undefined" && c.battle) window.gaSkin(card, ch, c);
      var head = el("span", "ga-head", card), art = el("span", "ga-art", head), initials = ch.characterName.slice(0, 2);
      el("span", "", head, ch.characterName);
      if (window.GachaArena.Images) window.GachaArena.Images.mount(art, ch.characterId, "portrait"); else art.textContent = initials;
      function bar(cls, lag) { var sp = el("span", "ga-bar " + cls, card); if (lag) el("i", "lag", sp); return el("i", "", sp); }
      cards[ch.instanceId] = { badge: el("span", "ga-badge", head), card: card, hp: bar("", true), tg: bar("tg"), tgText: null, hpText: el("small", "", card), en: bar("en"), enText: el("small", "", card), res: el("small", "", card), fx: el("div", "ga-eff", slot), rows: {} };
      card.onclick = function () { if (card.classList.contains("tg")) { inspect(null); c.choose(ch.instanceId); } else inspect(ch.instanceId); };
    });
    var det = el("details", "", mid); el("summary", "", det, "Battle log"); var log = el("ol", "", det);
    var dock = el("div", "ga-dock", box), info = el("div", "", dock), msg = el("small", "", dock); msg.setAttribute("aria-live", "polite");
    var acts = el("div", "ga-acts", dock), buttons = {};
    TYPES.forEach(function (t) { var b = el("button", "", acts); b.type = "button"; b.onclick = function () { spxPress(t); }; buttons[t] = { b: b, name: el("div", "", b, LABEL[t]), sub: el("small", "", b) }; });
    var cancel = el("button", "ga-cancel", dock, "Cancel (Esc)"); cancel.type = "button"; cancel.hidden = true; cancel.onclick = function () { c.cancel(); };
    var turnNo = el("span", "ga-turn"); top.insertBefore(turnNo, line); box.appendChild(det); det.className = "ga-log";
    var sheet = el("div", "ga-sheet", box), shTop = el("div", "ga-shtop", sheet), shName = el("b", "", shTop), shX = el("button", "", shTop, "Close"), shInfo = el("small", "", sheet), shFx = el("div", "", sheet), opened = null, actId = null;
    sheet.hidden = true; shX.type = "button";
    function inspect(id) { if (opened) cards[opened].card.parentNode.appendChild(cards[opened].fx); opened = id; sheet.hidden = !id; if (id) { shFx.appendChild(cards[id].fx); render(); } }
    shX.onclick = function () { inspect(null); };
    var banner = el("div", "ga-banner", box); banner.setAttribute("aria-live", "polite");
    var fxLayer = el("div", "ga-fx", box); fxLayer.setAttribute("aria-hidden", "true");
    var modal = el("div", "ga-modal", box); modal.hidden = true;
    var title = el("b", "", modal), stats = el("small", "ga-stats", modal), yes = el("button", "", modal), no = el("button", "", modal, "Keep fighting"), asking = false;
    var retry = el("button", "ga-retry", modal); retry.type = "button"; retry.hidden = true; retry.onclick = function () { if (onRetry) onRetry(); }; yes.classList.add("ga-leave");
    var rv = el("div", "pr-slot", null); modal.insertBefore(rv, yes);
    var swap = el("button", "ga-teams", modal, "Change Teams"); swap.type = "button"; swap.hidden = true; swap.onclick = function () { if (onTeams) onTeams(); };
    var hand = el("div", "ga-hand", box); hand.hidden = true; hand.setAttribute("role", "alertdialog"); hand.setAttribute("aria-labelledby", "gaHandTitle");
    var handTitle = el("b", "", hand), handSub = el("small", "", hand), ready = el("button", "ga-ready", hand), leave = el("button", "", hand, "Leave battle");
    handTitle.id = "gaHandTitle"; ready.type = leave.type = "button";
    /* e.detail > 1 is the second click of a double click: it must not skip the handover screen. */
    ready.onclick = function (e) { if (e && e.detail > 1) return; if (c.confirmHandover() && buttons.basic.b.focus) buttons.basic.b.focus(); };
    leave.onclick = function () { asking = true; render(); };
    function fill(i, r) { i.style.setProperty("--v", String(Math.max(0, Math.min(1, r)))); if (i.previousSibling && i.previousSibling.className === "lag") i.previousSibling.style.setProperty("--v", String(Math.max(0, Math.min(1, r)))); }
    /* Livestream steps target Sparxie herself, so one press is enough. c.choose keeps online logging intact. */
    function spxPress(t) {
      if (!c.select(t)) return;
      var a = c.actor(), o = a && a.characterId === "hsr.sparxie" && c.option(t);
      if (o && o.skill && (o.skill.id === "sparxie.skill" || o.skill.id === "sparxie.farm")) c.choose(a.instanceId);
    }
    var spxPanel = null;
    function spxDock(a, mine) {
      var live = !!(a && a.characterId === "hsr.sparxie" && a.metadata.spxL);
      if (!live) { if (spxPanel) spxPanel.hidden = true; return; }
      if (!spxPanel || !spxPanel.isConnected) {
        spxPanel = el("div", "sparxie-vfx-live"); dock.insertBefore(spxPanel, dock.firstChild);
        spxPanel.innerHTML = '<div class="sparxie-vfx-hd"><span class="sparxie-vfx-rec">LIVE</span><span class="sparxie-vfx-eye"></span><span class="sparxie-vfx-st"></span></div><div class="sparxie-vfx-bar"><i></i></div><div class="sparxie-vfx-info"></div><button type="button" class="sparxie-vfx-end"></button>';
        spxPanel.lastChild.onclick = function () { spxPress("basic"); };
      }
      spxPanel.hidden = false;
      var m = a.metadata, n = m.spxS || 0, vi = window.SparxieVFX && window.SparxieVFX.vi(), ahaC = c.battle.getCharacters().filter(function (x) { return x.teamId === a.teamId && x.characterId === "hsr.aha" && !x.defeated; })[0];
      var punch = ahaC ? ahaC.metadata.ahaP || 0 : m.spxP || 0, cost = m.spxT > 0 ? "1 Thrill" : "1 SP";
      var q = function (s) { return spxPanel.querySelector(s); };
      set(q(".sparxie-vfx-eye"), (1200 + n * 431 + n * n * 57).toLocaleString("en-US") + (vi ? " người xem" : " viewers"));
      set(q(".sparxie-vfx-st"), "Engagement " + n + "/20");
      q(".sparxie-vfx-bar i").style.width = n * 5 + "%";
      set(q(".sparxie-vfx-info"), "Thrill " + (m.spxT || 0) + " · Punchline " + punch + "/40 · SP " + a.currentSP + " · " + (vi ? "Lần farm tới tốn " : "Next farm costs ") + cost + " · Bloom: " + (100 + 20 * n) + "% / " + (50 + 10 * n) + "%" + (m.ahaCB ? " · Certified Banger" : "") + (m.spxLast ? " · " + (m.spxLast === "straight" ? "STRAIGHT FIRE" : "Unreal Banger") : ""));
      var end = q(".sparxie-vfx-end"); end.disabled = !mine; set(end, c.view.selected === "basic" ? (vi ? "Chạm vào một địch để tung đòn" : "Tap an enemy to attack") : (vi ? "Kết thúc livestream & tấn công" : "End livestream & attack"));
    }
    function jinhsiForte(ch, card) {
      var u = ch.uniqueState && ch.uniqueState.incandescence, s = Math.min(6, u && u.values && u.values.stacks || 0), x = card.jhForte, i;
      if (!x) { x = card.jhForte = el("span", "jh-forte", card); x.setAttribute("role", "img"); for (i = 0; i < 6; i++) el("i", "", x); el("b", "", x); }
      for (i = 0; i < 6; i++) x.children[i].className = i < s ? "on" : "";
      set(x.children[6], s + "/6");
      x.classList.toggle("ready", s >= 3); x.setAttribute("aria-label", "Forte Circuit " + s + "/6");
    }
    function jinhsiAura(ch, card, dead) {
      if (ch.characterId !== "wuwa.jinhsi") return;
      jinhsiForte(ch, card);
      var u = ch.uniqueState && ch.uniqueState.incandescence, s = dead || (base.CombatVFX && base.CombatVFX.Settings.get() === "off") ? 0 : Math.min(6, u && u.values && u.values.stacks || 0), x = card.jhAura;
      if (!s) { if (x) { x.remove(); card.jhAura = null; } return; }
      if (!x) {
        x = card.jhAura = el("i", "jh-aura", card); x.setAttribute("aria-hidden", "true");
        var h = '<svg viewBox="0 0 100 100" preserveAspectRatio="none">';
        h += '<ellipse class="r1" cx="50" cy="56" rx="46" ry="17"/><ellipse class="r2" cx="50" cy="50" rx="40" ry="46"/><ellipse class="r3" cx="50" cy="80" rx="47" ry="13"/>';
        h += '<path class="fl" d="M8 96C24 72 2 52 14 28S12 10 22 4M92 96C76 72 98 52 86 28S88 10 78 4"/>';
        h += '<path class="dr" pathLength="1" d="M10 90C40 104 96 82 82 62S12 52 18 32S70 6 84 14l-7-9m7 9l-11 3m11-3q10 4 6 14"/>';
        [[12, 80], [86, 72], [22, 40], [78, 30], [50, 92], [62, 12]].forEach(function (p, i) { h += '<circle class="pt" style="animation-delay:-' + i * 0.45 + 's" cx="' + p[0] + '" cy="' + p[1] + '" r="1.6"/>'; });
        x.innerHTML = h + "</svg>";
      }
      x.setAttribute("data-s", s);
    }
    /* Buff / Debuff details: read-only view of the stored effects, the source kit and current stats. */
    var FX_STAT = { atk: ["atk", "ATK"], def: ["def", "DEF"], spd: ["spd", "SPD"], crit_rate: ["critRate", "CRIT Rate"], crit_dmg: ["critDmg", "CRIT DMG"] };
    var FX_MULT = { damage_dealt: "Damage dealt", damage_received: "Damage taken", healing_received: "Healing received" };
    var FX_BLOCK = { stun: "Basic Attack, Skill, Ultimate", freeze: "Basic Attack, Skill, Ultimate", silence: "Skill, Ultimate", skill_lock: "Skill", ultimate_lock: "Ultimate" };
    var FX_SRC = { av_bet: ["aventurine.talent"], av_wager: ["aventurine.skill"], fu_state: ["furina.skill", "furina.fanfare"], fu_buff: ["furina.fanfare"], fu_burst: ["furina.ult"], fu_cast: ["furina.skill"], kafka_shock: ["kafka.ult", "kafka.talent", "kafka.technique"] };
    function num(n) { return Math.round(n * 10) / 10; }
    function signed(n) { return (n > 0 ? "+" : "") + num(n); }
    function nice(t) { return String(t).replace(/[_.:-]+/g, " ").replace(/\b\w/g, function (x) { return x.toUpperCase(); }).replace(/\b(Atk|Def|Spd|Dmg)\b/g, function (x) { return x.toUpperCase(); }); }
    function fxInfo(ch, e) {
      var v = e.value || {}, m = e.metadata || {}, kind = v.kind || m.kind, n = e.stackCount || 1, id = e.effectId;
      var src = e.sourceInstanceId ? c.battle.getCharacter(e.sourceInstanceId) : null;
      var good = typeof m.positive === "boolean" ? m.positive : !/debuff|damage_over|control/.test(e.effectType);
      var def = src && base.CharacterDB ? base.CharacterDB.get(src.characterId) : null, skills = (def && def.skills) || [];
      var name = m.label || (m.stateName ? nice(m.stateName) + " " + (FX_STAT[kind] ? FX_STAT[kind][1] : nice(kind)) : nice(id));
      if (src && name.indexOf(src.characterName) < 0) name += " · " + src.characterName;
      var marker = v.amount === 0.001, does = [], stats = "", when = [];
      if (id === "av_wager") {
        var cfg = root.GA_AV_CFG, cap = src ? Math.round(src.currentStats.def * cfg.shieldCap) : null;
        does.push("Fortified Wager shield. Its remaining portion is removed when the effect ends.");
        stats = "Shield from Wager: " + Math.round(Math.min(m.pool || 0, ch.shield)) + (cap != null ? " (cap " + cap + ")" : "");
      } else if (id === "av_bet") {
        does.push("Counter for Aventurine’s follow-up: at " + root.GA_AV_CFG.need + " it spends " + root.GA_AV_CFG.need + " to attack " + root.GA_AV_CFG.hits + " times.");
        stats = "Blind Bet: " + n + " (holds up to " + (e.maxStacks || root.GA_AV_CFG.maxBet) + "); no direct stat change";
      } else if (id === "fu_state") {
        does.push("Furina’s current Arkhe: " + (m.mode === "pneuma" ? "Pneuma (summon heals an ally)" : "Ousia (summon attacks an enemy)") + ".");
        stats = "Fanfare: " + (m.n || 0) + "/" + root.GA_FU_CFG.max + "; no direct stat change on this marker";
      } else if (id === "fu_burst") {
        does.push("Fanfare’s team damage bonus is ×" + root.GA_FU_CFG.burst + "."); stats = "Applied through the Fanfare buff";
      } else if (marker) { does.push("Marker for this ability; no noticeable stat change."); }
      else if (FX_STAT[kind]) {
        var st = FX_STAT[kind], pct = v.mode === "percent", crit = /^crit/.test(kind), delta = (pct ? (ch.baseStats[st[0]] || 0) * v.amount / 100 : v.amount) * n;
        does.push(st[1] + " " + signed(v.amount) + (pct ? "% of base" : crit ? " percentage points" : " flat") + (n > 1 || e.maxStacks > 1 ? " per stack" : "") + ".");
        stats = st[1] + " " + signed(delta) + (crit ? "%" : "") + " from this effect (base " + num(ch.baseStats[st[0]]) + ", now " + num(ch.currentStats[st[0]]) + (crit ? "%" : "") + ")";
      } else if (FX_MULT[kind]) {
        does.push(FX_MULT[kind] + " " + signed(v.amount) + "%" + (n > 1 || e.maxStacks > 1 ? " per stack" : "") + ".");
        stats = FX_MULT[kind] + ": " + signed(v.amount * n) + "% from this effect";
      } else if (kind === "damage_over_time") {
        var raw = ((v.atkSnapshot || 0) * (v.atkRatio || 0) + (v.flat || 0)) * n;
        var mult = function (who, k) { return who.statusEffects.reduce(function (t, x) { return t + (x.value && x.value.kind === k ? x.value.amount * (x.stackCount || 1) : 0); }, 0); };
        var tick = Math.round(raw * 100 / (100 + ch.currentStats.def) * Math.max(0, 1 + (src && !src.defeated ? mult(src, "damage_dealt") : 0) / 100) * Math.max(0, 1 + mult(ch, "damage_received") / 100));
        does.push("Damages this character at the start of its own turn: " + (v.atkRatio ? num(v.atkRatio * 100) + "% of the source’s ATK when applied (" + num(v.atkSnapshot || 0) + ")" : "") + (v.flat ? (v.atkRatio ? " + " : "") + v.flat + " flat" : "") + ", reduced by DEF.");
        stats = "HP damage per tick now: " + tick + " (before shields)";
      } else if (FX_BLOCK[kind]) { does.push("Blocks: " + FX_BLOCK[kind] + "."); stats = "No stat change"; }
      else if (kind === "damage_immunity") { does.push("Takes no damage."); }
      else if (kind === "status_immunity") { does.push("New debuffs are blocked."); }
      else does.push("No further mechanics are recorded for this effect.");
      var ids = FX_SRC[id] || [];
      skills.forEach(function (sk) {
        if (!sk.description) return;
        if (ids.indexOf(sk.id) >= 0 || (!ids.length && (JSON.stringify([sk.effects, sk.metadata]).indexOf('"' + id + '"') >= 0 || (m.stateMechanicId && sk.mechanicRef === m.stateMechanicId) || (m.enhancedMechanicId && sk.mechanicRef === m.enhancedMechanicId)))) when.push(sk.name + ": " + sk.description);
      });
      var left = e.remainingTurns, turns = left != null ? left + " (this character’s turns)" : "No turn limit; lasts until removed";
      if (m.stateName) { left = c.stateLeft ? c.stateLeft(ch.instanceId) : null; if (left != null) turns = left + " (ends with " + nice(m.stateName) + ")"; else turns = "Lasts while " + nice(m.stateName) + " is active"; }
      if (m.consumed != null) when.unshift("Enhanced action consumed " + m.consumed + " stacks.");
      var rows = [["Type", good ? "Buff" : "Debuff"], ["Source", src ? src.characterName : "Unknown"], ["Effect", does.join(" ")], ["Stats", stats], ["Turns left", turns],
        ["Stacks", n > 1 || e.maxStacks > 1 ? n + (e.maxStacks > 1 ? "/" + e.maxStacks : "") : ""], ["From / when", when.join("\n")]];
      return { good: good, label: name + (n > 1 ? " ×" + n : "") + (left != null ? " (" + left + ")" : ""), title: name, rows: rows.filter(function (r) { return r[1]; }) };
    }
    function effList(ch, k) {
      var seenFx = {};
      (ch.defeated ? [] : ch.statusEffects.filter(function (e) { return e.effectId !== "ga_toughness" && e.effectId !== "ga_broken"; })).forEach(function (e) {
        var key = e.effectInstanceId, r = k.rows[key], d = fxInfo(ch, e); seenFx[key] = true;
        if (!r) {
          var wrap = el("div", "", k.fx), b = el("button", "", wrap), p = el("div", "ga-effp", wrap);
          r = k.rows[key] = { wrap: wrap, b: b, p: p, open: false, sig: "" }; b.type = "button"; p.hidden = true;
          p.id = "gaFx-" + ch.instanceId + "-" + String(key).replace(/[^\w-]/g, "_"); b.setAttribute("aria-controls", p.id); b.setAttribute("aria-expanded", "false");
          b.onclick = function (ev) { if (ev) ev.stopPropagation(); r.open = !r.open; p.hidden = !r.open; b.setAttribute("aria-expanded", String(r.open)); set(b, (r.open ? "▲ " : "▼ ") + r.label); };
          b.onkeydown = function (ev) { if (ev.key === "Enter" || ev.key === " ") ev.stopPropagation(); };
        }
        r.wrap.className = d.good ? "good" : "bad"; r.label = d.label; set(r.b, (r.open ? "▲ " : "▼ ") + d.label);
        var sig = JSON.stringify([d.title, d.rows]);
        if (r.sig !== sig) { r.sig = sig; r.p.textContent = ""; el("b", "", r.p, d.title); d.rows.forEach(function (row) { var line = el("div", "", r.p); el("em", "", line, row[0] + ": "); el("span", "", line, row[1]); }); }
      });
      Object.keys(k.rows).forEach(function (key) { if (!seenFx[key]) { k.rows[key].wrap.remove(); delete k.rows[key]; } });
    }
    function paintHP(ch) {
      var k = cards[ch.instanceId], ov = c.view.animating && c.view.display ? c.view.display[ch.instanceId] : null, dead = ov ? ov.defeated : ch.defeated;
      var hp = ov ? ov.hp : ch.currentHP, shield = ov ? ov.shield : ch.shield;
      k.card.classList.toggle("dead", !!dead); jinhsiAura(ch, k.card, dead); avFx(ch, k.card, dead, shield); fill(k.hp, hp / (ch.maxHP || 1));
      set(k.hpText, dead ? "Defeated" : "HP " + Math.round(hp) + (shield ? " +" + Math.round(shield) + " shield" : ""));
      paintSP(ch);
    }
    var spBars = {};
    function paintSP(ch) {
      var k = spBars[ch.teamId], v = ch.currentSP, max = ch.maxSP, i; if (k && k.n) k.n.setAttribute("data-spk-sp", ch.teamId);
      if (!k) {
        var host = teams[ch.teamId], n = el("div", "ga-tsp", null); host.insertBefore(n, host.firstChild);
        el("span", "", n, "Team SP"); var pips = el("span", "ga-pips", n);
        for (i = 0; i < max; i++) el("i", "", pips);
        k = spBars[ch.teamId] = { n: n, pips: pips, num: el("b", "", n), v: null };
      }
      if (k.pips.children.length !== max) { k.pips.textContent = ""; for (i = 0; i < max; i++) el("i", "", k.pips); k.v = null; }
      if (k.v === v) return;
      for (i = 0; i < k.pips.children.length; i++) k.pips.children[i].className = i < v ? "on" : "";
      set(k.num, v + "/" + max);
      k.n.classList.remove("up", "down");
      if (k.v !== null) { void k.n.offsetWidth; k.n.classList.add(v > k.v ? "up" : "down"); }
      k.v = v;
    }
    function furinaFx(ch, card) {
      box.setAttribute("data-fxl", base.CombatVFX ? base.CombatVFX.Settings.get() : "off");
      var ty = card.querySelector(":scope>.ty-aura"), tyOn = !ch.defeated && !c.finished() && !(base.CombatVFX && base.CombatVFX.Settings.get() === "off") && ch.statusEffects.some(function (e) { return e.effectId === "ty_bene" || e.effectId === "ty_dmg"; });
      if (tyOn && !ty) { ty = el("span", "ty-aura", card); ty.setAttribute("aria-hidden", "true"); ty.innerHTML = '<svg viewBox="-12 -14 24 16"><path d="M0 0L-11-7Q0-18 11-7Z" fill="#14966f" stroke="#ffd76a"/><path d="M0 0L-6-11M0 0V-13M0 0L6-11" stroke="#fff8d8"/></svg>'; } else if (!tyOn && ty) ty.remove();
      if (tyOn) ty.classList.toggle("d", ch.statusEffects.some(function (e) { return e.effectId === "ty_dmg"; }));
      var su = card.querySelector(":scope>.su-aura"), suOn = !ch.defeated && !c.finished() && !(base.CombatVFX && base.CombatVFX.Settings.get() === "off") && ch.statusEffects.some(function (e) { return e.effectId === "su_cr" || e.effectId === "su_dmg"; });
      if (suOn && !su) { su = el("span", "su-aura", card); su.setAttribute("aria-hidden", "true"); el("i", "", su); el("i", "", su); } else if (!suOn && su) su.remove();
      card.classList.toggle("fu-buff", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "fu_buff"; }));
      var f = ch.characterId === "genshin.furina" && !ch.defeated && c.furina(ch.instanceId); if (!f) { if (ch.characterId === "genshin.furina") ["data-fu", "data-fua", "data-fun"].forEach(function (a) { card.removeAttribute(a); }); return; }
      card.setAttribute("data-fu", f.mode); card.setAttribute("data-fua", f.act % 2); card.setAttribute("data-fun", f.n % 2);
    }
    /* Firefly's Complete Combustion look. Built once when the state starts, removed when it ends or she falls; lives inside the battle box. */
    var ffAuraN = 0;
    function ffAuraSvg(front) {
      var id = "ffa" + (++ffAuraN) + (box.ffKey || (box.ffKey = Math.random().toString(36).slice(2, 6)));
      function fl(d, fill, s, o) { return '<path class="fl" style="--s:' + s + "s;--o:-" + o + 's" d="' + d + '" fill="' + fill + '"/>'; }
      var defs = '<defs><linearGradient id="' + id + '" x1="0" y1="1" x2="0" y2="0"><stop stop-color="#ffb23d"/><stop offset=".4" stop-color="#19e0b4"/><stop offset="1" stop-color="#0e9fc4"/></linearGradient></defs>', g = "url(#" + id + ")", s = "";
      if (front) {
        s = fl("M2 60C0 42 14 40 10 20C24 32 22 44 28 50C28 38 36 36 34 24C48 36 40 46 48 52C52 40 62 40 60 28C74 40 68 48 74 52C76 40 90 34 88 16C102 36 100 48 98 60Z", g, 0.7, 0.2) +
          fl("M14 60C12 50 24 46 22 36C32 44 30 52 38 54C40 46 50 44 48 34C60 44 54 52 62 56C66 48 78 46 76 36C88 46 86 54 86 60Z", "#ff8a2a", 0.55, 0.4) +
          fl("M28 60C30 52 38 52 38 46C46 52 44 56 50 58C54 52 60 52 60 46C68 52 68 56 72 60Z", "#ffd45a", 0.45, 0.1);
      } else {
        s = fl("M16 118C-6 104 2 84 8 74C10 82 14 86 17 84C6 66 4 46 20 30C16 46 24 50 27 54C24 34 34 26 38 8C46 24 40 34 48 40C52 28 62 20 58 2C76 18 68 36 74 46C78 38 86 36 84 24C98 42 92 60 86 72C92 74 96 66 96 60C104 82 100 104 84 118Z", g, 1.1, 0.1) +
          fl("M20 118C6 100 14 86 18 80C18 88 24 90 26 88C16 70 20 56 30 44C30 58 36 60 38 62C36 44 48 36 48 20C62 36 54 48 62 56C66 46 72 44 72 36C84 52 78 66 76 76C82 76 86 72 86 68C92 92 88 108 78 118Z", "#e3182c", 0.85, 0.5) +
          fl("M28 118C16 104 22 92 28 86C28 94 34 94 34 92C28 78 36 66 42 58C42 70 48 72 50 72C50 58 58 52 58 42C72 58 64 72 66 80C70 78 74 74 74 70C82 90 80 106 70 118Z", "#ff7a1f", 0.7, 0.3) +
          fl("M36 118C28 104 36 96 40 90C42 96 44 98 46 96C42 84 50 76 54 66C62 80 56 86 60 92C64 90 66 86 66 84C72 98 70 108 62 118Z", "#ffd04a", 0.6, 0.15) +
          fl("M12 104C-4 92 0 74 10 66C6 80 14 82 20 92Z", "#c0102a", 0.95, 0.6) + fl("M88 104C104 92 100 74 90 66C94 80 86 82 80 92Z", "#c0102a", 0.8, 0.2);
        [["M10 110C-8 76 26 66 12 30", "#ffb23d", 2.2, 0], ["M90 106C110 74 72 56 90 24", "#ff5a1f", 2.6, 0.9], ["M22 112C40 92 70 108 90 82", "#ffe08a", 1.6, 1.3]].forEach(function (r) { s += '<path class="rb" pathLength="1" style="animation-delay:-' + r[3] + 's" d="' + r[0] + '" stroke="' + r[1] + '" stroke-width="' + r[2] + '"/>'; });
        [[14, 92, -6, 1.9, 0], [28, 70, 5, 1.6, 0.7], [72, 76, -4, 2.1, 1.2], [86, 94, 6, 1.7, 0.4], [50, 58, 8, 2.3, 1.6], [62, 98, -8, 1.5, 0.9], [38, 100, 3, 2, 1.4]].forEach(function (e, i) { s += '<circle class="em" cx="' + e[0] + '" cy="' + e[1] + '" r="' + (i % 2 ? 1.6 : 2.3) + '" fill="' + (i % 2 ? "#fff0b0" : "#ffb23d") + '" style="--x:' + e[2] + "px;--s:" + e[3] + "s;--o:-" + e[4] + 's"/>'; });
        [[11, 48, 0], [89, 52, 1.4]].forEach(function (b) { s += '<g transform="translate(' + b[0] + " " + b[1] + ')"><path class="bu" style="--o:-' + b[2] + 's" d="M0-9L2-2L9 0L2 2L0 9L-2 2L-9 0L-2-2Z" fill="#ffe9a0"/></g>'; });
      }
      return '<svg class="ff-aura ' + (front ? "front" : "back") + '" viewBox="0 0 100 ' + (front ? 60 : 120) + '" preserveAspectRatio="none" aria-hidden="true">' + defs + s + "</svg>";
    }
    function swFx(ch, card) {
      var h = "", b = card.querySelector(":scope > .sw-badge");
      [["sw_bug_atk", "\u2694", "atk"], ["sw_bug_def", "\u26E8", "def"], ["sw_bug_spd", "\u00BB", "spd"], ["sw_implant", "\u25C8", "imp"], ["sw_res", "\u25BD", "res"]].forEach(function (d) {
        var e = !ch.defeated && ch.statusEffects.filter(function (x) { return x.effectId === d[0]; })[0];
        if (e) h += '<em class="' + d[2] + '" title="' + e.metadata.label + " " + e.value.amount + '%">' + d[1] + e.remainingTurns + "</em>";
      });
      if (!h) { if (b) b.remove(); return; }
      if (!b) { b = root.document.createElement("span"); b.className = "sw-badge"; card.appendChild(b); }
      if (b.getAttribute("data-h") !== h) { b.setAttribute("data-h", h); b.innerHTML = h; }
    }
    function jqFx(ch, card) {
      function get(id) { return !ch.defeated && ch.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      var r = get("jq_roast"), n = r ? r.stackCount : 0, b = card.querySelector(":scope > .jq-badge");
      card.classList.toggle("jq-zone", !!get("jq_zone"));
      var host = card.closest("#gaBattle"); if (host) host.classList.toggle("jq-field", !!host.querySelector(".ga-card.jq-zone"));
      if (!n) { if (b) b.remove(); return; }
      if (!b) { b = root.document.createElement("span"); b.className = "jq-badge"; card.appendChild(b); }
      b.setAttribute("data-t", typeof r.remainingTurns === "number" ? "\u00b7" + r.remainingTurns + "T" : "");
      if (b.getAttribute("data-n") !== String(n)) { b.setAttribute("data-n", n); b.textContent = "🔥" + n; b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
    }
    function bsFx(ch, card) {
      var get = function (id) { return !ch.defeated && ch.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }, a = get("bs_arcana"), b = card.querySelector(":scope > .bs-badge");
      card.classList.toggle("bs-epiphany", !!get("bs_epiphany"));
      card.classList.toggle("p9-rmext", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "ga_broken" && e.metadata && e.metadata.rmExt; }));
      var mk = card.querySelector(":scope > .p8-arc"), an = a ? a.stackCount : 0;
      if (!an) { if (mk) mk.remove(); } else { if (!mk) { mk = root.document.createElement("span"); mk.className = "p8-arc"; card.appendChild(mk); } if (mk.getAttribute("data-n") !== String(an)) { mk.setAttribute("data-n", an); mk.textContent = new Array(Math.min(an, 5) + 1).join("\u2726"); mk.classList.remove("pop"); void mk.offsetWidth; mk.classList.add("pop"); } }
      if (!a) { if (b) b.remove(); return; }
      if (!b) { b = root.document.createElement("span"); b.className = "bs-badge"; card.appendChild(b); }
      var n = String(a.stackCount);
      if (b.getAttribute("data-n") !== n) { b.setAttribute("data-n", n); b.textContent = "🂠 " + n; b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop"); }
    }
    function kafkaShock(ch, card) {
      var on = !ch.defeated && ch.statusEffects.some(function (e) { return /(^|_)shock$/.test(e.effectId); }), k = card.kfShock;
      if (!on) { if (k) { k.remove(); card.kfShock = null; } return; }
      var R = root.document.documentElement.classList, lv = base.CombatVFX ? base.CombatVFX.Settings.get() : "full";
      var calm = lv !== "full" || !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (R.contains("fx-off") || lv === "off") { if (k) { k.remove(); card.kfShock = null; } return; }
      if (k && k.calm === calm) return;
      if (k) k.remove();
      k = card.kfShock = el("i", "kf-shock", card); k.calm = calm; k.setAttribute("aria-hidden", "true");
      var cv = root.document.createElement("canvas");
      k.appendChild(cv);
      if (base.CombatVFX) base.CombatVFX.kfAura(card, cv, calm);
    }
    /* Aventurine: read-only view of the Fortified Wager value and Blind Bet stacks. */
    function avFx(ch, card, dead, shield) {
      var k = card.avFx, lv = base.CombatVFX ? base.CombatVFX.Settings.get() : "off";
      function find(id) { return ch.statusEffects.filter(function (e) { return e.effectId === id; })[0]; }
      var w = find("av_wager"), b = ch.characterId === "hsr.aventurine" && find("av_bet"), bet = b ? b.stackCount : 0, src = w && c.battle.getCharacter(w.sourceId), K = root.GA_AV_CFG;
      var v = w ? Math.max(0, Math.min(w.metadata.pool || 0, shield || 0)) : 0, max = src ? src.currentStats.def * K.shieldCap : 1;
      var R = root.document.documentElement.classList, calm = lv !== "full" || !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
      if (dead || lv === "off" || R.contains("fx-off") || (k && (k.api.calm !== calm || !k.node.parentNode))) { if (k) { k.node.remove(); card.avFx = null; k = null; } if (dead || lv === "off" || R.contains("fx-off")) return; }
      if (!k) {
        if ((!v && !bet) || !base.CombatVFX) return;
        var node = el("i", "av-aura", card), cv = root.document.createElement("canvas"); node.setAttribute("aria-hidden", "true"); node.appendChild(cv);
        var api = base.CombatVFX.avAura(card, cv, { v: 0, max: max, bet: 0, need: K.need, destroy: true }, calm);
        if (!api) { node.remove(); return; }
        k = card.avFx = { node: node, api: api };
      }
      k.api.st.destroy = !!w;   /* effect gone = expiry: vanish at once, no shatter */
      if (!k.api.update(v, max, bet)) { k.node.remove(); card.avFx = null; }
    }
    /* living fire behind the transformed portrait; the loop ends when the slot leaves the DOM */
    function ffLive(card, slot) {
      var box = card.closest("#gaBattle"), m = box && box.getAttribute("data-fxl");
      if (m === "off" || m === "reduced" || window.matchMedia("(prefers-reduced-motion:reduce)").matches) return;
      var cv = el("canvas", "ff-live", slot), x = cv.getContext("2d"), last = 0, boost = 1, seen = false, n = window.innerWidth < 620 ? 14 : 26;
      var tr = document.documentElement.getAttribute("data-gfx"), gap = tr === "low" ? 66 : 33, vis = true;
      n = tr === "low" ? 8 : tr === "medium" ? Math.min(n, 16) : n;
      if (window.IntersectionObserver) new IntersectionObserver(function (e) { vis = e[e.length - 1].isIntersecting; }).observe(slot);
      var spr = ["255,220,90", "70,215,255"].map(function (tip) {
        var c = document.createElement("canvas"), g = c.getContext("2d"); c.width = 64; c.height = 112; g.globalCompositeOperation = "lighter";
        [["255,60,24", 1, 8, .6], ["255,150,30", .72, 5.5, .6], [tip, .45, 3.5, .6]].forEach(function (f) {
          var l = 96 * f[1], w = f[2] * 2, X = 32, Y = 102; g.fillStyle = "rgba(" + f[0] + "," + f[3] + ")"; g.beginPath(); g.moveTo(X, Y + 10);
          g.bezierCurveTo(X - w * 1.6, Y, X - w, Y - l * .55, X, Y - l); g.bezierCurveTo(X + w * .2, Y - l * .6, X + w * 1.6, Y - l * .25, X, Y + 10); g.fill(); });
        return c;
      });
      cv.setAttribute("aria-hidden", "true"); cv.width = cv.height = 120;
      function h(i) { var v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); }
      function tick(now) {
        if (cv.isConnected) seen = true; else if (seen) return;
        requestAnimationFrame(tick); if (now - last < gap || !vis) return; last = now;
        boost += ((card.classList.contains("fx-actor") ? 1.7 : 1) - boost) * .15;
        x.clearRect(0, 0, 120, 120); x.globalCompositeOperation = "lighter";
        for (var i = 0; i < n; i++) {
          var u = (now / (650 + h(i) * 450) + h(i + 3)) % 1, X = 18 + 84 * ((i + .5) / n) + Math.sin(now / 160 + i) * 4, Y = 104 - u * 34 * boost, a = Math.sin(u * 3.14), len = (22 + 30 * h(i + 7)) * boost * (.5 + a * .5), sw = Math.sin(now / 110 + i * 3) * 8;
          x.globalAlpha = a; x.setTransform(boost, 0, -sw / 96, len / 96, X + sw, Y); x.drawImage(spr[i % 3 ? 0 : 1], -16, -51, 32, 56); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1;
          if (i % 3 === 0) { x.fillStyle = "rgba(255,235,170," + (1 - u) + ")"; x.fillRect(X + Math.sin(u * 9 + i) * 14, Y - len - u * 20, 2, 2); }
        }
      }
      requestAnimationFrame(tick);
    }
    function fireflyAura(ch, card, state) {
      if (ch.characterId !== "hsr.firefly") return;
      var on = !ch.defeated && state === "complete_combustion";
      if (on && card.ffOut) card.ffOut();
      var k = card.ffFx;
      if (on && !k) {
        var art = card.querySelector(".ga-art"); if (!art) return;
        var slot = el("span", "ff-slot"); art.parentNode.insertBefore(slot, art); slot.appendChild(art);
        var holder = el("span", ""); holder.innerHTML = ffAuraSvg(false) + ffAuraSvg(true);
        var parts = Array.prototype.slice.call(holder.childNodes); slot.insertBefore(parts[0], art); slot.appendChild(parts[1]);
        var edge = el("i", "ff-edge", card); edge.setAttribute("aria-hidden", "true");
        k = card.ffFx = { art: art, slot: slot, edge: edge };
        ffLive(card, slot);
        card.classList.add("ff-on");
        /* during the transformation cinematic the aura appears as the flames settle */
        if (c.view.animating && c.view.lastScene && c.view.lastScene.ultimate && base.CombatVFX && base.CombatVFX.Settings.get() === "full") card.classList.add("ff-late");
      } else if (!on && k) {
        card.ffFx = null; card.classList.remove("ff-late"); k.slot.classList.add("ff-out"); k.edge.classList.add("ff-out");
        card.ffOut = function () { card.ffOut = null; if (k.slot.parentNode) k.slot.parentNode.insertBefore(k.art, k.slot); k.slot.remove(); k.edge.remove(); card.classList.remove("ff-on"); };
        var end = card.ffOut; setTimeout(function () { if (card.ffOut === end) end(); }, 900);
      }
      if (!c.view.animating) card.classList.remove("ff-late");
    }
    function petStatus(ch, card) {
      var p = { "hsr.evernight": ["Evey", "evOn", "evE", "Echo"], "hsr.hyacine": ["Little Ica", "hyI", "hyC", "Healing Charge"] }[ch.characterId]; if (!p) return;
      var m = ch.metadata || {}, a = card.petAura;
      if (!a) { a = card.petAura = el("i", "pet-aura", card); a.style.cssText = "position:absolute;left:2px;right:2px;top:26%;z-index:5;pointer-events:none;font:700 10px/1.35 sans-serif;text-align:center;color:#fff;text-shadow:0 0 3px #000,0 0 6px #000;white-space:pre-line"; }
      var sm = c.battle.getSummons().filter(function (x) { return x.ownerInstanceId === ch.instanceId; })[0], on = !ch.defeated && m[p[1]];
      set(a, p[0] + ": " + (on ? "Summoned" : "Not Summoned") + (on && sm ? "\nHP " + (sm.currentHP == null ? sm.maxHP : sm.currentHP) + "/" + sm.maxHP + " · " + p[3] + " " + (m[p[2]] || 0) + "/3" : ""));
    }
    function castoAura(ch, card) {
      petStatus(ch, card);
      if (ch.characterId !== "hsr.castorice") return;
      var m = ch.metadata || {}, a = card.caAura, down = ch.defeated, w = card.caWing;
      if (!w) {
        w = card.caWing = el("i", "ca-wing", card); w.setAttribute("aria-hidden", "true"); w.innerHTML = "<b></b><b></b>";
        if (!document.getElementById("ca-wing-css")) { var st = document.createElement("style"); st.id = "ca-wing-css"; st.textContent = ".ca-wing{position:absolute;inset:0;pointer-events:none;z-index:1;transition:opacity .5s}.ca-wing[hidden]{display:none}.ca-wing b{position:absolute;top:4%;width:46%;height:44%;left:2%;background:linear-gradient(135deg,#d7c2ffaa,#6b2bd655 55%,transparent);clip-path:polygon(0 0,100% 55%,75% 60%,80% 100%,50% 70%,28% 88%,25% 52%);transform-origin:100% 55%;animation:caFlap 3.2s ease-in-out infinite}.ca-wing b+b{left:auto;right:2%;transform-origin:0 55%;scale:-1 1;translate:0 0}@keyframes caFlap{50%{transform:rotate(7deg) scaleY(.88)}}@media(prefers-reduced-motion:reduce){.ca-wing b{animation:none}}"; document.head.appendChild(st); }
      }
      w.hidden = down || !m.caNW; w.style.opacity = 0.3 + Math.min(6, m.caNB || 0) / 10 + (m.caDE > 0 ? 0.1 : 0);
      if (!a) { a = card.caAura = el("i", "ca-aura", card); a.style.cssText = "position:absolute;left:2px;right:2px;top:26%;z-index:5;pointer-events:none;font:700 10px/1.35 sans-serif;font-style:normal;text-align:center;color:#eadcff;text-shadow:0 0 3px #000,0 0 6px #7b3cff;white-space:pre-line"; }
      set(a, down ? "" : "❀ Newbud " + (m.caNB || 0) + "/6\n🐉 " + (m.caNW ? "Active" : "Not Summoned") + (m.caDE > 0 ? "\n☾ Death's Embrace " + m.caDE : ""));
      if (down && (m.caNB || m.caNW || m.caDE)) a.textContent = "🐉 Defeated";
      
    }
    /* Lôi Cổ VFX: một canvas, không chặn input, tự xoá khi xong. */
    function lcCast(evs) {
      evs.forEach(function (ev) {
        if (!cards[ev.actorId]) return;
        function mid(id) { var r = cards[id].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
        var k = { LC_DRUM: "drum", LC_FEED: "feed", LC_GAIN: "gain", LC_MAX: "max" }[ev.type] || String(ev.skillId || "").split(".")[1];
        if (k) lcDraw(k, mid(ev.actorId), (ev.targetIds || []).filter(function (i) { return cards[i]; }).map(mid));
      });
    }
    function lcDraw(k, a, ts) {
      if (window.GA_P6 && /^(basic|skill|ult|drum)$/.test(k)) { window.GA_P6.play("rai_" + k, a, ts); return; }
      var W = window.innerWidth, H = window.innerHeight, T = 6.2832, low = W < 700, calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var cv = document.createElement("canvas"), g = cv.getContext("2d"), t0 = null;
      var dur = calm ? 700 : ({ basic: 900, drum: 1000, skill: 2200, ult: 5600, feed: 1100, gain: 900, max: 1500 }[k] || 900);
      cv.width = W; cv.height = H; cv.style.cssText = "position:fixed;inset:0;z-index:2147483300;pointer-events:none"; document.body.appendChild(cv);
      var kill = setTimeout(function () { cv.remove(); }, dur + 500);
      function cl(v) { return Math.max(0, Math.min(1, v)); }
      function rnd(n) { var v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); }
      function line(pts, col, w) { g.beginPath(); pts.forEach(function (q, i) { g[i ? "lineTo" : "moveTo"](q[0], q[1]); }); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
      function path(x1, y1, x2, y2, jit, seed) { var n = low ? 7 : 11, out = [[x1, y1]], i; for (i = 1; i < n; i++) out.push([x1 + (x2 - x1) * i / n + (rnd(seed + i) - .5) * jit, y1 + (y2 - y1) * i / n + (rnd(seed - i) - .5) * jit]); out.push([x2, y2]); return out; }
      function bolt(x1, y1, x2, y2, w, seed) {
        var m = path(x1, y1, x2, y2, 46, seed), i;
        line(m, "rgba(107,33,201,.35)", w * 5); line(m, "#a855f7", w * 2); line(m, "#f5efff", w * .7);
        for (i = 2; i < m.length - 1; i += 3) line(path(m[i][0], m[i][1], m[i][0] + (rnd(seed + i * 9) - .5) * 150, m[i][1] + rnd(seed + i * 5) * 100, 26, seed + i), "#c084fc", w * .5);
      }
      function ring(x, y, r, col, w, flat) { g.beginPath(); g.ellipse(x, y, Math.max(1, r), Math.max(1, r * (flat || 1)), 0, 0, T); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
      function glow(x, y, r, col) { if (r < 1) return; var q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, col); q.addColorStop(1, "rgba(48,16,82,0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); }
      function drum(x, y, r, spin) {
        if (r < 2) return; var i, an;
        glow(x, y, r * 2, "rgba(168,85,247,.55)");
        g.beginPath(); g.arc(x, y, r, 0, T); g.fillStyle = "#18072e"; g.fill();
        ring(x, y, r, "#6b21c9", r * .18); ring(x, y, r * .84, "#e9d5ff", 2); ring(x, y, r * .5, "#c084fc", 2);
        for (i = 0; i < 12; i++) { an = spin + i * T / 12; g.beginPath(); g.arc(x + Math.cos(an) * r, y + Math.sin(an) * r, r * .055, 0, T); g.fillStyle = "#ffd76a"; g.fill(); }
        for (i = 0; i < 3; i++) { an = -spin + i * T / 3; g.beginPath(); g.arc(x + Math.cos(an) * r * .2, y + Math.sin(an) * r * .2, r * .2, an, an + 3.6); g.strokeStyle = "#e9d5ff"; g.lineWidth = r * .07; g.stroke(); }
      }
      function crack(x, y, r, seed) { for (var i = 0; i < 7; i++) { var an = i * T / 7 + rnd(seed + i); line(path(x, y, x + Math.cos(an) * r, y + Math.sin(an) * r * .4, 18, seed + i), "#a855f7", 3); } }
      function boom(x, y, q, seed) { if (q <= 0 || q >= 1) return; var f = g.globalAlpha; g.globalAlpha = f * (1 - q); glow(x, y, 120, "rgba(245,239,255,.9)"); ring(x, y, q * 90, "#f5efff", 4); ring(x, y, q * 130, "#a855f7", 7); ring(x, y + 25, q * 170, "#301052", 10, .35); crack(x, y + 25, 40 + q * 80, seed); g.globalAlpha = f; }
      function clouds(y, al, spin) { for (var i = 0; i < (low ? 10 : 18); i++) glow(W / 2 + Math.cos(i * 1.7 + spin) * W * (.1 + rnd(i) * .5), y + Math.sin(i * 2.3 + spin) * 50, 70 + rnd(i + 3) * 90, "rgba(48,16,82," + al + ")"); }
      function frame(t) {
        if (t0 === null) t0 = t;
        var p = cl((t - t0) / dur), sd = Math.floor((t - t0) / 90) + 3, i, q;
        g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.globalAlpha = cl((1 - p) * 5);
        if (calm) { ts.concat([a]).forEach(function (b) { ring(b.x, b.y, 45, "#a855f7", 5); }); }
        else if (k === "basic") {
          ring(a.x, a.y + 40, 55, "#a855f7", 3, .3);
          ts.forEach(function (b) {
            for (i = 0; i < 3; i++) { q = cl((p - i * .18) * 4); if (q > 0 && q < 1) { var x = a.x + (b.x - a.x) * q, y = a.y + (b.y - a.y) * q + (i - 1) * 26; bolt(a.x, a.y, x, y, 3, sd + i * 40); drum(x, y, 14, p * 20); } }
            boom(b.x, b.y, (p - .55) / .45, 7);
          });
        } else if (k === "drum") {
          var sy = H * .14; clouds(sy, .5 * cl(p * 4), p); drum(W / 2, sy, 34 + 10 * cl(1 - Math.abs(p - .4) * 8), p * 6);
          ts.forEach(function (b) { ring(b.x, b.y + 30, 70 - 30 * cl(p * 2), "#c084fc", 3, .35); if (p > .4 && p < .75) bolt(W / 2, sy, b.x, b.y, 5, sd); boom(b.x, b.y, (p - .42) / .55, 11); });
        } else if (k === "skill") {
          g.fillStyle = "rgba(24,7,46," + .7 * cl(p * 5) + ")"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
          var dy = H * .24; clouds(H * .08, .55, p * 2);
          for (i = 0; i < 3; i++) ring(a.x, a.y + 40, (40 + i * 24) * cl(p * 3), ["#e9d5ff", "#a855f7", "#6b21c9"][i], 3, .32);
          for (i = 0; i < (low ? 14 : 30); i++) { g.fillStyle = "#c084fc"; g.fillRect(rnd(i) * W, H - ((rnd(i + 9) + p * 1.4) % 1) * H, 2, 10); }
          drum(W / 2, dy, Math.min(W, H) * .15 * cl((p - .1) * 3), p * 5);
          if (p > .45) { for (i = 0; i < 3; i++) ring(W / 2, dy, (p - .45 - i * .07) * W, "#a855f7", 4); ts.forEach(function (b, n) { q = (p - .5 - n * .05) / .35; if (q > 0 && q < .45) bolt(W / 2, dy, b.x, b.y, 6, sd + n * 30); boom(b.x, b.y, q, n * 13); }); }
        } else if (k === "feed") {
          ring(a.x, a.y, p * 90, "#c084fc", 4);
          ts.forEach(function (b, n) { q = cl(p * 1.6 - n * .08); var x = a.x + (b.x - a.x) * q, y = a.y + (b.y - a.y) * q - Math.sin(q * 3.1416) * 90; bolt(a.x, a.y, x, y, 2.5, sd + n * 20); glow(x, y, 30, "#e9d5ff"); if (q === 1) ring(b.x, b.y, 30 + 30 * p, "#a855f7", 3); });
        } else if (k === "gain") {
          ts.forEach(function (b) { for (i = 0; i < 2; i++) { q = cl(p * 1.3 - i * .2); var x = b.x + (a.x - b.x) * q, y = b.y + (a.y - b.y) * q - Math.sin(q * 3.1416) * (60 + i * 60); glow(x, y, 34, "#e9d5ff"); drum(x, y, 10, p * 15); } });
          ring(a.x, a.y, 90 * (1 - p) + 30, "#a855f7", 4);
        } else if (k === "max") {
          var pts = []; for (i = 0; i < 6; i++) pts.push([a.x + Math.cos(i * T / 6 + p * 2) * 85 * cl(p * 3), a.y + Math.sin(i * T / 6 + p * 2) * 85 * cl(p * 3)]);
          pts.forEach(function (c, n) { var d = pts[(n + 1) % 6]; bolt(c[0], c[1], d[0], d[1], 1.5, sd + n); drum(c[0], c[1], 13, p * 8); });
          ring(a.x, a.y, p * 200, "#c084fc", 4); g.fillStyle = "#f5efff"; g.font = "700 18px sans-serif"; g.textAlign = "center"; g.fillText("NHỊP SẤM TỐI ĐA", a.x, a.y - 110);
        } else {
          var cx = W / 2, cy = H * .36, R = Math.min(W, H) * .2;
          g.fillStyle = "rgba(24,7,46," + .93 * cl(p * 8) * cl((1 - p) * 6) + ")"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
          clouds(cy - R, .5, p * 4); clouds(H * .9, .35, -p * 2);
          for (i = 0; i < (low ? 24 : 55); i++) { g.fillStyle = i % 9 ? "#a855f7" : "#ffd76a"; g.fillRect(rnd(i) * W, H - ((rnd(i + 50) + p * 2) % 1) * H, 2, 6 + rnd(i) * 12); }
          drum(cx, cy, R * cl(p * 5) * (1 + .12 * cl(1 - Math.abs(p - .56) * 25)), p * 9);
          if (p > .12 && p < .55) for (i = 0; i < 6; i++) { q = cl((p - .12 - i * .045) * 9); var an = i * T / 6 + p * 2.5, x = cx + Math.cos(an) * R * 2, y = cy + Math.sin(an) * R * 1.6; drum(x, y, R * .25 * q, -p * 12); if (q === 1) bolt(x, y, cx, cy, 2.5, sd + i * 17); }
          if (p > .42) { var s2 = cl((p - .5) / .06), ang = 1.25 - s2 * 1.05; [-1, 1].forEach(function (d) { var hx = cx + d * R * (.35 + Math.sin(ang) * 1.5), hy = cy - Math.cos(ang) * R * 1.3; if (p < .66) { line([[hx + d * R * .9, hy - R * .5], [hx, hy]], "#6b21c9", 16); line([[hx + d * R * .9, hy - R * .5], [hx, hy]], "#e9d5ff", 5); glow(hx, hy, 40, "#f5efff"); } }); }
          if (p > .56) {
            q = (p - .56) / .44;
            for (i = 0; i < 4; i++) ring(cx, cy, (q - i * .09) * Math.max(W, H) * 1.3, ["#f5efff", "#c084fc", "#a855f7", "#6b21c9"][i], 10 * (1 - q) + 2);
            if (q < .3) glow(cx, cy, R * 3, "rgba(245,239,255,.8)");
            ts.forEach(function (b, n) { var h = (q - .12 - n * .04) / .5; if (h > 0 && h < .4) { bolt(b.x + 70, 0, b.x, b.y, 9, sd + n * 41); bolt(cx, cy, b.x, b.y, 4, sd + n * 23); } boom(b.x, b.y, h, n * 19); });
            if (q > .35) for (i = 0; i < 6; i++) bolt(rnd(i + sd) * W, H * .82, rnd(i + sd + 4) * W, H * .9, 1.2, sd + i);
          }
          g.globalAlpha = cl((p - .02) * 8) * cl((1 - p) * 6); g.fillStyle = "#e9d5ff"; g.textAlign = "center"; g.font = "800 " + (low ? 22 : 34) + "px sans-serif";
          g.fillText(p < .82 ? "THIÊN CỔ LÔI ĐÌNH" : "LÔI VŨ", cx, H * .76);
        }
        if (p < 1) requestAnimationFrame(frame); else { clearTimeout(kill); cv.remove(); }
      }
      requestAnimationFrame(frame);
    }
    function gaKitCast(evs) {
      evs.forEach(function (ev) {
        var me = c.battle.getCharacter(ev.actorId); if (!me || !cards[ev.actorId]) return;
        var hy = me.characterId === "hsr.hyacine", k = String(ev.skillId || "").split(".")[1];
        var ids = c.battle.getCharacters().filter(function (t) { return k === "basic" && !hy ? (ev.targetIds || []).indexOf(t.instanceId) >= 0 : (t.teamId === me.teamId) === hy; }).map(function (t) { return t.instanceId; });
        if (k === "basic" && hy) ids = ev.targetIds || [];
        function mid(id) { var r = cards[id].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
        gaKitCine(hy, k, mid(ev.actorId), ids.filter(function (id) { return cards[id]; }).map(mid));
      });
    }
    /* mỗi nhân vật chỉ giữ một lớp toàn màn hình: cast mới thay cast cũ */
    function mount(cv, key) { var old = document.querySelector("canvas." + key); if (old) old.remove(); cv.className = "ga-p2 " + key; document.body.appendChild(cv); }
    function gaKitCine(hy, k, a, ts) {
      if (hy && k !== "basic") return gaHyCine(k === "ult", a, ts);
      var W = window.innerWidth, H = window.innerHeight, cv = document.createElement("canvas"), g = cv.getContext("2d"), dur = { basic: 700, skill: 1500, ult: 2800 }[k] || 700, t0 = null, TAU = 6.2832;
      cv.width = W; cv.height = H; cv.style.cssText = "position:fixed;inset:0;z-index:2147483300;pointer-events:none"; mount(cv, hy ? "gk-h" : "gk-e");
      var low = GaP2.tier() === "low", bg = null;
      function ring(x, y, r, col, w, flat) { g.beginPath(); g.ellipse(x, y, r, r * (flat || 1), 0, 0, TAU); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
      function dot(x, y, r, col) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fillStyle = col; g.fill(); }
      function jelly(x, y, r) { g.beginPath(); g.arc(x, y, r, Math.PI, TAU); g.fillStyle = "#e0306acc"; g.fill(); g.strokeStyle = "#ff8fb8"; g.lineWidth = 2; for (var j = -2; j <= 2; j++) { g.beginPath(); g.moveTo(x + j * r / 3, y); g.quadraticCurveTo(x + j * r / 2 + Math.sin(y / 20 + j) * 9, y + r, x + j * r / 3, y + r * 1.8); g.stroke(); } }
      function frame(t) {
        if (!cv.isConnected || !box.isConnected) return cv.remove();
        if (t0 === null) t0 = t;
        if (GaP2.skip(cv, t) && t - t0 < dur) return requestAnimationFrame(frame);
        var p = Math.min(1, (t - t0) / dur), fade = Math.sin(Math.PI * p), i;
        g.clearRect(0, 0, W, H); g.globalAlpha = fade;
        if (k !== "basic") {
          if (!bg) { bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, hy ? "#5fbcff" : "#12000f"); bg.addColorStop(1, hy ? "#ffd6ea" : "#4a0628"); }
          g.globalAlpha = fade * (k === "ult" ? 0.85 : 0.45); g.fillStyle = bg; g.fillRect(0, 0, W, H); g.globalAlpha = fade;
          if (hy) {
            ["#ff8fab", "#ffd166", "#b9f27c", "#7bdff2", "#b79ced"].forEach(function (col, n) { g.beginPath(); g.arc(a.x, a.y, 70 + n * 9 + p * 60, Math.PI, TAU); g.strokeStyle = col; g.lineWidth = 8; g.stroke(); });
            for (i = 0; i < 9; i++) { var x = (i * W / 8 + p * 60) % W, y = 40 + (i % 3) * 28; dot(x, y, 34, "#fffc"); dot(x + 30, y + 8, 26, "#fffc"); }
          } else {
            dot(W * 0.75, H * 0.22, 40 + p * (k === "ult" ? 50 : 10), "#d1123f");
            for (i = 0; i < 4; i++) ring(a.x, a.y + 40, ((p + i / 4) % 1) * W * 0.7, "#ff4d7d88", 2, 0.25);
            for (i = 0; i < (k === "ult" ? (low ? 8 : 14) : 3); i++) jelly((i * 137) % W, H - ((p * H + i * 89) % H), 14 + i % 3 * 6);
          }
          for (i = 0; i < (low ? 22 : 50); i++) { var sy = (i * 71 + p * H) % H; dot((i * 97) % W, hy ? sy : H - sy, 1.5 + i % 3, hy ? "#fff7c2" : "#ff9ac0"); }
        }
        var q = Math.min(1, p * 1.7);
        ts.forEach(function (tg) {
          var x = a.x + (tg.x - a.x) * q, y = a.y + (tg.y - a.y) * q - Math.sin(Math.PI * q) * 50;
          g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo((a.x + x) / 2, Math.min(a.y, y) - 60, x, y); g.strokeStyle = hy ? "#bfefff" : "#c0267a"; g.lineWidth = 3; g.stroke();
          dot(x, y, 7, hy ? "#fff2a8" : "#ff2f6d");
          if (q === 1) {
            ring(tg.x, tg.y, (p - 0.58) * 150, hy ? "#fff2a8" : "#ff6b9d", 4);
            if (hy && k !== "basic") { g.fillStyle = "#fff5b055"; g.fillRect(tg.x - 22, 0, 44, tg.y + 35); }
            else if (!hy) { g.beginPath(); g.moveTo(tg.x - 40, tg.y - 30); g.lineTo(tg.x + 40, tg.y + 30); g.strokeStyle = "#fff"; g.stroke(); }
          }
        });
        if (p < 1) requestAnimationFrame(frame); else cv.remove();
      }
      requestAnimationFrame(frame); setTimeout(function () { cv.remove(); }, dur + 500);
    }
    function gaHyCine(ult, a, ts) {
      var W = window.innerWidth, H = window.innerHeight, cv = document.createElement("canvas"), g = cv.getContext("2d"), dur = ult ? 2900 : 1500, t0 = null, TAU = 6.2832;
      cv.width = W; cv.height = H; cv.style.cssText = "position:fixed;inset:0;z-index:2147483300;pointer-events:none"; mount(cv, "gk-h");
      var low = GaP2.tier() === "low", sky = null, sunImg = null, titleImg = null;
      function oval(x, y, rx, ry, col) { g.beginPath(); g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, TAU); g.fillStyle = col; g.fill(); }
      function bow(x, y, r, from, to) { ["#ff8fab", "#ffd166", "#b9f27c", "#7bdff2", "#b79ced"].forEach(function (col, n) { g.beginPath(); g.arc(x, y, Math.max(0, r - n * 9), from, to); g.strokeStyle = col; g.lineWidth = 8; g.stroke(); }); }
      /* Skill: soft rain clouds, drops on each ally, Little Ica spiralling around Hyacine */
      function skill(p) {
        var i;
        ts.forEach(function (t, n) {
          [-26, 0, 26].forEach(function (dx, j) { oval(t.x + dx, t.y - 85 - (j === 1 ? 10 : 0), 28, 20, "#fffffff0"); });
          for (i = 0; i < 10; i++) { var f = (p * 2.5 + i / 10 + n * 0.13) % 1; oval(t.x - 36 + i * 8, t.y - 65 + f * 100, 2.5, 8, "#8fd8ff"); }
          oval(t.x, t.y + 38, 45 * p, 11 * p, "#9dffd099");
        });
        for (i = 0; i < 18; i++) { var q = p * 9 - i * 0.22, r = 30 + p * 60; oval(a.x + Math.cos(q) * r, a.y + Math.sin(q) * r * 0.45 - p * 40, 9 - i * 0.4, 9 - i * 0.4, i ? "#ffc2e2aa" : "#ffffff"); }
      }
      /* Ultimate: night sky breaks into dawn, great rainbow, sun pillar, healing shockwaves and feathers */
      function ultimate(p) {
        var i, open = Math.min(1, Math.max(0, (p - 0.2) / 0.3)), hz = H * 0.68;
        if (!sky) { sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#0b1038"); sky.addColorStop(1, "#3b2a6b"); } g.fillStyle = sky; g.fillRect(0, 0, W, H);
        for (i = 0; i < (low ? 28 : 60); i++) oval((i * 137) % W, (i * 71) % hz, 1.5, 1.5, "#ffffff");
        var sr = Math.max(1, open * Math.max(W, H)); if (!sunImg) sunImg = GaP2.sprite([0, "#fffbe0", 0.3, "#ffd59ecc", 0.65, "#ff9fcf77", 1, "#ff9fcf00"]); g.drawImage(sunImg, W / 2 - sr, hz - sr, sr * 2, sr * 2);
        bow(W / 2, hz, open * W * 0.48, Math.PI, TAU); bow(W / 2, hz, open * W * 0.3, Math.PI, TAU);
        g.fillStyle = "#fff7c8aa"; var bw = 30 + Math.max(0, p - 0.45) * W * 0.5; if (p > 0.45) g.fillRect(W / 2 - bw / 2, 0, bw, hz);
        for (i = 0; i < 3; i++) { var rr = ((p - 0.5) * 2 - i * 0.18) * W; if (rr > 0) { g.beginPath(); g.ellipse(W / 2, hz, rr, rr * 0.35, 0, 0, TAU); g.strokeStyle = "#fffbe0"; g.lineWidth = 6; g.stroke(); } }
        for (i = 0; i < (low ? 14 : 30); i++) { g.save(); g.translate((i * 113) % W + Math.sin(p * 6 + i) * 20, H - ((p * H * 1.2 + i * 67) % H)); g.rotate(Math.sin(p * 5 + i)); oval(0, 0, 4, 15, "#fff0f8dd"); g.restore(); }
        if (p > 0.62) ts.forEach(function (t) { g.fillStyle = "#fff3a066"; g.fillRect(t.x - 30, 0, 60, t.y + 40); oval(t.x, t.y + 40, 55, 14, "#ffe27acc"); });
        if (!titleImg) { titleImg = document.createElement("canvas"); titleImg.width = W; titleImg.height = 100; var x = titleImg.getContext("2d"); x.font = "bold " + Math.min(34, W / 15) + "px serif"; x.textAlign = "center"; x.fillStyle = "#ffffff"; x.shadowColor = "#ff8fc7"; x.shadowBlur = low ? 0 : 16; x.fillText("Dawn of the Endless Sky", W / 2, 60); }
        g.drawImage(titleImg, 0, H * 0.18 - 60);
      }
      function frame(t) {
        if (!cv.isConnected || !box.isConnected) return cv.remove();
        if (t0 === null) t0 = t;
        if (GaP2.skip(cv, t) && t - t0 < dur) return requestAnimationFrame(frame);
        var p = Math.min(1, (t - t0) / dur);
        g.clearRect(0, 0, W, H); g.globalAlpha = Math.min(1, p * 6, (1 - p) * 5);
        if (ult) ultimate(p); else skill(p);
        if (p < 1) requestAnimationFrame(frame); else cv.remove();
      }
      requestAnimationFrame(frame); setTimeout(function () { cv.remove(); }, dur + 500);
    }
    function castoCast(evs) {
      evs.forEach(function (ev) {
        var k = String(ev.skillId || "").slice(10), me = c.battle.getCharacter(ev.actorId); if (!me || !cards[ev.actorId]) return;
        var foes = k === "basic" ? ev.targetIds : c.battle.getCharacters().filter(function (t) { return t.teamId !== me.teamId; }).map(function (t) { return t.instanceId; });
        function mid(id) { var r = cards[id].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; }
        var mates = k === "skill" || k === "skill_enhanced" ? c.battle.getCharacters().filter(function (t) { return t.teamId === me.teamId && t.instanceId !== me.instanceId && !t.defeated && cards[t.instanceId]; }).map(function (t) { return mid(t.instanceId); }) : [];
        castoCine(k, mid(ev.actorId), foes.filter(function (id) { return cards[id]; }).map(mid), !!me.metadata.caNW, mates);
      });
    }
    function castoCine(k, a, ts, nw, al) {
      var old = document.querySelector("canvas.ca-cine"); if (old) old.remove();
      if (!ts.length) return;
      var W = innerWidth, H = innerHeight, low = W < 700, tier = GaP2.tier(), dpr = Math.min(tier === "low" ? 1 : low || tier === "medium" ? 1.25 : 1.75, devicePixelRatio || 1), cv = document.createElement("canvas"), g = cv.getContext("2d");
      var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
      var dur = { basic: 900, skill: 1600, skill_enhanced: 2300, ult: 3400 }[k] || 900, T = 6.2832, t0 = null, U = Math.min(W, H), N = tier === "low" ? 0.35 : low ? 0.55 : tier === "medium" ? 0.7 : 1;
      var V = "#9b6bff", D = "#24073f", L = "#d7c2ff", B = "#9fc6ff", S = "#f6f3ff", cx = 0, cy = 0;
      ts.forEach(function (t) { cx += t.x / ts.length; cy += t.y / ts.length; });
      cv.className = "ca-cine ga-p2"; cv.setAttribute("aria-hidden", "true"); cv.width = W * dpr; cv.height = H * dpr;
      cv.style.cssText = "position:fixed;left:0;top:0;width:" + W + "px;height:" + H + "px;pointer-events:none;z-index:2147483300";
      document.body.appendChild(cv); setTimeout(function () { cv.remove(); }, dur + 400);
      function s(p, x, y) { return Math.max(0, Math.min(1, (p - x) / (y - x))); }
      function out(u) { return 1 - Math.pow(1 - u, 3); }
      function life(p, x, y) { return s(p, x, x + 0.07) * (1 - s(p, y - 0.1, y)); }
      function rnd(n) { var v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); }
      function ink(col, w, al) { g.strokeStyle = col; g.lineWidth = w; g.globalAlpha = al; g.stroke(); }
      function fill(col, al) { g.fillStyle = col; g.globalAlpha = al; g.fill(); }
      function path(q) { g.beginPath(); q.forEach(function (p, i) { g[i ? "lineTo" : "moveTo"](p[0], p[1]); }); }
      function glow(x, y, r, col, al) { if (r < 1 || al <= 0) return; g.globalAlpha = al; g.drawImage(GaP2.sprite([0, col, 1, "transparent"]), x - r, y - r, r * 2, r * 2); }
      function fly(x, y, z, t, al, rot) {
        if (al <= 0 || z <= 0) return; g.save(); g.translate(x, y); g.rotate(rot || 0);
        var flap = 0.3 + 0.7 * Math.abs(Math.sin(t / 85 + x * 0.03));
        [-1, 1].forEach(function (d) { g.save(); g.scale(d * flap, 1); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(z * 0.3, -z * 1.5, z * 1.8, -z * 1.1, z * 0.5, -z * 0.1); g.bezierCurveTo(z * 1.3, z * 0.4, z * 0.6, z * 1.2, 0, z * 0.2); fill(V, al * 0.55); ink(S, 1, al);
          path([[0, 0], [z, -z * 0.8]]); ink(B, 0.7, al); g.restore(); });
        g.restore();
      }
      /* crescent with three edges and two afterimages */
      function blade(x, y, R, ang, u, al) {
        if (u <= 0 || al <= 0) return;
        for (var j = 2; j >= 0; j--) { g.save(); g.translate(x, y); g.rotate(ang - j * 0.2); var e = -2.3 + 3.4 * out(u);
          g.beginPath(); g.arc(0, 0, R, -2.3, e); g.arc(0, R * 0.2, R * 0.86, e - 0.12, -2.2, true); g.closePath(); fill(D, al * (0.8 - j * 0.25)); ink(V, 6, al * (0.5 - j * 0.15));
          g.beginPath(); g.arc(0, 0, R, -2.3, e); ink(S, 1.8, al * (1 - j * 0.35)); g.restore(); }
      }
      function crack(x, y, R, u, al, seed) {
        if (u <= 0 || al <= 0) return;
        for (var i = 0; i < 7; i++) { var q = i * T / 7 + rnd(seed + i), pts = [[x, y]];
          for (var j = 1; j <= 4; j++) { var d = R * u * j / 4, w = q + (rnd(seed + i * 9 + j) - 0.5) * 0.7; pts.push([x + Math.cos(w) * d, y + Math.sin(w) * d * 0.75]); }
          path(pts); ink(V, 5, al * 0.45); ink(S, 1.2, al);
          path([pts[2], [pts[2][0] + Math.cos(q + 0.9) * R * u * 0.3, pts[2][1] + Math.sin(q + 0.9) * R * u * 0.2]]); ink(L, 1, al); }
      }
      function sigil(x, y, r, flat, t, al) {
        if (r < 2 || al <= 0) return; g.save(); g.translate(x, y); g.scale(1, flat);
        [[1, L, 2], [0.93, V, 5], [0.68, S, 1], [0.3, B, 1.5]].forEach(function (c) { g.beginPath(); g.arc(0, 0, r * c[0], 0, T); ink(c[1], c[2], al); });
        g.rotate(t / 1400); for (var i = 0; i < 8; i++) { g.rotate(T / 8); g.beginPath(); g.moveTo(0, -r * 0.3); g.quadraticCurveTo(r * 0.3, -r * 0.55, 0, -r * 0.9); g.quadraticCurveTo(-r * 0.3, -r * 0.55, 0, -r * 0.3); ink(L, 1, al * 0.8); }
        g.rotate(-t / 500); g.fillStyle = S; g.globalAlpha = al; g.font = Math.max(8, r * 0.1) + "px serif"; g.textAlign = "center";
        for (i = 0; i < 18; i++) { g.rotate(T / 18); g.fillText("ᚠᛉᛟᛝᛃᛗ"[i % 6], 0, -r * 0.76); } g.restore();
      }
      function thread(p0, p1, u, t, al, col) {
        if (u <= 0 || al <= 0) return; var mx = (p0.x + p1.x) / 2, my = Math.min(p0.y, p1.y) - U * 0.12, pts = [];
        for (var i = 0; i <= 18; i++) { var v = u * i / 18, m = 1 - v; pts.push([m * m * p0.x + 2 * m * v * mx + v * v * p1.x + Math.sin(v * 14 - t / 70) * 5, m * m * p0.y + 2 * m * v * my + v * v * p1.y]); }
        path(pts); ink(col, 5, al * 0.35); ink(S, 1.2, al); glow(pts[18][0], pts[18][1], 12, col, al);
      }
      function soul(x, y, t, u, R) { /* burst: butterflies, crystal shards, ash */
        if (u <= 0 || u >= 1) return;
        for (var i = 0; i < 16 * N; i++) { var q = i * 2.4, d = R * out(u) * (0.4 + rnd(i)), px = x + Math.cos(q) * d, py = y + Math.sin(q) * d * 0.8 - u * u * R * 0.4;
          if (i % 3 === 0) fly(px, py, 9, t, 1 - u, q * 0.2); else if (i % 3 === 1) { path([[px, py - 8], [px + 3, py], [px, py + 8], [px - 3, py], [px, py - 8]]); fill(B, (1 - u) * 0.8); } else glow(px, py, 6, L, 1 - u); }
      }
      /* death-gate: torn rift with independent jagged rims, starry depth */
      function gate(x, y, R, t, al) {
        if (al <= 0 || R < 2) return;
        function rim(f, sp, seed) { var q = []; for (var i = 0; i <= 40; i++) { var an = i / 40 * T, j = 1 + (rnd(seed + i % 40) - 0.5) * 0.3 + Math.sin(an * 5 + t / sp) * 0.06; q.push([x + Math.cos(an) * R * 0.78 * f * j, y + Math.sin(an) * R * f * j]); } path(q); }
        rim(1, 260, 3); var gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, "#000"); gr.addColorStop(0.6, "#1b0638"); gr.addColorStop(1, "#5a2aa8"); fill(gr, al * 0.95); ink(L, 2, al);
        rim(1.12, -190, 41); ink(V, 4, al * 0.55); rim(1.24, 330, 87); ink(B, 1, al * 0.6);
        for (var i = 0; i < 30 * N; i++) { var u = (rnd(i) + t / 2200) % 1, an = i * 2.4 + u * 5, d = R * 0.75 * (1 - u); glow(x + Math.cos(an) * d * 0.78, y + Math.sin(an) * d, 2 + 3 * (1 - u), S, al * u);
          if (i < 9) { var v = (t / 900 + rnd(i + 5)) % 1, e = R * (1.7 - v); an = i * 0.7 + v; var px = x + Math.cos(an) * e, py = y + Math.sin(an) * e; path([[px, py - 9], [px + 8, py + 4], [px - 5, py + 7], [px, py - 9]]); fill(D, al * (1 - v)); ink(L, 1, al * (1 - v)); } }
      }
      /* Netherwing: eyes first, then horned head + neck, then three delayed wing layers. Returns mouth position. */
      function dragon(x, y, z, t, p, al) {
        var eyes = s(p, 0.3, 0.37), body = out(s(p, 0.37, 0.52)); if (al <= 0 || eyes <= 0) return;
        g.save(); g.translate(x, y); g.scale(z, z);
        for (var w = 2; w >= 0; w--) { var open = out(s(p, 0.4 + w * 0.025, 0.56 + w * 0.025)), flap = Math.sin(t / 240 - w * 0.6) * 0.07;
          if (open > 0) [-1, 1].forEach(function (d) { g.save(); g.scale(d, 1); g.translate(20, -10); g.rotate(-w * 0.2 + 0.5 * (1 - open) + flap); var m = (0.55 + 0.45 * open) * (1 - w * 0.16);
            g.scale(m, m); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(60, -130, 230, -150); g.quadraticCurveTo(195, -100, 215, -45); g.quadraticCurveTo(160, -60, 150, 10); g.quadraticCurveTo(110, -15, 80, 45); g.quadraticCurveTo(55, 15, 0, 30); g.closePath();
            fill(w ? "#3b156e" : D, al * open * (0.9 - w * 0.2)); ink(w ? V : L, w ? 1.5 : 2.5, al * open);
            [[230, -150], [215, -45], [150, 10], [80, 45]].forEach(function (e) { g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(70, -70, e[0], e[1]); ink(B, 1, al * open * 0.7); }); g.restore(); }); }
        if (body > 0) {
          for (var i = 9; i >= 0; i--) { var ny = 20 + i * 15, nx = Math.sin(i * 0.5 + t / 300) * i * 2.5; path([[nx - 30 + i * 2, ny], [nx, ny - 20], [nx + 30 - i * 2, ny], [nx, ny + 16], [nx - 30 + i * 2, ny]]); fill(D, al * body); ink(V, 1.2, al * body); }
          var head = [[0, 62], [-18, 40], [-24, 12], [-46, -8], [-30, -18], [-58, -52], [-88, -96], [-42, -68], [-16, -38], [0, -54], [16, -38], [42, -68], [88, -96], [58, -52], [30, -18], [46, -8], [24, 12], [18, 40], [0, 62]];
          path(head); fill("#160328", al * body); ink(V, 7, al * body * 0.45); ink(S, 1.5, al * body);
          path([[0, -44], [-8, -12], [0, 24], [8, -12], [0, -44]]); ink(L, 1.5, al * body);
          g.setLineDash([30, 190]); g.lineDashOffset = -t / 4; path(head); ink(B, 4, al * body); g.setLineDash([]); }
        [-1, 1].forEach(function (d) { glow(d * 17, -5, 26, V, al * eyes); path([[d * 7, 2], [d * 30, -14], [d * 20, 3], [d * 7, 2]]); fill(S, al * eyes); });
        g.restore(); return { x: x, y: y + 46 * z };
      }
      function beam(m, t2, u, al, t) {
        if (u <= 0 || al <= 0) return; var ex = m.x + (t2.x - m.x) * u, ey = m.y + (t2.y - m.y) * u, w = Math.min(34, U / 14);
        [[D, 2], [V, 1.25], [L, 0.6], [S, 0.25]].forEach(function (c) { path([[m.x, m.y], [ex, ey]]); g.lineCap = "round"; ink(c[0], w * c[1] * (1 + Math.sin(t / 30) * 0.08), al * 0.9); });
        for (var h = 0; h < 2; h++) { var q = []; for (var i = 0; i <= 24; i++) { var v = i / 24; q.push([m.x + (ex - m.x) * v + Math.sin(v * 16 - t / 55 + h * 3.14) * w * 1.3, m.y + (ey - m.y) * v]); } path(q); ink(h ? B : L, 1.5, al); }
        for (var j = 0; j < 7 * N; j++) { var f = (t / 300 + j / 7) % 1; fly(m.x + (ex - m.x) * f + Math.sin(j * 3) * w, m.y + (ey - m.y) * f, 6, t, al); }
      }
      /* Skill (E): soul scythe. Local space: blade socket at 0,0, shaft runs down +y, blade sweeps toward +x */
      var keep = k === "skill" ? Array.prototype.map.call(box.querySelectorAll(".ga-bar,.ga-card>small,.ga-head>span:not(.ga-art),.ga-eff"), function (e) { return e.getBoundingClientRect(); }) : [];
      function scytheShape(f, al, t, detail) {
        if (al <= 0 || f <= 0) return;
        var hf = Math.min(1, f * 2), bf = s(f, 0.45, 1), i;
        g.lineCap = "round"; g.beginPath(); g.moveTo(-10, 270); g.quadraticCurveTo(22, 140, 270 * 0 + 0, 270 - 270 * hf);
        ink("#17032e", 17, al); ink("#6d28d9", 10, al * 0.9); ink("#d8b4fe", 2.5, al);
        if (bf <= 0) return;
        g.save(); g.beginPath(); g.rect(-95, -110, 330 * bf, 240); g.clip();
        g.beginPath(); g.moveTo(-14, -8); g.bezierCurveTo(60, -86, 196, -62, 222, 100); g.bezierCurveTo(176, 24, 104, -6, 14, 24); g.quadraticCurveTo(-2, 14, -14, -8);
        var gr = g.createLinearGradient(20, -60, 120, 50); gr.addColorStop(0, "#10021f"); gr.addColorStop(0.45, "#3b0a75"); gr.addColorStop(0.8, "#8b5cf6"); gr.addColorStop(1, "#efe5ff");
        fill(gr, al * 0.9); ink("#7c3aed", 9, al * 0.35); ink("#c4a5ff", 2.2, al);
        g.beginPath(); g.moveTo(222, 100); g.bezierCurveTo(176, 24, 104, -6, 14, 24); ink("#c084fc", 7, al * 0.45); ink("#fdfaff", 2.4, al);
        g.beginPath(); g.moveTo(-10, -7); g.quadraticCurveTo(-58, -34, -86, 14); g.quadraticCurveTo(-44, -6, -8, 16); g.closePath(); fill("#2a0756", al * 0.95); ink("#c4a5ff", 2, al);
        if (detail) {
          g.beginPath(); g.moveTo(8, -12); g.bezierCurveTo(70, -52, 150, -38, 192, 30); ink("#e9d5ff", 1.1, al * 0.8);
          for (i = 0; i < 6; i++) { var x = 32 + i * 27, y = -30 + i * i * 1.9; g.beginPath(); g.moveTo(x, y - 7); g.quadraticCurveTo(x + 11, y - 2, x, y + 4); g.quadraticCurveTo(x - 7, y + 1, x + 1, y - 2); g.moveTo(x + 9, y - 5); g.lineTo(x + 13, y + 7); ink("#ddd6fe", 1, al * 0.75);
            path([[x, y + 8], [x + 7, y + 13], [x + 3, y + 18], [x + 12, y + 23]]); ink("#f5f3ff", 0.8, al * (0.45 + 0.4 * Math.sin(t / 90 + i))); }
          g.setLineDash([34, 120]); g.lineDashOffset = -t / 3; g.beginPath(); g.moveTo(-10, -9); g.bezierCurveTo(60, -84, 194, -60, 221, 96); ink("#ffffff", 3.5, al); g.setLineDash([]);
        }
        g.restore(); glow(0, 0, 38, "#a855f7", al * 0.8);
        path([[0, -15], [10, 0], [0, 17], [-10, 0], [0, -15]]); fill("#f3e8ff", al);
      }
      function scythe(p, t, fade) {
        g.globalAlpha = fade * 0.24; g.fillStyle = "#0b0218"; g.fillRect(0, 0, W, H);
        var lo = Infinity, hi = -Infinity; ts.forEach(function (o) { lo = Math.min(lo, o.x); hi = Math.max(hi, o.x); });
        var R = Math.max(U * 0.5, (hi - lo) / 1.4 + 60), flat = 0.5, px = cx, py = cy + R * flat, z = Math.min(U * 0.4, 280) / 220;
        /* wind back, accelerate through the targets, decelerate */
        function ang(q) { if (q < 0.4) return -2.55; if (q < 0.48) return -2.55 - 0.22 * Math.sin(s(q, 0.4, 0.48) * 1.5708); var u = s(q, 0.48, 0.68), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; return -2.77 + 2.3 * e; }
        function head(th) { return [px + Math.cos(th) * R, py + Math.sin(th) * R * flat]; }
        function draw(q, f, al, detail) { var th = ang(q), h = head(th); g.save(); g.translate(h[0], h[1]); g.rotate((th + 1.5708) * 1.25); g.scale(z, z); scytheShape(f, al, t, detail); g.restore(); }
        var born = s(p, 0.1, 0.4), dis = s(p, 0.72, 0.92), th = ang(p), h = head(th), i;
        al.forEach(function (m) { thread(m, a, s(p, 0, 0.28), t, life(p, 0, 0.42), "#ff6fae"); });
        var gp = head(-2.55), gather = life(p, 0, 0.46);
        glow(gp[0], gp[1], 90 * z, "#4c1d95", gather);
        for (i = 0; i < 16 * N; i++) { var u = (rnd(i) + t / 520) % 1, q = i * 2.4 + u * 3.5, d = (1 - u) * 150 * z; glow(gp[0] + Math.cos(q) * d, gp[1] + Math.sin(q) * d, 7, i % 2 ? "#a855f7" : "#1e0538", gather * u); if (i < 6) fly(gp[0] + Math.cos(q + t / 300) * 100 * z, gp[1] + Math.sin(q + t / 300) * 65 * z, 9, t, gather); }
        var trail = s(p, 0.49, 0.54) * (1 - s(p, 0.68, 0.84));
        if (trail > 0) {
          var from = ang(p - 0.11);
          [["#12021f", 58, 0.6, 26], ["#6d28d9", 30, 0.65, 4], ["#c084fc", 13, 0.85, -6], ["#ffffff", 4, 1, -8]].forEach(function (c) {
            for (var j = 1; j <= 16; j++) { var t1 = from + (th - from) * (j - 1) / 16, t2 = from + (th - from) * j / 16, r1 = R + c[3] * z; path([[px + Math.cos(t1) * r1, py + Math.sin(t1) * r1 * flat], [px + Math.cos(t2) * r1, py + Math.sin(t2) * r1 * flat]]); ink(c[0], c[1] * z * j / 16 + 0.5, trail * c[2] * j / 16); }
          });
          for (i = 3; i > 0; i--) draw(p - i * 0.018, 1, trail * (0.32 - i * 0.07), false);
        }
        draw(p, born, s(p, 0.08, 0.14) * (1 - dis), true);
        if (dis > 0 && dis < 1) for (i = 0; i < 26 * N; i++) { var bx = h[0] + (rnd(i) - 0.3) * 200 * z + dis * 50 * rnd(i + 3), by = h[1] + (rnd(i + 9) - 0.4) * 160 * z - dis * 60 * rnd(i + 5); path([[bx, by - 7], [bx + 3, by], [bx, by + 5], [bx - 3, by], [bx, by - 7]]); fill(i % 2 ? "#e2e8f0" : "#a78bfa", 1 - dis); }
        /* cut marks: each appears when the blade passes that target */
        ts.forEach(function (o, n) {
          var passAt = 0.53 + 0.07 * (hi > lo ? (o.x - lo) / (hi - lo) : 0.5), im = s(p, passAt, 0.96); if (im <= 0) return;
          var w = o.r * 2 * out(s(im, 0, 0.12)), th2 = o.r * 0.2 * (1 - im) + 1, vis = 1 - s(im, 0.6, 1);
          [["#2e1065", 3], ["#9333ea", 1.7], ["#faf5ff", 0.7 * (1 - s(im, 0.1, 0.45))]].forEach(function (c) { if (c[1] <= 0) return; g.beginPath(); g.moveTo(o.x - w, o.y + 4); g.quadraticCurveTo(o.x, o.y - th2 * c[1], o.x + w, o.y - 4); g.quadraticCurveTo(o.x, o.y + th2 * c[1], o.x - w, o.y + 4); fill(c[0], vis); });
          for (var j = 0; j < 6; j++) { var x = o.x + (j - 2.5) * o.r * 0.55, dir = j % 2 ? 1 : -1, len = o.r * (0.5 + rnd(n * 7 + j) * 0.5) * out(s(im, 0.05, 0.35)); path([[x, o.y], [x + len * 0.35, o.y + dir * len * 0.4], [x + len * 0.2, o.y + dir * len * 0.65], [x + len * 0.55, o.y + dir * len]]); ink("#a855f7", 3, vis * 0.5); ink("#f3e8ff", 0.9, vis); }
          g.beginPath(); g.ellipse(o.x, o.y, o.r * (1 + 1.4 * out(im)), o.r * (0.25 + 0.4 * out(im)), 0, 0, T); ink("#c4b5fd", 2.5 * (1 - im), 1 - im);
          for (j = 0; j < 11 * N; j++) { var mx = o.x + out(im) * o.r * (0.6 + rnd(j + n) * 2.6), my = o.y + (rnd(j + 20) - 0.5) * o.r * 2.4 * out(im) + im * im * 25; if (j % 3 === 0) fly(mx, my, 9, t, 1 - im, 0.4); else { path([[mx - 7, my], [mx + 6, my - 2]]); ink("#ddd6fe", 2, 1 - im); } }
        });
        keep.forEach(function (r) { g.clearRect(r.left - 1, r.top - 1, r.width + 2, r.height + 2); });
      }
      function frame(now) {
        if (t0 == null) t0 = now; var t = now - t0, p = t / dur, i; if (p >= 1 || !cv.isConnected || !document.body.contains(box)) { cv.remove(); return; }
        if (GaP2.skip(cv, now)) return requestAnimationFrame(frame);
        g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H); g.lineCap = "butt";
        var fade = s(p, 0, 0.1) * (1 - s(p, 0.86, 1));
        if (calm) { ts.forEach(function (o) { sigil(o.x, o.y, o.r * 1.3, 1, 0, fade * 0.7); }); requestAnimationFrame(frame); return; }
        g.globalAlpha = fade * { basic: 0.12, skill: 0.5, skill_enhanced: 0.68, ult: 0.86 }[k]; g.fillStyle = "#07011a"; g.fillRect(0, 0, W, H);
        if (k === "skill") { g.clearRect(0, 0, W, H); scythe(p, t, fade); requestAnimationFrame(frame); return; }
        if (k === "basic") {
          var o = ts[0], go = s(p, 0.22, 0.48), ang = Math.atan2(o.y - a.y, o.x - a.x), hit = s(p, 0.48, 0.95);
          for (i = 0; i < 4; i++) { var q = i * 1.57 + t / 300; fly(a.x + Math.cos(q) * a.r * 1.2, a.y + Math.sin(q) * a.r * 0.8, 10, t, life(p, 0, 0.4)); thread({ x: a.x + Math.cos(q) * a.r * 1.8, y: a.y + Math.sin(q) * a.r * 1.8 }, a, s(p, 0, 0.25), t, life(p, 0, 0.35), V); }
          if (go > 0 && go < 1) { var bx = a.x + (o.x - a.x) * go, by = a.y + (o.y - a.y) * go; fly(bx, by, o.r * 0.6, 0, 1, ang + 1.57); blade(bx, by, o.r * 0.7, ang, 1, 0.8); }
          if (hit > 0) { crack(o.x, o.y, o.r * 1.3, out(s(hit, 0, 0.35)), 1 - hit, 7);
            for (i = 0; i < 12 * N; i++) { var h = i * 2.4, d = o.r * 1.8 * (1 - s(hit, 0.15, 0.7)); if (hit < 0.7) glow(o.x + Math.cos(h) * d, o.y + Math.sin(h) * d, 6, B, 1 - hit); else glow(o.x + Math.cos(h) * o.r * (hit - 0.7) * 2, o.y + Math.sin(h) * o.r * (hit - 0.7) * 2 + (hit - 0.7) * 30, 4, L, (1 - hit) * 3); } }
        } else if (k !== "ult") {
          var strong = k === "skill_enhanced", dest = nw || strong ? { x: (a.x + cx) / 2, y: (a.y + cy) / 2 } : a;
          /* 1 gather: HP threads, spiral petals */
          al.forEach(function (m) { thread(m, dest, s(p, 0, 0.3), t, life(p, 0, 0.45), "#ff6fae"); });
          for (i = 0; i < 24 * N; i++) { var u = s(p, i / 90, 0.38), e = i * 0.9 + u * 5, r = a.r * 3 * (1 - u) + 8; if (u > 0 && u < 1) { if (i % 3) glow(a.x + Math.cos(e) * r, a.y + Math.sin(e) * r * 0.6, 7, i % 2 ? L : S, 1); else fly(a.x + Math.cos(e) * r, a.y + Math.sin(e) * r * 0.6, 9, t, 1); } }
          /* 2 manifest */
          sigil(a.x, a.y + a.r, a.r * 2.4 * out(s(p, 0.15, 0.35)), 0.34, t, life(p, 0.15, 0.7));
          for (i = 0; i < 9 * N; i++) { var v = out(s(p, 0.22 + (i % 3) * 0.05, 0.55)); fly(a.x + (i - 4) * a.r * 0.55, a.y + a.r - v * a.r * (1.6 + (i % 3) * 0.6), 10, t, v * (1 - s(p, 0.55, 0.7))); }
          if (strong) dragon(dest.x, dest.y - U * 0.08, U / 620, t, 0.3 + s(p, 0.1, 0.6) * 0.3, life(p, 0.1, 0.8));
          /* 3 release, 4 impact */
          ts.forEach(function (o, n) {
            var go = s(p, 0.4 + n * 0.02, 0.58), im = s(p, 0.58 + n * 0.02, 0.98), from = strong ? dest : a, ang = Math.atan2(o.y - from.y, o.x - from.x);
            if (strong) beam(from, o, go, life(p, 0.4, 0.78), t);
            else if (go > 0 && go < 1) { thread(from, o, go, t, 1, V); var bx = from.x + (o.x - from.x) * go, by = from.y + (o.y - from.y) * go - Math.sin(go * 3.14) * U * 0.1; fly(bx, by, o.r * 0.9 * (0.4 + go), 0, 1, ang + 1.57); }
            blade(o.x, o.y, o.r * (strong ? 1.6 : 1.2), -0.4, s(p, 0.55, 0.66), life(p, 0.55, 0.8));
            if (strong) blade(o.x, o.y, o.r * 1.4, 2.6, s(p, 0.62, 0.72), life(p, 0.62, 0.84));
            if (im > 0) { crack(o.x, o.y, o.r * 1.8, out(s(im, 0, 0.3)), 1 - im, 30 + n); g.beginPath(); g.ellipse(o.x, o.y, o.r * 2.2 * out(im) + 1, o.r * 1.3 * out(im) + 1, 0, 0, T); ink(L, 4 * (1 - im) + 0.5, 1 - im); soul(o.x, o.y, t, im, o.r * 2); glow(o.x, o.y, o.r * 1.6, S, 1 - s(im, 0, 0.3)); }
          });
        } else {
          var gx = W / 2, gy = H * 0.36, z = U / 560, end = 1 - s(p, 0.84, 0.97);
          for (i = 0; i < 40 * N; i++) { var up = (rnd(i) + t / 2600) % 1; glow(rnd(i + 40) * W, H * (1 - up), 4 + rnd(i) * 4, i % 3 ? L : B, fade * (1 - up)); }
          for (i = 0; i < 8 * N; i++) fly(rnd(i + 2) * W, rnd(i + 9) * H - t * 0.03, 8 + rnd(i) * 8, t, fade * s(p, i * 0.015, 0.15 + i * 0.015));
          sigil(a.x, a.y, a.r * 2.8 * out(s(p, 0.02, 0.2)), 1, t, life(p, 0.02, 0.45));
          gate(gx, gy, U * 0.4 * out(s(p, 0.16, 0.34)), t, s(p, 0.16, 0.2) * end);
          var m = dragon(gx, gy - 20 * z + Math.sin(t / 260) * 5, z, t, p, end);
          if (m) {
            var ch = life(p, 0.55, 0.74);
            for (i = 0; i < 3; i++) { var c = (t / (340 + i * 70) + i * 0.3) % 1; g.beginPath(); g.ellipse(m.x, m.y, U * 0.2 * (1 - c) + 1, U * 0.13 * (1 - c) + 1, i * 0.5, 0, T); ink([S, V, B][i], 2, ch * c); }
            for (i = 0; i < 10 * N; i++) { var an = i * 0.628 + t / 600, f = (t / 280 + rnd(i)) % 1; path([[m.x + Math.cos(an) * U * 0.28 * (1 - f), m.y + Math.sin(an) * U * 0.28 * (1 - f)], [m.x + Math.cos(an) * U * 0.2 * (1 - f), m.y + Math.sin(an) * U * 0.2 * (1 - f)]]); ink(L, 1.5, ch * f); }
            glow(m.x, m.y, U * 0.09 * s(p, 0.55, 0.66), S, ch);
            ts.forEach(function (o, n) { beam(m, o, out(s(p, 0.66 + n * 0.01, 0.73)), life(p, 0.66, 0.87), t); });
          }
          ts.forEach(function (o, n) { var im = s(p, 0.73 + n * 0.01, 1); if (im > 0) { crack(o.x, o.y, o.r * 3, out(s(im, 0, 0.25)), 1 - s(im, 0.5, 1), 60 + n); soul(o.x, o.y, t, im, o.r * 3); } });
          var fl = life(p, 0.72, 0.84); if (fl > 0) { g.globalAlpha = 0.45 * fl; g.fillStyle = L; g.fillRect(0, 0, W, H); }
        }
        if (k === "ult" || k === "skill_enhanced") { g.globalAlpha = life(p, 0.06, 0.5); g.fillStyle = S; g.textAlign = "center"; g.font = "italic 700 " + Math.max(16, Math.min(30, W / 24)) + "px serif"; g.fillText(k === "ult" ? "Netherwing · Death's Gateway" : "Netherwing · Soul Rend", W / 2, H * 0.09); }
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    }
    /* Lightning-Lord's charge on Jing Yuan's card: read-only view of the summon's current hit count. */
    function lordAura(ch, card) {
      if (ch.characterId !== "hsr.jing-yuan") return;
      var s = !ch.defeated && c.lord(ch.instanceId), a = card.jyAura;
      if (!s || !s.active || s.hits == null) { if (a) { a.remove(); card.jyAura = null; } return; }
      if (!a) {
        a = card.jyAura = el("i", "jy-aura", card); a.setAttribute("aria-hidden", "true");
        var one = "M6 92L12 74L5 66L14 50L7 40L15 22L10 8", two = "M94 10L86 24L95 36L85 52L93 64L84 80L92 94", three = "M18 6L34 12L44 4L58 13L68 5L84 11";
        var arc = function (d, k) { return '<g class="a' + k + '"><path d="' + d + '" stroke="#8a4dff" stroke-width="7" opacity=".5"/><path d="' + d + '" stroke="#ffd34d" stroke-width="2.5"/><path d="' + d + '" stroke="#fff" stroke-width=".8"/></g>'; };
        a.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none">' + arc(one, 1) + arc(two, 2) + arc(three, 3) + "</svg><b></b>";
      }
      var tier = s.hits >= s.maxHits ? 4 : s.hits >= 8 ? 3 : s.hits >= 6 ? 2 : s.hits > 3 ? 1 : 0;
      a.setAttribute("data-t", tier); a.classList.toggle("idle", s.canAct === false);
      set(a.querySelector("b"), "⚡×" + s.hits);
      var was = a.jyHits; a.jyHits = s.hits;
      if (was != null && was !== s.hits && a.animate) {
        var f = el("b", "", a); f.textContent = (s.hits > was ? "+" : "−") + Math.abs(s.hits - was) + " ⚡"; f.style.cssText = "right:auto;left:30%;top:40%;font-size:16px";
        f.animate([{ opacity: 1, transform: "scale(1.7)" }, { opacity: 0, transform: "translateY(-30px)" }], { duration: 900 }).onfinish = function () { f.remove(); };
      }
    }
    /* Phase 8E visuals only. Nodes live inside the battle box and remove themselves; no timers or listeners. */
    function changliAura(ch, card) {
      if (ch.characterId !== "wuwa.changli") return;
      var n = ch.defeated ? 0 : c.changli(ch.instanceId), m = ch.metadata || {}, old = +card.getAttribute("data-cl") || 0;
      clArt();
      if (!card.clAura) { card.clAura = el("i", "cl-aura", card); card.clAura.setAttribute("aria-hidden", "true"); card.clAura.innerHTML = '<svg class="cl-mw" viewBox="-200 -150 400 300">' + clWings() + '</svg><em></em>' + '<b></b><b></b><b></b><b></b>'; }
      card.setAttribute("data-cl", n);
      card.setAttribute("data-clb", !ch.defeated && m.clFuaUntil > (m.clTurns || 0) ? 1 : 0);
      var fe = card.clAura.querySelectorAll("b");
      for (var i = 0; i < 4; i++) { fe[i].className = i < n ? "on" : i < old ? "burn" : fe[i].className === "burn" && n <= old ? "burn" : ""; }
      var off = base.CombatVFX && base.CombatVFX.Settings.get() === "off";
      if (n === 4 && old < 4 && !off) { var f = el("u", "cl-flare", card.clAura); if (f.animate) f.animate([{ opacity: 1, transform: "scale(.3)" }, { opacity: 0, transform: "scale(1.8)" }], 650).onfinish = function () { f.remove(); }; else f.remove(); }
      if (off) clClear();
    }
    function brantAura(ch, card) {
      var fr = ch.defeated ? 0 : ch.metadata.frz || 0;
      if (fr && !card.frzT) card.frzT = el("b", "ph-frz", card);
      if (card.frzT) { card.frzT.hidden = !fr; card.frzT.textContent = "✦ Frazzle " + fr + "/5"; }
      if (ch.characterId === "wuwa.phoebe") { var ab = ch.uniqueState.state.values.state === "absolution"; card.classList.toggle("ph-c", !ch.defeated && !ab); card.classList.toggle("ph-a", !ch.defeated && ab); if (!card.phT) card.phT = el("b", "ph-tag", card); card.phT.textContent = ab ? "✠ Absolution" : "❂ Confession"; }
      if (ch.characterId === "original.loico") {
        var lm = ch.metadata || {}, b = card.querySelector(".lc-badge");
        if (!b) { b = document.createElement("div"); b.className = "lc-badge"; b.style.cssText = "font:700 11px sans-serif;color:#e9d5ff;background:#18072ecc;border-radius:6px;padding:2px 4px;text-align:center"; card.appendChild(b); }
        var n = lm.lcN || 0;
        b.textContent = "Nhịp " + "◆".repeat(n) + "◇".repeat(6 - n) + (n >= 6 ? " MAX" : "") + (lm.lcD ? " · Trống " + lm.lcD : "") + (lm.lcLv ? " · Lôi Vũ " + lm.lcLv : "");
        card.style.boxShadow = ch.defeated ? "" : lm.lcLv ? "0 0 0 3px #f5efff, 0 0 22px 8px #a855f7, inset 0 0 24px #6b21c9" : n ? "0 0 " + (4 + n * 3) + "px " + (n >= 6 ? "3px #c084fc" : "#a855f7") : "";
      }
      if (ch.characterId === "wuwa.zani") { var on = !ch.defeated && ch.uniqueState.state.values.state === "inferno"; card.classList.toggle("zn-inf", on); card.classList.toggle("zn-guard", !ch.defeated && !!ch.metadata.zGuard); if (!card.znA) { card.znA = el("i", "zn-aura", card); card.znA.innerHTML = "<b></b><b></b><s></s><s></s><s></s><u></u><u></u><u></u><u></u><u></u><i></i><i></i><i></i><i></i><em></em>"; } if (!card.znT) card.znT = el("b", "zn-tag", card); card.znT.textContent = "☀ Blaze " + (ch.metadata.zBlaze || 0); }
      var zg = ch.defeated ? 0 : ch.metadata.zGuard || 0, sk = !ch.defeated && ch.characterId === "wuwa.shorekeeper";
      if ((zg || sk) && !card.gaTag) { card.gaTag = el("b", "", card); card.gaTag.style.cssText = "position:absolute;right:2px;top:38%;z-index:6;padding:1px 5px;border-radius:8px;background:#000c;color:#ffe58a;font:700 10px sans-serif;pointer-events:none"; }
      if (card.gaTag) { card.gaTag.hidden = !(zg || sk); card.gaTag.textContent = (sk ? (ch.metadata.skSkip ? "🌊 CD" : "🌊 Ready") : "") + (zg ? (sk ? " · " : "") + "🛡 " + zg + "/3" : ""); }
      if (ch.characterId === "genshin.mavuika") {
        var mvOn = !ch.defeated, mvF = mvOn && ch.metadata.mvF, mvC = mvOn && ch.metadata.mvC > 0;
        card.classList.toggle("mv-ring", mvF === "ring"); card.classList.toggle("mv-bike", mvF === "bike"); card.classList.toggle("mv-cru", mvC);
        card.classList.toggle("mv-off", !!(base.CombatVFX && base.CombatVFX.Settings.get() === "off"));
        if (!card.mvA) { card.mvA = el("i", "mvA", card); card.mvA.setAttribute("aria-hidden", "true"); card.mvA.innerHTML = "<b></b><b></b><b></b>"; }
      }
      if (ch.characterId !== "wuwa.brant") return;
      if (!card.brAura) card.brAura = el("i", "br-aura", card);
      var n = ch.defeated ? 0 : ch.uniqueState.bravo.values.stacks || 0, f = ch.defeated ? 0 : ch.metadata.fc || 0;
      card.brAura.textContent = "🔥".repeat(n) + " ⚓" + "◆".repeat(f) + "◇".repeat(3 - f) + (f >= 3 ? " 🐦‍🔥🐺⚓" : "");
      card.brAura.classList.toggle("rdy", f >= 3);
    }
    var vfxSeen = 0;
    function cardMid(t) { if (!cards[t]) return null; var r = cards[t].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    function cardArt(id) { var a = cards[id] && cards[id].card.querySelector(".ga-art img"); return a && !/^data:image\/svg/.test(a.src) ? a.src : ""; }
    function vfxLevel() { return base.CombatVFX ? base.CombatVFX.Settings.get() : "off"; }

    var MV_KINDS = { "mavuika.basic": "basic", "mavuika.skill": "skill", "mavuika.bike": "bike", "mavuika.ult": "ult" };
    /* Crucible covers the two actions after an Ultimate; read from the log, since metadata is already spent. */
    function mvHot(ev) {
      var mine = c.battle.getLog().filter(function (e) { return e.eventType === "ACTION_USED" && e.sourceInstanceId === ev.actorId && e.sequenceNumber < ev.sequence; }).slice(-2);
      return mine.some(function (e) { return e.data && e.data.skillId === "mavuika.ult"; });
    }
    function mavuikaVfx(evs) {
      var last = {};   /* actor -> the cast in this batch: its Ring tick is drawn after it, not instead of it */
      evs.forEach(function (ev) {
        try {
          var ring = ev.eventType === "MV_RING", kind = ring ? "ring" : MV_KINDS[ev.skillId];
          if (!kind) return;
          var hot = kind !== "ult" && mvHot(ev), me = c.battle.getCharacter(ev.actorId);
          /* empowered Basic: bike rush, Crucible cleave, or both */
          if (kind === "basic" && ev.empowered) kind = !hot ? "ride" : me && me.metadata.mvF === "bike" ? "ride" : "crucible";
          var ids = ring ? mvRingTargets(ev) : kind === "skill" ? (ev.enemyTargetIds.length ? ev.enemyTargetIds : ev.enemies) : ev.targetIds, delay = ring ? last[ev.actorId] || 0 : 0;
          if (!ring) last[ev.actorId] = kind === "ult" ? 3200 : kind === "skill" ? 1350 : 900;
          root.GA_MVFX(kind, cardMid(ev.actorId), ids.map(cardMid).filter(Boolean), cards[ev.actorId] && cards[ev.actorId].card.querySelector("img"), delay, { hot: hot, card: cards[ev.actorId] && cards[ev.actorId].card, lite: root.innerWidth < 640 || !/full|high/.test(vfxLevel()) });
        } catch (err) { vfxWarn("err:mavuika", "Mavuika VFX failed", err); }
      });
    }
    /* Living enemies, plus any enemy this Ring tick has just defeated. The event's own target is Mavuika herself. */
    function mvRingTargets(ev) {
      var ids = ev.enemies.slice(), log = c.battle.getLog({ sinceSequence: ev.sequence });
      for (var i = 0; i < log.length; i++) {
        var e = log[i];
        if (e.eventType === "MV_RING" || e.eventType === "ACTION_USED") break;
        if (e.eventType !== "DAMAGE_DEALT" || e.sourceInstanceId !== ev.actorId || !e.data || e.data.label !== "ring") continue;
        (e.targetInstanceIds || []).forEach(function (t) { if (ids.indexOf(t) < 0) ids.push(t); });
      }
      return ids;
    }
    function phoebeVfx(evs) { evs.forEach(function (ev) { root.GA_PFX(ev.skillId, cardMid(ev.actorId), ev.targetIds.map(cardMid).filter(Boolean)); }); }
    function zaniVfx(evs) {
      var lv = vfxLevel();
      evs.forEach(function (ev) {
        var kind = ev.eventType === "TEAM_FOLLOW_UP" ? (ev.data.kind === "last_stand" ? "last" : "counter") : ev.action, from = cardMid(ev.actorId); if (!from) return;
        var ids = kind === "ult" ? ev.enemies : ev.targetIds;
        root.GA_ZFX(kind, { from: from, to: ids.map(cardMid).filter(Boolean), img: cardArt(ev.actorId), lite: root.innerWidth < 640 || (lv !== "full" && lv !== "high"), delay: kind === "last" ? 1000 : 0 });
      });
    }
    function ciFx(evs) {
      var lv = vfxLevel();
      evs.forEach(function (ev) {
        var me = c.battle.getCharacter(ev.actorId); if (!me) return;
        var k = ev.eventType === "ACTION_USED" ? ev.action : ev.eventType.slice(3).toLowerCase();
        function side(mine) { return Object.keys(cards).filter(function (i) { var x = c.battle.getCharacter(i); return x && !x.defeated && (x.teamId === me.teamId) === mine; }).map(cardMid).filter(Boolean); }
        var art = cards[me.instanceId] && cards[me.instanceId].card.querySelector(".ga-art img");
        var hit = k === "ult" || k === "skill" ? side(false) : ev.targetIds.map(cardMid).filter(Boolean);
        root.GA_CIFX(k, { from: cardMid(me.instanceId), hit: hit, allies: side(true), img: art && !/^data:image\/svg/.test(art.src) ? art.src : "", lite: lv !== "full" && lv !== "high" || root.innerWidth < 640 || !!root.GaP2 && root.GaP2.tier() !== "high" });
      });
    }
    function fxNode(host, css, frames, ms, delay, text) {
      var n = document.createElement("div"); n.textContent = text || "";
      n.style.cssText = "position:fixed;pointer-events:none;z-index:31;" + css;
      host.appendChild(n);
      var an = n.animate(frames, { duration: ms, delay: delay || 0, fill: "both", easing: "ease-out" });
      an.onfinish = an.oncancel = function () { n.remove(); };
    }
    function petCounterFx(ch, card) {
      var list = c.battle.getLog({ eventType: "PET_COUNTER" }), last = list.length ? list[list.length - 1].sequenceNumber : 0, seen = card.petSeq;
      card.petSeq = last;
      if (seen === undefined) return;
      list.forEach(function (l) {
        if (l.sequenceNumber <= seen || l.targetInstanceIds[0] !== ch.instanceId) return;
        var to = cardMid(ch.instanceId), from = cardMid(l.sourceInstanceId); if (!to || !from) return;
        var host = card.closest("dialog, #gaBattle") || document.body, d = l.data, calm = vfxLevel() === "off" || vfxReducedMotion();
        var at = function (p, s) { return "translate(" + p.x + "px," + p.y + "px) translate(-50%,-50%) scale(" + s + ")"; };
        if (!calm) {
          fxNode(host, "left:0;top:0;width:26px;height:26px;border-radius:50%;background:#fff;box-shadow:0 0 14px 7px #ff4d6d", [{ transform: at(from, .6) }, { transform: at(to, 1.4) }], 420);
          if (d.shieldAbsorbed > 0) fxNode(host, "left:0;top:0;width:96px;height:96px;border-radius:50%;border:4px solid #7fd4ff;box-shadow:0 0 18px #7fd4ff", [{ transform: at(to, .5), opacity: 1 }, { transform: at(to, 1.3), opacity: 0 }], 500, 400);
        }
        fxNode(host, "left:0;top:0;text-align:center;white-space:pre;font:800 14px sans-serif;color:#fff;text-shadow:0 0 4px #000,0 0 8px #d0003a",
          [{ transform: at(to, 1), opacity: 0 }, { transform: at(to, 1), opacity: 1, offset: .12 }, { transform: at({ x: to.x, y: to.y - 30 }, 1), opacity: 1, offset: .8 }, { transform: at({ x: to.x, y: to.y - 42 }, 1), opacity: 0 }],
          1300, calm ? 0 : 380, "Counter Redirected\n-" + d.damage + (d.shieldAbsorbed > 0 ? "  🛡 -" + d.shieldAbsorbed : ""));
      });
    }
    /* Extra ice layers for Hiyuki's Skill / Ultimate; presentation only, never delays the turn. */
    function hyIce(host, k, tg, lite) {
      if (vfxLevel() === "off" || vfxReducedMotion() || !/^(skill|jade|ult|liberation)$/.test(k)) return;
      var big = k === "ult" || k === "liberation", n = lite ? 5 : 9;
      tg.forEach(function (t) {
        var base = "left:" + t.x + "px;top:" + t.y + "px;";
        var mid = "translate(-50%,-50%) ";
        fxNode(host, base + "width:" + t.w * 1.5 + "px;height:4px;background:linear-gradient(90deg,transparent,#fff,#7fd4ff,transparent);box-shadow:0 0 10px #7fd4ff",
          [{ transform: mid + "rotate(-32deg) scaleX(0)", opacity: 1 }, { transform: mid + "rotate(-32deg) scaleX(1)", opacity: 0 }], 420, 260);
        for (var i = 0; i < n; i++) {
          var r = "rotate(" + i * 360 / n + "deg) ";
          fxNode(host, base + "width:8px;height:22px;background:linear-gradient(#fff,#5bbcff);clip-path:polygon(50% 0,100% 40%,50% 100%,0 40%)",
            [{ transform: mid + r + "translateY(-8px)", opacity: 1 }, { transform: mid + r + "translateY(-" + (big ? 70 : 48) + "px)", opacity: 0 }], 600, 380);
        }
        if (big) for (var j = 0; j < 3; j++) fxNode(host, base + "width:110px;height:110px;border-radius:50%;border:" + (4 - j) + "px solid #bdeaff;box-shadow:0 0 14px #5bbcff",
          [{ transform: mid + "scale(.2)", opacity: 0 }, { transform: mid + "scale(.5)", opacity: 1, offset: .15 }, { transform: mid + "scale(" + (1.5 + j * .35) + ")", opacity: 0 }], 650, 520 + j * 110);
      });
    }
    function ciCardFx(ch, card) {
      petCounterFx(ch, card);
      var asN = ch.alive ? ch.metadata.asC || 0 : 0, asB = card.querySelector(".as-cubes");
      if (!asN) { if (asB) asB.remove(); } else {
        if (!asB) { asB = document.createElement("div"); asB.className = "as-cubes"; asB.style.cssText = "position:absolute;top:4px;right:4px;z-index:6;pointer-events:none;padding:2px 6px;border-radius:6px;background:#16040acc;border:1px solid #e0294f;color:#ff4d6d;font:700 13px/1.2 sans-serif"; if (!card.style.position) card.style.position = "relative"; card.appendChild(asB); }
        var asT = "▣".repeat(asN) + "▢".repeat(3 - asN) + (ch.statusEffects.some(function (e) { return e.effectId === "as_restrict_spd"; }) ? " ⛓" : "");
        if (asB.textContent !== asT) { asB.textContent = asT; asB.title = "Spatial Cube " + asN + "/3"; }
      }
      if (window.AsmodayVFX) window.AsmodayVFX.sync(ch, card);
      if (window.IstarothVFX) window.IstarothVFX.sync(ch, card);
      if (window.NaberiusVFX) window.NaberiusVFX.sync(ch, card);
      if (window.PhrolovaVFX) window.PhrolovaVFX.sync(ch, card);
      if (window.CartVFX) window.CartVFX.sync(ch, card);
      var m = ch.metadata, has = function (id) { return ch.statusEffects.some(function (e) { return e.effectId === id; }); };
      if (!card.ciFx) card.ciFx = ["ci-glass", "ci-wisp", "ci-sig", "ci-pyr"].map(function (n) { return el("i", n, card); });
      var alive = !ch.defeated, res = alive && ch.statusEffects.filter(function (e) { return e.effectId === "ci_pyres"; })[0];
      var was = card.classList.contains("ci-sh");
      card.classList.toggle("ci-sh", alive && m.ciShield > 0 && has("ci_shield"));
      if (was && !card.classList.contains("ci-sh") && alive && m.ciShield > 0 && vfxLevel() !== "off" && !vfxReducedMotion()) { var p = cardMid(ch.instanceId); if (p) root.GA_CIFX("fade", { from: p, hit: [p] }); }
      card.classList.toggle("ci-crk", alive && m.ciShield > 0 && m.ciShield < m.ciFull);
      card.classList.toggle("ci-iz", alive && m.ciIz > 0);
      card.classList.toggle("xl-blade", !!(alive && m.xlB));
      card.classList.toggle("ci-aur", alive && has("ci_cryo"));
      card.classList.toggle("ci-res", !!res);
      card.ciFx[3].textContent = res ? "❄" + res.remainingTurns : "";
      if (m.ciIz > 0 && !card.ciFx[1].firstChild) card.ciFx[1].innerHTML = root.GA_CIFX.spirit(34);
    }
    function brantVfx(evs) {
      var lv = vfxLevel(), W = root.innerWidth, mid = cardMid;
      evs.forEach(function (ev) {
        var me = c.battle.getCharacter(ev.actorId), ids = ev.targetIds; if (!me) return;
        var fua = ev.eventType === "TEAM_FOLLOW_UP";
        var from = mid(me.instanceId); if (!from) return;
        function side(mine) { return Object.keys(cards).filter(function (i) { var x = c.battle.getCharacter(i); return x && !x.defeated && (x.teamId === me.teamId) === mine; }); }
        var hit = ids.filter(function (i) { var x = c.battle.getCharacter(i); return x && x.teamId !== me.teamId; }).map(mid).filter(Boolean);
        if (!hit.length) hit = side(false).map(mid).slice(0, 1);
        var kind = fua ? "fua" : ev.action;
        if (kind === "ult") hit = side(false).map(mid).concat(hit).slice(0, 5);
        if (!hit.length) return;
        var art = cards[me.instanceId].card.querySelector(".ga-art img");
        root.GA_BRFX(kind, { from: from, hit: hit, allies: side(true).map(mid), img: art && !/^data:image\/svg/.test(art.src) ? art.src : "", lite: lv !== "full" && lv !== "high" || W < 640 });
      });
    }
    function fusionVfx() {
      var W = root.innerWidth, H = root.innerHeight, mid0 = { x: W / 2, y: H / 2 };
      function fx(cls, p, from, to, dur, delay, txt) {
        var o = el("div", "br-v br-" + cls, box); o.setAttribute("aria-hidden", "true"); o.style.left = p.x + "px"; o.style.top = p.y + "px"; if (txt) o.textContent = txt;
        if (!o.animate) { o.remove(); return; }
        var T = function (a) { return "translate(-50%,-50%) translate(" + a[0] + "px," + a[1] + "px) rotate(" + a[2] + "deg) scale(" + a[3] + ")"; };
        o.animate([{ transform: T(from), opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 1, offset: .75 }, { transform: T(to), opacity: 0 }], { duration: dur, delay: delay || 0, fill: "both", easing: "ease-in-out" }).onfinish = function () { o.remove(); };
      }
      function burst(p, d) { fx("ring", p, [0, 0, 0, .1], [0, 0, 0, 2.4], 600, d); for (var i = 0; i < (W < 640 ? 6 : 12); i++) { var a = i * 6.283 / (W < 640 ? 6 : 12); fx("ember", p, [0, 0, 0, 1], [Math.cos(a) * 90, Math.sin(a) * 90, 0, .2], 650, d); } }
      function anchor(p, d, k) { fx("anchor", p, [-60, -220, -35, k], [0, 0, 0, k * 1.1], 520, d, "⚓"); burst(p, d + 400); }
      fx("sky", mid0, [0, 0, 0, 1], [0, 0, 0, 1.05], 1700);
      ["🐦‍🔥", "🐺", "⚓"].forEach(function (s, i) { fx("big", mid0, [(i - 1) * W * .45, i === 2 ? -H / 2 : 0, 0, 1], [0, 0, 0, 1.4], 700, 200 + i * 250, s); });
      burst(mid0, 1100);
    }

    /* characterId -> handler. "types" = log events it draws; "needs" = global it calls; "ownUlt" = it has its own Ultimate cinematic. */
    /* ===== Hiyuki VFX: presentation only, never touches battle state ===== */
function hyCard(card, ch) {
  hyHud(card, ch);
  var gc = !ch.defeated && ch.metadata.gc && ch.metadata.gc.n; card.setAttribute("data-gc", gc || 0);
  card.classList.toggle("hy-frz", ch.statusEffects.some(function (e) { return e.effectId === "hiyuki_freeze" || e.effectId === "suisui_freeze"; }));
  if (ch.characterId === "hsr.suisui") card.setAttribute("data-surdef", c.battle.getActiveCharacters(ch.teamId).some(function (z) { return z.characterId === "hsr.hiyuki"; }) ? 2 : 1);
  slLib().deco(card, ch);
  card.classList.toggle("su-buf", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "su_dmg"; }));
  var host = card.closest("#gaBattle"), a = c.actor(); if (!host) return;
  host.setAttribute("data-hyact", a && a.characterId === "hsr.hiyuki" ? (globalThis.gaHy(a).f ? "awk" : "base") : "");
  host.classList.toggle("hy-world", c.battle.getCharacters().some(function (x) { return x.characterId === "hsr.hiyuki" && !x.defeated && globalThis.gaHy(x).f > 0; }));
  var ice = card.querySelector(".hy-ice");
  if (gc) { if (!ice) { ice = card.appendChild(document.createElement("span")); ice.className = "hy-ice"; } ice.style.setProperty("--h", 8 + gc * 7 + "px"); } else if (ice) ice.remove();
  var tag = card.querySelector(".hy-gc");
  if (gc) { if (!tag) { tag = card.appendChild(document.createElement("span")); tag.className = "hy-gc"; } tag.textContent = "❄ Glacio Chafe " + gc + "/6"; } else if (tag) tag.remove();
  if (ch.characterId !== "hsr.hiyuki") return;
  var h = globalThis.gaHy(ch), key = ch.defeated ? "" : [h.d, h.s, h.r.length, h.f, h.v].join("|");
  card.classList.toggle("hy-awk", !ch.defeated && h.f > 0);
  if (card.getAttribute("data-hy") === key && card.querySelector(".hy-orb")) return;
  card.setAttribute("data-hy", key);
  var o = card.querySelector(".hy-orb") || card.appendChild(document.createElement("span")), t = "";
  o.className = "hy-orb" + (h.r.length >= 3 ? " full" : "") + (h.f ? " awk" : "");
  if (!ch.defeated) {
    for (var i = 0; i < h.r.length; i++) t += '<i style="animation-delay:-' + (i * 5 / 3) + 's"></i>';
    for (i = 0; i < h.d; i++) t += '<s style="top:' + (28 + i * 14) + 'px"></s>';
    for (i = 0; i < h.s; i++) t += '<em style="top:' + (24 + i * 24) + 'px"></em>';
    if (h.v && !h.f) t += "<q></q>";
    if (h.f) t += '<span class="hy-run"></span><span class="hy-floor"></span><b>FORECLAIMED SELF ' + "◆".repeat(h.f) + "</b>";
    t += "<u>Dedication " + h.d + "/3 · Blade " + h.s + "/3<br>Snow Rust " + h.r.length + "/3" + (h.v ? " · Inward Vision" : "") + "</u>";
  }
  o.innerHTML = t;
}
/* ===== HiyukiVFX "Glacial Moonblade": canvas, presentation only ===== */
var HiyukiVFX = (function () {
  var TAU = Math.PI * 2, live = [];
  function cl(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function out(x) { x = cl(x); return 1 - Math.pow(1 - x, 3); }
  function env(k, a, b) { return cl(k / (a || .15)) * cl((1 - k) / (b || .3)); }
  function rnd(i, s) { var v = Math.sin(i * 127.1 + (s || 0) * 311.7) * 43758.5453; return v - Math.floor(v); }
  function V(host, lo) {
    var cv = this.cv = document.createElement("canvas"); cv.className = "hyfx"; host.appendChild(cv);
    var dpr = lo ? 1 : Math.min(1.5, window.devicePixelRatio || 1);
    this.W = window.innerWidth; this.H = window.innerHeight; cv.width = this.W * dpr; cv.height = this.H * dpr; cv.style.cssText = "width:100vw;height:100vh";
    this.g = cv.getContext("2d"); this.dpr = dpr; this.lo = lo; this.q = []; this.holes = []; this.end = 0;
  }
  var P = V.prototype;
  P.add = function (z, s, d, f) { this.q.push({ z: z, s: s, d: d, f: f }); this.end = Math.max(this.end, s + d); };
  P.n = function (n) { return this.lo ? Math.ceil(n / 2) : n; };
  P.play = function () {
    var me = this, g = this.g, t0 = 0, raf, timer;
    this.q.sort(function (a, b) { return a.z - b.z; });
    function stop() { cancelAnimationFrame(raf); clearTimeout(timer); me.cv.remove(); me.q = []; var i = live.indexOf(stop); if (i >= 0) live.splice(i, 1); }
    while (live.length > 3) live[0]();
    live.push(stop); timer = setTimeout(stop, this.end + 600);
    raf = requestAnimationFrame(function frame(now) {
      if (!me.cv.isConnected) return stop();
      var t = now - (t0 || (t0 = now)), punched = false;
      g.setTransform(me.dpr, 0, 0, me.dpr, 0, 0); g.clearRect(0, 0, me.W, me.H);
      me.q.forEach(function (o) {
        if (o.z > 0 && !punched) { punched = true; me.punch(t); }
        var k = (t - o.s) / o.d; if (k < 0 || k > 1) return;
        g.save(); o.f(k, t - o.s); g.restore();
      });
      if (t < me.end) raf = requestAnimationFrame(frame); else stop();
    });
  };
  /* cut the cards out of the background layer so moon / circles sit BEHIND them */
  P.punch = function () { var g = this.g; g.save(); g.globalCompositeOperation = "destination-out"; g.globalAlpha = .88; this.holes.forEach(function (r) { g.fillRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h); }); g.restore(); };

  /* ---- shapes ---- */
  P.glow = function (x, y, r, rgb, a) { var g = this.g, q = g.createRadialGradient(x, y, 0, x, y, Math.max(1, r)); q.addColorStop(0, "rgba(" + rgb + "," + cl(a) + ")"); q.addColorStop(1, "rgba(" + rgb + ",0)"); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); };
  P.gem = function (x, y, len, w, ang, a) {
    var g = this.g; g.save(); g.translate(x, y); g.rotate(ang); g.globalAlpha *= cl(a);
    function half(s, c) { g.fillStyle = c; g.beginPath(); g.moveTo(0, -len / 2); g.lineTo(s * w / 2, -len / 4); g.lineTo(s * w / 2, len / 4); g.lineTo(0, len / 2); g.fill(); }
    half(-1, "#eafcff"); half(1, "#6f8fe8"); g.strokeStyle = "#fff"; g.lineWidth = .7; g.beginPath(); g.moveTo(0, -len / 2); g.lineTo(0, len / 2); g.stroke(); g.restore();
  };
  /* pseudo-3D crescent: tilted, squashed, tapered; k = sweep progress */
  P.slash = function (s, d, x, y, R, rot, sq, th, z, col) {
    var me = this, g = this.g;
    this.add(z || 2, s, d, function (k) {
      var head = -1.35 + 2.7 * out(k * 2.4), tail = -1.35 + 2.7 * out(k * 1.5 - .35), N = 22;
      if (head - tail < .02) return;
      g.translate(x, y); g.rotate(rot); g.scale(1, sq); g.globalAlpha = cl((1 - k) * 2.2); g.globalCompositeOperation = "lighter";
      function band(off, w, fill) {
        g.beginPath(); var i, a, r;
        for (i = 0; i <= N; i++) { a = tail + (head - tail) * i / N; g.lineTo(Math.cos(a) * (R + off), Math.sin(a) * (R + off)); }
        for (i = N; i >= 0; i--) { a = tail + (head - tail) * i / N; r = R + off - w * Math.pow(Math.sin(Math.PI * i / N), .8); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        g.fillStyle = fill; g.fill();
      }
      g.translate(-R * .72, 0);
      band(th * .2, th * 1.9, "rgba(92,70,210,.45)"); band(th * .08, th * 1.25, col || "rgba(120,215,255,.85)"); band(0, th * .55, "#fff");
      band(th * .75, th * .14, "rgba(200,190,255,.9)"); band(-th * 1.5, th * .2, "rgba(190,240,255,.8)"); band(-th * 2.2, th * .09, "rgba(255,255,255,.6)");
      for (var i = 0, n = me.n(14); i < n; i++) { var a = tail + (head - tail) * rnd(i, 3), r = R - th * rnd(i, 4) * 2 + k * 40 * rnd(i, 5); me.gem(Math.cos(a) * r, Math.sin(a) * r, 5 + rnd(i, 6) * th * .7, 3 + rnd(i, 7) * 4, a + k * 5, 1); }
    });
  };
  P.gather = function (p, s, d, n, R) {
    var me = this, g = this.g; n = this.n(n);
    this.add(2, s, d, function (k) {
      for (var i = 0; i < n; i++) {
        var u = cl(k * 1.5 - rnd(i, 1) * .5), r = R * (.5 + rnd(i, 2)) * (1 - out(u)), a = rnd(i, 3) * TAU + u * 4.5, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r * .7;
        g.strokeStyle = "rgba(160,220,255," + env(u) * .6 + ")"; g.beginPath(); g.moveTo(x, y); g.lineTo(p.x + Math.cos(a - .3) * r * 1.15, p.y + Math.sin(a - .3) * r * .8); g.stroke();
        me.gem(x, y, 6 + rnd(i, 4) * 9, 3 + rnd(i, 5) * 3, a, env(u));
      }
      me.glow(p.x, p.y, 20 + 40 * k, "210,240,255", env(k) * .8);
    });
  };
  P.burst = function (p, s, n, R, dir) {
    var me = this, g = this.g; n = this.n(n);
    this.add(2, s, 850, function (k, ms) {
      var t = ms / 850;
      for (var i = 0; i < n; i++) {
        var a = dir == null ? rnd(i, 8) * TAU : dir + (rnd(i, 8) - .5) * 2.4, v = R * (.35 + rnd(i, 9)), x = p.x + Math.cos(a) * v * out(t), y = p.y + Math.sin(a) * v * out(t) + 90 * t * t * (.4 + rnd(i, 2));
        if (t < .7) me.gem(x, y, (7 + rnd(i, 4) * 22) * (1 - t * .6), 3 + rnd(i, 5) * 7, a + 1.57 + t * (rnd(i, 6) - .5) * 14, cl((.7 - t) * 4));
        else { g.fillStyle = "rgba(220,245,255," + (1 - t) * 3 + ")"; g.fillRect(x, y, 2, 2); }
      }
      me.glow(p.x, p.y, R * .8, "235,250,255", 1 - k * 5);
    });
  };
  P.mist = function (p, s, d, R) { var me = this; this.add(2, s, d, function (k) { for (var i = 0; i < 6; i++) me.glow(p.x + (rnd(i, 11) - .5) * R * 1.6 + (rnd(i, 12) - .5) * k * 60, p.y + R * .3 - k * 24 * rnd(i, 13), R * (.35 + rnd(i, 14) * .4) * (.7 + k), "170,205,255", env(k, .2, .6) * .3); }); };
  P.cracks = function (p, s, d, R, z) {
    var g = this.g;
    this.add(z || 2, s, d, function (k) {
      var grow = out(k * 3.5);
      g.globalAlpha = cl((1 - k) * 2.5); g.lineCap = "round";
      for (var i = 0; i < 9; i++) {
        var a = i * TAU / 9 + rnd(i, 20) * .5, x = p.x, y = p.y;
        for (var j = 1; j <= 5 && j / 5 <= grow + .2; j++) {
          var aa = a + (rnd(i * 7 + j, 21) - .5) * 1.1, step = R / 5 * (.6 + rnd(i + j, 22) * .7), nx = x + Math.cos(aa) * step, ny = y + Math.sin(aa) * step;
          g.strokeStyle = "rgba(110,130,255,.6)"; g.lineWidth = 6 - j; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); if (j % 2 === 0) g.lineTo(nx + Math.cos(aa + 1) * step * .6, ny + Math.sin(aa + 1) * step * .6); g.stroke();
          g.strokeStyle = "#eefdff"; g.lineWidth = Math.max(.6, 3 - j * .5); g.stroke(); x = nx; y = ny;
        }
      }
    });
  };
  P.spikes = function (p, s, d, size) {
    var me = this;
    this.add(2, s, d, function (k, ms) {
      [0, -1, 1, -2, 2, -3, 3].forEach(function (i, n) { var h = size * (1 - Math.abs(i) * .2) * out((ms - n * 70) / 190); if (h > 1) me.gem(p.x + i * size * .19, p.y + size * .45 - h * .45, h, size * .17, i * .2, cl((1 - k) * 3)); });
    });
  };
  P.wave = function (p, s, R, d) { var g = this.g; this.add(2, s, d || 600, function (k) { g.translate(p.x, p.y); g.scale(1, .5); for (var i = 0; i < 3; i++) { g.strokeStyle = i ? "rgba(150,130,255," + (1 - k) + ")" : "rgba(235,252,255," + (1 - k) + ")"; g.lineWidth = (i ? 3 : 9) * (1 - k) + 1; for (var j = 0; j < 4; j++) { g.beginPath(); g.arc(0, 0, R * out(k) * (1 - i * .14), j * 1.57 + i * .4, j * 1.57 + 1.1 + i * .4); g.stroke(); } } }); };
  /* three magic circles, each with its own geometry, counter-rotating */
  P.circle = function (p, s, d, R) {
    var g = this.g;
    function ring(r) { g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); }
    this.add(0, s, d, function (k, ms) {
      var T = ms / 1000, i, j; g.translate(p.x, p.y); g.scale(1, .38); g.globalAlpha = env(k, .2, .25); g.lineWidth = 1.6;
      g.save(); g.rotate(T * 1.2); g.strokeStyle = "#dff8ff"; var r = R * .45 * out(k * 4); ring(r);
      for (j = 0; j < 2; j++) { g.beginPath(); for (i = 0; i <= 3; i++) g.lineTo(Math.cos(i * TAU / 3 + j * Math.PI) * r, Math.sin(i * TAU / 3 + j * Math.PI) * r); g.stroke(); } g.restore();
      g.save(); g.rotate(-T * .8); g.strokeStyle = "#86c8ff"; r = R * .72 * out(k * 3); ring(r); ring(r * .88);
      for (i = 0; i < 36; i++) { g.rotate(TAU / 36); g.beginPath(); g.moveTo(r * .88, 0); g.lineTo(r, i % 3 ? 0 : 5); g.stroke(); if (i % 6 === 0) g.strokeRect(r - 4, -4, 8, 8); } g.restore();
      g.rotate(T * .45); g.strokeStyle = "#b7a6ff"; r = R * out(k * 2.3); ring(r);
      for (i = 0; i < 8; i++) { g.rotate(TAU / 8); g.beginPath(); g.arc(r, 0, r * .17, 1.57, 4.71); g.stroke(); g.beginPath(); g.arc(r + 5, 0, r * .11, 1.57, 4.71); g.stroke(); }
    });
  };
  P.moon = function (p, s, d, R) {
    var me = this, g = this.g;
    this.add(0, s, d, function (k, ms) {
      var a = env(k, .18, .25), r = R * (.8 + .2 * out(k * 3)), i; me.glow(p.x, p.y, r * 1.8, "120,150,255", a * .45);
      g.translate(p.x, p.y); g.globalAlpha = a;
      var q = g.createLinearGradient(-r, -r, r, r); q.addColorStop(0, "#fff"); q.addColorStop(.5, "#a9dcff"); q.addColorStop(1, "#5b4fc0");
      g.fillStyle = q; g.beginPath(); g.arc(0, 0, r, .35, 5.2); g.bezierCurveTo(-r * .55, -r * .7, -r * .55, r * .5, Math.cos(.35) * r, Math.sin(.35) * r); g.fill();
      g.strokeStyle = "#cfe9ff"; g.lineWidth = 1;
      [1.14, 1.27].forEach(function (m, n) { g.save(); g.rotate(ms / (n ? -2600 : 1900)); g.setLineDash(n ? [2, 9] : [40, 8, 4, 8]); g.beginPath(); g.arc(0, 0, r * m, 0, TAU); g.stroke(); g.restore(); });
      for (i = 0; i < 12; i++) { var an = i * TAU / 12 + ms / 3000; me.gem(Math.cos(an) * r * 1.27, Math.sin(an) * r * 1.27, i % 3 ? 9 : 20, i % 3 ? 4 : 7, an + 1.57, 1); }
      g.strokeStyle = "#fff"; g.beginPath(); for (i = 0; i < 4; i++) { var b = 1.8 + i * .7; g.moveTo(Math.cos(b) * r, Math.sin(b) * r); g.lineTo(Math.cos(b + .12) * r * .82, Math.sin(b + .12) * r * .82); g.lineTo(Math.cos(b - .03) * r * .68, Math.sin(b - .03) * r * .68); } g.stroke();
    });
  };
  /* giant ice blade: two bevels, spine, runes, guard, running light; assembles bottom-up then swings */
  P.blade = function (p, s, d, L, swingAt, tier) {
    var me = this, g = this.g, w = L * .085;
    function poly(c, pts) { g.fillStyle = c; g.beginPath(); pts.forEach(function (v) { g.lineTo(v[0], v[1]); }); g.closePath(); g.fill(); }
    this.add(1, s, d, function (k, ms) {
      var built = out(ms / 750), sw = out((ms - swingAt) / 180), i;
      g.translate(p.x, p.y); g.rotate(-.12 - .5 * out((ms - swingAt + 220) / 220) * (1 - sw) + 2.2 * sw); g.globalAlpha = cl((1 - k) * 5);
      me.glow(0, -L * .5, L * .42, "110,170,255", .35 * built);
      g.save(); g.beginPath(); g.rect(-L, -L * built - 4, L * 2, L * built + L * .2); g.clip();
      poly("#eefcff", [[0, -L], [-w * .7, -L * .82], [-w, -L * .25], [-w * .55, -L * .12], [0, -L * .1]]);
      poly("#6d86e6", [[0, -L], [w * .45, -L * .86], [w * .8, -L * .5], [w * 1.25, -L * .42], [w * .8, -L * .36], [w * .7, -L * .12], [0, -L * .1]]);
      g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -L); g.lineTo(0, -L * .1); g.stroke();
      g.strokeStyle = "rgba(70,60,190,.8)"; g.lineWidth = 1.2; for (i = 0; i < 7; i++) { var y = -L * (.18 + i * .09); g.beginPath(); g.moveTo(-w * .6, y); g.lineTo(-w * .2, y - w * .45); g.lineTo(-w * .45, y - w * .8); g.moveTo(w * .15, y - w * .3); g.lineTo(w * .5, y); g.stroke(); }
      poly("#b7a6ff", [[-w * 2.1, -L * .15], [-w * .4, -L * .1], [0, -L * .135], [w * .4, -L * .1], [w * 2.1, -L * .15], [w * .5, -L * .065], [0, -L * .05], [-w * .5, -L * .065]]);
      poly("#263a78", [[-w * .22, -L * .065], [w * .22, -L * .065], [w * .16, L * .08], [-w * .16, L * .08]]); me.gem(0, L * .11, w, w * .6, 0, 1);
      me.glow(0, -L * (.12 + .88 * (ms / 520 % 1)), w * 1.3, "255,255,255", .9);
      g.restore();
      for (i = 0; i < me.n(16 + (tier || 0) * 6); i++) { var u = out(ms / 750 - rnd(i, 30) * .4), side = i % 2 ? 1 : -1; if (u < 1) me.gem(side * (w + L * (.3 + rnd(i, 31)) * (1 - u)), -L * rnd(i, 32) * u + L * .3 * (1 - u), 8 + rnd(i, 33) * 16, 6, u * 6 * side, cl(u * 3)); }
    });
  };
  P.converge = function (p, s, d) { var g = this.g, W = this.W, H = this.H, n = this.n(24); this.add(1, s, d, function (k) { for (var i = 0; i < n; i++) { var a = i * TAU / n + rnd(i, 40) * .2, R = Math.max(W, H) * .7, u = cl(k * 1.7 - rnd(i, 41) * .7), r1 = R * (1 - u), r2 = R * (1 - cl(u - .2)); g.strokeStyle = "rgba(185,225,255," + env(u) + ")"; g.lineWidth = 1 + i % 3 * .6; g.beginPath(); g.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1); g.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2); g.stroke(); } }); };
  P.dark = function (s, d, a) { var g = this.g, W = this.W, H = this.H; this.add(-1, s, d, function (k) { var q = g.createLinearGradient(0, 0, 0, H), al = env(k, .15, .25) * a; q.addColorStop(0, "rgba(8,10,45," + al + ")"); q.addColorStop(.55, "rgba(24,34,92," + al * .85 + ")"); q.addColorStop(1, "rgba(3,16,40," + al + ")"); g.fillStyle = q; g.fillRect(0, 0, W, H); }); };
  P.snow = function (s, d, n) { var g = this.g, W = this.W, H = this.H; n = this.n(n); this.add(2, s, d, function (k, ms) { for (var i = 0; i < n; i++) { var z = .35 + rnd(i, 50), x = (rnd(i, 51) * W + Math.sin(ms / 700 + i) * 18 * z) % W, y = (rnd(i, 52) * H + ms * .035 * z) % H; g.save(); g.translate(x, y); g.rotate(ms / 900 * z + i); g.globalAlpha = env(k, .15, .35) * cl(z); g.strokeStyle = "#e8f8ff"; g.lineWidth = z; g.beginPath(); for (var j = 0; j < (i % 4 ? 3 : 0); j++) { var a = j * 1.047, r = 4 * z; g.moveTo(-Math.cos(a) * r, -Math.sin(a) * r); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke(); if (!(i % 4)) { g.fillStyle = "#cfe6ff"; g.fillRect(0, 0, 2 * z, 2 * z); } g.restore(); } }); };
  P.flash = function (p, s, a) { var me = this; this.add(3, s, 300, function (k) { me.glow(p.x, p.y, Math.max(me.W, me.H) * .7, "225,242,255", (1 - k) * (1 - k) * (a || .7)); }); };
  /* crystal block forms around target then shatters */
  P.block = function (p, s, hold, R) {
    var g = this.g;
    this.add(2, s, hold, function (k) {
      var h = R * out(k * 2.2); g.translate(p.x, p.y); g.globalAlpha = .72;
      var V = [[0, -1.25], [.55, -.8], [.9, -.15], [.7, .75], [.15, 1.05], [-.65, .85], [-.9, .05], [-.55, -.75]];
      for (var i = 0; i < 8; i++) { var a = V[i], b = V[(i + 1) % 8]; g.fillStyle = ["#e9fbff", "#9fd4ff", "#6e8be4", "#5a5fc4"][i % 4]; g.beginPath(); g.moveTo(.05 * h, -.1 * h); g.lineTo(a[0] * h, a[1] * h); g.lineTo(b[0] * h, b[1] * h); g.fill(); g.strokeStyle = "#fff"; g.stroke(); }
    });
    this.burst(p, s + hold, 34, R * 3.2); this.wave(p, s + hold, R * 3); this.flash(p, s + hold, .45);
  };
  P.impact = function (p, s, size, dir) { this.flash(p, s, .22); this.cracks(p, s, 900, size); this.burst(p, s, 16, size * 1.4, dir); this.wave(p, s, size * 1.3); this.mist(p, s + 150, 900, size * .6); };
  P.label = function (p, s, text) { var g = this.g; this.add(3, s, 1100, function (k) { g.globalAlpha = env(k, .1, .3); g.font = "900 19px system-ui,sans-serif"; g.textAlign = "center"; g.lineWidth = 4; g.strokeStyle = "#14204e"; g.fillStyle = "#ffe39a"; var y = p.y - 62 - 24 * out(k); g.strokeText(text, p.x, y); g.fillText(text, p.x, y); }); };

  /* ---- choreographies (hit moments match the presenter overrides) ---- */
  P.cast = function (kind, me, tg, data) {
    var v = this, p = tg[0], S = Math.min(1.25, Math.max(.75, this.W / 900));
    if (p) var dir = Math.atan2(p.y - me.y, p.x - me.x);
    var wp = { x: me.x + 32, y: me.y - 12 };
    this.holes.push(me); tg.forEach(function (t) { v.holes.push(t); });
    if (kind === "rust") { this.circle({ x: me.x, y: me.y + me.h * .4 }, 0, 1100, 90); this.gather(me, 0, 650, 14, 110); this.moon({ x: me.x, y: me.y - me.h * .42 }, 250, 900, 24 + data.n * 6); if (data.n >= 3) { this.wave(me, 650, 150); this.spikes(me, 600, 800, 90); } return; }
    if (!p) return;
    if (kind === "burst") { this.gather(p, 0, 450, 12, 100); this.block(p, 150, 500, 52 * S); this.cracks(p, 650, 800, 110); return; }
    if (kind === "basic") { this.gather(wp, 0, 380, 14, 90); this.slash(330, 520, p.x, p.y, 92 * S, dir - .65, .55, 21 * S); this.slash(410, 450, p.x, p.y + 12, 74 * S, dir - .2, .34, 7); this.impact(p, 530, 70 * S, dir); this.spikes(p, 540, 650, 48); }
    else if (kind === "basic_enhanced") { this.dark(0, 1500, .5); this.circle({ x: me.x, y: me.y + me.h * .4 }, 0, 1100, 110); this.gather(wp, 0, 420, 24, 140); [-.9, .75, 0].forEach(function (a, i) { v.slash(300 + i * 115, 520, p.x, p.y, (90 + i * 25) * S, a, .42, (17 + i * 6) * S); v.burst(p, 340 + i * 115, 9, 100, a); }); this.impact(p, 560, 100 * S); this.spikes(p, 570, 850, 80); }
    else if (kind === "quickdraw") { this.gather(wp, 0, 260, 8, 60); var g = this.g; this.add(2, 260, 420, function (k) { g.globalAlpha = 1 - k; var a = me.x + (p.x - me.x) * out(k * 5), b = me.y + (p.y - me.y) * out(k * 5); [0, -9, 7].forEach(function (o, i) { g.strokeStyle = i ? "#9a8cff" : "#fff"; g.lineWidth = i ? 1.5 : 5 * (1 - k); g.beginPath(); g.moveTo(me.x, me.y + o); g.lineTo(a + (p.x - me.x) * .25, b + o); g.stroke(); }); }); this.slash(450, 360, p.x, p.y, 120 * S, 1.57, .12, 13); this.impact(p, 530, 60 * S, dir); }
    else if (kind === "jade") { this.dark(0, 1600, .4); this.gather(wp, 0, 750, 20, 130); [-.8, .8].forEach(function (a, i) { v.slash(850 + i * 150, 600, p.x, p.y, 130 * S, dir + a, .5, 24 * S, 2, i ? "rgba(130,255,224,.8)" : null); }); tg.forEach(function (t, i) { v.impact(t, 1350 + i * 80, (i ? 65 : 100) * S); v.spikes(t, 1380 + i * 80, 900, i ? 55 : 90); }); }
    else if (kind === "skill") {
      this.dark(0, 2500, .55); this.circle({ x: me.x, y: me.y + me.h * .4 }, 250, 1400, 135 * S); this.gather(me, 0, 1050, 34, 190);
      this.add(2, 150, 1050, function (k, ms) { for (var i = 0; i < 5; i++) { var a = i * 1.257 + ms / 800; v.gem(me.x + Math.cos(a) * 72, me.y + Math.sin(a) * 34, 34 * out((ms - i * 130) / 250), 11, .15, cl((1 - k) * 6)); } });
      this.add(2, 300, 750, function (k) { v.gem(wp.x, wp.y, 105 * out(k * 2), 15, .65, env(k, .2, .15)); v.glow(wp.x, wp.y, 60, "140,200,255", env(k) * .6); });
      var g2 = this.g; this.add(2, 1020, 340, function (k) { var u = cl(k * 1.1), x = me.x + (p.x - me.x) * u * u, y = me.y + (p.y - me.y) * u * u; g2.translate(x, y); g2.rotate(dir); var q = g2.createLinearGradient(-190, 0, 0, 0); q.addColorStop(0, "rgba(90,80,220,0)"); q.addColorStop(1, "rgba(200,240,255,.85)"); g2.fillStyle = q; g2.beginPath(); g2.moveTo(-190 * u, 0); g2.quadraticCurveTo(-40, -52 * S, 18, -70 * S); g2.quadraticCurveTo(62 * S, 0, 18, 70 * S); g2.quadraticCurveTo(-40, 52 * S, -190 * u, 0); g2.fill(); g2.strokeStyle = "#fff"; g2.lineWidth = 6; g2.beginPath(); g2.moveTo(14, -68 * S); g2.quadraticCurveTo(60 * S, 0, 14, 68 * S); g2.stroke(); for (var i = 0; i < 9; i++) v.gem(-20 - rnd(i, 60) * 160, (rnd(i, 61) - .5) * 90, 9 + rnd(i, 62) * 14, 6, k * 9 + i, 1); });
      tg.forEach(function (t, i) { var at = 1350 + i * 90; v.impact(t, at, (i ? 70 : 125) * S); v.spikes(t, at + 60, 1150, (i ? 65 : 125) * S); });
      this.slash(1340, 480, p.x, p.y, 135 * S, dir - .35, .6, 28 * S); this.snow(0, 2700, 36);
    } else { /* ult + liberation cinematics */
      var lib = kind === "liberation", tier = lib ? data.tier : 0, mo = { x: me.x, y: me.y - me.h * .35 }, W = this.W, H = this.H, c = { x: W / 2, y: H * .45 };
      var bp = { x: me.x + Math.min(me.w * .8, 90), y: me.y + me.h * .2 }, L = Math.min(H * .62, 430) * (lib ? .8 + tier * .12 : .85);
      /* A: frozen silence */ this.dark(0, 4500, .86); this.snow(0, 4600, 80); this.moon(mo, 100, 3900, Math.min(W * .3, H * .2) + 25 + tier * 10); this.circle({ x: me.x, y: me.y + me.h * .42 }, 200, 2600, 150 * S);
      /* B: moonblade */ this.converge({ x: bp.x, y: bp.y - L * .5 }, 650, 950); this.gather(me, 500, 900, 30, 220); this.blade(bp, 700, lib ? 2400 : 1300, L, lib ? 2050 : 1000, tier);
      /* C */ if (!lib) {
        this.slash(1750, 620, p.x, p.y, 190 * S, .85, .5, 42 * S); this.impact(p, 1900, 90, .85);
        this.slash(2150, 620, p.x, p.y, 240 * S, -.04, .2, 34 * S); [-34, 30, 52].forEach(function (o, i) { v.slash(2200 + i * 45, 450, p.x, p.y + o, 170 * S, i * .08 - .1, .14, 9); }); this.burst(p, 2280, 28, 210, 0);
        this.slash(2580, 760, c.x, p.y, Math.max(W, H) * .42, -1.05, .42, 70 * S); this.cracks(c, 2700, 1100, Math.max(W, H) * .32, 1); this.flash(p, 2680, .5);
      } else {
        for (var i = 0; i < tier; i++) this.slash(1500 + i * 210, 520, me.x, me.y, 80 + i * 25, i * 2.1, .6, 14);
        this.slash(2750, 800, p.x, p.y, Math.max(W, H) * (.34 + tier * .05), dir - .25, .45, (55 + tier * 12) * S);
        for (var m = 0; m < tier * 2; m++) this.slash(2850 + m * 60, 450, p.x, p.y + (m % 2 ? 1 : -1) * (20 + m * 7), 150 * S, (m % 2 ? .7 : -.7) + m * .05, .25, 9);
      }
      /* D: frozen world shatter */ this.cracks(p, 2800, 1300, Math.max(W, H) * .55, 0.5);
      tg.forEach(function (t, i) { var at = 3300 + i * 80; v.block(t, 2800 + i * 80, 500, (i ? 48 : 70 + tier * 8) * S); v.spikes(t, at, 900, i ? 60 : 110); if (lib) v.label(t, at, "TRUE " + Math.round(data.tru * (i ? .5 : 1))); });
      this.wave(p, 3300, Math.max(W, H), 900); this.flash(p, 3300, .8);
      /* E: moonlit afterglow */ this.mist(p, 3450, 1200, 110); this.moon({ x: c.x, y: H * .22 }, 3400, 1300, 30);
    }
  };
  return V;
})();
/* ===== Hiyuki VFX rework: sakura iai (presentation only) ===== */
(function(){
var P=HiyukiVFX.prototype,old=P.cast,TAU=Math.PI*2;
function cl(x){return x<0?0:x>1?1:x}
function eo(x){return 1-Math.pow(1-cl(x),3)}
function R(i,s){var v=Math.sin(i*91.7+s*47.3)*43758.5;return v-Math.floor(v)}
function fade(k){return cl(k*7)*cl((1-k)*3)}
/* sakura petals; hang = stop in mid air */
P.petals=function(p,s,d,n,r,hang,z){var me=this;n=me.n(n);me.add(z==null?2:z,s,d,function(k){var g=me.g,u=hang?eo(k*2.5):eo(k);g.globalAlpha=fade(k);
 for(var i=0;i<n;i++){var a=R(i,1)*TAU+u*2,q=r*(.25+R(i,2))*u,sz=4+R(i,3)*6;g.save();g.translate(p.x+Math.cos(a)*q,p.y+Math.sin(a)*q*.65+(hang?0:k*k*40));g.rotate(a*2);g.scale(1,.35+.65*Math.abs(Math.cos(a*3)));
 g.fillStyle=i%3?'#ffb7d0':'#ff6f9f';g.beginPath();g.moveTo(0,sz);g.bezierCurveTo(-sz*1.3,0,-sz*.6,-sz,-sz*.15,-sz*.65);g.lineTo(0,-sz*.4);g.lineTo(sz*.15,-sz*.65);g.bezierCurveTo(sz*.6,-sz,sz*1.3,0,0,sz);g.fill();g.restore()}})};
/* instant iai line: ice edge, white core, pink echo, then splits open */
P.cut=function(p,s,d,len,ang,w){var me=this;me.add(2,s,d,function(k){var g=me.g,h=len*eo(k*9)/2,t=w*(k<.2?1:1-(k-.2)/.8);g.translate(p.x,p.y);g.rotate(ang);
 [[ '#ff86b3',t*.5,w*.9+k*14],['#7fd8ff',t*1.7,0],['#ffffff',t*.6,0]].forEach(function(c){g.fillStyle=c[0];g.beginPath();g.moveTo(-h,c[2]);g.quadraticCurveTo(0,c[2]-c[1],h,c[2]);g.quadraticCurveTo(0,c[2]+c[1],-h,c[2]);g.fill()})})};
/* layered crescent wave with inner ice veins */
P.crescent=function(a,b,s,d,r){var me=this,ang=Math.atan2(b.y-a.y,b.x-a.x);me.add(2,s,d,function(k){var g=me.g,u=eo(k*1.6),q=r*(.45+u*.75);g.globalAlpha=fade(k);g.translate(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u);g.rotate(ang);
 [['rgba(255,120,170,.45)',1.18,-26],['rgba(90,190,255,.7)',1.06,-12],['#c9f4ff',.94,0],['#ffffff',.72,5]].forEach(function(c){var h=q*c[1];g.fillStyle=c[0];g.beginPath();g.moveTo(c[2]-h*.35,-h);g.quadraticCurveTo(c[2]+h*.95,0,c[2]-h*.35,h);g.quadraticCurveTo(c[2]+h*.3,0,c[2]-h*.35,-h);g.fill()});
 g.strokeStyle='#4fa8e8';g.lineWidth=1.2;for(var i=-3;i<=3;i++){g.beginPath();g.moveTo(q*.25,i*q*.17);g.lineTo(q*.1,i*q*.2+7);g.lineTo(-q*.05,i*q*.21);g.stroke()}})};
/* ancient ice sigil */
P.sigil=function(p,s,d,r,z){var me=this;me.add(z||0,s,d,function(k,ms){var g=me.g,q=r*eo(k*4);g.globalAlpha=fade(k);g.translate(p.x,p.y);g.strokeStyle='#bfeeff';g.lineWidth=1.4;
 [1,.8,.42].forEach(function(m,j){g.save();g.rotate(ms/(j%2?-1400:1800));g.beginPath();for(var i=0;i<=12;i++){var a=i*TAU/12,e=i%2?q*m*.82:q*m;g[i?'lineTo':'moveTo'](Math.cos(a)*e,Math.sin(a)*e)}g.stroke();g.restore()});
 for(var i=0;i<6;i++){g.rotate(TAU/6);g.beginPath();g.moveTo(q*.42,0);g.lineTo(q,0);g.moveTo(q*.68,-q*.1);g.lineTo(q*.8,0);g.lineTo(q*.68,q*.1);g.stroke()}})};
/* frozen sakura branches from both screen edges */
P.branches=function(s,d){var me=this;me.add(0,s,d,function(k){var g=me.g,u=eo(k*3);g.globalAlpha=fade(k);g.lineCap='round';
 [-1,1].forEach(function(side){var seed=0;(function br(x,y,a,len,n){if(!n)return;var nx=x+Math.cos(a)*len*u,ny=y+Math.sin(a)*len*u,i=++seed;g.strokeStyle='#8fbfe0';g.lineWidth=n*1.7;g.beginPath();g.moveTo(x,y);g.lineTo(nx,ny);g.stroke();
 if(n<3){g.fillStyle=i%2?'#ffc4da':'#e9fbff';for(var j=0;j<5;j++){g.beginPath();g.arc(nx+Math.cos(j*1.256)*5*u,ny+Math.sin(j*1.256)*5*u,3.5*u,0,TAU);g.fill()}}
 br(nx,ny,a-.5-R(i,4)*.3,len*.74,n-1);br(nx,ny,a+.35+R(i,5)*.3,len*.68,n-1)})(side<0?0:me.W,me.H*.62,side<0?-.45:Math.PI+.45,Math.min(me.W*.16,130),me.lo?4:5)})})};
function poly(g,c,a){g.fillStyle=c;g.beginPath();a.forEach(function(q,i){g[i?'lineTo':'moveTo'](q[0],q[1])});g.fill()}
function line(g,c,w,a){g.strokeStyle=c;g.lineWidth=w;g.lineCap='round';g.beginPath();a.forEach(function(q,i){g[i?'lineTo':'moveTo'](q[0],q[1])});g.stroke()}
/* faceted ice blade pointing +x, length l */
function sword(g,l,w,edge){poly(g,'rgba(120,215,255,.55)',[[0,-w],[l*.72,-w*.8],[l,0],[l*.8,w*.55],[0,w]]);poly(g,edge,[[0,-w],[l*.72,-w*.8],[l,0],[l*.5,-w*.35]]);poly(g,'rgba(255,255,255,.9)',[[0,-2],[l,0],[0,2]]);
 line(g,'#ff9fc4',1.2,[[l*.1,w*.4],[l*.35,w*.1],[l*.6,w*.35],[l*.85,0]]);line(g,'#e8fbff',1,[[l*.3,-w*.8],[l*.4,-w*.2],[l*.33,w*.2]])}
function fly(v,a,b,s,d,draw){v.add(2,s,d,function(k){var g=v.g,u=k*k*(3-2*k);g.translate(a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u);g.rotate(Math.atan2(b.y-a.y,b.x-a.x));g.globalAlpha=cl(k*8)*cl((1-k)*5);draw(g,k)})}
var K={
basic:function(v,o){var p=o.p,r=48*o.S;v.petals(o.me,0,650,12,75);v.gather(o.sh,0,240,8,55);
 v.add(2,120,230,function(k){var g=v.g;g.translate(o.sh.x,o.sh.y);g.rotate(o.d-1.9+eo(k)*1.9);g.globalAlpha=fade(k);sword(g,r*1.5,4,'#fff')});
 fly(v,o.sh,p,280,260,function(g){[[-9,'#ff86b3'],[0,'#dff8ff'],[11,'#6fcdf5']].forEach(function(c,i){line(g,c[1],3-i*.6,[[0,c[0]],[-r,c[0]*1.4],[-r*(2.1-i*.3),c[0]*.6]])});
  poly(g,'#8fdcff',[[-r*.5,-r*1.15],[r*.55,-r*.2],[r*.2,r*.55],[-r*.15,r*.7],[r*.15,r*.1]]);poly(g,'#fff',[[-r*.3,-r*.85],[r*.4,-r*.15],[r*.12,r*.35],[r*.12,0]])});
 v.cut(p,520,300,130*o.S,o.d-.8,8*o.S);o.hit(p,540,38*o.S)},
skill:function(v,o){var p=o.p,L=120*o.S,r=95*o.S;v.dark(0,1900,.38);v.gather(o.sh,0,850,30,170);v.petals(o.me,0,1000,12,120,true);
 v.add(2,350,800,function(k){var g=v.g;g.translate(o.sh.x,o.sh.y);g.rotate(o.d-2.2+(k>.8?(k-.8)*11:0));g.globalAlpha=fade(k);sword(g,L*eo(k*1.6),16*o.S,'#e8fbff')});
 [160,80,0].forEach(function(lag,i){fly(v,o.sh,p,1050+lag,320,function(g,k){g.globalAlpha*=[.3,.55,1][i];g.rotate(-.35+k*.45);
  poly(g,'#55b9f0',[[-r*.35,-r],[r*.55,-r*.45],[r*.75,r*.1],[-r*.35,r],[r*.2,0]]);poly(g,'#eafdff',[[-r*.2,-r*.8],[r*.6,-r*.3],[r*.7,r*.1],[r*.3,0]]);
  for(var j=-2;j<=2;j++)line(g,'#cdf3ff',2,[[r*.1,j*r*.25],[-r*(.6+R(j+3,7)),j*r*.32]])})});
 v.cracks(p,1350,800,150*o.S,2);o.tg.forEach(function(t,i){var at=1350+i*90,z=(i?60:110)*o.S;o.hit(t,at,z);v.spikes(t,at+280,600,z*.7);v.wave(t,at+80,z*1.7,500)})},
basic_enhanced:function(v,o){var p=o.p,me=o.me,sh=o.sh;v.dark(0,1300,.6);
 [0,1,2].forEach(function(i){var c={x:me.x+(i-1)*22,y:me.y-me.h*.62};v.add(2,i*90,260,function(k){var g=v.g,u=eo(k);v.gem(c.x,c.y,20,10,0,1-k);line(g,i<2?'#bfefff':'#fff',i<2?2:4,[[c.x,c.y],[c.x+(sh.x-c.x)*u,c.y+(sh.y-c.y)*u]])})});
 v.add(2,250,200,function(k){line(v.g,'#fff',1.5,[[sh.x-30,sh.y+18],[sh.x-30+60*eo(k),sh.y+18-36*eo(k)]])});
 v.cut(p,450,260,Math.max(v.W,v.H),o.d-.3,6);[-16,19].forEach(function(n){v.cut({x:p.x,y:p.y+n},470,200,v.W*.5,o.d-.3,1.5)});
 /* delayed: space splits into two sliding slabs, then branches */
 v.add(2,690,520,function(k){var g=v.g,s=eo(k)*22*o.S,z=80*o.S;g.translate(p.x,p.y);g.rotate(o.d-.3);g.globalAlpha=1-k;[-1,1].forEach(function(n){g.save();g.translate(n*s,n*s*.6);poly(g,'rgba(150,215,255,.4)',[[-z,n*2],[z,n*2],[z*.45,n*z*.6],[-z*.6,n*z*.45]]);line(g,'#fff',1.5,[[-z,n*2],[z,n*2]]);g.restore()})});
 v.cracks(p,720,650,125*o.S,2);o.hit(p,880,90*o.S);v.flash(p,880,.4);fly(v,p,sh,1050,280,function(g){line(g,'#fff',2,[[0,0],[-70,0]])})},
quickdraw:function(v,o){var p=o.p,sh=o.sh;v.petals(sh,0,380,8,45,false);
 v.add(2,200,220,function(k){var g=v.g,q=14*Math.sin(k*Math.PI);g.translate(sh.x,sh.y);poly(g,'#fff',[[-q,0],[0,-q*.2],[q,0],[0,q*.2]]);poly(g,'#fff',[[0,-q],[q*.2,0],[0,q],[-q*.2,0]])});
 fly(v,sh,p,420,100,function(g){line(g,'#8fdcff',4,[[0,0],[-150,0]]);line(g,'#fff',1.5,[[40,0],[-90,0]])});
 v.add(2,520,330,function(k){var g=v.g,h=95*o.S*eo(k*3),w=4*(1-k);g.translate(p.x,p.y);g.rotate(o.d-1.35);poly(g,'#fff',[[-h,0],[0,-w],[h,0],[0,w]]);
  for(var i=0;i<8;i++){var x=(i-3.5)*h*.24,n=(i%2?1:-1)*(6+eo(k)*34);g.globalAlpha=1-k;poly(g,i%3?'#cdf3ff':'#ff9fc4',[[x,n],[x+3,n+(n>0?16:-16)],[x-3,n+(n>0?5:-5)]])}})},
jade:function(v,o){var p=o.p,me=o.me,L=Math.min(v.W*.6,330),c={x:me.x,y:me.y};v.dark(0,2200,.68);v.branches(100,1800);
 v.add(2,0,850,function(k){var g=v.g;for(var i=0;i<14;i++){var a=i*.9+k*7,q=(1-k)*100+14;v.gem(c.x+Math.cos(a)*q,c.y+me.h*.4-i*9*k,12,6,a,fade(k))}});
 v.add(2,500,1050,function(k,ms){var g=v.g,u=cl((ms-700)/220);g.translate(c.x,c.y);var base=o.d-2.4,ang=base+eo(u)*3.3;g.globalAlpha=fade(k);
  if(u>0){g.fillStyle='rgba(80,240,200,'+(.35*(1-u*.6))+')';g.beginPath();g.arc(0,0,L,base,ang);g.arc(0,0,L*.55,ang,base,true);g.fill()}
  g.rotate(ang);var z=eo(ms/600);sword(g,L*z,30*z,'#b8ffe6')});
 [['#eafffa',44],['#4fe3b4',14]].forEach(function(c,i){v.cut(p,1300+i*60,650,v.W*1.3,.04,c[1])});
 o.tg.forEach(function(t,i){var at=1350+i*90,z=(i?65:130)*o.S;v.cracks(t,at+180,800,z*1.4,2);o.hit(t,at+360,z);v.wave(t,at+360,z*2.2,600)})}};
P.cast=function(kind,me,tg,data){
 if(kind==='rust')return old.call(this,kind,me,tg,data);
 var v=this,p=tg[0],S=Math.min(1.25,Math.max(.75,this.W/900));if(!p)return;
 this.holes.push(me);tg.forEach(function(t){v.holes.push(t)});
 var sheath={x:me.x+28,y:me.y+8},dir=Math.atan2(p.y-me.y,p.x-me.x),W=this.W,H=this.H;
 function shatter(t,at,sz){v.spikes(t,at,800,sz);v.burst(t,at+120,16,sz*1.6,0);v.petals(t,at,900,14,sz*1.5)}
 if(kind==='burst'){ /* Freeze: six-petal ice blossom lock */
  this.sigil(p,0,1300,80*S,2);this.block(p,250,600,54*S);for(var i=0;i<6;i++)this.cut({x:p.x+Math.cos(i*1.047)*30,y:p.y+Math.sin(i*1.047)*30},300+i*55,500,90,i*1.047,7);shatter(p,850,85*S);this.flash(p,850,.45);return}
 if(K[kind])K[kind](this,{me:me,p:p,tg:tg,S:S,d:dir,sh:sheath,hit:shatter});
 else{var lib=kind==='liberation',tier=lib?Math.min(3,data.tier||0):0,c={x:W/2,y:H*.46},D=Math.max(W,H),bp={x:me.x+Math.min(me.w*.8,90),y:me.y+me.h*.2},L=Math.min(H*.62,430)*(.85+tier*.08);
  /* 1: darkness, petals frozen mid air */this.dark(0,4500,.86);this.petals(c,0,3100,70,D*.5,true,0);this.sigil({x:me.x,y:me.y-me.h*.3},150,3000,150*S);
  /* 2: frozen sanctuary, blade forms */this.branches(700,3600);this.snow(600,3900,60);this.converge(bp,800,1100);this.blade(bp,900,2200,L,1850,tier);
  for(var n=0;n<tier;n++){this.cut({x:bp.x,y:bp.y-L*.5},1300+n*300,1700-n*300,L*(1+n*.18),-Math.PI/2,14+n*8);this.sigil(bp,1300+n*300,1500,(45+n*24)*S,2)}
  /* 3: foreclaimed slash */this.cut(c,2850,850,D*1.6,lib?dir-.3:.12,(44+tier*14)*S);this.crescent(me,p,2900,750,(150+tier*25)*S);
  [.75,-.55,1.25].slice(0,lib?3:2).forEach(function(a,i){v.cut(c,3000+i*90,650,D,a,14)});
  this.flash(p,3300,.8);this.cracks(p,3300,1100,D*.45,0);this.wave(p,3300,D,900);this.petals(p,3300,1200,60,D*.4);
  tg.forEach(function(t,i){var at=3300+i*80;shatter(t,at,(i?70:120+tier*12)*S);if(lib)v.label(t,at,'TRUE '+Math.round(data.tru*(i?.5:1)))});
  /* 4: transform, or sheath and dissolve */
  if(lib){this.gather(sheath,3750,500,26,200);this.flash(sheath,4200,.6)}else{this.sigil({x:me.x,y:me.y+me.h*.35},3450,1100,120*S,2);this.circle(me,3450,1000,110*S);this.petals(me,3450,1100,24,110)}}
};
})();
/* HUD: state-driven, so both online clients match */
function hyHud(card,ch){var hy=ch.characterId==='hsr.hiyuki',h=hy?globalThis.gaHy(ch):null,n=ch.defeated?0:(ch.metadata.gc&&ch.metadata.gc.n)||0,m=card.querySelector(':scope>.hy-hud'),s=card.querySelector(':scope>.hy-sig');
 card.classList.toggle('hy-fs',!!(h&&h.f>0&&!ch.defeated));
 if(!n){if(s)s.remove()}else{if(!s){s=card.appendChild(document.createElement('b'));s.className='hy-sig'}if(s.dataset.n!=n){s.dataset.n=n;var p='';for(var i=0;i<n;i++)p+='<path transform="rotate('+i*60+')" d="M0-3C-6-8-4-15-1-14L0-12L1-14C4-15 6-8 0-3Z"/>';s.innerHTML='<svg viewBox="-17 -17 34 34">'+p+(n>3?'<path class="c" d="M-9-6L-2-1L-6 8M2 1L10-4M1 3L5 12"/>':'')+'</svg>'}}
 if(!hy)return;if(!m){m=card.appendChild(document.createElement('div'));m.className='hy-hud';m.innerHTML='<i></i><i></i><i></i><span></span>'}
 var key=h.d+'|'+h.s+'|'+h.r.length;if(m.dataset.k===key)return;var old=m.dataset.d;m.dataset.k=key;m.dataset.d=h.d;m.classList.toggle('full',h.d>=3);m.classList.toggle('rust',h.r.length>0);m.style.setProperty('--r',h.r.length);
 [].forEach.call(m.querySelectorAll('i'),function(e,i){e.className=i<h.d?'on':old!==undefined&&i<+old?'break':''});m.lastChild.textContent='🗡'.repeat(h.s);m.lastChild.className=h.s>=3?'max':''}
function hiyukiFx(evs) {
  evs.forEach(function (ev) {
    var k = ev.eventType === "HY_RUST" ? "rust" : ev.eventType === "HY_BURST" ? "burst" : (ev.skillId || "").slice(7);
    function rect(id) { if (!cards[id]) return null; var r = cards[id].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }
    var me = rect(ev.actorId); if (!me) return;
    var lo = root.innerWidth < 640 || !/full|high/.test(vfxLevel()), d = ev.data || {};
    var v = new HiyukiVFX(cards[ev.actorId].card.closest("dialog, #gaBattle") || document.body, lo);
    var tg = (ev.targetIds || []).map(rect).filter(Boolean);
    v.cast(k, me, tg, { tier: d.hyS || 0, tru: d.hyT || 0, n: d.n || 1 }); v.play();
    hyIce(cards[ev.actorId].card.closest("dialog") || document.body, k, tg, lo);
  });
}
/* ===== SUISUI / LUCILLA VFX (canvas; presentation only) ===== */
function slLib() {
  return slLib.v || (slLib.v = (function () {
  var x, TAU = Math.PI * 2, M = Math;
  function p(t, a, b) { return M.max(0, M.min(1, (t - a) / (b - a))); }
  function win(t, a, b) { return M.min(p(t, a, a + 200), 1 - p(t, b - 300, b)); }
  function al(v) { x.globalAlpha = M.max(0, M.min(1, v)); }
  function path(pts, fill, line, w) { x.beginPath(); pts.forEach(function (q, i) { x[i ? "lineTo" : "moveTo"](q[0], q[1]); }); if (fill) { x.closePath(); x.fillStyle = fill; x.fill(); } if (line) { x.strokeStyle = line; x.lineWidth = w || 1; x.stroke(); } }
  function ring(cx, cy, r, col, w, flat, a0, a1) { if (r <= 0) return; x.beginPath(); x.ellipse(cx, cy, r, r * (flat || 1), 0, a0 || 0, a1 == null ? TAU : a1); x.strokeStyle = col; x.lineWidth = w || 1.5; x.stroke(); }
  /* faceted prism: lit, mid and shadow faces plus a reflection */
  function gem(cx, cy, w, h, rot, c) {
    if (w <= 0) return; x.save(); x.translate(cx, cy); x.rotate(rot || 0);
    var T = [0, -h], B = [0, h], L = [-w, -h * .4], R = [w, -h * .4], l = [-w * .7, h * .45], r = [w * .7, h * .45], m = [0, -h * .25];
    path([T, L, m], c[0]); path([T, m, R], c[1]); path([L, l, B, m], c[1]); path([m, B, r, R], c[2]); path([L, m, R], c[0]);
    path([T, R, r, B, l, L, T], null, "#fff", 1); path([[-w * .5, -h * .35], [-w * .3, h * .35]], null, "#ffffffcc", 1.5); x.restore();
  }
  var ICE = ["#eafffb", "#62dfd0", "#1d6f96"], SIL = ["#ffffff", "#b7bbe6", "#4a3f86"];
  function flake(cx, cy, r, g, rot, col) {
    for (var i = 0; i < 6; i++) { x.save(); x.translate(cx, cy); x.rotate(rot + i * TAU / 6); var L = r * g;
      path([[0, 0], [L, 0]], null, col, 2);
      [.35, .58, .8].forEach(function (k) { if (g > k) { var q = r * k, e = r * (g - k) * .5 * (1.1 - k); path([[q + e, -e], [q, 0], [q + e, e]], null, col, 1.3); } });
      if (g > .9) gem(L, 0, r * .045, r * .1, Math.PI / 2, ICE); x.restore(); }
  }
  function note(cx, cy, s, rot) { x.save(); x.translate(cx, cy); x.rotate(rot || 0); gem(0, 0, s * .5, s * .42, .9, ICE); path([[s * .4, -s * .05], [s * .4, -s * 1.6]], null, "#eafffb", 2); x.beginPath(); x.moveTo(s * .4, -s * 1.6); x.bezierCurveTo(s * 1.4, -s * 1.2, s * .9, -s * .8, s * 1.1, -s * .5); x.strokeStyle = "#7ff0df"; x.lineWidth = 2; x.stroke(); x.restore(); }
  function wave(x0, x1, y, amp, ph, g) { return function (u) { return [x0 + (x1 - x0) * u, y + M.sin(u * 7 + ph) * amp]; }; }
  function staff(f, g, gap) { for (var l = 0; l < 5; l++) { var pts = []; for (var i = 0; i <= 32 * g; i++) { var q = f(i / 32); pts.push([q[0], q[1] + (l - 2) * gap]); } path(pts, null, l === 2 ? "#eafffb" : "#62dfd0", 1.2); } }
  /* three-tier circle; kind "su" = notes and snowflake, "lu" = runes, royal points and crescent */
  function circle(cx, cy, r, flat, t, g, kind) {
    var lu = kind === "lu", c = lu ? "#dfe3ff" : "#a5fff0", c2 = lu ? "#a998f0" : "#4fd6c8";
    x.save(); x.translate(cx, cy); x.scale(1, flat);
    ring(0, 0, r, c, 2, 1, 0, TAU * g); ring(0, 0, r * .84, c2, 1); ring(0, 0, r * .62 * g, c, 1.5); ring(0, 0, r * .36 * g, c2, 1);
    x.font = M.max(8, r * .11) + "px serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = c;
    var gl = lu ? "ᚱᛟᛉᛞᛗᚨᛇᛜ" : "ᛝ✧ᛃ✦ᛋ✧ᛚ✦";
    for (var i = 0; i < 24 * g; i++) { x.save(); x.rotate(t / 1400 + i * TAU / 24); x.fillText(gl[i % 8], 0, -r * .92); x.restore(); }
    x.save(); x.rotate(-t / 900);
    for (var j = 0; j < 8; j++) { x.save(); x.rotate(j * TAU / 8); if (lu) path([[-r * .1, -r * .64], [-r * .05, -r * .8], [0, -r * .7], [r * .05, -r * .8], [r * .1, -r * .64]], null, "#ead9a6", 1.3); else note(0, -r * .72, r * .055); x.restore(); }
    x.restore(); x.rotate(t / 700);
    if (lu) { var st = []; for (var k = 0; k <= 7; k++) { var a = k * 3 * TAU / 7; st.push([M.cos(a) * r * .6, M.sin(a) * r * .6]); } path(st, null, c2, 1); crescent(0, 0, r * .25, 0, c); } else flake(0, 0, r * .56, g, 0, c);
    x.restore();
  }
  function crescent(cx, cy, r, rot, col) { x.save(); x.translate(cx, cy); x.rotate(rot); x.beginPath(); x.arc(0, 0, r, -2.2, 2.2); x.quadraticCurveTo(r * .55, 0, M.cos(-2.2) * r, M.sin(-2.2) * r); x.fillStyle = col; x.fill(); x.restore(); }
  function moon(cx, cy, r, t) {
    var g = x.createRadialGradient(cx - r * .3, cy - r * .35, r * .1, cx, cy, r); g.addColorStop(0, "#fff"); g.addColorStop(.6, "#cfd3f4"); g.addColorStop(1, "#6b62a8");
    x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.fillStyle = g; x.fill();
    for (var i = 0; i < 11; i++) { var a = i * 2.4, d = r * (.15 + (i * 37 % 60) / 90); ring(cx + M.cos(a) * d, cy + M.sin(a) * d, r * (.03 + i % 4 * .022), "#7d77b866", 2); }
    for (var k = 0; k < 6; k++) { var b = k * TAU / 6 + t / 3000; path([[cx, cy], [cx + M.cos(b) * r * .9, cy + M.sin(b) * r * .9], [cx + M.cos(b + 1.05) * r * .6, cy + M.sin(b + 1.05) * r * .6]], null, "#ffffff55", 1); }
    ring(cx, cy, r * 1.12, "#dfe3ff", 2); ring(cx, cy, r * 1.22, "#a998f0", 1, 1, t / 500, t / 500 + 4.5);
  }
  function crown(cx, cy, s) { path([[cx - s, cy + s * .4], [cx - s * 1.1, cy - s * .5], [cx - s * .45, cy - s * .05], [cx, cy - s * .85], [cx + s * .45, cy - s * .05], [cx + s * 1.1, cy - s * .5], [cx + s, cy + s * .4]], "#4a3f86cc", "#ead9a6", 2); crescent(cx, cy, s * .28, -1.57, "#fff"); }
  function thread(a, b, g, bend) { if (g <= 0) return; var pts = []; for (var i = 0; i <= 24 * g; i++) { var u = i / 24; pts.push([a[0] + (b[0] - a[0]) * u + M.sin(u * Math.PI) * bend, a[1] + (b[1] - a[1]) * u - M.sin(u * Math.PI) * M.abs(bend) * .5]); } path(pts, null, "#e8ecff", 1); var e = pts[pts.length - 1]; gem(e[0], e[1], 3, 7, 0, SIL); }
  function shatter(q, t, at, R, pal, n) { var u = p(t, at, at + 650); if (u <= 0 || u >= 1) return; al(1 - u * u); for (var i = 0; i < n; i++) { var a = i * 2.4, d = R * (.4 + i % 3 * .3) * M.sqrt(u); gem(q.x + M.cos(a) * d, q.y + M.sin(a) * d + u * u * 30, 4 + i % 3, 10 + i % 4 * 3, a + u * 4, pal); } }
  function shock(q, t, at, R, col) { for (var i = 0; i < 3; i++) { var u = p(t, at + i * 130, at + i * 130 + 550); if (u > 0 && u < 1) { al(1 - u); ring(q.x, q.y, R * u, col, 4 - i, .7); } } }
  function cracks(q, t, at, R, col) { var g = p(t, at, at + 300); if (!g) return; al(1 - p(t, at + 600, at + 900)); for (var i = 0; i < 7; i++) { var a = i * .9, pts = [[q.x, q.y]]; for (var j = 1; j <= 4; j++) { var d = R * g * j / 4, z = a + (j % 2 ? .18 : -.16); pts.push([q.x + M.cos(z) * d, q.y + M.sin(z) * d * .7]); } path(pts, null, col, 2); path([pts[2], [pts[2][0] + M.cos(a + 1) * R * .2 * g, pts[2][1] + M.sin(a + 1) * R * .2 * g]], null, col, 1); } }
  function sky(W, H, a, c1, c2) { al(a); var g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, c1); g.addColorStop(1, c2); x.fillStyle = g; x.fillRect(0, 0, W, H); }
  function dust(W, H, t, n, col, fall) { x.fillStyle = col; for (var i = 0; i < n; i++) { var z = 1 + i % 3; x.fillRect((i * 137 + M.sin(t / 600 + i) * 14) % W, ((i * 89 + (fall ? t * z * .05 : 0)) % H), z, z); } }
  function play(host, dur, lo, draw) {
    var cv = document.createElement("canvas"), W = innerWidth, H = innerHeight, d = lo ? 1 : M.min(devicePixelRatio || 1, 1.5), t0 = 0, id;
    cv.className = "slfx-cv"; cv.width = W * d; cv.height = H * d; host.appendChild(cv); var ctx = cv.getContext("2d");
    function end() { cancelAnimationFrame(id); clearTimeout(to); cv.remove(); }
    var to = setTimeout(end, dur + 500);
    id = requestAnimationFrame(function step(now) { t0 = t0 || now; var t = now - t0; if (t >= dur || !cv.isConnected) return end(); x = ctx; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, W, H); al(1); draw(t, W, H); id = requestAnimationFrame(step); });
  }

  function suisui(k, me, tg, hy, froze, t, W, H, lo) {
    var R = me.w * .9;
    if (k === "basic") tg.forEach(function (q) {
      al(win(t, 0, 800)); staff(function (u) { var a = u * 4.5 + t / 500; return [me.x + M.cos(a) * R * (1 - u * .3), me.y + M.sin(a) * R * .45 + (u - .5) * 30]; }, p(t, 0, 400), 3);
      for (var i = 0; i < 4; i++) if (t > i * 90) { var a = i * 1.57 + t / 400; al(win(t, i * 90, 850)); note(me.x + M.cos(a) * R, me.y + M.sin(a) * R * .6, 9); }
      var g = p(t, 400, 850), dx = q.x - me.x, dy = q.y - me.y, len = M.hypot(dx, dy) || 1;
      if (g > 0) [["#2fb8b0", 9], ["#7ff0df", 5], ["#fff", 2]].forEach(function (L, n) { var pts = []; for (var i = 0; i <= 40 * g; i++) { var u = i / 40, o = M.sin(u * 18 - t / 70 + n * .5) * 18 * M.sin(u * 3.14); pts.push([me.x + dx * u - dy / len * o, me.y + dy * u + dx / len * o]); } al((1 - p(t, 900, 1150)) * (n ? .95 : .45)); path(pts, null, L[0], L[1]); });
      for (var j = 0; j < 3; j++) { var u = g - j * .18; if (u > 0 && t < 950) { al(.9); note(me.x + dx * u, me.y + dy * u - 16, 8); } }
      al(1 - p(t, 1150, 1500)); if (t > 820) flake(q.x, q.y, q.w * .7, p(t, 820, 1100), t / 2000, "#bffff4");
      shatter(q, t, 1100, q.w, ICE, lo ? 8 : 16); shock(q, t, 850, q.w, "#8ff5e6");
    });
    else if (k === "skill" || k === "enh") {
      var big = k === "enh", o = big ? 700 : 0, end = big ? 3000 : 2100;
      if (big) {
        sky(W, H, win(t, 0, end) * .5, "#06414f", "#0a1b3a");
        var v = [0, 1, 2].map(function (i) { var a = i * TAU / 3 + t / 450; return [me.x + M.cos(a) * R, me.y + M.sin(a) * R * .65]; });
        al(win(t, 0, 1100)); v.forEach(function (c) { gem(c[0], c[1], 11, 25, 0, ICE); ring(c[0], c[1], R * p(t, 150, 900), "#8ff5e6", 1.5); }); flake(me.x, me.y, R * .6, p(t, 500, 900), t / 900, "#fff");
        al(win(t, 500, end) * .7); for (var s = 0; s < 3; s++) { var f = wave(0, W, H * (.14 + s * .1), 22, t / 500 + s * 2); staff(f, p(t, 500 + s * 120, 1300 + s * 120), 5); for (var n = 0; n < (lo ? 2 : 4); n++) { var q2 = f((t / 2600 + n / 4 + s * .1) % 1); note(q2[0], q2[1], 9); } }
      }
      tg.forEach(function (q) {
        var fy = q.y + q.h * .4, r = q.w * (big ? 1.2 : .85);
        al(win(t, o, end) * .5); var gr = x.createRadialGradient(q.x, fy, 2, q.x, fy, r * 1.3); gr.addColorStop(0, "#bffff4"); gr.addColorStop(1, "#3fd8c400"); x.fillStyle = gr; x.beginPath(); x.ellipse(q.x, fy, r * 1.3 * p(t, o, o + 500), r * .45, 0, 0, TAU); x.fill();
        al(win(t, o + 100, end)); if (big) { flake(q.x, q.y - q.h * .1, q.w * 1.25, p(t, o + 150, o + 1100), t / 4000, "#d8fffa"); [1.4, 1.7].forEach(function (m, i) { al(win(t, o + 300 + i * 200, end) * .6); ring(q.x, q.y, q.w * m * p(t, o + 300, o + 900), "#7ff0df", 1); }); al(win(t, o, end)); }
        circle(q.x, fy, r, .34, t, p(t, o + 200, o + 750), "su");
        var suck = p(t, o + 1000, o + 1300);
        for (var i = 0; i < 6; i++) { var a = i * TAU / 6 + .4, g = p(t, o + 450 + i * 60, o + 750 + i * 60); if (g && suck < 1) { al((1 - suck) * (.8 + .2 * M.sin(t / 130 + i))); gem(q.x + M.cos(a) * r * (1 - suck), fy + M.sin(a) * r * .34 - 20 * g - suck * q.h * .4, 7 * g, (20 + i % 2 * 9) * g, 0, ICE); } }
        for (var j = 0; j < (lo ? 5 : 9); j++) { var u = p(t, o + 500 + j * 70, o + 1350 + j * 40); if (u > 0 && u < 1) { var b = j * 1.9 + u * 6; al(1 - u * u); note(q.x + M.cos(b) * q.w * .7, fy - u * q.h * 1.1 + M.sin(b) * 10, 8); } }
        for (var m = 0; m < 2; m++) { var pts = []; for (var z = 0; z <= 30 * p(t, o + 550, o + 1200); z++) { var w = z * .35 + t / 300 + m * 3.14; pts.push([q.x + M.cos(w) * q.w * .62, fy - z / 30 * q.h + M.sin(w) * 9]); } al(win(t, o + 550, end) * .8); path(pts, null, m ? "#ffe9a8" : "#7ff0df", 3); }
        shock(q, t, o + 1250, q.w * (big ? 2.4 : 1.4), "#a5fff0");
        if (big) for (var e = 0; e < 8; e++) { var ea = -3.14 + e * .45, eg = p(t, o + 1250, o + 1600); al(win(t, o + 1250, end) * .85); gem(q.x + M.cos(ea) * q.w * eg, q.y + M.sin(ea) * q.w * eg, 9 * eg, 30 * eg, ea + 1.57, ICE); }
        if (q.id === hy) { al(win(t, o + 900, end)); [-.7, .7].forEach(function (a) { gem(q.x, q.y, 6, q.h * .65 * p(t, o + 900, o + 1200), a, ICE); }); flake(q.x, q.y, q.w * .5, p(t, o + 1100, o + 1500), 0, "#fff"); }
        shatter(q, t, o + 1280, q.w, ICE, lo ? 8 : 14);
      });
    } else {
      sky(W, H, win(t, 0, 3900) * .88, "#041527", "#0b4352");
      for (var a = 0; a < 3; a++) { var f1 = wave(-40, W + 40, H * (.1 + a * .07), 30, t / 700 + a * 2), top = [], bot = []; for (var i = 0; i <= 24; i++) { var c = f1(i / 24); top.push(c); bot.unshift([c[0], c[1] + H * .12]); } al(win(t, 100, 3800) * .17); path(top.concat(bot), a % 2 ? "#6bb8ff" : "#4fffd0"); }
      al(win(t, 0, 3900)); dust(W, H, t, lo ? 40 : 100, "#eafffb", true); circle(me.x, me.y, me.w * 1.3, 1, t, p(t, 100, 700), "su");
      al(win(t, 450, 3300) * .85); var F = wave(0, W, H * .25, H * .06, t / 800), g5 = p(t, 450, 1300); staff(F, g5, H * .022);
      for (var n5 = 0; n5 < (lo ? 6 : 10); n5++) if (t > 750 + n5 * 80) { var c5 = F((n5 + .5) / (lo ? 6 : 10)); note(c5[0], c5[1] + (n5 % 3 - 1) * H * .03, 11); ring(c5[0], c5[1], 30 * p(t % 600, 0, 600), "#8ff5e6", 1); }
      for (var col = 0; col < (lo ? 5 : 9); col++) { var cx = (col + .5) * W / (lo ? 5 : 9), g3 = p(t, 1100 + col * 50, 1600 + col * 50); al(win(t, 1100, 3600) * .55); gem(cx, H, W * .025, H * (.18 + col % 3 * .1) * g3, 0, ICE); }
      al(win(t, 1300, 2950)); flake(W / 2, H * .24, M.min(W, H) * .24 * (1 + .03 * M.sin(t / 130)), p(t, 1300, 2000), t / 5000, "#eafffb"); shatter({ x: W / 2, y: H * .24 }, t, 2900, W * .4, ICE, lo ? 14 : 30);
      [1900, 2150].forEach(function (d) { shock(me, t, d, M.max(W, H) * .7, "#8ff5e6"); });
      tg.forEach(function (q, n) {
        var hit = 2350 + n * 160;
        for (var i = 0; i < 3; i++) { var u = p(t, hit - 400 + i * 70, hit + i * 70); if (u > 0 && u < 1) { var sx = q.x + (i - 1) * 70, sy = H * .1, px = sx + (q.x - sx) * u * u, py = sy + (q.y - sy) * u * u; al(.6); path([[px - (q.x - sx) * .18, py - (q.y - sy) * .18], [px, py]], null, "#a5fff0", 4); al(1); gem(px, py, 9, 34, M.atan2(q.y - sy, q.x - sx) + 1.57, ICE); } }
        cracks(q, t, hit, q.w * 1.3, "#bffff4"); shock(q, t, hit + 80, q.w * 1.6, "#5fe8d8");
        var up = p(t, hit, hit + 250); if (up && t < hit + 600) { al(1); [-.6, -.25, 0, .3, .65].forEach(function (r, i) { gem(q.x + r * q.w * .8, q.y + q.h * .4 - 25 * up, 10, (26 + i % 2 * 18) * up, r * .7, ICE); }); }
        shatter(q, t, hit + 580, q.w * 1.2, ICE, lo ? 9 : 18);
        if (froze[q.id]) { al(win(t, hit + 250, 3900)); path([[q.x - q.w * .55, q.y - q.h * .4], [q.x - q.w * .2, q.y - q.h * .58], [q.x + q.w * .55, q.y - q.h * .45], [q.x + q.w * .6, q.y + q.h * .45], [q.x - q.w * .5, q.y + q.h * .55]], "#8ff5e633", "#eafffb", 2); flake(q.x, q.y, q.w * .4, 1, 0, "#fff"); }
      });
      al(1); shock({ x: W / 2, y: H / 2 }, t, 3250, M.max(W, H) * .8, "#eafffb");
      for (var z5 = 0; z5 < 10; z5++) { var u5 = p(t, 3200, 3900); if (u5 > 0 && u5 < 1) { al(1 - u5); note(W * (z5 + .5) / 10, H * (.5 + z5 % 3 * .1) - u5 * 80, 10); } }
    }
  }

  function lucilla(k, me, tg, hy, t, W, H, lo) {
    var R = me.w * .9;
    function three(cx, cy, conv, al0) { for (var i = 0; i < 3; i++) { var a = i * TAU / 3 + t / 600, d = R * (1 - conv), sx = cx + M.cos(a) * d, sy = cy + M.sin(a) * d * .7; al(al0); ring(sx, sy, 15, "#dfe3ff", 1.5); ring(sx, sy, 19, "#a998f0", 1, 1, t / 200, t / 200 + 4); if (i === 0) crescent(sx, sy, 11, 0, "#fff"); else if (i === 1) crown(sx, sy, 9); else gem(sx, sy, 6, 12, 0, SIL); thread([sx, sy], [cx + M.cos(a + 2.09) * d, cy + M.sin(a + 2.09) * d * .7], 1, 0); } }
    if (k === "basic") tg.forEach(function (q) {
      var g = p(t, 0, 350); al(win(t, 0, 650)); gem(me.x + me.w * .6, me.y, 7 * g, me.h * .6 * g, .45, SIL); path([[me.x + me.w * .35, me.y + me.h * .4], [me.x + me.w * .85, me.y - me.h * .4]], null, "#a998f0", 1);
      var u = p(t, 320, 700), cx = me.x + (q.x - me.x) * u, cy = me.y + (q.y - me.y) * u - M.sin(u * 3.14) * 50, rot = M.atan2(q.y - me.y, q.x - me.x);
      if (u > 0 && t < 900) { for (var i = 3; i >= 0; i--) { al(1 - i * .24); var b = M.max(0, u - i * .08); crescent(me.x + (q.x - me.x) * b, me.y + (q.y - me.y) * b - M.sin(b * 3.14) * 50, q.w * (.55 - i * .05), rot, i ? "#a998f0" : "#fff"); } al(.8); for (var j = -2; j <= 2; j++) path([[cx - (q.x - me.x) * u * .35, cy - (q.y - me.y) * u * .35 + j * 9], [cx, cy + j * 7]], null, "#e8ecff", 1); gem(cx - 20, cy + 14, 4, 10, t / 90, SIL); }
      al(win(t, 700, 1100)); if (t > 700) crescent(q.x, q.y, q.w * .4, -.6, "#dfe3ff"); cracks(q, t, 850, q.w * .7, "#fff"); shatter(q, t, 950, q.w, SIL, lo ? 8 : 16);
      al(win(t, 800, 1700)); circle(q.x, q.y + q.h * .3, q.w * .8, .36, t, p(t, 800, 1150), "lu"); al(p(t, 1200, 1500) * win(t, 800, 1700) * .6); ring(q.x, q.y + q.h * .3, q.w * .72, "#150a30", 7, .36);
    });
    else if (k === "dom") { var h = me; tg.forEach(function (q) {
      al(win(t, 800, 2100)); moon(h.x, h.y - h.h * .5, h.w * .4, t); thread([h.x, h.y - h.h * .5], [h.x + h.w * .4, h.y], p(t, 900, 1200), 30); gem(h.x + h.w * .4, h.y, 8, h.h * .7, .5, SIL);
      var u = p(t, 1200, 1500); for (var i = 3; i >= 0; i--) { al(win(t, 1200, 1900) * (1 - i * .25)); crescent(q.x + i * 14, q.y - i * 10, q.w * 1.1 * u, 2.4 + u, i ? "#8f7fe0" : "#fff"); }
      shatter(q, t, 1420, q.w * 1.4, SIL, lo ? 10 : 22); cracks(q, t, 1420, q.w, "#e8ecff");
    }); }
    else if (k === "skill" || k === "enh") {
      var big = k === "enh", o = big ? 800 : 0, end = big ? 3100 : 2000;
      sky(W, H, win(t, 0, end) * (big ? .6 : .4), "#070b2b", "#1a0f38");
      if (big) { al(win(t, 0, 1000)); three(me.x, me.y, p(t, 450, 850), win(t, 0, 1000)); al(win(t, 750, 1150)); crown(me.x, me.y, R * .45); }
      tg.forEach(function (q) {
        var fy = q.y + q.h * .4, my = q.y - q.h * (big ? .65 : .45), r = q.w * (big ? 1.25 : .9);
        for (var i = 0; i < (lo ? 4 : 7); i++) { var sx = q.x + (i - 3) * q.w * .13, g = x.createLinearGradient(0, 0, 0, fy); g.addColorStop(0, "#a998f000"); g.addColorStop(1, "#e8ecff"); al(win(t, o, end) * (.18 + i % 3 * .1)); path([[sx - 2, 0], [sx + 2, 0], [sx + (i - 3) * 5 + 5, fy], [sx + (i - 3) * 5 - 5, fy]], g); }
        al(win(t, o + 250, end)); moon(q.x, my, q.w * (big ? .85 : .38) * (.6 + .4 * p(t, o + 250, o + 900)), t);
        al(win(t, o + 150, end)); circle(q.x, fy, r, .34, t, p(t, o + 150, o + 850), "lu"); if (big) { circle(q.x, fy + 6, r * 1.45, .34, -t, p(t, o + 400, o + 1100), "lu"); crown(q.x, fy, q.w * .3 * p(t, o + 900, o + 1200)); }
        [-1, -.5, .5, 1].forEach(function (s, i) { al(win(t, o + 600, end)); var b = [q.x + s * r, fy - 10]; thread([q.x, my], b, p(t, o + 600 + i * 70, o + 1000 + i * 70), s * 25); gem(b[0], b[1] - 14 + M.sin(t / 300 + i) * 5, 6, 15, 0, SIL); if (big) { var u = p(t, o + 1000, o + 1400); if (u > 0 && u < 1) gem(b[0] + (q.x - b[0]) * u, b[1] + (q.y - b[1]) * u, 5, 12, u * 4, SIL); } });
        al(win(t, o + 1100, end)); var cs = q.w * .28 * p(t, o + 1100, o + 1400); ring(q.x, q.y, cs * 1.5, "#ead9a6", 1.5); crescent(q.x, q.y, cs, -.5, "#fff");
        shock(q, t, o + 1400, q.w * (big ? 2.3 : 1.3), "#dfe3ff"); shatter(q, t, o + 1420, q.w * 1.2, SIL, lo ? 8 : 16);
        if (q.id === hy) { var sg = p(t, o + 900, o + 1300); al(win(t, o + 900, end)); gem(q.x, q.y - q.h * .15, 9, q.h * .8 * sg, 0, SIL); path([[q.x - q.w * .3, q.y + q.h * .35], [q.x + q.w * .3, q.y + q.h * .35]], null, "#ead9a6", 3); for (var w = 0; w < 3; w++) ring(q.x, q.y + q.h * (.15 - w * .3), 16 * sg, "#a998f0", 1.5, .35); al(win(t, o + 1400, end)); crown(q.x, q.y - q.h * .75, 13); }
      });
    } else {
      var mx = W / 2, my = H * .23, mr = M.min(W, H) * .15, rise = p(t, 150, 1100);
      sky(W, H, win(t, 0, 3900) * .9, "#050722", "#24104a"); al(win(t, 200, 3800)); dust(W, H, t, lo ? 30 : 80, "#fff", false);
      al(win(t, 150, 3600)); moon(mx, my + (1 - rise) * 90, mr * (.6 + .4 * rise), t);
      al(win(t, 800, 3400) * .8); circle(mx, my, mr * 2 * p(t, 800, 1400), 1, t / 2, p(t, 800, 1600), "lu"); ring(mx, my, mr * 2.6, "#a998f0", 1, .35, t / 400, t / 400 + 5);
      var nodes = [[.16, .34], [.34, .12], [.66, .12], [.84, .34]].map(function (n) { return [n[0] * W, n[1] * H]; });
      nodes.forEach(function (n, i) { al(win(t, 1300 + i * 120, 3200)); circle(n[0], n[1], mr * .65, .55, i % 2 ? -t : t, p(t, 1300 + i * 120, 1800 + i * 120), "lu"); gem(n[0], n[1] - mr * .5, 7, 17, 0, SIL); thread(n, [mx, my + mr * 1.6], p(t, 1600, 2000), 0); if (i) thread(nodes[i - 1], n, p(t, 1700, 2100), 20); });
      al(win(t, 1700, 3500)); crown(mx, my + mr * 1.6, mr * .45 * p(t, 1700, 2100));
      tg.forEach(function (q, n) {
        var hit = 2250 + n * 140, f = p(t, hit - 250, hit);
        al(win(t, hit - 250, hit + 500) * .55); path([[q.x - 6, 0], [q.x + 6, 0], [q.x + q.w * .35, q.y * f], [q.x - q.w * .35, q.y * f]], "#cfd3ff");
        if (f > 0 && f < 1) { al(1); gem(q.x, q.y * f * f, 11, 36, 0, SIL); }
        shatter(q, t, hit, q.w * 1.2, SIL, lo ? 9 : 18); shock(q, t, hit, q.w * 1.5, "#dfe3ff"); al(win(t, hit, 3700)); circle(q.x, q.y + q.h * .3, q.w * .85, .36, t, p(t, hit, hit + 300), "lu"); al(p(t, hit + 450, hit + 750) * win(t, hit, 3700) * .7); ring(q.x, q.y + q.h * .3, q.w * .78, "#12072a", 9, .36);
      });
      al(1); var c = { x: mx, y: my }; shock(c, t, 2850, M.max(W, H), "#e8ecff"); cracks(c, t, 2850, M.max(W, H) * .65, "#dfe3ff"); shatter(c, t, 2900, W * .5, SIL, lo ? 16 : 36);
      var gl = win(t, 2800, 3300); if (gl) { al(gl * .45); var gg = x.createRadialGradient(mx, my, mr * .5, mx, my, mr * 4); gg.addColorStop(0, "#fff"); gg.addColorStop(.4, "#a998f0"); gg.addColorStop(1, "#a998f000"); x.fillStyle = gg; x.fillRect(0, 0, W, H); }
    }
  }

  function deco(card, ch) {
    var su = ch.characterId === "hsr.suisui", lu = ch.characterId === "hsr.lucilla", m = ch.metadata || {}, dead = ch.defeated;
    function has(re) { return !dead && ch.statusEffects.some(function (e) { return re.test(e.effectId); }); }
    var n = dead ? 0 : lu ? (m.lu && m.lu.n) || 0 : su ? (m.su && m.su.r != null ? m.su.r : null) : 0;
    if (n === null) n = +card.getAttribute("data-surdef") || 1;
    var f = [has(/^su_(dmg|song)$/), has(/^su_ult$/), !dead && m.gc && m.gc.su && m.gc.n, has(/^su_cd$|^lu_(cd|dom)$/), has(/^lu_(dmg_u|dom_u)$/), has(/^lu_dmg_u$/) && ch.statusEffects.some(function (e) { return e.effectId === "lu_dmg_u" && e.metadata && e.metadata.defIgn > 0; }), has(/^lu_def_/)];
    var sig = [n, su, lu].concat(f.map(Boolean)).join();
    if (card.slSig === sig && (!card.slNode || card.slNode.parentNode === card)) return;
    card.slSig = sig; if (card.slNode) { card.slNode.remove(); card.slNode = null; }
    var h = "", ic = function (cls, t, i) { h += '<b class="' + cls + '" style="--i:' + (i || 0) + '">' + t + "</b>"; };
    var cr = '<svg viewBox="-10 -14 20 28"><path d="M0-14L8-5 5 9 0 14-5 9-8-5Z" fill="#62dfd0" stroke="#fff"/><path d="M0-14L-8-5 0-3Z" fill="#eafffb"/><path d="M0-3L5 9 8-5Z" fill="#1d6f96"/></svg>';
    var mo = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#1a1440cc" stroke="#dfe3ff"/><path d="M15 4a9 9 0 1 0 4 13A8 8 0 0 1 15 4Z" fill="#fff"/></svg>';
    if (su) for (var i = 0; i < n; i++) ic("sl-st s" + i, cr, i);
    if (su && n >= 3) ic("sl-full su", "❄");
    if (lu) for (var j = 0; j < n; j++) ic("sl-st s" + j, mo, j);
    if (lu && n >= 3) { ic("sl-full lu", "♛"); ic("sl-rim lu", ""); }
    if (f[0]) ic("sl-b su b0", "♪"); if (f[1]) ic("sl-b su b1", "𝄞❄"); if (f[2]) ic("sl-gc", cr + cr + cr);
    if (f[0]) ic("sl-rim su", ""); if (f[3]) ic("sl-rim " + (has(/^su_cd$/) ? "su" : "lu"), "");
    if (f[4]) ic("sl-b lu b1", "☾"); if (f[5]) ic("sl-b lu b2", "⚔"); if (f[6]) ic("sl-def", "ᚱ ᛟ ᛉ ᛞ");
    if (!h) return;
    var e = card.slNode = document.createElement("i"); e.className = "sl-deco"; e.setAttribute("aria-hidden", "true"); e.innerHTML = h; card.appendChild(e);
  }
  return { play: play, suisui: suisui, lucilla: lucilla, deco: deco };
  })());
}
function slCast(who, evs) {
  var SL = slLib();
  evs.forEach(function (ev) {
    function rect(id) { if (!cards[id]) return null; var r = cards[id].card.getBoundingClientRect(); return { id: id, x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; }
    var d = ev.data || {}, k = d.k, me = rect(k === "dom" ? d.hy : ev.actorId); if (!me) return;
    var tg = (ev.targetIds || []).map(rect).filter(Boolean), lo = innerWidth < 640 || !/full|high/.test(vfxLevel()), hy = null, froze = {};
    tg.forEach(function (q) { var ch = c.battle.getCharacter(q.id); if (!ch) return; if (ch.characterId === "hsr.hiyuki") hy = q.id; froze[q.id] = ch.statusEffects.some(function (e) { return e.effectId === "suisui_freeze"; }); });
    var dur = { basic: 1700, skill: 2100, enh: 3100, ult: 3900, dom: 2100 }[k] || 1700;
    SL.play(cards[me.id].card.closest("dialog, #gaBattle") || document.body, dur, lo, function (t, W, H) { if (who === "su") SL.suisui(k, me, tg, hy, froze, t, W, H, lo); else SL.lucilla(k, me, tg, hy, t, W, H, lo); });
  });
}
function lucillaFx(evs) { slCast("lu", evs); }
function suisuiFx(evs) { slCast("su", evs); }
function xlFx(evs) {
      var C = { geo: "#ffc933", pyro: "#ff5a2a", hydro: "#2f8cff", cryo: "#8eeaff", electro: "#b06cff" };
      evs.forEach(function (ev) {
        var me = c.battle.getCharacter(ev.actorId), from = cardMid(ev.actorId); if (!me || !from) return;
        var k = ev.eventType === "ACTION_USED" ? ev.action : ev.eventType.slice(3).toLowerCase(), blade = me.metadata.xlB;
        if (ev.skillId === "xilonen.skill") {
          var foe = (ev.enemyTargetIds.length ? ev.enemyTargetIds : ev.enemies).map(cardMid).filter(Boolean);
          root.GA_XLSK(from, foe, me.metadata.xlS || [], cards[ev.actorId].card, root.innerWidth < 640 || !/full|high/.test(vfxLevel())); return;
        }
        var to = ev.targetIds.map(cardMid).filter(Boolean), box = document.createElement("div"), h = "", dur = k === "ult" ? 3000 : 1300;
        box.className = "xlf" + (k === "ult" ? " xlf-dark" : "");
        function add(cls, p, delay, txt, col) { h += '<i class="' + cls + '" style="left:' + p.x + 'px;top:' + p.y + 'px;animation-delay:' + delay + 'ms;--c:' + (col || "#ffc933") + ';--dx:' + (to[0] ? to[0].x - p.x : 0) + 'px;--dy:' + (to[0] ? to[0].y - p.y : 0) + 'px">' + (txt || "") + "</i>"; }
        function boom(p, d) { add("ring", p, d); add("ring", p, d + 130, "", "#35d8c4"); add("crack", p, d); for (var n = -2; n <= 2; n++) add("rock", { x: p.x + n * 22, y: p.y + 24 }, d + Math.abs(n) * 60); }
        if (k === "basic" && !blade) to.forEach(function (p) { [0, 110, 220].forEach(function (d, n) { add("slash s" + n, p, d); }); add("crack", p, 260); });
        else if (k === "basic") {
          add("glyph", from, 0, "✺"); add("skate", from, 200, "◎ ◎");
          to.forEach(function (p) { boom(p, 650); });
        } else if (k === "ult") {
          var W = innerWidth, H = innerHeight, mid = { x: W / 2, y: H * 0.42 }, art = cardArt(ev.actorId);
          var disc = function (x) { var g = '<g transform="translate(' + x + ' 92)"><g class="xlu-disc"><circle r="50" fill="#0c0a09" stroke="#ffc933" stroke-width="4"/><circle r="37" fill="none" stroke="#35d8c4" stroke-dasharray="3 7" stroke-width="3"/><circle r="24" fill="none" stroke="#e0742a" stroke-dasharray="22 9" stroke-width="5"/><path d="M0-48V-20" stroke="#fff3b0" stroke-width="5"/><circle r="9" fill="#ffc933"/></g></g>'; return g; };
          var eq = ""; for (var n = 0; n < 11; n++) eq += '<rect class="xlu-eq" x="' + (133 + n * 9) + '" y="55" width="6" height="42" fill="' + (n % 2 ? "#35d8c4" : "#ffc933") + '" style="animation-delay:-' + (n * 73 % 300) + 'ms"/>';
          add("deck", mid, 0, (art ? '<img src="' + art + '" alt="">' : "") + '<b>OCELOTLICUE POINT!</b><svg viewBox="0 0 364 170"><path d="M30 34L22 2L62 24H302L342 2L334 34L360 60V150L338 166H26L4 150V60Z" fill="#241a10" stroke="#e0a526" stroke-width="5"/><path d="M14 154l12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10 12-10 12 10" fill="none" stroke="#e0742a" stroke-width="3"/>' + disc(70) + disc(294) + eq + '<path d="M140 122h84M182 112v20" stroke="#8a6a20" stroke-width="5"/><circle class="xlu-knob" cx="160" cy="122" r="8" fill="#fff3b0"/></svg>');
          [500, 760, 1020, 1280].forEach(function (d, n) { add("ring big", mid, d, "", n % 2 ? "#35d8c4" : "#ffc933"); ["♪", "♫", "✦"].forEach(function (g, j) { add("num", { x: mid.x + (j - 1) * 130 + n * 18, y: mid.y + 100 - n * 12 }, d + j * 60, g, j % 2 ? "#35d8c4" : "#ffc933"); }); });
          add("flash", { x: W / 2, y: H / 2 }, 1550);
          add("ring huge", mid, 1550); add("ring huge", mid, 1720, "", "#e0742a");
          to.forEach(function (p) {
            boom(p, 1650);
            add("quake", { x: p.x, y: p.y + 70 }, 1600, '<svg viewBox="0 0 200 70"><path d="M100 35L72 28 58 42 20 36 2 50M100 35L128 22 150 30 196 12M100 35L86 54 92 68M100 35L126 48 140 66 180 62M100 35L84 14 50 6" fill="none" stroke="#ffc933" stroke-width="4"/></svg>');
            [-58, -20, 22, 60].forEach(function (dx, n) { add("pillar", { x: p.x + dx, y: p.y + 70 }, 1650 + n * 90); });
          });
        } else if (k === "beat") to.forEach(function (p) { boom(p, 2000 + ev.data.beat * 350); });
        else if (k === "heal") to.forEach(function (p) { add("ring", p, 200, "", "#35d8c4"); add("num", p, 300, "+" + ev.data.healed); ["◆", "✦", "◆"].forEach(function (g, n) { add("gem", { x: p.x + (n - 1) * 34, y: p.y }, 200 + n * 90, g, "#35d8c4"); }); });
        else if (k === "shred") { add("glyph", from, 0, "✺"); (ev.data.els || []).forEach(function (e, n) { to.forEach(function (p) { add("ring", p, 300 + n * 100, "", C[e]); add("num", { x: p.x, y: p.y + n * 18 }, 400, "RES▼ " + e, C[e]); }); }); }
        else if (k === "def") { add("glyph", from, 0, "⬡"); add("num", from, 100, "DEF +20%"); }
        box.innerHTML = h; document.body.appendChild(box); setTimeout(function () { box.remove(); }, dur + 900);
      });
    }
    /* Sparkle: the only place her effects start. sparklePlay() just holds the presentation for the same duration. */
    function sparkleCast(evs) {
      evs.forEach(function (ev) {
        var kind = { "sparkle.basic": "basic", "sparkle.skill": "skill", "sparkle.ult": "ult" }[ev.skillId], me = c.battle.getCharacter(ev.actorId);
        if (!kind || !me) return;
        var ids = kind === "ult" ? c.battle.getActiveCharacters(me.teamId).filter(function (t) { return !t.defeated; }).map(function (t) { return t.instanceId; }) : ev.targetIds;
        function card(id) { return cards[id] && cards[id].card; }
        root.gaSpk.play(kind, card(ev.actorId), ids.map(card).filter(Boolean), box.querySelector('[data-spk-sp="' + me.teamId + '"]'), vfxLevel());
      });
    }
    var VFX_ROUTES = {
      "hsr.evernight": { calm: true, name: "gaKitCast", ownUlt: true, types: ["ACTION_USED"], run: gaKitCast },
      "original.loico": { calm: true, name: "lcCast", ownUlt: true, types: ["ACTION_USED", "LC_DRUM", "LC_FEED", "LC_GAIN", "LC_MAX"], run: lcCast },
      /* drawn by the Lingsha module from synced metadata; this route only claims the cast */
      "hsr.lingsha": { name: "lingsha-vfx", ownUlt: true, types: ["ACTION_USED"], run: function () {} },
      "hsr.hyacine": { calm: true, name: "gaKitCast", ownUlt: true, types: ["ACTION_USED"], run: gaKitCast },
      "hsr.castorice": { calm: true, name: "castoCast", ownUlt: true, types: ["ACTION_USED"], run: castoCast },
      "hsr.lucilla": { calm: true, name: "lucillaFx", ownUlt: true, types: ["LU_CAST"], run: lucillaFx },
      "hsr.suisui": { calm: true, name: "suisuiFx", ownUlt: true, types: ["SU_CAST"], run: suisuiFx },
      "hsr.hiyuki": { calm: true, name: "hiyukiFx", ownUlt: true, types: ["ACTION_USED", "HY_BURST", "HY_RUST"], run: hiyukiFx },
  "genshin.xilonen": { calm: true, name: "xlFx", ownUlt: true, types: ["ACTION_USED", "XL_BEAT", "XL_HEAL", "XL_SHRED", "XL_DEF"], run: xlFx },
      "genshin.mavuika": { name: "GA_MVFX", needs: "GA_MVFX", ownUlt: true, types: ["ACTION_USED", "MV_RING"], run: mavuikaVfx },
      "wuwa.phoebe": { calm: true, name: "GA_PFX", needs: "GA_PFX", ownUlt: true, types: ["ACTION_USED"], run: phoebeVfx },
      "wuwa.zani": { calm: true, name: "GA_ZFX", needs: "GA_ZFX", ownUlt: true, types: ["ACTION_USED", "TEAM_FOLLOW_UP"], run: zaniVfx },
      "genshin.citlali": { calm: true, name: "GA_CIFX", needs: "GA_CIFX", ownUlt: true, types: ["ACTION_USED", "CI_ITZ", "CI_MELT", "CI_CRACK", "CI_SHATTER"], run: ciFx },
      "wuwa.brant": { calm: true, name: "GA_BRFX", needs: "GA_BRFX", ownUlt: true, types: ["ACTION_USED", "TEAM_FOLLOW_UP"], run: brantVfx },
      "wuwa.lupa": { calm: true, name: "lupaCast", ownUlt: true, types: ["ACTION_USED", "TEAM_FOLLOW_UP"], run: lupaCast },
      "wuwa.changli": { calm: true, name: "changliCast", ownUlt: true, types: ["ACTION_USED", "TEAM_FOLLOW_UP"], run: changliCast },
      "wuwa.shorekeeper": { name: "GA_ShoreFX", needs: "GA_ShoreFX", ownUlt: true, types: ["ACTION_USED", "SHORE_EVOLVE", "SHORE_SAVE", "SHORE_TIDE"], run: shoreCast },
      "wuwa.verina": { name: "verinaCast", ownUlt: true, types: ["ACTION_USED", "VERINA_SAVE", "VERINA_PHOTO"], run: verinaCast },
      "genshin.sara": { name: "saraVfx", ownUlt: true, types: ["ACTION_USED", "SARA_SKILL", "SARA_ULT", "SARA_TRINITY", "SARA_STACK"], run: saraVfx },
      "genshin.ronova": { name: "ronovaVfx", ownUlt: true, types: ["ACTION_USED", "DAMAGE_DEALT", "CHARACTER_DEFEATED", "RESOURCE_GAINED"], run: ronovaVfx },
      "genshin.yae": { name: "yaeVfx", ownUlt: true, types: ["ACTION_USED", "YAE_SKILL", "YAE_SAKURA", "YAE_ULT"], run: yaeVfx },
      "wuwa.zhezhi": { name: "GA_BotanicInkVFX", needs: "GA_BotanicInkVFX", ownUlt: true, types: ["ACTION_USED", "ZHEZHI_ASSIST", "ZHEZHI_BLESS"], run: zhezhiCast },
      "hsr.sparkle": { name: "sparkleCast", needs: "gaSpk", ownUlt: true, types: ["ACTION_USED"], run: sparkleCast },
      "hsr.gallagher": { name: "GA_GallagherVFX", needs: "GA_GallagherVFX", ownUlt: true, types: ["ACTION_USED", "CHARACTER_HEALED"], run: gallagherCast }
    };
    function routeOf(id) { return VFX_CUSTOM[id] || VFX_ROUTES[id] || null; }
    function ownCinematic(g) {
      var r = g.actorChar && routeOf(g.actorChar.characterId), lv = vfxLevel();
      return !!(r && r.ownUlt && (!r.needs || root[r.needs]) && lv !== "off" && !(r.calm && vfxReducedMotion()));
    }
    c.ownCinematic = ownCinematic;

    /* Single cursor: every log entry is handled exactly once, however often the screen re-renders. */
    function vfxDispatch() {
      var all = c.battle.getLog(), end = all.length ? all[all.length - 1].sequenceNumber : 0;
      if (end <= vfxSeen) return;
      var fresh = all.filter(function (e) { return e.sequenceNumber > vfxSeen; }); vfxSeen = end;
      saraState(fresh);
      var lv = vfxLevel(), batches = {}, fusion = false;
      fresh.forEach(function (e) {
        var ev = vfxNormalize(e, c.battle), cast = e.eventType === "ACTION_USED", id = ev.characterId;
        if (e.eventType === "FUSION_COMBO") { fusion = true; vfxReport(ev, "fusionVfx"); return; }
        /* Gallagher's sip is a talent heal: the log source can be the ally who attacked */
        if (e.eventType === "CHARACTER_HEALED") { if (ev.data.reason !== "gl_talent") return; id = "hsr.gallagher"; }
        var r = id && routeOf(id);
        if (r && r.types && r.types.indexOf(e.eventType) < 0) return;
        if (!r) {
          if (!cast) return;
          var p = vfxProfile(id), other = VFX_ELSEWHERE[id] || (p && p.impact !== "generic" ? "CombatVFX scene:" + p.impact : null);
          if (other) vfxReport(ev, other);
          else { vfxWarn("none:" + id, "No dedicated VFX for " + id + " / " + ev.skillId + " (generic fallback only)"); vfxReport(ev, "generic fallback", "no handler registered"); }
          return;
        }
        var why = lv === "off" ? "FX level is off" : r.calm && vfxReducedMotion() ? "reduced motion is enabled on this device" : r.needs && !root[r.needs] ? "handler " + r.needs + " is missing" : null;
        if (r.needs && !root[r.needs]) vfxWarn("missing:" + r.needs, "Handler " + r.needs + " is missing for " + id);
        vfxReport(ev, r.name || "custom", why);
        if (!why) (batches[id] || (batches[id] = [])).push(ev);
      });
      var api = { box: box, mid: cardMid, level: lv, battle: c.battle };
      Object.keys(batches).forEach(function (id) { try { routeOf(id).run(batches[id], api); } catch (err) { vfxWarn("err:" + id, "Handler failed for " + id, err); } });
      if (fusion && lv !== "off" && !vfxReducedMotion()) { try { fusionVfx(); } catch (err) { vfxWarn("err:fusion", "Fusion VFX failed", err); } }
    }
    function yaeAura(ch, card) {
      if (ch.characterId !== "genshin.yae") return;
      var m = !ch.defeated && ch.statusEffects.filter(function (e) { return e.effectId === "yae_sk"; })[0], t = m ? m.metadata.t : [], n = t.length, key = n + ":" + t.join();
      var a = card.yaeS; if (!a || !a.isConnected) { a = card.yaeS = el("div", "yae-s", card); a.setAttribute("aria-hidden", "true"); a.dataset.k = ""; }
      card.classList.toggle("yae-max", n === 3);
      if (a.dataset.k === key) return; a.dataset.k = key; a.className = "yae-s n" + n;
      var petals = "", i; for (i = 0; i < 5; i++) petals += '<path transform="rotate(' + i * 72 + ' 20 20)" d="M20 20C10 14 11 4 17 3L20 7 23 3C29 4 30 14 20 20Z"/>';
      a.innerHTML = t.map(function (v) {
        return '<b><svg viewBox="0 0 40 52"><ellipse cx="20" cy="46" rx="17" ry="4.5" fill="none" stroke="#C084FC"/>' + (n === 3 ? '<path d="M20 41L30 49H10Z" fill="none" stroke="#FFD68A"/>' : "") + '<path d="M18 46L19 26H21L22 46Z" fill="#9333EA"/><g class="p" fill="' + (n === 3 ? "#F9A8D4" : "#F472B6") + '">' + petals + '</g>' + (n > 1 ? '<circle class="r" cx="20" cy="20" r="18" fill="none" stroke="#E9D5FF" stroke-dasharray="3 5"/>' : "") + '<circle class="c" cx="20" cy="20" r="' + (3 + n) + '" fill="#FFF1FA"/></svg><small>' + v + "</small></b>";
      }).join("") + (n ? '<em>Lv' + n + "</em>" : "");
    }
    function saraVfx(evs) {
      evs.forEach(function(ev){var x=ev.raw,d=x.data||{},me=x.sourceInstanceId,t=x.targetInstanceIds||[];
        if(x.eventType==="ACTION_USED"&&d.skillId==="sara.basic"&&t[0]) saraPlay("basic",me,t);
        if(x.eventType==="SARA_SKILL") saraPlay("skill",me,t);
        if(x.eventType==="SARA_ULT") saraPlay("ult",me,t,d.allies);
        if(x.eventType==="SARA_STACK") saraPlay("stack",me,d.allies||[],null,d.n);
        if(x.eventType==="SARA_TRINITY") saraPlay("tri",me,t);
      });
    }
    var saraQ=[],saraCv=null,saraBroke={},saraBuffed={};
    function saraState(fresh){
      if(fresh.length>60) return;
      setTimeout(function(){
        var sara={},hit={};
        c.battle.getCharacters().forEach(function(h){if(h.characterId==="genshin.sara")sara[h.instanceId]=1;});
        if(!Object.keys(sara).length) return;
        fresh.forEach(function(e){var t=(e.targetInstanceIds||[])[0],s=e.sourceInstanceId,d=e.data||{};
          if(e.eventType==="DAMAGE_DEALT"){if(sara[t])saraPlay("hurt",t,[t]);if(sara[s])hit[t]=s;}
          if(e.eventType==="CHARACTER_DEFEATED"&&sara[t])saraPlay("death",t,[t]);
          if(e.eventType==="CHARACTER_REVIVED"&&sara[t])saraPlay("revive",t,[t]);
          if(e.eventType==="ACTION_USED"&&/ult/.test(d.skillId||"")&&saraBuffed[s]&&/raiden|yae/.test(d.skillId))saraPlay("syn",s,[s],null,/yae/.test(d.skillId)?1:0);
        });
        c.battle.getCharacters().forEach(function(h){var i=h.instanceId,b=!!(cards[i]&&cards[i].card.classList.contains("broken")),f=h.statusEffects.some(function(e){return /^sara_(atk|cd|edmg)/.test(e.effectId);});
          if(b&&!saraBroke[i]&&hit[i])saraPlay("brk",hit[i],[i]);
          if(!f&&saraBuffed[i])saraPlay("fade",i,[i]);
          saraBroke[i]=b;saraBuffed[i]=f;
        });
      },30);
    }
    function saraPlay(kind,src,ids,allies,n){
      if(vfxLevel()==="off") return;
      function at(i){var r=cards[i]&&cards[i].card.getBoundingClientRect();return r?{x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}:{x:innerWidth/2,y:innerHeight/2,w:90,h:120};}
      var calm=matchMedia("(prefers-reduced-motion:reduce)").matches;
      if(window.GA_P6&&/^(basic|skill|ult)$/.test(kind)){window.GA_P6.play("sara_"+kind,at(src),(ids||[]).map(at),(allies||[]).map(at));return;}
      saraQ.push({kind:kind,m:at(src),t:(ids||[]).map(at),a:(allies||[]).map(at),n:n||0,start:performance.now(),calm:calm,
        dur:calm?700:({basic:1000,skill:2200,ult:5200,tri:1500,stack:1300,brk:900,syn:1400}[kind]||800)});
      if(saraCv) return;
      var cv=saraCv=document.createElement("canvas"),g=cv.getContext("2d");
      cv.className="sara-vfx-layer";cv.setAttribute("aria-hidden","true");
      cv.style.cssText="position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483300";
      document.body.appendChild(cv);
      requestAnimationFrame(function frame(now){
        var W=innerWidth,H=innerHeight,host=document.getElementById("gaBattle");
        if(cv.width!==W||cv.height!==H){cv.width=W;cv.height=H;}
        g.clearRect(0,0,W,H);
        saraQ=saraQ.filter(function(s){return now-s.start<s.dur;});
        if(!saraQ.length||!host||!host.getClientRects().length){saraQ=[];cv.remove();saraCv=null;return;}
        saraQ.forEach(function(s){g.save();saraScene(g,s,Math.max(0,(now-s.start)/s.dur),W,H);g.restore();});
        requestAnimationFrame(frame);
      });
    }
    function saraScene(g,s,p,W,H){
      var V="#a855f7",L="#d8b4fe",D="#3b0764",Y="#ffd66b",C="#fbf5ff",R="#7f1d3a",TAU=Math.PI*2,N=W<700?.5:1,m=s.m,t=s.t,T=t[0]||m,cx=W/2,sy=H*.24,i;
      function q(a,b){return Math.max(0,Math.min(1,(p-a)/(b-a)));}
      function rnd(k){var v=Math.sin(k*91.7)*43758.5;return v-Math.floor(v);}
      function al(a){g.globalAlpha=Math.max(0,Math.min(1,a));}
      function line(P,col,w){g.strokeStyle=col;g.lineWidth=w;g.beginPath();P.forEach(function(v,j){g[j?"lineTo":"moveTo"](v[0],v[1]);});g.stroke();}
      function zap(x1,y1,x2,y2,w,br){var P=[[x1,y1]],dx=x2-x1,dy=y2-y1,len=Math.hypot(dx,dy)||1,j,o;for(j=1;j<10;j++){o=j<9?(Math.random()-.5)*len*.12:0;P.push([x1+dx*j/9-dy/len*o,y1+dy*j/9+dx/len*o]);}
        line(P,"rgba(168,85,247,.35)",w*2.6);line(P,V,w);line(P,C,w*.3);if(br)[3,6].forEach(function(j){var v=P[j];zap(v[0],v[1],v[0]+(Math.random()-.5)*len*.35,v[1]+Math.random()*len*.2,w*.45);});}
      function glow(x,y,r,col){if(r<=0)return;var G=g.createRadialGradient(x,y,0,x,y,r);G.addColorStop(0,col);G.addColorStop(1,"rgba(59,7,100,0)");g.fillStyle=G;g.beginPath();g.arc(x,y,r,0,TAU);g.fill();}
      function feather(x,y,a,l,col){g.save();g.translate(x,y);g.rotate(a);g.fillStyle=col||V;g.beginPath();g.moveTo(-l,0);g.quadraticCurveTo(-l*.2,-l*.42,l,0);g.quadraticCurveTo(-l*.2,l*.28,-l,0);g.fill();line([[-l*1.2,0],[l*.8,0]],L,Math.max(.6,l*.05));g.restore();}
      function circle(x,y,r,sq,rot,col){if(r<=1)return;g.save();g.translate(x,y);g.scale(1,sq);
        [1,.82,.55].forEach(function(k,j){g.save();g.rotate(rot*(j%2?-1:1));g.strokeStyle=j===1?Y:col||V;g.lineWidth=j?1.5:3;g.beginPath();g.arc(0,0,r*k,0,TAU);g.stroke();
          var n=j?6:12,a,z;g.beginPath();for(a=0;a<=n;a++){z=a*TAU/n*(j===2?2:1);g[a?"lineTo":"moveTo"](Math.cos(z)*r*k,Math.sin(z)*r*k);}if(j)g.stroke();
          if(!j)for(a=0;a<12;a++){z=a*TAU/12;line([[Math.cos(z)*r*.87,Math.sin(z)*r*.87],[Math.cos(z+.08)*r*.97,Math.sin(z+.08)*r*.97]],L,3);}g.restore();});g.restore();}
      function wings(x,y,span,open,lit){[-1,1].forEach(function(d){for(var row=0;row<3;row++)for(var j=0;j<9;j++){var u=j/8,a=(-.95+u*.9)*open+(1-open)*1.2+row*.12,r=span*(.25+u*.75)*(1-row*.2),x0=x+d*Math.cos(a)*r*.72,y0=y+Math.sin(a)*r*.6+row*span*.07;
          feather(x0,y0,d>0?a+.9-u*.4:Math.PI-a-.9+u*.4,span*(.09+u*.11)*(1-row*.18),lit*27>row*9+j?[L,V,"#6b21a8"][row]:D);}
          line([[x,y],[x+d*span*.4*open,y-span*.38*open],[x+d*span*.75*open,y-span*.2*open]],L,3);});}
      function bow(x,y,a,r,pull){g.save();g.translate(x,y);g.rotate(a);[[9,"rgba(168,85,247,.4)"],[4,V],[1.5,C]].forEach(function(k){g.strokeStyle=k[1];g.lineWidth=k[0];g.beginPath();g.moveTo(-r*.15,-r);g.quadraticCurveTo(r*.75,0,-r*.15,r);g.stroke();});
          line([[-r*.15,-r],[-r*.15-r*.55*pull,0],[-r*.15,r]],Y,1.5);g.restore();}
      function arrow(x,y,a,l,hot){g.save();g.translate(x,y);g.rotate(a);glow(0,0,l*.45,"rgba(192,132,252,.7)");line([[-l,0],[0,0]],V,7);line([[-l,0],[6,0]],hot?C:L,2.5);g.fillStyle=C;g.beginPath();g.moveTo(16,0);g.lineTo(-6,-8);g.lineTo(-1,0);g.lineTo(-6,8);g.fill();
          for(var j=1;j<4;j++){g.strokeStyle=L;g.lineWidth=1.2;g.beginPath();g.ellipse(-l*j/4,0,3,9+j,0,0,TAU);g.stroke();}feather(-l,-5,.3,12);feather(-l,5,-.3,12);
          zap(-l,-6,0,5,1.5);g.restore();}
      function burst(x,y,u,r){if(u<=0||u>=1)return;al(1-u);glow(x,y,r*(.4+u),"rgba(233,213,255,.9)");for(var j=0;j<3;j++){g.strokeStyle=[C,V,Y][j];g.lineWidth=(3-j)*2*(1-u)+1;g.beginPath();g.arc(x,y,r*(u*1.4-j*.15>0?u*1.4-j*.15:0),0,TAU);g.stroke();}
          for(j=0;j<8*N+3;j++){var a=j*2.4,d=r*(.3+u*1.5);zap(x,y,x+Math.cos(a)*r*(.5+u),y+Math.sin(a)*r*(.5+u),1.6);feather(x+Math.cos(a)*d,y+Math.sin(a)*d+u*u*30,a+u*5,9);}al(1);}
      function rise(x,y,r,u,n){for(var j=0;j<n*N;j++){var v=(u*1.6+rnd(j))%1;feather(x+(rnd(j+7)-.5)*r*2,y+r-v*r*2.2,-1.57+Math.sin(v*6+j),5+rnd(j+3)*6);}}
      if(s.calm){al(1-p);circle(T.x,T.y,60,.4,0);return;}
      if(s.kind==="basic"){var an=Math.atan2(T.y-m.y,T.x-m.x),ch=q(.15,.42),f=q(.45,.68);
        if(p<.5){al(1-q(.45,.5));circle(m.x,m.y,48,.45,p*6);rise(m.x,m.y,45,p,10);bow(m.x,m.y,an,46,ch);glow(m.x,m.y,30+25*ch,"rgba(168,85,247,.6)");al(ch+.2);}
        if(p>=.2&&p<.68){var x=m.x+(T.x-m.x)*f,y=m.y+(T.y-m.y)*f;al(1);if(f>0){line([[m.x,m.y],[x,y]],"rgba(168,85,247,.45)",9);zap(m.x,m.y,x,y,1.5,N>.7);for(i=1;i<8*N;i++)feather(x-Math.cos(an)*i*18,y-Math.sin(an)*i*18+Math.sin(i*3+p*30)*9,an,8-i*.6);}arrow(x,y,an,55,ch>.7);}
        burst(T.x,T.y,q(.68,1),55);}
      else if(s.kind==="skill"){var out=1-q(.88,1);al(out);
        if(p<.62){circle(m.x,m.y+m.h*.35,90*q(0,.15),.38,p*7);wings(m.x,m.y-10,125,q(.04,.26),q(.2,.42));rise(m.x,m.y,70,p,16);var o=q(.2,.4);
          for(i=0;i<6*N;i++)if(p<.42)zap(m.x+Math.cos(i*1.1)*260,m.y+Math.sin(i*1.1)*200,m.x,m.y,1.6);
          glow(m.x,m.y-85,45*o,"rgba(233,213,255,.95)");circle(m.x,m.y-85,34*o,.4,-p*14);circle(m.x,m.y-85,28*o,1,p*11);}
        var f2=q(.38,.6),kx=(m.x+T.x)/2,ky=Math.min(m.y,T.y)-150,bz=function(u){return[(1-u)*(1-u)*m.x+2*u*(1-u)*kx+u*u*T.x,(1-u)*(1-u)*m.y+2*u*(1-u)*ky+u*u*(T.y-40)];};
        if(p>=.38&&p<.72){var P=[],j;for(j=0;j<=14;j++)P.push(bz(f2*j/14));line(P,"rgba(168,85,247,.4)",10);line(P,L,2);var h=bz(f2);feather(h[0],h[1],1.57+(1-f2)*6,28,L);glow(h[0],h[1],35+40*q(.6,.72),"rgba(216,180,254,.8)");zap(h[0],h[1],h[0],T.y+T.h*.4,1.4);if(p>.6)circle(T.x,T.y+T.h*.3,75,.38,p*20,R);}
        var hitp=q(.7,.82);if(p>=.7&&p<.86){al(1-q(.76,.86));zap(T.x,0,T.x,T.y+20,11,true);}
        burst(T.x,T.y,q(.71,.92),90);al(out);circle(T.x,T.y+T.h*.4,55*hitp,.35,p*5,Y);
        if(p>.76){var d2=q(.76,.94);feather(T.x,T.y-90+90*d2,1.57,24*(1-d2*.6),Y);for(i=0;i<10*N;i++)feather(T.x+(rnd(i)-.5)*70,T.y-60+((d2+rnd(i+2))%1)*90,1.57,6);}}
      else if(s.kind==="ult"){var out2=1-q(.9,1),dom=q(0,.08)*out2,drop=q(.49,.54);
        al(dom*.74);g.fillStyle="#10031f";g.fillRect(0,0,W,H);al(dom);
        for(i=0;i<14;i++)glow((rnd(i)*W*1.3+p*(i%2?90:-90)),rnd(i+4)*H*.16,W*.11+60,i%3?"rgba(76,29,149,.75)":"rgba(127,29,58,.55)");
        if(Math.random()<.18)zap(Math.random()*W,0,Math.random()*W,H*.18,2,true);
        for(i=0;i<34*N;i++)feather((rnd(i)*W+p*220)%W,(rnd(i+9)*H+p*H*.7)%H,p*4+i,6+rnd(i+1)*8,i%4?"#6b21a8":R);
        if(p<.4){al(dom*(1-q(.34,.4)));circle(m.x,m.y,135*q(.03,.14),1,p*5);wings(m.x,m.y-15,165,q(.12,.26),q(.2,.35));circle(m.x,m.y-25,70*q(.14,.22),1,-p*9,Y);
          for(i=0;i<5*N;i++)if(p>.18)zap(cx+(i-2)*W*.18,0,m.x+(i-2)*40,m.y-90,2,true);
          for(i=0;i<26*N;i++){var a=i*.7+p*22,r=40+((i*13+p*300)%150);glow(m.x+Math.cos(a)*r,m.y+Math.sin(a)*r*.45,6,"rgba(233,213,255,.9)");}
          bow(m.x,m.y,-1.57,70,q(.22,.34));arrow(m.x,m.y-50*q(.3,.4),-1.57,70,true);}
        var tg=q(.3,.46),span=Math.min(W*.44,H*.42);
        if(p>=.3&&p<.9){al(q(.3,.36)*(1-q(.76,.9)));var by=sy+Math.sin(p*14)*6;glow(cx,by,span,"rgba(126,34,206,.55)");circle(cx,by,span*.55*tg,1,p*2);circle(cx,by,span*.8*tg,.3,-p*3,Y);
          wings(cx,by,span,tg,q(.34,.48));
          g.fillStyle="#1e0538";g.strokeStyle=L;g.lineWidth=2.5;g.beginPath();[[0,-.36],[.07,-.27],[.05,-.16],[.13,0],[.07,.2],[.14,.42],[0,.3],[-.14,.42],[-.07,.2],[-.13,0],[-.05,-.16],[-.07,-.27]].forEach(function(v,j){g[j?"lineTo":"moveTo"](cx+v[0]*span,by+v[1]*span);});g.closePath();g.fill();g.stroke();
          g.fillStyle=R;g.beginPath();g.moveTo(cx-span*.04,by-span*.22);g.lineTo(cx,by-span*.12);g.lineTo(cx+span*.04,by-span*.22);g.fill();
          [-1,1].forEach(function(d){glow(cx+d*span*.035,by-span*.26,7+16*q(.43,.47)*(1-q(.47,.53)),"#fff");zap(cx+d*span*.1,by,cx+d*span*.75,by-span*.2,1.8,true);});}
        if(p>=.49&&p<.68){al(1-q(.6,.68));var w=26*drop*(1-q(.56,.68))+3;glow(T.x,T.y,200,"rgba(192,132,252,.7)");zap(T.x,sy,T.x,sy+(T.y-sy)*drop,w,true);zap(T.x-18,sy,T.x,T.y,w*.3,true);zap(T.x+18,sy,T.x,T.y,w*.3,true);}
        if(p>=.53){var cr=q(.53,.6);al(out2*(1-q(.75,.9)));for(i=0;i<9;i++){var a3=i*.7;zap(T.x,T.y+T.h*.4,T.x+Math.cos(a3)*160*cr,T.y+T.h*.4+Math.sin(a3)*55*cr,2.5);}}
        t.forEach(function(v){burst(v.x,v.y,q(.53,.68),95);});
        for(var k=0;k<4&&t.length;k++){var st=.62+k*.04,u=q(st,st+.09);if(p>=st-.03&&p<st+.09){al(1);var pts=[];t.forEach(function(v){var x=v.x+(k-1.5)*24,y=v.y+(k%2?14:-8);pts.push([x,y]);circle(x,y+20,34,.4,p*25,k%2?Y:R);if(p>=st){al(1-u);zap(x,sy*.4,x,y,7,true);burst(x,y,u,38);al(1);}feather(x,y-55,1.57,11,Y);});if(pts.length>1)line(pts,L,1);}}
        var sw=q(.74,.9);if(sw>0&&sw<1){al((1-sw)*out2);[[0,V,14],[22,C,4],[40,Y,3]].forEach(function(k){var r=Math.max(0,sw*Math.max(W,H)*.75-k[0]);g.strokeStyle=k[1];g.lineWidth=k[2];g.beginPath();g.ellipse(cx,H*.55,r,r*.6,0,0,TAU);g.stroke();});
          for(i=0;i<22*N;i++){var a4=i*TAU/(22*N),r4=sw*Math.max(W,H)*.75;feather(cx+Math.cos(a4)*r4,H*.55+Math.sin(a4)*r4*.6,a4,12);if(i%3===0)zap(cx+Math.cos(a4)*r4,H*.55+Math.sin(a4)*r4*.6,cx+Math.cos(a4+.3)*r4,H*.55+Math.sin(a4+.3)*r4*.6,2);}}
        if(p>.76){al(out2);var h2=q(.76,.94);s.a.forEach(function(v,j){for(var n=0;n<3;n++){var u=q(.76+n*.02,.88+n*.02);feather(cx+(v.x-cx)*u,sy+(v.y-sy)*u-Math.sin(u*3.14)*60,u*9+j,13,n===1?Y:V);}if(h2>.6)circle(v.x,v.y+v.h*.4,50,.35,p*6,Y);});
          for(i=0;i<40*N;i++)glow(cx+(rnd(i)-.5)*span*1.8,sy+(rnd(i+5)-.5)*span*.7+h2*120,7,"rgba(192,132,252,.9)");}}
      else if(s.kind==="stack"){al(1-q(.75,1));circle(m.x,m.y+m.h*.4,60*q(0,.2),.38,p*6,Y);for(i=0;i<s.n*5;i++){var a5=i*TAU/(s.n*5)+p*5;feather(m.x+Math.cos(a5)*55,m.y+Math.sin(a5)*22,a5+1.57,9);}
        glow(m.x,m.y,30+22*s.n,"rgba(168,85,247,.55)");for(i=0;i<s.n;i++)feather(m.x+(i-(s.n-1)/2)*26,m.y-m.h*.6,-1.57,15,Y);
        t.forEach(function(v){var u=q(.2,.6);zap(m.x,m.y,m.x+(v.x-m.x)*u,m.y+(v.y-m.y)*u,1.5);});
        g.fillStyle=C;g.font="bold 13px sans-serif";g.textAlign="center";g.fillText("Tengu’s Blessing "+s.n+"/3",m.x,m.y-m.h*.6-22);}
      else if(s.kind==="tri"){al(1-q(.75,1));var P2=t.map(function(v){return[v.x,v.y];});if(P2.length){P2.push(P2[0]);for(i=0;i<P2.length-1;i++)zap(P2[i][0],P2[i][1],P2[i+1][0],P2[i+1][1],4);}circle(cx,H*.5,120*q(0,.4),.45,p*5);g.fillStyle=C;g.font="bold 24px sans-serif";g.textAlign="center";g.fillText("ELECTRO TRINITY",cx,H*.18);}
      else if(s.kind==="brk"){al(1);var f3=q(0,.35),a6=Math.atan2(T.y-m.y,T.x-m.x);if(p<.35)arrow(m.x+(T.x-m.x)*f3,m.y+(T.y-m.y)*f3,a6,120,true);burst(T.x,T.y,q(.33,.85),70);if(p>.33){al(1-q(.75,1));line([[T.x-45,T.y-8],[T.x-18,T.y+5],[T.x-4,T.y-10],[T.x+14,T.y+9],[T.x+45,T.y-5]],C,3);g.fillStyle=C;g.strokeStyle=D;g.lineWidth=5;g.font="900 26px sans-serif";g.textAlign="center";g.strokeText("BREAK",T.x,T.y-30);g.fillText("BREAK",T.x,T.y-30);}}
      else if(s.kind==="hurt"){burst(m.x,m.y,p,34);}
      else if(s.kind==="death"){al(1-p);wings(m.x,m.y,90*(1+p*.3),1-p*.5,1-p);for(i=0;i<22*N;i++)feather(m.x+(rnd(i)-.5)*180*p,m.y+p*p*90*rnd(i+1),p*5+i,8);zap(m.x-40,m.y+40,m.x+40,m.y+40,2*(1-p));}
      else if(s.kind==="revive"){al(1-q(.7,1));circle(m.x,m.y+m.h*.4,70*q(0,.3),.38,p*6);zap(m.x,0,m.x,m.y,8*(1-p),true);for(i=0;i<18*N;i++){var a7=i*.9,r7=120*(1-q(0,.75));feather(m.x+Math.cos(a7)*r7,m.y+Math.sin(a7)*r7,a7+3.14,9);}}
      else if(s.kind==="syn"){al(1-q(.7,1));circle(m.x,m.y,75*q(0,.3),1,p*5,s.n?"#f472b6":V);for(i=0;i<20*N;i++){var a8=i*.8+p*6,r8=40+50*p+rnd(i)*20,x8=m.x+Math.cos(a8)*r8,y8=m.y+Math.sin(a8)*r8*.6;feather(x8,y8,a8+1.57,i%2?10:6,s.n&&i%2?"#f9a8d4":i%3?V:Y);if(i%5===0)zap(m.x,m.y,x8,y8,1.2);}}
      else if(s.kind==="fade"){al(1-p);for(i=0;i<14*N;i++)glow(m.x+(rnd(i)-.5)*m.w,m.y+m.h*.4-p*m.h*rnd(i+3)*1.2,6,"rgba(192,132,252,.95)");}
    }
    function ronovaVfx(evs) {
      var F = root.GA_RonovaVFX; if (!F || vfxLevel() === "off") return;
      function at(i) { var r = cards[i] && cards[i].card.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; }
      evs.forEach(function (ev) {
        var x = ev.raw, d = x.data || {}, me = at(x.sourceInstanceId || (x.targetInstanceIds || [])[0]), tg = (x.targetInstanceIds || []).map(at), k = /^ronova\.(basic|skill|ult)$/.exec(d.skillId || "");
        if (x.eventType === "ACTION_USED" && k) F.play(k[1], me, tg, vfxReducedMotion());
        else if (x.eventType === "CHARACTER_DEFEATED") F.play("ash", me, tg);
        else if (x.eventType === "RESOURCE_GAINED" && d.reason === "ronova.passive") F.play("soul", me, [me]);
        else if (x.eventType === "DAMAGE_DEALT") { var t = c.battle.getCharacter((x.targetInstanceIds || [])[0]); if (t && d.hpBefore < t.maxHP * 0.5 && d.damage > 0) { var go = function () { if (cards[t.instanceId]) F.play("exec", me, tg); }; setTimeout(go, /ult$/.test(d.skillId) ? 3200 : /skill$/.test(d.skillId) ? 1270 : 600); } }
      });
    }
    function rnUI(ch, card) {
      var F = root.GA_RonovaVFX;
      if (ch.characterId === "genshin.ronova" && F) F.aura(card, !ch.defeated && vfxLevel() !== "off", ch.currentEnergy >= ch.maxEnergy);
      var e = !ch.defeated && ch.statusEffects.filter(function (s) { return s.effectId === "rn_mark"; })[0], n = e ? e.metadata.n : 0, b = card.rnB, was = card.rnN || 0;
      if (!n && !b) return;
      if (!b || !b.isConnected) b = card.rnB = el("div", "rn-marks", card);
      if (n === was) return; card.rnN = n; b.hidden = false; b.title = "Mark of Death";
      b.className = "rn-marks" + (n === 5 ? " full" : ""); void b.offsetWidth; b.classList.add(n ? "hit" : "gone");
      if (n) b.textContent = (n === 5 ? "◉ " : "") + "◆".repeat(n) + "◇".repeat(5 - n) + " " + n + "/5";
    }
    function yaeVfx(evs) {
      var F = root.GA_YaeFX; if (!F || vfxLevel() === "off") return;
      function at(i) { var r = cards[i] && cards[i].card.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; }
      evs.forEach(function (ev) {
        var x = ev.raw, me = at(x.sourceInstanceId), tg = x.targetInstanceIds || [], d = x.data || {};
        if (x.eventType === "ACTION_USED" && d.skillId === "yae.basic") tg.forEach(function (i) { F.basic(me, at(i)); });
        if (x.eventType === "YAE_SKILL") F.summon(me, d.n);
        if (x.eventType === "YAE_SAKURA") tg.forEach(function (i) { F.strike(me, at(i), d.n); });
        if (x.eventType === "YAE_ULT") F.ult(me, tg.map(at), Math.min(3, d.n || 0));
      });
    }
    function ahaUI(ch, card) {
      var m = ch.metadata, b = card.ahaB, t = [];
      card.dataset.ahaId = ch.instanceId; card.classList.toggle("aha-em", !!m.ahaEm && !ch.defeated);
      if (ch.characterId === "hsr.aha") { t.push("🎭 Punchline " + (m.ahaP || 0) + "/40", "✨ Wish " + (m.ahaW || 0) + "/10"); if (m.ahaF > 0) t.push("Faces/Bliss " + m.ahaF); if (m.ahaCB) t.push((m.ahaF > 0 ? "Party Trick " : "Banger ") + m.ahaCB.v + " ×" + m.ahaCB.n); }
      if (m.ahaEm) t.push("👑 Emanator");
      if (m.ahaD) t.push("🔒 " + m.ahaD + " HP");
      if (!t.length && !b) return;
      if (!b || !b.isConnected) b = card.ahaB = el("div", "aha-vfx-badge", card);
      b.textContent = t.join(" · ");
      if (window.AhaVFX) window.AhaVFX.sync(ch, card, b);
    }
    function spxUI(ch, card) {
      var m = ch.metadata, b = card.spxB;
      card.dataset.spxId = ch.instanceId;
      if (ch.characterId !== "hsr.sparxie") { if (b) b.hidden = true; if (window.SparxieVFX) window.SparxieVFX.aura(card, 0); return; }
      if (!b || !b.isConnected) b = card.spxB = el("div", "sparxie-vfx-badge", card);
      var t = ["Thrill " + (m.spxT || 0)], solo = !c.battle.getCharacters().some(function (x) { return x.teamId === ch.teamId && x.characterId === "hsr.aha" && !x.defeated; });
      if (solo) t.push("Punchline " + (m.spxP || 0) + "/40");
      if (m.spxL) t.push("LIVE " + (m.spxS || 0) + "/20 · Bloom " + (100 + 20 * (m.spxS || 0)) + "%");
      if (m.ahaCB) t.push("Banger " + m.ahaCB.v);
      b.hidden = !!ch.defeated; set(b, t.join(" · "));
      if (window.SparxieVFX) window.SparxieVFX.sync(ch, card, c.battle);
    }
    function lupaAura(ch, card) {
      spxUI(ch, card);
      ahaUI(ch, card);
      if (window.YaoVFX) window.YaoVFX.sync(ch, card);
      if (window.P10) window.P10.mark(ch, card);
      yaeAura(ch, card);
      rnUI(ch, card);
      var sb = card.saraS; if (!sb || !sb.isConnected) { sb = card.saraS = el("div", "sara-s", card); sb.setAttribute("aria-hidden", "true"); }
      var sn = ch.characterId === "genshin.sara" && ch.metadata.sara ? ch.metadata.sara.n : 0;
      sb.textContent = sn ? "🪶".repeat(sn) + " " + sn + "/3" + (sn === 3 ? " 🦅" : "") : "";
      card.classList.toggle("sara-b", ch.statusEffects.some(function (e) { return /^sara_(atk|cd|edmg)/.test(e.effectId); }));
      var has = function (e) { return !ch.defeated && ch.statusEffects.some(function (s) { return s.effectId === e; }); };
      card.classList.toggle("lpx-buffed", has("lupa_hunt"));
      if (ch.characterId !== "wuwa.lupa") return;
      var n = ch.defeated ? 0 : ch.uniqueState.wolflame.values.stacks || 0, a = card.lpAura;
      if (!a) { a = card.lpAura = el("i", "lpx-aura", card); a.setAttribute("aria-hidden", "true"); a.innerHTML = "<u></u><b></b><b></b><b></b><b></b>"; }
      var on = n > 0 || (!ch.defeated && ch.metadata.lpFua > 0) || has("lupa_hunt");
      a.classList.toggle("on", on); a.classList.toggle("max", n >= 4); a.style.setProperty("--p", n / 4);
      Array.prototype.forEach.call(a.querySelectorAll("b"), function (b, i) { b.style.transitionDelay = (i >= n ? (3 - i) * 90 : 0) + "ms"; b.classList.toggle("s", i < n); });
    }
    var lpUid = 0;
    /* ===== LUPA CINEMATIC (lpu) ===== */
    function lpuFlame(cx, cy, r0, r1, n, a0, a1) {
      var p = function (a, r) { return (cx + Math.cos(a) * r).toFixed(0) + " " + (cy + Math.sin(a) * r).toFixed(0); }, st = (a1 - a0) / n, d = "M" + p(a0, r0);
      for (var i = 0; i < n; i++) { var a = a0 + i * st, R = r1 * (i % 2 ? .82 : 1); d += "Q" + p(a + st * .1, R * .85) + " " + p(a + st * .85, R) + "Q" + p(a + st * .55, R * .68) + " " + p(a + st, r0); }
      return d + "Z";
    }
    function lupaWolf() {
      var g = "lpug" + (++lpUid), u = function (n) { return "url(#" + g + n + ")"; };
      function mir(h) { return h + '<g transform="matrix(-1 0 0 1 400 0)">' + h + "</g>"; }
      var mane = [[120, 205, 18, "#7d0508"], [105, 178, 16, "#e0230c"], [92, 148, 14, "#ff8a18"]].map(function (m, i) { return '<path class="lpu-m" style="animation-delay:-' + i * .17 + 's" fill="' + m[3] + '" d="' + lpuFlame(200, 185, m[0], m[1], m[2], 2.2, 7.22) + '"/>'; }).join("");
      var half = '<path fill="' + u("b") + '" stroke="#ffc54a" stroke-width="3" d="M150 250Q70 262 48 340L30 372 92 362 118 318 178 345 200 300Z"/>'
        + '<g class="lpu-paw"><path fill="' + u("b") + '" stroke="#ffc54a" stroke-width="2" d="M48 340Q22 348 20 378Q50 366 98 380Q106 352 82 338Z"/><path fill="#fff3c4" d="M24 370L14 399 40 376ZM47 372L45 400 63 376ZM72 376L80 399 87 376Z"/></g>'
        + '<path fill="' + u("b") + '" stroke="#ffd96a" stroke-width="3" d="M128 150L92 24 184 106Z"/><path fill="#2b0205" d="M129 124L110 58 160 108Z"/>'
        + '<path fill="' + u("h") + '" stroke="#ffd96a" stroke-width="3" d="M200 98Q150 100 124 146L112 190 70 214 116 220 92 252 142 242 162 268 200 262Z"/>'
        + '<path fill="none" stroke="#ffd96a" stroke-width="3" d="M196 112Q170 132 168 165M132 152Q142 176 176 185M118 205L154 214 182 244M70 320L120 288 160 316"/>'
        + '<path fill="#1c0003" d="M132 168L184 186 172 196 144 190Z"/><path class="lpu-eye" fill="#fff7b0" d="M139 172L181 187 165 193 149 186Z"/>';
      var jaw = '<g class="lpu-jaw"><path fill="' + u("h") + '" stroke="#ffd96a" stroke-width="3" d="M160 262L178 312 200 326 222 312 240 262 200 284Z"/><path fill="#fff6d8" d="M167 274L174 251 182 280ZM233 274L226 251 218 280ZM188 286L192 272 197 288ZM212 286L208 272 203 288Z"/></g>';
      return '<svg class="lpu-wolf" viewBox="0 0 400 400" width="220" height="220"><defs><linearGradient id="' + g + 'b" x1="0" y1="1" x2=".6" y2="0"><stop stop-color="#3b0004"/><stop offset=".6" stop-color="#c4180a"/><stop offset="1" stop-color="#ff8a1e"/></linearGradient><radialGradient id="' + g + 'h" cx=".5" cy=".45" r=".65"><stop stop-color="#fffbe0"/><stop offset=".25" stop-color="#ffc93c"/><stop offset=".6" stop-color="#e8400c"/><stop offset="1" stop-color="#5a0208"/></radialGradient><radialGradient id="' + g + 'm"><stop stop-color="#fff"/><stop offset=".4" stop-color="#ffc020"/><stop offset="1" stop-color="#ff2a00" stop-opacity="0"/></radialGradient></defs>'
        + mane + '<ellipse class="lpu-eye" cx="200" cy="268" rx="50" ry="38" fill="' + u("m") + '"/>' + jaw + mir(half)
        + '<path fill="' + u("h") + '" stroke="#ffd96a" stroke-width="2" d="M184 160L200 140 216 160 222 214 250 248 224 264 212 250 200 262 188 250 176 264 150 248 178 214Z"/><path fill="#240002" d="M180 222Q200 210 220 222L200 242Z"/><path fill="#fff6d8" d="M180 253L188 291 196 256ZM220 253L212 291 204 256Z"/><path fill="#fff3c4" d="M200 108L210 134 200 152 190 134Z"/></svg>';
    }
    function lpuSpear() {
      return '<svg viewBox="0 0 300 60" width="220" height="44" style="display:block;overflow:visible"><path fill="none" stroke="#ff3b0c" stroke-width="7" d="M10 30Q35 2 60 30T110 30T160 30T210 30T260 30"/><path stroke="#3a0a08" stroke-width="9" d="M0 30H222"/><path stroke="#ffd45a" stroke-width="3" d="M4 30H222"/><path fill="none" stroke="#ffc93c" stroke-width="2" d="M10 30Q35 56 60 30T110 30T160 30T210 30"/><path fill="#e8260c" stroke="#ffd96a" stroke-width="3" d="M205 30L214 6 232 22 300 30 232 38 214 54Z"/><path fill="#fff6d0" d="M228 30L244 24 296 30 244 36Z"/></svg>';
    }
    var lpuNow = null;
    function lpuClear() { var n = lpuNow; if (!n) return; lpuNow = null; clearTimeout(n.t); clearInterval(n.w); n.o.remove(); }
    function lpuUlt(me, ts, lite) {
      lpuClear();
      var D = root.document, W = root.innerWidth, H = root.innerHeight, T = 4300, VW = Math.round(1000 * W / H), M = VW / 2, i, x, y, h;
      var o = el("div", "lpu", D.body); o.setAttribute("aria-hidden", "true"); o.setAttribute("data-noi18n", "");
      function add(cls, p, html, css) { var n = el("div", cls, p); if (html) n.innerHTML = html; if (css) n.style.cssText = css; return n; }
      function A(n, list) {
        if (!n.animate) return;
        var k = list.map(function (q) { var f = { offset: q[0] / T, opacity: q[1] }; if (q[2]) f.transform = q[2]; return f; });
        if (k[0].offset > 0) k.unshift(Object.assign({}, k[0], { offset: 0 }));
        if (k[k.length - 1].offset < 1) k.push(Object.assign({}, k[k.length - 1], { offset: 1 }));
        n.animate(k, { duration: T, fill: "both", easing: "linear" });
      }
      var bg = add("lpu-bg", o), holes = [me].concat(ts).map(function (p) { return "radial-gradient(ellipse 70px 90px at " + p.x + "px " + p.y + "px,rgba(0,0,0,.08) 65%,#000 100%)"; });
      bg.style.webkitMaskImage = bg.style.maskImage = holes.join(",");
      bg.style.webkitMaskComposite = "source-in"; bg.style.maskComposite = "intersect";
      /* 1: sky */
      var sky = add("lpu-l lpu-sky", bg);
      for (i = 0; i < 7; i++) add("lpu-cloud", sky, "", "left:" + (i * 37 % 100 - 30) + "%;top:" + (i * 11 % 42 - 6) + "%;animation-delay:-" + i + "s");
      add("lpu-rays", sky);
      /* 2: arena, 3: ground */
      var s = '<svg width="100%" height="100%" viewBox="0 0 ' + VW + ' 1000" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="lpuSt" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#5a1a14"/><stop offset="1" stop-color="#0d0203"/></linearGradient><radialGradient id="lpuFl" cy=".7"><stop stop-color="#fff3b0"/><stop offset=".35" stop-color="#ff8a14"/><stop offset="1" stop-color="#e01505" stop-opacity="0"/></radialGradient></defs>';
      function fire(px, py, k, delay) { return '<g transform="translate(' + px + ' ' + py + ') scale(' + k + ')"><g class="lpu-lit" style="animation-delay:' + delay + 's"><ellipse cy="-20" rx="48" ry="62" fill="url(#lpuFl)"/><path class="lpu-m" fill="#ffb42a" d="M-18 0Q-30-32-6-48Q-8-22 4-34Q2-62 16-80Q14-48 26-36Q34-14 16 0Z"/></g></g>'; }
      [[350, 70, .72], [450, 95, 1]].forEach(function (tier, n) {
        for (x = M % 90 - 90; x < VW + 90; x += 90) {
          y = tier[0] + Math.pow((x - M) / Math.max(M, 500), 2) * -110 * tier[2]; h = tier[1] * 1.3;
          s += '<path fill="url(#lpuSt)" stroke="#c98a2c" stroke-width="2" d="M' + x + ' ' + (y + h) + 'V' + y + 'H' + (x + 90) + 'V' + (y + h) + 'H' + (x + 72) + 'V' + (y + 46) + 'Q' + (x + 45) + ' ' + (y - 2) + ' ' + (x + 18) + ' ' + (y + 46) + 'V' + (y + h) + 'Z"/><path stroke="#ff8a2a" stroke-opacity=".6" stroke-width="4" d="M' + x + ' ' + (y + 6) + 'h90"/>';
          if (n && Math.round(x / 90) % 2) s += fire(x, y, .55, .2 + Math.abs(x - M) / 1200);
        }
      });
      s += '<path fill="url(#lpuSt)" d="M0 590Q' + M + ' 525 ' + VW + ' 590V1000H0Z"/><path fill="none" stroke="#d99a35" stroke-width="5" d="M0 590Q' + M + ' 525 ' + VW + ' 590"/>';
      [-1, 1].forEach(function (d) {
        [[Math.min(M - 30, 620), 1.25], [Math.min(M - 80, 410), .9]].forEach(function (c2, n) {
          var k = c2[1];
          s += '<g transform="translate(' + (M + d * c2[0]) + ' 680) scale(' + k + ')"><path fill="url(#lpuSt)" stroke="#d99a35" stroke-width="3" d="M-34 0V-390H34V0ZM-52-390H52L42-425H-42ZM-48 0H48V30H-48Z"/><path stroke="#1a0304" stroke-width="7" d="M-16-380V-8M4-380V-8"/><path stroke="#ffb04a" stroke-width="5" d="M' + -d * 29 + '-386V-4"/>' + fire(0, -425, 1.2, .5 + n * .3) + '</g>';
        });
      });
      s += '<g transform="translate(' + M + ' 790) scale(1 .3)" fill="none" stroke="#ffb428"><g class="lpu-spin"><circle r="420" stroke-width="7"/><circle r="385" stroke-width="3" stroke-dasharray="30 16"/><circle r="270" stroke-width="5"/><path stroke-width="4" d="' + lpuFlame(0, 0, 270, 385, 12, 0, 6.283) + '"/></g><path stroke="#ff5a14" stroke-width="10" d="M-190-120L-70-40-90-150 0-70 90-150 70-40 190-120 120 60 0 200-120 60ZM-70 20L-20 45M70 20L20 45"/></g>';
      var cr = "";
      for (i = 0; i < 9; i++) { var a = i * .7 - 2.8, px = M, py = 790; cr += "M" + px + " " + py; for (var j = 1; j < 6; j++) { px += Math.sin(a) * 90 + (j % 2 ? 28 : -28); py += Math.cos(a) * 34 + (j % 2 ? -9 : 9); cr += "L" + px.toFixed(0) + " " + py.toFixed(0); } }
      s += '<path class="lpu-crack" fill="none" stroke="#e8260c" stroke-width="12" pathLength="100" d="' + cr + '"/><path class="lpu-crack" fill="none" stroke="#ffd45a" stroke-width="3" pathLength="100" d="' + cr + '"/>';
      [.12, .3, .7, .88].forEach(function (f, n) { s += fire(VW * f, 640 + n % 2 * 30, .9, .9 + n * .15); });
      var arena = add("lpu-l", bg, s + "</svg>");
      /* 4: atmosphere, 5: light */
      for (i = 0; i < 3; i++) add("lpu-smoke", bg, "", "top:" + (38 + i * 20) + "%;animation-duration:" + (3 + i * 2) + "s");
      add("lpu-l lpu-heat", bg);
      var back = add("lpu-l lpu-back", bg, "", "--x:" + me.x + "px;--y:" + me.y + "px");
      for (i = 0; i < (lite ? 22 : 44); i++) add(i % 5 ? "lpu-ember" : "lpu-rock", bg, "", "left:" + i * 37 % 100 + "%;top:" + (35 + i * 23 % 70) + "%;animation-delay:-" + (i % 9) * .3 + "s;animation-duration:" + (1.8 + i % 4 * .6) + "s");
      add("lpu-l lpu-vig", bg);
      var size = Math.min(W * .98, H * .68), wx = (W - size) / 2, wy = H * .08;
      var wolf = add("lpu-giant", bg, lupaWolf(), "left:" + wx + "px;top:" + wy + "px;width:" + size + "px;height:" + size + "px");
      A(bg, [[0, 1], [3750, 1], [T, 0]]);
      if (bg.animate) bg.animate([{ clipPath: "circle(0% at 50% 50%)" }, { clipPath: "circle(75% at 50% 50%)" }], { duration: 600, fill: "backwards" });
      A(sky, [[0, 1, "scale(1)"], [2900, 1, "scale(1.08)"], [3200, 1, "scale(1.14) translateX(-2%)"], [T, 1, "scale(1.04)"]]);
      A(arena, [[0, 1, "scale(1)"], [2900, 1, "scale(1.04)"], [3200, 1, "scale(1.08) translateX(1.5%)"], [T, 1, "scale(1)"]]);
      A(back, [[0, .2], [1400, .9], [1700, .5], [2300, 1], [3300, .4], [3450, 1], [T, 0]]);
      A(wolf, [[500, 0, "translateY(55%) scale(.7)"], [1100, .85, "translateY(12%) scale(.92)"], [1350, .95, "translateY(6%) rotate(-4deg)"], [1550, 1, "translateY(-4%) scale(1.1)"], [2200, .9, "scale(1)"], [2900, .9, "scale(1)"], [3250, 0, "translateY(30%) scale(1.5)"], [3450, 0, "scale(.8)"], [3650, 1, "scale(1.15)"], [4200, 0, "translateY(-14%) scale(1.3,1.6)"]]);
      /* foreground */
      function at(cls, p, html, list) { var n = add("lpu-at " + cls, o, html, "left:" + p.x + "px;top:" + p.y + "px"); A(n, list.map(function (q) { return [q[0], q[1], "translate(-50%,-50%) " + q[2]]; })); return n; }
      for (i = 0; i < 4; i++) { var t0 = 1450 + i * 120; at("lpu-ring", { x: W / 2, y: wy + size * .65 }, "", [[t0, 0, "scale(.2)"], [t0 + 60, .9, "scale(.5)"], [t0 + 600, 0, "scale(" + (3 + i) + ")"]]); }
      var t = ts[0], ang = Math.atan2(t.y - me.y, t.x - me.x) * 57.3, k = lite ? .75 : 1.2;
      at("lpu-aura", me, "", [[100, 0, "scale(2.2)"], [600, 1, "scale(1)"], [1500, .7, "scale(1.15)"], [2900, 1, "scale(1)"], [3200, 0, "scale(.5)"]]);
      at("lpu-chain", me, "<i></i><i></i>", [[1750, 0, "scale(2)"], [2000, 1, "scale(1)"], [2850, 1, "scale(.9) rotate(30deg)"], [3000, 0, "scale(1.5)"]]);
      var beam = { x: (me.x + W / 2) / 2, y: (me.y + wy + size * .65) / 2 }, bx = me.x - W / 2, by = me.y - wy - size * .65, br = "rotate(" + Math.atan2(by, bx) * 57.3 + "deg)";
      at("lpu-beam", beam, "", [[1900, 0, br + " scaleX(0)"], [2100, 1, br + " scaleX(1)"], [2500, 0, br + " scaleY(.1)"]]).style.width = Math.hypot(bx, by) + "px";
      [0, 1, 2].forEach(function (g) {
        var dx = t.x - me.x, dy = t.y - me.y, lag = g * 55, r = " rotate(" + ang + "deg) scale(" + k * 1.5 + ")";
        at("", me, lpuSpear(), [[1500 + lag, 0, "rotate(" + (ang - 720) + "deg) scale(.2)"], [1950 + lag, 1 - g * .35, "rotate(" + ang + "deg) scale(" + k * 1.5 + ")"], [2900 + lag, 1 - g * .35, "translate(" + -dx * .06 + "px," + -dy * .06 + "px)" + r], [3200 + lag, 1 - g * .3, "translate(" + dx + "px," + dy + "px)" + r], [3350 + lag, 0, "translate(" + dx + "px," + dy + "px)" + r]]);
      });
      [0, 1].forEach(function (g) { var dx = t.x - me.x, dy = t.y - me.y, lag = g * 90; at("", me, lupaWolf(), [[2900 + lag, 0, "scale(" + k * .6 + ")"], [3000 + lag, .9 - g * .5, "scale(" + k + ")"], [3300 + lag, .8 - g * .5, "translate(" + dx + "px," + dy + "px) scale(" + k * 1.4 + ")"], [3450 + lag, 0, "translate(" + dx + "px," + dy + "px) scale(" + k * 1.8 + ")"]]); });
      var title = add("lpu-title", o, lupaWolf() + "<span>Burning Wolf’s Wrath</span><i></i>");
      A(title, [[2150, 0, "scale(1.6)"], [2350, 1, "scale(1)"], [2850, 1, "scale(1.03)"], [3050, 0, "scale(1.15)"]]);
      ts.forEach(function (p, n) {
        var b = 3250 + n * 70;
        at("lpu-core", p, "", [[b, 0, "scale(.1)"], [b + 80, 1, "scale(" + k + ")"], [b + 350, 0, "scale(" + k * 2 + ")"]]);
        at("lpu-blast", p, "", [[b + 50, 0, "scale(.2) rotate(0deg)"], [b + 180, 1, "scale(" + k + ") rotate(20deg)"], [b + 700, 0, "scale(" + k * 1.8 + ") rotate(60deg)"]]);
        at("lpu-ring", p, "", [[b + 80, 0, "scale(.3,.15)"], [b + 180, 1, "scale(1,.5)"], [b + 700, 0, "scale(4,2)"]]);
        [-1, 0, 1].forEach(function (c2) { at("lpu-claw", { x: p.x + c2 * 26, y: p.y }, "", [[b - 100 + c2 * 40, 0, "rotate(32deg) scaleY(0)"], [b + 60 + c2 * 40, 1, "rotate(32deg) scaleY(1)"], [b + 400, 0, "rotate(32deg) scale(.4,1.2)"]]); at("lpu-claw lpu-floor", { x: p.x + c2 * 30, y: p.y + 80 }, "", [[b + 200, 0, "rotate(70deg) scaleY(.2)"], [b + 280, 1, "rotate(70deg) scaleY(.8)"], [3900, .8, "rotate(70deg) scaleY(.8)"], [4250, 0, "rotate(70deg) scaleY(.8)"]]); });
        for (var q = 0; q < (lite ? 7 : 12); q++) { var an = q * 2.4, R = 70 + q % 4 * 35; at(q % 3 ? "lpu-ember" : "lpu-rock", p, "", [[b, 0, "translate(0,0)"], [b + 40, 1, "translate(0,0)"], [b + 750, 0, "translate(" + Math.cos(an) * R + "px," + (Math.sin(an) * R + 40) + "px) rotate(400deg)"]]); }
      });
      lpuNow = { o: o, t: setTimeout(lpuClear, T + 60), w: setInterval(function () { if (!box.isConnected || (base.CombatVFX && base.CombatVFX.Settings.get() === "off")) lpuClear(); }, 200) };
    }
    function lupaCast(evs) {
      var acts = evs.filter(function (e) { return e.eventType === "ACTION_USED"; }), last = acts[acts.length - 1], x = last && last.raw;
      var fresh = evs.filter(function (e) { return e.eventType === "TEAM_FOLLOW_UP"; }).map(function (e) { return e.raw; }), id = last ? last.skillId : "";
      var lv = base.CombatVFX ? base.CombatVFX.Settings.get() : "off";
      if (lv === "off" || (root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches)) { lpuClear(); Array.prototype.forEach.call(box.querySelectorAll(".lpx-v"), function (n) { n.remove(); }); return; }
      var W = root.innerWidth, H = root.innerHeight, lite = W < 640 || (window.GaGfx?window.GaGfx.tier():"high") === "low", S = lite ? .65 : 1;
      function mid(t) { if (!cards[t]) return null; var r = cards[t].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
      function T(dx, dy, r, k, ky) { return "translate(-50%,-50%) translate(" + dx + "px," + dy + "px) rotate(" + r + "deg) scale(" + k + "," + (ky == null ? k : ky) + ")"; }
      function put(cls, p, frames, dur, delay, html) {
        var o = el("div", "lpx-v lpx-" + cls, box); o.setAttribute("aria-hidden", "true"); o.style.left = p.x + "px"; o.style.top = p.y + "px"; if (html) o.innerHTML = html;
        if (!o.animate) { o.remove(); return; }
        o.animate(frames, { duration: dur, delay: delay || 0, fill: "both", easing: "cubic-bezier(.2,.7,.3,1)" }).onfinish = function () { o.remove(); };
      }
      function pop(cls, p, d, k, dur, sq, html, spin) { sq = sq || 1; put(cls, p, [{ transform: T(0, 0, 0, .1, .1 * sq), opacity: 0 }, { transform: T(0, 0, (spin || 0) / 2, k, k * sq), opacity: 1, offset: .3 }, { transform: T(0, 0, spin || 0, k * 1.25, k * 1.25 * sq), opacity: 0 }], dur, d, html); }
      function hold(cls, p, d, dur, k, sq, spin, html) { sq = sq || 1; put(cls, p, [{ transform: T(0, 20, 0, k * .6, k * .6 * sq), opacity: 0 }, { transform: T(0, 0, spin * .2, k, k * sq), opacity: 1, offset: .2 }, { transform: T(0, 0, spin * .8, k, k * sq), opacity: 1, offset: .8 }, { transform: T(0, -20, spin, k * 1.1, k * 1.1 * sq), opacity: 0 }], dur, d, html); }
      function fly(cls, a, b, d, dur, k, html) {
        var dx = b.x - a.x, dy = b.y - a.y, r = Math.atan2(dy, dx) * 57.3, ky = k;
        if (cls === "wolf") r = 0; if (cls === "spear") html = lpuSpear();
        (cls === "spear" && !lite ? [0, 1, 2] : [0]).forEach(function (g) { put(cls, a, [{ transform: T(0, 0, r, k, ky), opacity: 0 }, { opacity: 1 - g * .35, offset: .2 }, { transform: T(dx * .85, dy * .85, r, k, ky), opacity: 1 - g * .35, offset: .75 }, { transform: T(dx, dy, r, k, ky), opacity: 0 }], dur, d + g * 45, html); });
      }
      function claws(p, d, k, floor) { [-22, 0, 22].forEach(function (o, i) { put("claw", { x: p.x + o * k, y: p.y }, [{ transform: T(20, -40, 35, k, .05), opacity: 0 }, { transform: T(0, 0, 35, k), opacity: 1, offset: .3 }, { transform: T(0, 0, 35, k * .6, k), opacity: 0 }], floor ? 900 : 420, d + i * 60); }); }
      function burst(p, d, k, n) {
        pop("core", p, d, k, 450); pop("fire", p, d + 60, k * 1.2, 650); pop("ring", p, d + 90, k * 1.4, 600, .55);
        for (var i = 0, m = root.GaP3(box, "lpx-ember", Math.ceil(lite ? n / 2 : n)); i < m; i++) { var a = i * 6.283 / m, r = (50 + i % 3 * 22) * k; put("ember", p, [{ transform: T(0, 0, a * 57.3, 1), opacity: 1 }, { transform: T(Math.cos(a) * r, Math.sin(a) * r + 25, a * 57.3, .2), opacity: 0 }], 600 + i % 4 * 90, d + 60); }
      }
      fresh.forEach(function (f, i) {
        var a = mid(f.sourceInstanceId), b = mid((f.targetInstanceIds || [])[0]); if (!a || !b) return; var d = (id ? 750 : 0) + i * 300;
        pop("sigil", a, d, .7 * S, 420, 1, "", 90); pop("ghost", a, d, 1, 350); fly("spear", a, b, d + 140, 280, S);
        fly("wolf", a, b, d + 180, 330, .45 * S); burst(b, d + 420, .7 * S, 8); claws(b, d + 450, S);
      });
      if (id.indexOf("lupa.") !== 0) return;
      var kind = id.slice(5), me = mid(x.sourceInstanceId), ts = (x.targetInstanceIds || []).map(mid).filter(Boolean); if (!me || !ts.length) return;
      var t = ts[0], feet = { x: me.x, y: me.y + 50 };
      if (kind === "ult") { lpuUlt(me, ts, lite); return; }
      function spear(p, d, dur, r0, r1, k) { var sh = lpuSpear(); put("spear", p, [{ transform: T(0, 0, r0, .2), opacity: 0 }, { transform: T(0, 0, r0 + (r1 - r0) * .3, k), opacity: 1, offset: .25 }, { transform: T(0, 0, r1, k), opacity: 1, offset: .85 }, { transform: T(0, 0, r1, k * 1.2), opacity: 0 }], dur, d, sh); }
      function links(d) {
        var team = c.battle.getActiveCharacters(c.battle.getCharacter(x.sourceInstanceId).teamId);
        team.forEach(function (m) {
          var p = mid(m.instanceId); if (!p || m.instanceId === x.sourceInstanceId || !m.statusEffects.some(function (s) { return s.effectId === "lupa_hunt"; })) return;
          var dx = p.x - me.x, dy = p.y - me.y, w = Math.hypot(dx, dy), r = Math.atan2(dy, dx) * 57.3;
          put("link", { x: me.x + dx / 2, y: me.y + dy / 2 }, [{ transform: T(0, 0, r, 0, 1), opacity: 0 }, { transform: T(0, 0, r, w / 100, 1), opacity: 1, offset: .4 }, { transform: T(0, 0, r, w / 100, .3), opacity: 0 }], 700, d, '<svg viewBox="0 0 100 30" width="100" height="30" preserveAspectRatio="none"><path d="M0 15Q25 -6 50 15T100 15"/></svg>');
          pop("sigil", p, d + 300, .6 * S, 500, 1, "", 60);
        });
      }
      if (kind === "basic") {
        hold("sigil", feet, 0, 650, .9 * S, .4, 120); spear({ x: me.x, y: me.y - 25 }, 0, 420, -100, Math.atan2(t.y - me.y, t.x - me.x) * 57.3, S);
        fly("spear", me, t, 380, 300, 1.3 * S); claws({ x: (me.x + t.x) / 2, y: (me.y + t.y) / 2 }, 480, .6 * S);
        burst(t, 660, S, 10); claws(t, 720, 1.1 * S);
      } else if (kind === "skill") {
        put("dim", { x: W / 2, y: H / 2 }, [{ opacity: 0 }, { opacity: .8, offset: .2 }, { opacity: .8, offset: .8 }, { opacity: 0 }], 2200);
        hold("arena", me, 0, 1100, S, 1, 90); pop("wolf", { x: me.x, y: me.y - 50 }, 150, .8 * S, 700, 1, lupaWolf());
        spear(me, 300, 750, -90, 630, 1.3 * S); [0, 1, 2].forEach(function (i) { pop("ring", me, 400 + i * 140, (.7 + i * .35) * S, 500, .5); });
        pop("crack", feet, 500, S, 800, .45);
        fly("ghost", me, t, 1000, 350, 1); fly("wolf", me, t, 1080, 500, .7 * S, lupaWolf());
        [-30, 30, 0].forEach(function (o, i) { fly("spear", { x: me.x, y: me.y + o * 2 }, t, 1100 + i * 180, 250, 1.3 * S); claws({ x: t.x + o, y: t.y }, 1300 + i * 180, S); });
        burst(t, 1750, 1.6 * S, 14); pop("wolf", { x: t.x, y: t.y - 30 }, 1780, .9 * S, 600, 1, lupaWolf()); pop("crack", { x: t.x, y: t.y + 40 }, 1760, 1.4 * S, 700, .45);
        links(1500);
      } else {
        var ult = kind === "ult", mc = { x: W / 2, y: H / 2 }, o = ult ? 0 : -600, B = 2350 + o;
        put("sky", mc, [{ opacity: 0 }, { opacity: 1, offset: .12 }, { opacity: 1, offset: .85 }, { opacity: 0 }], B + 1300, 0, "<i></i><i></i><i></i>");
        hold("sigil", { x: me.x, y: me.y - 50 }, 100, B, 2.8 * S, 1, 140);
        hold("wolf", { x: me.x, y: me.y - 90 * S }, 300, ult ? 1500 : 900, (ult ? 1.9 : 1.4) * S, 1, 0, lupaWolf());
        [0, 1, 2].forEach(function (i) { pop("ring", { x: me.x, y: me.y - 100 * S }, 800 + i * 130 + o / 2, (2 + i) * S, 550, .7); });
        hold("arena", feet, 700, 1300 + o / 2, 1.6 * S, .4, 200);
        spear({ x: me.x, y: me.y - 40 }, 800 + o / 2, 900, 40, -90, 1.8 * S); pop("crack", feet, 1000 + o / 2, 1.5 * S, 900, .45);
        [-1, 1].forEach(function (s) { put("chain", { x: me.x + s * 90 * S, y: me.y }, [{ transform: T(s * 80, 0, s * 35, 1), opacity: 0 }, { transform: T(0, 0, s * 35, 1), opacity: 1, offset: .5 }, { transform: T(0, -30, s * 50, 1.3), opacity: 0, filter: "brightness(3)" }], 900, 900 + o / 2); });
        if (ult) {
          hold("sigil", { x: W / 2, y: H * .42 }, 1500, 850, 2 * S, 1, 40);
          put("title", { x: W / 2, y: H * .42 }, [{ transform: T(0, 0, 0, 1.8), opacity: 0 }, { transform: T(0, 0, 0, 1), opacity: 1, offset: .2 }, { transform: T(0, 0, 0, 1.04), opacity: 1, offset: .85 }, { transform: T(0, -20, 0, 1.1), opacity: 0 }], 900, 1500, "Burning Wolf’s Wrath");
        }
        ts.forEach(function (p, n) {
          var d = B - 450 + n * 70; fly("spear", me, p, d, 400, 2 * S); if (!n) { fly("ghost", me, p, d, 400, 1); fly("wolf", me, p, d, 480, 1.3 * S, lupaWolf()); }
          claws(p, d + 250, 2.2 * S); burst(p, B + n * 70, 2 * S, ts.length > 2 ? 10 : 18); claws({ x: p.x, y: p.y + 40 }, B + 250 + n * 70, S, true); pop("crack", { x: p.x, y: p.y + 45 }, B + n * 70, 1.6 * S, 1200, .45);
        });
        pop("wolf", { x: t.x, y: t.y - 60 * S }, B + 120, 1.5 * S, 850, 1, lupaWolf());
        for (var i = 0; i < (lite ? 10 : 24); i++) put("ember", { x: W * (i * 37 % 100) / 100, y: H * (.3 + i * 13 % 60 / 100) }, [{ transform: T(0, 0, 0, 1), opacity: 0 }, { opacity: 1, offset: .2 }, { transform: T(i % 2 ? 30 : -30, i < 12 ? -110 : 110, 200, .3), opacity: 0 }], 1500, (i < 12 ? 200 : B + 200) + i % 6 * 90);
        links(B + 300);
      }
    }
    function clClear() { if (root.GA_P5) root.GA_P5.clear(); if (box) Array.prototype.forEach.call(box.querySelectorAll(".vr"), function (n) { n.remove(); }); Array.prototype.forEach.call(root.document.querySelectorAll(".mvx,.znx,.ph-x,.cix,.cix-u"), function (n) { n.remove(); }); lpuClear(); if (root.GA_GallagherVFX) root.GA_GallagherVFX.clear(); if (root.GA_BotanicInkVFX) root.GA_BotanicInkVFX.clear(); Array.prototype.forEach.call(box.querySelectorAll(".cl-hit,.cl-phoenix,.cl-v,.lp-v,.lpx-v"), function (n) { n.remove(); }); }
    function shoreFx() {
      var lvl = base.CombatVFX ? base.CombatVFX.Settings.get() : "off", vi = document.documentElement.lang === "vi", chars = c.battle.getCharacters();
      var live = chars.filter(function (k) { return k.characterId === "wuwa.shorekeeper" && !k.defeated && k.metadata.skLeft > 0; });
      var old = box.querySelector(":scope > .sk-realm"), sig = live.map(function (k) { return k.teamId + k.metadata.skLeft + !!k.metadata.skEvo; }).join();
      if (old && old.getAttribute("data-s") !== sig + vi) { old.remove(); old = null; }
      if (live.length && !old) {
        var w = el("div", "sk-realm" + (live.some(function (k) { return k.metadata.skEvo; }) ? " evo" : ""), box); w.setAttribute("data-s", sig + vi);
        el("i", "", w); el("i", "", w); var t = el("div", "sk-time", w);
        live.forEach(function (k) { el("span", "", t, "✦ Stellarealm" + (k.metadata.skEvo ? " ★" : "") + " · " + k.characterName + ": " + k.metadata.skLeft + (vi ? " lượt" : " turns")); });
      }
      function at(i) { var k = cards[i]; if (!k) return null; var r = k.card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    }
    function shoreCast(evs) {
      var lvl = vfxLevel(), chars = c.battle.getCharacters(), at = cardMid;
      evs.forEach(function (ev) {
        var x = ev.raw;
        var id = x.eventType === "ACTION_USED" ? String((x.data || {}).skillId || "") : "", me = c.battle.getCharacter(x.sourceInstanceId);
        var kind = x.eventType === "SHORE_EVOLVE" ? "evolve" : x.eventType === "SHORE_SAVE" ? "save" : x.eventType === "SHORE_TIDE" ? "skill" : id.indexOf("shorekeeper.") === 0 ? id.slice(12) : "";
        if (!kind || !me) return;
        var ids = kind === "basic" || kind === "save" ? x.targetInstanceIds || [] : chars.filter(function (a) { return a.teamId === me.teamId && !a.defeated; }).map(function (a) { return a.instanceId; });
        root.GA_ShoreFX(kind, box, at(x.sourceInstanceId), ids.map(at).filter(Boolean), lvl);
      });
    }
    function verinaCast(evs) {
      evs.forEach(function (ev) {
        var x = ev.raw;
        var id = x.eventType === "ACTION_USED" ? String((x.data || {}).skillId || "") : "";
        if (id.indexOf("verina.") !== 0 && x.eventType !== "VERINA_SAVE" && x.eventType !== "VERINA_PHOTO") return;
        function spawn(cls, i, text, delay) {
          var card = i && cards[i] && cards[i].card; if (i && !card) return;
          var o = el("div", "vr " + cls, box); o.setAttribute("aria-hidden", "true"); o.textContent = text || ""; o.style.animationDelay = (delay || 0) + "ms";
          if (card) { var r = card.getBoundingClientRect(); o.style.left = r.left + r.width / 2 + "px"; o.style.top = r.top + r.height / 2 + "px"; }
          o.onanimationend = function (e) { if (e.target === o) o.remove(); }; return o;
        }
        var me = c.battle.getCharacter(x.sourceInstanceId), all = c.battle.getActiveCharacters();
        var allies = all.filter(function (a) { return me && a.teamId === me.teamId; }), foes = all.filter(function (a) { return me && a.teamId !== me.teamId; });
        function bloom(a, delay, text) { spawn("vr-ring", a.instanceId, "", delay); spawn("vr-flower", a.instanceId, "✿", delay); spawn("vr-text", a.instanceId, text, delay + 250); }
        if (x.eventType === "VERINA_SAVE") x.targetInstanceIds.forEach(function (t) { spawn("vr-guard", t, "❀", 100); spawn("vr-text", t, "Grace of Life", 350); });
        else if (x.eventType === "VERINA_PHOTO") x.targetInstanceIds.forEach(function (t) { spawn("vr-ring", t, "", 450); spawn("vr-text", t, "☘ +6.5% HP", 550); });
        else if (id) { var vp = function (ch) { var k = ch && cards[ch.instanceId]; if (!k) return null; var r = k.card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
          root.GA_P5.play("verina", id.split(".")[1], { box: box, level: vfxLevel(), from: vp(me), hit: (x.targetInstanceIds || []).map(function (t) { return vp(c.battle.getCharacter(t)); }), allies: allies.map(vp) }); 
}
      });
    }
    function gallagherFx() {
      c.battle.getCharacters().forEach(function (ch) {
        var card = cards[ch.instanceId] && cards[ch.instanceId].card; if (!card) return;
        var on = !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "gl_besotted"; }), b = card.querySelector(":scope > .gl-badge");
        if (on && !b) { b = el("div", "gl-badge", card); b.textContent = "🍸"; b.title = "Besotted"; } else if (!on && b) b.remove();
      });
    }
    function gallagherCast(evs) {
      var fxl = vfxLevel(), fx = root.GA_GallagherVFX, sips = {}, at = cardMid;
      evs.forEach(function (ev) {
        var x = ev.raw;
        var d = x.data || {}, id = String(d.skillId || ""), t = x.targetInstanceIds || [];
        if (x.eventType === "CHARACTER_HEALED" && d.reason === "gl_talent") { sips[t[0]] = x.sourceInstanceId; return; }
        if (x.eventType !== "ACTION_USED" || id.indexOf("gallagher.") !== 0) return;
        var me = c.battle.getCharacter(x.sourceInstanceId), kind = id.split(".")[1], team = c.battle.getActiveCharacters().filter(function (a) { return me && a.teamId === me.teamId; });
        fx.play(kind, { level: fxl, host: box, from: at(x.sourceInstanceId), to: t.map(at), team: team.map(function (a) { return at(a.instanceId); }) });
      });
      Object.keys(sips).forEach(function (i) { var to = at(i), foe = c.battle.getActiveCharacters().filter(function (a) { return a.statusEffects.some(function (e) { return e.effectId === "gl_besotted"; }); })[0];
        if (to) fx.play("sip", { level: fxl, host: box, from: foe ? at(foe.instanceId) : at(sips[i]), to: [to] }); });
    }
    function zhezhiCast(evs) {
      var fxl = vfxLevel();
      evs.forEach(function (ev) {
        var x = ev.raw;
        var id = String((x.data || {}).skillId || ""), assist = x.eventType === "ZHEZHI_ASSIST", bless = x.eventType === "ZHEZHI_BLESS";
        if (fxl === "off" || !(assist || bless || (x.eventType === "ACTION_USED" && id.indexOf("zhezhi.") === 0))) return;
        function at(i) { var r = cards[i] && cards[i].card.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
        function spawn(cls, p, html, delay) {
          var o = el("div", "zz " + cls, box); o.setAttribute("aria-hidden", "true"); o.innerHTML = html || "";
          if (p) { o.style.left = p.x + "px"; o.style.top = p.y + "px"; } o.style.animationDelay = (delay || 0) + "ms";
          o.onanimationend = function (e) { if (e.target === o) o.remove(); }; return o;
        }
        if (!root.GA_BotanicInkVFX) return;
        var targets = x.targetInstanceIds || [], kind = assist ? "zassist" : bless ? "zbless" : id === "zhezhi.ult" ? "zult" : id === "zhezhi.skill" ? "zskill" : "zbasic";
        root.GA_BotanicInkVFX.play(kind, { box: box, level: fxl, from: at(x.sourceInstanceId), to: targets.map(at), title: "Living Canvas", delay: assist ? 600 : bless ? 350 : 0 });
      });
    }
function clArt() {
      if (box.querySelector(".cl-defs")) return;
      var g = function (id, c) { return '<linearGradient id="' + id + '" x1="0" x2="1">' + c.map(function (v, i) { return '<stop offset="' + i / (c.length - 1) + '" stop-color="' + v + '"/>'; }).join("") + '</linearGradient>'; };
      el("div", "cl-defs", box).innerHTML = '<svg width="0" height="0"><defs>' + g("clR", ["#ffcf5a", "#f2461d", "#7c0820"]) + g("clO", ["#fff3c4", "#ff8a24", "#d3201f"]) + g("clG", ["#fff", "#ffe08a", "#ff7a1f"]) + '</defs></svg>';
    }
    function clWings() {
      return [1, -1].map(function (s) {
        return '<g transform="scale(' + s + ',1)">' + [["R", 9, 185], ["O", 8, 135], ["G", 6, 85]].map(function (t, k) {
          var h = '<g class="cl-tier t' + k + '">';
          for (var i = 0; i < t[1]; i++) { var L = t[2] * (1 - i * .055); h += '<g transform="translate(' + (12 + i * 4) + ' ' + (i * 3 - 12) + ') rotate(' + (-58 + i * 96 / t[1]) + ')"><path fill="url(#cl' + t[0] + ')" stroke="#ffd36a" stroke-width="1" d="M0 0Q' + L * .45 + ' -20 ' + L + ' -7Q' + L * .7 + ' 3 ' + L * .82 + ' 9Q' + L * .4 + ' 13 0 4Z"/><path stroke="#fff4cf" fill="none" opacity=".8" d="M6 2Q' + L * .4 + ' -5 ' + L * .75 + ' -4"/></g>'; }
          return h + '</g>';
        }).join("") + '</g>';
      }).join("");
    }
    function clBird() {
      return '<svg viewBox="-200 -150 400 360">' + [-44, -22, 0, 22, 44].map(function (x, i) { return '<path class="cl-tail" fill="none" stroke="url(#cl' + "ROGOR"[i] + ')" stroke-width="' + (i === 2 ? 11 : 7) + '" stroke-linecap="round" d="M0 40C' + x + ' 85 ' + (-x) + ' 125 ' + x * 1.8 + ' ' + (200 - Math.abs(x)) + '"/>'; }).join("") + clWings()
        + '<path fill="url(#clO)" stroke="#ffd36a" stroke-width="2" d="M0-52C13-38 20 0 0 55C-20 0-13-38 0-52Z"/><path fill="#fff3c4" d="M-7-45C-9-66-3-80 8-86C22-90 28-78 22-71L43-65L20-61C13-56 8-52 7-42Z"/><path fill="#ffb02e" d="M22-73L45-65L23-66Z"/><circle cx="14" cy="-76" r="2.5" fill="#7c0820"/><path fill="none" stroke="url(#clG)" stroke-width="4" d="M6-85Q-14-118-42-108M2-80Q-22-98-44-86M10-87Q4-125-14-134"/></svg>';
    }
    var CL_SWORD = '<svg viewBox="0 0 40 200"><path class="cl-fl" fill="url(#clR)" opacity=".8" d="M20 0Q42 40 31 65Q43 85 31 105Q39 130 28 148H12Q1 130 9 108Q-3 85 10 65Q-1 40 20 0Z"/><path fill="url(#clG)" stroke="#c4161c" stroke-width="2" d="M20 4L29 30L26 148H14L11 30Z"/><path stroke="#fff" stroke-width="3" d="M20 16V145"/><path fill="#ffd36a" stroke="#8c0d20" d="M2 143Q12 158 20 148Q28 158 38 143Q36 166 24 160V188L20 198L16 188V160Q4 166 2 143Z"/></svg>';
    var CL_ARC = '<svg viewBox="0 0 300 100"><path fill="url(#clR)" opacity=".85" d="M0 90Q150-50 300 90Q150 5 0 90Z"/><path fill="url(#clO)" d="M15 82Q150-25 285 82Q150 12 15 82Z"/><path fill="none" stroke="#fffbe8" stroke-width="4" stroke-linecap="round" d="M30 72Q150-8 270 72"/></svg>';
    var CL_FEATHER = '<svg viewBox="0 0 20 60"><path fill="url(#clO)" d="M10 0Q24 22 12 45L10 60L8 45Q-4 22 10 0Z"/><path stroke="#fff6d0" fill="none" d="M10 8V56"/></svg>';
    function clSigil() {
      var h = '<svg viewBox="-100 -100 200 200" fill="none" stroke="#ffd36a"><circle r="96" stroke-width="2"/><circle r="86" stroke="#e0243c" stroke-width="5" stroke-dasharray="3 7"/><circle r="58"/><path d="M-60-60H60V60H-60ZM0-85L85 0L0 85L-85 0Z"/>';
      for (var a = 0; a < 360; a += 45) h += '<path transform="rotate(' + a + ')" stroke="#ff8a24" stroke-width="2" d="M0-58C22-66 20-84 4-84C-8-83-7-70 4-72M0-58Q-16-70-12-92"/>';
      return h + '</svg>';
    }
    function changliCast(evs) {
      var lv = vfxLevel();
      var acts = evs.filter(function (e) { return e.eventType === "ACTION_USED"; }), last = acts[acts.length - 1], x = last && last.raw;
      var fresh = evs.filter(function (e) { return e.eventType === "TEAM_FOLLOW_UP"; }).map(function (e) { return e.raw; }), id = last ? last.skillId : "";
      var lite = lv !== "full" && lv !== "high" || root.innerWidth < 640 || (window.GaGfx?window.GaGfx.tier():"high") === "low", S = Math.min(1, root.innerWidth / 800 + .25);
      function mid(t) { if (!cards[t]) return null; var r = cards[t].card.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
      function fx(cls, p, frames, dur, delay, html) {
        clArt();
        var o = el("div", "cl-v " + cls, box); o.setAttribute("aria-hidden", "true"); o.style.left = p.x + "px"; o.style.top = p.y + "px"; if (html) o.innerHTML = html;
        if (!o.animate) { o.remove(); return; }
        o.animate(frames, { duration: dur, delay: delay || 0, easing: "cubic-bezier(.3,.6,.3,1)", fill: "both" }).onfinish = function () { o.remove(); };
      }
      function T(r, sx, sy, dx, dy) { return "translate(-50%,-50%) translate(" + (dx || 0) + "px," + (dy || 0) + "px) rotate(" + r + "deg) scale(" + sx * S + "," + (sy == null ? sx : sy) * S + ")"; }
      function show(cls, p, r, a, b, dur, d, html) { fx(cls, p, [{ transform: T(r, a), opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: .9, offset: .7 }, { transform: T(r, b), opacity: 0 }], dur, d, html); }
      function fly(cls, a, b, r, size, dur, d, html) { fx(cls, a, [{ transform: T(r, size * .5), opacity: 0 }, { opacity: 1, offset: .2 }, { opacity: 1, offset: .85 }, { transform: T(r, size, null, b.x - a.x, b.y - a.y), opacity: 0 }], dur, d, html); }
      function slash(p, ang, d, size) {
        (lite ? [0, 1] : [0, 1, 2]).forEach(function (i) { fx("cl-arc", p, [{ transform: T(ang, .15, 1, -90), opacity: 0 }, { transform: T(ang, size, size), opacity: 1 - i * .3, offset: .35 }, { transform: T(ang, size * 1.15, size * .3, 40), opacity: 0 }], 420, d + i * 60, CL_ARC); });
      }
      function feathers(p, n, d, far, dur) {
        for (var i = 0, m = root.GaP3(box, "cl-fea", lite ? Math.ceil(n / 2) : n); i < m; i++) { var a = i * 6.283 / m + .5, q = far * (.6 + (i % 3) * .2), ex = Math.cos(a) * q, ey = Math.sin(a) * q;
          fx("cl-fea", p, [{ transform: T(0, .3), opacity: 0 }, { transform: T(a * 57 + 90, 1, null, ex * .7, ey * .7), opacity: 1, offset: .3 }, { transform: T(a * 57 + 200, .3, null, ex, ey + 50), opacity: 0 }], dur || 650, d + (i % 4) * 40, CL_FEATHER); }
      }
      function boom(p, d, size) {
        show("cl-core", p, 0, .1, size, 380, d);
        show("cl-flame", p, 0, .2, size * 1.5, 560, d + 60);
        show("cl-ring", p, 0, .1, size * 2, 620, d + 110);
        feathers(p, 10, d + 40, 90 * size * S);
      }
      fresh.forEach(function (f, i) {
        var from = mid(f.sourceInstanceId), to = mid((f.targetInstanceIds || [])[0]); if (!from || !to) return;
        var d = ({ "changli.basic": 1250, "changli.skill": 2300, "changli.skill_enhanced": 2700, "changli.ult": 3700 }[id] || (id ? 800 : 0)) + i * 850;
        var ang = Math.atan2(to.y - from.y, to.x - from.x) * 57.3;
        show("cl-fea", from, -20, .5, 2, 350, d, CL_FEATHER);
        show("cl-wing", from, 0, .2, .45, 500, d, clBird());
        fly("cl-sword", from, to, ang + 90, .7, 340, d + 120, CL_SWORD);
        fly("cl-wing", from, to, ang + 90, .4, 340, d + 150, clBird());
        slash(to, -30, d + 420, .8); boom(to, d + 470, .7);
      });
      if (id.indexOf("changli.") !== 0) return;
      var kind = id.slice(8), me = mid(x.sourceInstanceId), ts = (x.targetInstanceIds || []).map(mid).filter(Boolean); if (!me || !ts.length) return;
      var t = ts[0], face = Math.atan2(t.y - me.y, t.x - me.x) * 57.3, side = { x: me.x + 46 * S, y: me.y - 10 };
      var c0 = { x: root.innerWidth / 2, y: root.innerHeight * .42 };
      if (kind === "basic") {
        show("cl-core", me, 0, 1.4, .2, 380, 0);
        fx("cl-sword", side, [{ transform: T(0, .7, .05), opacity: 0 }, { transform: T(0, .8), opacity: 1, offset: .65 }, { transform: T(face + 90, .8), opacity: 0 }], 500, 80, CL_SWORD);
        feathers(me, 6, 100, 65);
        fly("cl-arc", me, t, face + 90, 1, 300, 480, CL_ARC);
        slash(t, 30, 700, 1); boom(t, 760, .8);
        show("cl-scar", t, -38, .4, 1.1, 550, 800);
      } else if (kind === "skill") {
        show("cl-dim", c0, 0, 1, 1, 2100, 0);
        show("cl-sigil", me, 0, .3, 1.1, 1400, 0, clSigil());
        [-1, 1].forEach(function (k) { fx("cl-ribbon", me, [{ transform: T(k * 20, .2), opacity: 0 }, { opacity: 1, offset: .4 }, { transform: T(k * 380, 1.2), opacity: 0 }], 900, 0); });
        feathers(me, 8, 120, 85, 800);
        [-105, -35, 35, 105].forEach(function (a, i) { var q = { x: me.x + Math.sin(a / 57.3) * 100 * S, y: me.y - Math.cos(a / 57.3) * 90 * S };
          show("cl-sword", q, a * .4, .3, .65, 700, 280 + i * 90, CL_SWORD);
          fly("cl-sword", q, t, Math.atan2(t.y - q.y, t.x - q.x) * 57.3 + 90, .7, 280, 900 + i * 130, CL_SWORD); });
        [-42, 42, -12, 18].forEach(function (a, i) { slash(t, a, 1120 + i * 150, .9); });
        slash(t, 0, 1760, 1.8); show("cl-bird", t, 0, .2, .8, 650, 1800, clBird()); boom(t, 1830, 1.3);
      } else if (kind === "skill_enhanced") {
        show("cl-dim", c0, 0, 1, 1, 2500, 0);
        show("cl-bird", me, 0, .2, .85, 1300, 0, clBird());
        fx("cl-sword", { x: me.x, y: me.y - 70 * S }, [{ transform: T(0, 2.4, 0), opacity: 0 }, { transform: T(0, 1.5), opacity: 1, offset: .6 }, { transform: T(face + 90, 1.7), opacity: 0 }], 1100, 200, CL_SWORD);
        fly("cl-bird", me, t, face + 90, .75, 500, 1200, clBird());
        slash(t, 62, 1350, 2); [-48, 48, 0].forEach(function (a, i) { slash(t, a, 1580 + i * 130, 1.3); });
        ts.forEach(function (p, n) { boom(p, 1900 + n * 80, n ? 1.1 : 1.9); show("cl-ring", p, 0, .3, 4, 700, 2000); });
      } else if (kind === "ult") {
        var goal = { x: 0, y: 0 }; ts.forEach(function (p) { goal.x += p.x / ts.length; goal.y += p.y / ts.length; });
        var high = { x: c0.x, y: root.innerHeight * .36 };
        show("cl-dim", c0, 0, 1, 1, 3900, 0);
        fx("cl-sigil", me, [{ transform: T(0, .2), opacity: 0 }, { transform: T(90, 2.2), opacity: .9, offset: .25 }, { transform: T(220, 2.5), opacity: 0 }], 2600, 0, clSigil());
        for (var i = 0, m = lite ? 8 : 16; i < m; i++) { var a = i * 6.283 / m; fly("cl-fea", { x: me.x + Math.cos(a) * 190, y: me.y + Math.sin(a) * 190 }, me, a * 57, .8, 700, i * 30, CL_FEATHER); }
        fx("cl-bird", high, [{ transform: T(0, .3, null, me.x - high.x, me.y - high.y), opacity: 0 }, { transform: T(0, 1.3), opacity: 1, offset: .4 }, { transform: T(0, 1.75), opacity: 1, offset: .82 }, { transform: T(0, .9, null, 0, -40), opacity: 0 }], 2200, 500, clBird());
        show("cl-sea", { x: c0.x, y: root.innerHeight }, 0, 1, 1, 2700, 1100);
        [1, -1].forEach(function (k, i) { fx("cl-sigil", high, [{ transform: T(0, 1 + i), opacity: 0 }, { opacity: .55, offset: .3 }, { transform: T(k * 180, 2 + i), opacity: 0 }], 1900, 1100, clSigil()); });
        for (var j = 0; j < (lite ? 4 : 8); j++) fly("cl-ribbon", { x: -80, y: root.innerHeight * (.15 + j * .1) }, { x: root.innerWidth + 80, y: root.innerHeight * (.6 - j * .05) }, j * 40, .8, 1100, 1200 + j * 90);
        fx("cl-title", { x: c0.x, y: root.innerHeight * .7 }, [{ transform: "translate(-50%,-50%) scale(1.6)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(1)", opacity: 1, offset: .2 }, { transform: "translate(-50%,-50%) scale(1.03)", opacity: 1, offset: .85 }, { opacity: 0, transform: "translate(-50%,-50%)" }], 1400, 1400, "<b>Radiance of Fealty</b>");
        var dir = Math.atan2(goal.y - high.y, goal.x - high.x) * 57.3 + 90;
        for (var k = 0; k < 4; k++) fly("cl-flame", high, goal, k * 45, 1.2 - k * .2, 450, 2650 + k * 70);
        fly("cl-bird", high, goal, dir, 1.1, 500, 2650, clBird());
        show("cl-bird", goal, 0, 1, 1.9, 600, 3100, clBird());
        ts.forEach(function (p, n) { var d = 3100 + n * 60; boom(p, d, 1.9); slash(p, n % 2 ? 40 : -40, d, 1.4); show("cl-crack", { x: p.x, y: p.y + 45 }, 0, .4, 1.2, 800, d + 80); });
        feathers(goal, 18, 3300, 230, 1100);
      }
    }
    /* Hysilens: read-only DoT badges on afflicted cards and the Zone backdrop. */
    function hyFx(ch, card) {
      var icons = { hys_wind_shear: ["🌪", "#6dffc4"], hys_bleed: ["🩸", "#ff4d79"], hys_burn: ["🔥", "#ff9a3d"], hys_shock: ["⚡", "#c58bff"] };
      var list = ch.defeated ? [] : ch.statusEffects.filter(function (e) { return !!icons[e.effectId]; }), sig = list.map(function (e) { return e.effectId; }).join(), k = card.hyDots;
      if (!sig) { if (k) { k.remove(); card.hyDots = null; } }
      else { if (!k) { k = card.hyDots = el("span", "hy-dots", card); k.setAttribute("aria-hidden", "true"); } if (k.getAttribute("data-s") !== sig) { k.setAttribute("data-s", sig); k.textContent = ""; list.forEach(function (e) { el("i", "", k, icons[e.effectId][0]).style.setProperty("--c", icons[e.effectId][1]); }); } }
    }
    function hyZone() {
      var on = c.battle.getCharacters().some(function (h) { return !h.defeated && h.statusEffects.some(function (e) { return e.effectId === "hys_field"; }); }), z = field.querySelector(".hy-zonebg");
      if (on && !z) { z = el("div", "hy-zonebg"); z.setAttribute("aria-hidden", "true"); el("i", "", z); el("i", "", z); [8, 27, 48, 70, 89].forEach(function (x, i) { var n = el("b", "", z, i % 2 ? "♫" : "♪"); n.style.left = x + "%"; n.style.animationDelay = i * 0.9 + "s"; }); field.insertBefore(z, field.firstChild); }
      else if (!on && z) z.remove();
    }
    function paintCard(id) { var ch = c.battle.getCharacter(id); if (ch && cards[id]) paintHP(ch); }
    var presenter = null, onVis = null;
    if (VFX && c.vfx) {
      try {
        presenter = VFX.createPresenter({ layer: fxLayer, clock: c.clock, cardEl: function (id) { return cards[id] && cards[id].card; }, display: c.setDisplay, before: function (id) { var d = c.view.display && c.view.display[id]; return d ? d.shield : null; }, charOf: function (id) { return c.battle.getCharacter(id); } });
        c.setPresenter(presenter); c.onPaint = paintCard;
        (function () {
          var last = 0;
          c.battle.getLog({ sinceSequence: 0 }).forEach(function (x) { last = Math.max(last, x.sequenceNumber); });
          var watch = setInterval(function () {
            if (!box.isConnected) return clearInterval(watch);
            var hit = false;
            c.battle.getLog({ sinceSequence: last }).forEach(function (x) { if (x.sequenceNumber <= last) return; last = x.sequenceNumber; if (x.eventType === "MAHO_ADAPT") hit = true; });
            if (hit && window.gaMahoWheel) window.gaMahoWheel();
          }, 150);
        })();
        c.megumiStage = function (j) {
          if (j.skill === "megumi.mahoraga" && window.gaMahoMusic && !c.mahoSong) c.mahoSong = 1, window.gaMahoMusic(box, function () { return c.finished(); });
          var who = j.skill && j.skill !== "megumi.chimera" && c.battle.getCharacter(j.actor);
          if (who && who.statusEffects.some(function (e) { return e.effectId === "mg_chimera_atk"; }) && window.gaGooShatter)
            window.gaGooShatter(box, (j.targets || []).filter(function (id) { return id !== j.actor && cards[id]; }).map(function (id) { return cards[id].card; }), j.skill === "megumi.serpent" ? 1400 : j.skill === "megumi.elephant" ? 1600 : 500);
          function at(id) { var n = cards[id] && cards[id].card; if (!n) return null; var r = n.getBoundingClientRect(), b = box.getBoundingClientRect(); return { x: r.left - b.left + r.width / 2, y: r.top - b.top + r.height / 2, w: r.width, h: r.height }; }
          if (window.gaMgSet && /^megumi\.(basic|serpent|elephant|ult|chimera)$/.test(j.skill)) {
            if (j.skill === "megumi.chimera" && window.gaMgHold && VFX.Settings.get() !== "off") { var me = c.battle.getCharacter(j.actor); window.gaMgHold({ box: box, cardEl: function (id) { return cards[id] && cards[id].card; }, enemies: c.battle.getCharacters().filter(function (t) { return me && t.teamId !== me.teamId; }).map(function (t) { return t.instanceId; }), active: function () { var u = c.battle.getCharacter(j.actor); return !!u && !u.defeated && !c.finished() && u.statusEffects.some(function (e) { return e.effectId === "mg_chimera_atk"; }); } }); }
            return window.gaMgSet({ skill: j.skill, box: box, level: VFX.Settings.get(), from: at(j.actor), to: (j.targets || []).filter(function (id) { return id !== j.actor; }).map(at).filter(Boolean) });
          }
          if (/^megumi\.(ult|serpent|chimera)$/.test(j.skill)) return window.gaMegumiPlus ? window.gaMegumiPlus({ enemies: c.battle.getCharacters().filter(function (t) { var m = c.battle.getCharacter(j.actor); return m && t.teamId !== m.teamId; }).map(function (t) { return t.instanceId; }), skill: j.skill, actor: j.actor, targets: j.targets || [], box: box, level: VFX.Settings.get(), cardEl: function (id) { return cards[id] && cards[id].card; },
            active: function () { var u = c.battle.getCharacter(j.actor); return !!u && !u.defeated && !c.finished() && u.statusEffects.some(function (e) { return e.effectId === "mg_chimera_atk"; }); } }) : null;
          if (j.skill === "megumi.skill" && window.gaNue) return window.gaNue({ box: box, level: VFX.Settings.get(), from: at(j.actor), to: (j.targets || []).map(at).filter(Boolean) });
          return window.gaMegumiFx ? window.gaMegumiFx({ pts: (((c.battle.getCharacter((j.targets || [])[0]) || {}).metadata || {}).maho || {}).pts, kind: j.kind, box: box, level: VFX.Settings.get(), from: at(j.actor), to: (j.targets || []).map(at).filter(Boolean) }) : null;
        };
        c.sparkleStage = function (g) {
          if (!window.gaSpk || VFX.Settings.get() === "off") return null;
          var t = window.gaSpk.timing(g.skillId === "sparkle.ult" ? "ult" : "skill", VFX.Settings.get());
          return { dur: t.dur, hit: t.hit, stop: window.gaSpk.clear };
        };
        c.furinaStage = function (o) { o.box = box; o.level = VFX.Settings.get(); o.cardEl = function (id) { return cards[id] && cards[id].card; }; return root.GA_FurinaVFX ? root.GA_FurinaVFX.play(o) : null; };
        onVis = function () { if (root.document.hidden) c.skip(); };           /* background tab: finish at once instead of replaying stale effects */
        root.document.addEventListener("visibilitychange", onVis);
      } catch (e) { presenter = null; }
    }
    skip.onclick = function () { clClear(); if (window.PhrolovaVFX) window.PhrolovaVFX.cleanup(); if (window.CartVFX) window.CartVFX.cleanup(); c.skip(); };
    fxBtn.onclick = function () { if (VFX) { VFX.Settings.next(); render(); } };
    if (window.GaGfx) window.GaGfx.mount(fxBtn);
    box.onkeydown = function (e) {
      if (c.local) { if (e.stopPropagation) e.stopPropagation(); if (e.repeat && e.preventDefault) e.preventDefault(); }
      if (e.key === "Escape") { if (e.repeat) return; if (opened) { inspect(null); return; } if (c.view.animating) { clClear(); c.skip(); } else if (asking) { asking = false; render(); } else if (!c.cancel() && !c.over()) { asking = true; render(); } return; }
      var i = TYPES.indexOf(["basic", "skill", "ultimate"][Number(e.key) - 1]); if (i >= 0 && !asking && modal.hidden) spxPress(TYPES[i]);
    };
    exit.onclick = function () { asking = true; render(); };
    no.onclick = function () { asking = false; render(); };
    yes.onclick = onExit;
    var spBtn = null;
    function render() {
      if (c.view.disposed) return;
      var a = c.actor(), anim = !!c.view.animating, mine = c.can(a) && !anim, op = mine && c.view.selected ? c.option(c.view.selected) : null;
      c.battle.getCharacters().forEach(function (ch) {
        var k = cards[ch.instanceId], target = !!op && op.targets.indexOf(ch.instanceId) >= 0;
        k.card.classList.toggle("now", !anim && !!a && a.instanceId === ch.instanceId); k.card.classList.toggle("tg", target);
        var al = ch.characterName + (ch.defeated ? ", defeated" : "") + (target ? ", valid target" : ""); if (k.al !== al) { k.al = al; k.card.setAttribute("aria-label", al); } var bt = ch.defeated ? "DOWN" : target ? "TARGET" : (!anim && a && a.instanceId === ch.instanceId) ? "ACTIVE" : "";
        set(k.badge, bt); k.badge.className = "ga-badge" + (bt === "DOWN" ? " d" : bt === "TARGET" ? " t" : "");
        k.card.classList.toggle("act", anim && actId === ch.instanceId); k.card.classList.toggle("dead", !!ch.defeated);
        paintHP(ch);
        if (k.card.getAttribute("data-c") !== ch.characterId) {
          k.card.setAttribute("data-c", ch.characterId); if (window.gaSkin && typeof c !== "undefined" && c.battle) window.gaSkin(card, ch, c); var hd = k.card.querySelector(".ga-art").parentNode, art = hd.querySelector(".ga-art"); art.textContent = "";
          art.nextSibling.textContent = ch.characterName;
          if (window.GachaArena.Images) window.GachaArena.Images.mount(art, ch.characterId, "portrait"); else art.textContent = "☸";
        }
        k.card.parentNode.hidden = !!ch.reviveState.reviveBlocked && ch.defeated && c.battle.getCharacters().some(function (x) { return x.teamId === ch.teamId && x.characterId === "jjk.mahoraga"; });
        var brk = ch.statusEffects.some(function (e) { return e.effectId === "ga_broken"; }), tm = ch.statusEffects.filter(function (e) { return e.effectId === "ga_toughness"; })[0];
        fill(k.tg, brk ? 0 : (tm ? tm.metadata.left : 80) / 80);
      if (!k.tgText) k.tgText = el("b", "", k.tg.parentNode);
      set(k.tgText, ch.defeated ? "" : brk ? "BREAKED" : "BREAK " + Math.ceil(tm ? tm.metadata.left : 80) + "/80");
      if (brk && !k.wasBrk && !ch.defeated) { var sb = k.tg.parentNode; sb.classList.add("smash"); setTimeout(function () { sb.classList.remove("smash"); }, 650); } else if (!brk || ch.defeated) k.tg.parentNode.classList.remove("smash");
      if (k.wasBrk && !brk && !ch.defeated) { var tb = k.tg.parentNode; tb.classList.add("rec"); setTimeout(function () { tb.classList.remove("rec"); }, 1700); } k.wasBrk = brk;
      if (!k.mg) k.mg = el("span", "mg-mark", k.card);
      ["down:mg_defdown", "shock:mg_shock", "hemo:maho_hemo"].forEach(function (p) { p = p.split(":"); k.mg.classList.toggle(p[0], !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === p[1]; })); }); k.card.classList.toggle("broken", brk && !ch.defeated);
        var sbk = !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "ga_broken" && e.metadata && e.metadata.superBy; });
        k.card.classList.toggle("sbrk", sbk);
        if (sbk) { set(k.tgText, "SUPER BREAK"); if (!k.sbFire) k.sbFire = el("span", "sb-fire", k.card); } else if (k.sbFire) { k.sbFire.remove(); k.sbFire = null; }
        var fc = !ch.defeated && ch.statusEffects.filter(function (e) { return e.effectId === "fg_cloud"; })[0], fl = fc ? fc.metadata.left : null;
        if (fl > 0) { if (!k.fgBar) { k.fgBar = el("span", "fg-cloud", k.card); el("i", "", k.fgBar); } k.fgBar.firstChild.style.width = (fl / 20 * 100) + "%"; }
        else if (k.fgBar) { k.fgBar.remove(); k.fgBar = null; if (fl === 0 && window.gaFgShatter) window.gaFgShatter(k.card); }
        if (window.gaFgCard) window.gaFgCard(k.card, ch);
        if (window.gaDlCard) window.gaDlCard(k.card, ch);
        k.card.classList.toggle("fg-pray", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "fg_pray"; }));
        k.card.classList.toggle("rm-ext", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "ga_broken" && e.metadata && e.metadata.rmExt; }));
        k.card.classList.toggle("rm-song", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "rm_dmg"; }));
        k.card.classList.toggle("ty-bene", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "ty_bene"; }));
        k.card.classList.toggle("rm-res", !ch.defeated && ch.statusEffects.some(function (e) { return e.effectId === "rm_res"; }));
        var max = ch.maxEnergy || ch.ultimateEnergyCost, stt = c.stateOf ? c.stateOf(ch.instanceId) : "";
        if (stt) k.card.setAttribute("data-fxs", stt); else k.card.removeAttribute("data-fxs");
        k.en.parentNode.hidden = ch.energyMode === "none"; if (max) fill(k.en, ch.currentEnergy / max);
        k.en.parentNode.classList.toggle("mv-fs", ch.characterId === "genshin.mavuika"); set(k.enText, ch.characterId === "genshin.mavuika" ? "FS " + Math.round(ch.currentEnergy) + "/200 · NS " + (ch.metadata.mvNS || 0) + (ch.metadata.mvC ? " · Crucible " + ch.metadata.mvC : "") : ch.energyMode === "none" ? "No Energy" : "Energy " + Math.round(ch.currentEnergy) + (max ? "/" + max : ""));
        set(k.res, c.resources(ch.instanceId).join(" · "));
      hyCard(k.card, ch);
        if (ch.metadata.maho && !c.mahoSong && window.gaMahoMusic) { c.mahoSong = 1; window.gaMahoMusic(box, function () { return c.finished(); }); }
        if (ch.metadata.maho) set(k.res, "☸ Offense ×" + (ch.metadata.maho.off || 0) + " (+" + 15 * (ch.metadata.maho.off || 0) + "%) · " + (ch.metadata.maho.pts < 6 ? "Adaptation " + ch.metadata.maho.pts + "/6" : ch.cooldowns["maho.ult"] > 0 ? "Slash CD " + ch.cooldowns["maho.ult"] : "Slash unlocked"));
        var mh = ch.characterId === "jjk.mahoraga" && !ch.defeated && ch.metadata.maho;
        if (mh && !k.wh) k.wh = el("span", "mh-wh", k.card);
        if (k.wh) { k.wh.hidden = !mh; if (mh) { k.wh.classList.toggle("rdy", mh.pts >= 6); k.wh.style.setProperty("--o", Math.min(8, mh.off || 0)); } }
        kafkaShock(ch, k.card);
        bsFx(ch, k.card);
        jqFx(ch, k.card); swFx(ch, k.card);
        hyFx(ch, k.card);
        furinaFx(ch, k.card);
        if (window.gaSpk) window.gaSpk.paint(k.card, ch, !ch.defeated && !c.finished() && !(base.CombatVFX && base.CombatVFX.Settings.get() === "off"));
        fireflyAura(ch, k.card, stt);
        changliAura(ch, k.card); lupaAura(ch, k.card); brantAura(ch, k.card); ciCardFx(ch, k.card);
        lordAura(ch, k.card); castoAura(ch, k.card);
        effList(ch, k);
        if (!k.sts) k.sts = el("span", "ga-sts", k.card);
        var up = 0, down = 0; Array.prototype.forEach.call(k.fx.children, function (n) { if (n.className === "bad") down++; else up++; });
        var h = (up ? "<b>▲" + up + "</b>" : "") + (down ? "<i>▼" + down + "</i>" : ""); if (k.sts.innerHTML !== h) k.sts.innerHTML = h;
        if (opened === ch.instanceId) { set(shName, ch.characterName); set(shInfo, [k.hpText.textContent, k.enText.textContent, k.res.textContent].filter(Boolean).join(" · ")); }
      });
      if (!anim && a) actId = a.instanceId;
      box.classList.toggle("ga-focus", !c.over() && !!(a || anim)); box.classList.toggle("ga-aim", !!op);
      set(turnNo, "Turn " + (c.battle.getInfo().actionNumber || 1));
      gallagherFx();
      shoreFx();
      vfxDispatch();
      hyZone();
      var order = (a ? [{ instanceId: a.instanceId, now: true }] : []).concat(c.timeline().filter(function (r) { return !a || r.instanceId !== a.instanceId; })), sig = order.map(function (r) { return r.instanceId + (r.now ? "*" : ""); }).join("|");
      var tn = 0, redraw = line.getAttribute("data-sig") !== sig; if (redraw) { line.textContent = ""; line.setAttribute("data-sig", sig); }
      (redraw ? order : []).forEach(function (r) {
        var ch = c.battle.getCharacter(r.instanceId), sm = r.ownerId && c.battle.getCharacter(r.ownerId);
        var chip = el("span", "ga-chip" + ((ch || sm || {}).teamId === "B" ? " e" : "") + (r.now ? " now" : ""), line, (r.now ? "▶ " : (++tn) + ". ") + (ch ? ch.characterName : (c.summonName(r.instanceId) || "Summon")));
        var pn = !ch && c.summonName(r.instanceId), ps = { "Netherwing": ["🐉", "#a46bff"], "Evey": ["🪼", "#e0386b"], "Little Ica": ["🦄", "#6fd3ff"] }[pn];
        if (ps) { chip.textContent = ps[0] + " " + chip.textContent; chip.style.border = "2px solid " + ps[1]; if (r.now) chip.style.boxShadow = "0 0 12px " + ps[1]; if (chip.animate) chip.animate([{ transform: "scale(.6)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], 350); }
      });
      if (!anim) { c.battle.getLog({ sinceSequence: seen }).forEach(function (x) { if (x.sequenceNumber <= seen) return; seen = x.sequenceNumber; if (/^MAHO_(?!SUMMON)/.test(x.eventType) && window.gaJjkFx && !(VFX && VFX.Settings.get() === "off")) window.gaJjkFx(x.eventType, box); log.insertBefore(el("li", "", null, x.message || x.eventType), log.firstChild); });
        while (log.childNodes.length > 80) log.removeChild(log.lastChild); }
      set(info, anim ? "Resolving action…" : a ? (c.online ? c.online.turn(seatName(a.teamId)) + ": " : c.local ? seatName(a.teamId) + "’s turn: " : mine ? "Your turn: " : "Enemy turn: ") + a.characterName + " · Skill Points " + a.currentSP : "Battle over");
      set(autoBtn, c.auto ? "⏸ Auto: ON" : "▶ Auto: OFF"); autoBtn.setAttribute("aria-pressed", String(!!c.auto)); autoBtn.style.cssText = c.auto ? "border-color:#ffd34d;background:#4a3a0c" : "";
      skip.hidden = !anim; if (VFX && c.vfx) set(fxBtn, "FX: " + VFX.Settings.get());
      var why = [];
      TYPES.forEach(function (t) {
        var o = mine ? c.option(t) : null, b = buttons[t];
        b.b.disabled = !o || !!o.reason; b.b.className = (c.view.selected === t ? "sel" : "") + (t === "ultimate" && o && !o.reason ? " rdy" : "") + (t !== "ultimate" && o && !o.reason && a.metadata.jhExtra ? " xtra" : ""); b.b.title = o && o.reason ? o.reason : "";
        set(b.name, o && o.skill ? o.skill.name : LABEL[t]);
        var enh = !!(o && o.skill && (/_enhanced$|^hiyuki\.(jade|quickdraw|liberation)$/.test(o.skill.id) || (o.skill.id === "lucilla.skill" && a.metadata.lu && a.metadata.lu.n >= 3)));
        b.b.classList.toggle("ga-enh", enh);
        var jhi = t === "skill" && o && o.skill ? { "jinhsi.skill": "base", "jinhsi.skill_enhanced": "enh" }[o.skill.id] : null;
        if (jhi) b.b.setAttribute("data-jh", jhi); else b.b.removeAttribute("data-jh");
        var cs = o && o.skill ? [(o.skill.spCost > 0 ? o.skill.spCost + " SP" : ""), ((o.skill.energyCost != null ? o.skill.energyCost : t === "ultimate" && a ? a.ultimateEnergyCost : 0) > 0 ? (o.skill.energyCost != null ? o.skill.energyCost : a.ultimateEnergyCost) + " Energy" : "")].filter(Boolean).join(" · ") : "";
        set(b.sub, o && o.reason ? o.reason : LABEL[t] + (cs ? " · " + cs : t === "ultimate" && o && o.skill ? " · READY" : ""));
        if (o && o.reason) why.push(LABEL[t] + ": " + o.reason);
      });
      spxDock(a, mine);
      var isPh = a && a.characterId === "wuwa.phoebe", sp = mine && (a.characterId === "jjk.megumi" || isPh || a.characterId === "genshin.mavuika") ? c.option("special") : null;
      if (!spBtn) { spBtn = el("button", "ga-maho", dock); spBtn.type = "button"; spBtn.style.cssText = "width:100%;min-height:40px;margin-top:4px;padding:6px;border:2px solid #d9b76a;border-radius:8px;background:#1b1030;color:#f7e3a8"; spBtn.onclick = function () { c.select("special"); }; }
      spBtn.hidden = !sp; if (sp) { spBtn.disabled = !!sp.reason; set(spBtn, a.characterId === "genshin.mavuika" ? "Flamestrider · 1 SP — " + (sp.reason || (c.view.selected === "special" ? "chọn mục tiêu / pick target" : "150% ATK")) : isPh ? (a.uniqueState.state.values.state === "absolution" ? "✠ Absolution → Confession" : "❂ Confession → Absolution") + " — " + (sp.reason || (c.view.selected === "special" ? "tap Phoebe" : "Turn of Faith")) : "☸ Mahoraga [" + sp.cost + " Energy] — " + (sp.reason || (c.view.selected === "special" ? "tap Megumi to confirm the sacrifice" : "READY (sacrifices the whole team)"))); }
      set(msg, anim ? "" : c.view.message || (op ? "Choose a target for " + (op.skill ? op.skill.name : "this action") + ": click, tap or press Enter on a highlighted character. Esc cancels." : why.join(" · ") || (mine ? "Choose an action." : "")));
      var bn = anim ? (c.view.lastSkill ? c.view.lastActor + " — " + c.view.lastSkill : "") : a ? (a.metadata.jhExtra ? "⚡ Extra Action · " : "") + (c.online ? c.online.turn(seatName(a.teamId)) + " · " : c.local ? seatName(a.teamId) + "’s turn · " : mine ? "Your turn · " : "Enemy turn · ") + a.characterName : "";
      if (banner.textContent !== bn) { banner.textContent = bn; banner.classList.remove("on"); if (bn) { void banner.offsetWidth; banner.classList.add("on"); } }
      cancel.hidden = !(mine && c.view.selected);
      if (root.gaHud) root.gaHud(c, box, cards);
      var over = c.over(), closed = modal.hidden;
      if (c.limit) {
        var tally = box.querySelector(".wb-tally") || box.appendChild(root.document.createElement("div")); tally.className = "wb-tally";
        set(tally, "Actions left: " + c.battle.getCharacters().filter(function (x) { return /^A[1-4]$/.test(x.instanceId); }).map(function (x) { return x.characterName + " " + (x.defeated ? "–" : c.limit - (c.used[x.instanceId] || 0)); }).join("  |  "));
        if (over && c.timeUp && !c.shownTimeUp) {
          c.shownTimeUp = true; var tu = root.document.createElement("div"); tu.className = "wb-timeup"; tu.setAttribute("role", "status"); tu.innerHTML = "<span>⏳</span><b>Time’s up!</b>";
          root.document.body.appendChild(tu); setTimeout(function () { tu.remove(); }, 2600);
        }
      }
      modal.hidden = !over && !asking; no.hidden = over; c.hold((asking || c.infoOpen) && !over);
      set(title, over ? (c.timeUp ? "Time’s up" : c.winner() === "A" ? "Victory" : c.winner() === "B" ? "Defeat" : "Draw") : "Leave this battle? Progress will be lost.");
      var inf = c.battle.getInfo(), alive = function (tm) { return c.battle.getCharacters().filter(function (x) { return x.teamId === tm && !x.defeated; }).length; };
      set(stats, over ? "Actions taken: " + inf.actionNumber + " · Allies standing: " + alive("A") + "/4 · Enemies standing: " + alive("B") + "/" + c.battle.getCharacters().filter(function (x) { return x.teamId === "B"; }).length : "");
      set(yes, over ? "Return to hub" : "Leave battle");
      if (over && !c.paidMatch) { c.paidMatch = true; if (root.gaMatchPay) root.gaMatchPay(c); }
      if (over && (c.encounter || c.ranked) && c.resultView) { var rn = c.resultView(); if (rn && rv.firstChild !== rn) { rv.textContent = ""; rv.appendChild(rn); } } else if (rv.firstChild) rv.textContent = "";
      retry.hidden = c.ranked || !(c.encounter || c.local) || !onRetry; set(retry, c.local ? (over ? "Rematch" : "Restart match") : over ? "Retry" : "Restart encounter");
      swap.hidden = c.ranked || !(c.local && over && onTeams);
      if (c.local) {
        if (over) { set(title, c.winner() ? seatName(c.winner()) + " Victory" : "Draw"); set(stats, "Actions taken: " + inf.actionNumber + "\nPlayer 1 standing: " + alive("A") + "/4\nPlayer 2 standing: " + alive("B") + "/4"); set(yes, "Return to Arena"); }
        var next = over || asking ? null : c.handover(), was = hand.hidden;
        hand.hidden = !next;
        if (next) { hand.setAttribute("data-t", next); set(handTitle, seatName(next) + "’s turn"); set(handSub, "Pass the device to " + seatName(next) + ". " + a.characterName + " acts next."); set(ready, "I’m " + seatName(next) + ", continue"); if (was && ready.focus) ready.focus(); }
      }
      if (over && c.encounter) {
        var names = function (tm, down) { return c.battle.getCharacters().filter(function (x) { return x.teamId === tm && !!x.defeated === down; }).map(function (x) { return x.characterName; }).join(", ") || "none"; };
        set(stats, c.encounter.name + "\nTurns: " + inf.turnNumber + ", Actions: " + inf.actionNumber + "\nAllies remaining (" + alive("A") + "/4): " + names("A", false) + "\nEnemies defeated (" + (c.battle.getCharacters().filter(function (x) { return x.teamId === "B" && x.defeated; }).length) + "/" + c.battle.getCharacters().filter(function (x) { return x.teamId === "B"; }).length + "): " + names("B", true));
      }
      var blocked = !modal.hidden || !hand.hidden;
      [top, mid, dock].forEach(function (n) { if (blocked) n.setAttribute("inert", ""); else n.removeAttribute("inert"); });
      if (c.online) c.online.paint({ over: over, title: title, stats: stats, yes: yes, no: no, leave: exit });
      if (closed && !modal.hidden && hand.hidden) (over ? yes : no).focus();
    }
    c.onChange = render; render();
    return { element: box, render: render, presenter: presenter, destroy: function () {
      c.onChange = null; c.onPaint = null;
      if (onVis) root.document.removeEventListener("visibilitychange", onVis);
      clClear();
      if (presenter) { c.setPresenter(null); presenter.destroy(); presenter = null; }
      if (box.parentNode) box.parentNode.removeChild(box);
      var sweep = function () {
        if (root.document.getElementById("gaBattle")) return;
        try { if (root.SparxieVFX) root.SparxieVFX.cleanup(); } catch (e) { /* cleanup only */ }
        ["gaTyClear", "gaSuClear", "gaDlClear"].forEach(function (k) { try { if (root[k]) root[k](); } catch (e) { /* cleanup only */ } });
        Array.prototype.forEach.call(root.document.querySelectorAll(".znx,.hyfx,.slfx-cv,.sara-vfx-layer,.fu-vfx,.bi-vfx,.spkfx,.rn-cv,.yaoguang-vfx-layer,.asmo-fx,.dl-cv"), function (n) { n.remove(); });
      };
      sweep(); setTimeout(sweep, 800); setTimeout(sweep, 2600);
    } };
  }

  /* ---- lifecycle ---- */
  var live = null;
  function open(opts) {
    if (live) return live.controller;
    root.GA_TEST = !!(opts && opts.testMode);
    var doc = root.document, nav = doc.getElementById("navRoot"), back = doc.activeElement;
    var c = createController(opts), ui = mount(doc.body, c, opts && opts.onExit || close, function () { close(); if (opts && opts.onRetry) opts.onRetry(); else open(opts); },
      opts && opts.onChangeTeams ? function () { close(); opts.onChangeTeams(); } : null);
    live = { controller: c, ui: ui, nav: nav, back: back };
    if (nav) nav.setAttribute("inert", "");
    c.start(); return c;
  }
  function close() {
    if (!live) return false;
    var l = live; live = null; root.GA_TEST = false; if (l.controller.resultView && l.controller.finished()) l.controller.resultView(); l.ui.destroy(); l.controller.dispose();
    if (l.nav) l.nav.removeAttribute("inert");
    if (l.back && l.back.focus) l.back.focus();
    return true;
  }

  /* ---- input: hub entry ---- */
  var card = root.document && root.document.querySelector("#nvGachaHub .gh-card.offline");
  if (card) {
    [".gh-soon", ".gh-lock", ".gh-plan"].forEach(function (s) { var n = card.querySelector(s); if (n) n.remove(); });
    card.querySelector(".gh-cd").textContent = "4v4 turn-based battle against a computer-controlled mirror team.";
    var play = el("button", "ga-play", card, "Start battle"); play.type = "button"; play.onclick = function () { open(); };
    var status = root.document.querySelector("#nvGachaHub .gh-status"); if (status) status.textContent = "Offline battle is playable";
  }

  /* ---- tests: GachaArena.DevTests.runBattleUI() ---- */
  function runTests() {
    var results = [];
    function yes(v, m) { if (!v) throw new Error(m || "assertion failed"); }
    function t(name, fn) {
      var c, ui; try { c = createController({ ai: false, seed: 7, vfx: false }); c.start(); var host = root.document.createElement("div"); fn(c, function () { ui = mount(host, c, function () {}); return host; }); results.push({ name: name, pass: true }); }
      catch (e) { results.push({ name: name, pass: false, error: String(e.message || e) }); }
      finally { if (ui) ui.destroy(); if (c) c.dispose(); }
    }
    function toPlayer(c) { for (var i = 0; i < 40 && c.actor() && c.actor().teamId === "B"; i++) c.enemyAct(); yes(c.actor() && c.actor().teamId === "A", "no player turn"); }
    t("4A state initialization", function (c) { yes(c.battle.getCharacters().length === 8 && c.actor() && c.view.selected === null); });
    t("4A renders battle state", function (c, m) { var h = m(); yes(h.querySelectorAll(".ga-card").length === 8); yes(h.textContent.indexOf("HP " + Math.round(c.battle.getCharacter("A1").currentHP)) >= 0); });
    t("4A action availability", function (c) { toPlayer(c); yes(!c.option("basic").reason); var u = c.option("ultimate"); yes(u.reason && !c.select("ultimate"), "ultimate should be locked"); });
    t("4A target selection", function (c) { toPlayer(c); var n = c.battle.getInfo().actionNumber; yes(c.select("basic")); yes(!c.choose("A1").ok); yes(c.battle.getInfo().actionNumber === n); });
    t("4A resource display", function (c, m) { var h = m(); yes(h.textContent.indexOf("Skill Points") >= 0); var r = c.resources("A1"); yes(r.length && h.textContent.indexOf(r[0]) >= 0); });
    t("4A defeated characters", function (c, m) { toPlayer(c); var hp = c.battle.getCharacter("B1").currentHP; c.battle.adjustResource("B1", "hp", -hp); c.battle.markDefeated("B1"); yes(c.battle.getCharacter("B1").defeated, "not defeated"); c.select("basic"); yes(c.option("basic").targets.indexOf("B1") < 0); yes(m().querySelector(".ga-card.dead")); });
    t("4A duplicate action prevention", function (c) { toPlayer(c); var n = c.battle.getInfo().actionNumber; c.select("basic"); var id = c.option("basic").targets[0]; yes(c.choose(id).ok); yes(!c.choose(id).ok); yes(c.battle.getInfo().actionNumber === n + 1); });
    t("4A lifecycle and cleanup", function (c, m) { var h = m(); yes(c.dispose() && !c.dispose()); yes(!c.actor() && c.onChange === null); });
    ["A", "B"].forEach(function (w) {
      t("4A " + (w === "A" ? "victory" : "defeat") + " handling", function (c, m) {
        var h = m();
        for (var i = 0; i < 600 && !c.finished(); i++) {
          var a = c.actor(); yes(a, "stalled");
          c.battle.getCharacters().forEach(function (x) { if (x.teamId !== w && !x.defeated && x.currentHP > 1) c.battle.adjustResource(x.instanceId, "hp", 1 - x.currentHP); });
          if (a.teamId === "B") c.enemyAct(); else { c.select("basic"); c.choose(c.option("basic").targets[0]); }
        }
        c.onChange(); yes(c.winner() === w, "winner " + c.winner()); yes(h.textContent.indexOf(w === "A" ? "Victory" : "Defeat") >= 0);
      });
    });
    t("4C timeline matches engine order", function (c, m) { var h = m(); var want = c.timeline().filter(function (r) { return r.instanceId !== c.actor().instanceId; }).map(function (r) { var ch = c.battle.getCharacter(r.instanceId); return ch ? ch.characterName : (c.summonName(r.instanceId) || "Summon"); }); var got = [].slice.call(h.querySelectorAll(".ga-chip")).map(function (n) { return n.textContent.replace(/^(▶ |\d+\. )/, ""); }); yes(got[0] === c.actor().characterName && got.slice(1).join("|") === want.join("|"), "timeline differs from engine"); yes(h.querySelectorAll(".ga-chip.now").length === 1); });
    t("4C cancel selection executes nothing", function (c) { toPlayer(c); var n = c.battle.getInfo().actionNumber; yes(c.select("basic") && c.cancel() && c.view.selected === null && !c.cancel()); yes(c.battle.getInfo().actionNumber === n && !c.choose("B1").ok); });
    t("4C targeting highlights valid targets only", function (c, m) { var h = m(); toPlayer(c); c.select("basic"); var tg = h.querySelectorAll(".ga-card.tg"); yes(tg.length === c.option("basic").targets.length && tg.length > 0); yes(h.querySelectorAll(".ga-card.now").length === 1); yes(h.querySelector(".ga-cancel").hidden === false); c.cancel(); yes(h.querySelectorAll(".ga-card.tg").length === 0 && h.querySelector(".ga-cancel").hidden); });
    t("4C action panel shows names, costs and reasons", function (c, m) { var h = m(); toPlayer(c); c.onChange(); var b = h.querySelectorAll(".ga-acts button"); yes(b.length === 3); yes(b[0].textContent.indexOf(c.option("basic").skill.name) >= 0); var u = c.option("ultimate"); yes(u.reason && b[2].disabled && b[2].textContent.indexOf(u.reason) >= 0 && !b[2].classList.contains("rdy")); });
    t("4C ultimate ready highlight", function (c, m) { var h = m(), ok = false; for (var i = 0; i < 8 && !ok; i++) { toPlayer(c); var a = c.actor(); c.battle.adjustResource(a.instanceId, "energy", a.ultimateEnergyCost); c.onChange(); ok = !c.option("ultimate").reason; if (!ok) { c.select("basic"); c.choose(c.option("basic").targets[0]); } } yes(ok, "no character reached a ready ultimate"); yes(h.querySelector(".ga-acts button.rdy"), "no ready highlight"); });
    t("4C keyboard selection and cancel", function (c, m) { var h = m(); toPlayer(c); c.onChange(); var box = h.firstChild; box.onkeydown({ key: "1" }); yes(c.view.selected === "basic"); box.onkeydown({ key: "Escape" }); yes(c.view.selected === null); });
    t("4C turn banner and defeated state", function (c, m) { var h = m(); toPlayer(c); c.onChange(); yes(h.querySelector(".ga-banner").textContent.indexOf("Your turn") === 0); var hp = c.battle.getCharacter("B1").currentHP; c.battle.adjustResource("B1", "hp", -hp); c.battle.markDefeated("B1"); c.onChange(); yes(h.querySelectorAll(".ga-badge.d").length === 1); });
    t("4C styles scoped and responsive", function () { var st = root.document.getElementById("ga-4c-style"); yes(st && st.textContent.indexOf("max-width:799px") > 0 && st.textContent.indexOf("prefers-reduced-motion") > 0); yes(/^[^}]*#gaBattle/.test(st.textContent.split("*/")[1].trim())); });
    t("4C cleanup removes UI and handlers", function (c) { var host = root.document.createElement("div"), u = mount(host, c, function () {}); yes(host.children.length === 1); u.destroy(); yes(host.children.length === 0 && c.onChange === null && c.onPaint === null); });
    t("4A namespace isolation", function () { var ns = root.GachaArena; yes(Object.isFrozen(ns) && Object.isFrozen(ns.BattleUI) && root.BattleUI === undefined && ns.version === "3E.1"); });
    var failed = results.filter(function (r) { return !r.pass; }).length;
    return { passed: results.length - failed, failed: failed, total: results.length, results: results };
  }
  var prevAll = base.DevTests.runAll, ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.BattleUI = Object.freeze({ version: "4C.1", createController: createController, mount: mount, open: open, close: close, isOpen: function () { return !!live; } });
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runBattleUI: runTests, runAll: function () {
    var p = prevAll(), u = runTests(); return Object.assign({}, p, { passed: p.passed + u.passed, failed: p.failed + u.failed, total: p.total + u.total, phase4A: u, phase4C: { passed: u.results.filter(function (r) { return r.pass && r.name.indexOf("4C") === 0; }).length, total: u.results.filter(function (r) { return r.name.indexOf("4C") === 0; }).length } });
  } }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* earlier phases stay as they were */ }
})(window);
