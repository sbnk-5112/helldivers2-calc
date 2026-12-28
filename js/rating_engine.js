/**
 * Helldivers 2 Eight-Dimension Loadout Rating Engine (Stage 2 + 2.5)
 * Pure front-end real-time module — works in Browser (window.HD2Rating) and Node.js (module.exports).
 *
 * Eight non-overlapping tactical axes (0..10):
 *   1. chaff          : 清雜（輕量常駐）
 *   2. medium         : 中甲／精英
 *   3. antiTank       : 反坦（重甲）
 *   4. waveClear      : 洗地（危機清場／增援壓制）
 *   5. demolition     : 拆巢／拆建築（含光能曲速船 A＋B 雙路線聚合）
 *   6. cc             : 控場
 *   7. mobilityEscape : 機動／脫戰
 *   8. survivability  : 生存
 *
 * Designed with swappable `benchmarkConfig` & `aimPreset` so future custom benchmark UIs
 * require zero engine rewrites.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./calculator.js'));
  } else {
    root.HD2Rating = factory(root.HD2Calc);
  }
})(typeof self !== 'undefined' ? self : this, function (HD2Calc) {
  'use strict';

  const AXES = [
    { id: 'chaff',          label: '清雜',       fullLabel: '清雜（輕量常駐）',     group: 'combat' },
    { id: 'medium',         label: '中甲／精英', fullLabel: '中甲／精英壓制',       group: 'combat' },
    { id: 'antiTank',       label: '反坦',       fullLabel: '反坦（重型裝甲）',     group: 'combat' },
    { id: 'waveClear',      label: '洗地',       fullLabel: '洗地（危機清場）',     group: 'combat' },
    { id: 'demolition',     label: '拆巢',       fullLabel: '拆巢／拆建築',         group: 'utility' },
    { id: 'cc',             label: '控場',       fullLabel: '控場（硬控／打斷）',   group: 'tactical' },
    { id: 'mobilityEscape', label: '機動／脫戰', fullLabel: '機動／脫戰',           group: 'tactical' },
    { id: 'survivability',  label: '生存',       fullLabel: '生存（正面坦度）',     group: 'tactical' }
  ];

  const AXIS_IDS = AXES.map(a => a.id);

  const AIM_PRESETS = {
    practical:    { id: 'practical',    label: '一般實戰',   weakspotWeight: 0.45, desc: '45% 弱點命中 ＋ 55% 常規部位' },
    sharpshooter: { id: 'sharpshooter', label: '神射手',     weakspotWeight: 0.80, desc: '80% 弱點命中 ＋ 20% 常規部位' },
    spray:        { id: 'spray',        label: '潑水容錯',   weakspotWeight: 0.15, desc: '15% 弱點命中 ＋ 85% 常規部位' }
  };

  /**
   * Default 3-faction × 3-tier benchmark targets (swappable via config.benchmarks).
   * Each entry: { enemyId, weakspotPartId, bodyPartId, twoStageOuterId?, distance, weight }
   */
  const DEFAULT_BENCHMARKS = {
    terminids: {
      chaff: [
        { enemyId: 'hunter',  weakspotPartId: 'head', bodyPartId: 'main', distance: 15, weight: 0.55 },
        { enemyId: 'warrior', weakspotPartId: 'head', bodyPartId: 'main', distance: 15, weight: 0.45 }
      ],
      medium: [
        { enemyId: 'alpha_commander', weakspotPartId: 'head',    bodyPartId: 'main', distance: 25, weight: 0.35 },
        { enemyId: 'rupture_spewer',  weakspotPartId: 'mouth',   bodyPartId: 'head', distance: 25, weight: 0.35 },
        { enemyId: 'hive_guard',      weakspotPartId: 'claws_2', bodyPartId: 'head', distance: 20, weight: 0.30 }
      ],
      antiTank: [
        { enemyId: 'charger',          weakspotPartId: 'head', bodyPartId: 'torso_armor_2',    twoStageOuterId: 'torso_armor_2',    distance: 25, weight: 0.35 },
        { enemyId: 'charger_behemoth', weakspotPartId: 'head', bodyPartId: 'front_leg_armor_2', twoStageOuterId: 'front_leg_armor_2', distance: 25, weight: 0.35 },
        { enemyId: 'bile_titan',       weakspotPartId: 'head', bodyPartId: 'torso_armor_2',    twoStageOuterId: 'torso_armor_2',    distance: 35, weight: 0.30 }
      ]
    },
    automatons: {
      chaff: [
        { enemyId: 'trooper',        weakspotPartId: 'head', bodyPartId: 'torso', distance: 25, weight: 0.55 },
        { enemyId: 'assault_raider', weakspotPartId: 'head', bodyPartId: 'torso', distance: 25, weight: 0.45 }
      ],
      medium: [
        { enemyId: 'heavy_devastator',         weakspotPartId: 'head',      bodyPartId: 'torso',         distance: 30, weight: 0.40 },
        { enemyId: 'reinforced_scout_strider', weakspotPartId: 'rockets_4', bodyPartId: 'turret_system', distance: 30, weight: 0.35 },
        { enemyId: 'berserker',                weakspotPartId: 'head',      bodyPartId: 'stomach',       distance: 15, weight: 0.25 }
      ],
      antiTank: [
        { enemyId: 'hulk_bruiser',     weakspotPartId: 'head',            bodyPartId: 'main',         distance: 30, weight: 0.40 },
        { enemyId: 'annihilator_tank', weakspotPartId: 'turret_heatsink', bodyPartId: 'turret_front', distance: 45, weight: 0.30 },
        { enemyId: 'factory_strider',  weakspotPartId: 'belly_panels_2',  bodyPartId: 'head_armor',   twoStageOuterId: 'head_armor', distance: 45, weight: 0.30 }
      ]
    },
    illuminate: {
      chaff: [
        { enemyId: 'voteless', weakspotPartId: 'head', bodyPartId: 'main', distance: 15, weight: 1.0 }
      ],
      medium: [
        { enemyId: 'overseer',          weakspotPartId: 'head',    bodyPartId: 'chest_armor', twoStageOuterId: 'chest_armor', distance: 25, weight: 0.35 },
        { enemyId: 'elevated_overseer', weakspotPartId: 'jetpack', bodyPartId: 'chest_armor', twoStageOuterId: 'chest_armor', distance: 30, weight: 0.35 },
        { enemyId: 'fleshmob',          weakspotPartId: 'main',    bodyPartId: 'main',        distance: 20, weight: 0.30 }
      ],
      antiTank: [
        { enemyId: 'harvester', weakspotPartId: 'left_hip_joint', bodyPartId: 'chassis', distance: 40, weight: 0.60 },
        { enemyId: 'stingray',  weakspotPartId: 'main',           bodyPartId: 'main',    distance: 50, weight: 0.40 }
      ]
    }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function percentile(values, p) {
    const valid = values.filter(v => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
    if (valid.length === 0) return 1;
    const idx = Math.min(valid.length - 1, Math.max(0, Math.floor((valid.length - 1) * p)));
    return valid[idx] || 1;
  }

  function normalizeP95(raw, p95Val, gamma) {
    if (!Number.isFinite(raw) || raw <= 0 || !p95Val || p95Val <= 0) return 0;
    const ratio = clamp(raw / p95Val, 0, 1.25);
    const curved = Math.pow(Math.min(1, ratio), gamma || 0.90);
    // P95 maps to 8.6; exceptional outliers above P95 climb smoothly toward 9.6
    const extra = ratio > 1 ? Math.min(1.0, (ratio - 1) * 4.0) : 0;
    return clamp(round1(curved * 8.6 + extra), 0, 9.6);
  }

  function getArmorChainInner(enemy, partId, armorChains) {
    if (!armorChains || !armorChains.chains || !enemy) return null;
    const em = armorChains.chains[enemy.id];
    if (!em || !em[partId]) return null;
    return enemy.parts.find(p => p.id === em[partId].next_part_id) || null;
  }

  function getShipParams(shipUpgrades) {
    const isMax = shipUpgrades !== 'basic';
    return {
      isMax,
      superiorPacking: isMax,
      eagleExtraUse: isMax ? 1 : 0,
      cooldownMult: isMax ? 0.90 : 1.0,
      sentryAmmoMult: isMax ? 1.50 : 1.0
    };
  }

  /**
   * Simulate weapon vs a single benchmark part (handling two-stage armor chains + short-range engagement clamp).
   */
  function simWeaponVsPart(weapon, enemy, partId, useTwoStage, distance, simOpts, armorChains) {
    const part = enemy.parts.find(p => p.id === partId) || enemy.parts[0];
    if (!part) return null;
    const maxR = weapon.projectile && weapon.projectile.max_range_m;
    let simDist = distance;
    let rangePenalty = 1.0;
    if (maxR && distance > maxR) {
      // Short-range weapons (flamethrowers 20m, arc 35m) close distance in combat,
      // but suffer a realistic engagement-risk penalty (steeper against distant/flying targets).
      simDist = Math.max(5, maxR - 2);
      const deficit = distance - maxR;
      rangePenalty = clamp(1 - deficit * 0.022, 0.28, 0.85);
      // Flying targets (Stingray) are nearly unreachable for <=20m flamethrowers
      if (enemy.id === 'stingray' && maxR <= 25) rangePenalty = 0.08;
    }
    const opts = Object.assign({}, simOpts, { distance: simDist });
    let res = null;
    if (useTwoStage) {
      const inner = getArmorChainInner(enemy, part.id, armorChains);
      if (inner) {
        res = HD2Calc.simulateTwoStageEngagement(weapon, enemy, part, inner, opts);
      }
    }
    if (!res) res = HD2Calc.simulateEngagement(weapon, enemy, part, opts);
    if (res) res._rangePenalty = rangePenalty;
    return res;
  }

  /**
   * Compute AoE / Spray / DoT-tap multipliers for weapon on a specific tier.
   */
  function getWeaponMultiTargetMult(weapon, tier) {
    let mult = 1.0;
    const proj = weapon.projectile || {};
    const exp = weapon.explosion;

    // 1. Explosion AoE coverage
    if (exp && exp.inner_damage >= 50 && exp.inner_radius_m >= 1.0) {
      const r = exp.inner_radius_m;
      if (tier === 'chaff') {
        mult = Math.max(mult, 1 + Math.min(3.2, 0.32 * r * r));
      } else if (tier === 'medium') {
        mult = Math.max(mult, 1 + Math.min(1.5, 0.16 * r * r));
      }
    }

    // 2. Shrapnel spread bonus on chaff
    if (weapon.shrapnel && weapon.shrapnel.count >= 8 && tier === 'chaff') {
      mult = Math.max(mult, 2.2);
    }

    // 3. Explosion arc (e.g. GL-52 De-Escalator)
    if (weapon.explosion_arc && tier === 'chaff') {
      mult = Math.max(mult, 2.8);
    } else if (weapon.explosion_arc && tier === 'medium') {
      mult = Math.max(mult, 1.5);
    }

    // 4. Arc weapon chaining
    if (proj.damage_type === 'Arc') {
      if (tier === 'chaff') mult = Math.max(mult, 2.3);
      else if (tier === 'medium') mult = Math.max(mult, 1.4);
    }

    // 5. Spray fan-penetration & ground fire pool (PLAN.md: 2.5x ~ 3.5x on chaff)
    if (proj.damage_type === 'Spray') {
      if (tier === 'chaff') mult = Math.max(mult, 3.0);
      else if (tier === 'medium') mult = Math.max(mult, 1.75);
    }

    // 6. Beam zero-recoil sweeping bonus on chaff
    if (proj.damage_type === 'Beam' && tier === 'chaff') {
      mult *= 1.12;
    }

    return mult;
  }

  /**
   * Compute raw efficiency score of a single weapon against a single (enemy, part) result.
   * Incorporates PLAN.md rules:
   * - Sustained kill rate (amortized reload) + kills/mag + log-smoothed resupply sustain
   * - Tap-ignite DoT finish adjustment on chaff
   * - Charge + multi-target cooldown cycle on antiTank (e.g. Quasar 18s cycle)
   * - Expendable weapon cooldown-adjusted sustain (e.g. EAT-17)
   */
  function scoreSingleTargetResult(weapon, enemy, res, tier, context) {
    if (!res || !res.shotsToKill) return 0;

    const proj = weapon.projectile || {};
    const ammoModel = weapon.ammo_model || 'standard';
    const shotInterval = 60 / Math.max(1, weapon.fire_rate_rpm || 60);

    // 1. Amortized cycle time per kill
    let killTime = res.ttkNoReload !== null ? res.ttkNoReload : 0;
    // Charged alternate fire modes whose Wiki charge[0] was tap-fire threshold (0.01s)
    let effChargeS = weapon.charge_time_s || 0;
    if (weapon.id === 'plas_101_purifier_m2' || weapon.id === 'plas_15_loyalist_m2') effChargeS = 1.0;
    else if (weapon.id === 'plas_45_epoch_m2') effChargeS = 1.6;
    const hasCharge = effChargeS >= 0.4;

    // Effective mag capacity (W.A.S.P. artillery mode fires the whole 7-rocket pod as 1 salvo!)
    const effMagCap = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2') ? 1 : Math.max(1, weapon.mag_capacity);

    if (hasCharge && !res.isContinuous && effMagCap > 1) {
      killTime = Math.max(killTime, res.shotsToKill * effChargeS);
    }
    const reloadsPerKill = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed || weapon.reload_time_s === 0)
      ? 0
      : (res.shotsToKill / effMagCap);
    let cycleTime = killTime + reloadsPerKill * (res.effectiveReloadS || 0);

    // Ensure realistic inter-target firing/charge/reload cycle across ALL tiers
    const perShotCycle = res.isContinuous ? 0.15 : Math.max(0.08, shotInterval, hasCharge ? effChargeS : 0);
    const singleShotReloadCycle = (effMagCap === 1 && ammoModel === 'standard')
      ? ((res.effectiveReloadS || 0) + (hasCharge ? effChargeS : 0) + 0.35)
      : 0;
    cycleTime = Math.max(cycleTime, perShotCycle, singleShotReloadCycle);

    const multiMult = getWeaponMultiTargetMult(weapon, tier);

    // Expendable weapons: cooldown governs sustained kill rate!
    if (ammoModel === 'expendable') {
      const expCd = context.expendableCooldownS || 70;
      const expTubes = context.expendableTubes || 2;
      const killsPerCall = (expTubes * effMagCap / Math.max(0.5, res.shotsToKill)) * multiMult;
      const sustainedCycle = expCd / Math.max(0.2, killsPerCall);
      if (tier === 'antiTank') {
        cycleTime = cycleTime * 0.45 + sustainedCycle * 0.55;
      } else {
        cycleTime = Math.max(cycleTime, sustainedCycle * 0.90);
      }
    }

    // Tap-ignite & move on correction for Fire/Gas DoT weapons against low-HP chaff
    let effectiveShots = res.shotsToKill;
    if (tier === 'chaff' && weapon.dot && weapon.dot.dps >= 50 && enemy.main_hp <= 300) {
      const dotPen = HD2Calc.getArmorPenResult(weapon.dot.ap, enemy.main_av);
      if (dotPen.mult > 0) {
        const emberDmg = weapon.dot.dps * dotPen.mult * 2.3;
        if (emberDmg >= enemy.main_hp * 0.65) {
          const tapTime = res.isContinuous ? 0.35 : Math.max(shotInterval, 0.25);
          const tapShots = res.isContinuous ? 3.5 : Math.min(res.shotsToKill, 2);
          cycleTime = cycleTime * 0.55 + Math.min(cycleTime, tapTime) * 0.45;
          effectiveShots = res.shotsToKill * 0.55 + Math.min(res.shotsToKill, tapShots) * 0.45;
        }
      }
    }

    // 2. Kills per second (KPS)
    const effKpsMult = (ammoModel === 'expendable' && tier !== 'antiTank') ? 1.0 : multiMult;
    let kps = (1 / Math.max(0.15, cycleTime)) * effKpsMult;

    // 3. Kills per magazine (log-smoothed)
    let killsPerMag = ammoModel === 'infinite'
      ? (tier === 'chaff' ? 28 : tier === 'medium' ? 9 : 2.5)
      : (effMagCap / Math.max(0.5, effectiveShots)) * multiMult;
    if (ammoModel === 'heat') {
      killsPerMag = Math.max(killsPerMag, tier === 'chaff' ? 18 : tier === 'medium' ? 6.5 : 2.2);
    }
    const magFactor = Math.log1p(Math.min(killsPerMag, 45));

    // 4. Resupply sustain (log-smoothed, includes Supply Pack synergy multiplier)
    let resupplyKills = 0;
    const effResupplyRds = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2')
      ? Math.max(1, Math.round((res.resupplyRounds || 0) / 7))
      : (res.resupplyRounds || 0);
    if (ammoModel === 'infinite') {
      resupplyKills = tier === 'chaff' ? 90 : tier === 'medium' ? 25 : 7;
    } else if (ammoModel === 'heat') {
      resupplyKills = Math.max(
        (res.killsPerResupply || 0) * multiMult,
        tier === 'chaff' ? 75 : tier === 'medium' ? 22 : 6.5
      );
    } else if (ammoModel === 'expendable') {
      const tubesPerMin = (60 / Math.max(30, context.expendableCooldownS || 70)) * (context.expendableTubes || 2);
      resupplyKills = tubesPerMin * (effMagCap / Math.max(0.5, effectiveShots)) * multiMult * 2.0;
    } else {
      const supMult = context.supplySustainMult || 1.0;
      resupplyKills = (effResupplyRds / Math.max(0.5, effectiveShots)) * multiMult * supMult;
    }
    const sustainFactor = Math.log1p(Math.min(resupplyKills, 150));
    const rangePen = res._rangePenalty !== undefined ? res._rangePenalty : 1.0;

    // Weighted combination per PLAN.md
    if (tier === 'chaff') {
      // KPS 45% + Mag 30% + Sustain 25%
      return ((Math.pow(kps, 0.80) * 0.45) + (magFactor * 0.30) + (sustainFactor * 0.25)) * rangePen;
    }
    if (tier === 'medium') {
      // KPS 50% + Mag 25% + Sustain 25% (single-shot heavy rockets with <= 6 resupply kills shouldn't dominate medium!)
      const medSlowPenalty = killTime > 3.5 ? (1 / (1 + (killTime - 3.5) * 0.16)) : 1.0;
      const lowAmmoPenalty = (effMagCap === 1 && resupplyKills < 8) ? 0.58 : 1.0;
      return ((Math.pow(kps, 0.85) * 0.50) + (magFactor * 0.25) + (sustainFactor * 0.25)) * medSlowPenalty * lowAmmoPenalty * rangePen;
    }
    // antiTank: blend First-Target Deletion Speed (60%) + Multi-Heavy Sustained Cycle (40%) + Sustain!
    // Use +2.2s offset so 3s charge weapons (Quasar / Railgun Unsafe) score realistically (~7.5-8.5) just behind instant launchers (~9.0-9.5).
    const firstKillSpeed = 1 / (killTime + 2.2);
    const sustainedCycleSpeed = 1 / (Math.max(1.0, cycleTime) + 2.5);
    const atSpeedScore = firstKillSpeed * 0.62 + sustainedCycleSpeed * 0.38;
    const atSlowGate = killTime > 8.0 ? (1 / (1 + (killTime - 8.0) * 0.18)) : 1.0;
    // Slight penalty for ultra-short-range lobbed AT pistols (e.g. Ultimatum 2-shot arc) vs true long-range AT launchers
    const atRangeBonus = (weapon.slot === 'secondary' && (weapon.projectile.initial_velocity_ms || 0) < 80) ? 0.80 : 1.0;
    return ((Math.pow(atSpeedScore, 0.72) * 1.95) + (magFactor * 0.15) + (sustainFactor * 0.25)) * atSlowGate * rangePen * atRangeBonus;
  }

  /**
   * Compute raw score of a weapon across a faction's tier benchmarks (weighted weakspot vs body).
   */
  function computeWeaponTierRaw(weapon, tierTargets, enemyMap, aimWeight, simOpts, armorChains, context) {
    if (!tierTargets || tierTargets.length === 0) return 0;
    let totalWeight = 0;
    let weightedSum = 0;

    for (const t of tierTargets) {
      const enemy = enemyMap.get(t.enemyId);
      if (!enemy) continue;
      const w = t.weight || 1;
      totalWeight += w;

      const weakRes = simWeaponVsPart(weapon, enemy, t.weakspotPartId, false, t.distance, simOpts, armorChains);
      const bodyRes = simWeaponVsPart(weapon, enemy, t.bodyPartId, Boolean(t.twoStageOuterId), t.distance, simOpts, armorChains);

      const sWeak = scoreSingleTargetResult(weapon, enemy, weakRes, context.tier, context);
      const sBody = scoreSingleTargetResult(weapon, enemy, bodyRes, context.tier, context);

      const blended = sWeak * aimWeight + sBody * (1 - aimWeight);
      weightedSum += blended * w;
    }
    return totalWeight > 0 ? (weightedSum / totalWeight) : 0;
  }

  /**
   * Weapon Wave Clear (crisis area wipe — deliberately separated from single-target chaff!)
   */
  function computeWeaponWaveClear(weapon) {
    const proj = weapon.projectile || {};
    const exp = weapon.explosion;
    let areaScore = 0;
    let depthScore = 0;
    let availScore = 0;

    // Spray flamethrowers: sustained ground fire pools + penetrating stream
    if (proj.damage_type === 'Spray') {
      if (proj.element === 'fire' || (weapon.statuses && weapon.statuses.includes('Fire'))) {
        return weapon.id === 'b_flam_80_cremator' ? 7.8
          : weapon.id === 'flam_40_flamethrower' ? 7.0
          : weapon.id === 'flam_66_torcher' ? 6.0
          : 4.5; // P-72 Crisper
      }
      return 4.5; // TX-41 Sterilizer (gas wave denial)
    }

    // Explosive / Shrapnel / Explosion-Arc weapons
    const hasExp = exp && exp.inner_damage >= 50 && exp.outer_radius_m >= 2.0;
    const hasExpArc = Boolean(weapon.explosion_arc);
    const hasShrap = Boolean(weapon.shrapnel && weapon.shrapnel.count >= 8);

    if (hasExp || hasExpArc || hasShrap) {
      const rOut = exp ? Math.max(exp.inner_radius_m || 0, exp.outer_radius_m || 0) : 6;
      const rIn = exp ? (exp.inner_radius_m || 1) : 3;
      const effR = rIn * 0.65 + rOut * 0.35;
      const burstArea = Math.PI * effR * effR * (hasShrap ? 1.45 : 1.0) * (hasExpArc ? 1.5 : 1.0);
      areaScore = clamp(Math.log1p(burstArea) / Math.log1p(350) * 10, 0, 10);

      const dmg = (exp ? exp.inner_damage : 0) + (hasExpArc ? weapon.explosion_arc.standard_damage * 2 : 0) + (hasShrap ? weapon.shrapnel.standard_damage * 4 : 0);
      const ap = Math.max(exp ? exp.inner_ap : 0, hasExpArc ? weapon.explosion_arc.ap : 0, proj.ap || 0);
      depthScore = clamp((Math.log1p(dmg) / Math.log1p(1200)) * 7.5 + (ap >= 3 ? 2.0 : ap >= 2 ? 1.0 : 0.3), 0, 10);

      const fireCadence = weapon.mag_capacity >= 8 ? 8.5
        : weapon.mag_capacity >= 4 ? 7.2
        : weapon.ammo_model === 'expendable' ? 5.2
        : 5.8;
      availScore = fireCadence;

      let raw = areaScore * 0.45 + depthScore * 0.35 + availScore * 0.20;
      // Special boost for massive cluster/napalm support launchers
      if (weapon.id.startsWith('rl_77_airburst')) raw = Math.max(raw, 8.8);
      if (weapon.id === 'eat_700_expendable_napalm') raw = Math.max(raw, 7.6);
      if (weapon.id === 'gl_28_belt_fed_grenade_launcher') raw = Math.max(raw, 8.2);
      if (weapon.id === 'gl_21_grenade_launcher') raw = Math.max(raw, 7.6);
      if (weapon.id === 'gl_52_de_escalator') raw = Math.max(raw, 7.8);
      return round1(clamp(raw, 0, 9.2));
    }

    // Arc weapons: multi-chain wave pressure
    if (proj.damage_type === 'Arc') {
      return weapon.id === 'arc_3_arc_thrower' ? 5.2 : 4.5;
    }

    // Heavy belt-fed / high-capacity MGs can suppress a wave somewhat, single-target rifles stay low
    if (weapon.slot === 'support' && weapon.mag_capacity >= 150) {
      return weapon.id === 'm_1000_maxigun' ? 6.2
        : weapon.id === 'm_105_stalwart' ? 5.4
        : weapon.id === 'mg_43_machine_gun' ? 5.0
        : 4.6;
    }
    if (weapon.category === 'shotgun' && weapon.dot && weapon.dot.type === 'Fire') {
      return 4.6; // Incendiary shotguns can carpet-ignite packs
    }
    if (weapon.category === 'shotgun') return 2.4;
    return 1.4; // Pure single-target rifle/SMG/marksman/pistol cannot hold a crisis breach alone
  }

  /**
   * Weapon Demolition score (faction-specific + Illuminate Warp Ship Route A/B metadata).
   */
  function computeWeaponDemolition(weapon, faction, enemyMap, simOpts, pierceShieldSet) {
    const demo = weapon.demo || 0;
    const isPierce = pierceShieldSet.has(weapon.id) || demo >= 50;
    const totalAmmo = weapon.ammo_model === 'infinite'
      ? 99
      : (weapon.ammo_model === 'expendable' ? weapon.mag_capacity : (weapon.mag_capacity + (weapon.spare_rounds || 0)));
    const sustainMult = clamp(Math.log1p(totalAmmo) / Math.log1p(30), 0.35, 1.0);

    // Illuminate Warp Ship shield-break TTK (Route B component 1)
    let shieldBreakTtk = null;
    const warpShip = enemyMap.get('warp_ship');
    if (warpShip) {
      const shieldPart = warpShip.parts.find(p => p.id === 'shield');
      if (shieldPart) {
        const sRes = HD2Calc.simulateEngagement(weapon, warpShip, shieldPart, Object.assign({}, simOpts, { distance: 25 }));
        if (sRes && sRes.shotsToKill && sRes.ttkWithReload !== null) {
          shieldBreakTtk = sRes.ttkWithReload;
        }
      }
    }

    const canCloseDoor = demo >= 20;
    let routeAScore = 0;
    if (isPierce) {
      routeAScore = weapon.id === 'gp_20_ultimatum' ? 7.2
        : weapon.id === 'eat_411_leveller' ? 7.0
        : 7.5;
    }

    // Individual weapon's self-contained Route B score (can it break shield AND close door?)
    let routeBScore = 0;
    if (canCloseDoor && shieldBreakTtk !== null) {
      const speedScore = clamp(9.5 - shieldBreakTtk * 0.55, 2.5, 9.5);
      routeBScore = round1(speedScore * (0.6 + 0.4 * sustainMult));
    }

    let score = 0;
    if (faction === 'terminids') {
      // Bug holes (Demo 20, 55%) + Bile Titan hole (Demo 40, 45%)
      const holePart = demo >= 20 ? (5.5 * (0.45 + 0.55 * sustainMult)) : 0;
      const titanPart = demo >= 40 ? (4.5 * (0.55 + 0.45 * sustainMult)) : 0;
      score = holePart + titanPart;
    } else if (faction === 'automatons') {
      // Vent close (Demo 20) vs Direct Shell Fab destroy (Demo 30-40) + Detector/Jammer (Demo 50)
      const fabPart = demo >= 40 ? (7.2 * (0.55 + 0.45 * sustainMult))
        : demo >= 30 ? (5.8 * (0.50 + 0.50 * sustainMult))
        : demo >= 20 ? (4.2 * (0.50 + 0.50 * sustainMult))
        : 0;
      const towerPart = demo >= 50 ? 2.8 : 0;
      score = fabPart + towerPart;
    } else {
      // Illuminate single-weapon preview (loadout aggregation combines best shield-breaker + best door-closer!)
      score = Math.min(10, Math.max(routeAScore, routeBScore) + 0.30 * Math.min(routeAScore, routeBScore));
      // Even if weapon only breaks shields fast or only closes doors, give small partial preview score
      if (score === 0 && canCloseDoor) score = round1(3.8 * sustainMult);
    }

    return {
      score: round1(clamp(score, 0, 10)),
      demo,
      canCloseDoor,
      isPierceShield: isPierce,
      routeAScore: round1(routeAScore),
      shieldBreakTtk: shieldBreakTtk !== null ? Number(shieldBreakTtk.toFixed(2)) : null,
      doorCloseScore: canCloseDoor ? round1(clamp(6.0 + 4.0 * sustainMult, 0, 10)) : 0
    };
  }

  /**
   * Weapon Crowd Control (hard status CC + physical stun/push).
   */
  function computeWeaponCC(weapon) {
    const statuses = weapon.statuses || [];
    const stun = weapon.stun || 0;
    const push = weapon.push || 0;
    let score = 0;

    if (statuses.some(s => /Gas_Confusion|^Gas$/i.test(s))) score = Math.max(score, 8.2);
    if (statuses.some(s => /Stun/i.test(s))) score = Math.max(score, 7.6);
    if (statuses.some(s => /Fire_Panic|FlamerSlowed/i.test(s))) score = Math.max(score, 5.2);
    if (weapon.projectile && weapon.projectile.damage_type === 'Arc') score = Math.max(score, 7.8);
    if (weapon.explosion_arc) score = Math.max(score, 7.4);

    // Physical stagger / push (e.g. Cookout, Punisher, Halt, Dominator, Autocannon, Concussive)
    const physRaw = (stun * 0.085) + (push * 0.055);
    const physScore = clamp(physRaw, 0, 6.2);
    score = Math.max(score, physScore);

    return round1(clamp(score, 0, 10));
  }

  /**
   * Weapon Anti-Air capability tag (for diagnostics).
   */
  function getWeaponAntiAirRating(weapon) {
    const proj = weapon.projectile || {};
    const maxR = proj.max_range_m || 999;
    const vel = proj.initial_velocity_ms || 0;
    if (maxR < 60 || proj.damage_type === 'Spray' || proj.damage_type === 'Arc') return 0;
    const ap = Math.max(proj.ap || 0, weapon.explosion ? (weapon.explosion.inner_ap || 0) : 0);
    if (ap >= 4 && vel >= 250) return 2; // Strong AA (Autocannon, AMR, Laser Cannon, HMG, Railgun, Quasar, Spear, WASP)
    if (ap >= 3 && vel >= 220) return 1; // Moderate AA (medium-pen rifles/MGs, Eruptor, Scorcher, Purifier)
    return 0;
  }

  /**
   * Score a throwable across all 8 dimensions.
   */
  function scoreThrowable(th, faction, tagsData, armorMods) {
    const tagCfg = (tagsData && tagsData.throwables && tagsData.throwables[th.id]) || {};
    const fs = tagCfg.functional_scores || {};
    const tags = tagCfg.tags || [];
    const cap = (th.max_count || 4) + (armorMods.grenadeCapAdd || 0);
    const capMult = clamp(cap / 4, 0.7, 1.5);
    const exp = th.explosion || {};
    const dmg = exp.inner_damage || 0;
    const rOut = exp.outer_radius_m || 0;
    const ap = th.ap || 0;
    const demo = th.demo || 0;
    const statuses = th.statuses || [];

    // Chaff / Medium / AntiTank
    let chaff = fs.chaff !== undefined ? fs.chaff : (dmg >= 150 && rOut >= 5 ? clamp(3.0 + (rOut / 10) * 2.5 * capMult, 0, 6.5) : 0);
    let medium = fs.medium !== undefined ? fs.medium : (dmg >= 300 && ap >= 3 ? clamp(3.0 + (dmg / 800) * 2.5, 0, 6.5) : 0);
    let antiTank = fs.antiTank !== undefined ? fs.antiTank : (ap >= 5 && dmg >= 1500 ? 7.5 : ap >= 4 && dmg >= 800 ? 3.5 : 0);

    // Wave Clear
    let waveClear = fs.waveClear !== undefined ? fs.waveClear : 0;
    if (waveClear === 0 && (dmg >= 100 || statuses.includes('Fire') || statuses.includes('Gas'))) {
      const area = Math.PI * rOut * rOut;
      const fireBonus = statuses.includes('Fire') ? 2.2 : 0;
      waveClear = clamp((Math.log1p(area) / Math.log1p(450)) * 5.2 * Math.min(1.25, capMult) + fireBonus, 0, 7.8);
    }

    // Demolition (faction-specific + Illuminate pierce check)
    const isPierce = tags.includes('pierce_shield_spawner');
    const canCloseDoor = demo >= 20;
    let routeAScore = isPierce ? clamp(6.8 * Math.min(1.25, capMult), 0, 8.5) : 0;
    let demoScore = 0;
    if (faction === 'terminids') {
      const hole = demo >= 20 ? clamp(5.5 * Math.min(1.3, capMult), 0, 7.2) : 0;
      const titan = demo >= 40 ? 2.8 : 0;
      demoScore = hole + titan;
    } else if (faction === 'automatons') {
      demoScore = demo >= 40 ? clamp(6.8 * Math.min(1.25, capMult), 0, 8.5)
        : demo >= 30 ? clamp(5.5 * Math.min(1.25, capMult), 0, 7.2)
        : demo >= 20 ? clamp(4.2 * Math.min(1.25, capMult), 0, 5.5)
        : 0;
      if (th.id === 'g_123_thermite') demoScore = Math.max(demoScore, clamp(7.5 * Math.min(1.2, capMult), 0, 8.8));
    } else {
      demoScore = isPierce ? routeAScore : (canCloseDoor ? clamp(4.5 * Math.min(1.25, capMult), 0, 6.0) : 0);
    }

    // CC
    let cc = fs.cc !== undefined ? fs.cc : 0;
    if (cc === 0) {
      if (statuses.some(s => /Stun/i.test(s))) cc = 8.0;
      else if (statuses.some(s => /Gas/i.test(s))) cc = 8.2;
      else if ((th.stun || 0) >= 30) cc = 3.5;
    }

    const mobilityEscape = fs.mobilityEscape !== undefined ? fs.mobilityEscape : 0;
    const survivability = fs.survivability !== undefined ? fs.survivability : 0;

    return {
      id: th.id,
      name_zh: th.name_zh,
      kind: 'throwable',
      scores: {
        chaff: round1(clamp(chaff, 0, 10)),
        medium: round1(clamp(medium, 0, 10)),
        antiTank: round1(clamp(antiTank, 0, 10)),
        waveClear: round1(clamp(waveClear, 0, 10)),
        demolition: round1(clamp(demoScore, 0, 10)),
        cc: round1(clamp(cc, 0, 10)),
        mobilityEscape: round1(clamp(mobilityEscape, 0, 10)),
        survivability: round1(clamp(survivability, -4, 10))
      },
      meta: {
        demo,
        canCloseDoor,
        isPierceShield: isPierce,
        routeAScore: round1(routeAScore),
        doorCloseScore: canCloseDoor ? round1(clamp(6.0 * Math.min(1.3, capMult), 0, 8.2)) : 0,
        antiAir: tags.includes('anti_air') ? 2 : tags.includes('anti_air_light') ? 1 : 0,
        tags,
        notes: tagCfg.notes || ''
      }
    };
  }

  /**
   * Score a non-support-weapon stratagem (orbital / eagle / sentry / backpack / vehicle).
   */
  function scoreNonSupportStratagem(st, faction, tagsData, shipParams) {
    const tagCfg = (tagsData && tagsData.stratagems && tagsData.stratagems[st.id]) || {};
    const fs = tagCfg.functional_scores || {};
    const tags = tagCfg.tags || [];
    const isNonLethal = tags.includes('non_lethal_strike');

    const baseCd = Math.max(15, st.cooldown_s || 120);
    const effCd = baseCd * shipParams.cooldownMult;
    const uses = st.uses ? (st.uses + (st.category === 'eagle' ? shipParams.eagleExtraUse : 0)) : null;

    // Effective availability factor (0.65 .. 1.15)
    let availMult = 1.0;
    if (st.category === 'eagle') {
      // Eagle rearms ~100-120s for `uses` charges
      const effRearm = (st.rearm_cooldown_s || 120) * shipParams.cooldownMult;
      const callsPerMin = (uses || 2) / ((effRearm + (uses || 2) * 10) / 60);
      availMult = clamp(0.75 + callsPerMin * 0.16, 0.78, 1.12);
    } else if (st.category === 'sentry_defense') {
      availMult = shipParams.isMax ? 1.08 : 0.92;
    } else if (uses && uses <= 3) {
      // Limited total uses (e.g. Orbital Laser 3 uses, Exosuits)
      availMult = 0.88;
    } else {
      availMult = clamp(1.12 - (effCd / 480) * 0.30, 0.80, 1.10);
    }

    // Compute baseline scores from Wiki numbers when not explicitly given in functional_scores
    const dmg = st.max_damage || 0;
    const ap = st.ap || 0;
    const rOut = st.outer_radius_m || 0;
    const bombs = (st.num_bombs || 1) * (st.num_salvos || 1);
    const demo = st.demo || 0;

    let chaff = fs.chaff !== undefined ? fs.chaff : 0;
    let medium = fs.medium !== undefined ? fs.medium : 0;
    let antiTank = fs.antiTank !== undefined ? fs.antiTank : 0;
    let waveClear = fs.waveClear !== undefined ? fs.waveClear : 0;

    if (!isNonLethal && dmg > 0) {
      if (fs.chaff === undefined && (st.category === 'sentry_defense' || st.category === 'vehicle')) {
        chaff = clamp((Math.log1p(dmg) / Math.log1p(500)) * 5.5, 0, 7.5);
      }
      if (fs.medium === undefined && ap >= 3) {
        medium = clamp((Math.log1p(dmg) / Math.log1p(1500)) * 6.5, 0, 7.5);
      }
      if (fs.antiTank === undefined && ap >= 5 && dmg >= 500) {
        antiTank = clamp((Math.log1p(dmg) / Math.log1p(4000)) * 8.0, 0, 9.0);
      }
      if (fs.waveClear === undefined && rOut >= 3) {
        const totalArea = Math.PI * rOut * rOut * Math.min(bombs, 12);
        waveClear = clamp((Math.log1p(totalArea) / Math.log1p(1800)) * 8.5, 0, 9.0);
      }
    }

    // Apply ship upgrade scaling gently to combat/waveClear
    if (st.category === 'eagle' || st.category === 'orbital' || st.category === 'sentry_defense') {
      chaff = clamp(chaff * availMult, 0, 10);
      medium = clamp(medium * availMult, 0, 10);
      antiTank = clamp(antiTank * availMult, 0, 10);
      waveClear = clamp(waveClear * Math.min(1.06, availMult), 0, 10);
    }

    // Demolition (faction-specific + Illuminate Route A pierce)
    const isPierce = tags.includes('pierce_shield_spawner');
    let routeAScore = 0;
    if (isPierce) {
      if (st.category === 'eagle') routeAScore = clamp(7.8 * availMult, 0, 8.8);
      else if (st.id === 'orbital_precision_strike' || st.id === 'orbital_gas_strike') routeAScore = clamp(8.2 * availMult, 0, 8.8);
      else if (st.id === 'orbital_laser') routeAScore = 7.4; // 3 uses limit
      else if (st.id === 'portable_hellbomb') routeAScore = 8.4;
      else routeAScore = clamp(7.4 * availMult, 0, 8.5);
    }

    let demolition = fs.demolition !== undefined ? fs.demolition : 0;
    if (fs.demolition === undefined && !isNonLethal) {
      if (faction === 'terminids') {
        const hole = demo >= 20 ? 4.8 * availMult : 0;
        const titan = demo >= 40 ? 4.2 * availMult : 0;
        demolition = hole + titan;
      } else if (faction === 'automatons') {
        const fab = demo >= 40 ? 6.5 * availMult : demo >= 30 ? 5.2 * availMult : 0;
        const tower = demo >= 50 ? 3.2 * availMult : 0;
        demolition = fab + tower;
      } else {
        demolition = isPierce ? routeAScore : (demo >= 30 ? 4.0 * availMult : 0);
      }
    } else if (faction === 'illuminate' && isPierce && fs.demolition !== undefined) {
      demolition = Math.max(fs.demolition, routeAScore);
    }

    // CC
    let cc = fs.cc !== undefined ? fs.cc : 0;
    if (cc === 0 && !isNonLethal) {
      const sts = st.statuses || [];
      if (sts.some(s => /Stun/i.test(s))) cc = 7.5;
      else if (sts.some(s => /Gas/i.test(s))) cc = 8.0;
      else if ((st.stun || 0) >= 50) cc = 3.5;
    }

    const mobilityEscape = fs.mobilityEscape !== undefined ? fs.mobilityEscape : 0;
    const survivability = fs.survivability !== undefined ? fs.survivability : 0;

    return {
      id: st.id,
      name_zh: st.name_zh,
      kind: 'stratagem',
      category: st.category,
      is_backpack: Boolean(st.is_backpack || st.category === 'backpack'),
      scores: {
        chaff: round1(clamp(chaff, 0, 10)),
        medium: round1(clamp(medium, 0, 10)),
        antiTank: round1(clamp(antiTank, 0, 10)),
        waveClear: round1(clamp(waveClear, 0, 10)),
        demolition: round1(clamp(demolition, 0, 10)),
        cc: round1(clamp(cc, 0, 10)),
        mobilityEscape: round1(clamp(mobilityEscape, -3, 10)),
        survivability: round1(clamp(survivability, -3, 10))
      },
      meta: {
        demo,
        canCloseDoor: demo >= 20 && !isNonLethal,
        isPierceShield: isPierce,
        routeAScore: round1(routeAScore),
        shieldBreakTtk: tags.includes('shield_stripper') ? 1.5 : null,
        doorCloseScore: (demo >= 20 && !isNonLethal) ? round1(clamp(5.5 * availMult, 0, 7.5)) : 0,
        antiAir: tags.includes('anti_air') ? 2 : tags.includes('anti_air_light') ? 1 : 0,
        synergy: tagCfg.synergy || null,
        tags,
        notes: tagCfg.notes || ''
      }
    };
  }

  /**
   * Apply manual rating_overrides.json (set / add) cleanly.
   */
  function applyOverrides(itemScoreObj, overridesSection) {
    if (!overridesSection || !overridesSection[itemScoreObj.id]) return itemScoreObj;
    const ov = overridesSection[itemScoreObj.id];
    if (ov.set) {
      for (const k of Object.keys(ov.set)) {
        if (AXIS_IDS.includes(k)) {
          itemScoreObj.scores[k] = round1(clamp(ov.set[k], 0, 10));
        }
      }
    }
    if (ov.add) {
      for (const k of Object.keys(ov.add)) {
        if (AXIS_IDS.includes(k)) {
          itemScoreObj.scores[k] = round1(clamp((itemScoreObj.scores[k] || 0) + ov.add[k], 0, 10));
        }
      }
    }
    if (ov.reason) {
      itemScoreObj.meta = itemScoreObj.meta || {};
      itemScoreObj.meta.overrideReason = ov.reason;
    }
    return itemScoreObj;
  }

  /**
   * Score ALL weapons, throwables, and stratagems for a given faction & configuration.
   * Accepts swappable `config.benchmarks` for future custom benchmark target UI.
   */
  function scoreAllEquipment(datasets, config = {}) {
    const faction = config.faction || 'terminids';
    const aimPresetObj = AIM_PRESETS[config.aimPreset] || AIM_PRESETS.practical;
    const aimWeight = typeof config.weakspotWeight === 'number'
      ? clamp(config.weakspotWeight, 0, 1)
      : aimPresetObj.weakspotWeight;
    const shipParams = getShipParams(config.shipUpgrades || 'max');
    const benchmarks = (config.benchmarks && config.benchmarks[faction])
      ? config.benchmarks[faction]
      : DEFAULT_BENCHMARKS[faction];

    const weapons = (datasets.weaponsData && datasets.weaponsData.weapons) || [];
    const enemies = (datasets.enemiesData && datasets.enemiesData.enemies) || [];
    const throwables = (datasets.throwablesData && datasets.throwablesData.throwables) || [];
    const stratagems = (datasets.stratagemsData && datasets.stratagemsData.stratagems) || [];
    const tagsData = datasets.stratagemTags || {};
    const armorChains = datasets.armorChains || {};
    const overrides = datasets.ratingOverrides || {};

    const enemyMap = new Map(enemies.map(e => [e.id, e]));
    const pierceShieldSet = new Set(tagsData.pierce_shield_weapons || []);

    // Armor passive modifiers (optional during full catalog scoring, active during loadout eval)
    const armorMods = config.armorMods || {};
    const supplySustainMult = config.supplySustainMult || 1.0;

    // Step 1: Compute raw chaff/medium/antiTank metrics for all weapons (to establish P95 normalization ceilings)
    const rawTable = weapons.map(w => {
      const isPrimary = w.slot === 'primary';
      const isSecondary = w.slot === 'secondary';
      const reloadMult = isPrimary
        ? (armorMods.primaryReloadMult || 1.0)
        : isSecondary ? (armorMods.secondaryReloadMult || 1.0) : 1.0;
      const spareMagsMult = (armorMods.spareMagsMult || 1.0);
      const simOpts = {
        superiorPacking: shipParams.superiorPacking,
        reloadMult,
        spareMagsMult,
        includeExplosion: true,
        includeDot: true
      };

      const expCd = w.id === 'eat_17_expendable_anti_tank' ? 70 * shipParams.cooldownMult
        : w.id === 'mls_4x_commando' ? 120 * shipParams.cooldownMult
        : w.id === 'eat_700_expendable_napalm' ? 140 * shipParams.cooldownMult
        : w.id === 'eat_411_leveller' ? 180 * shipParams.cooldownMult
        : 120 * shipParams.cooldownMult;
      const expTubes = w.id === 'eat_17_expendable_anti_tank' ? 2 : 1;
      // Supply Pack helps primary, secondary, and NON-backpack support weapons
      const weaponSupMult = (w.requires_backpack ? 1.0 : supplySustainMult);

      const baseCtx = {
        expendableCooldownS: expCd,
        expendableTubes: expTubes,
        supplySustainMult: weaponSupMult
      };

      const rawChaff = computeWeaponTierRaw(w, benchmarks.chaff, enemyMap, aimWeight, simOpts, armorChains, Object.assign({ tier: 'chaff' }, baseCtx));
      const rawMedium = computeWeaponTierRaw(w, benchmarks.medium, enemyMap, aimWeight, simOpts, armorChains, Object.assign({ tier: 'medium' }, baseCtx));
      const rawAT = computeWeaponTierRaw(w, benchmarks.antiTank, enemyMap, aimWeight, simOpts, armorChains, Object.assign({ tier: 'antiTank' }, baseCtx));

      return { weapon: w, simOpts, rawChaff, rawMedium, rawAT };
    });

    // Establish P95 ceilings (always use baseline weapons without Supply Pack inflation if caller passed fixed ceilings)
    const p95Chaff = (config.ceilings && config.ceilings.chaff) || percentile(rawTable.map(r => r.rawChaff), 0.95);
    const p95Medium = (config.ceilings && config.ceilings.medium) || percentile(rawTable.map(r => r.rawMedium), 0.95);
    const p95AT = (config.ceilings && config.ceilings.antiTank) || percentile(rawTable.map(r => r.rawAT), 0.95);

    const weaponScores = {};
    for (const row of rawTable) {
      const w = row.weapon;
      const demoInfo = computeWeaponDemolition(w, faction, enemyMap, row.simOpts, pierceShieldSet);
      const waveClear = computeWeaponWaveClear(w);
      const cc = computeWeaponCC(w);

      // Mobility/Escape delta from weapon traits (ergonomics goes into handling diagnostic, NOT here!)
      let mobEsc = 0;
      if (w.one_handed) mobEsc += 2.2;
      if (w.stationary_reload) mobEsc -= 1.8;

      // Self-damage risk (will be mitigated by matching armor passive at loadout level)
      let selfRiskType = null;
      let selfRiskPenalty = 0;
      if (w.id === 'las_17_double_edge_sickle') {
        selfRiskType = 'fire'; selfRiskPenalty = 1.6;
      } else if (w.self_damage_risk) {
        if (w.projectile && w.projectile.damage_type === 'Spray') {
          selfRiskType = 'fire'; selfRiskPenalty = 1.2;
        } else if (w.explosion && w.explosion.inner_radius_m >= 2.0) {
          selfRiskType = 'explosive'; selfRiskPenalty = 1.4;
        } else {
          selfRiskType = 'explosive'; selfRiskPenalty = 1.0;
        }
      }

      const obj = {
        id: w.id,
        name_zh: w.name_zh,
        kind: 'weapon',
        slot: w.slot,
        category: w.category,
        scores: {
          chaff: normalizeP95(row.rawChaff, p95Chaff, 0.90),
          medium: normalizeP95(row.rawMedium, p95Medium, 0.92),
          antiTank: normalizeP95(row.rawAT, p95AT, 0.92),
          waveClear,
          demolition: demoInfo.score,
          cc,
          mobilityEscape: round1(mobEsc),
          survivability: round1(-selfRiskPenalty)
        },
        meta: {
          demo: demoInfo.demo,
          canCloseDoor: demoInfo.canCloseDoor,
          isPierceShield: demoInfo.isPierceShield,
          routeAScore: demoInfo.routeAScore,
          shieldBreakTtk: demoInfo.shieldBreakTtk,
          doorCloseScore: demoInfo.doorCloseScore,
          antiAir: getWeaponAntiAirRating(w),
          ergonomics: w.ergonomics || 50,
          oneHanded: Boolean(w.one_handed),
          stationaryReload: Boolean(w.stationary_reload),
          requiresBackpack: Boolean(w.requires_backpack),
          ammoModel: w.ammo_model || 'standard',
          selfRiskType,
          selfRiskPenalty
        }
      };

      applyOverrides(obj, overrides.weapons);
      weaponScores[w.id] = obj;
    }

    // Step 2: Score Throwables
    const throwableScores = {};
    for (const th of throwables) {
      const obj = scoreThrowable(th, faction, tagsData, armorMods);
      applyOverrides(obj, overrides.throwables);
      throwableScores[th.id] = obj;
    }

    // Step 3: Score Stratagems (support weapons reuse weaponScores; others use stratagem scorer)
    const supportMap = tagsData.support_weapon_map || {};
    const stratagemScores = {};
    for (const st of stratagems) {
      let obj = null;
      if (st.category === 'support_weapon' && supportMap[st.id]) {
        const linkedIds = supportMap[st.id].filter(id => Boolean(weaponScores[id]));
        if (linkedIds.length > 0) {
          const linkedObjs = linkedIds.map(id => weaponScores[id]);
          // Multi-mode support weapons (e.g. Autocannon APHET + Flak, Railgun Safe + Unsafe) take best mode per axis!
          const bestScores = {};
          for (const ax of AXIS_IDS) {
            bestScores[ax] = round1(Math.max(...linkedObjs.map(o => o.scores[ax])));
          }
          const primaryLink = linkedObjs[0];
          const bestShieldTtk = linkedObjs
            .map(o => o.meta.shieldBreakTtk)
            .filter(v => v !== null);
          obj = {
            id: st.id,
            name_zh: st.name_zh,
            kind: 'stratagem',
            category: 'support_weapon',
            is_backpack: Boolean(st.is_backpack || linkedObjs.some(o => o.meta.requiresBackpack)),
            linkedWeaponIds: linkedIds,
            scores: bestScores,
            meta: {
              demo: Math.max(...linkedObjs.map(o => o.meta.demo || 0)),
              canCloseDoor: linkedObjs.some(o => o.meta.canCloseDoor),
              isPierceShield: linkedObjs.some(o => o.meta.isPierceShield),
              routeAScore: Math.max(...linkedObjs.map(o => o.meta.routeAScore || 0)),
              shieldBreakTtk: bestShieldTtk.length ? Math.min(...bestShieldTtk) : null,
              doorCloseScore: Math.max(...linkedObjs.map(o => o.meta.doorCloseScore || 0)),
              antiAir: Math.max(...linkedObjs.map(o => o.meta.antiAir || 0)),
              ergonomics: primaryLink.meta.ergonomics,
              stationaryReload: primaryLink.meta.stationaryReload,
              requiresBackpack: Boolean(st.is_backpack || linkedObjs.some(o => o.meta.requiresBackpack)),
              ammoModel: primaryLink.meta.ammoModel,
              selfRiskType: primaryLink.meta.selfRiskType,
              selfRiskPenalty: primaryLink.meta.selfRiskPenalty,
              notes: `支援武器（對應 ${linkedObjs.map(o => o.name_zh).join('／')}，多模式自動取最佳表現）`
            }
          };
        }
      }
      if (!obj) {
        obj = scoreNonSupportStratagem(st, faction, tagsData, shipParams);
      }
      applyOverrides(obj, overrides.stratagems);
      stratagemScores[st.id] = obj;
    }

    return {
      faction,
      aimPreset: aimPresetObj.id,
      aimWeight,
      shipUpgrades: shipParams.isMax ? 'max' : 'basic',
      ceilings: { chaff: p95Chaff, medium: p95Medium, antiTank: p95AT },
      weapons: weaponScores,
      throwables: throwableScores,
      stratagems: stratagemScores
    };
  }

  /**
   * Diminishing-returns aggregation for positive combat/utility axes:
   * Primary strongest item + 0.16 * 2nd + 0.06 * 3rd (capped at 10.0) so radar shapes stay expressive instead of saturating at 10.
   */
  function aggregateDiminishing(values) {
    const pos = values.filter(v => v > 0).sort((a, b) => b - a);
    if (pos.length === 0) return 0;
    const total = pos[0] + (pos[1] ? pos[1] * 0.16 : 0) + (pos[2] ? pos[2] * 0.06 : 0);
    return round1(clamp(total, 0, 10));
  }

  /**
   * Evaluate a full Helldiver loadout (Primary + Secondary + Throwable + Armor + 4 Stratagems).
   * Returns 8-axis radar profile, per-item contributions, independent diagnostics, archetype, and gaps.
   */
  function evaluateLoadout(loadout, datasets, config = {}) {
    const faction = config.faction || 'terminids';
    const tagsData = datasets.stratagemTags || {};
    const weightsList = tagsData.armor_weights || [];
    const passivesList = tagsData.armor_passives || [];

    const armorWeight = weightsList.find(a => a.id === (loadout.armorWeightId || 'medium'))
      || { id: 'medium', name_zh: '中甲（Medium）', deltas: { mobilityEscape: 0, survivability: 0 } };
    const armorPassive = passivesList.find(p => p.id === (loadout.armorPassiveId || 'none'))
      || { id: 'none', name_zh: '無特殊加成', engine_mods: {}, deltas: {} };

    const stratIds = (loadout.stratagemIds || []).filter(Boolean);
    const hasSupplyPack = stratIds.includes('supply_pack') || stratIds.includes('supply_frv');
    const supplySustainMult = stratIds.includes('supply_pack') ? 2.0 : (stratIds.includes('supply_frv') ? 1.6 : 1.0);

    // Step A: Compute baseline P95 ceilings anchored to 'practical' aim & baseline ship/armor
    // so switching aimPreset, shipUpgrades, Siege-Ready, or Supply Pack produces a true visible delta!
    const baseline = scoreAllEquipment(datasets, {
      faction,
      aimPreset: 'practical',
      shipUpgrades: 'max',
      benchmarks: config.benchmarks
    });

    const em = armorPassive.engine_mods || {};
    const armorMods = {
      primaryReloadMult: em.primary_reload_mult || 1.0,
      secondaryReloadMult: em.secondary_reload_mult || 1.0,
      spareMagsMult: em.spare_mags_mult || 1.0,
      ergonomicsAdd: em.ergonomics_add || 0,
      grenadeCapAdd: em.grenade_cap_add || 0,
      stimAdd: em.stim_add || 0,
      explosiveSelfRiskReduction: em.explosive_self_risk_reduction || 0,
      fireSelfRiskReduction: em.fire_self_risk_reduction || 0,
      gasSelfRiskReduction: em.gas_self_risk_reduction || 0,
      arcSelfRiskReduction: em.arc_self_risk_reduction || 0
    };

    // Step B: Score equipment with active armor passives & Supply Pack synergy against baseline P95 ceilings
    const scored = scoreAllEquipment(datasets, {
      faction,
      aimPreset: config.aimPreset,
      weakspotWeight: config.weakspotWeight,
      shipUpgrades: config.shipUpgrades || 'max',
      benchmarks: config.benchmarks,
      ceilings: baseline.ceilings,
      armorMods,
      supplySustainMult
    });

    // Collect equipped items
    const items = [];
    if (loadout.primaryId && scored.weapons[loadout.primaryId]) {
      items.push(Object.assign({ slotLabel: '主武器' }, scored.weapons[loadout.primaryId]));
    }
    if (loadout.secondaryId && scored.weapons[loadout.secondaryId]) {
      items.push(Object.assign({ slotLabel: '副武器' }, scored.weapons[loadout.secondaryId]));
    }
    if (loadout.throwableId && scored.throwables[loadout.throwableId]) {
      items.push(Object.assign({ slotLabel: '手榴彈' }, scored.throwables[loadout.throwableId]));
    }
    stratIds.forEach((sid, idx) => {
      if (scored.stratagems[sid]) {
        items.push(Object.assign({ slotLabel: `戰備 #${idx + 1}` }, scored.stratagems[sid]));
      }
    });

    // Aggregate 8 axes
    const chaff = aggregateDiminishing(items.map(i => i.scores.chaff));
    const medium = aggregateDiminishing(items.map(i => i.scores.medium));
    const antiTank = aggregateDiminishing(items.map(i => i.scores.antiTank));
    const waveClear = aggregateDiminishing(items.map(i => i.scores.waveClear));
    const cc = aggregateDiminishing(items.map(i => i.scores.cc));

    // Demolition (with Illuminate Warp Ship Dual-Route A + B aggregation!)
    let demolition = 0;
    let demoDetail = null;
    if (faction === 'illuminate') {
      // Route A: shield-piercing spawner destroyers across loadout
      const routeAItems = items.filter(i => i.meta && i.meta.isPierceShield && i.meta.routeAScore > 0);
      const routeA = aggregateDiminishing(routeAItems.map(i => i.meta.routeAScore));

      // Route B: fastest shield breaker + best Demo>=20 door closer across ENTIRE loadout!
      const shieldBreakers = items
        .filter(i => i.meta && i.meta.shieldBreakTtk !== null && i.meta.shieldBreakTtk !== undefined)
        .sort((a, b) => a.meta.shieldBreakTtk - b.meta.shieldBreakTtk);
      const doorClosers = items
        .filter(i => i.meta && i.meta.canCloseDoor && i.meta.doorCloseScore > 0)
        .sort((a, b) => b.meta.doorCloseScore - a.meta.doorCloseScore);

      let routeB = 0;
      if (shieldBreakers.length > 0 && doorClosers.length > 0) {
        const bestBreaker = shieldBreakers[0];
        const bestCloser = doorClosers[0];
        const shieldScore = clamp(9.8 - bestBreaker.meta.shieldBreakTtk * 0.50, 2.5, 9.8);
        routeB = round1(shieldScore * 0.55 + bestCloser.meta.doorCloseScore * 0.45);
      }

      // PLAN.md exact merge formula: min(10, max(A, B) + 0.30 * min(A, B))
      const rawIllumDemo = Math.min(10, Math.max(routeA, routeB) + 0.30 * Math.min(routeA, routeB));
      demolition = round1(clamp(rawIllumDemo + ((armorPassive.deltas && armorPassive.deltas.demolition) || 0) * 0.5, 0, 10));
      demoDetail = {
        routeA: round1(routeA),
        routeB: round1(routeB),
        routeABest: routeAItems.length ? routeAItems.sort((a, b) => b.meta.routeAScore - a.meta.routeAScore)[0].name_zh : null,
        shieldBreakerBest: shieldBreakers.length ? { name: shieldBreakers[0].name_zh, ttk: shieldBreakers[0].meta.shieldBreakTtk } : null,
        doorCloserBest: doorClosers.length ? doorClosers[0].name_zh : null
      };
    } else {
      const rawDemo = aggregateDiminishing(items.map(i => i.scores.demolition));
      demolition = round1(clamp(rawDemo + ((armorPassive.deltas && armorPassive.deltas.demolition) || 0), 0, 10));
    }

    // Mobility / Escape: baseline 5.0 (medium armor) + armor deltas + escape/displacement tools - stationary penalties
    const posMobTools = items.map(i => i.scores.mobilityEscape).filter(v => v > 0).sort((a, b) => b - a);
    const negMobPenalties = items.map(i => i.scores.mobilityEscape).filter(v => v < 0);
    const mobToolBonus = (posMobTools[0] ? posMobTools[0] * 0.52 : 0) + (posMobTools[1] ? posMobTools[1] * 0.16 : 0);
    const mobPenalty = negMobPenalties.length ? Math.max(-2.2, negMobPenalties.reduce((a, b) => a + b, 0) * 0.65) : 0;
    const mobilityEscape = round1(clamp(
      4.5
      + ((armorWeight.deltas && armorWeight.deltas.mobilityEscape) || 0)
      + ((armorPassive.deltas && armorPassive.deltas.mobilityEscape) || 0)
      + mobToolBonus
      + mobPenalty,
      0, 10
    ));

    // Survivability: baseline 5.0 + armor weight + armor passive + defensive tools - mitigated self-damage risk
    const posDefTools = items.map(i => i.scores.survivability).filter(v => v > 0).sort((a, b) => b - a);
    const defBonus = (posDefTools[0] ? posDefTools[0] * 0.45 : 0) + (posDefTools[1] ? posDefTools[1] * 0.15 : 0);

    let netRiskPenalty = 0;
    const synergyNotes = [];
    for (const it of items) {
      const pen = (it.meta && it.meta.selfRiskPenalty) || (it.scores.survivability < 0 ? Math.abs(it.scores.survivability) : 0);
      if (pen <= 0) continue;
      const rType = it.meta && it.meta.selfRiskType;
      let reduction = 0;
      if (rType === 'explosive' && armorMods.explosiveSelfRiskReduction > 0) {
        reduction = armorMods.explosiveSelfRiskReduction;
        synergyNotes.push(`${armorPassive.name_zh} 有效抵銷「${it.name_zh}」近身爆炸自傷風險`);
      } else if (rType === 'fire' && armorMods.fireSelfRiskReduction > 0) {
        reduction = armorMods.fireSelfRiskReduction;
        synergyNotes.push(`${armorPassive.name_zh} 大幅抵銷「${it.name_zh}」火焰自燒風險`);
      } else if (rType === 'gas' && armorMods.gasSelfRiskReduction > 0) {
        reduction = armorMods.gasSelfRiskReduction;
        synergyNotes.push(`${armorPassive.name_zh} 抵銷「${it.name_zh}」毒氣自傷風險`);
      } else if (rType === 'arc' && armorMods.arcSelfRiskReduction > 0) {
        reduction = armorMods.arcSelfRiskReduction;
        synergyNotes.push(`${armorPassive.name_zh} 抵銷「${it.name_zh}」電弧誤傷風險`);
      }
      netRiskPenalty += pen * (1 - reduction);
    }
    netRiskPenalty = Math.min(3.0, netRiskPenalty);

    const survivability = round1(clamp(
      4.8
      + ((armorWeight.deltas && armorWeight.deltas.survivability) || 0)
      + ((armorPassive.deltas && armorPassive.deltas.survivability) || 0)
      + defBonus
      - netRiskPenalty,
      0, 10
    ));

    const axes = { chaff, medium, antiTank, waveClear, demolition, cc, mobilityEscape, survivability };

    // ==================== DIAGNOSTICS (Independent Badges) ====================
    // 1. Conflicts (duplicate stratagems, multiple backpacks, multiple support weapons)
    const conflicts = [];
    const seenStrat = new Set();
    const backpackItems = [];
    const supportWeaponItems = [];
    for (const sid of stratIds) {
      if (seenStrat.has(sid)) {
        conflicts.push(`重複選取了相同戰略配備：「${scored.stratagems[sid].name_zh}」`);
      }
      seenStrat.add(sid);
      const sObj = scored.stratagems[sid];
      if (!sObj) continue;
      if (sObj.is_backpack) backpackItems.push(sObj.name_zh);
      if (sObj.category === 'support_weapon') supportWeaponItems.push(sObj.name_zh);
    }
    if (backpackItems.length > 1) {
      conflicts.push(`背包欄位衝突：同時帶了 ${backpackItems.join(' ＋ ')}（無法同時背負）`);
    }
    if (supportWeaponItems.length > 1) {
      const nonExp = stratIds.filter(sid => {
        const s = scored.stratagems[sid];
        return s && s.category === 'support_weapon' && (!s.meta || s.meta.ammoModel !== 'expendable');
      });
      if (nonExp.length > 1) {
        conflicts.push(`支援武器欄位重疊：${supportWeaponItems.join(' ＋ ')}（僅能同時持有一把主支援武器）`);
      }
    }

    // 2. Ammo Economy / Sustain Diagnostic
    const primaryItem = items.find(i => i.slotLabel === '主武器');
    const supportItem = items.find(i => i.category === 'support_weapon');
    const isEnergySustain = primaryItem && (primaryItem.meta.ammoModel === 'infinite' || primaryItem.meta.ammoModel === 'heat');
    const isSupportEnergy = supportItem && (supportItem.meta.ammoModel === 'infinite' || supportItem.meta.ammoModel === 'heat');
    let ammoLevel = 'normal';
    let ammoLabel = '彈藥續航正常';
    if (hasSupplyPack) {
      ammoLevel = 'self_sufficient';
      ammoLabel = '自帶補給包（高度自給自足）';
      synergyNotes.push('補給包連動生效：所有非背包彈藥武器續航與手榴彈／治療針容錯顯著提升');
    } else if (isEnergySustain && (!supportItem || isSupportEnergy)) {
      ammoLevel = 'self_sufficient';
      ammoLabel = '永動低耗彈（適合脫隊游擊）';
    } else if (
      (primaryItem && ['r_36_eruptor', 'plas_1_scorcher', 'plas_101_purifier', 'sg_225_breaker', 'sg_225ie_breaker_incendiary'].includes(primaryItem.id))
      || (supportItem && ['gl_21_grenade_launcher', 'mg_206_heavy_machine_gun', 'm_1000_maxigun', 'b_flam_80_cremator'].includes(supportItem.id))
    ) {
      ammoLevel = 'ammo_hungry';
      ammoLabel = '高耗彈（建議緊跟團隊補給或搭配 B-1 補給包）';
    }

    // 3. Anti-Air / Long-Range Coverage Diagnostic
    const maxAA = items.reduce((m, i) => Math.max(m, (i.meta && i.meta.antiAir) || 0), 0);
    const aaProviders = items.filter(i => i.meta && i.meta.antiAir > 0).map(i => i.name_zh);
    const antiAir = maxAA >= 2
      ? { level: 'strong', label: '對空火力充足', providers: aaProviders }
      : maxAA === 1
        ? { level: 'moderate', label: '具基礎對空能力（打砲艇／魟艦需控距離）', providers: aaProviders }
        : { level: 'blind_spot', label: '對空盲區（缺乏有效打擊砲艇／尖叫蟲／魟艦之手段）', providers: [] };

    // 4. Handling / Ergonomics & Stationary Reload Diagnostic
    const wieldedWeapons = items.filter(i => i.kind === 'weapon' || i.category === 'support_weapon');
    const minErgoBase = wieldedWeapons.length ? Math.min(...wieldedWeapons.map(w => (w.meta && w.meta.ergonomics) || 50)) : 50;
    const effErgo = clamp(minErgoBase + (armorMods.ergonomicsAdd || 0), 0, 100);
    const stationaryWeapons = wieldedWeapons.filter(w => w.meta && w.meta.stationaryReload).map(w => w.name_zh);
    let handlingLevel = 'agile';
    let handlingLabel = '操作靈活';
    if (effErgo < 32 || stationaryWeapons.length > 0) {
      handlingLevel = effErgo < 25 ? 'heavy' : 'moderate';
      const parts = [];
      if (effErgo < 32) parts.push(`重型武器轉向偏慢（人機 ${effErgo}${armorMods.ergonomicsAdd ? '，已含巔峰體魄' : '，可搭巔峰體魄改善'}）`);
      if (stationaryWeapons.length > 0) parts.push(`含站樁換彈（${stationaryWeapons.join('、')}）`);
      handlingLabel = parts.join('；');
    } else if (armorMods.ergonomicsAdd > 0 && minErgoBase < 38) {
      synergyNotes.push(`巔峰體魄大幅改善重型武器手感（人機工效 ${minErgoBase} → ${effErgo}）`);
    }

    // ==================== ARCHETYPE & TACTICAL GAPS ====================
    const archetypes = [];
    if (axes.mobilityEscape >= 7.2 && axes.demolition >= 7.0) archetypes.push('高機動游擊拆巢流');
    else if (axes.mobilityEscape >= 7.5 && axes.survivability < 5.0) archetypes.push('輕裝高機動拉扯流');
    if (axes.survivability >= 7.5 && axes.cc >= 6.5) archetypes.push('重裝陣地坦控流');
    else if (axes.survivability >= 7.5) archetypes.push('正面硬扛推進流');
    if (axes.antiTank >= 8.0 && axes.medium >= 7.0) archetypes.push('重甲攻堅反坦核心');
    if (axes.waveClear >= 8.2 && axes.chaff >= 7.0) archetypes.push('增援壓制洗地主力');
    if (axes.cc >= 8.0 && archetypes.length === 0) archetypes.push('戰術控場輔助位');
    if (archetypes.length === 0) archetypes.push('全能均衡萬金油');

    const gaps = [];
    if (axes.chaff < 4.5) gaps.push('日常清雜偏弱：遇到大量小怪易浪費高階彈藥或大招');
    if (axes.medium < 4.5) gaps.push('中甲火力斷層：面對重型破壞者／阿爾法指揮官／監督者／血肉暴徒會偏吃力');
    if (axes.antiTank < 4.5) gaps.push('反坦不足：缺乏穩定的 AP4/AP5 重甲處理手段，需靠隊友收頭大怪');
    if (axes.waveClear < 4.5) gaps.push('危機洗地能力低：蟲洞噴發或空降潮快失控時缺少大範圍救場牌');
    if (axes.demolition < 4.5) {
      gaps.push(faction === 'illuminate'
        ? '光能拆船效率偏低：建議補上穿盾直拆大招（如 500kg／軌道精準／鋁熱彈）或強化破盾＋Demo20 補門手段'
        : '拆巢／拆建築手段偏弱：掃據點與支線目標會較耗時');
    }
    if (axes.mobilityEscape < 3.8) gaps.push('機動與脫戰偏低：陣型崩潰時較難甩脫追兵，務必注意站位與掩體');
    if (axes.survivability < 3.5) gaps.push('脆皮高風險配置：正面容錯率低，需靠走位／煙霧／控場避免挨打');

    return {
      faction,
      aimPreset: scored.aimPreset,
      shipUpgrades: scored.shipUpgrades,
      axes,
      demoDetail,
      armor: { weight: armorWeight, passive: armorPassive },
      contributions: items.map(i => ({
        slotLabel: i.slotLabel,
        id: i.id,
        name_zh: i.name_zh,
        kind: i.kind,
        scores: i.scores,
        notes: (i.meta && (i.meta.overrideReason || i.meta.notes)) || ''
      })),
      diagnostics: {
        ammoEconomy: { level: ammoLevel, label: ammoLabel },
        antiAir,
        handling: { level: handlingLevel, label: handlingLabel, effectiveErgonomics: effErgo, stationaryWeapons },
        conflicts,
        synergyNotes
      },
      archetypes,
      gaps
    };
  }

  return {
    AXES,
    AXIS_IDS,
    AIM_PRESETS,
    DEFAULT_BENCHMARKS,
    scoreAllEquipment,
    evaluateLoadout
  };
});
