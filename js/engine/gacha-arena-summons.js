
/* =====================================================================================
   GACHA ARENA — PHASE 3C: SUMMON SYSTEM  (GachaArena.Summons — reusable, character-independent)
   -------------------------------------------------------------------------------------
   Extends the namespace with  GachaArena.Summons  (no new globals, no second engine).
   What it is : the data-driven layer for summoned combat entities. A summon is stored in the EXISTING BattleState (addSummon / updateSummon),
                is scheduled by the EXISTING BattleEngine timeline (engine.registerSummonHandler) and deals damage through the EXISTING
                damage pipeline (the handler's `hit` tool). This module only adds the rules that make a summon a summon:
                  * ownership      every summon belongs to exactly one character instance; two copies of the same character own two separate
                                   summons (unique instance ids, independent hit counts, speed and action values)
                  * archetypes     reusable behaviour templates (registry). "random_multi_hit" = N hits per attack at random living enemies with
                                   splash on the neighbours, a configurable hit limit and configurable speed scaling per extra hit
                  * lifecycle      create (idempotent: a restored battle never gets a duplicate), deactivate when the owner is defeated,
                                   reactivate (same instance, reset to its base values) when the owner is revived, retire when the battle ends
                  * inspection     describe(battle, ownerId?) reports hit count, speed, action value, status and whether it can act right now
   Characters use it through plain data: a unique mechanic of type "summon_companion" (see Jing Yuan in the Character Database) and the skill
   action "summon_add_hits"; both are wired up by the Character Skill System. Nothing here knows a character name.
   Rules      : Summons take no team slot, are never targeted, never prevent victory or defeat, spend no SP and generate no Energy.
                Their damage scales with the OWNER's current ATK / CRIT / damage modifiers. Random target choice uses the battle's seeded RNG.
   Nothing runs at page load except registering this module. No DOM, no timers, no network.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.BattleEngine || !base.BattleState || !base.CharacterDB || base.Summons) return;
  var EN = base.BattleEngine;

  function isPlain(v) { if (v === null || typeof v !== "object") return false; var p = Object.getPrototypeOf(v); return p === Object.prototype || p === null; }
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
  function round6(x) { return Math.round(x * 1e6) / 1e6; }
  function mkIssue(code, field, message) { return { code: code, field: field, message: message, text: field + ": " + message }; }
  function fail(code, field, message) { var i = mkIssue(code, field, message); return { ok: false, errors: [i], error: i.text }; }
  function jc(v) { return JSON.parse(JSON.stringify(v)); }
  var TYPE_RE = /^[a-z][a-z0-9_]{1,47}$/;

  /* ============================== 1. ARCHETYPE REGISTRY ==============================
     archetype = { validateConfig(config) -> string[], buildMetadata(config) -> plain object (becomes summon.metadata),
                   act(ctx) -> { ok?, ... }  (resolves one summon turn; ctx is the engine's summon tool kit) }.
     Archetypes only see data. They keep ALL mutable summon values inside summon.metadata / summon.stats, so snapshots capture them. */
  function createArchetypes() {
    var map = new Map();
    return Object.freeze({
      register: function (key, def) {
        if (typeof key !== "string" || !TYPE_RE.test(key)) return fail("BAD_TYPE_KEY", "key", "archetype key must match " + TYPE_RE);
        if (!isPlain(def) || typeof def.validateConfig !== "function" || typeof def.buildMetadata !== "function" || typeof def.act !== "function") return fail("BAD_HANDLER", "archetype", "needs validateConfig(), buildMetadata() and act()");
        if (map.has(key)) return fail("DUPLICATE_TYPE", "key", "archetype '" + key + "' is already registered");
        map.set(key, Object.freeze(Object.assign({}, def))); return { ok: true, key: key };
      },
      has: function (k) { return map.has(k); }, get: function (k) { return map.get(k) || null; }, ids: function () { return Array.from(map.keys()); }
    });
  }
  var Archetypes = createArchetypes();

  /* ============================== 2. SHARED STATE HELPERS (BattleState API only) ============================== */
  function speedFor(md, hits) { return round6(Math.max(1, md.baseSpeed + Math.max(0, hits - md.baseHits) * md.speedPerExtraHit)); }
  function labelOf(sm) { return sm && sm.metadata && isStr(sm.metadata.label) ? sm.metadata.label : sm.summonType; }
  function must(r, what) { if (!r || r.ok !== true) throw new Error("could not " + what + ": " + (r && r.error)); return r; }
  function logEv(battle, type, source, message, data, targets) {
    battle.appendLog({ eventType: type, sourceInstanceId: source, targetInstanceIds: targets || [], message: String(message).slice(0, 480), data: data });
  }
  /* Changes the summon's SPD and keeps the REMAINING distance to its next action (same rule the engine uses for characters), so changing speed
     can never hand out a free immediate action: a positive action value stays positive. */
  function setSpeed(battle, id, newSpd) {
    var sm = battle.getSummon(id); if (!sm) return fail("UNKNOWN_SUMMON", "summonInstanceId", "no summon '" + String(id) + "' in this match");
    if (!isNum(newSpd) || newSpd <= 0) return fail("BAD_SPEED", "speed", "must be a number > 0");
    var ts = sm.timelineState, old = ts.speed, patch = { speed: newSpd };
    if (ts.baseActionValue !== null) patch.baseActionValue = EN.Timeline.baseActionValue(newSpd);
    if (isNum(ts.currentActionValue) && ts.currentActionValue > 0 && isNum(old) && old > 0) patch.currentActionValue = round6(ts.currentActionValue * old / newSpd);
    must(battle.updateSummon(id, { stats: Object.assign({}, sm.stats, { spd: newSpd }), timelineState: patch }), "change the summon's speed");
    return { ok: true, before: old, after: newSpd };
  }
  function findByMechanic(battle, ownerId, mechanicId) {
    var list = battle.getSummons(ownerId);
    for (var i = 0; i < list.length; i++) if (list[i].metadata && list[i].metadata.mechanicId === mechanicId) return list[i];
    return null;
  }

  /* ============================== 3. ARCHETYPE: random_multi_hit ==============================
     config: { summonType, label?, element?, baseSpeed, baseHits, maxHits, speedPerExtraHit, hitMultiplier, splashMultiplier, splashCanCrit?, maxHP? }
     One attack = `hits` single hits; each hit picks a random living enemy (one RNG draw), deals hitMultiplier x owner ATK to it and
     splashMultiplier x owner ATK to the living enemies standing next to it (same team, adjacent in battle order). Afterwards hit count and SPD
     return to their base values. Hits stop early when no enemy is left (or the owner has fallen). */
  var RMH = {
    validateConfig: function (c) {
      var e = [];
      if (typeof c.summonType !== "string" || !TYPE_RE.test(c.summonType)) e.push("config.summonType must match " + TYPE_RE);
      if (c.label != null && !isStr(c.label)) e.push("config.label must be a non-empty string");
      if (c.element != null && !isStr(c.element)) e.push("config.element must be a non-empty string");
      if (!isNum(c.baseSpeed) || c.baseSpeed <= 0 || c.baseSpeed > 1000) e.push("config.baseSpeed must be a number > 0 and <= 1000");
      if (!isInt(c.baseHits) || c.baseHits < 1 || c.baseHits > 50) e.push("config.baseHits must be an integer from 1 to 50");
      if (!isInt(c.maxHits) || c.maxHits < 1 || c.maxHits > 50 || (isInt(c.baseHits) && c.maxHits < c.baseHits)) e.push("config.maxHits must be an integer from baseHits to 50");
      if (!isNum(c.speedPerExtraHit) || c.speedPerExtraHit < 0 || c.speedPerExtraHit > 100) e.push("config.speedPerExtraHit must be a number from 0 to 100");
      if (!isNum(c.hitMultiplier) || c.hitMultiplier <= 0 || c.hitMultiplier > 10) e.push("config.hitMultiplier must be a number > 0 and <= 10 (x owner ATK)");
      if (!isNum(c.splashMultiplier) || c.splashMultiplier < 0 || c.splashMultiplier > 10) e.push("config.splashMultiplier must be a number from 0 to 10 (x owner ATK)");
      if (c.splashCanCrit != null && typeof c.splashCanCrit !== "boolean") e.push("config.splashCanCrit must be true or false");
      if (c.maxHP != null && !(isInt(c.maxHP) && c.maxHP >= 1)) e.push("config.maxHP must be an integer >= 1");
      return e;
    },
    buildMetadata: function (c, mechanicId) {
      return { mechanicId: mechanicId, archetype: "random_multi_hit", label: c.label || c.summonType, element: c.element || null,
               hits: c.baseHits, maxStackBonus: c.maxStackBonus || 0, hitRamp: c.hitRamp || 0, critDmgBonus: 0, baseHits: c.baseHits, maxHits: c.maxHits, baseSpeed: c.baseSpeed, speedPerExtraHit: c.speedPerExtraHit,
               hitMultiplier: c.hitMultiplier, splashMultiplier: c.splashMultiplier, splashCanCrit: c.splashCanCrit === true, attackCount: 0 };
    },
    act: function (ctx) {
      var sm = ctx.summon, md = sm.metadata, planned = md.hits, battle = ctx.battle, targets = [], splashTargets = [], total = 0, resolved = 0, stop = null, crits = 0;
      ctx.log("SUMMON_ATTACK", ctx.label + " attacks " + planned + " time(s)", { hits: planned, speed: sm.timelineState.speed, attackNumber: md.attackCount + 1, element: md.element }, []);
      for (var i = 0; i < planned; i++) {
        var living = ctx.enemies();
        if (!living.length) { stop = "no_enemies"; break; }
        var owner = battle.getCharacter(ctx.ownerId); if (!owner || !owner.alive || owner.defeated) { stop = "owner_defeated"; break; }
        var target = ctx.pickRandomEnemy(living);
        var idx = -1, k; for (k = 0; k < living.length; k++) if (living[k].instanceId === target.instanceId) idx = k;
        var neighbours = [];                                   /* adjacent LIVING enemies of the same team, in battle order */
        if (idx > 0 && living[idx - 1].teamId === target.teamId) neighbours.push(living[idx - 1]);
        if (idx < living.length - 1 && living[idx + 1].teamId === target.teamId) neighbours.push(living[idx + 1]);
        var h = ctx.hit({ targetId: target.instanceId, multiplier: md.hitMultiplier * (planned >= md.maxHits ? 1 + (md.maxStackBonus || 0) : 1) * (1 + (md.hitRamp || 0) * i), critDmgBonus: md.critDmgBonus || 0, canCrit: true, label: "hit " + (i + 1) + "/" + planned });
        if (h.skipped) { stop = h.skipped; break; }
        resolved++; total += h.damage; targets.push(target.instanceId); if (h.isCrit) crits++;
        (md.splashMultiplier > 0 ? neighbours : []).forEach(function (n) {
          if (md.splashMultiplier <= 0) return;
          var sh = ctx.hit({ targetId: n.instanceId, multiplier: md.splashMultiplier, canCrit: md.splashCanCrit === true, label: "splash " + (i + 1) + "/" + planned });
          if (!sh.skipped) { total += sh.damage; splashTargets.push(n.instanceId); }
        });
        ctx.flush();
      }
      var boss = battle.getCharacter(ctx.ownerId), left = ctx.enemies();
      if (resolved && left.length && boss && boss.alive && boss.statusEffects.some(function (e) { return e.effectId === "ty_bene"; })) {
        var zt = left.filter(function (x) { return x.instanceId === targets[targets.length - 1]; })[0] || left[0], zh = ctx.hit({ targetId: zt.instanceId, multiplier: 0.4, canCrit: false, label: "Benediction" });
        if (!zh.skipped) { total += zh.damage; if (window.gaTyFx) window.gaTyFx("zap", zt, boss); }
        ctx.flush();
      }
      /* reset: hit count and SPD return to their base values (also when the attack stopped early) */
      var before = { hits: md.hits, speed: sm.timelineState.speed };
      must(battle.updateSummon(sm.summonInstanceId, { metadata: Object.assign({}, md, { hits: md.baseHits, critDmgBonus: 0, attackCount: md.attackCount + 1 }) }), "reset the summon's hit count");
      var sp = setSpeed(battle, sm.summonInstanceId, md.baseSpeed); if (!sp.ok) throw new Error(sp.error);
      ctx.log("SUMMON_RESET", ctx.label + " resets to " + md.baseHits + " hit(s) and SPD " + md.baseSpeed, { hitsBefore: before.hits, hitsAfter: md.baseHits, speedBefore: before.speed, speedAfter: md.baseSpeed, hitsResolved: resolved, totalDamage: total, stoppedEarly: stop }, []);
      return { ok: true, hitsPlanned: planned, hitsResolved: resolved, targets: targets, splashTargets: splashTargets, totalDamage: total, crits: crits, stoppedEarly: stop,
               reset: { hits: md.baseHits, speed: md.baseSpeed } };
    }
  };
  Archetypes.register("random_multi_hit", RMH);

  /* ============================== 4. LIFECYCLE ============================== */
  /* Dispatches the engine's summon turn to the summon's archetype (looked up through metadata.archetype). One function serves every type. */
  function engineHandler(ctx) {
    var a = Archetypes.get(ctx.summon.metadata && ctx.summon.metadata.archetype);
    if (!a) throw new Error("summon '" + ctx.summonId + "' has an unknown archetype '" + String(ctx.summon.metadata && ctx.summon.metadata.archetype) + "'");
    return a.act(ctx);
  }

  function validateConfig(config) {
    var e = [];
    if (!isPlain(config)) return ["config must be an object"];
    if (config.placeholder === true && config.summonType == null) return []; /* inert placeholder data */
    if (!isStr(config.archetype)) e.push("config.archetype is required (known: " + Archetypes.ids().join(", ") + ")");
    else if (!Archetypes.has(config.archetype)) e.push("config.archetype '" + config.archetype + "' is not registered (known: " + Archetypes.ids().join(", ") + ")");
    else Archetypes.get(config.archetype).validateConfig(config).forEach(function (m) { e.push(m); });
    return e;
  }

  /* create(battle, ownerId, mechanicId, config) — idempotent: an existing summon of that owner and mechanic is returned unchanged
     (so attaching to a restored battle never produces a duplicate). */
  function create(battle, ownerId, mechanicId, config) {
    var errs = validateConfig(config); if (errs.length) return fail("BAD_SUMMON_CONFIG", "config", errs[0]);
    var owner = battle.getCharacter(ownerId); if (!owner) return fail("UNKNOWN_CHARACTER", "ownerId", "no character '" + String(ownerId) + "' in this match");
    var existing = findByMechanic(battle, ownerId, mechanicId);
    if (existing) return { ok: true, summon: existing, created: false };
    var arch = Archetypes.get(config.archetype), md = arch.buildMetadata(config, mechanicId);
    var r = battle.addSummon({ summonType: config.summonType, ownerInstanceId: ownerId, maxHP: isInt(config.maxHP) ? config.maxHP : 1, stats: { spd: config.baseSpeed }, status: owner.alive && !owner.defeated ? "active" : "inactive", metadata: md });
    if (!r.ok) return r;
    logEv(battle, "SUMMON_CREATED", ownerId, md.label + " was summoned by " + owner.characterName, { summonId: r.summon.summonInstanceId, summonType: config.summonType, archetype: config.archetype, hits: md.hits, maxHits: md.maxHits, speed: config.baseSpeed });
    return { ok: true, summon: r.summon, created: true };
  }

  /* addHits(battle, summonId, amount) — raises the NEXT attack's hit count (never above maxHits) and the SPD that goes with it. */
  function addHits(battle, summonId, amount) {
    var sm = battle.getSummon(summonId); if (!sm) return fail("UNKNOWN_SUMMON", "summonInstanceId", "no summon '" + String(summonId) + "' in this match");
    if (!isInt(amount) || amount < 1) return fail("BAD_AMOUNT", "amount", "must be an integer >= 1");
    var md = sm.metadata; if (!isInt(md.hits) || !isInt(md.maxHits)) return fail("NOT_A_HIT_SUMMON", "summonInstanceId", "this summon has no hit count");
    var before = md.hits, after = Math.min(md.maxHits, before + amount), speedBefore = sm.timelineState.speed;
    if (after !== before) {
      must(battle.updateSummon(summonId, { metadata: Object.assign({}, md, { hits: after }) }), "raise the hit count");
      var sp = setSpeed(battle, summonId, speedFor(md, after)); if (!sp.ok) throw new Error(sp.error);
    }
    var now = battle.getSummon(summonId);
    return { ok: true, summonId: summonId, before: before, after: after, requested: amount, capped: before + amount > md.maxHits, speedBefore: speedBefore, speedAfter: now.timelineState.speed, label: labelOf(sm) };
  }

  /* Owner defeated -> the summon goes inactive (off the timeline). Its hit count, speed and action value are frozen until the owner returns. */
  function deactivate(battle, ownerId, reason) {
    var out = [];
    battle.getSummons(ownerId).forEach(function (sm) {
      if (sm.status !== "active") return;
      must(battle.updateSummon(sm.summonInstanceId, { status: "inactive", timelineState: { active: false } }), "deactivate the summon");
      logEv(battle, "SUMMON_DEACTIVATED", ownerId, labelOf(sm) + " is inactive: its owner was " + (reason || "defeated"), { summonId: sm.summonInstanceId, summonType: sm.summonType, reason: reason || "owner_defeated" });
      out.push(sm.summonInstanceId);
    });
    return { ok: true, deactivated: out };
  }
  /* Owner revived -> the SAME summon comes back at its base values (no new instance is ever created by a revival). */
  function reactivate(battle, ownerId) {
    var out = [], running = battle.getStatus() === "in_progress";
    battle.getSummons(ownerId).forEach(function (sm) {
      if (sm.status !== "inactive") return;
      var md = sm.metadata, bav = EN.Timeline.baseActionValue(md.baseSpeed);
      must(battle.updateSummon(sm.summonInstanceId, { status: "active", metadata: Object.assign({}, md, { hits: md.baseHits, critDmgBonus: 0 }), stats: Object.assign({}, sm.stats, { spd: md.baseSpeed }),
        timelineState: { active: true, speed: md.baseSpeed, baseActionValue: running ? bav : null, currentActionValue: running ? bav : null } }), "reactivate the summon");
      logEv(battle, "SUMMON_REACTIVATED", ownerId, labelOf(sm) + " returns with its owner (" + md.baseHits + " hits, SPD " + md.baseSpeed + ")", { summonId: sm.summonInstanceId, summonType: sm.summonType });
      out.push(sm.summonInstanceId);
    });
    return { ok: true, reactivated: out };
  }

  /* describe(battle, ownerId?) -> { ok, summons: [ ... ] } — read-only view of every summon (optionally only one owner's). */
  function describe(battle, ownerId) {
    if (!battle || typeof battle.getSummons !== "function") return fail("BAD_BATTLE", "battle", "a BattleState controller is required");
    var list = battle.getSummons(ownerId == null ? undefined : ownerId).map(function (sm) {
      var o = battle.getCharacter(sm.ownerInstanceId), md = sm.metadata || {}, blocked = null;
      if (sm.status === "expired") blocked = "expired";
      else if (!o || !o.alive || o.defeated) blocked = "owner_defeated";
      else if (sm.status !== "active" || !sm.timelineState.active) blocked = "inactive";
      else { var rs = EN.Effects.restrictions(o.statusEffects); if (rs.disabled) blocked = rs.disabledBy; }
      return { summonId: sm.summonInstanceId, summonType: sm.summonType, label: labelOf(sm), ownerId: sm.ownerInstanceId, teamId: sm.teamId, mechanicId: md.mechanicId || null,
               archetype: md.archetype || null, status: sm.status, active: sm.status === "active" && sm.timelineState.active === true, canAct: blocked === null, blockedBy: blocked,
               hits: isInt(md.hits) ? md.hits : null, baseHits: isInt(md.baseHits) ? md.baseHits : null, maxHits: isInt(md.maxHits) ? md.maxHits : null,
               speed: sm.timelineState.speed, baseSpeed: isNum(md.baseSpeed) ? md.baseSpeed : null, actionValue: sm.timelineState.currentActionValue,
               attackCount: isInt(md.attackCount) ? md.attackCount : 0, hitMultiplier: isNum(md.hitMultiplier) ? md.hitMultiplier : null, splashMultiplier: isNum(md.splashMultiplier) ? md.splashMultiplier : null };
    });
    return { ok: true, summons: list };
  }

  var Summons = Object.freeze({
    version: "3C.1",
    Archetypes: Archetypes,
    createArchetypes: createArchetypes,
    validateConfig: validateConfig,
    create: create, addHits: addHits, setSpeed: setSpeed, speedFor: speedFor, deactivate: deactivate, reactivate: reactivate, describe: describe,
    findByMechanic: findByMechanic,
    handler: engineHandler
  });

  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.Summons = Summons;
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: earlier phases stay as they were */ }
})(window);
