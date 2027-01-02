/**
 * Helldivers 2 — 2D 洗地與控場 Monte Carlo 模擬核心（純 JS 雙棲引擎）
 * 支援瀏覽器（window.HD2WaveSim）與 Node.js（module.exports）。
 * 復用 HD2Calc（穿甲／耐久／距離衰減／本體有效血池），讀取 data/sim_params.json。
 * 不依賴 DOM，不直接修改模式 1／2／3／4 既有資料與評分。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const calc = require('./calculator.js');
    module.exports = factory(calc);
  } else {
    root.HD2WaveSim = factory(root.HD2Calc);
  }
})(typeof self !== 'undefined' ? self : this, function (HD2Calc) {
  'use strict';

  const EPS = 1e-9;

  // W.A.S.P. / Spear can only lock onto Medium+ targets
  const LOCK_MEDIUM_PLUS_IDS = new Set([
    'sta_x3_w_a_s_p_launcher_m1',
    'sta_x3_w_a_s_p_launcher_m2',
    'faf_14_spear'
  ]);

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function dist2D(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  function angleDiffDeg(a, b) {
    return ((b - a + 540) % 360) - 180;
  }

  function sampleDisk(rng, maxR) {
    const r = Math.sqrt(rng()) * maxR;
    const theta = rng() * Math.PI * 2;
    return { x: Math.cos(theta) * r, y: Math.sin(theta) * r };
  }

  function getEnemyMap(enemiesData) {
    const map = Object.create(null);
    const list = (enemiesData && enemiesData.enemies) || [];
    for (let i = 0; i < list.length; i++) map[list[i].id] = list[i];
    return map;
  }

  function buildEnemyInfo(enemyId, enemyMap, simParams) {
    const raw = enemyMap[enemyId];
    const p = simParams.enemies[enemyId] || {};
    const mainMaxHp = raw ? HD2Calc.getEffectivePartHp({ is_main_pool: true }, raw) : 300;
    const mainAv = raw ? (raw.main_av || 0) : 0;
    let weakAv = mainAv;
    if (raw && Array.isArray(raw.parts)) {
      for (let i = 0; i < raw.parts.length; i++) {
        const pt = raw.parts[i];
        if (!pt.is_main_pool && pt.id === 'head' && typeof pt.av === 'number' && pt.av < weakAv) {
          weakAv = pt.av;
        }
      }
    }
    const tier = p.tier || 'light';
    const threat = (simParams.scoring.threat_weights[tier] !== undefined)
      ? simParams.scoring.threat_weights[tier]
      : 1;
    return {
      id: enemyId,
      tier,
      threat,
      role: p.role || 'melee',
      moveSpeedMs: p.move_speed_ms || 3.2,
      hitRadiusM: p.hit_radius_m || 0.75,
      preferredRangeM: p.preferred_range_m || 0,
      ignoreGroundFire: Boolean(p.ignore_ground_fire),
      shieldMaxHp: p.shield_hp || 0,
      staggerReq: p.stagger_req !== undefined ? p.stagger_req : 20,
      fireMult: p.fire_mult !== undefined ? p.fire_mult : 1.0,
      arcMult: p.arc_mult !== undefined ? p.arc_mult : 1.0,
      immuneStunEms: Boolean(p.immune_stun_ems),
      immuneGasConfusion: Boolean(p.immune_gas_confusion),
      stunDurationMult: p.stun_duration_mult !== undefined ? p.stun_duration_mult : 1.0,
      mainMaxHp: mainMaxHp > 0 ? mainMaxHp : 200,
      mainAv,
      weakAv,
      mainDurability: raw ? (raw.main_durability || 0) : 0,
      mainExdr: raw ? (raw.main_exdr || 0) : 0
    };
  }

  function spawnWave(faction, scenarioCfg, simParams, enemyMap, rng) {
    const waveDef = simParams.waves[faction] || [];
    const pool = [];
    for (let i = 0; i < waveDef.length; i++) {
      const entry = waveDef[i];
      const info = buildEnemyInfo(entry.enemy_id, enemyMap, simParams);
      for (let c = 0; c < entry.count; c++) pool.push(info);
    }

    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }

    const batches = simParams.timing.spawn_batches || [{ t_s: 0, ratio: 1.0 }];
    const counts = [];
    let assigned = 0;
    for (let b = 0; b < batches.length; b++) {
      const n = (b === batches.length - 1)
        ? (pool.length - assigned)
        : Math.round(pool.length * batches[b].ratio);
      counts.push(Math.max(0, n));
      assigned += Math.max(0, n);
    }

    const clusterAngles = [];
    if (scenarioCfg.type === 'surround') {
      const k = scenarioCfg.cluster_count || 4;
      const offset = rng() * 360;
      for (let i = 0; i < k; i++) {
        clusterAngles.push(offset + (360 / k) * i + (rng() - 0.5) * 20);
      }
    }

    const enemies = [];
    let idx = 0;
    for (let b = 0; b < batches.length; b++) {
      const tSpawn = batches[b].t_s;
      for (let m = 0; m < counts[b] && idx < pool.length; m++, idx++) {
        const info = pool[idx];
        let x = 0;
        let y = 0;
        if (scenarioCfg.type === 'corridor') {
          x = (rng() * 2 - 1) * (scenarioCfg.spawn_x_half || 16);
          y = scenarioCfg.spawn_y_min + rng() * (scenarioCfg.spawn_y_max - scenarioCfg.spawn_y_min);
        } else {
          const baseAng = clusterAngles[Math.floor(rng() * clusterAngles.length)] || 0;
          const ang = (baseAng + (rng() - 0.5) * (scenarioCfg.cluster_spread_deg || 48)) * Math.PI / 180;
          const r = scenarioCfg.spawn_r_min + rng() * (scenarioCfg.spawn_r_max - scenarioCfg.spawn_r_min);
          x = Math.cos(ang) * r;
          y = Math.sin(ang) * r;
        }
        enemies.push({
          uid: idx,
          info,
          spawnT: tSpawn,
          active: tSpawn <= EPS,
          alive: true,
          x,
          y,
          hp: info.mainMaxHp,
          shieldHp: info.shieldMaxHp,
          statuses: Object.create(null),
          staggerTimer: 0,
          everControlled: false,
          breached: false
        });
      }
    }
    return enemies;
  }

  function applyDirectDamage(enemy, stdDmg, durDmg, ap, opts) {
    if (!enemy.alive || (stdDmg <= 0 && durDmg <= 0)) return 0;
    const isExplosion = Boolean(opts && opts.isExplosion);
    const isArc = Boolean(opts && opts.isArc);
    const isDoT = Boolean(opts && opts.isDoT);
    const ignoreShield = Boolean(opts && opts.ignoreShield);
    const weakspotFrac = (opts && opts.weakspotFrac) || 0;

    if (enemy.shieldHp > 0 && !ignoreShield && !isDoT) {
      const shieldDmg = Math.max(stdDmg, durDmg);
      const absorbed = Math.min(enemy.shieldHp, shieldDmg);
      enemy.shieldHp -= absorbed;
      if (enemy.shieldHp > 0) return absorbed;
      const leftRatio = shieldDmg > 0 ? (shieldDmg - absorbed) / shieldDmg : 0;
      stdDmg *= leftRatio;
      durDmg *= leftRatio;
    }

    const dur = enemy.info.mainDurability;
    let raw = stdDmg * (1 - dur) + durDmg * dur;
    if (isArc && enemy.info.arcMult !== 1.0) raw *= enemy.info.arcMult;

    let penMult = HD2Calc.getArmorPenResult(ap, enemy.info.mainAv).mult;
    if (!isExplosion && !isDoT && weakspotFrac > 0 && enemy.info.weakAv < enemy.info.mainAv) {
      const weakMult = HD2Calc.getArmorPenResult(ap, enemy.info.weakAv).mult;
      penMult = penMult * (1 - weakspotFrac) + weakMult * weakspotFrac;
    }

    if (isExplosion) raw *= (1 - enemy.info.mainExdr);

    const dmg = raw * penMult;
    if (dmg <= 0) return 0;
    enemy.hp -= dmg;
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.alive = false;
    }
    return dmg;
  }

  function applyStatuses(enemy, statusList, simParams) {
    if (!enemy.alive || !statusList || !statusList.length || enemy.shieldHp > 0) return;
    const models = simParams.status_models || {};
    for (let i = 0; i < statusList.length; i++) {
      const name = statusList[i];
      const m = models[name];
      if (!m) continue;
      if (/^Stun /i.test(name)) {
        if (enemy.info.immuneStunEms || enemy.info.stunDurationMult <= 0) continue;
        const dur = m.duration_s * enemy.info.stunDurationMult;
        enemy.statuses[name] = Math.max(enemy.statuses[name] || 0, dur);
      } else if (/^Gas_Confusion/i.test(name)) {
        if (enemy.info.immuneGasConfusion) continue;
        enemy.statuses[name] = Math.max(enemy.statuses[name] || 0, m.duration_s);
      } else {
        enemy.statuses[name] = Math.max(enemy.statuses[name] || 0, m.duration_s);
      }
    }
  }

  function isEnemyHardControlled(e) {
    if (!e || !e.statuses) return false;
    for (const k in e.statuses) {
      if (e.statuses[k] > 0.35 && (/^Stun /i.test(k) || /^Gas_Confusion/i.test(k))) return true;
    }
    return false;
  }

  function getClosePeelMult(enemy, runStats) {
    if (!runStats) return 1.0;
    const isCorridor = runStats.scenarioType === 'corridor';
    const distToDef = isCorridor ? Math.max(0, enemy.y) : dist2D(0, 0, enemy.x, enemy.y);
    // [BUG-044]: Close-range danger zone (<= 14m) peel urgency multiplier (up to 2.6x at point-blank!)
    return 1.0 + 1.6 * clamp((14.0 - distToDef) / 14.0, 0, 1);
  }

  function applyStaggerAndPush(enemy, stunForce, pushForce, srcX, srcY, simParams, runStats) {
    if (!enemy.alive || enemy.shieldHp > 0) return;
    const sp = simParams.status_models.stagger_physics || {
      duration_s_base: 0.45, duration_s_heavy: 0.80, push_to_meters_scale: 0.065, push_max_m: 3.2
    };
    const req = enemy.info.staggerReq;
    const peelMult = getClosePeelMult(enemy, runStats);
    if (stunForce >= req) {
      const d = stunForce >= req * 1.5 ? sp.duration_s_heavy : sp.duration_s_base;
      const effDur = d * Math.max(0.25, enemy.info.stunDurationMult);
      enemy.staggerTimer = Math.max(enemy.staggerTimer, effDur);
      enemy.everControlled = true;
      // Only high-impact stagger weapons (stun >= 25) count as meaningful peel interruption (filters light AR 15-stun taps)
      if (runStats && stunForce >= 25) {
        const heavyPeelBoost = (stunForce >= 28 && pushForce >= 20) ? 1.45 : 0.70;
        runStats.stallThreatS += enemy.info.threat * effDur * heavyPeelBoost * peelMult;
      }
    }
    if (pushForce >= 15 && stunForce >= req * 0.65 && req < 500) {
      const heavyScale = enemy.info.tier === 'heavy' ? 0.35 : enemy.info.tier === 'medium' ? 0.75 : 1.0;
      const pushM = Math.min(sp.push_max_m, pushForce * sp.push_to_meters_scale * heavyScale);
      if (pushM > 0.05) {
        const dx = enemy.x - srcX;
        const dy = enemy.y - srcY;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 0.01) {
          enemy.x += (dx / d) * pushM;
          enemy.y += (dy / d) * pushM;
        } else {
          enemy.y += pushM;
        }
        enemy.everControlled = true;
        if (runStats) {
          const pushWeight = (pushForce >= 20 && stunForce >= 28) ? 1.65 : 0.85;
          runStats.ccDelayDistM += pushM * (enemy.info.threat * 0.65 + 0.85) * pushWeight * peelMult;
          runStats.stallThreatS += enemy.info.threat * (pushM / Math.max(1.5, enemy.info.moveSpeedMs)) * pushWeight * peelMult;
        }
      }
    }
  }

  function triggerExplosion(enemies, ex, ey, blast, simParams, runStats, activeZones) {
    const r1 = blast.r1 !== undefined ? blast.r1 : 2;
    const r2 = Math.max(r1 + 0.1, blast.r2 !== undefined ? blast.r2 : r1);
    const std = blast.dmg || 0;
    const dur = blast.durable !== undefined ? blast.durable : std;
    const ap = blast.ap || 0;
    const stun = blast.stun || 0;
    const push = blast.push || 0;
    const statuses = blast.statuses || null;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active || !e.alive) continue;
      const d = dist2D(ex, ey, e.x, e.y) - e.info.hitRadiusM;
      if (d > r2) continue;
      const falloff = d <= r1 ? 1.0 : clamp((r2 - d) / (r2 - r1), 0, 1);
      if (std > 0 || dur > 0) {
        applyDirectDamage(e, std * falloff, dur * falloff, ap, { isExplosion: true });
      }
      if (e.alive) {
        if (statuses && statuses.length) applyStatuses(e, statuses, simParams);
        if (stun > 0 || push > 0) applyStaggerAndPush(e, stun * falloff, push * falloff, ex, ey, simParams, runStats);
      }
    }

    if (blast.zone && activeZones) {
      activeZones.push({
        type: blast.zone.type,
        x: ex,
        y: ey,
        radius: blast.zone.radius_m || r2,
        remainingS: blast.zone.duration_s || 10.0,
        statuses: blast.zone.statuses || []
      });
    }
  }

  function triggerArcChain(enemies, originX, originY, target, arcCfg, dmg, dur, ap, stun, push, statuses, simParams, runStats) {
    if (!target || !target.active || !target.alive) return;
    const hitSet = new Set([target.uid]);
    const queue = [{ node: target, depth: 0, fromX: originX, fromY: originY }];
    const maxLen = Math.max(0, arcCfg.chain_length !== undefined ? arcCfg.chain_length : 1);
    const maxSplits = Math.max(1, arcCfg.splits !== undefined ? arcCfg.splits : 1);
    const spreadR = arcCfg.spread_range_m || 15;
    const chainAng = (arcCfg.chain_angle_deg || 120) / 2;

    while (queue.length > 0) {
      const cur = queue.shift();
      const e = cur.node;
      applyDirectDamage(e, dmg, dur, ap, { isArc: true });
      if (e.alive) {
        if (statuses && statuses.length) applyStatuses(e, statuses, simParams);
        if (stun || push) applyStaggerAndPush(e, stun || 0, push || 0, cur.fromX, cur.fromY, simParams, runStats);
      }
      if (cur.depth >= maxLen) continue;

      const fwdAngle = Math.atan2(e.y - cur.fromY, e.x - cur.fromX) * 180 / Math.PI;
      const cands = [];
      for (let i = 0; i < enemies.length; i++) {
        const o = enemies[i];
        if (!o.active || !o.alive || hitSet.has(o.uid)) continue;
        const d = dist2D(e.x, e.y, o.x, o.y);
        if (d > spreadR + o.info.hitRadiusM) continue;
        const ang = Math.atan2(o.y - e.y, o.x - e.x) * 180 / Math.PI;
        if (Math.abs(angleDiffDeg(fwdAngle, ang)) <= chainAng) {
          cands.push({ enemy: o, d });
        }
      }
      cands.sort((a, b) => a.d - b.d);
      const take = Math.min(maxSplits, cands.length);
      for (let k = 0; k < take; k++) {
        hitSet.add(cands[k].enemy.uid);
        queue.push({ node: cands[k].enemy, depth: cur.depth + 1, fromX: e.x, fromY: e.y });
      }
    }
  }

  function pickBestClusterCenter(enemies, maxRange, clusterR, minTier, excludeCloseM) {
    const alive = [];
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active || !e.alive) continue;
      if (minTier === 'medium+' && e.info.tier === 'light') continue;
      if (minTier === 'heavy' && e.info.tier !== 'heavy') continue;
      const d0 = dist2D(0, 0, e.x, e.y);
      if (maxRange && d0 > maxRange) continue;
      if (excludeCloseM && d0 < excludeCloseM) continue;
      alive.push(e);
    }
    if (alive.length === 0) return null;

    let bestScore = -1;
    let bestE = alive[0];
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i];
      let sc = 0;
      for (let j = 0; j < alive.length; j++) {
        const b = alive[j];
        if (dist2D(a.x, a.y, b.x, b.y) <= clusterR) sc += b.info.threat;
      }
      sc += 0.01 * Math.max(0, 50 - dist2D(0, 0, a.x, a.y));
      if (sc > bestScore) {
        bestScore = sc;
        bestE = a;
      }
    }
    let sx = 0, sy = 0, sw = 0;
    for (let j = 0; j < alive.length; j++) {
      const b = alive[j];
      if (dist2D(bestE.x, bestE.y, b.x, b.y) <= clusterR) {
        sx += b.x * b.info.threat;
        sy += b.y * b.info.threat;
        sw += b.info.threat;
      }
    }
    return sw > 0 ? { x: sx / sw, y: sy / sw, ref: bestE } : { x: bestE.x, y: bestE.y, ref: bestE };
  }

  function pickClosestEnemy(enemies, maxRange, minTier, excludeCloseM, preferMaxAv) {
    let best = null;
    let bestD = Infinity;
    let fallback = null;
    let fallbackD = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active || !e.alive) continue;
      if (minTier === 'medium+' && e.info.tier === 'light') continue;
      if (minTier === 'heavy' && e.info.tier !== 'heavy') continue;
      const d = dist2D(0, 0, e.x, e.y);
      if (maxRange && d > maxRange) continue;
      if (excludeCloseM && d < excludeCloseM) continue;
      if (d < fallbackD) { fallbackD = d; fallback = e; }
      if (preferMaxAv !== undefined) {
        const canPen = preferMaxAv >= e.info.mainAv || preferMaxAv >= e.info.weakAv;
        if (!canPen) continue;
      }
      if (d < bestD) { bestD = d; best = e; }
    }
    return best || fallback;
  }

  /**
   * 2m occupancy grid union denial area (prevents overlapping pools inflating past real coverage).
   */
  function computeUnionDenialRatio(activeZones, unexplodedMines, scenarioCfg) {
    const cell = 2.0;
    const xMin = scenarioCfg.type === 'corridor' ? -scenarioCfg.width_m / 2 : -scenarioCfg.radius_m;
    const xMax = scenarioCfg.type === 'corridor' ? scenarioCfg.width_m / 2 : scenarioCfg.radius_m;
    const yMin = scenarioCfg.type === 'corridor' ? 0 : -scenarioCfg.radius_m;
    const yMax = scenarioCfg.type === 'corridor' ? scenarioCfg.length_m : scenarioCfg.radius_m;
    const lethalZones = [];
    for (let z = 0; z < activeZones.length; z++) {
      const zn = activeZones[z];
      if ((zn.type === 'fire_pool' || zn.type === 'gas_cloud') && zn.remainingS > 0.5) {
        lethalZones.push(zn);
      }
    }
    if (lethalZones.length === 0 && (!unexplodedMines || unexplodedMines <= 0)) return 0;

    let covered = 0;
    let total = 0;
    for (let x = xMin + cell * 0.5; x < xMax; x += cell) {
      for (let y = yMin + cell * 0.5; y < yMax; y += cell) {
        if (scenarioCfg.type === 'surround' && (x * x + y * y) > scenarioCfg.radius_m * scenarioCfg.radius_m) continue;
        total++;
        let hitWeight = 0;
        for (let z = 0; z < lethalZones.length; z++) {
          const zn = lethalZones[z];
          const dx = x - zn.x;
          const dy = y - zn.y;
          if (dx * dx + dy * dy <= zn.radius * zn.radius) {
            const w = clamp(zn.remainingS / 10, 0.30, 1.0);
            if (w > hitWeight) hitWeight = w;
          }
        }
        covered += hitWeight;
      }
    }
    const mineBonus = (unexplodedMines || 0) > 0
      ? clamp((unexplodedMines * 5.0) / Math.max(200, total * cell * cell), 0, 0.40)
      : 0;
    const baseCov = total > 0 ? covered / (total * 0.55) : 0;
    return clamp(baseCov + mineBonus, 0, 1.0);
  }

  function updateZonesAndStatuses(enemies, activeZones, dt, simParams, runStats) {
    const models = simParams.status_models || {};

    for (let z = activeZones.length - 1; z >= 0; z--) {
      const zone = activeZones[z];
      zone.remainingS -= dt;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.active || !e.alive) continue;
        if (zone.type === 'fire_pool' && e.info.ignoreGroundFire) continue;
        const d = dist2D(zone.x, zone.y, e.x, e.y);
        if (d <= zone.radius + e.info.hitRadiusM) {
          applyStatuses(e, zone.statuses, simParams);
        }
      }
      if (zone.remainingS <= 0) activeZones.splice(z, 1);
    }

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active || !e.alive) continue;

      let speedMult = 1.0;
      let fireDps = 0;
      let burningHeavyDps = 0;
      let gasDps = 0;
      let thermiteDps = 0;

      const stKeys = Object.keys(e.statuses);
      for (let k = 0; k < stKeys.length; k++) {
        const name = stKeys[k];
        if (e.statuses[name] <= 0) { delete e.statuses[name]; continue; }
        const m = models[name];
        if (m) {
          if (name === 'Fire') fireDps = Math.max(fireDps, m.dps * e.info.fireMult);
          else if (name === 'BurningHeavy') burningHeavyDps = Math.max(burningHeavyDps, m.dps * e.info.fireMult);
          else if (name === 'Gas' || name === 'Gas_Var2') gasDps = Math.max(gasDps, m.dps);
          else if (name === 'Thermite') thermiteDps = Math.max(thermiteDps, m.dps);

          if (m.speed_mult !== undefined) speedMult = Math.min(speedMult, m.speed_mult);
          if (m.net_progress_mult !== undefined) speedMult = Math.min(speedMult, m.net_progress_mult);
        }
        e.statuses[name] -= dt;
        if (e.statuses[name] <= 0) delete e.statuses[name];
      }

      if (e.staggerTimer > 0) {
        speedMult = 0;
        e.staggerTimer = Math.max(0, e.staggerTimer - dt);
      }

      if (fireDps > 0) applyDirectDamage(e, fireDps * dt, fireDps * dt, 4, { isDoT: true, ignoreShield: true });
      if (burningHeavyDps > 0) applyDirectDamage(e, burningHeavyDps * dt, burningHeavyDps * dt, 4, { isDoT: true, ignoreShield: true });
      if (gasDps > 0) applyDirectDamage(e, gasDps * dt, gasDps * dt, 6, { isDoT: true, ignoreShield: true });
      if (thermiteDps > 0) applyDirectDamage(e, thermiteDps * dt, thermiteDps * dt, 7, { isDoT: true, ignoreShield: false });

      if (!e.alive) continue;

      const isCorridor = runStats.scenarioType === 'corridor';
      const distToDef = isCorridor ? Math.max(0, e.y) : dist2D(0, 0, e.x, e.y);
      const stoppedAtRange = (e.info.role === 'ranged' || e.info.role === 'flying') && distToDef <= e.info.preferredRangeM;
      const baseSpeed = stoppedAtRange ? 0 : e.info.moveSpeedMs;

      if (speedMult < 0.999) {
        e.everControlled = true;
        const stallFrac = 1 - speedMult;
        const peelMult = getClosePeelMult(e, runStats);
        if (baseSpeed > 0) {
          runStats.stallThreatS += e.info.threat * dt * stallFrac * peelMult;
          runStats.ccDelayDistM += baseSpeed * dt * stallFrac * peelMult;
        } else if (stoppedAtRange) {
          // Suppressing a firing ranged enemy (e.g. Heavy Devastator / Strider / Harvester) prevents lethal incoming fire!
          runStats.stallThreatS += e.info.threat * dt * stallFrac * 0.90;
          runStats.ccDelayDistM += e.info.moveSpeedMs * dt * stallFrac * 0.55;
        }
      }

      const step = baseSpeed * speedMult * dt;
      if (step > 0) {
        if (isCorridor) {
          e.y = Math.max(0, e.y - step);
        } else {
          const d = dist2D(0, 0, e.x, e.y);
          if (d > 0.01) {
            const nr = Math.max(0, d - step);
            e.x = (e.x / d) * nr;
            e.y = (e.y / d) * nr;
          }
        }
      }

      const newDist = isCorridor ? e.y : dist2D(0, 0, e.x, e.y);
      if (!e.breached && newDist <= runStats.breachThreshold) {
        e.breached = true;
      }
    }
  }

  function makeRunStats(scenarioCfg) {
    return {
      scenarioType: scenarioCfg.type,
      breachThreshold: scenarioCfg.type === 'corridor' ? scenarioCfg.breach_y : scenarioCfg.breach_r,
      stallThreatS: 0,
      ccDelayDistM: 0,
      unexplodedMines: 0,
      denialSnapshot: null
    };
  }

  function finalizeRun(enemies, activeZones, scenarioCfg, runStats, baselineBreachCount, availFactor, extra) {
    let totalThreat = 0;
    let killedThreat = 0;
    let chipThreat = 0;
    let aliveControlledUnbreached = 0;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      totalThreat += e.info.threat;
      if (!e.alive) {
        killedThreat += e.info.threat;
      } else {
        const lostFrac = clamp(1 - (e.hp / e.info.mainMaxHp), 0, 1);
        chipThreat += e.info.threat * lostFrac;
        if (e.everControlled && !e.breached) {
          aliveControlledUnbreached += e.info.threat;
        }
      }
    }

    const killRatio = totalThreat > 0 ? killedThreat / totalThreat : 0;
    const chipRatio = totalThreat > 0 ? chipThreat / totalThreat : 0;
    const breachPreventedRatio = baselineBreachCount > 0
      ? clamp(aliveControlledUnbreached / (totalThreat * 0.65), 0, 1.0)
      : 0;
    const denialRatio = (runStats.denialSnapshot !== null && runStats.denialSnapshot !== undefined)
      ? runStats.denialSnapshot
      : computeUnionDenialRatio(activeZones, runStats.unexplodedMines, scenarioCfg);

    return {
      totalThreat,
      killRatio,
      chipRatio,
      denialRatio,
      availFactor,
      stallThreatS: runStats.stallThreatS,
      ccDelayDistM: runStats.ccDelayDistM,
      breachPreventedRatio,
      handsBusyS: (extra && extra.handsBusyS !== undefined) ? extra.handsBusyS : 1.0
    };
  }

  function computeStratagemAvailFactor(cfg, simParams) {
    const av = simParams.scoring.availability || { limited_use_penalty_max_uses_3: 0.85, long_cd_floor: 0.78 };
    const uses = cfg.uses_upgraded !== undefined ? cfg.uses_upgraded : (cfg.uses_base || null);
    const cd = cfg.cooldown_s || 120;
    if (['line_lateral', 'line_longitudinal', 'single_point', 'auto_heavy'].includes(cfg.archetype)) {
      if (uses && uses >= 4) return 1.08;
      if (uses && uses >= 3) return 1.00;
      if (uses && uses === 2) return 0.92;
    }
    if (uses && uses <= 3) return av.limited_use_penalty_max_uses_3;
    const cdFactor = 1.06 - (cd / 480) * 0.30;
    return clamp(cdFactor, av.long_cd_floor, 1.05);
  }

  function simulateStratagemRun(id, cfg, faction, scenarioCfg, simParams, enemyMap, seed) {
    const rng = mulberry32(seed);
    const dt = simParams.timing.dt_s || 0.1;
    const mainEnd = simParams.timing.main_window_s || 15.0;
    const dotTail = simParams.timing.dot_tail_s || 5.0;
    const maxBarrageEnd = simParams.timing.max_barrage_completion_s || 36.0;
    const enemies = spawnWave(faction, scenarioCfg, simParams, enemyMap, rng);
    const activeZones = [];
    const runStats = makeRunStats(scenarioCfg);

    const callTime = (cfg.call_time_upgraded_s !== undefined ? cfg.call_time_upgraded_s : (cfg.call_time_s || 0));
    const inputDelay = cfg.archetype.endsWith('_drone') ? 0 : (simParams.timing.call_input_delay_s || 0.8);
    const usesMax = cfg.uses_upgraded !== undefined ? cfg.uses_upgraded : (cfg.uses_base || 999);
    const scheduledEvents = [];
    const mines = [];
    const availFactor = computeStratagemAvailFactor(cfg, simParams);

    const isStrike = ['line_lateral', 'line_longitudinal', 'single_point', 'auto_heavy', 'circular_barrage', 'walking_barrage'].includes(cfg.archetype);
    if (isStrike) {
      let usesLeft = usesMax;
      let tCall = inputDelay;
      let calls = 0;
      while (usesLeft > 0 && calls < 4) {
        const tLand = tCall + callTime;
        if (tCall > mainEnd || tLand > mainEnd) break;
        calls++;
        usesLeft--;
        scheduledEvents.push({ t: tLand, kind: 'strike_start' });
        const cd = cfg.cooldown_s || 120;
        const strikeDur = cfg.fire_duration_s || ((cfg.bombs || 1) * (cfg.bomb_interval_s || 0.15));
        tCall = tLand + strikeDur + cd + (simParams.timing.eagle_rearm_gap_s || 1.0);
      }
    }

    let deployed = cfg.archetype.endsWith('_drone');
    const deployT = deployed ? 0 : inputDelay + callTime;
    let ammoLeft = cfg.ammo !== undefined ? cfg.ammo : 999999;
    let magLeft = cfg.mag !== undefined ? cfg.mag : ammoLeft;
    let reloadTimer = 0;
    let fireCooldown = cfg.wind_up_s || 0;
    let headingDeg = 90;
    let lockedTargetUid = -1;
    let laserActive = false;
    let laserEndT = 0;
    const laserPos = { x: 0, y: 20 };
    let fuelLeft = cfg.fuel_duration_s || 999;

    // Allow already-initiated barrages/strikes to finish all salvos (never chop 120mm/380mm/Napalm halfway!)
    let dynamicEnd = mainEnd + dotTail;

    for (let s = 0; ; s++) {
      const t = s * dt;
      if (t > dynamicEnd + EPS || t > maxBarrageEnd + EPS) break;
      for (let i = 0; i < enemies.length; i++) {
        if (!enemies[i].active && t >= enemies[i].spawnT - EPS) enemies[i].active = true;
      }

      // Process scheduled strike events even after mainEnd so initiated barrages complete naturally
      for (let ev = scheduledEvents.length - 1; ev >= 0; ev--) {
        const item = scheduledEvents[ev];
        if (!isStrike && t > mainEnd + EPS) continue;
        if (t >= item.t - EPS) {
          scheduledEvents.splice(ev, 1);
          if (item.kind === 'strike_start') {
            const center = pickBestClusterCenter(enemies, 0, cfg.area_radius_m || 14) || { x: 0, y: scenarioCfg.type === 'corridor' ? 24 : 14 };
            if (cfg.archetype === 'single_point') {
              const b = Object.assign({}, cfg.main_blast, cfg.zone ? { zone: cfg.zone } : {});
              triggerExplosion(enemies, center.x, center.y, b, simParams, runStats, activeZones);
            } else if (cfg.archetype === 'auto_heavy') {
              const count = cfg.bombs || 1;
              for (let bi = 0; bi < count; bi++) {
                scheduledEvents.push({ t: t + bi * (cfg.bomb_interval_s || 0.15), kind: 'heavy_pod', sr: cfg.search_radius_m || 25 });
              }
            } else if (cfg.archetype === 'line_lateral') {
              const count = cfg.bombs || 4;
              const len = cfg.line_length_m || 44;
              const wid = cfg.line_width_m || 12;
              const ang = scenarioCfg.type === 'corridor' ? 0 : Math.atan2(center.y, center.x) + Math.PI / 2;
              const ux = Math.cos(ang), uy = Math.sin(ang);
              const nx = -uy, ny = ux;
              for (let bi = 0; bi < count; bi++) {
                const frac = count === 1 ? 0 : (bi / (count - 1) - 0.5);
                const bx = center.x + ux * (frac * len) + nx * ((rng() - 0.5) * (wid * 0.45));
                const by = center.y + uy * (frac * len) + ny * ((rng() - 0.5) * (wid * 0.45));
                scheduledEvents.push({ t: t + bi * (cfg.bomb_interval_s || 0.15), kind: 'bomb', x: bx, y: by });
              }
            } else if (cfg.archetype === 'line_longitudinal') {
              const totalR = cfg.rounds || 100;
              const durS = cfg.fire_duration_s || 1.5;
              const len = cfg.line_length_m || 50;
              const wid = cfg.line_width_m || 6;
              const dirAng = scenarioCfg.type === 'corridor' ? Math.PI / 2 : Math.atan2(center.y, center.x);
              const ux = Math.cos(dirAng), uy = Math.sin(dirAng);
              const nx = -uy, ny = ux;
              const startX = center.x - ux * (len * 0.4);
              const startY = center.y - uy * (len * 0.4);
              const expEvery = cfg.explosive_every || 4;
              for (let ri = 0; ri < totalR; ri++) {
                const rf = ri / Math.max(1, totalR - 1);
                scheduledEvents.push({
                  t: t + rf * durS,
                  kind: 'strafe_round',
                  x: startX + ux * (rf * len) + nx * ((rng() - 0.5) * wid),
                  y: startY + uy * (rf * len) + ny * ((rng() - 0.5) * wid),
                  isExp: (ri % expEvery === 0)
                });
              }
            } else if (cfg.archetype === 'circular_barrage') {
              if (cfg.total_rounds) {
                const totalR = cfg.total_rounds_upgraded || cfg.total_rounds;
                const durS = cfg.duration_upgraded_s || cfg.duration_s || 11.0;
                const expEvery = cfg.explosive_every || 4;
                for (let ri = 0; ri < totalR; ri++) {
                  const pt = sampleDisk(rng, cfg.area_radius_m || 16);
                  scheduledEvents.push({
                    t: t + (ri / totalR) * durS,
                    kind: 'strafe_round',
                    x: center.x + pt.x, y: center.y + pt.y,
                    isExp: (ri % expEvery === 0)
                  });
                }
                dynamicEnd = Math.max(dynamicEnd, Math.min(maxBarrageEnd, t + durS + 3.0));
              } else {
                const salvos = cfg.salvos_upgraded || cfg.salvos || 5;
                const perSalvo = cfg.bombs_per_salvo || 3;
                const bi = cfg.bomb_interval_s || 1.0;
                const si = cfg.salvo_interval_s || 2.5;
                let curT = t;
                for (let sv = 0; sv < salvos; sv++) {
                  for (let biIdx = 0; biIdx < perSalvo; biIdx++) {
                    const pt = sampleDisk(rng, cfg.area_radius_m || 25);
                    scheduledEvents.push({ t: curT + biIdx * bi, kind: 'bomb', x: center.x + pt.x, y: center.y + pt.y });
                  }
                  curT += perSalvo * bi + si;
                }
                dynamicEnd = Math.max(dynamicEnd, Math.min(maxBarrageEnd, curT + dotTail));
              }
            } else if (cfg.archetype === 'walking_barrage') {
              const salvos = cfg.salvos_upgraded || cfg.salvos || 5;
              const perSalvo = cfg.bombs_per_salvo || 3;
              const stepM = cfg.salvo_step_m || 25;
              const bi = cfg.bomb_interval_s || 1.5;
              const si = cfg.salvo_interval_s || 3.0;
              const dirY = scenarioCfg.type === 'corridor' ? 1 : 0;
              let curT = t;
              for (let sv = 0; sv < salvos; sv++) {
                const cy = center.y + (sv - 1) * stepM * dirY;
                const cx = center.x + (dirY === 0 ? (sv - 1) * stepM * 0.4 : 0);
                for (let biIdx = 0; biIdx < perSalvo; biIdx++) {
                  const pt = sampleDisk(rng, cfg.area_radius_m || 16);
                  scheduledEvents.push({ t: curT + biIdx * bi, kind: 'bomb', x: cx + pt.x, y: cy + pt.y });
                }
                curT += perSalvo * bi + si;
              }
              dynamicEnd = Math.max(dynamicEnd, Math.min(maxBarrageEnd, curT + dotTail));
            }
          } else if (item.kind === 'bomb') {
            if (cfg.main_blast) {
              const b = Object.assign({}, cfg.main_blast, cfg.zone ? { zone: cfg.zone } : {});
              triggerExplosion(enemies, item.x, item.y, b, simParams, runStats, activeZones);
            }
            if (cfg.submunitions) {
              const sub = cfg.submunitions;
              for (let k = 0; k < sub.per_bomb; k++) {
                const pt = sampleDisk(rng, sub.scatter_radius_m || 8.0);
                const sx = item.x + pt.x;
                const sy = item.y + pt.y;
                triggerExplosion(enemies, sx, sy, {
                  dmg: sub.dmg, durable: sub.durable, ap: sub.ap, r1: sub.r1, r2: sub.r2, stun: sub.stun, push: sub.push
                }, simParams, runStats, activeZones);
                if (sub.bonus_ballistic_dmg) {
                  for (let ei = 0; ei < enemies.length; ei++) {
                    const e = enemies[ei];
                    if (!e.active || !e.alive) continue;
                    if (dist2D(sx, sy, e.x, e.y) <= (sub.r1 || 3) + e.info.hitRadiusM) {
                      applyDirectDamage(e, sub.bonus_ballistic_dmg, sub.bonus_ballistic_durable || sub.bonus_ballistic_dmg, sub.ap, {});
                    }
                  }
                }
              }
            }
          } else if (item.kind === 'heavy_pod') {
            const tgt = pickBestClusterCenter(enemies, 0, item.sr || 20, 'heavy')
              || pickBestClusterCenter(enemies, 0, item.sr || 20, 'medium+')
              || pickClosestEnemy(enemies);
            if (tgt) {
              const tx = tgt.ref ? tgt.ref.x : tgt.x;
              const ty = tgt.ref ? tgt.ref.y : tgt.y;
              triggerExplosion(enemies, tx, ty, cfg.main_blast, simParams, runStats, activeZones);
            }
          } else if (item.kind === 'strafe_round') {
            const pCfg = cfg.projectile;
            if (pCfg) {
              for (let ei = 0; ei < enemies.length; ei++) {
                const e = enemies[ei];
                if (!e.active || !e.alive) continue;
                if (dist2D(item.x, item.y, e.x, e.y) <= e.info.hitRadiusM + 1.0) {
                  applyDirectDamage(e, pCfg.dmg, pCfg.durable, pCfg.ap, {});
                  if (e.alive) applyStaggerAndPush(e, pCfg.stun || 0, pCfg.push || 0, item.x, item.y, simParams, runStats);
                  break;
                }
              }
            }
            if (item.isExp && cfg.main_blast) {
              triggerExplosion(enemies, item.x, item.y, cfg.main_blast, simParams, runStats, activeZones);
            }
          }
        }
      }

      if (t <= mainEnd + EPS) {
        if (cfg.archetype === 'minefield') {
          if (!deployed && t >= deployT - EPS) {
            deployed = true;
            const mc = cfg.mine_count || 48;
            const center = { x: 0, y: scenarioCfg.type === 'corridor' ? 20 : 0 };
            for (let mi = 0; mi < mc; mi++) {
              const pt = sampleDisk(rng, cfg.field_radius_m || 14);
              mines.push({ x: center.x + pt.x, y: center.y + pt.y, armedT: t + (cfg.arming_time_s || 2.0), live: true });
            }
          }
          if (deployed) {
            for (let mi = 0; mi < mines.length; mi++) {
              const m = mines[mi];
              if (!m.live || t < m.armedT) continue;
              for (let ei = 0; ei < enemies.length; ei++) {
                const e = enemies[ei];
                if (!e.active || !e.alive || e.info.ignoreGroundFire) continue;
                if (cfg.min_trigger_tier === 'heavy' && e.info.tier !== 'heavy') continue;
                if (dist2D(m.x, m.y, e.x, e.y) <= (cfg.trigger_radius_m || 1.5) + e.info.hitRadiusM) {
                  m.live = false;
                  const b = Object.assign({}, cfg.main_blast, cfg.zone ? { zone: cfg.zone } : {});
                  triggerExplosion(enemies, m.x, m.y, b, simParams, runStats, activeZones);
                  break;
                }
              }
            }
          }
        }

        if (cfg.archetype === 'tracking_beam') {
          if (!laserActive && t >= deployT - EPS) {
            laserActive = true;
            laserEndT = t + (cfg.duration_s || 25.0);
            const initT = pickBestClusterCenter(enemies, cfg.search_radius_m || 50, 5, 'heavy') || pickClosestEnemy(enemies);
            if (initT) {
              laserPos.x = initT.ref ? initT.ref.x : initT.x;
              laserPos.y = initT.ref ? initT.ref.y : initT.y;
            }
          }
          if (laserActive && t <= laserEndT) {
            const tgt = pickBestClusterCenter(enemies, cfg.search_radius_m || 50, 4, 'heavy')
              || pickBestClusterCenter(enemies, cfg.search_radius_m || 50, 4, 'medium+')
              || pickClosestEnemy(enemies, cfg.search_radius_m || 50);
            if (tgt) {
              const tx = tgt.ref ? tgt.ref.x : tgt.x;
              const ty = tgt.ref ? tgt.ref.y : tgt.y;
              const d = dist2D(laserPos.x, laserPos.y, tx, ty);
              const move = Math.min(d, (cfg.move_speed_ms || 10) * dt);
              if (d > 0.01) {
                laserPos.x += ((tx - laserPos.x) / d) * move;
                laserPos.y += ((ty - laserPos.y) / d) * move;
              }
            }
            for (let ei = 0; ei < enemies.length; ei++) {
              const e = enemies[ei];
              if (!e.active || !e.alive) continue;
              if (dist2D(laserPos.x, laserPos.y, e.x, e.y) <= (cfg.beam_radius_m || 1.8) + e.info.hitRadiusM) {
                applyDirectDamage(e, cfg.dps * dt, (cfg.durable_dps || cfg.dps) * dt, cfg.ap || 6, { isDoT: true });
                if (e.alive && cfg.statuses) applyStatuses(e, cfg.statuses, simParams);
              }
            }
            if (Math.floor(t * 10) % 5 === 0) {
              activeZones.push({ type: 'fire_pool', x: laserPos.x, y: laserPos.y, radius: 2.0, remainingS: 4.0, statuses: ['Fire'] });
            }
          }
        }

        const isActor = [
          'arc_sentry', 'bullet_sentry', 'explosive_sentry', 'mortar_sentry',
          'spray_sentry', 'beam_sentry', 'manual_emplacement',
          'arc_drone', 'spray_drone', 'bullet_drone', 'beam_drone'
        ].includes(cfg.archetype);

        if (isActor) {
          if (!deployed && t >= deployT - EPS) deployed = true;
          if (deployed && ammoLeft > 0) {
            if (reloadTimer > 0) {
              reloadTimer -= dt;
              if (reloadTimer <= 0) magLeft = cfg.mag || 45;
            } else {
              fireCooldown = Math.max(-dt, fireCooldown - dt);
              const range = cfg.range_m || 45;
              const aiSkipProb = (simParams.timing && simParams.timing.ai_sentry_skip_immune_prob) || 0.65;
              const shotStd = cfg.projectile ? cfg.projectile.dmg : (cfg.dps ? cfg.dps * 0.5 : (cfg.main_blast ? cfg.main_blast.dmg : 100));
              const shotDur = cfg.projectile ? cfg.projectile.durable : (cfg.durable_dps ? cfg.durable_dps * 0.5 : shotStd);
              const sentryAp = cfg.projectile ? cfg.projectile.ap : (cfg.ap !== undefined ? cfg.ap : (cfg.main_blast ? cfg.main_blast.ap : 3));

              function pickEfficientClosest(skipSponges) {
                let best = null;
                let bestCost = Infinity;
                let fallback = null;
                let fallbackCost = Infinity;
                for (let ei = 0; ei < enemies.length; ei++) {
                  const e = enemies[ei];
                  if (!e.active || !e.alive) continue;
                  const d = dist2D(0, 0, e.x, e.y);
                  if (d > range) continue;
                  const eAng = Math.atan2(e.y, e.x) * 180 / Math.PI;
                  const turnCost = Math.abs(angleDiffDeg(headingDeg, eAng)) * 0.45;
                  const cost = d + turnCost;
                  if (cost < fallbackCost) { fallbackCost = cost; fallback = e; }
                  if (skipSponges) {
                    const dur = e.info.mainDurability;
                    const raw = shotStd * (1 - dur) + shotDur * dur;
                    const pen = HD2Calc.getArmorPenResult(sentryAp, e.info.mainAv).mult;
                    const weakPen = e.info.weakAv < e.info.mainAv ? HD2Calc.getArmorPenResult(sentryAp, e.info.weakAv).mult : pen;
                    const effDmg = raw * (pen * 0.75 + weakPen * 0.25);
                    if (effDmg <= 0 || (e.info.tier === 'heavy' && effDmg < e.info.mainMaxHp * 0.05)) continue;
                  }
                  if (cost < bestCost) { bestCost = cost; best = e; }
                }
                return best || fallback;
              }

              // Maintain target stickiness so AI sentries never thrash left-right every 0.1s tick!
              let tgt = null;
              let tgtObj = null;
              if (cfg.archetype === 'mortar_sentry') {
                tgt = pickBestClusterCenter(enemies, 60, 8);
                tgtObj = tgt ? (tgt.ref || tgt) : null;
              } else if (cfg.archetype === 'explosive_sentry') {
                tgt = pickBestClusterCenter(enemies, range, 6, 'medium+') || pickClosestEnemy(enemies, range);
                tgtObj = tgt ? (tgt.ref || tgt) : null;
              } else {
                if (lockedTargetUid >= 0) {
                  for (let ei = 0; ei < enemies.length; ei++) {
                    const e = enemies[ei];
                    if (e.uid === lockedTargetUid && e.active && e.alive && dist2D(0, 0, e.x, e.y) <= range) {
                      // [BUG-044]: Dog Breath AI immediately switches once current target is already Gas-confused!
                      if (cfg.prefer_unconfused && isEnemyHardControlled(e)) break;
                      tgtObj = e;
                      break;
                    }
                  }
                }
                if (!tgtObj) {
                  if (cfg.prefer_unconfused) {
                    let bestUnc = null, bestUncD = Infinity;
                    for (let ei = 0; ei < enemies.length; ei++) {
                      const e = enemies[ei];
                      if (!e.active || !e.alive || e.info.immuneGasConfusion) continue;
                      const d = dist2D(0, 0, e.x, e.y);
                      if (d > range || isEnemyHardControlled(e)) continue;
                      if (d < bestUncD) { bestUncD = d; bestUnc = e; }
                    }
                    tgtObj = bestUnc || pickEfficientClosest(false);
                  } else {
                    const isHuman = cfg.archetype === 'manual_emplacement';
                    const skipSponges = isHuman || ((cfg.archetype === 'bullet_sentry' || cfg.archetype === 'beam_sentry' || cfg.archetype === 'bullet_drone' || cfg.archetype === 'beam_drone') && rng() < aiSkipProb);
                    tgtObj = pickEfficientClosest(skipSponges);
                  }
                  lockedTargetUid = tgtObj ? tgtObj.uid : -1;
                }
                tgt = tgtObj;
              }

              if (tgtObj) {
                const wantDeg = Math.atan2(tgtObj.y, tgtObj.x) * 180 / Math.PI;
                const diff = angleDiffDeg(headingDeg, wantDeg);
                const maxTurn = (cfg.turn_speed_dps || 180) * dt;
                headingDeg += clamp(diff, -maxTurn, maxTurn);
                if (Math.abs(diff) <= maxTurn + 12) {
                  if (cfg.archetype === 'arc_sentry' || cfg.archetype === 'arc_drone') {
                    if (fireCooldown <= 0) {
                      triggerArcChain(enemies, 0, 0, tgtObj, cfg, cfg.dmg, cfg.durable || cfg.dmg, cfg.ap, cfg.stun || 0, cfg.push || 0, cfg.statuses, simParams, runStats);
                      fireCooldown = cfg.fire_interval_s || 1.0;
                    }
                  } else if (cfg.archetype === 'spray_sentry' || cfg.archetype === 'spray_drone') {
                    if (fuelLeft > 0) {
                      fuelLeft -= dt;
                      const coneHalf = (cfg.cone_deg || 15) / 2;
                      for (let ei = 0; ei < enemies.length; ei++) {
                        const e = enemies[ei];
                        if (!e.active || !e.alive) continue;
                        const d = dist2D(0, 0, e.x, e.y);
                        if (d > range + e.info.hitRadiusM) continue;
                        const ea = Math.atan2(e.y, e.x) * 180 / Math.PI;
                        if (Math.abs(angleDiffDeg(headingDeg, ea)) <= coneHalf + 6) {
                          applyDirectDamage(e, cfg.dps * dt, cfg.dps * dt, cfg.ap || 4, { isDoT: true });
                          if (e.alive && cfg.statuses) applyStatuses(e, cfg.statuses, simParams);
                        }
                      }
                      if ((cfg.ground_pool_duration_s || 0) > 0 && Math.floor(t * 10) % 5 === 0) {
                        const rad = headingDeg * Math.PI / 180;
                        const pd = Math.min(range * 0.65, dist2D(0, 0, tgtObj.x, tgtObj.y));
                        activeZones.push({
                          type: 'fire_pool', x: Math.cos(rad) * pd, y: Math.sin(rad) * pd,
                          radius: 2.5, remainingS: cfg.ground_pool_duration_s, statuses: ['Fire']
                        });
                      }
                    }
                  } else if (cfg.archetype === 'beam_sentry' || cfg.archetype === 'beam_drone') {
                    applyDirectDamage(tgtObj, cfg.dps * dt, (cfg.durable_dps || cfg.dps) * dt, cfg.ap || 2, { isDoT: true });
                    if (tgtObj.alive && cfg.statuses) applyStatuses(tgtObj, cfg.statuses, simParams);
                  } else {
                    const interval = 60 / Math.max(10, cfg.rpm || 60);
                    const isHumanOp = cfg.archetype === 'manual_emplacement';
                    let curTgt = tgtObj;
                    let fired = 0;
                    while (fireCooldown <= EPS && ammoLeft > 0 && magLeft > 0 && fired < 12) {
                      fired++;
                      ammoLeft--;
                      magLeft--;
                      fireCooldown += interval;
                      if (!curTgt || !curTgt.alive) {
                        curTgt = pickEfficientClosest(isHumanOp || rng() < aiSkipProb);
                        lockedTargetUid = curTgt ? curTgt.uid : -1;
                        if (!curTgt) break;
                      }
                      if (cfg.projectile) {
                        applyDirectDamage(curTgt, cfg.projectile.dmg, cfg.projectile.durable, cfg.projectile.ap, { weakspotFrac: 0.25 });
                        if (curTgt.alive) applyStaggerAndPush(curTgt, cfg.projectile.stun || 0, cfg.projectile.push || 0, 0, 0, simParams, runStats);
                      }
                      if (cfg.main_blast) {
                        const sc = cfg.scatter_radius_m ? sampleDisk(rng, cfg.scatter_radius_m) : { x: 0, y: 0 };
                        const ex = (tgt.x !== undefined ? tgt.x : curTgt.x) + sc.x;
                        const ey = (tgt.y !== undefined ? tgt.y : curTgt.y) + sc.y;
                        const b = Object.assign({}, cfg.main_blast, cfg.zone ? { zone: cfg.zone } : {});
                        triggerExplosion(enemies, ex, ey, b, simParams, runStats, activeZones);
                      }
                      if (cfg.mag && magLeft <= 0) {
                        reloadTimer = cfg.reload_s || 3.0;
                        break;
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      if (Math.abs(t - mainEnd) < dt * 0.5) {
        let liveMines = 0;
        for (let mi = 0; mi < mines.length; mi++) if (mines[mi].live) liveMines++;
        runStats.unexplodedMines = liveMines;
        runStats.denialSnapshot = computeUnionDenialRatio(activeZones, liveMines, scenarioCfg);
      }

      updateZonesAndStatuses(enemies, activeZones, dt, simParams, runStats);
    }

    const handsBusyS = cfg.archetype === 'manual_emplacement' ? Math.max(1.0, mainEnd - deployT) : 1.0;
    return finalizeRun(enemies, activeZones, scenarioCfg, runStats, 1, availFactor, { handsBusyS });
  }

  function simulateThrowableRun(th, thOverride, faction, scenarioCfg, simParams, enemyMap, seed, profileCfg) {
    const rng = mulberry32(seed);
    const dt = simParams.timing.dt_s || 0.1;
    const mainEnd = simParams.timing.main_window_s || 15.0;
    const totalEnd = mainEnd + (simParams.timing.dot_tail_s || 5.0);
    const enemies = spawnWave(faction, scenarioCfg, simParams, enemyMap, rng);
    const activeZones = [];
    const runStats = makeRunStats(scenarioCfg);

    const ov = thOverride || {};
    const exp = th.explosion;
    const statuses = ov.statuses || th.statuses || [];
    const isThermite = statuses.includes('Thermite') || th.id === 'g_123_thermite';
    const isSmokeOrUtility = (!exp && !th.shrapnel) || th.type === 'smoke' || th.type === 'utility';
    const carry = th.max_count || 4;
    const maxThrows = (profileCfg && profileCfg.max_grenade_throws) || 99;
    let thrownCount = 0;

    const events = [];
    const stunMines = [];
    if (!isSmokeOrUtility) {
      const interval = simParams.timing.grenade_throw_interval_s || 2.8;
      const flight = simParams.timing.grenade_flight_s || 0.7;
      const fuse = ov.fuse_s !== undefined ? ov.fuse_s : (th.type === 'incendiary' || th.id.includes('impact') ? 0 : 2.5);
      const limit = Math.min(carry, maxThrows);
      for (let g = 0; g < limit; g++) {
        const tThrow = 0.5 + g * interval;
        if (tThrow > mainEnd) break;
        const tDet = tThrow + flight + fuse;
        if (tDet > mainEnd + 0.5) break;
        thrownCount++;
        events.push({ t: tDet, kind: 'throw_det' });
      }
    }
    const burnFrac = carry > 0 ? (thrownCount / carry) : 0;
    const applyBurn = profileCfg ? profileCfg.apply_grenade_burn_penalty : true;
    const availFactor = applyBurn ? clamp(0.86 - 0.24 * burnFrac, 0.58, 0.88) : 0.96;

    const steps = Math.round(totalEnd / dt);
    for (let s = 0; s <= steps; s++) {
      const t = s * dt;
      for (let i = 0; i < enemies.length; i++) {
        if (!enemies[i].active && t >= enemies[i].spawnT - EPS) enemies[i].active = true;
      }

      if (t <= mainEnd + EPS) {
        for (let ev = events.length - 1; ev >= 0; ev--) {
          const item = events[ev];
          if (t >= item.t - EPS) {
            events.splice(ev, 1);
            if (item.kind === 'throw_det') {
              const center = isThermite
                ? (pickBestClusterCenter(enemies, 32, 3, 'heavy') || pickClosestEnemy(enemies, 32))
                : pickBestClusterCenter(enemies, 35, (exp ? exp.outer_radius_m : 6) + 2);
              const scatter = isThermite ? { x: 0, y: 0 } : sampleDisk(rng, simParams.timing.grenade_scatter_m || 2.5);
              const tx = (center ? (center.ref ? center.ref.x : center.x) : 0) + scatter.x;
              const ty = (center ? (center.ref ? center.ref.y : center.y) : 18) + scatter.y;

              if (ov.pulses && ov.arc_geometry) {
                for (let pi = 0; pi < ov.pulses; pi++) {
                  events.push({ t: t + pi * (ov.pulse_interval_s || 1.5), kind: 'arc_pulse', x: tx, y: ty });
                }
              } else if (ov.pulses) {
                for (let pi = 0; pi < ov.pulses; pi++) {
                  events.push({ t: t + pi * (ov.pulse_interval_s || 2.9), kind: 'stun_pulse', x: tx, y: ty });
                }
              } else if (ov.mine_count) {
                for (let mi = 0; mi < ov.mine_count; mi++) {
                  const pt = sampleDisk(rng, ov.field_radius_m || 6);
                  stunMines.push({ x: tx + pt.x, y: ty + pt.y, live: true });
                }
              } else if (exp) {
                const blast = {
                  dmg: exp.inner_damage || 0,
                  durable: exp.inner_durable || 0,
                  ap: exp.inner_ap || th.ap || 0,
                  r1: exp.inner_radius_m || 1,
                  r2: exp.outer_radius_m || 5,
                  stun: exp.stun || th.stun || 0,
                  push: exp.push || th.push || 0,
                  statuses: isThermite ? ['Thermite'] : statuses,
                  zone: ov.zone || null
                };
                triggerExplosion(enemies, tx, ty, blast, simParams, runStats, activeZones);
                if (th.shrapnel && th.shrapnel.count > 0) {
                  const shR = (exp.outer_radius_m || 7) + 3;
                  const near = [];
                  for (let ei = 0; ei < enemies.length; ei++) {
                    const e = enemies[ei];
                    if (e.active && e.alive && dist2D(tx, ty, e.x, e.y) <= shR + e.info.hitRadiusM) near.push(e);
                  }
                  if (near.length > 0) {
                    const maxHits = Math.min(th.shrapnel.count, near.length * 4);
                    for (let sh = 0; sh < maxHits; sh++) {
                      const target = near[Math.floor(rng() * near.length)];
                      if (target.alive) {
                        applyDirectDamage(target, th.shrapnel.standard_damage, th.shrapnel.durable_damage, th.shrapnel.ap, {});
                      }
                    }
                  }
                }
              }
            } else if (item.kind === 'arc_pulse') {
              const tgt = pickClosestEnemy(enemies.filter(e => dist2D(item.x, item.y, e.x, e.y) <= ov.arc_geometry.range_m + e.info.hitRadiusM));
              if (tgt) {
                triggerArcChain(enemies, item.x, item.y, tgt, ov.arc_geometry, ov.arc_geometry.dmg, ov.arc_geometry.dmg, ov.arc_geometry.ap, 35, 10, ov.arc_geometry.statuses, simParams, runStats);
              }
            } else if (item.kind === 'stun_pulse') {
              triggerExplosion(enemies, item.x, item.y, {
                dmg: 0, durable: 0, ap: 6, r1: 2, r2: (exp ? exp.outer_radius_m : 4), stun: 50, push: 0, statuses: ov.statuses
              }, simParams, runStats, activeZones);
            }
          }
        }

        for (let mi = 0; mi < stunMines.length; mi++) {
          const m = stunMines[mi];
          if (!m.live) continue;
          for (let ei = 0; ei < enemies.length; ei++) {
            const e = enemies[ei];
            if (!e.active || !e.alive || e.info.ignoreGroundFire) continue;
            if (dist2D(m.x, m.y, e.x, e.y) <= (ov.trigger_radius_m || 1.8) + e.info.hitRadiusM) {
              m.live = false;
              triggerExplosion(enemies, m.x, m.y, {
                dmg: 50, durable: 50, ap: 3, r1: 1, r2: 4.5, stun: 30, push: 0, statuses: ov.statuses
              }, simParams, runStats, activeZones);
              break;
            }
          }
        }
      }

      if (Math.abs(t - mainEnd) < dt * 0.5) {
        runStats.denialSnapshot = computeUnionDenialRatio(activeZones, 0, scenarioCfg);
      }
      updateZonesAndStatuses(enemies, activeZones, dt, simParams, runStats);
    }

    return finalizeRun(enemies, activeZones, scenarioCfg, runStats, 1, availFactor, { handsBusyS: Math.max(1.0, thrownCount * 2.2) });
  }

  function simulateWeaponRun(weapon, wOverride, faction, scenarioCfg, simParams, enemyMap, seed, profileCfg) {
    const rng = mulberry32(seed);
    const dt = simParams.timing.dt_s || 0.1;
    const mainEnd = simParams.timing.main_window_s || 15.0;
    const totalEnd = mainEnd + (simParams.timing.dot_tail_s || 5.0);
    const enemies = spawnWave(faction, scenarioCfg, simParams, enemyMap, rng);
    const activeZones = [];
    const runStats = makeRunStats(scenarioCfg);

    const ov = wOverride || {};
    const proj = weapon.projectile || {};
    const exp = weapon.explosion;
    const ammoModel = weapon.ammo_model || 'standard';
    const isSpray = proj.damage_type === 'Spray';
    const isBeam = proj.damage_type === 'Beam';
    const isArc = proj.damage_type === 'Arc';
    const isWaspLock = LOCK_MEDIUM_PLUS_IDS.has(weapon.id);
    const effMag = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2') ? 1 : Math.max(1, weapon.mag_capacity || 1);
    const expTubes = ov.expendable_tubes || ((weapon.id === 'eat_17_expendable_anti_tank' || weapon.id === 'eat_700_expendable_napalm') ? 2 : 1);
    const maxTotalAmmo = (ammoModel === 'infinite' || ammoModel === 'heat')
      ? 999999
      : (ammoModel === 'expendable' ? (effMag * expTubes) : (effMag + (weapon.spare_rounds || 0)));
    let ammoLeft = maxTotalAmmo;
    let magLeft = Math.min(effMag, ammoLeft);
    let reloadTimer = 0;
    let fireCooldown = 0;
    let switchTimer = 0;
    let curTargetId = -1;
    let headingDeg = 90;
    let activeHandsBusyS = 0;
    let shotsFiredTotal = 0;

    let availFactor = 0.96;
    if (ammoModel === 'infinite' || ammoModel === 'heat') availFactor = 1.00;
    else if (ammoModel === 'expendable') availFactor = 0.86;
    else if (weapon.slot === 'support') availFactor = weapon.requires_backpack ? 0.90 : 0.94;
    else if (weapon.slot === 'primary') availFactor = 1.00;
    else availFactor = 0.95;

    const effCharge = ov.charge_time_s !== undefined
      ? ov.charge_time_s
      : (weapon.charge_time_s || (weapon.id.endsWith('_m2') && weapon.category === 'energy' ? 1.0 : 0));
    const shotInterval = Math.max(60 / Math.max(1, weapon.fire_rate_rpm || 60), effCharge);
    const reloadS = (ammoModel === 'infinite' || weapon.backpack_fed)
      ? 0
      : (ammoModel === 'expendable' ? (expTubes > 1 ? 2.5 : 0) : Math.max(0.2, weapon.reload_time_s || 2.5));
    // [BUG-047]: 1~2 shot massive AoE burst tools (EAT-411, EAT-700, GP-20 Ultimatum) hold fire until the wave accumulates
    // or a threat closes in, instead of wasting their 1~2 shots on the first 40% spawn batch at t=0.3s!
    const isHoldFireBurst = maxTotalAmmo <= 2 && Boolean(ov.fire_cluster || (exp && exp.outer_radius_m >= 6.5));
    const weaponStatuses = ov.statuses || weapon.statuses || [];
    const isStatusCcWeapon = weaponStatuses.some(s => /^Stun |^Gas_Confusion/i.test(s));
    const isHeavyPushWeapon = (weapon.stun || 0) >= 30 && (weapon.push || 0) >= 20;
    const safeDistM = ov.safe_dist_m || (exp && weapon.self_damage_risk ? simParams.timing.min_explosive_safe_dist_m : 0);
    const maxRange = ov.range_m || (weapon.id === '40_k_meltagun' ? 16 : (proj.max_range_m || (isSpray ? 20 : 100)));
    const fuelRate = (isSpray && ov.fuel_duration_s) ? (effMag / ov.fuel_duration_s) : 10;
    const wMaxAp = Math.max(proj.ap || 0, exp ? (exp.inner_ap || 0) : 0);

    const steps = Math.round(totalEnd / dt);
    for (let s = 0; s <= steps; s++) {
      const t = s * dt;
      for (let i = 0; i < enemies.length; i++) {
        if (!enemies[i].active && t >= enemies[i].spawnT - EPS) enemies[i].active = true;
      }

      if (t <= mainEnd + EPS && ammoLeft > 0) {
        let holdFire = false;
        if (isHoldFireBurst && shotsFiredTotal === 0) {
          let activeCnt = 0;
          let closestThreatD = Infinity;
          for (let ei = 0; ei < enemies.length; ei++) {
            const e = enemies[ei];
            if (!e.active) continue;
            activeCnt++;
            if (e.alive) {
              const d = dist2D(0, 0, e.x, e.y);
              if (d < closestThreatD) closestThreatD = d;
            }
          }
          const waveAccumulated = (activeCnt / Math.max(1, enemies.length)) >= 0.90 && t >= 4.8;
          const threatClose = closestThreatD <= Math.max(15.0, safeDistM + 4.0);
          if (!waveAccumulated && !threatClose) holdFire = true;
        }
        if (holdFire) {
          // Player waits with primary / positioning until wave gathers or threatens
        } else if (reloadTimer > 0) {
          activeHandsBusyS += dt;
          reloadTimer -= dt;
          if (reloadTimer <= 0) magLeft = Math.min(effMag, ammoLeft);
        } else {
          activeHandsBusyS += dt;
          if (switchTimer > 0) switchTimer = Math.max(0, switchTimer - dt);
          fireCooldown = Math.max(-dt, fireCooldown - dt);

          const minTier = isWaspLock ? 'medium+' : null;
          let tgt = null;
          if (ov.submunition_explosion || (exp && exp.outer_radius_m >= 3.5)) {
            const c = pickBestClusterCenter(enemies, maxRange, ov.submunition_explosion ? 12 : exp.outer_radius_m + 1, minTier, safeDistM)
              || pickBestClusterCenter(enemies, maxRange, 10, minTier, 0);
            if (c) tgt = c.ref;
          } else {
            // [BUG-044]: Dedicated stun/gas/heavy-push CC weapons naturally sweep to the closest un-controlled rushing threat!
            if (isStatusCcWeapon || isHeavyPushWeapon) {
              let bestUnc = null, bestUncD = Infinity;
              for (let ei = 0; ei < enemies.length; ei++) {
                const e = enemies[ei];
                if (!e.active || !e.alive) continue;
                const d = dist2D(0, 0, e.x, e.y);
                if (d > maxRange) continue;
                if (isStatusCcWeapon && isEnemyHardControlled(e)) continue;
                if (!isStatusCcWeapon && e.staggerTimer > 0.15) continue;
                if (d < bestUncD) { bestUncD = d; bestUnc = e; }
              }
              tgt = bestUnc || pickClosestEnemy(enemies, maxRange, minTier, 0, wMaxAp);
            } else {
              tgt = pickClosestEnemy(enemies, maxRange, minTier, 0, wMaxAp);
            }
          }

          if (tgt) {
            if (tgt.uid !== curTargetId) {
              curTargetId = tgt.uid;
              if (!isBeam && !isSpray) switchTimer = Math.max(switchTimer, simParams.timing.target_switch_delay_s || 0.25);
            }
            const wantDeg = Math.atan2(tgt.y, tgt.x) * 180 / Math.PI;
            const diff = angleDiffDeg(headingDeg, wantDeg);
            const maxTurn = (simParams.timing.player_turn_speed_dps || 220) * dt;
            headingDeg += clamp(diff, -maxTurn, maxTurn);

            if (isSpray) {
              const fuelUsed = fuelRate * dt;
              magLeft -= fuelUsed;
              ammoLeft -= fuelUsed;
              const dps = ov.dps || (proj.stream_dps || 150);
              const ap = ov.ap || proj.ap || 4;
              const coneHalf = (ov.cone_deg || 14) / 2;
              for (let ei = 0; ei < enemies.length; ei++) {
                const e = enemies[ei];
                if (!e.active || !e.alive) continue;
                const d = dist2D(0, 0, e.x, e.y);
                if (d > maxRange + e.info.hitRadiusM) continue;
                const ea = Math.atan2(e.y, e.x) * 180 / Math.PI;
                if (Math.abs(angleDiffDeg(headingDeg, ea)) <= coneHalf + 6) {
                  applyDirectDamage(e, dps * dt, dps * dt, ap, { isDoT: true });
                  if (e.alive && weaponStatuses.length) applyStatuses(e, weaponStatuses, simParams);
                }
              }
              if ((ov.ground_pool_duration_s || 0) > 0 && Math.floor(t * 10) % 5 === 0) {
                const rad = headingDeg * Math.PI / 180;
                const pd = Math.min(maxRange * 0.72, Math.max(4, dist2D(0, 0, tgt.x, tgt.y)));
                activeZones.push({
                  type: 'fire_pool', x: Math.cos(rad) * pd, y: Math.sin(rad) * pd,
                  radius: ov.ground_pool_radius_m || 2.6, remainingS: ov.ground_pool_duration_s, statuses: ['Fire']
                });
              }
              if (magLeft <= 0 && ammoLeft > 0) reloadTimer = reloadS;
            } else if (isBeam) {
              const d = dist2D(0, 0, tgt.x, tgt.y);
              if (d <= maxRange && switchTimer <= 0 && fireCooldown <= 0) {
                const dps = proj.beam_dps || (proj.standard_damage * (weapon.fire_rate_rpm || 60) / 60);
                const durDps = proj.beam_durable_dps || (proj.durable_damage * (weapon.fire_rate_rpm || 60) / 60);
                if (ammoModel !== 'infinite' && ammoModel !== 'heat') {
                  applyDirectDamage(tgt, dps * 1.0, durDps * 1.0, proj.ap || 2, { isDoT: false });
                  if (tgt.alive && (weapon.dot || weaponStatuses.length)) {
                    applyStatuses(tgt, weaponStatuses.length ? weaponStatuses : [weapon.dot.type || 'Fire'], simParams);
                  }
                  magLeft--;
                  ammoLeft--;
                  fireCooldown = Math.max(0.5, effCharge + 0.6);
                  if (magLeft <= 0 && ammoLeft > 0) reloadTimer = reloadS;
                } else {
                  applyDirectDamage(tgt, dps * dt * 0.78, durDps * dt * 0.78, proj.ap || 2, { isDoT: true });
                  if (tgt.alive && (weapon.dot || weaponStatuses.length)) {
                    applyStatuses(tgt, weaponStatuses.length ? weaponStatuses : [weapon.dot.type || 'Fire'], simParams);
                  }
                }
              }
            } else if (switchTimer <= 0) {
              let shotsThisTick = 0;
              while (fireCooldown <= EPS && magLeft > 0 && ammoLeft > 0 && shotsThisTick < 12) {
                shotsThisTick++;
                shotsFiredTotal++;
                magLeft--;
                ammoLeft--;
                fireCooldown += shotInterval;

                const curTgt = tgt.alive ? tgt : pickClosestEnemy(enemies, maxRange, minTier, 0, wMaxAp);
                if (!curTgt) break;

                if (ov.submunition_explosion) {
                  const sub = ov.submunition_explosion;
                  const c = pickBestClusterCenter(enemies, maxRange, sub.approx_scatter_radius_m || 14, null, safeDistM)
                    || { x: curTgt.x, y: curTgt.y };
                  if (exp) {
                    triggerExplosion(enemies, c.x, c.y, {
                      dmg: exp.inner_damage, durable: exp.inner_durable, ap: exp.inner_ap,
                      r1: exp.inner_radius_m, r2: exp.outer_radius_m, stun: weapon.stun || 0, push: weapon.push || 0
                    }, simParams, runStats, activeZones);
                  }
                  for (let k = 0; k < sub.count; k++) {
                    const pt = sampleDisk(rng, sub.approx_scatter_radius_m || 14);
                    triggerExplosion(enemies, c.x + pt.x, c.y + pt.y, {
                      dmg: sub.dmg, durable: sub.durable, ap: sub.ap,
                      r1: sub.r1, r2: sub.r2, stun: sub.stun || 0, push: sub.push || 0
                    }, simParams, runStats, activeZones);
                  }
                } else if (isArc) {
                  const arcG = ov.arc_geometry || { range_m: maxRange, spread_range_m: 15, chain_angle_deg: 60, splits: 1, chain_length: 1 };
                  triggerArcChain(enemies, 0, 0, curTgt, arcG, proj.standard_damage || 100, proj.durable_damage || 50, proj.ap || 7, weapon.stun || 0, weapon.push || 0, weaponStatuses, simParams, runStats);
                } else {
                  const d = dist2D(0, 0, curTgt.x, curTgt.y);
                  const fo = HD2Calc.getDistanceFalloff(proj, d);
                  const pellets = proj.pellets || 1;
                  const std = (proj.standard_damage || 0) * fo.velocityRatio;
                  const dur = (proj.durable_damage || 0) * fo.velocityRatio;

                  if (!fo.outOfRange) {
                    if (pellets >= 6 && d <= 20) {
                      applyDirectDamage(curTgt, std * pellets * 0.72, dur * pellets * 0.72, proj.ap || 2, { weakspotFrac: 0.25 });
                      if (curTgt.alive) {
                        if (weaponStatuses.length || weapon.dot) applyStatuses(curTgt, weaponStatuses.length ? weaponStatuses : ['Fire'], simParams);
                        applyStaggerAndPush(curTgt, weapon.stun || 0, weapon.push || 0, 0, 0, simParams, runStats);
                      }
                      let rem = pellets * 0.28;
                      for (let ei = 0; ei < enemies.length && rem > 0.5; ei++) {
                        const o = enemies[ei];
                        if (!o.active || !o.alive || o.uid === curTgt.uid) continue;
                        if (dist2D(curTgt.x, curTgt.y, o.x, o.y) <= 2.4 + o.info.hitRadiusM) {
                          const share = Math.min(rem, pellets * 0.14);
                          rem -= share;
                          applyDirectDamage(o, std * share, dur * share, proj.ap || 2, { weakspotFrac: 0.15 });
                          if (o.alive) {
                            if (weaponStatuses.length || weapon.dot) applyStatuses(o, weaponStatuses.length ? weaponStatuses : ['Fire'], simParams);
                            if ((weapon.stun || 0) >= 25 || (weapon.push || 0) >= 20) {
                              applyStaggerAndPush(o, (weapon.stun || 0) * 0.72, (weapon.push || 0) * 0.65, 0, 0, simParams, runStats);
                            }
                          }
                        }
                      }
                    } else {
                      applyDirectDamage(curTgt, std * pellets, dur * pellets, proj.ap || 2, { weakspotFrac: 0.25 });
                      if (curTgt.alive) {
                        if (weaponStatuses.length) applyStatuses(curTgt, weaponStatuses, simParams);
                        if (weapon.dot && !weaponStatuses.length) applyStatuses(curTgt, [weapon.dot.type || 'Fire'], simParams);
                        applyStaggerAndPush(curTgt, weapon.stun || 0, weapon.push || 0, 0, 0, simParams, runStats);
                      }
                    }
                  }

                  if (exp && !fo.outOfRange) {
                    const ex = curTgt.x, ey = curTgt.y;
                    triggerExplosion(enemies, ex, ey, {
                      dmg: exp.inner_damage || 0,
                      durable: exp.inner_durable || 0,
                      ap: exp.inner_ap || 0,
                      r1: exp.inner_radius_m || 1,
                      r2: exp.outer_radius_m || 3,
                      stun: weapon.stun || 0,
                      push: weapon.push || 0,
                      statuses: weaponStatuses.length ? weaponStatuses : null
                    }, simParams, runStats, activeZones);

                    if (weapon.shrapnel && weapon.shrapnel.count > 0) {
                      const shR = (exp.outer_radius_m || 4) + 2.5;
                      const near = [];
                      for (let ei = 0; ei < enemies.length; ei++) {
                        const o = enemies[ei];
                        if (o.active && o.alive && dist2D(ex, ey, o.x, o.y) <= shR + o.info.hitRadiusM) near.push(o);
                      }
                      if (near.length > 0) {
                        const hits = Math.min(weapon.shrapnel.count, near.length * 3);
                        for (let sh = 0; sh < hits; sh++) {
                          const o = near[Math.floor(rng() * near.length)];
                          if (o.alive) {
                            applyDirectDamage(o, weapon.shrapnel.standard_damage, weapon.shrapnel.durable_damage, weapon.shrapnel.ap, {});
                          }
                        }
                      }
                    }

                    if (ov.fire_cluster) {
                      const fc = ov.fire_cluster;
                      for (let k = 0; k < (fc.count || 6); k++) {
                        const pt = sampleDisk(rng, fc.scatter_radius_m || 9.0);
                        activeZones.push({
                          type: 'fire_pool',
                          x: ex + pt.x,
                          y: ey + pt.y,
                          radius: fc.pool_radius_m || 4.5,
                          remainingS: fc.duration_s || 15.0,
                          statuses: fc.statuses || ['Fire', 'BurningHeavy']
                        });
                      }
                    }

                    if (weapon.explosion_arc && ov.arc_geometry) {
                      const arcG = ov.arc_geometry;
                      const near = enemies.filter(o => o.active && o.alive && dist2D(ex, ey, o.x, o.y) <= arcG.range_m + o.info.hitRadiusM);
                      if (near.length > 0) {
                        near.sort((a, b) => dist2D(ex, ey, a.x, a.y) - dist2D(ex, ey, b.x, b.y));
                        triggerArcChain(enemies, ex, ey, near[0], arcG, arcG.dmg || 100, arcG.dmg || 100, arcG.ap || 4, 30, 10, arcG.statuses || ['Stun Small'], simParams, runStats);
                      }
                    }
                  }
                }

                if (magLeft <= 0 && ammoLeft > 0) {
                  reloadTimer = reloadS;
                  break;
                }
              }
            }
          }
        }
      }

      if (Math.abs(t - mainEnd) < dt * 0.5) {
        runStats.denialSnapshot = computeUnionDenialRatio(activeZones, 0, scenarioCfg);
      }
      updateZonesAndStatuses(enemies, activeZones, dt, simParams, runStats);
    }

    const applyWepBurn = profileCfg ? profileCfg.apply_weapon_burn_penalty : true;
    if (applyWepBurn && ammoModel !== 'infinite' && ammoModel !== 'heat' && ammoModel !== 'expendable' && maxTotalAmmo < 99999 && maxTotalAmmo > 0) {
      const burnedFrac = clamp((maxTotalAmmo - ammoLeft) / maxTotalAmmo, 0, 1);
      availFactor = clamp(availFactor * (1.0 - 0.16 * burnedFrac), 0.70, 1.0);
    }
    // Realistic hands-busy time: continuous weapons occupy ~15s, whereas 1~2 shot fire-and-forget expendables
    // (EAT-411, EAT-700, EAT-17) or 2-shot Ultimatum only occupy ~2.2s per shot/reload!
    const effHandsBusyS = ammoModel === 'expendable'
      ? clamp(Math.max(activeHandsBusyS, shotsFiredTotal * 2.2), 1.0, mainEnd)
      : (maxTotalAmmo <= 2 ? clamp(Math.max(activeHandsBusyS, shotsFiredTotal * 2.2), 1.0, mainEnd) : mainEnd);
    return finalizeRun(enemies, activeZones, scenarioCfg, runStats, 1, availFactor, { handsBusyS: effHandsBusyS });
  }

  function averageRuns(runs) {
    const n = Math.max(1, runs.length);
    const out = {
      killRatio: 0, chipRatio: 0, denialRatio: 0, availFactor: 0,
      stallThreatS: 0, ccDelayDistM: 0, breachPreventedRatio: 0, handsBusyS: 0
    };
    for (let i = 0; i < runs.length; i++) {
      out.killRatio += runs[i].killRatio;
      out.chipRatio += runs[i].chipRatio;
      out.denialRatio += runs[i].denialRatio;
      out.availFactor += runs[i].availFactor;
      out.stallThreatS += runs[i].stallThreatS;
      out.ccDelayDistM += runs[i].ccDelayDistM;
      out.breachPreventedRatio += runs[i].breachPreventedRatio;
      out.handsBusyS += (runs[i].handsBusyS !== undefined ? runs[i].handsBusyS : 1.0);
    }
    for (const k in out) out[k] /= n;
    return out;
  }

  function bakeProfile(datasets, simParams, profileKey, profileCfg, runsPerCase) {
    const seedBase = simParams.timing.seed_base || 20261230;
    const enemyMap = getEnemyMap(datasets.enemies);
    const factions = ['terminids', 'automatons', 'illuminate'];
    const scenarioNames = ['corridor', 'surround'];
    const weapons = (datasets.weapons && datasets.weapons.weapons) || [];
    const throwables = (datasets.throwables && datasets.throwables.throwables) || [];
    const stratagems = (datasets.stratagems && datasets.stratagems.stratagems) || [];
    const wcW = simParams.scoring.waveClear_weights;
    const ccW = simParams.scoring.cc_weights;
    const busyPen = profileCfg.hands_busy_max_penalty || 0;
    const mainEnd = simParams.timing.main_window_s || 15.0;

    const out = {
      label: profileCfg.label || profileKey,
      anchors: {},
      items: { weapon: {}, throwable: {}, stratagem: {} }
    };

    for (let fi = 0; fi < factions.length; fi++) {
      const faction = factions[fi];
      const maxWcByScen = { corridor: 0.01, surround: 0.01 };
      const maxCcByScen = { corridor: 0.01, surround: 0.01 };
      const allEntries = [];

      for (let i = 0; i < weapons.length; i++) {
        const w = weapons[i];
        const ov = simParams.weapon_overrides[w.id] || null;
        const entry = { kind: 'weapon', id: w.id, name_zh: w.name_zh, slot: w.slot, raw: {} };
        for (let si = 0; si < scenarioNames.length; si++) {
          const sName = scenarioNames[si];
          const sCfg = simParams.scenarios[sName];
          const runs = [];
          for (let r = 0; r < runsPerCase; r++) {
            const seed = hashSeed(`${seedBase}|w|${w.id}|${faction}|${sName}|${r}`);
            runs.push(simulateWeaponRun(w, ov, faction, sCfg, simParams, enemyMap, seed, profileCfg));
          }
          entry.raw[sName] = averageRuns(runs);
        }
        allEntries.push(entry);
      }

      for (let i = 0; i < throwables.length; i++) {
        const th = throwables[i];
        const ov = simParams.throwable_overrides[th.id] || null;
        const entry = { kind: 'throwable', id: th.id, name_zh: th.name_zh, raw: {} };
        for (let si = 0; si < scenarioNames.length; si++) {
          const sName = scenarioNames[si];
          const sCfg = simParams.scenarios[sName];
          const runs = [];
          for (let r = 0; r < runsPerCase; r++) {
            const seed = hashSeed(`${seedBase}|t|${th.id}|${faction}|${sName}|${r}`);
            runs.push(simulateThrowableRun(th, ov, faction, sCfg, simParams, enemyMap, seed, profileCfg));
          }
          entry.raw[sName] = averageRuns(runs);
        }
        allEntries.push(entry);
      }

      for (let i = 0; i < stratagems.length; i++) {
        const st = stratagems[i];
        const cfg = simParams.stratagem_sim[st.id];
        if (!cfg) continue;
        const entry = { kind: 'stratagem', id: st.id, name_zh: st.name_zh, category: st.category, raw: {} };
        for (let si = 0; si < scenarioNames.length; si++) {
          const sName = scenarioNames[si];
          const sCfg = simParams.scenarios[sName];
          const runs = [];
          for (let r = 0; r < runsPerCase; r++) {
            const seed = hashSeed(`${seedBase}|s|${st.id}|${faction}|${sName}|${r}`);
            runs.push(simulateStratagemRun(st.id, cfg, faction, sCfg, simParams, enemyMap, seed));
          }
          entry.raw[sName] = averageRuns(runs);
        }
        allEntries.push(entry);
      }

      const maxStall = { corridor: 1, surround: 1 };
      const maxDelay = { corridor: 1, surround: 1 };
      const maxBreach = { corridor: 0.01, surround: 0.01 };

      for (let i = 0; i < allEntries.length; i++) {
        const en = allEntries[i];
        for (let si = 0; si < scenarioNames.length; si++) {
          const sName = scenarioNames[si];
          const r = en.raw[sName];
          const busyFrac = clamp((r.handsBusyS - 1.0) / Math.max(1.0, mainEnd - 1.0), 0, 1);
          const timeEffMult = 1.0 - busyPen * busyFrac;
          r.timeEffMult = timeEffMult;
          r.rawWc = (r.killRatio * wcW.kill + (r.chipRatio * 0.55 + r.denialRatio * 0.45) * wcW.chip_and_denial)
            * (1 - wcW.availability + wcW.availability * r.availFactor)
            * timeEffMult;
          if (r.rawWc > maxWcByScen[sName]) maxWcByScen[sName] = r.rawWc;
          if (r.stallThreatS > maxStall[sName]) maxStall[sName] = r.stallThreatS;
          if (r.ccDelayDistM > maxDelay[sName]) maxDelay[sName] = r.ccDelayDistM;
          if (r.breachPreventedRatio > maxBreach[sName]) maxBreach[sName] = r.breachPreventedRatio;
        }
      }

      for (let i = 0; i < allEntries.length; i++) {
        const en = allEntries[i];
        for (let si = 0; si < scenarioNames.length; si++) {
          const sName = scenarioNames[si];
          const r = en.raw[sName];
          const busyFrac = clamp((r.handsBusyS - 1.0) / Math.max(1.0, mainEnd - 1.0), 0, 1);
          const ccTimeEff = 1.0 - (busyPen * 0.65) * busyFrac;
          r.rawCc = ((r.stallThreatS / maxStall[sName]) * ccW.stall_threat_s
            + (r.ccDelayDistM / maxDelay[sName]) * ccW.delay_dist_m
            + (r.breachPreventedRatio / maxBreach[sName]) * ccW.breach_prevented) * ccTimeEff;
          if (r.rawCc > maxCcByScen[sName]) maxCcByScen[sName] = r.rawCc;
        }
      }

      out.anchors[faction] = { maxWc: maxWcByScen, maxCc: maxCcByScen, maxStall, maxDelay, maxBreach };

      const wCorr = simParams.scenarios.corridor.weight;
      const wSurr = simParams.scenarios.surround.weight;
      for (let i = 0; i < allEntries.length; i++) {
        const en = allEntries[i];
        const bucket = out.items[en.kind];
        if (!bucket[en.id]) bucket[en.id] = { name_zh: en.name_zh, factions: {} };
        const scObj = {};
        for (let si = 0; si < scenarioNames.length; si++) {
          const sName = scenarioNames[si];
          const r = en.raw[sName];
          // [BUG-044]: Gentle diminishing-returns curve on CC (gamma=0.62) so 150s area-lockdown EMS Mortar
          // doesn't linearly crush genuine close-range peel tools (Dog Breath, Cookout, Punisher, Halt, Pummeler) to 0.0~0.3!
          const ccNorm = clamp(r.rawCc / maxCcByScen[sName], 0, 1);
          const ccScore = ccNorm > 0 ? round1(clamp(Math.pow(ccNorm, 0.62) * 10.0, 0, 10)) : 0;
          scObj[sName] = {
            wc: round1(clamp((r.rawWc / maxWcByScen[sName]) * 10.0, 0, 10)),
            cc: ccScore,
            killPct: round1(r.killRatio * 100),
            chipPct: round1(r.chipRatio * 100),
            denialPct: round1(r.denialRatio * 100),
            stallTS: round1(r.stallThreatS),
            delayM: round1(r.ccDelayDistM)
          };
        }
        bucket[en.id].factions[faction] = {
          wc: round1(scObj.corridor.wc * wCorr + scObj.surround.wc * wSurr),
          cc: round1(scObj.corridor.cc * wCorr + scObj.surround.cc * wSurr),
          corridor: scObj.corridor,
          surround: scObj.surround
        };
      }
    }
    return out;
  }

  function bakeAll(datasets, simParams, opts = {}) {
    const runsPerCase = opts.runsPerCase || simParams.timing.runs_per_case || 50;
    const profilesCfg = simParams.profiles || {
      A: { label: 'A 版：救場經濟', max_grenade_throws: 2, hands_busy_max_penalty: 0.38, apply_grenade_burn_penalty: true, apply_weapon_burn_penalty: true },
      B: { label: 'B 版：純傾瀉物理', max_grenade_throws: 99, hands_busy_max_penalty: 0.0, apply_grenade_burn_penalty: false, apply_weapon_burn_penalty: false }
    };

    const results = {
      _meta: {
        schema_version: '2.0',
        game_version: (datasets.weapons && datasets.weapons.game_version) || '01.008.001',
        baked_at: new Date().toISOString(),
        runs_per_case: runsPerCase,
        seed_base: simParams.timing.seed_base || 20261230,
        default_profile: 'A',
        scenario_weights: {
          corridor: simParams.scenarios.corridor.weight,
          surround: simParams.scenarios.surround.weight
        },
        main_window_s: simParams.timing.main_window_s,
        dot_tail_s: simParams.timing.dot_tail_s
      },
      profiles: {}
    };

    for (const pKey of Object.keys(profilesCfg)) {
      results.profiles[pKey] = bakeProfile(datasets, simParams, pKey, profilesCfg[pKey], runsPerCase);
    }
    return results;
  }

  return {
    bakeAll,
    simulateWeaponRun,
    simulateThrowableRun,
    simulateStratagemRun,
    mulberry32,
    hashSeed
  };
});
