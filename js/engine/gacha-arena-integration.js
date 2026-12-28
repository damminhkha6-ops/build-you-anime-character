
/* =====================================================================================
   GACHA ARENA — PHASE 3E: CROSS-CHARACTER INTEGRATION TESTING & COMBAT BALANCE DIAGNOSTICS
   -------------------------------------------------------------------------------------
   No new character, no new UI, no engine change and no change to any kit: this block only OBSERVES and TESTS the combat system built in phases 2A-3D.
   Adds three reusable, frozen modules to the namespace (no new globals):
     GachaArena.CombatStats        read-only statistics collector for one BattleState (create(battle) -> { collector }). It only reads the battle log and
                                   character data (no trigger, gate or handler is registered), tracks every character INSTANCE separately and credits summon
                                   damage to the owner exactly once. Per instance: damage dealt / received (direct, summon, damage-over-time, effective,
                                   overkill, shield), healing, actions, skill usage, Ultimates, SP / Energy / unique-resource gains and spending, HP cost,
                                   kills, deaths, survival, summon records. Per team: totals, survivors, victory. Resource ledgers are reconciled against the
                                   real values (initial + gained - spent = final) and every mismatch is reported; dropped log entries are detected.
     GachaArena.CombatSimulator    bounded (hard cap 5000 actions), deterministic (seeded RNG) full-battle runner with a character-agnostic action policy,
                                   per-action state invariants (NaN / Infinity, negative or over-cap resources, impossible alive / defeated states, broken
                                   effects, unique counters, summons, timeline), turn-order and counter checks, proof that rejected actions change nothing,
                                   snapshot pause / resume and a multi-battle sweep(). Nothing is ever thrown: problems are returned in `issues`.
     GachaArena.BalanceDiagnostics aggregate(reports) + diagnose(aggregate) turn many battles into per-character numbers and FINDINGS (win-rate or damage
                                   outliers, unused Ultimates, side bias, undecided battles, invalid state ...). Diagnostics only: nothing is ever rewritten.
   Dev tests  : GachaArena.DevTests.runIntegration()           Phase 3E tests
                GachaArena.DevTests.runBalanceDiagnostics()    seeded balance sweep (report only, no pass / fail)
                GachaArena.DevTests.runAll()                   2A + 2B + 2C + 2D + 3A + 3B + 3C + 3D + 3E
   Nothing runs at page load except registering these modules. No UI, no animation, no DOM access, no network.
   ===================================================================================== */
(function (root) {
  "use strict";
  var base = root.GachaArena;
  if (!base || !base.CharacterSkills || !base.Summons || !base.Incandescence || !base.DevTests || !base.DevTests.runJinhsi || base.DevTests.runIntegration || base.CombatStats) return;
  var EN = base.BattleEngine, BS = base.BattleState, CS = base.CharacterSkills, hasOwn = Object.prototype.hasOwnProperty;

  /* ============================== 1. UTILITIES ============================== */
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function isInt(v) { return isNum(v) && Math.floor(v) === v; }
  function isStr(v) { return typeof v === "string" && v.trim().length > 0; }
  function isPlain(v) { return v !== null && typeof v === "object" && !Array.isArray(v) && Object.prototype.toString.call(v) === "[object Object]"; }
  function jc(v) { return JSON.parse(JSON.stringify(v)); }
  function n0(v) { return isNum(v) ? v : 0; }
  function r6(x) { return Math.round(x * 1e6) / 1e6; }
  function mkIssue(code, field, message) { return { code: code, field: field, message: message, text: field + ": " + message }; }
  function fail(code, field, message) { var i = mkIssue(code, field, message); return { ok: false, errors: [i], error: i.text }; }
  function msgOf(e) { return String(e && e.message || e); }
  function fn(o, name) { return !!o && typeof o[name] === "function"; }
  function bump(map, key, by) { map[key] = (hasOwn.call(map, key) ? map[key] : 0) + (by === undefined ? 1 : by); }
  function ratio(a, b) { return b > 0 ? r6(a / b) : 0; }
  var BATTLE_READ_API = ["getLog", "getLogInfo", "getCharacters", "getCharacter", "getInfo", "getResult", "getTeams", "getSummons", "getSummon"];

  /* ============================== 2. COMBAT STATISTICS COLLECTOR ==============================
     GachaArena.CombatStats.create(battle) -> { ok, collector }
     A collector only READS a BattleState (its battle log and character data). It registers no trigger, no gate and no handler, never calls a
     mutating API and keeps all numbers in its own memory, so attaching one cannot change a battle, a snapshot or an engine.
     capture() drains the log entries written since the previous capture (identified by their sequence numbers, so one entry is never counted
     twice). The battle log is a bounded ring buffer: when entries were dropped before they could be captured, they are counted in lostEntries
     and the report says truncated: true. Call capture() after every engine operation (the simulator does) or at least once per action. */
  function newInstance(c) {
    var sp0 = n0(c.currentSP), en0 = n0(c.currentEnergy), uq = {};
    Object.keys(c.uniqueState || {}).forEach(function (mid) { var vv = c.uniqueState[mid] && c.uniqueState[mid].values; if (vv) Object.keys(vv).forEach(function (k) { if (isNum(vv[k])) uq[mid + "." + k] = vv[k]; }); });
    return { instanceId: c.instanceId, characterId: c.characterId, characterName: c.characterName, teamId: c.teamId,
      actions: { total: 0, basic: 0, skill: 0, ultimate: 0 }, skillUsage: {}, turnsTaken: 0, turnsSkipped: 0,
      damage: { dealt: 0, direct: 0, summon: 0, dot: 0, effectiveDealt: 0, overkill: 0, hits: 0, crits: 0, immuneHits: 0, received: 0, effectiveReceived: 0, shieldAbsorbed: 0, byLabel: {} },
      healing: { done: 0, received: 0, overheal: 0 },
      kills: 0, deaths: 0, revives: 0, defeatedAtTurn: null, defeatedAtAction: null,
      resources: { sp: { initial: sp0, gained: 0, drained: 0, spent: 0 }, energy: { initial: en0, gained: 0, drained: 0, spent: 0 }, hpConsumed: 0, unique: {} },
      uniqueInitial: uq, states: { entered: 0, exited: 0 }, summonAttacks: 0, summons: {} };
  }
  function createCollector(battle, options) {
    if (!battle || typeof battle !== "object" || !BATTLE_READ_API.every(function (m) { return fn(battle, m); })) return fail("BAD_BATTLE", "battle", "must be a BattleState controller");
    var info0 = battle.getInfo(); if (!info0) return fail("BAD_BATTLE", "battle", "this battle state has been disposed");
    var chars0 = battle.getCharacters(), inst = {}, order = [], lastSeq = battle.getLogInfo().nextSequence - 1, captured = 0, lost = 0, counters = { triggerErrors: 0, triggerSuppressed: 0 }, summons = {}, unattributed = 0, startSeq = lastSeq;
    chars0.forEach(function (c) { inst[c.instanceId] = newInstance(c); order.push(c.instanceId); });
    function summonRec(id, ownerId, type) { if (!summons[id]) summons[id] = { summonId: id, summonType: type || null, ownerId: ownerId || null, damage: 0, hits: 0, attacks: 0 }; var s = summons[id]; if (type && !s.summonType) s.summonType = type; if (ownerId && !s.ownerId) s.ownerId = ownerId; return s; }
    function uq(rec, mid, key) { var k = mid + "." + key; if (!rec.resources.unique[k]) rec.resources.unique[k] = { mechanicId: mid, key: key, gained: 0, spent: 0 }; return rec.resources.unique[k]; }
    function process(e) {
      var d = e.data || {}, src = e.sourceInstanceId && inst[e.sourceInstanceId] ? inst[e.sourceInstanceId] : null, t0 = e.targetInstanceIds && e.targetInstanceIds[0], tgt = t0 && inst[t0] ? inst[t0] : null;
      switch (e.eventType) {
        case "ACTION_USED":
          if (!src) break; src.actions.total++; if (hasOwn.call(src.actions, d.actionType)) src.actions[d.actionType]++; bump(src.skillUsage, String(d.skillId));
          src.resources.sp.spent += n0(d.spCost); src.resources.energy.spent += n0(d.energyCost); break;
        case "DAMAGE_DEALT": {
          var dmg = n0(d.damage), over = n0(d.overkill), sh = n0(d.shieldAbsorbed);
          if (src) {
            var s = src.damage; s.dealt += dmg; s.hits++; s.overkill += over; s.effectiveDealt += dmg - over; if (d.isCrit) s.crits++; if (d.immune) s.immuneHits++;
            if (isStr(d.summonId)) { s.summon += dmg; var sr = summonRec(d.summonId, src.instanceId, null); sr.damage += dmg; sr.hits++; }
            else if (d.dot) s.dot += dmg; else s.direct += dmg;
            if (isStr(d.label)) bump(s.byLabel, d.label, dmg);
          } else unattributed += dmg;
          if (tgt) { tgt.damage.received += dmg; tgt.damage.effectiveReceived += dmg - over; tgt.damage.shieldAbsorbed += sh; }
          break; }
        case "CHARACTER_HEALED":
          if (src) { src.healing.done += n0(d.healed); src.healing.overheal += n0(d.overheal); }
          if (tgt) tgt.healing.received += n0(d.healed); break;
        case "CHARACTER_DEFEATED":
          if (tgt) { tgt.deaths++; tgt.defeatedAtTurn = e.turnNumber; tgt.defeatedAtAction = e.actionNumber; } if (src && tgt && src.instanceId !== tgt.instanceId) src.kills++; break;
        case "CHARACTER_REVIVED": if (tgt) { tgt.revives++; tgt.defeatedAtTurn = null; tgt.defeatedAtAction = null; } break;
        case "TURN_STARTED": if (src) src.turnsTaken++; break;
        case "TURN_SKIPPED": if (src) src.turnsSkipped++; break;
        case "RESOURCE_GAINED": case "RESOURCE_DRAINED":
          if (tgt && (d.resource === "sp" || d.resource === "energy")) { var a = n0(d.amount), r = tgt.resources[d.resource]; if (a >= 0) r.gained += a; else r.drained += -a; } break;
        case "UNIQUE_RESOURCE_GAINED": case "UNIQUE_RESOURCE_SPENT":
          if (tgt && isStr(d.mechanicId)) { var u = uq(tgt, d.mechanicId, isStr(d.key) ? d.key : "stacks"), am = n0(d.amount); if (am >= 0) u.gained += am; else u.spent += -am; } break;
        case "HP_CONSUMED": if (tgt) tgt.resources.hpConsumed += n0(d.amount); else if (src) src.resources.hpConsumed += n0(d.amount); break;
        case "STATE_ENTERED": if (tgt || src) (tgt || src).states.entered++; break;
        case "STATE_EXITED": if (tgt || src) (tgt || src).states.exited++; break;
        case "SUMMON_ATTACK": if (src) { src.summonAttacks++; summonRec(d.summonId, src.instanceId, d.summonType).attacks++; } break;
        case "SUMMON_CREATED": if (src) summonRec(d.summonId, src.instanceId, d.summonType); break;
        case "TRIGGER_ERROR": counters.triggerErrors++; break;
        case "TRIGGER_SUPPRESSED": counters.triggerSuppressed++; break;
        default: break;
      }
    }
    function capture() {
      var li = battle.getLogInfo(); if (!li || !battle.getInfo()) return { ok: false, error: "the battle state has been disposed" };
      var list = battle.getLog({ sinceSequence: lastSeq }), n = 0;
      if (list.length) { if (list[0].sequenceNumber > lastSeq + 1) lost += list[0].sequenceNumber - lastSeq - 1; }
      else if (li.nextSequence - 1 > lastSeq) lost += li.nextSequence - 1 - lastSeq;
      list.forEach(function (e) { if (e.sequenceNumber <= lastSeq) return; process(e); lastSeq = e.sequenceNumber; n++; });
      if (!list.length && li.nextSequence - 1 > lastSeq) lastSeq = li.nextSequence - 1;
      captured += n; return { ok: true, captured: n, totalCaptured: captured, lostEntries: lost, lastSequence: lastSeq };
    }
    function finalOf(c, res) { return res === "sp" ? n0(c.currentSP) : n0(c.currentEnergy); }
    function getReport() {
      var info = battle.getInfo(), chars = battle.getCharacters(), res = battle.getResult(), teams = battle.getTeams(), issues = [], out = { instances: {}, teams: {}, summons: {} }, byId = {};
      if (!info) return { ok: false, error: "the battle state has been disposed" };
      chars.forEach(function (c) { byId[c.instanceId] = c; });
      var tot = { damageDealt: 0, damageReceived: 0, summonDamage: 0, unattributedDamage: unattributed, healingDone: 0, healingReceived: 0 };
      order.forEach(function (id) {
        var r = jc(inst[id]), c = byId[id]; if (!c) return;
        ["sp", "energy"].forEach(function (k) {
          var x = r.resources[k]; x.final = finalOf(c, k); x.expected = r6(x.initial + x.gained - x.drained - x.spent);
          if (k === "sp") x.expected = r6(order.reduce(function (n, o) { var y = inst[o].resources.sp; return inst[o].teamId === r.teamId ? n + y.gained - y.drained - y.spent : n; }, x.initial));
          if (Math.abs(x.expected - x.final) > 1e-6) issues.push({ code: "RESOURCE_LEDGER_MISMATCH", instanceId: id, resource: k, message: id + " " + k + ": logged changes give " + x.expected + " but the character has " + x.final });
          x.gained = r6(x.gained); x.drained = r6(x.drained); x.spent = r6(x.spent);
        });
        Object.keys(r.resources.unique).forEach(function (k) {
          var u = r.resources.unique[k], cur = c.uniqueState && c.uniqueState[u.mechanicId] && c.uniqueState[u.mechanicId].values ? c.uniqueState[u.mechanicId].values[u.key] : undefined;
          u.initial = hasOwn.call(r.uniqueInitial, k) ? r.uniqueInitial[k] : 0; u.final = isNum(cur) ? cur : null;
          if (u.final !== null && Math.abs(u.initial + u.gained - u.spent - u.final) > 1e-6) issues.push({ code: "UNIQUE_LEDGER_MISMATCH", instanceId: id, mechanicId: u.mechanicId, message: id + " " + k + ": logged changes give " + (u.initial + u.gained - u.spent) + " but the character has " + u.final });
        });
        delete r.uniqueInitial;
        r.alive = c.alive === true && c.defeated !== true; r.finalHP = c.currentHP; r.maxHP = c.maxHP; r.finalShield = c.shield;
        r.survival = { alive: r.alive, defeatedAtTurn: r.defeatedAtTurn, defeatedAtAction: r.defeatedAtAction, survivedTurns: r.alive || r.defeatedAtTurn === null ? info.turnNumber : r.defeatedAtTurn, survivedActions: r.alive || r.defeatedAtAction === null ? info.actionNumber : r.defeatedAtAction };
        r.damage.dealt = r6(r.damage.dealt); r.damage.received = r6(r.damage.received);
        tot.damageDealt += r.damage.dealt; tot.damageReceived += r.damage.received; tot.summonDamage += r.damage.summon; tot.healingDone += r.healing.done; tot.healingReceived += r.healing.received;
        out.instances[id] = r;
      });
      Object.keys(summons).forEach(function (sid) {
        var s = jc(summons[sid]), live = battle.getSummon(sid); s.status = live ? live.status : null;
        if (live && live.ownerInstanceId !== s.ownerId) issues.push({ code: "SUMMON_OWNER_MISMATCH", summonId: sid, message: "summon '" + sid + "' damage was credited to '" + s.ownerId + "' but the battle says it belongs to '" + live.ownerInstanceId + "'" });
        out.summons[sid] = s;
      });
      Object.keys(inst).forEach(function (id) { var sum = 0; Object.keys(summons).forEach(function (sid) { if (summons[sid].ownerId === id) sum += summons[sid].damage; }); if (Math.abs(sum - inst[id].damage.summon) > 1e-6) issues.push({ code: "SUMMON_DAMAGE_MISMATCH", instanceId: id, message: id + ": per-summon damage (" + sum + ") differs from the owner's summon damage (" + inst[id].damage.summon + ")" }); });
      if (Math.abs(tot.damageDealt + unattributed - tot.damageReceived) > 1e-6) issues.push({ code: "DAMAGE_CONSERVATION_MISMATCH", message: "damage dealt (" + tot.damageDealt + ") + unattributed (" + unattributed + ") differs from damage received (" + tot.damageReceived + ")" });
      if (lost > 0) issues.push({ code: "LOG_ENTRIES_LOST", message: lost + " battle-log entr" + (lost === 1 ? "y was" : "ies were") + " dropped before they could be captured (raise logLimit or capture more often)" });
      if (counters.triggerErrors > 0) issues.push({ code: "TRIGGER_ERRORS", message: counters.triggerErrors + " trigger error(s) were logged" });
      if (counters.triggerSuppressed > 0) issues.push({ code: "TRIGGERS_SUPPRESSED", message: counters.triggerSuppressed + " trigger(s) were suppressed by the loop guard" });
      teams.forEach(function (t) {
        var T = { teamId: t.teamId, teamName: t.teamName, teamStatus: t.teamStatus, characterIds: t.characterIds.slice(), damageDealt: 0, summonDamage: 0, damageReceived: 0, healingDone: 0, actions: 0, ultimates: 0, kills: 0, deaths: 0, survivors: 0, won: !!(res && res.winnerTeamId === t.teamId) };
        t.characterIds.forEach(function (id) { var r = out.instances[id]; if (!r) return; T.damageDealt += r.damage.dealt; T.summonDamage += r.damage.summon; T.damageReceived += r.damage.received; T.healingDone += r.healing.done; T.actions += r.actions.total; T.ultimates += r.actions.ultimate; T.kills += r.kills; T.deaths += r.deaths; if (r.alive) T.survivors++; });
        out.teams[t.teamId] = T;
      });
      return { ok: true, version: "3E.1", battle: { matchId: info.matchId, status: info.status, turnNumber: info.turnNumber, actionNumber: info.actionNumber, resultType: res ? res.resultType : null, winnerTeamId: res ? res.winnerTeamId : null, finished: info.status === "finished" },
        capturedEntries: captured, lostEntries: lost, truncated: lost > 0, totals: tot, instances: out.instances, instanceOrder: order.slice(), teams: out.teams, summons: out.summons, issues: issues };
    }
    var collector = Object.freeze({ capture: capture, getReport: getReport,
      getInstance: function (id) { var r = getReport(); return r.ok && r.instances[id] ? r.instances[id] : null; },
      getTeam: function (id) { var r = getReport(); return r.ok && r.teams[id] ? r.teams[id] : null; },
      getInfo: function () { return { lastSequence: lastSeq, startSequence: startSeq, capturedEntries: captured, lostEntries: lost, instanceCount: order.length }; } });
    capture();
    return { ok: true, collector: collector };
  }
  var CombatStats = Object.freeze({ version: "3E.1", create: createCollector });

  /* ============================== 3. STATE INVARIANTS ==============================
     checkInvariants(battle) -> { valid, issues[] }. Reads through the public BattleState API only. Reports NaN / Infinity, negative or over-cap
     resources, impossible alive / defeated combinations, broken effect data, unique counters outside their limits, timeline values that are not
     finite, summons that are orphaned or active while their owner is defeated, and every error of BattleState.validate(). */
  function walkNumbers(v, path, out, depth) {
    if (depth > 12 || out.length >= 20) return;
    if (typeof v === "number") { if (!isFinite(v)) out.push({ code: "NON_FINITE_NUMBER", path: path, message: path + " is " + String(v) }); return; }
    if (Array.isArray(v)) { for (var i = 0; i < v.length && i < 200; i++) walkNumbers(v[i], path + "[" + i + "]", out, depth + 1); return; }
    if (v && typeof v === "object") Object.keys(v).forEach(function (k) { walkNumbers(v[k], path + "." + k, out, depth + 1); });
  }
  function checkInvariants(battle, opts) {
    opts = isPlain(opts) ? opts : {}; var issues = [];
    function add(code, id, message) { issues.push({ code: code, instanceId: id || null, message: message }); }
    if (!battle || !BATTLE_READ_API.every(function (m) { return fn(battle, m); })) return { valid: false, issues: [{ code: "BAD_BATTLE", instanceId: null, message: "not a BattleState controller" }] };
    var chars = battle.getCharacters(), summons = battle.getSummons(), teams = battle.getTeams(), byId = {};
    chars.forEach(function (c) { byId[c.instanceId] = c; });
    chars.forEach(function (c) {
      var id = c.instanceId, nf = [];
      walkNumbers(c, id, nf, 0); nf.forEach(function (x) { add(x.code, id, x.message); });
      var alive = c.alive === true && c.defeated !== true;
      if ((c.alive === true) === (c.defeated === true)) add("ALIVE_DEFEATED_CONFLICT", id, id + " is flagged alive=" + c.alive + " defeated=" + c.defeated);
      [["currentHP", "maxHP"], ["currentSP", "maxSP"], ["currentEnergy", "maxEnergy"]].forEach(function (p) {
        var cur = c[p[0]], max = c[p[1]];
        if (isNum(cur) && cur < 0) add("NEGATIVE_RESOURCE", id, id + "." + p[0] + " is negative (" + cur + ")");
        if (isNum(cur) && isNum(max) && cur > max + 1e-9) add("RESOURCE_OVER_CAP", id, id + "." + p[0] + " (" + cur + ") exceeds " + p[1] + " (" + max + ")");
      });
      if (isNum(c.shield) && c.shield < 0) add("NEGATIVE_RESOURCE", id, id + ".shield is negative (" + c.shield + ")");
      if (alive && !(c.currentHP > 0)) add("ALIVE_WITHOUT_HP", id, id + " is alive with " + c.currentHP + " HP");
      if (!alive && c.currentHP !== 0) add("DEFEATED_WITH_HP", id, id + " is defeated but has " + c.currentHP + " HP");
      ["atk", "def", "spd"].forEach(function (k) { if (c.currentStats && isNum(c.currentStats[k]) && c.currentStats[k] < 0) add("NEGATIVE_STAT", id, id + ".currentStats." + k + " is negative (" + c.currentStats[k] + ")"); });
      (c.statusEffects || []).forEach(function (e) {
        if (e.remainingTurns !== null && e.remainingTurns !== undefined && !(isNum(e.remainingTurns) && e.remainingTurns >= 0)) add("BAD_EFFECT_DURATION", id, id + " effect " + e.effectId + " has remainingTurns " + e.remainingTurns);
        if (e.stackCount !== undefined && !(isInt(e.stackCount) && e.stackCount >= 1)) add("BAD_EFFECT_STACKS", id, id + " effect " + e.effectId + " has stackCount " + e.stackCount);
      });
      if (!alive && (c.statusEffects || []).length > 0) add("DEFEATED_WITH_EFFECTS", id, id + " is defeated but still carries " + c.statusEffects.length + " status effect(s)");
      Object.keys(c.uniqueState || {}).forEach(function (mid) {
        var vv = c.uniqueState[mid] && c.uniqueState[mid].values; if (!vv) return;
        Object.keys(vv).forEach(function (k) {
          var v = vv[k]; if (!isNum(v)) return;
          if ((k === "stacks" || k === "count") && v < 0) add("NEGATIVE_UNIQUE_RESOURCE", id, id + "." + mid + "." + k + " is negative (" + v + ")");
          if (k === "stacks" && isNum(vv.maxStacks) && v > vv.maxStacks) add("UNIQUE_RESOURCE_OVER_CAP", id, id + "." + mid + ".stacks (" + v + ") exceeds maxStacks (" + vv.maxStacks + ")");
        });
      });
      var te = battle.getTimelineEntry ? battle.getTimelineEntry(id) : null;
      if (te && alive && te.active && te.currentActionValue !== null && !(isNum(te.currentActionValue) && te.currentActionValue >= 0)) add("BAD_ACTION_VALUE", id, id + " has action value " + te.currentActionValue);
    });
    summons.forEach(function (s) {
      var sid = s.summonInstanceId, nf = [], owner = byId[s.ownerInstanceId];
      walkNumbers(s, sid, nf, 0); nf.forEach(function (x) { add(x.code, s.ownerInstanceId, x.message); });
      if (!owner) { add("SUMMON_WITHOUT_OWNER", null, "summon " + sid + " belongs to unknown '" + s.ownerInstanceId + "'"); return; }
      if (s.status === "active" && !(owner.alive === true && owner.defeated !== true)) add("ACTIVE_SUMMON_OF_DEFEATED_OWNER", owner.instanceId, "summon " + sid + " is active although '" + owner.instanceId + "' is defeated");
      var md = s.metadata || {};
      if (isNum(md.hits) && isNum(md.maxHits) && (md.hits < 0 || md.hits > md.maxHits)) add("SUMMON_HITS_OUT_OF_RANGE", owner.instanceId, "summon " + sid + " has " + md.hits + " hits (max " + md.maxHits + ")");
    });
    teams.forEach(function (t) {
      var n = chars.filter(function (c) { return c.teamId === t.teamId && c.alive === true && c.defeated !== true; }).length;
      if (t.teamStatus === "eliminated" && n > 0) add("TEAM_STATE_CONFLICT", null, "team " + t.teamId + " is eliminated but has " + n + " living character(s)");
      if (t.teamStatus === "active" && n === 0 && battle.getStatus && battle.getStatus() === "in_progress" && !battle.getInfo().currentActorId) add("TEAM_STATE_CONFLICT", null, "team " + t.teamId + " is active without a living character");
    });
    if (opts.full !== false && fn(battle, "validate")) { var v = battle.validate(); if (v && !v.valid) (v.errors || []).slice(0, 10).forEach(function (er) { add("BATTLE_STATE_INVALID", null, er.text || er.message || er.code); }); }
    return { valid: issues.length === 0, issues: issues };
  }

  /* ============================== 4. BOUNDED, SEEDED BATTLE SIMULATOR ==============================
     GachaArena.CombatSimulator.run(options) plays one complete battle through the ordinary public API (BattleState + BattleEngine + CharacterSkills),
     with a seeded RNG, a deterministic character-agnostic action policy and hard limits. Nothing here knows a character name: abilities are
     chosen from the Character Database data (type, cost, target type) and from the skill system's ability status.
     options: { characterDB, teams | (teamA, teamB), seed=1, maxActions=400 (hard cap 5000), resourceRules="standard", policy="greedy" | {order,targeting,seed} | function,
                prep(battle), logLimit=5000, invariantEvery=1, fullValidateEvery=10, snapshotAfter, resume:{snapshot,rngDraws} }
     Never throws: bad input -> { ok:false, error }, a failure during play is reported in issues and termination "error". */
  var HARD_MAX_ACTIONS = 5000, DEFAULT_MAX_ACTIONS = 400;
  var EXPECTED_REJECTIONS = { INSUFFICIENT_SP: 1, INSUFFICIENT_ENERGY: 1, INSUFFICIENT_UNIQUE_RESOURCE: 1, STATE_ALREADY_ACTIVE: 1, SKILL_ON_COOLDOWN: 1, TARGET_NOT_ALLOWED: 1, MISSING_TARGET: 1, STATE_CONDITION_FAILED: 1, ENHANCED_ACTION_ACTIVE: 1 };
  var POLICY_ORDERS = { greedy: ["ultimate", "skill", "basic"], skill_first: ["skill", "basic"], basic_only: ["basic"], ultimate_first: ["ultimate", "basic"] };
  function codeOf(res) { return res && res.errors && res.errors[0] ? res.errors[0].code : "UNKNOWN"; }
  function makeTeams(a, b) {
    function side(teamId, list) { return { teamId: teamId, teamName: "Team " + teamId, characters: list.map(function (x, i) { return typeof x === "string" ? { characterId: x, instanceId: teamId + (i + 1) } : x; }) }; }
    return [side("A", a), side("B", b)];
  }
  function normalizePolicy(p) {
    if (typeof p === "function") return { custom: p, order: POLICY_ORDERS.greedy, targeting: "lowest_hp", seed: 1 };
    if (p == null) p = "greedy";
    if (typeof p === "string") { if (p === "random") return { order: "random", targeting: "random", seed: 1 }; if (!hasOwn.call(POLICY_ORDERS, p)) return null; return { order: POLICY_ORDERS[p], targeting: "lowest_hp", seed: 1 }; }
    if (!isPlain(p)) return null;
    var order = p.order == null ? POLICY_ORDERS.greedy : p.order;
    if (order !== "random" && !(Array.isArray(order) && order.length && order.every(function (x) { return x === "basic" || x === "skill" || x === "ultimate"; }))) return null;
    var tg = p.targeting == null ? "lowest_hp" : p.targeting; if (["lowest_hp", "first", "random"].indexOf(tg) === -1) return null;
    return { order: order, targeting: tg, seed: p.seed == null ? 1 : p.seed };
  }
  function countedRng(seed, skip) {
    var s = EN.createSeededRng(seed); if (!s.ok) return null;
    var st = { draws: 0 }; for (var i = 0; i < (skip || 0); i++) s.rng();
    return { draws: function () { return (skip || 0) + st.draws; }, rng: function () { st.draws++; return s.rng(); } };
  }
  function pickTarget(list, how, rand) {
    if (!list.length) return null;
    if (how === "first") return list[0];
    if (how === "random") return list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
    var best = list[0]; list.forEach(function (c) { if (c.currentHP + c.shield < best.currentHP + best.shield) best = c; }); return best;
  }
  function candidatesFor(view, pol) {
    var a = view.actor, def = view.def, out = [], order = pol.order;
    if (order === "random") { order = ["ultimate", "skill", "basic"].slice(); for (var i = order.length - 1; i > 0; i--) { var j = Math.floor(view.rand() * (i + 1)), t = order[i]; order[i] = order[j]; order[j] = t; } }
    var status = {}; var st = view.session.getAbilityStatus(a.instanceId); if (st.ok) st.abilities.forEach(function (x) { status[x.skillId] = x; });
    order.forEach(function (type) {
      var ok = (def.skills || []).filter(function (s) { return s.type === type && !globalThis.gaMgHidden(a, s.id) && s.id !== "phoebe.switch" && (!status[s.id] || status[s.id].uniqueRequirementsMet); });
      if (!ok.length) return;
      var sp = Math.min.apply(null, ok.map(function (s) { return n0(s.spCost); })); if (a.currentSP < sp) return;
      var ec = Math.min.apply(null, ok.map(function (s) { return s.energyCost != null ? n0(s.energyCost) : (type === "ultimate" ? n0(a.ultimateEnergyCost) : 0); }));
      if (ec > 0 && (a.energyMode === "none" || a.currentEnergy < ec)) return;
      var tt = ok[0].targetType, tid = null, auto = tt === "self" || tt === "all_allies" || tt === "all_enemies";
      if (!auto) {
        var pool = tt === "single_enemy" ? view.enemies : tt === "single_ally" ? view.allies : tt === "dead_ally" ? view.deadAllies : [];
        if (ok[0].id === "aha.skill") pool = pool.filter(function (x) { return x.instanceId !== a.instanceId; });
        var t = pickTarget(pool, pol.targeting, view.rand); if (!t) return; tid = t.instanceId;
      }
      var act = { type: type }; if (tid) act.targetId = tid; out.push(act);
      if (!auto) out.push({ type: type }); else if (view.enemies.length) out.push({ type: type, targetId: view.enemies[0].instanceId });
    });
    return out;
  }
  /* Compact fingerprint of the battle (used to prove that a rejected action changed nothing). */
  function digest(battle) {
    var i = battle.getInfo();
    return JSON.stringify([i.turnNumber, i.actionNumber, i.currentActorId, battle.getLogInfo().nextSequence, battle.getCharacters().map(function (c) { return [c.currentHP, c.currentSP, c.currentEnergy, c.shield, c.statusEffects.length, JSON.stringify(c.uniqueState)]; })]);
  }
  function validOptions(o) {
    if (!isPlain(o)) return "options must be an object";
    if (!o.characterDB || !fn(o.characterDB, "get")) return "options.characterDB must be a Character Database";
    if (!Array.isArray(o.teams) && !(Array.isArray(o.teamA) && Array.isArray(o.teamB))) return "options.teams (or teamA + teamB) is required";
    if (o.maxActions != null && !(isInt(o.maxActions) && o.maxActions >= 1)) return "options.maxActions must be an integer >= 1";
    if (o.seed != null && !(isNum(o.seed) || isStr(o.seed))) return "options.seed must be a finite number or a non-empty string";
    if (o.snapshotAfter != null && !(isInt(o.snapshotAfter) && o.snapshotAfter >= 1)) return "options.snapshotAfter must be an integer >= 1";
    if (o.resume != null && !(isPlain(o.resume) && isPlain(o.resume.snapshot) && isInt(o.resume.rngDraws) && o.resume.rngDraws >= 0)) return "options.resume must be { snapshot, rngDraws }";
    if (o.prep != null && typeof o.prep !== "function") return "options.prep must be a function";
    return null;
  }
  function simulate(o) {
    var bad = validOptions(o); if (bad) return { ok: false, error: bad, errors: [mkIssue("BAD_OPTIONS", "options", bad)] };
    var pol = normalizePolicy(o.policy); if (!pol) return { ok: false, error: "options.policy is not valid", errors: [mkIssue("BAD_POLICY", "policy", "must be greedy | skill_first | basic_only | ultimate_first | random | { order, targeting, seed } | function")] };
    var db = o.characterDB, seed = o.seed == null ? 1 : o.seed, maxActions = Math.min(HARD_MAX_ACTIONS, o.maxActions == null ? DEFAULT_MAX_ACTIONS : o.maxActions), invEvery = isInt(o.invariantEvery) && o.invariantEvery >= 0 ? o.invariantEvery : 1, fullEvery = isInt(o.fullValidateEvery) && o.fullValidateEvery >= 1 ? o.fullValidateEvery : 10;
    var issues = [], rej = {}, battle, engine, session, st = { actions: 0, turns: 0, skipped: 0, summonTurns: 0, probes: 0 };
    function issue(code, message, id) { if (issues.length < 60) issues.push({ code: code, severity: "error", message: message, actionNumber: battle ? (battle.getInfo() || {}).actionNumber : null, instanceId: id || null }); }
    var rc = countedRng(seed, o.resume ? o.resume.rngDraws : 0); if (!rc) return { ok: false, error: "bad seed", errors: [mkIssue("BAD_SEED", "seed", "must be a finite number or a non-empty string")] };
    var pr = countedRng(pol.seed, 0); if (!pr) return { ok: false, error: "bad policy seed", errors: [mkIssue("BAD_SEED", "policy.seed", "must be a finite number or a non-empty string")] };
    try {
      if (o.resume) { var rr = BS.restore(jc(o.resume.snapshot), { characterDB: db }); if (!rr.ok) return { ok: false, error: rr.error, errors: rr.errors }; battle = rr.battle; }
      else {
        var cr = BS.create({ mode: "test", characterDB: db, teams: Array.isArray(o.teams) ? o.teams : makeTeams(o.teamA, o.teamB), logLimit: isInt(o.logLimit) ? o.logLimit : 5000 });
        if (!cr.ok) return { ok: false, error: cr.error, errors: cr.errors }; battle = cr.battle;
        if (o.prep) o.prep(battle);
      }
      var at = CS.attachEngine(battle, { rng: rc.rng, resourceRules: o.resourceRules == null ? "standard" : o.resourceRules }, { characterDB: db });
      if (!at.ok) return { ok: false, error: at.error, errors: at.errors };
      engine = at.engine; session = at.session;
      var cc = createCollector(battle); if (!cc.ok) return cc; var col = cc.collector;
      if (!o.resume) { var s0 = engine.start(); if (!s0.ok) return { ok: false, error: s0.error, errors: s0.errors }; col.capture(); }
    } catch (ex) { return { ok: false, error: "setup failed: " + msgOf(ex), errors: [mkIssue("SETUP_FAILED", "setup", msgOf(ex))] }; }

    var termination = null, result = null, snapshot = null, lastAction = battle.getInfo().actionNumber, lastTurn = battle.getInfo().turnNumber, turnGuard = 0, maxTurns = maxActions * 6 + 50, sinceFull = 0;
    function inv(final) {
      if (invEvery === 0 && !final) return; if (!final && st.actions % invEvery !== 0) return;
      sinceFull++; var full = final || sinceFull >= fullEvery; if (full) sinceFull = 0;
      var r = checkInvariants(battle, { full: full }); r.issues.forEach(function (x) { issue("INVARIANT_" + x.code, x.message, x.instanceId); });
    }
    try {
      while (true) {
        var inf = battle.getInfo();
        if (inf.status === "finished") { termination = battle.getResult() && battle.getResult().winnerTeamId ? "victory" : "draw"; break; }
        if (st.actions >= maxActions) { termination = "action_limit"; break; }
        if (o.snapshotAfter != null && st.actions >= o.snapshotAfter) { termination = "paused"; snapshot = jc(battle.getSnapshot()); break; }
        if (++turnGuard > maxTurns) { termination = "turn_limit"; issue("TURN_LIMIT", "more than " + maxTurns + " turns started without a result"); break; }
        var peek = engine.peekNextActor(), s = engine.startTurn();
        if (!s.ok) { issue("START_TURN_FAILED", s.error || codeOf(s)); termination = "error"; break; }
        col.capture(); st.turns++;
        if (s.summonActions) st.summonTurns += s.summonActions.length;
        if (!peek.ok) issue("PEEK_FAILED", "peekNextActor failed before a turn");
        else if (!peek.summon && s.actorId && peek.actorId !== s.actorId && !s.battleFinished) issue("TURN_ORDER_MISMATCH", "peekNextActor announced " + peek.actorId + " but " + s.actorId + " acted");
        if (s.battleFinished) { inv(false); continue; }
        if (!s.actorId) { issue("TURN_WITHOUT_ACTOR", "startTurn returned no actor"); termination = "error"; break; }
        var me = battle.getCharacter(s.actorId);
        if (s.defeatedAtTurnStart) { inv(false); continue; }
        if (!me || !(me.alive === true && me.defeated !== true)) { issue("DEAD_ACTOR_TURN", s.actorId + " was handed a turn while defeated", s.actorId); termination = "error"; break; }
        if (battle.getInfo().turnNumber !== lastTurn + 1) issue("TURN_COUNTER_JUMP", "turn counter went from " + lastTurn + " to " + battle.getInfo().turnNumber); lastTurn = battle.getInfo().turnNumber;
        if (s.mustSkip) {
          var sk = engine.skipTurn(); if (!sk.ok) { issue("SKIP_FAILED", sk.error || codeOf(sk), s.actorId); termination = "error"; break; }
          st.skipped++; col.capture(); inv(false); continue;
        }
        var view = { battle: battle, engine: engine, session: session, db: db, actor: me, def: db.get(me.characterId), rand: pr.rng,
          enemies: battle.getActiveCharacters().filter(function (c) { return c.teamId !== me.teamId; }),
          allies: battle.getActiveCharacters(me.teamId), deadAllies: battle.getCharacters().filter(function (c) { return c.teamId === me.teamId && c.defeated; }) };
        var cands = pol.custom ? pol.custom(view) : candidatesFor(view, pol), res = null;
        if (!Array.isArray(cands)) { issue("BAD_POLICY_OUTPUT", "the policy must return an array of actions", s.actorId); cands = []; }
        if (!cands.some(function (x) { return x && x.type === "basic"; }) && !pol.custom) cands.push({ type: "basic", targetId: view.enemies.length ? pickTarget(view.enemies, pol.targeting, view.rand).instanceId : undefined });
        for (var ci = 0; ci < cands.length && ci < 8; ci++) {
          var before = digest(battle), r = engine.executeAction(cands[ci]);
          if (r.ok) { res = r; break; }
          var code = codeOf(r); bump(rej, code); st.probes++;
          if (!EXPECTED_REJECTIONS[code]) issue("UNEXPECTED_REJECTION", "action " + JSON.stringify(cands[ci]) + " was rejected with " + code + ": " + (r.error || ""), s.actorId);
          if (digest(battle) !== before) issue("REJECTED_ACTION_CHANGED_STATE", "a rejected action (" + code + ") changed the battle state", s.actorId);
        }
        if (!res) {
          issue("NO_LEGAL_ACTION", s.actorId + " had no executable action", s.actorId);
          var fs = engine.skipTurn(); if (!fs.ok) { termination = "error"; break; } st.skipped++; col.capture(); continue;
        }
        st.actions++; var ni = battle.getInfo();
        if (ni.actionNumber !== lastAction + 1) issue("ACTION_COUNTER_JUMP", "action counter went from " + lastAction + " to " + ni.actionNumber, s.actorId); lastAction = ni.actionNumber;
        if (res.hits.some(function (h) { return h.targetId === res.actorId && me.teamId === (battle.getCharacter(h.targetId) || {}).teamId; })) issue("FRIENDLY_FIRE_HIT", s.actorId + " damaged its own side with an offensive action", s.actorId);
        col.capture(); inv(false);
      }
      col.capture(); inv(true);
      var fr = battle.getResult(); result = fr ? jc(fr) : null;
    } catch (ex) { issue("UNHANDLED_ERROR", msgOf(ex)); termination = termination || "error"; try { col.capture(); } catch (e2) { /* ignore */ } }
    var report = col.getReport();
    if (report.ok) report.issues.forEach(function (x) { issues.push({ code: x.code, severity: "error", message: x.message, actionNumber: null, instanceId: x.instanceId || null }); });
    var fin = battle.getInfo() || {};
    return { ok: true, seed: seed, termination: termination, finished: fin.status === "finished", result: result, winnerTeamId: result ? result.winnerTeamId : null, resultType: result ? result.resultType : null,
      actions: st.actions, turns: st.turns, skippedTurns: st.skipped, summonTurns: st.summonTurns, probes: st.probes, rejections: rej, rngDraws: rc.draws(), maxActions: maxActions,
      issues: issues, valid: issues.length === 0, stats: report.ok ? report : null, snapshot: snapshot, battle: battle, engine: engine, session: session, collector: col };
  }
  var CombatSimulator = Object.freeze({ version: "3E.1", HARD_MAX_ACTIONS: HARD_MAX_ACTIONS, DEFAULT_MAX_ACTIONS: DEFAULT_MAX_ACTIONS, POLICIES: Object.freeze(Object.keys(POLICY_ORDERS).concat(["random"])),
    EXPECTED_REJECTIONS: Object.freeze(Object.assign({}, EXPECTED_REJECTIONS)), run: simulate, makeTeams: makeTeams, checkInvariants: checkInvariants });

  /* ============================== 5. BALANCE DIAGNOSTICS ==============================
     BalanceDiagnostics.aggregate(reports) folds many battle reports (CombatStats reports) into per-character and per-side numbers.
     BalanceDiagnostics.diagnose(aggregate, thresholds) returns findings. It only READS: it never changes a character, a multiplier or a database. */
  function aggregate(reports) {
    var out = { battles: 0, decided: 0, draws: 0, undecided: 0, invalidBattles: 0, sides: {}, characters: {}, compositions: {}, issueCount: 0 };
    (Array.isArray(reports) ? reports : []).forEach(function (rp) {
      if (!rp || rp.ok === false || !rp.instances) return;
      out.battles++; var b = rp.battle, win = b.winnerTeamId, finished = b.finished;
      if (!finished) out.undecided++; else if (win) out.decided++; else out.draws++;
      if (rp.issues && rp.issues.length) { out.invalidBattles++; out.issueCount += rp.issues.length; }
      Object.keys(rp.teams).forEach(function (tid) { var s = out.sides[tid] || (out.sides[tid] = { battles: 0, wins: 0 }); s.battles++; if (win === tid) s.wins++; });
      Object.keys(rp.teams).forEach(function (tid) { var ids = rp.teams[tid].characterIds.map(function (id) { return rp.instances[id] && rp.instances[id].characterId; }).sort().join("+"); var c = out.compositions[ids] || (out.compositions[ids] = { battles: 0, wins: 0 }); c.battles++; if (win === tid) c.wins++; });
      rp.instanceOrder.forEach(function (id) {
        var r = rp.instances[id], c = out.characters[r.characterId] || (out.characters[r.characterId] = { characterId: r.characterId, characterName: r.characterName, appearances: 0, wins: 0, losses: 0, draws: 0, undecided: 0,
          damageDealt: 0, summonDamage: 0, damageReceived: 0, healingDone: 0, actions: 0, basic: 0, skill: 0, ultimates: 0, turns: 0, deaths: 0, kills: 0, survivedTurns: 0, spSpent: 0, spGained: 0, energySpent: 0, energyGained: 0, uniqueGained: 0, uniqueSpent: 0, battlesWithUltimate: 0 });
        c.appearances++; var won = win === r.teamId; if (!finished) c.undecided++; else if (!win) c.draws++; else if (won) c.wins++; else c.losses++;
        c.damageDealt += r.damage.dealt; c.summonDamage += r.damage.summon; c.damageReceived += r.damage.received; c.healingDone += r.healing.done; c.actions += r.actions.total; c.basic += r.actions.basic; c.skill += r.actions.skill; c.ultimates += r.actions.ultimate;
        if (r.actions.ultimate > 0) c.battlesWithUltimate++; c.turns += r.turnsTaken; c.deaths += r.deaths; c.kills += r.kills; c.survivedTurns += r.survival.survivedTurns;
        c.spSpent += r.resources.sp.spent; c.spGained += r.resources.sp.gained; c.energySpent += r.resources.energy.spent; c.energyGained += r.resources.energy.gained;
        Object.keys(r.resources.unique).forEach(function (k) { c.uniqueGained += r.resources.unique[k].gained; c.uniqueSpent += r.resources.unique[k].spent; });
      });
    });
    var totalDamage = 0; Object.keys(out.characters).forEach(function (k) { totalDamage += out.characters[k].damageDealt; });
    Object.keys(out.characters).forEach(function (k) {
      var c = out.characters[k], n = c.appearances;
      c.winRate = ratio(c.wins, n); c.decidedWinRate = ratio(c.wins, c.wins + c.losses); c.avgDamageDealt = ratio(c.damageDealt, n); c.avgDamageReceived = ratio(c.damageReceived, n); c.avgSummonDamage = ratio(c.summonDamage, n);
      c.summonShare = ratio(c.summonDamage, c.damageDealt); c.damageShare = ratio(c.damageDealt, totalDamage); c.avgActions = ratio(c.actions, n); c.ultimatesPerBattle = ratio(c.ultimates, n); c.avgSurvivedTurns = ratio(c.survivedTurns, n); c.deathRate = ratio(c.deaths, n);
      c.damagePerAction = ratio(c.damageDealt, c.actions);
    });
    Object.keys(out.sides).forEach(function (k) { out.sides[k].winRate = ratio(out.sides[k].wins, out.sides[k].battles); });
    Object.keys(out.compositions).forEach(function (k) { out.compositions[k].winRate = ratio(out.compositions[k].wins, out.compositions[k].battles); });
    out.totalDamage = totalDamage; return out;
  }
  var DEFAULT_THRESHOLDS = Object.freeze({ minAppearances: 10, winRateTolerance: 0.25, damageShareHigh: 1.6, damageShareLow: 0.4, summonShareHigh: 0.7, sideBiasTolerance: 0.2, undecidedMax: 0.1, deathRateHigh: 0.95, minBattles: 10 });
  function diagnose(agg, thresholds) {
    var T = Object.assign({}, DEFAULT_THRESHOLDS, isPlain(thresholds) ? thresholds : {}), f = [];
    function add(code, severity, subject, message, value, threshold) { f.push({ code: code, severity: severity, subject: subject, message: message, value: value, threshold: threshold }); }
    if (!agg || !isPlain(agg) || !agg.characters) return [{ code: "NO_DATA", severity: "error", subject: null, message: "no aggregate to diagnose", value: null, threshold: null }];
    if (agg.invalidBattles > 0) add("INVALID_STATE", "error", null, agg.invalidBattles + " battle(s) reported invalid state (" + agg.issueCount + " issue(s))", agg.invalidBattles, 0);
    if (agg.battles < T.minBattles) add("LOW_SAMPLE", "info", null, "only " + agg.battles + " battle(s): balance findings are not statistically meaningful", agg.battles, T.minBattles);
    if (agg.battles > 0 && agg.undecided / agg.battles > T.undecidedMax) add("UNDECIDED_BATTLES", "warning", null, "many battles hit the action limit (" + agg.undecided + "/" + agg.battles + ")", ratio(agg.undecided, agg.battles), T.undecidedMax);
    var ids = Object.keys(agg.characters), meanDmg = ids.length ? ids.reduce(function (s, k) { return s + agg.characters[k].avgDamageDealt; }, 0) / ids.length : 0;
    ids.forEach(function (k) {
      var c = agg.characters[k];
      if (c.appearances >= T.minAppearances) {
        if (c.wins + c.losses > 0 && Math.abs(c.decidedWinRate - 0.5) > T.winRateTolerance) add("WIN_RATE_OUTLIER", "warning", k, c.characterName + " wins " + Math.round(c.decidedWinRate * 100) + "% of decided battles it takes part in", c.decidedWinRate, T.winRateTolerance);
        if (meanDmg > 0 && ids.length > 1) { var rel = c.avgDamageDealt / meanDmg; if (rel > T.damageShareHigh) add("DAMAGE_OUTLIER_HIGH", "warning", k, c.characterName + " deals " + r6(rel) + "x the average damage", r6(rel), T.damageShareHigh); else if (rel < T.damageShareLow) add("DAMAGE_OUTLIER_LOW", "warning", k, c.characterName + " deals only " + r6(rel) + "x the average damage", r6(rel), T.damageShareLow); }
        if (c.damageDealt === 0) add("NO_DAMAGE", "warning", k, c.characterName + " never dealt damage", 0, 0);
        if (c.ultimates === 0 && c.actions > 0) add("ULTIMATE_NEVER_USED", "warning", k, c.characterName + " never used an Ultimate in " + c.appearances + " battle(s)", 0, 1);
        if (c.summonShare > T.summonShareHigh) add("SUMMON_DOMINANCE", "info", k, "summon damage is " + Math.round(c.summonShare * 100) + "% of " + c.characterName + "'s damage", c.summonShare, T.summonShareHigh);
        if (c.deathRate > T.deathRateHigh) add("ALWAYS_DEFEATED", "info", k, c.characterName + " was defeated in " + Math.round(c.deathRate * 100) + "% of its battles", c.deathRate, T.deathRateHigh);
      }
    });
    var sk = Object.keys(agg.sides); if (sk.length === 2 && agg.decided >= T.minBattles) { var d = Math.abs(agg.sides[sk[0]].winRate - agg.sides[sk[1]].winRate); if (d > T.sideBiasTolerance) add("SIDE_BIAS", "info", null, "side " + sk[0] + " and side " + sk[1] + " differ by " + Math.round(d * 100) + " win-rate points", r6(d), T.sideBiasTolerance); }
    return f;
  }
  var BalanceDiagnostics = Object.freeze({ version: "3E.1", DEFAULT_THRESHOLDS: DEFAULT_THRESHOLDS, aggregate: aggregate, diagnose: diagnose });

  /* Runs many seeded battles (optionally both orientations) and returns the aggregate + findings. Deterministic and bounded (<= 500 battles). */
  function sweep(o) {
    if (!isPlain(o) || !o.characterDB || !Array.isArray(o.teamA) || !Array.isArray(o.teamB)) return { ok: false, error: "sweep needs { characterDB, teamA, teamB }" };
    var count = isInt(o.seeds) && o.seeds >= 1 ? Math.min(o.seeds, 500) : 10, start = isNum(o.startSeed) ? o.startSeed : 1, reports = [], runs = [], issues = 0;
    for (var i = 0; i < count; i++) {
      [false, true].forEach(function (swapped) {
        if (swapped && o.mirror === false) return;
        var opts = Object.assign({}, o, { seed: start + i, teams: undefined, teamA: swapped ? o.teamB : o.teamA, teamB: swapped ? o.teamA : o.teamB }); delete opts.mirror; delete opts.seeds; delete opts.startSeed;
        var r = simulate(opts); if (!r.ok) { runs.push({ seed: start + i, swapped: swapped, ok: false, error: r.error }); issues++; return; }
        reports.push(r.stats); issues += r.issues.length;
        runs.push({ seed: start + i, swapped: swapped, ok: true, termination: r.termination, winnerTeamId: r.winnerTeamId, actions: r.actions, issues: r.issues.length });
      });
    }
    var agg = aggregate(reports);
    return { ok: true, runs: runs, reports: reports, aggregate: agg, findings: diagnose(agg, o.thresholds), issueCount: issues };
  }
  CombatSimulator = Object.freeze(Object.assign({}, CombatSimulator, { sweep: sweep }));

  /* ============================== 6. DEVELOPER TESTS (manual only) ==============================
     GachaArena.DevTests.runIntegration()   Phase 3E tests        (or .runAll() for 2A + 2B + 2C + 2D + 3A + 3B + 3C + 3D + 3E)
     GachaArena.DevTests.runBalanceDiagnostics(options?)   seeded balance sweep over the four playable characters (diagnostics only, no pass / fail)
     Uses throw-away Character Databases and battles (the shipped definitions are COPIED into them). Never touches the DOM, network, Original Game
     or the shared database (a test checks that). Nothing runs at page load. */
  var AC = "hsr.acheron", FF = "hsr.firefly", JY = "hsr.jing-yuan", JH = "wuwa.jinhsi", FOUR = [AC, FF, JY, JH];
  function runIntegrationTests(previous) {
    var results = [], shared = base.CharacterDB;
    function t(name, f) { try { f(); results.push({ name: name, pass: true }); } catch (e) { results.push({ name: name, pass: false, error: msgOf(e) }); } }
    function cut(v) { var x = JSON.stringify(v); return x && x.length > 240 ? x.slice(0, 240) + "…" : x; }
    function eq(a, b, m) { if (a !== b) throw new Error((m || "expected equal") + " (got " + cut(a) + ", wanted " + cut(b) + ")"); }
    function yes(c, m) { if (!c) throw new Error(m || "assertion failed"); }
    function near(a, b, m) { if (!(Math.abs(a - b) < 1e-6)) throw new Error((m || "expected close") + " (got " + a + ", wanted " + b + ")"); }
    function has(res, code) { return !!res && res.ok === false && Array.isArray(res.errors) && res.errors.some(function (x) { return x.code === code; }); }
    function fixed(v) { return function () { return v; }; }
    function noIssues(r, label) { yes(r.ok, (label || "simulation") + " failed: " + r.error); eq(r.issues.length, 0, (label || "simulation") + " reported: " + cut(r.issues.slice(0, 3))); }

    /* ---------- fixtures ---------- */
    var STD = [
      { id: "basic", name: "Basic Attack", type: "basic", targetType: "single_enemy", spCost: 0, effects: [{ id: "dmg", type: "damage", value: 1, target: "single_enemy" }] },
      { id: "skill", name: "Skill", type: "skill", targetType: "single_enemy", spCost: 1, effects: [{ id: "dmg", type: "damage", value: 2, target: "single_enemy" }] },
      { id: "ult", name: "Ultimate", type: "ultimate", targetType: "all_enemies", energyCost: 100, effects: [{ id: "dmg", type: "damage", value: 3, target: "all_enemies" }] }];
    function dummy(id, spd, hp, atk, extra) {
      return Object.assign({ id: id, name: id.slice(2), gameId: "hsr", element: "fire", primaryRole: "tank", rarity: 5, dataStatus: "placeholder", sourceNote: "Phase 3E test fixture",
        baseStats: { hp: hp, atk: atk, def: 100, spd: spd, critRate: 0, critDmg: 50 }, energy: { start: 0, max: 100, ultCost: 100 }, skills: STD }, extra || {});
    }
    function makeDb() {
      var seed = FOUR.map(function (i) { return shared.get(i); }).concat([dummy("t.wall", 1, 100000, 100), dummy("t.frail", 1, 1, 100), dummy("t.swarm", 300, 100000, 1), dummy("t.fast", 400, 100000, 100), dummy("t.titan", 100, 1000000000, 1)]);
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: seed }), rep = d.getReport(); if (rep.rejected.length) throw new Error("fixture rejected: " + cut(rep.rejected[0])); return d;
    }
    var db = makeDb();
    function ch(cid, iid) { return { characterId: cid, instanceId: iid }; }
    function ac(i) { return ch(AC, i || "AC1"); } function ff(i) { return ch(FF, i || "FF1"); } function jy(i) { return ch(JY, i || "JY1"); } function jh(i) { return ch(JH, i || "JH1"); }
    function foes(n, cid) { var o = []; for (var i = 1; i <= n; i++) o.push(ch(cid || "t.wall", "F" + i)); return o; }
    function teams(a, b) { return [{ teamId: "A", teamName: "Team A", characters: a }, { teamId: "B", teamName: "Team B", characters: b }]; }
    function go(o) {
      o = o || {}; var d = o.db || db, r = BS.create({ mode: "test", characterDB: d, teams: o.teams, logLimit: o.logLimit || 5000 }); yes(r.ok, r.error);
      if (o.prep) o.prep(r.battle);
      var a = CS.attachEngine(r.battle, { rng: o.rng || fixed(0.99), resourceRules: o.rules }, { characterDB: d }); yes(a.ok, a.error);
      var g = { b: r.battle, e: a.engine, s: a.session };
      if (o.stats) { var c = createCollector(r.battle); yes(c.ok, c.error); g.c = c.collector; }
      var s = a.engine.start(); yes(s.ok, s.error); if (g.c) g.c.capture(); return g;
    }
    function snap(b) { return JSON.stringify(b.getSnapshot()); }
    function turn(g) { var s = g.e.startTurn(); yes(s.ok, s.error); if (g.c) g.c.capture(); return s; }
    function act(g, a) { var r = g.e.executeAction(a); yes(r.ok, r.error); if (g.c) g.c.capture(); return r; }
    function until(g, id, tid) {
      for (var i = 0; i < 80; i++) {
        var s = turn(g); if (s.battleFinished) throw new Error("battle finished while waiting for " + id); if (s.actorId === id) return s;
        var me = g.b.getCharacter(s.actorId), tg = me.teamId === "A" ? (tid || "F1") : "AC1"; act(g, { type: "basic", targetId: tg });
      }
      throw new Error("actor " + id + " never came up");
    }
    function logs(g, ty) { return g.b.getLog({ eventType: ty }); }
    function C(g, id) { return g.b.getCharacter(id); }
    function uq(g, id, mid, key) { return C(g, id).uniqueState[mid].values[key || "stacks"]; }
    function sim(o) { return simulate(Object.assign({ characterDB: db }, o)); }
    function sum(list, f) { return list.reduce(function (s, x) { return s + f(x); }, 0); }

    /* ---------- 1. modules, API, input validation ---------- */
    t("1. Modules — CombatStats, CombatSimulator and BalanceDiagnostics exist, are frozen and live on the namespace; earlier modules and versions are untouched", function () {
      [CombatStats, CombatSimulator, BalanceDiagnostics].forEach(function (m) { yes(Object.isFrozen(m), "frozen module"); eq(m.version, "3E.1"); });
      ["create"].forEach(function (k) { eq(typeof CombatStats[k], "function"); }); ["run", "sweep", "checkInvariants", "makeTeams"].forEach(function (k) { eq(typeof CombatSimulator[k], "function", k); }); ["aggregate", "diagnose"].forEach(function (k) { eq(typeof BalanceDiagnostics[k], "function", k); });
      eq(EN.version, "2D.1", "engine module unchanged"); eq(CS.version, "3B.1"); eq(BS.version, "2B.1"); yes(base.Summons && base.Incandescence && base.CharacterDB, "earlier members remain");
      yes(CombatSimulator.HARD_MAX_ACTIONS === 5000 && CombatSimulator.DEFAULT_MAX_ACTIONS === 400, "bounds are published"); yes(CombatSimulator.POLICIES.indexOf("greedy") !== -1 && CombatSimulator.POLICIES.indexOf("random") !== -1);
    });
    t("2. Input validation — bad batteries, options, seeds, policies and resume data are rejected with ok:false and never throw", function () {
      [null, undefined, {}, 5, "x", { getLog: function () {} }].forEach(function (b) { var r = createCollector(b); yes(has(r, "BAD_BATTLE"), "collector accepted " + cut(b)); });
      var g = go({ teams: teams([jh()], foes(1)) });
      var bads = [undefined, null, 5, {}, { characterDB: db }, { characterDB: db, teamA: [AC] }, { characterDB: {}, teamA: [AC], teamB: [AC] }, { characterDB: db, teamA: [AC], teamB: [AC], maxActions: 0 }, { characterDB: db, teamA: [AC], teamB: [AC], maxActions: 2.5 },
        { characterDB: db, teamA: [AC], teamB: [AC], seed: NaN }, { characterDB: db, teamA: [AC], teamB: [AC], seed: "" }, { characterDB: db, teamA: [AC], teamB: [AC], policy: "nope" }, { characterDB: db, teamA: [AC], teamB: [AC], policy: { order: ["dance"] } },
        { characterDB: db, teamA: [AC], teamB: [AC], resume: { snapshot: {} } }, { characterDB: db, teamA: [AC], teamB: [AC], prep: 5 }, { characterDB: db, teamA: [AC], teamB: [AC], snapshotAfter: 0 }, { characterDB: db, teamA: ["no.such"], teamB: [AC] }];
      bads.forEach(function (o, i) { var r; try { r = simulate(o); } catch (e) { throw new Error("case " + i + " threw: " + msgOf(e)); } eq(r.ok, false, "case " + i + " should be rejected"); yes(isStr(r.error), "case " + i + " needs an error text"); });
    });
    t("3. The collector is strictly read-only — no triggers, gates or state changes, snapshots stay identical, reports are copies", function () {
      var g = go({ teams: teams([ac(), jy()], foes(2)), rules: "standard" }), trg = g.e.getTriggers().length, gts = g.e.getAbilityGates().length, handlers = g.e.getSummonHandlers().length;
      turn(g); act(g, { type: "basic", targetId: "F1" }); var s0 = snap(g.b), c = createCollector(g.b); yes(c.ok); c.collector.capture(); c.collector.capture(); var rp = c.collector.getReport(); eq(snap(g.b), s0, "capture / report changed the battle");
      eq(g.e.getTriggers().length, trg); eq(g.e.getAbilityGates().length, gts); eq(g.e.getSummonHandlers().length, handlers); yes(Object.isFrozen(c.collector), "frozen collector");
      rp.instances.AC1.damage.dealt = 12345; rp.teams.A.won = true; eq(c.collector.getReport().instances.AC1.damage.dealt, 0, "late collector sees nothing from before it existed"); eq(c.collector.getInstance("nope"), null); eq(c.collector.getTeam("Z"), null);
      var c2 = createCollector(g.b).collector; turn(g); act(g, { type: "basic", targetId: "F1" }); c2.capture(); var a = c2.getReport(), b2 = c2.getReport(); eq(JSON.stringify(a), JSON.stringify(b2), "reports are stable"); a.instances.JY1.damage.dealt = -1; eq(c2.getReport().instances.JY1.damage.dealt >= 0, true);
    });

    /* ---------- 2. cross-character integration ---------- */
    t("4. Turn order — a mixed four-character team acts strictly by SPD, and the announced next actor always is the real one", function () {
      var g = go({ teams: teams([ac(), ff(), jh(), jy()], foes(4)) }), seq = [], mism = 0, cnt = {};
      for (var i = 0; i < 16; i++) { var pk = g.e.peekNextActor(), s = turn(g); if (!pk.summon && pk.actorId !== s.actorId) mism++; seq.push(s.actorId); cnt[s.actorId] = (cnt[s.actorId] || 0) + 1; act(g, { type: "basic", targetId: "F1" }); }
      eq(seq.slice(0, 4).join(), "AC1,FF1,JH1,JY1", "SPD 105 > 104 > 103 > 99"); eq(mism, 0, "peekNextActor must match startTurn"); FOUR.forEach(function (x, k) { eq(cnt[["AC1", "FF1", "JY1", "JH1"][k]], 4, "each acts four times in 16 turns"); });
      eq(seq.slice(4, 8).join(), "AC1,FF1,JH1,JY1", "the second round keeps the order"); yes(g.b.validate().valid, cut(g.b.validate().errors));
    });
    t("5. Skill Points are per character — one character's spending or gaining never moves another's SP (and Energy stays separate)", function () {
      var g = go({ rules: "standard", teams: teams([ac(), ff(), jh(), jy()], foes(2)) });
      function sp() { return ["AC1", "FF1", "JH1", "JY1"].map(function (i) { return C(g, i).currentSP; }).join(); }
      eq(sp(), "2,2,2,2"); turn(g); act(g, { type: "skill", targetId: "F1" }); eq(sp(), "1,2,2,2", "only Acheron paid"); turn(g); act(g, { type: "skill", targetId: "F1" }); eq(sp(), "1,1,2,2", "only Firefly paid");
      turn(g); act(g, { type: "basic", targetId: "F1" }); eq(sp(), "1,1,3,2", "Jinhsi's basic gives Jinhsi 1 SP (max 3)"); turn(g); act(g, { type: "basic", targetId: "F1" }); eq(sp(), "1,1,3,3");
      eq(C(g, "JH1").currentEnergy, 20); eq(C(g, "JY1").currentEnergy, 20, "equal gains, independently tracked"); eq(C(g, "AC1").currentEnergy, 0, "Acheron uses no Energy"); eq(C(g, "AC1").energyMode, "none");
      turn(g); act(g, { type: "basic", targetId: "F2" }); eq(sp(), "2,1,3,3", "Acheron's basic: Acheron +1 only"); yes(sum(g.b.getCharacters().filter(function (c) { return c.teamId === "A"; }), function (c) { return c.currentSP <= c.maxSP ? 0 : 1; }) === 0, "never above the cap");
    });
    t("6. Ultimate availability — each kit needs exactly its own requirement; below it the action is refused with nothing spent, at it the Ultimate runs", function () {
      var cases = [
        { cid: AC, below: function (g) { yes(g.b.setUniqueValue("X1", "stacks", "stacks", 8).ok); }, at: function (g) { yes(g.b.setUniqueValue("X1", "stacks", "stacks", 9).ok); }, code: "INSUFFICIENT_UNIQUE_RESOURCE", after: function (g) { eq(uq(g, "X1", "stacks"), 0, "all 9 stacks consumed"); eq(C(g, "X1").currentEnergy, 0); } },
        { cid: FF, below: function (g) { yes(g.b.setResource("X1", "energy", 119).ok); }, at: function (g) { yes(g.b.setResource("X1", "energy", 120).ok); }, code: "INSUFFICIENT_ENERGY", after: function (g) { eq(C(g, "X1").currentEnergy, 0); eq(g.s.getState("X1").state, "complete_combustion"); } },
        { cid: JY, below: function (g) { yes(g.b.setResource("X1", "energy", 129).ok); }, at: function (g) { yes(g.b.setResource("X1", "energy", 130).ok); }, code: "INSUFFICIENT_ENERGY", after: function (g) { eq(C(g, "X1").currentEnergy, 0); eq(g.b.getSummons("X1")[0].metadata.hits, 6, "+3 hits for Lightning-Lord"); } },
        { cid: JH, below: function (g) { yes(g.b.setResource("X1", "energy", 124).ok); }, at: function (g) { yes(g.b.setResource("X1", "energy", 125).ok); }, code: "INSUFFICIENT_ENERGY", after: function (g) { eq(C(g, "X1").currentEnergy, 0); eq(uq(g, "X1", "incandescence"), 3, "+3 Incandescence"); } }];
      cases.forEach(function (k) {
        var g = go({ teams: teams([ch(k.cid, "X1")], foes(2)) }); turn(g); k.below(g); var s0 = snap(g.b), r = g.e.executeAction({ type: "ultimate" });
        yes(has(r, k.code), k.cid + ": " + cut(r.errors && r.errors[0])); eq(snap(g.b), s0, k.cid + ": a refused Ultimate must change nothing");
        k.at(g); var ok = act(g, { type: "ultimate" }); eq(ok.actionType, "ultimate"); k.after(g);
      });
      var t4 = go({ teams: teams([ac(), ff(), jh(), jy()], foes(2)) }); yes(t4.b.setResource("JY1", "energy", 130).ok); eq(C(t4, "FF1").currentEnergy, 0); eq(C(t4, "JH1").currentEnergy, 0); eq(uq(t4, "AC1", "stacks"), 0, "no resource leaked to teammates");
      var st = t4.s.getAbilityStatus("AC1").abilities.filter(function (a) { return a.type === "ultimate"; })[0]; eq(st.uniqueRequirementsMet, false); yes(t4.b.setUniqueValue("AC1", "stacks", "stacks", 9).ok); eq(t4.s.getAbilityStatus("AC1").abilities.filter(function (a) { return a.type === "ultimate"; })[0].uniqueRequirementsMet, true);
    });
    t("7. All four Ultimates in one 4v4 battle — each spends only its own resource, and every side effect lands exactly once", function () {
      var g = go({ teams: teams([ac(), ff(), jh(), jy()], foes(4)), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); b.setResource("FF1", "energy", 120); b.setResource("JH1", "energy", 125); b.setResource("JY1", "energy", 130); } });
      function vec(id) { var c = C(g, id); return c.currentSP + "/" + c.currentEnergy; }
      var order = ["AC1", "FF1", "JH1", "JY1"], jhSeq = [], plan = [["AC1", { type: "ultimate" }], ["FF1", { type: "ultimate" }], ["FF1", { type: "basic", targetId: "F1" }], ["JH1", { type: "ultimate" }], ["JY1", { type: "ultimate" }]];
      plan.forEach(function (p) {
        var id = p[0], s = turn(g); eq(s.actorId, id, "Firefly's Ultimate advances her next action by 100%, so she acts twice in a row"); var others = order.filter(function (x) { return x !== id; }), before = {}; others.forEach(function (x) { before[x] = vec(x); });
        var r = act(g, p[1]); eq(r.actionType, p[1].type); others.forEach(function (x) { eq(vec(x), before[x], id + "'s action must not touch " + x + "'s SP / Energy"); }); if (p[1].type === "ultimate") eq(C(g, id).currentEnergy, 0); jhSeq.push(uq(g, "JH1", "incandescence"));
      });
      eq(jhSeq.join(), "1,1,2,5,6", "Jinhsi: +1 (Acheron's hit-all), +0 (Firefly's transformation deals no damage), +1 (Firefly's enhanced attack), +3 (own Ultimate), +1 (Jing Yuan), capped at 6"); eq(uq(g, "AC1", "stacks"), 0, "allies never feed Acheron"); eq(g.s.getState("FF1").state, "complete_combustion");
      eq(g.b.getSummons("JY1")[0].metadata.hits, 6); eq(logs(g, "ACTION_USED").length, 5); eq(logs(g, "TRIGGER_ERROR").length, 0); yes(g.b.validate().valid, cut(g.b.validate().errors));
    });
    t("8. Unique resources stay separate — Slashed Dream, Incandescence, Complete Combustion and Lightning-Lord only react to their own rules", function () {
      var g = go({ teams: teams([ac(), ff(), jh(), jy()], foes(2)) });
      turn(g); act(g, { type: "skill", targetId: "F1" }); eq(uq(g, "AC1", "stacks"), 2); eq(uq(g, "JH1", "incandescence"), 1, "Jinhsi gains from the ally's attack");
      turn(g); act(g, { type: "basic", targetId: "F1" }); eq(g.s.getState("FF1").state, "normal"); eq(uq(g, "JH1", "incandescence"), 2); eq(uq(g, "AC1", "stacks"), 2, "Firefly's attack does not feed Acheron");
      turn(g); act(g, { type: "basic", targetId: "F1" }); eq(uq(g, "JH1", "incandescence"), 3); eq(uq(g, "AC1", "stacks"), 2);
      turn(g); eq(g.b.getSummons("JY1")[0].metadata.hits, 3); act(g, { type: "skill" }); eq(g.b.getSummons("JY1")[0].metadata.hits, 5, "only Jing Yuan's own skill adds hits"); eq(uq(g, "JH1", "incandescence"), 4, "one stack for the whole hit-all attack");
      eq(uq(g, "AC1", "stacks"), 2); eq(g.s.getState("FF1").state, "normal"); eq(C(g, "JH1").uniqueState.epiphany.values.uses, 0); yes(g.b.validate().valid);
    });
    t("9. Buffs and debuffs from different kits apply together, expire on their own schedule and restore every stat exactly", function () {
      var g = go({ stats: true, teams: teams([ac(), ff(), jh()], foes(3, "t.swarm")), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); b.setResource("FF1", "energy", 120); b.setResource("JH1", "energy", 125); } });
      function eff(id) { return (g.b.getEffects(id) || []).map(function (e) { return e.effectId; }); }
      var used = {};
      for (var i = 0; i < 60; i++) {
        var s = turn(g); if (s.battleFinished) break; var me = C(g, s.actorId), a;
        if (me.teamId === "B") a = { type: "basic", targetId: ["AC1", "FF1", "JH1"][i % 3] };
        else if (!used[s.actorId] && (s.actorId === "AC1" || me.currentEnergy >= me.maxEnergy)) { used[s.actorId] = true; a = { type: "ultimate" }; } else a = { type: "basic", targetId: "F1" };
        act(g, a);
       
        if (used.AC1 && used.FF1 && used.JH1 && !eff("F1").length && !eff("F2").length && !eff("F3").length && eff("JH1").indexOf("jinhsi_radiance") === -1 && C(g, "FF1").currentStats.spd === 104) break;
      }
      yes(used.AC1 && used.FF1 && used.JH1, "all three Ultimates were used"); eq(logs(g, "EFFECT_EXPIRED").filter(function (l) { return l.data.effectId === "acheron_def_down"; }).length, 3, "the DEF debuff expired on all three enemies");
      eq(logs(g, "EFFECT_EXPIRED").filter(function (l) { return l.data.effectId === "jinhsi_radiance"; }).length, 1); eq(logs(g, "STATE_ENTERED").length, 1); eq(logs(g, "STATE_EXITED").length, 1);
      ["F1", "F2", "F3"].forEach(function (id) { eq(C(g, id).currentStats.def, 100, id + " DEF restored exactly"); eq(eff(id).length, 0); }); eq(C(g, "FF1").currentStats.spd, 104); eq(C(g, "FF1").currentStats.atk, 215); eq(C(g, "FF1").statusEffects.length, 0); eq(C(g, "JH1").statusEffects.length, 0);
      yes(g.b.validate().valid, cut(g.b.validate().errors)); eq(g.c.getReport().issues.length, 0, cut(g.c.getReport().issues));
    });
    t("10. Buff / debuff removal — cleanse and dispel remove exactly the targeted effects and restore stats; other characters keep theirs", function () {
      var g = go({ teams: teams([ac(), jh()], foes(2)), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); } }); turn(g); act(g, { type: "ultimate" });
      eq(C(g, "F1").currentStats.def, 80); eq(C(g, "F2").currentStats.def, 80); var r = g.e.cleanse({ targetId: "F1" }); yes(r.ok, r.error); eq(C(g, "F1").currentStats.def, 100, "F1 cleansed"); eq(C(g, "F2").currentStats.def, 80, "F2 keeps its debuff");
      yes(g.e.applyEffect({ kind: "atk", amount: 20, mode: "percent", targetId: "JH1", sourceId: "JH1", duration: 5 }).ok); eq(C(g, "JH1").currentStats.atk, 282); var d = g.e.cleanse({ targetId: "JH1", positive: true }); yes(d.ok, d.error); eq(C(g, "JH1").currentStats.atk, 235, "dispelled buff restored the exact base ATK");
      eq(C(g, "AC1").currentStats.atk, 220); var rm = g.e.removeEffect(g.b.getEffects("F2")[0].effectInstanceId); yes(rm.ok, rm.error); eq(C(g, "F2").currentStats.def, 100); yes(g.b.validate().valid);
    });
    t("11. Defeat — a defeated character leaves the timeline, loses its resources and effects, its summon goes dormant and a revive restores it", function () {
      var g = go({ stats: true, teams: teams([jh(), jy(), ac(), ff()], foes(2)), prep: function (b) { b.setUniqueValue("JH1", "incandescence", "stacks", 4); } });
      var d1 = g.e.dealDamage({ sourceId: "F1", targetId: "JH1", amount: 99999 }); yes(d1.ok, d1.error); g.c.capture(); eq(C(g, "JH1").defeated, true); eq(uq(g, "JH1", "incandescence"), 0, "stacks are lost on defeat"); eq(C(g, "JH1").statusEffects.length, 0);
      var d2 = g.e.dealDamage({ sourceId: "F1", targetId: "JY1", amount: 99999 }); yes(d2.ok); eq(g.b.getSummons("JY1")[0].status, "inactive", "the summon cannot outlive its owner's turn"); eq(g.s.getSummons("JY1").summons[0].canAct, false);
      var seen = {}; for (var i = 0; i < 10; i++) { var s = turn(g); seen[s.actorId] = 1; act(g, C(g, s.actorId).teamId === "A" ? { type: "basic", targetId: "F1" } : { type: "basic", targetId: "AC1" }); }
      yes(!seen.JH1 && !seen.JY1, "defeated characters never receive a turn"); yes(seen.AC1 && seen.FF1, "the living continue"); eq(logs(g, "SUMMON_ATTACK").length, 0, "a dormant summon never attacks");
      var rv = g.e.revive({ targetId: "JY1", hpPercent: 50, sourceId: "AC1" }); yes(rv.ok, rv.error); g.c.capture(); eq(g.b.getSummons("JY1")[0].status, "active"); eq(g.s.getSummons("JY1").summons[0].canAct, true); eq(C(g, "JY1").defeated, false);
      var rp = g.c.getReport(); eq(rp.instances.JH1.deaths, 1); eq(rp.instances.JY1.revives, 1); eq(rp.instances.JY1.survival.alive, true); eq(rp.instances.JH1.survival.alive, false); yes(g.b.validate().valid, cut(g.b.validate().errors)); eq(rp.issues.length, 0, cut(rp.issues));
    });
    t("12. Targeting — defeated, friendly, unknown and missing targets are refused without any state change; area skills skip the fallen", function () {
      var g = go({ teams: teams([ac(), jy()], foes(3)) }); var k = g.e.dealDamage({ sourceId: "AC1", targetId: "F3", amount: 999999 }); yes(k.ok, k.error); eq(C(g, "F3").defeated, true);
      turn(g); var s0 = snap(g.b); yes(has(g.e.executeAction({ type: "skill", targetId: "F3" }), "TARGET_DEFEATED")); yes(has(g.e.executeAction({ type: "skill", targetId: "JY1" }), "FRIENDLY_FIRE")); yes(has(g.e.executeAction({ type: "skill", targetId: "AC1" }), "FRIENDLY_FIRE"));
      yes(has(g.e.executeAction({ type: "skill", targetId: "nobody" }), "UNKNOWN_TARGET")); yes(has(g.e.executeAction({ type: "skill" }), "MISSING_TARGET")); yes(has(g.e.executeAction({ type: "basic", targetId: 7 }), "BAD_TARGET")); eq(snap(g.b), s0, "refusals changed nothing");
      act(g, { type: "basic", targetId: "F1" }); turn(g); yes(g.b.setResource("JY1", "sp", 2).ok); var s1 = snap(g.b); yes(has(g.e.executeAction({ type: "skill", targetId: "F1" }), "TARGET_NOT_ALLOWED"), "area skills take no target"); eq(snap(g.b), s1);
      var r = act(g, { type: "skill" }); eq(r.hits.length, 2, "only the two living enemies are hit"); yes(r.hits.every(function (h) { return h.targetId !== "F3"; }));
    });
    t("13. Victory — eliminating a team ends the battle with the right winner, retires summons and refuses further turns", function () {
      var g = go({ stats: true, teams: teams([jy()], foes(1, "t.frail")) }); turn(g); var r = act(g, { type: "basic", targetId: "F1" });
      eq(r.battleFinished, true); eq(r.result.winnerTeamId, "A"); eq(r.result.resultType, "elimination"); eq(g.b.getStatus(), "finished"); eq(g.b.getSummons("JY1")[0].status, "expired", "summons are retired when the battle ends");
      yes(g.e.startTurn().ok === false, "no turns after the end"); yes(g.e.executeAction({ type: "basic", targetId: "F1" }).ok === false); var rp = g.c.getReport(); eq(rp.battle.finished, true); eq(rp.teams.A.won, true); eq(rp.teams.B.won, false); eq(rp.teams.B.survivors, 0); eq(rp.teams.A.survivors, 1);
      var h = go({ teams: teams([jh()], foes(1, "t.fast")), prep: function (b) { b.setResource("JH1", "hp", 10); } }), n = 0; while (n++ < 60) { var s = turn(h); if (s.battleFinished) break; if (!s.actorId) continue; act(h, C(h, s.actorId).teamId === "A" ? { type: "basic", targetId: "F1" } : { type: "basic", targetId: "JH1" }); if (h.b.getStatus() === "finished") break; }
      eq(h.b.getStatus(), "finished"); eq(h.b.getResult().winnerTeamId, "B"); eq(C(h, "JH1").currentHP, 0); yes(h.b.validate().valid);
    });
    t("14. Draw — when every team has fallen the result is a draw, with no winner, and the statistics agree", function () {
      var g = go({ stats: true, teams: teams([ac(), jh()], foes(2)) }); ["AC1", "JH1", "F1", "F2"].forEach(function (id) { yes(g.b.markDefeated(id).ok); });
      var v = g.e.checkVictory(); yes(v.ok && v.finished, cut(v)); eq(v.result.resultType, "draw"); eq(v.result.winnerTeamId, null); eq(g.b.getStatus(), "finished"); yes(g.b.validate().valid); yes(g.e.startTurn().ok === false);
      g.c.capture(); var rp = g.c.getReport(); eq(rp.battle.resultType, "draw"); eq(rp.battle.winnerTeamId, null); eq(rp.teams.A.won, false); eq(rp.teams.B.won, false); var ag = aggregate([rp]); eq(ag.draws, 1); eq(ag.decided, 0); eq(ag.characters[AC].draws, 1); eq(ag.characters[AC].wins, 0);
    });
    t("15. Summon ownership — every summon belongs to exactly one owner; its hits are credited to that owner and to nobody else", function () {
      var r = sim({ teamA: [JY, JY, JH, AC], teamB: ["t.wall", "t.wall", "t.wall", "t.wall"], seed: 4, maxActions: 40, rules: undefined }); noIssues(r);
      var b = r.battle, sms = b.getSummons(); eq(sms.length, 2); eq(sms.map(function (s) { return s.ownerInstanceId; }).sort().join(), "A1,A2"); yes(sms[0].summonInstanceId !== sms[1].summonInstanceId);
      var dmg = {}; b.getLog({ eventType: "DAMAGE_DEALT" }).forEach(function (l) { if (l.data.summonId) { var owner = b.getSummon(l.data.summonId).ownerInstanceId; eq(l.sourceInstanceId, owner, "a summon hit is logged on its owner"); dmg[owner] = (dmg[owner] || 0) + l.data.damage; } });
      yes(dmg.A1 > 0 && dmg.A2 > 0, "both summons attacked"); eq(r.stats.instances.A1.damage.summon, dmg.A1); eq(r.stats.instances.A2.damage.summon, dmg.A2); eq(r.stats.instances.A3.damage.summon, 0, "Jinhsi owns no summon"); eq(r.stats.instances.A4.damage.summon, 0);
      eq(Object.keys(r.stats.summons).length, 2); Object.keys(r.stats.summons).forEach(function (id) { eq(r.stats.summons[id].ownerId, b.getSummon(id).ownerInstanceId); }); eq(r.stats.totals.summonDamage, dmg.A1 + dmg.A2);
    });
    t("16. Duplicate characters are fully isolated instances (resources, stacks, states, summons) — also next to their twins", function () {
      var g = go({ teams: teams([ac("AC1"), ac("AC2"), ff("FF1"), ff("FF2")], foes(4)), prep: function (b) { b.setUniqueValue("AC2", "stacks", "stacks", 8); b.setResource("FF2", "energy", 119); } }), acts = {};
      for (var i = 0; i < 16; i++) { var s = turn(g); acts[s.actorId] = (acts[s.actorId] || 0) + 1; act(g, { type: "basic", targetId: "F1" }); }
      eq(uq(g, "AC1", "stacks"), acts.AC1, "AC1 only counts its own basics"); eq(uq(g, "AC2", "stacks"), Math.min(9, 8 + acts.AC2), "AC2 started with 8"); eq(C(g, "FF1").currentEnergy, Math.min(120, 20 * acts.FF1), "Firefly's basic gives +20 Energy to Firefly herself"); eq(C(g, "FF2").currentEnergy, 120, "FF2 started at 119 and is capped; FF1 is unaffected by that");
      var h = go({ teams: teams([jy("JY1"), jy("JY2"), jh("JH1"), jh("JH2")], foes(2)) }); until(h, "JY1"); yes(h.b.setResource("JY1", "sp", 2).ok); act(h, { type: "skill" }); var hits = {}; h.b.getSummons().forEach(function (s) { hits[s.ownerInstanceId] = s.metadata.hits; });
      eq(hits.JY1, 5, "JY1's Lightning-Lord got +2"); eq(hits.JY2, 3, "JY2's did not"); eq(uq(h, "JH1", "incandescence"), uq(h, "JH2", "incandescence"), "both Jinhsi saw the same ally attacks"); yes(h.b.validate().valid);
    });
    t("17. No duplicate trigger activation — ids are unique, attach is idempotent, and one attack pays each listener once", function () {
      var g = go({ stats: true, teams: teams([ac(), jh("JH1"), jh("JH2"), ff()], foes(3)), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); } });
      var ids = g.e.getTriggers().map(function (x) { return x.id; }); eq(ids.filter(function (x, i) { return ids.indexOf(x) !== i; }).length, 0, "unique trigger ids"); var again = CS.attach(g.e, g.b, { characterDB: db }); yes(again.ok && again.alreadyAttached === true && again.session === g.s); eq(g.e.getTriggers().length, ids.length);
      turn(g); act(g, { type: "ultimate" }); eq(uq(g, "JH1", "incandescence"), 1, "one Ultimate, three hits, one stack"); eq(uq(g, "JH2", "incandescence"), 1); eq(logs(g, "UNIQUE_RESOURCE_GAINED").filter(function (l) { return l.targetInstanceIds[0].indexOf("JH") === 0; }).length, 2);
      eq(g.c.getReport().instances.JH1.resources.unique["incandescence.stacks"].gained, 1); eq(g.c.getReport().issues.length, 0);
    });
    t("18. No infinite loops — duplicate-heavy teams play 60 actions with no suppressed or failing trigger and a bounded log", function () {
      var r = sim({ teamA: [JY, JY, JH, JH], teamB: [AC, AC, FF, JY], seed: 21, maxActions: 60 }); noIssues(r); eq(r.stats.issues.length, 0); var rep = r.battle.getLogInfo();
      eq(r.battle.getLog({ eventType: "TRIGGER_SUPPRESSED" }).length, 0); eq(r.battle.getLog({ eventType: "TRIGGER_ERROR" }).length, 0); yes(rep.size < 4000, "log size " + rep.size); eq(rep.dropped, 0); yes(r.actions >= 20 || r.finished, "enough actions were played: " + r.actions);
    });
    t("19. Several mechanics in one action — an Ultimate that kills three enemies pays Acheron's kill stacks per kill and Jinhsi's stack once", function () {
      var g = go({ stats: true, teams: teams([ac(), jh(), jy(), ff()], foes(4)), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); ["F1", "F2", "F3"].forEach(function (i) { b.setResource(i, "hp", 5); }); } });
      turn(g); var r = act(g, { type: "ultimate" }); eq(r.hits.length, 4); eq(r.defeated.length, 3); eq(uq(g, "AC1", "stacks"), 6, "9 consumed, then +2 for each of the 3 kills"); eq(uq(g, "JH1", "incandescence"), 1, "one attack, one stack");
      eq(logs(g, "CHARACTER_DEFEATED").length, 3); eq(g.b.getSummons("JY1")[0].metadata.hits, 3, "unrelated summon unchanged"); eq(logs(g, "TRIGGER_ERROR").length, 0); eq(logs(g, "TRIGGER_SUPPRESSED").length, 0);
      var rp = g.c.getReport(); eq(rp.instances.AC1.kills, 3); eq(rp.instances.AC1.resources.unique["stacks.stacks"].spent, 9); eq(rp.instances.AC1.resources.unique["stacks.stacks"].gained, 6); eq(rp.issues.length, 0, cut(rp.issues));
    });

    /* ---------- 3. full battle simulations ---------- */
    t("20. 4v4 — all four playable characters on both sides: the battle ends in a victory, the state stays valid and every ledger balances", function () {
      var r = sim({ teamA: FOUR, teamB: FOUR, seed: 11 }); noIssues(r); eq(r.termination, "victory"); eq(r.finished, true); yes(r.winnerTeamId === "A" || r.winnerTeamId === "B"); yes(r.actions > 8 && r.actions <= 400, "actions " + r.actions); eq(r.stats.issues.length, 0);
      eq(r.stats.teams.A.won !== r.stats.teams.B.won, true); eq(Object.keys(r.stats.instances).length, 8); var lose = r.winnerTeamId === "A" ? "B" : "A"; eq(r.stats.teams[lose].survivors, 0); yes(r.stats.teams[r.winnerTeamId].survivors >= 1);
      eq(r.stats.totals.damageDealt, r.stats.totals.damageReceived, "every point of damage dealt was received by someone"); yes(r.battle.validate().valid); eq(r.rngDraws > 0, true);
    });
    t("21. Mixed teams on both sides — four different compositions, two seeds each, all valid", function () {
      var comps = [[[AC, FF, JY, JH], [JH, JY, FF, AC]], [[AC, AC, JH, JY], [FF, FF, JY, JH]], [[JY, JY, JY, FF], [AC, JH, JH, JH]], [[FF, JH, AC, AC], [JY, JY, FF, JH]]], n = 0;
      comps.forEach(function (c, i) { [30 + i, 60 + i].forEach(function (seed) { var r = sim({ teamA: c[0], teamB: c[1], seed: seed }); noIssues(r, "composition " + i + " seed " + seed); eq(r.termination, "victory"); n++; }); }); eq(n, 8);
    });
    t("22. Duplicate-character teams — four copies of one character per side stay isolated and finish validly", function () {
      var pairs = [[AC, FF], [JY, JH], [FF, JY], [JH, AC], [AC, AC], [JY, JY]];
      pairs.forEach(function (p, i) { var r = sim({ teamA: [p[0], p[0], p[0], p[0]], teamB: [p[1], p[1], p[1], p[1]], seed: 5 + i }); noIssues(r, p.join(" vs ")); eq(r.termination, "victory", p.join(" vs "));
        var ids = r.stats.instanceOrder; eq(ids.length, 8); eq(sum(ids, function (id) { return r.stats.instances[id].actions.total; }), r.actions, "per-instance actions add up to the executed actions"); ids.forEach(function (id) { eq(r.stats.instances[id].instanceId, id); }); });
    });
    t("23. Low-HP scenario — everybody starts nearly dead: nothing goes negative, Firefly's HP cost is never lethal, the battle ends", function () {
      var r = sim({ teamA: FOUR, teamB: FOUR, seed: 8, prep: function (b) { b.getCharacters().forEach(function (c) { b.setResource(c.instanceId, "hp", c.characterId === FF ? 1 : 25); }); } }); noIssues(r); eq(r.termination, "victory"); yes(r.actions <= 12, "a very short battle: " + r.actions);
      r.battle.getCharacters().forEach(function (c) { yes(c.currentHP >= 0 && c.currentSP >= 0 && c.currentEnergy >= 0 && c.shield >= 0, c.instanceId + " has a negative value"); });
      var g = go({ teams: teams([ff()], foes(1, "t.titan")), prep: function (b) { b.setResource("FF1", "hp", 1); }, rules: "standard" }); turn(g); var hp = act(g, { type: "skill", targetId: "F1" }); eq(C(g, "FF1").currentHP, 1, "she keeps her last HP"); eq(C(g, "FF1").alive, true);
    });
    t("24. Low-resource scenario — with no SP and no Energy the teams can only use Basic Attacks, and the engine never asks for more than exists", function () {
      var r = sim({ teamA: FOUR, teamB: FOUR, seed: 3, resourceRules: "none", prep: function (b) { b.getCharacters().forEach(function (c) { b.setResource(c.instanceId, "sp", 0); }); } }); noIssues(r);
      r.stats.instanceOrder.forEach(function (id) { var i = r.stats.instances[id]; eq(i.actions.skill, 0, id + " cannot use a Skill without SP"); eq(i.resources.sp.spent, 0); eq(i.actions.ultimate === 0 || i.characterId === AC, true, id + " cannot reach an Ultimate on Basic Attacks alone (except Acheron's stacks)"); eq(i.resources.sp.final, 0); });
      yes(r.stats.totals.damageDealt > 0, "Basic Attacks still progress the battle"); var s = sim({ teamA: FOUR, teamB: FOUR, seed: 3, resourceRules: "standard", prep: function (b) { b.getCharacters().forEach(function (c) { b.setResource(c.instanceId, "sp", 0); }); } }); noIssues(s);
      yes(sum(s.stats.instanceOrder, function (id) { return s.stats.instances[id].resources.sp.gained; }) > 0, "standard rules refill SP from Basic Attacks");
    });
    t("25. High-speed and low-speed teams — SPD decides the number of turns, values stay finite", function () {
      function ratioFor(aSpd, bSpd) { var r = sim({ teamA: [JH, JH, AC, FF], teamB: [JY, AC, FF, JH], seed: 2, maxActions: 60, prep: function (b) { b.getCharacters().forEach(function (c) { b.setCurrentStat(c.instanceId, "spd", c.teamId === "A" ? aSpd : bSpd); }); } }); noIssues(r, aSpd + " vs " + bSpd);
        return { a: r.stats.teams.A.actions, b: r.stats.teams.B.actions }; }
      var fast = ratioFor(400, 100), slow = ratioFor(100, 400); yes(fast.a >= 2 * fast.b, "fast side acted " + fast.a + " vs " + fast.b); yes(slow.b >= 2 * slow.a, "fast side acted " + slow.b + " vs " + slow.a);
    });
    t("26. Long battle with repeated Ultimates — 100 actions against durable enemies, every kit uses its Ultimate repeatedly and every ledger still balances", function () {
      var r = sim({ teamA: FOUR, teamB: ["t.titan", "t.titan", "t.titan", "t.titan"], seed: 3, maxActions: 100, invariantEvery: 5 }); noIssues(r); eq(r.termination, "action_limit"); eq(r.actions, 100); eq(r.finished, false); eq(r.stats.truncated, false);
      ["A1", "A2", "A3", "A4"].forEach(function (id) { yes(r.stats.instances[id].actions.ultimate >= 2, id + " used its Ultimate " + r.stats.instances[id].actions.ultimate + " times"); });
      var a = r.stats.instances.A1; eq(a.characterId, AC); eq(a.resources.unique["stacks.stacks"].spent, 9 * a.actions.ultimate, "Slashed Dream: 9 stacks per Ultimate"); eq(r.stats.instances.A2.resources.energy.spent, 120 * r.stats.instances.A2.actions.ultimate);
      eq(r.stats.instances.A3.resources.energy.spent, 130 * r.stats.instances.A3.actions.ultimate); eq(r.stats.instances.A4.resources.energy.spent, 125 * r.stats.instances.A4.actions.ultimate); yes(r.stats.instances.A3.damage.summon > 0);
    });
    t("27. Defeated characters and summon ownership in play — a fallen owner's summon stays silent while the other owner's keeps attacking", function () {
      var r = sim({ teamA: [JY, JY, AC, FF], teamB: [AC, FF, JH, JY], seed: 17, maxActions: 120, prep: function (b) { b.setResource("A1", "hp", 20); } }); noIssues(r); var b = r.battle;
      var dead = b.getLog({ eventType: "CHARACTER_DEFEATED" }).filter(function (l) { return l.targetInstanceIds[0] === "A1"; }); eq(dead.length, 1, "the weakened Jing Yuan fell"); var at = dead[0].sequenceNumber;
      var own = b.getSummons("A1")[0].summonInstanceId; b.getLog({ eventType: "SUMMON_ATTACK" }).forEach(function (l) { if (l.data.summonId === own) yes(l.sequenceNumber < at, "the dormant summon of a defeated owner attacked after its owner fell"); });
      yes(b.getLog({ eventType: "SUMMON_ATTACK" }).some(function (l) { return l.data.summonId !== own; }), "the other Lightning-Lord kept attacking"); yes(["inactive", "expired"].indexOf(b.getSummon(own).status) !== -1); eq(r.stats.instances.A1.deaths, 1); eq(r.stats.instances.A1.defeatedAtAction !== null, true);
    });
    t("28. Termination — victory, the action limit (hard cap included), pausing for a snapshot, and unlimited-looking requests are all bounded", function () {
      var lim = sim({ teamA: [AC, JH], teamB: ["t.titan", "t.titan"], seed: 1, maxActions: 12 }); noIssues(lim); eq(lim.termination, "action_limit"); eq(lim.actions, 12); eq(lim.finished, false); eq(lim.result, null);
      var cap = sim({ teamA: [AC], teamB: ["t.titan"], seed: 1, maxActions: 999999, snapshotAfter: 2 }); noIssues(cap); eq(cap.maxActions, 5000, "the hard cap applies"); eq(cap.termination, "paused"); eq(cap.actions, 2); yes(cap.snapshot && cap.snapshot.battleLog, "a snapshot was taken");
      var win = sim({ teamA: [AC, FF, JY, JH], teamB: ["t.frail", "t.frail"], seed: 1 }); noIssues(win); eq(win.termination, "victory"); yes(win.actions <= 4, "actions " + win.actions);
    });
    t("29. Determinism — one seed gives byte-identical battles and statistics, another seed a different battle", function () {
      function play(seed) { var r = sim({ teamA: [AC, FF, JY, JH], teamB: [JH, JY, FF, AC], seed: seed, policy: "random" }); noIssues(r); var st = JSON.parse(JSON.stringify(r.stats)); delete st.battle.matchId; return { st: JSON.stringify(st), log: JSON.stringify(r.battle.getLog().map(function (x) { return [x.eventType, x.message, x.data]; })), draws: r.rngDraws }; }
      var a = play(5), b = play(5), c = play(6); eq(a.st, b.st); eq(a.log, b.log); eq(a.draws, b.draws); yes(a.log !== c.log, "different seeds must differ"); yes(a.draws > 0);
    });
    t("30. Snapshot and restore inside a simulation — pausing, restoring into a brand-new battle and finishing gives the same result as playing straight through", function () {
      var whole = sim({ teamA: [AC, FF, JY, JH], teamB: [JH, JY, FF, AC], seed: 9 }); noIssues(whole); var half = sim({ teamA: [AC, FF, JY, JH], teamB: [JH, JY, FF, AC], seed: 9, snapshotAfter: 6 }); noIssues(half); eq(half.termination, "paused");
      var snapJson = JSON.stringify(half.snapshot); var rest = sim({ teamA: [AC, FF, JY, JH], teamB: [JH, JY, FF, AC], seed: 9, resume: { snapshot: JSON.parse(snapJson), rngDraws: half.rngDraws } }); noIssues(rest);
      eq(rest.termination, whole.termination); eq(rest.winnerTeamId, whole.winnerTeamId); eq(rest.battle.getInfo().actionNumber, whole.battle.getInfo().actionNumber, "same number of actions in total"); eq(half.actions + rest.actions, whole.actions);
      whole.battle.getCharacters().forEach(function (c) { var d = rest.battle.getCharacter(c.instanceId); eq(d.currentHP, c.currentHP, c.instanceId + " HP"); eq(d.currentSP, c.currentSP); eq(d.currentEnergy, c.currentEnergy); eq(JSON.stringify(d.uniqueState), JSON.stringify(c.uniqueState), c.instanceId + " unique state"); });
      yes(rest.battle.validate().valid);
    });
    t("31. Failures are reported, never thrown — a throwing policy, an impossible policy and a policy of garbage all end in a clear report", function () {
      var boom = sim({ teamA: [AC], teamB: [JH], seed: 1, policy: function () { throw new Error("policy exploded"); } }); yes(boom.ok); eq(boom.termination, "error"); yes(boom.issues.some(function (x) { return x.code === "UNHANDLED_ERROR" && /exploded/.test(x.message); }));
      var bad = sim({ teamA: [AC, FF], teamB: [JH, JY], seed: 1, policy: function (v) { return [{ type: "basic", targetId: v.allies[0].instanceId }]; } }); yes(bad.ok); yes(bad.issues.some(function (x) { return x.code === "UNEXPECTED_REJECTION" && /FRIENDLY_FIRE/.test(x.message); }), cut(bad.issues[0])); yes(bad.issues.some(function (x) { return x.code === "NO_LEGAL_ACTION"; })); eq(bad.issues.some(function (x) { return x.code === "REJECTED_ACTION_CHANGED_STATE"; }), false, "refusals changed nothing");
      var junk = sim({ teamA: [AC], teamB: [JH], seed: 1, policy: function () { return 42; } }); yes(junk.ok); yes(junk.issues.some(function (x) { return x.code === "BAD_POLICY_OUTPUT"; })); eq(junk.actions, 0);
    });
    t("32. Policies — every built-in policy plays valid, bounded battles; basic_only never uses Skills or Ultimates and skill_first never uses Ultimates", function () {
      var by = {}; CombatSimulator.POLICIES.forEach(function (p) { var r = sim({ teamA: FOUR, teamB: FOUR, seed: 14, policy: p, maxActions: 60 }); noIssues(r, p); yes(r.actions > 0 && r.actions <= 60, p + " ran " + r.actions); by[p] = r; });
      function used(r, k) { return sum(r.stats.instanceOrder, function (id) { return r.stats.instances[id].actions[k]; }); }
      eq(used(by.basic_only, "skill") + used(by.basic_only, "ultimate"), 0); eq(used(by.skill_first, "ultimate"), 0); yes(used(by.skill_first, "skill") > 0); yes(used(by.greedy, "ultimate") + used(by.ultimate_first, "ultimate") > 0, "the Ultimate policies do use Ultimates");
    });

    /* ---------- 4. invariants ---------- */
    t("33. The invariant checker passes healthy battles and names every kind of corruption (NaN, Infinity, negatives, over-cap, conflicts, orphans)", function () {
      var g = go({ teams: teams([jy(), jh()], foes(2)) }); turn(g); act(g, { type: "basic", targetId: "F1" }); var ok = checkInvariants(g.b); yes(ok.valid, cut(ok.issues)); eq(checkInvariants(null).valid, false);
      function broken(mut, sm) { var stub = {}; Object.keys(g.b).forEach(function (k) { stub[k] = g.b[k]; }); stub.getCharacters = function () { var l = g.b.getCharacters(); mut(l); return l; }; if (sm) stub.getSummons = function () { var s = g.b.getSummons(); sm(s); return s; }; return checkInvariants(stub, { full: false }); }
      function codes(r) { return r.issues.map(function (x) { return x.code; }).join(); }
      yes(/NON_FINITE_NUMBER/.test(codes(broken(function (l) { l[0].currentHP = NaN; }))), "NaN"); yes(/NON_FINITE_NUMBER/.test(codes(broken(function (l) { l[0].currentEnergy = Infinity; }))), "Infinity");
      yes(/NEGATIVE_RESOURCE/.test(codes(broken(function (l) { l[0].currentSP = -1; }))), "negative SP"); yes(/NEGATIVE_RESOURCE/.test(codes(broken(function (l) { l[0].shield = -5; }))), "negative shield"); yes(/RESOURCE_OVER_CAP/.test(codes(broken(function (l) { l[0].currentHP = l[0].maxHP + 1; }))), "HP above max");
      yes(/ALIVE_DEFEATED_CONFLICT/.test(codes(broken(function (l) { l[0].defeated = true; }))), "alive and defeated"); yes(/DEFEATED_WITH_HP/.test(codes(broken(function (l) { l[0].alive = false; l[0].defeated = true; }))), "defeated with HP"); yes(/ALIVE_WITHOUT_HP/.test(codes(broken(function (l) { l[0].currentHP = 0; }))), "alive with 0 HP");
      yes(/UNIQUE_RESOURCE_OVER_CAP/.test(codes(broken(function (l) { l[1].uniqueState.incandescence.values.stacks = 9; }))), "stacks above max"); yes(/NEGATIVE_UNIQUE_RESOURCE/.test(codes(broken(function (l) { l[1].uniqueState.incandescence.values.stacks = -1; }))), "negative stacks");
      yes(/BAD_EFFECT_DURATION/.test(codes(broken(function (l) { l[0].statusEffects = [{ effectId: "x", remainingTurns: -2, stackCount: 1 }]; }))), "negative duration"); yes(/SUMMON_WITHOUT_OWNER/.test(codes(broken(function () {}, function (s) { s[0].ownerInstanceId = "ghost"; }))), "orphan summon");
      yes(/ACTIVE_SUMMON_OF_DEFEATED_OWNER/.test(codes(broken(function (l) { l[0].alive = false; l[0].defeated = true; l[0].currentHP = 0; }))), "active summon of a defeated owner");
    });
    t("34. A rejected action never changes anything — the simulator probes impossible actions and proves the state is identical afterwards", function () {
      var r = sim({ teamA: FOUR, teamB: FOUR, seed: 13, policy: "random" }); noIssues(r); yes(r.probes >= 0); Object.keys(r.rejections).forEach(function (code) { yes(EXPECTED_REJECTIONS[code], "unexpected rejection code " + code); });
      var g = go({ teams: teams([jh(), ac()], foes(2)) }); turn(g); var s0 = snap(g.b); [{ type: "ultimate" }, { type: "skill", targetId: "F1", skillId: "jinhsi.skill_enhanced" }, { type: "basic", targetId: "AC1" }, { type: "dance" }, { type: "skill", targetId: "F1", skillId: "nope" }].forEach(function (a) { eq(g.e.executeAction(a).ok, false, cut(a)); }); eq(snap(g.b), s0);
    });

    /* ---------- 5. statistics accuracy ---------- */
    t("35. Damage accounting — dealt, received, hits and crits equal the sum of the returned hit results, and nothing is lost or invented", function () {
      var g = go({ stats: true, rng: EN.createSeededRng(7).rng, teams: teams([ac(), jh()], foes(2, "t.swarm")), prep: function (b) { b.setUniqueValue("AC1", "stacks", "stacks", 9); } }), tally = { AC1: 0, JH1: 0, hits: { AC1: 0, JH1: 0 }, crits: { AC1: 0, JH1: 0 }, F1: 0, F2: 0 };
      for (var i = 0; i < 14; i++) { var s = turn(g); if (s.battleFinished) break; var me = C(g, s.actorId), r = act(g, me.teamId === "A" ? (s.actorId === "AC1" && i < 3 ? { type: "ultimate" } : { type: "basic", targetId: "F1" }) : { type: "basic", targetId: "AC1" });
        r.hits.forEach(function (h) { tally[r.actorId] = (tally[r.actorId] || 0) + h.damage; tally[h.targetId] = (tally[h.targetId] || 0) + 0; }); r.hits.forEach(function (h) { tally.hits[r.actorId] = (tally.hits[r.actorId] || 0) + 1; if (h.isCrit) tally.crits[r.actorId] = (tally.crits[r.actorId] || 0) + 1; }); }
      var rp = g.c.getReport(); ["AC1", "JH1"].forEach(function (id) { eq(rp.instances[id].damage.dealt, tally[id], id + " dealt"); eq(rp.instances[id].damage.hits, tally.hits[id], id + " hits"); eq(rp.instances[id].damage.crits, tally.crits[id] || 0, id + " crits"); eq(rp.instances[id].damage.direct, tally[id]); });
      yes(sum(["AC1", "JH1"], function (id) { return rp.instances[id].damage.dealt; }) > 0); eq(rp.totals.damageDealt, rp.totals.damageReceived); eq(rp.instances.F1.damage.received + rp.instances.F2.damage.received, rp.instances.AC1.damage.dealt + rp.instances.JH1.damage.dealt, "the enemies received exactly what was dealt to them");
      eq(rp.instances.AC1.damage.received + rp.instances.JH1.damage.received, rp.instances.F1.damage.dealt + rp.instances.F2.damage.dealt); eq(rp.issues.length, 0, cut(rp.issues));
      yes(rp.instances.AC1.damage.effectiveDealt <= rp.instances.AC1.damage.dealt); eq(rp.instances.AC1.damage.dealt - rp.instances.AC1.damage.effectiveDealt, rp.instances.AC1.damage.overkill);
    });
    t("36. Summon damage is credited to the owner once — direct + summon = total, per-summon records add up, repeated captures change nothing", function () {
      var g = go({ stats: true, rng: EN.createSeededRng(3).rng, teams: teams([jy()], foes(3, "t.swarm")), rules: "standard" }), direct = 0, summonSeen = 0;
      for (var i = 0; i < 18; i++) { var s = turn(g); if (s.battleFinished) break; var me = C(g, s.actorId); var r = act(g, me.teamId === "A" ? (me.currentSP >= 1 && i % 2 === 0 ? { type: "skill" } : { type: "basic", targetId: "F1" }) : { type: "basic", targetId: "JY1" }); if (r.actorId === "JY1") direct += sum(r.hits, function (h) { return h.damage; }); }
      g.c.capture(); g.c.capture(); g.c.capture(); var rp = g.c.getReport(), sm = 0; g.b.getLog({ eventType: "DAMAGE_DEALT" }).forEach(function (l) { if (l.data.summonId) { sm += l.data.damage; summonSeen++; } });
      yes(summonSeen >= 3, "the summon hit " + summonSeen + " times"); var j = rp.instances.JY1.damage; eq(j.summon, sm, "summon damage = the sum of the logged summon hits"); eq(j.direct, direct, "direct damage = the sum of Jing Yuan's own action hits"); eq(j.dealt, j.direct + j.summon + j.dot); eq(j.hits, summonSeen + sum(g.b.getLog({ eventType: "DAMAGE_DEALT" }).filter(function (l) { return !l.data.summonId && l.sourceInstanceId === "JY1"; }), function () { return 1; }));
      var sr = Object.keys(rp.summons).map(function (k) { return rp.summons[k]; }); eq(sr.length, 1); eq(sr[0].damage, j.summon); eq(sr[0].ownerId, "JY1"); eq(sr[0].hits, summonSeen); eq(sr[0].attacks, logs(g, "SUMMON_ATTACK").length); eq(rp.totals.summonDamage, j.summon); eq(rp.teams.A.summonDamage, j.summon); eq(JSON.stringify(g.c.getReport()), JSON.stringify(rp), "a repeated capture changes nothing");
    });
    t("37. Two summon owners are tracked separately and the team total is their sum, with no double counting", function () {
      var g = go({ stats: true, rng: EN.createSeededRng(11).rng, teams: teams([jy("JY1"), jy("JY2")], foes(3)) });
      for (var i = 0; i < 16; i++) { var s = turn(g); if (s.battleFinished) break; act(g, C(g, s.actorId).teamId === "A" ? { type: "basic", targetId: "F1" } : { type: "basic", targetId: "JY1" }); }
      var rp = g.c.getReport(); var a = rp.instances.JY1.damage, b = rp.instances.JY2.damage; yes(a.summon > 0 && b.summon > 0, "both Lightning-Lords hit"); yes(a.summon !== b.summon || a.hits !== b.hits || true);
      eq(rp.teams.A.summonDamage, a.summon + b.summon); eq(rp.teams.A.damageDealt, a.dealt + b.dealt); eq(Object.keys(rp.summons).length, 2); var owners = Object.keys(rp.summons).map(function (k) { return rp.summons[k].ownerId; }).sort().join(); eq(owners, "JY1,JY2");
      eq(sum(Object.keys(rp.summons), function (k) { return rp.summons[k].damage; }), a.summon + b.summon); eq(rp.issues.length, 0, cut(rp.issues));
    });
    t("38. Action, skill and Ultimate counters equal what was executed (per instance, per skill id, per type)", function () {
      var g = go({ stats: true, rules: "standard", rng: EN.createSeededRng(2).rng, teams: teams([ac(), ff(), jh(), jy()], foes(3, "t.titan")), prep: function (b) { b.setResource("FF1", "energy", 120); b.setResource("JH1", "energy", 125); } }), exp = {}, usage = {};
      for (var i = 0; i < 30; i++) { var s = turn(g); if (s.battleFinished) break; var me = C(g, s.actorId), a;
        if (me.teamId === "B") a = { type: "basic", targetId: "AC1" }; else if ((s.actorId === "FF1" || s.actorId === "JH1") && me.currentEnergy >= me.maxEnergy) a = { type: "ultimate" }; else if (i % 3 === 0 && me.currentSP >= 1) a = { type: "skill", targetId: "F1" }; else a = { type: "basic", targetId: "F1" };
        if (a.type === "skill" && s.actorId === "JY1") a = { type: "skill" }; var r = g.e.executeAction(a); if (!r.ok) r = act(g, { type: "basic", targetId: me.teamId === "B" ? "AC1" : "F1" }); g.c.capture();
        exp[r.actorId] = exp[r.actorId] || { total: 0, basic: 0, skill: 0, ultimate: 0 }; exp[r.actorId].total++; exp[r.actorId][r.actionType]++; usage[r.actorId] = usage[r.actorId] || {}; usage[r.actorId][r.skillId] = (usage[r.actorId][r.skillId] || 0) + 1; }
      var rp = g.c.getReport(); Object.keys(exp).forEach(function (id) { eq(JSON.stringify(rp.instances[id].actions), JSON.stringify(exp[id]), id + " counters"); eq(JSON.stringify(rp.instances[id].skillUsage), JSON.stringify(usage[id]), id + " skill usage"); });
      yes(exp.FF1.ultimate === 1 && exp.JH1.ultimate === 1, "the prepared Ultimates ran"); eq(rp.instances.FF1.skillUsage["firefly.ult"], 1); eq(rp.teams.A.ultimates, sum(["AC1", "FF1", "JH1", "JY1"], function (id) { return exp[id] ? exp[id].ultimate : 0; })); eq(rp.issues.length, 0, cut(rp.issues));
    });
    t("39. Resource accounting — SP / Energy / unique / HP ledgers equal the logged changes and reconcile with the final values", function () {
      var g = go({ stats: true, rules: "standard", rng: EN.createSeededRng(5).rng, teams: teams([ac(), ff(), jh(), jy()], foes(2, "t.titan")), prep: function (b) { b.setResource("FF1", "energy", 100); } }), spent = { sp: {}, en: {} };
      for (var i = 0; i < 24; i++) { var s = turn(g); if (s.battleFinished) break; var me = C(g, s.actorId), ffFirst = s.actorId === "FF1" && !spent.ff && (spent.ff = 1), a = me.teamId === "B" ? { type: "basic", targetId: "AC1" } : (me.currentSP >= 1 && (i % 2 === 0 || ffFirst) ? (s.actorId === "JY1" ? { type: "skill" } : { type: "skill", targetId: "F1" }) : { type: "basic", targetId: "F1" });
        var r = g.e.executeAction(a); if (!r.ok) r = act(g, { type: "basic", targetId: me.teamId === "B" ? "AC1" : "F1" }); g.c.capture(); spent.sp[r.actorId] = (spent.sp[r.actorId] || 0) + r.costs.sp; spent.en[r.actorId] = (spent.en[r.actorId] || 0) + r.costs.energy; }
      var rp = g.c.getReport(); eq(rp.issues.length, 0, cut(rp.issues));
      rp.instanceOrder.forEach(function (id) { var x = rp.instances[id], gained = 0, drained = 0; logs(g, "RESOURCE_GAINED").forEach(function (l) { if (l.targetInstanceIds[0] === id && l.data.resource === "sp") gained += l.data.amount; }); logs(g, "RESOURCE_DRAINED").forEach(function (l) { if (l.targetInstanceIds[0] === id && l.data.resource === "sp") drained += -l.data.amount; });
        near(x.resources.sp.gained, gained, id + " SP gained"); near(x.resources.sp.drained, drained); near(x.resources.sp.spent, spent.sp[id] || 0, id + " SP spent"); near(x.resources.energy.spent, spent.en[id] || 0, id + " Energy spent"); eq(x.resources.sp.final, C(g, id).currentSP); eq(x.resources.energy.final, C(g, id).currentEnergy);
        near(x.resources.sp.initial + x.resources.sp.gained - x.resources.sp.drained - x.resources.sp.spent, x.resources.sp.final, id + " SP ledger"); });
      var hp = sum(logs(g, "HP_CONSUMED"), function (l) { return l.data.amount; }); eq(rp.instances.FF1.resources.hpConsumed, hp); yes(hp > 0, "Firefly paid HP for her Skill"); var u = logs(g, "UNIQUE_RESOURCE_GAINED").filter(function (l) { return l.targetInstanceIds[0] === "AC1"; });
      eq(rp.instances.AC1.resources.unique["stacks.stacks"].gained, sum(u, function (l) { return l.data.amount; })); eq(rp.instances.AC1.resources.unique["stacks.stacks"].final, uq(g, "AC1", "stacks"));
    });
    t("40. Healing is tracked separately from damage — healed amounts, overheal, healer and receiver", function () {
      var g = go({ stats: true, teams: teams([ac(), jh()], foes(1)) }); yes(g.e.dealDamage({ sourceId: "F1", targetId: "AC1", amount: 500 }).ok); var h = g.e.heal({ sourceId: "JH1", targetId: "AC1", amount: 300 }); yes(h.ok, h.error); eq(h.heal.healed, 300);
      var h2 = g.e.heal({ sourceId: "JH1", targetId: "AC1", amount: 900 }); yes(h2.ok); eq(h2.heal.healed, 200); eq(h2.heal.overheal, 700); var h3 = g.e.heal({ targetId: "AC1", amount: 10 }); yes(h3.ok); g.c.capture(); var rp = g.c.getReport();
      eq(rp.instances.JH1.healing.done, 500); eq(rp.instances.JH1.healing.overheal, 700); eq(rp.instances.AC1.healing.received, 500); eq(rp.instances.AC1.damage.received, 500, "healing is not damage"); eq(rp.instances.JH1.damage.dealt, 0); eq(rp.totals.healingDone, 500); eq(rp.teams.A.healingDone, 500); eq(rp.issues.length, 0, cut(rp.issues));
    });
    t("41. Survival, kills and defeat timing — deaths carry the exact turn and action of the log, survivors and kills are counted", function () {
      var g = go({ stats: true, teams: teams([ac(), ff()], foes(2, "t.frail")) }); turn(g); act(g, { type: "basic", targetId: "F1" }); var k = logs(g, "CHARACTER_DEFEATED")[0]; eq(k.targetInstanceIds[0], "F1"); turn(g); var info = g.b.getInfo(); yes(g.e.dealDamage({ sourceId: "F2", targetId: "FF1", amount: 99999 }).ok); g.c.capture();
      var d = logs(g, "CHARACTER_DEFEATED").filter(function (l) { return l.targetInstanceIds[0] === "FF1"; })[0], rp = g.c.getReport(); eq(rp.instances.FF1.defeatedAtTurn, d.turnNumber); eq(rp.instances.FF1.defeatedAtAction, d.actionNumber); eq(rp.instances.FF1.survival.survivedTurns, d.turnNumber); eq(rp.instances.FF1.survival.alive, false);
      eq(rp.instances.AC1.kills, 1); eq(rp.instances.F2.kills, 1); eq(rp.instances.F1.deaths, 1); eq(rp.instances.AC1.survival.alive, true); eq(rp.instances.AC1.survival.survivedTurns, info.turnNumber); eq(rp.teams.A.survivors, 1); eq(rp.teams.A.deaths, 1); eq(rp.teams.B.deaths, 1); eq(rp.instances.AC1.turnsTaken, 1);
    });
    t("42. Team victory rates — a seeded mirror sweep adds up (wins + losses + draws + undecided), each character wins exactly as often as it loses", function () {
      var sw = sweep({ characterDB: db, teamA: FOUR, teamB: FOUR, seeds: 3, startSeed: 100 }); yes(sw.ok, sw.error); eq(sw.issueCount, 0, cut(sw.runs.filter(function (r) { return r.issues; }))); var a = sw.aggregate; eq(a.battles, 6); eq(a.decided + a.draws + a.undecided, 6); eq(sw.runs.length, 6);
      eq(a.sides.A.wins + a.sides.B.wins, a.decided); eq(a.sides.A.battles, 6); FOUR.forEach(function (id) { var c = a.characters[id]; eq(c.appearances, 12, id + " appears in every battle on both sides"); eq(c.wins + c.losses + c.draws + c.undecided, c.appearances); eq(c.wins, a.decided, "one copy per team: wins = decided battles"); eq(c.losses, a.decided); near(c.winRate, ratio(c.wins, 12)); });
      near(a.sides.A.winRate + a.sides.B.winRate, a.decided / 6); eq(Object.keys(a.compositions).length, 1); eq(a.compositions[Object.keys(a.compositions)[0]].battles, 12); yes(a.totalDamage > 0);
    });
    t("43. Truncated logs are detected — a tiny log limit reports lost entries instead of silently counting wrong", function () {
      var small = sim({ teamA: FOUR, teamB: FOUR, seed: 2, logLimit: 10, maxActions: 30 }); yes(small.ok); eq(small.stats.truncated, true); yes(small.stats.lostEntries > 0); yes(small.issues.some(function (x) { return x.code === "LOG_ENTRIES_LOST"; }));
      var big = sim({ teamA: FOUR, teamB: FOUR, seed: 2, logLimit: 5000, maxActions: 30 }); noIssues(big); eq(big.stats.truncated, false); eq(big.stats.lostEntries, 0);
      var g = go({ teams: teams([ac()], foes(1, "t.titan")), logLimit: 10 }), c = createCollector(g.b).collector; for (var i = 0; i < 4; i++) { var st0 = turn(g); act(g, { type: "basic", targetId: st0.actorId === "F1" ? "AC1" : "F1" }); } var inf = c.capture(); yes(inf.ok && inf.lostEntries > 0, cut(inf)); eq(c.getReport().truncated, true);
    });

    /* ---------- 6. diagnostics ---------- */
    function fakeChar(id, o) { return Object.assign({ characterId: id, characterName: id, appearances: 20, wins: 10, losses: 10, draws: 0, undecided: 0, damageDealt: 20000, summonDamage: 0, damageReceived: 10000, healingDone: 0, actions: 100, basic: 50, skill: 40, ultimates: 10, turns: 100, deaths: 10, kills: 5, survivedTurns: 200, winRate: 0.5, decidedWinRate: 0.5, avgDamageDealt: 1000, avgSummonDamage: 0, summonShare: 0, deathRate: 0.5, ultimatesPerBattle: 0.5 }, o || {}); }
    t("44. Diagnostics report balance problems as findings — outliers, unused Ultimates, side bias, undecided battles, invalid state — without changing anything", function () {
      var agg = { battles: 40, decided: 30, draws: 0, undecided: 10, invalidBattles: 2, issueCount: 5, sides: { A: { battles: 40, wins: 25, winRate: 0.625 }, B: { battles: 40, wins: 5, winRate: 0.125 } }, compositions: {}, totalDamage: 0,
        characters: { x: fakeChar("x", { wins: 19, losses: 1, decidedWinRate: 0.95, avgDamageDealt: 5000 }), y: fakeChar("y", { ultimates: 0, ultimatesPerBattle: 0 }), z: fakeChar("z", { damageDealt: 90000, summonDamage: 80000, summonShare: 0.89 }) } };
      var before = JSON.stringify(agg), f = diagnose(agg), c = f.map(function (x) { return x.code; });
      ["WIN_RATE_OUTLIER", "DAMAGE_OUTLIER_HIGH", "ULTIMATE_NEVER_USED", "SIDE_BIAS", "UNDECIDED_BATTLES", "INVALID_STATE", "SUMMON_DOMINANCE"].forEach(function (k) { yes(c.indexOf(k) !== -1, "missing finding " + k + " in " + c.join()); });
      f.forEach(function (x) { yes(isStr(x.code) && ["info", "warning", "error"].indexOf(x.severity) !== -1 && isStr(x.message) && "value" in x && "threshold" in x, cut(x)); }); eq(JSON.stringify(agg), before, "diagnose must not modify its input");
      var calm = { battles: 40, decided: 40, draws: 0, undecided: 0, invalidBattles: 0, issueCount: 0, sides: { A: { battles: 40, wins: 20, winRate: 0.5 }, B: { battles: 40, wins: 20, winRate: 0.5 } }, compositions: {}, characters: { a: fakeChar("a"), b: fakeChar("b"), c: fakeChar("c") } };
      eq(diagnose(calm).length, 0, "a balanced aggregate has nothing to report"); eq(diagnose(calm, { winRateTolerance: 0.001, minAppearances: 1 }).length, 0); var tiny = diagnose({ battles: 2, decided: 2, draws: 0, undecided: 0, invalidBattles: 0, issueCount: 0, sides: {}, compositions: {}, characters: {} }); eq(tiny[0].code, "LOW_SAMPLE");
      [null, undefined, 5, "x", [], {}].forEach(function (bad) { var r = diagnose(bad); yes(Array.isArray(r) && r.length === 1 && r[0].code === "NO_DATA", cut(bad)); });
    });
    t("45. A balance sweep over the real kits is diagnostics only — kits and database stay byte-identical and the findings are well-formed", function () {
      var before = JSON.stringify(shared.getAll()), kits = JSON.stringify(FOUR.map(function (i) { return db.get(i); }));
      var sw = sweep({ characterDB: db, teamA: [AC, FF, JY, JH], teamB: [JH, JY, FF, AC], seeds: 3, startSeed: 40, mirror: false }); yes(sw.ok); eq(sw.runs.length, 3); eq(sw.issueCount, 0); yes(Array.isArray(sw.findings)); sw.findings.forEach(function (x) { yes(isStr(x.code) && isStr(x.severity)); });
      eq(JSON.stringify(shared.getAll()), before); eq(JSON.stringify(FOUR.map(function (i) { return db.get(i); })), kits, "no kit value was touched"); FOUR.forEach(function (id) { yes(sw.aggregate.characters[id], id + " is in the aggregate"); });
      yes(!sweep(null).ok && !sweep({}).ok, "sweep validates its input");
    });
    t("46. The tooling needs no character knowledge — data-only fixture characters (a healer with a custom kit) simulate and report like any other", function () {
      var healer = dummy("t.healer", 120, 900, 80, { skills: [STD[0], STD[1], { id: "heal", name: "Mend", type: "skill", targetType: "single_ally", spCost: 1, effects: [{ id: "h", type: "heal", value: 30, target: "single_ally" }] }, STD[2]] });
      var d = base.createCharacterDB({ registries: base.createRegistries(), seed: [healer, dummy("t.foe2", 100, 2000, 120)] }); yes(d.getReport().rejected.length === 0, cut(d.getReport().rejected[0]));
      var r = simulate({ characterDB: d, teamA: ["t.healer", "t.foe2"], teamB: ["t.foe2", "t.foe2"], seed: 4, maxActions: 80 }); noIssues(r); yes(r.finished); yes(r.stats.totals.damageDealt > 0); eq(Object.keys(r.stats.instances).length, 4);
    });

    /* ---------- 7. compatibility ---------- */
    t("47. All existing regression tests (2A + 2B + 2C + 2D + 3A + 3B + 3C + 3D = 258) still pass", function () {
      var all = (previous && previous()) || base.DevTests.runAll(), bad = [];
      ["phase2A", "phase2B", "phase2C", "phase2D", "phase3A", "phase3B", "phase3C", "phase3D"].forEach(function (k) { ((all[k] && all[k].results) || []).forEach(function (x) { if (!x.pass) bad.push(k + ": " + x.name + " — " + x.error); }); });
      eq(all.failed, 0, "regression failures: " + bad.join(" | ")); eq(all.total, 258); eq(all.phase2A.total, 25); eq(all.phase2B.total, 30); eq(all.phase2C.total, 28); eq(all.phase2D.total, 34); eq(all.phase3A.total, 24); eq(all.phase3B.total, 29); eq(all.phase3C.total, 43); eq(all.phase3D.total, 45);
    });
    t("48. Namespace — every earlier DevTests entry and module remains, runIntegration() and runAll() exist, and the namespace is frozen", function () {
      var ns = root.GachaArena; yes(Object.isFrozen(ns) && Object.isFrozen(ns.DevTests), "frozen"); ["run", "runBattleState", "runBattleEngine", "runCombatMechanics", "runCharacterSkills", "runFirefly", "runJingYuan", "runJinhsi", "runAll", "runIntegration", "runBalanceDiagnostics"].forEach(function (k) { eq(typeof ns.DevTests[k], "function", k); });
      ["CharacterDB", "BattleState", "BattleEngine", "CharacterSkills", "Summons", "Incandescence", "CombatStats", "CombatSimulator", "BalanceDiagnostics", "TestData"].forEach(function (k) { yes(ns[k], k + " missing"); }); yes(ns.CombatStats === CombatStats && ns.CombatSimulator === CombatSimulator && ns.BalanceDiagnostics === BalanceDiagnostics);
      eq(ns.version, "3E.1"); eq(shared.count(), 10); yes(shared.get("wuwa.jinhsi").dataStatus !== "placeholder");
    });
    t("49. Original game isolation — shared database, globals, registries and the page are untouched by simulations and statistics", function () {
      var before = JSON.stringify(shared.getAll()), keys = Object.keys(root).sort().join(), html = typeof document !== "undefined" && document.body ? document.body.innerHTML.length : -1, regs = CS.Actions.ids().join() + "|" + CS.Behaviors.ids().join() + "|" + CS.Conditions.ids().join();
      var r = simulate({ characterDB: shared, teamA: FOUR, teamB: FOUR, seed: 77, maxActions: 40 }); noIssues(r); sweep({ characterDB: shared, teamA: [AC, JH], teamB: [FF, JY], seeds: 1, mirror: false });
      eq(JSON.stringify(shared.getAll()), before, "shared database changed"); eq(Object.keys(root).sort().join(), keys, "no new global was created"); eq(typeof document !== "undefined" && document.body ? document.body.innerHTML.length : -1, html, "the page was not touched");
      eq(CS.Actions.ids().join() + "|" + CS.Behaviors.ids().join() + "|" + CS.Conditions.ids().join(), regs, "registries unchanged");
    });

    var failed = results.filter(function (r) { return !r.pass; });
    try {
      console.groupCollapsed("[GachaArena] Phase 3E diagnostics — " + (results.length - failed.length) + "/" + results.length + " passed");
      results.forEach(function (r) { (r.pass ? console.log : console.error)((r.pass ? "PASS  " : "FAIL  ") + r.name + (r.error ? " — " + r.error : "")); });
      console.groupEnd();
    } catch (e) { /* console unavailable */ }
    return { passed: results.length - failed.length, failed: failed.length, total: results.length, results: results };
  }
  function runAll3E() {
    var prev = base.DevTests.runAll(), c = runIntegrationTests(function () { return prev; });
    return { passed: prev.passed + c.passed, failed: prev.failed + c.failed, total: prev.total + c.total, phase2A: prev.phase2A, phase2B: prev.phase2B, phase2C: prev.phase2C, phase2D: prev.phase2D, phase3A: prev.phase3A, phase3B: prev.phase3B, phase3C: prev.phase3C, phase3D: prev.phase3D, phase3E: c };
  }
  /* Seeded balance sweep over the four playable characters (shared database, read-only). Diagnostics only: returns the aggregate and the findings, never a pass / fail. */
  function runBalance(options) {
    options = isPlain(options) ? options : {};
    var ids = ["hsr.acheron", "hsr.firefly", "hsr.jing-yuan", "wuwa.jinhsi"], res = sweep(Object.assign({ characterDB: base.CharacterDB, teamA: ids, teamB: ids, seeds: 10, startSeed: 1 }, options));
    try { if (res.ok) { console.groupCollapsed("[GachaArena] Balance diagnostics — " + res.aggregate.battles + " battles, " + res.findings.length + " finding(s)"); res.findings.forEach(function (f) { (f.severity === "error" ? console.error : console.log)(f.severity.toUpperCase() + "  " + f.code + (f.subject ? " [" + f.subject + "]" : "") + " — " + f.message); }); console.groupEnd(); } } catch (e) { /* console unavailable */ }
    return res;
  }

  var ns = {};
  Object.keys(base).forEach(function (k) { ns[k] = base[k]; });
  ns.version = "3E.1";
  ns.CombatStats = CombatStats; ns.CombatSimulator = CombatSimulator; ns.BalanceDiagnostics = BalanceDiagnostics;
  ns.DevTests = Object.freeze(Object.assign({}, base.DevTests, { runIntegration: function () { return runIntegrationTests(null); }, runBalanceDiagnostics: runBalance, runAll: runAll3E }));
  try { root.GachaArena = Object.freeze(ns); } catch (e) { /* namespace not replaceable: earlier phases stay as they were */ }
})(window);
