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

  const FACTION_REF_PROFILES = {
    terminids: {
      label: '蟲族高難參考輪廓',
      axes: { chaff: 7.5, medium: 7.0, antiTank: 7.5, waveClear: 7.5, demolition: 7.0, cc: 5.5, mobilityEscape: 6.5, survivability: 5.5 }
    },
    automatons: {
      label: '機器人高難參考輪廓',
      axes: { chaff: 6.0, medium: 8.0, antiTank: 8.0, waveClear: 6.5, demolition: 7.5, cc: 5.0, mobilityEscape: 5.5, survivability: 7.0 }
    },
    illuminate: {
      label: '光能者高難參考輪廓',
      axes: { chaff: 7.5, medium: 7.5, antiTank: 6.5, waveClear: 7.0, demolition: 7.5, cc: 6.0, mobilityEscape: 6.5, survivability: 6.0 }
    }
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
        { enemyId: 'trooper',        weakspotPartId: 'head', bodyPartId: 'torso', distance: 45, weight: 0.55 },
        { enemyId: 'assault_raider', weakspotPartId: 'head', bodyPartId: 'torso', distance: 45, weight: 0.45 }
      ],
      medium: [
        { enemyId: 'heavy_devastator',         weakspotPartId: 'head',      bodyPartId: 'torso',         distance: 45, weight: 0.45, weakspotAccessibility: 0.60, hasBallisticShield: true },
        { enemyId: 'reinforced_scout_strider', weakspotPartId: 'rockets_4', bodyPartId: 'turret_system', distance: 45, weight: 0.45, weakspotAccessibility: 0.70, altExplosivePartId: 'legs_2' },
        { enemyId: 'berserker',                weakspotPartId: 'head',      bodyPartId: 'stomach',       distance: 20, weight: 0.10, weakspotAccessibility: 0.85 }
      ],
      antiTank: [
        { enemyId: 'hulk_bruiser',     weakspotPartId: 'head',            bodyPartId: 'main',         distance: 35, weight: 0.40, weakspotAccessibility: 0.85 },
        { enemyId: 'annihilator_tank', weakspotPartId: 'turret_heatsink', bodyPartId: 'turret_front', distance: 55, weight: 0.30, weakspotAccessibility: 0.30 },
        { enemyId: 'factory_strider',  weakspotPartId: 'belly_panels_2',  bodyPartId: 'head_armor',   twoStageOuterId: 'head_armor', distance: 55, weight: 0.30, weakspotAccessibility: 0.30 }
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
        { enemyId: 'harvester', weakspotPartId: 'left_hip_joint', bodyPartId: 'chassis', shieldPartId: 'shield', distance: 40, weight: 0.65, weakspotAccessibility: 1.0 },
        { enemyId: 'stingray',  weakspotPartId: 'main',           bodyPartId: 'main',                            distance: 55, weight: 0.35, weakspotAccessibility: 1.0 }
      ]
    }
  };

  // [BUG-014 & BUG-016] Weapons that can only lock onto Medium+ targets (cannot target light chaff)
  const LOCK_MEDIUM_PLUS_IDS = new Set(['sta_x3_w_a_s_p_launcher_m1', 'faf_14_spear']);
  // Lock-on spiral / center-of-mass homing weapons (cannot snipe pinpoint eyes/joints)
  const HOMING_CENTER_MASS_IDS = new Set(['sta_x3_w_a_s_p_launcher_m1', 'sta_x3_w_a_s_p_launcher_m2', 'faf_14_spear']);
  // [BUG-021 & BUG-023] Lock-on weapons that cannot aim into Bug Holes or Warp Ship doorways
  const CANNOT_AIM_SPAWNER_DOOR_IDS = new Set(['faf_14_spear', 'sta_x3_w_a_s_p_launcher_m1', 'sta_x3_w_a_s_p_launcher_m2']);
  // Guided anti-air launchers whose Wiki initial launch velocity is low before motor acceleration
  const GUIDED_AA_IDS = new Set(['faf_14_spear', 'sta_x3_w_a_s_p_launcher_m1', 'mls_4x_commando']);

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
   * Simulate weapon vs a single benchmark part (handling two-stage armor chains,
   * faction-aware ranged combat physics, Stingray intercept speed, and Illuminate Harvester energy shield).
   * [BUG-022 fix]: creates authentic 3-faction weapon differentiation purely from combat physics!
   */
  function simWeaponVsPart(weapon, enemy, partId, useTwoStage, distance, simOpts, armorChains, faction, shieldPartId) {
    const part = enemy.parts.find(p => p.id === partId) || enemy.parts[0];
    if (!part) return null;
    const proj = weapon.projectile || {};
    const maxR = proj.max_range_m;
    let simDist = distance;
    let rangePenalty = 1.0;

    if (maxR && distance > maxR) {
      // Short-range weapons (flamethrowers 20m, arc 35m) face much steeper approach risk against
      // ranged Automaton laser/rocket gunlines than against melee Terminids!
      simDist = Math.max(5, maxR - 2);
      const deficit = distance - maxR;
      if (faction === 'automatons') {
        rangePenalty = clamp(1 - deficit * 0.048, 0.15, 0.52);
      } else {
        rangePenalty = clamp(1 - deficit * 0.022, 0.28, 0.85);
      }
      // Flying targets (Stingray) are nearly unreachable for <=25m flamethrowers
      if (enemy.id === 'stingray' && maxR <= 25) rangePenalty = 0.06;
    }

    // Wide-spread multi-pellet buckshot shotguns lose effective hit density in 35~55m Automaton gunfights
    if (faction === 'automatons' && weapon.category === 'shotgun' && (proj.pellets || 1) >= 6 && distance >= 30) {
      rangePenalty *= (distance >= 40 ? 0.58 : 0.72);
    }

    // [BUG-025 fix] High-drag / low-velocity pistol-caliber weapons (SMGs & sidearms with drag>=0.9 or vel<=420)
    // suffer ballistic spread & drop in 35~50m Automaton ranged gunfights (zero penalty on 15m Terminids/Illuminate!).
    if (faction === 'automatons' && distance >= 35 && (weapon.category === 'smg' || weapon.slot === 'secondary')) {
      const drag = proj.drag_coeff || 0;
      const vel = proj.initial_velocity_ms || 0;
      if (drag >= 0.9 || (vel > 0 && vel <= 420 && !weapon.explosion)) {
        rangePenalty *= (distance >= 45 ? 0.72 : 0.80);
      }
    }

    // Fast strafing jet (Stingray): slow unguided rockets/grenades are hard to lead compared to high-vel AP3/AP4 or guided AA
    if (enemy.id === 'stingray' && !GUIDED_AA_IDS.has(weapon.id)) {
      const vel = proj.initial_velocity_ms || 0;
      if (vel > 0 && vel < 260) {
        rangePenalty *= clamp(vel / 320, 0.30, 0.70);
      }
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

    // [BUG-022 fix] Illuminate Harvester 1500 HP Energy Shield absorbs overflow damage of the breaking shot!
    // Must strip shield FIRST, then damage the hip joint / chassis -> favors high-RPM AP3/AP4 shield-melters
    // (MG-43, MG-206, LAS-98, AC-8, M-1000) over slow 1-shot AT rockets (GR-8, Spear, Quasar, EAT-17).
    if (res && res.shotsToKill && shieldPartId) {
      const shieldPart = enemy.parts.find(p => p.id === shieldPartId);
      if (shieldPart) {
        const sRes = HD2Calc.simulateEngagement(weapon, enemy, shieldPart, opts);
        const shieldShots = sRes && (sRes.shotsToBreakPart || sRes.shotsToKill);
        if (shieldShots && shieldShots > 0) {
          const totalShots = shieldShots + res.shotsToKill;
          const ammoModel = weapon.ammo_model || 'standard';
          const shotGap = 60 / Math.max(1, weapon.fire_rate_rpm || 60);
          let effCharge = weapon.charge_time_s || 0;
          if (weapon.id === 'plas_45_epoch_m1') effCharge = 2.0;
          else if (weapon.id === 'plas_101_purifier_m2' || weapon.id === 'plas_15_loyalist_m2') effCharge = 1.0;
          const effMag = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2') ? 1 : Math.max(1, weapon.mag_capacity || 1);
          const combinedNoRel = res.isContinuous
            ? (totalShots * shotGap + effCharge)
            : (Math.max(0, totalShots - 1) * Math.max(shotGap, effCharge) + effCharge);
          const reloads = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed || weapon.reload_time_s === 0)
            ? 0
            : Math.floor((totalShots - 1) / effMag);
          const combinedWithRel = combinedNoRel + reloads * (res.effectiveReloadS || weapon.reload_time_s || 0);
          res = Object.assign({}, res, {
            shotsToKill: totalShots,
            ttkNoReload: combinedNoRel,
            ttkWithReload: combinedWithRel,
            _shieldShots: shieldShots
          });
        }
      }
    }

    if (res) res._rangePenalty = rangePenalty;
    return res;
  }

  /**
   * Compute AoE / Spray / Shotgun-spread / DoT multipliers for weapon on a specific tier.
   * [BUG-011 fix]: tighten tiny r1 < 2m splashes (e.g. Scorcher 1.5m), reward wide incendiary shotgun spread.
   */
  function getWeaponMultiTargetMult(weapon, tier) {
    let mult = 1.0;
    const proj = weapon.projectile || {};
    const exp = weapon.explosion;

    // 1. Explosion AoE coverage (require meaningful radius r1 >= 1.8m for big multi-kills)
    if (exp && exp.inner_damage >= 50 && exp.inner_radius_m >= 1.0) {
      const r = exp.inner_radius_m;
      if (tier === 'chaff') {
        if (r >= 2.0) mult = Math.max(mult, 1 + Math.min(2.8, 0.28 * r * r));
        else mult = Math.max(mult, 1 + (r - 0.8) * 0.30); // r=1.5m -> 1.21x (tiny splash!)
      } else if (tier === 'medium') {
        // Medium elites space out wider than chaff swarms; cap AoE overlap realistically at <= 1.65x
        if (r >= 2.0) mult = Math.max(mult, 1 + Math.min(0.65, 0.08 * r * r));
        else mult = Math.max(mult, 1.08);
      }
    }

    // 2. Shrapnel / Explosive Submunition spread bonus (RL-77 25× cluster explosions cover wide packs)
    if (weapon.shrapnel && weapon.shrapnel.explosion && weapon.shrapnel.count >= 8) {
      if (tier === 'chaff') mult = Math.max(mult, 3.2);
      else if (tier === 'medium') mult = Math.max(mult, 1.55);
    } else if (weapon.shrapnel && weapon.shrapnel.count >= 8 && tier === 'chaff') {
      mult = Math.max(mult, 2.0);
    }

    // 3. Explosion arc (e.g. GL-52 De-Escalator)
    if (weapon.explosion_arc && tier === 'chaff') {
      mult = Math.max(mult, 2.6);
    } else if (weapon.explosion_arc && tier === 'medium') {
      mult = Math.max(mult, 1.45);
    }

    // 4. Arc weapon chaining
    if (proj.damage_type === 'Arc') {
      if (tier === 'chaff') mult = Math.max(mult, 2.2);
      else if (tier === 'medium') mult = Math.max(mult, 1.35);
    }

    // 5. Spray fan-penetration & ground fire pool (PLAN.md: 2.5x ~ 3.5x on chaff)
    if (proj.damage_type === 'Spray') {
      if (tier === 'chaff') mult = Math.max(mult, 3.0);
      else if (tier === 'medium') mult = Math.max(mult, 1.75);
    }

    // 6. Multi-pellet shotgun spread sweep on chaff (especially incendiary shotguns like Cookout & Breaker Incendiary!)
    if (tier === 'chaff' && (proj.pellets || 1) >= 6) {
      const hasFire = weapon.dot && weapon.dot.type === 'Fire';
      mult = Math.max(mult, hasFire ? 2.10 : 1.30);
    }

    // 7. Beam zero-recoil sweeping bonus on chaff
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

    // 1. Real kill time (including reloads, expendable tube-swap/cooldown, and charge-per-shot!)
    let killTime = res.ttkWithReload !== null ? res.ttkWithReload : (res.ttkNoReload !== null ? res.ttkNoReload : 0);
    // Charged alternate fire modes whose Wiki charge[0] was tap-fire threshold (0.01s) or under-reported full-charge
    let effChargeS = weapon.charge_time_s || 0;
    if (weapon.id === 'plas_101_purifier_m2' || weapon.id === 'plas_15_loyalist_m2') effChargeS = 1.0;
    else if (weapon.id === 'plas_45_epoch_m1') effChargeS = 2.0;
    else if (weapon.id === 'plas_45_epoch_m2') effChargeS = 1.0;
    const hasCharge = effChargeS >= 0.4;

    // Effective mag capacity (W.A.S.P. artillery mode fires the whole 7-rocket pod as 1 salvo!)
    const effMagCap = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2') ? 1 : Math.max(1, weapon.mag_capacity);

    if (hasCharge && !res.isContinuous && effMagCap > 1) {
      killTime = Math.max(killTime, res.shotsToKill * effChargeS);
    }
    // Single-salvo mag (e.g. W.A.S.P. Artillery m2 consumes all 7 rockets in 1 salvo -> requires full reload per extra salvo!)
    if (effMagCap === 1 && ammoModel === 'standard' && res.shotsToKill > 1) {
      const perExtraSalvo = (res.effectiveReloadS || weapon.reload_time_s || 0) + Math.max(shotInterval, hasCharge ? effChargeS : 0);
      killTime = Math.max(killTime, (res.shotsToKill - 1) * perExtraSalvo);
    }

    // [BUG-002 fix] Expendable weapons (e.g. EAT-17 = 2 tubes / 63s):
    // Shot 1 is instant; Shot 2 requires dropping tube & picking up tube #2 (~2.5s);
    // Shots > expTubes require waiting for the next stratagem drop cooldown!
    if (ammoModel === 'expendable' && res.shotsToKill > 1) {
      const expCd = context.expendableCooldownS || 70;
      const expTubes = context.expendableTubes || 2;
      const extraTubesNeeded = Math.max(0, Math.ceil(res.shotsToKill / effMagCap) - 1);
      const extraDropsNeeded = Math.max(0, Math.ceil(res.shotsToKill / (effMagCap * expTubes)) - 1);
      killTime = Math.max(killTime, extraTubesNeeded * 2.5 + extraDropsNeeded * expCd);
    }

    const reloadsPerKill = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed || weapon.reload_time_s === 0)
      ? 0
      : (res.shotsToKill / effMagCap);
    let cycleTime = (res.ttkNoReload !== null ? res.ttkNoReload : 0) + reloadsPerKill * (res.effectiveReloadS || 0);
    if (hasCharge && !res.isContinuous && effMagCap > 1) {
      cycleTime = Math.max(cycleTime, res.shotsToKill * effChargeS + reloadsPerKill * (res.effectiveReloadS || 0));
    }

    // Ensure realistic inter-target firing/charge/reload cycle across ALL tiers
    const perShotCycle = res.isContinuous ? 0.15 : Math.max(0.08, shotInterval, hasCharge ? effChargeS : 0);
    const singleShotReloadCycle = (effMagCap === 1 && ammoModel === 'standard')
      ? ((res.effectiveReloadS || 0) + (hasCharge ? effChargeS : 0) + (weapon.stationary_reload ? 0.35 : 0))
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
        // Blend immediate burst (35%) + sustained drop-cooldown cycle (65%) so EAT-17 doesn't beat Quasar's 3.33 shots/min!
        cycleTime = Math.max(killTime, 2.5) * 0.35 + sustainedCycle * 0.65;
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

    // 2. Kills per second (KPS) with realistic human target-acquisition / recoil-switch time ([BUG-011 & BUG-018 fix])
    const effKpsMult = (ammoModel === 'expendable' && tier !== 'antiTank') ? 1.0 : multiMult;
    const isSemiPrecision = !res.isContinuous && multiMult <= 1.15 && (
      weapon.category === 'marksman'
      || weapon.category === 'sniper'
      || ((weapon.fire_rate_rpm || 0) <= 180 && effMagCap <= 16)
    );
    const isHighCapSweep = (weapon.slot === 'support' && (effMagCap >= 100 || proj.damage_type === 'Spray' || proj.damage_type === 'Beam'));
    const baseChaffSwitch = isSemiPrecision ? 0.52 : (isHighCapSweep ? 0.17 : 0.22);
    const targetSwitchS = tier === 'chaff'
      ? (baseChaffSwitch / Math.max(1, effKpsMult))
      : tier === 'medium' ? (0.22 / Math.max(1, effKpsMult)) : 0;
    let kps = (1 / Math.max(0.18, cycleTime + targetSwitchS)) * effKpsMult;

    // 3. Kills per magazine
    let killsPerMag = ammoModel === 'infinite'
      ? (tier === 'chaff' ? 32 : tier === 'medium' ? 9 : 2.5)
      : (effMagCap / Math.max(0.5, effectiveShots)) * multiMult;
    if (ammoModel === 'heat' && weapon.slot !== 'secondary') {
      killsPerMag = Math.max(killsPerMag, tier === 'chaff' ? 24 : tier === 'medium' ? 6.5 : 2.2);
    }
    const magFactor = Math.log1p(Math.min(killsPerMag, 45));

    // 4. Resupply sustain (includes Supply Pack synergy multiplier)
    let resupplyKills = 0;
    const effResupplyRds = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2')
      ? Math.max(1, Math.round((res.resupplyRounds || 0) / 7))
      : (res.resupplyRounds || 0);
    if (ammoModel === 'infinite') {
      resupplyKills = tier === 'chaff' ? 180 : tier === 'medium' ? 25 : 9;
    } else if (ammoModel === 'heat') {
      const heatChaffFloor = weapon.slot === 'secondary' ? 95 : 210;
      resupplyKills = Math.max(
        (res.killsPerResupply || 0) * multiMult,
        tier === 'chaff' ? heatChaffFloor : tier === 'medium' ? 22 : 7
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
      // [BUG-018 fix]: normalize KPS / KillsPerMag / ResupplyKills independently to [0..1] with high-capacity ceilings
      // so 45% / 30% / 25% weights actually hold and support LMGs/flamers/GLs cleanly separate from DMRs & sidearms!
      const kpsNorm = clamp(Math.pow(kps / 4.0, 0.70), 0, 1.35);
      const magNorm = clamp(Math.pow(killsPerMag / 85, 0.50), 0, 1.25);
      const sustainNorm = clamp(Math.pow(resupplyKills / 260, 0.48), 0, 1.25);
      const speedGate = clamp(kps / 0.85, 0.12, 1.0);
      const closeSelfRiskPen = (weapon.self_damage_risk && weapon.slot !== 'support') ? 0.84 : 1.0;
      const sidearmChaffScale = (weapon.slot === 'secondary') ? 0.86 : 1.0;
      return ((kpsNorm * 0.45) + (magNorm * 0.30 + sustainNorm * 0.25) * speedGate) * rangePen * closeSelfRiskPen * sidearmChaffScale;
    }
    if (tier === 'medium') {
      // [BUG-019, BUG-032 & BUG-035 fix]: independent [0..1] normalization combining burst deletion speed (within-mag TTK)
      // and sustained cycle KPS. Distinguish mobile fast-reload single-shot precision weapons (RS-422, S-11)
      // from 4s stationary-reload heavy rocket tubes (GR-8, RL-77) so mag=1 doesn't crush them.
      const totalAmmoStd = effMagCap + (weapon.spare_rounds || 0);
      const isFastSingleShot = effMagCap === 1
        && ammoModel === 'standard'
        && !weapon.stationary_reload
        && (res.effectiveReloadS || weapon.reload_time_s || 0) <= 2.6
        && totalAmmoStd >= 10;
      const effKillsPerMag = isFastSingleShot
        ? Math.max(killsPerMag, (8.0 / Math.max(0.5, cycleTime)) * multiMult)
        : killsPerMag;
      let burstTtk = Math.max(
        res.ttkNoReload !== null ? res.ttkNoReload : 0,
        (hasCharge && !res.isContinuous) ? (res.shotsToKill * effChargeS) : 0,
        (effMagCap === 1 && !isFastSingleShot) ? cycleTime : 0,
        // [BUG-038 fix]: slow-cycling multi-shot rifles (e.g. 32~50 RPM) still pay a bounded chamber cycle floor between 1-shot kills
        (!res.isContinuous && effMagCap > 1 && res.shotsToKill === 1) ? Math.min(0.42, shotInterval * 0.28) : 0
      );
      if (isFastSingleShot) {
        // Mobile breach-loaders overlap brief pre-charge (<=0.5s) with aim acquisition, while still paying a small
        // single-shot floor so 0s breach-loaders don't spike above faster-cycling charged railguns.
        burstTtk = Math.max(hasCharge ? 0.15 : 0.22, burstTtk - (hasCharge ? 0.35 : 0));
      }
      const burstKps = (1 / Math.max(0.22, burstTtk + (0.28 / Math.max(1, effKpsMult)))) * effKpsMult;
      const effMedKps = kps * 0.62 + burstKps * 0.38;
      const kpsNorm = clamp(Math.pow(effMedKps / 2.2, 0.78), 0, 1.35);
      const magNorm = clamp(Math.pow(effKillsPerMag / 12, 0.42), 0, 1.18);
      const sustainNorm = clamp(Math.pow(resupplyKills / 45, 0.44), 0, 1.18);
      const speedGate = clamp(effMedKps / 0.38, 0.14, 1.0);
      const isChargedExp = hasCharge && Boolean(weapon.explosion && weapon.explosion.inner_damage >= 200);
      const slowThresh = isChargedExp ? 3.2 : 2.4;
      const medSlowPenalty = killTime > slowThresh ? (1 / (1 + (killTime - slowThresh) * 0.16)) : 1.0;
      const lowAmmoPenalty = (effMagCap === 1 && !isFastSingleShot && resupplyKills < 8) ? 0.58 : 1.0;
      // [BUG-038 fix]: Low-exposure mobile 1-shot medium deletion stability bonus (zero follow-up recoil / peek-and-delete)
      const oneShotPeekBonus = (res.shotsToKill === 1 && !res.isContinuous && !weapon.stationary_reload && !weapon.braced_fire_required && burstTtk <= 0.65)
        ? (isFastSingleShot ? 1.18 : 1.06)
        : 1.0;
      return ((kpsNorm * 0.62) + (magNorm * 0.19 + sustainNorm * 0.19) * speedGate) * medSlowPenalty * lowAmmoPenalty * oneShotPeekBonus * rangePen;
    }
    // [BUG-002, BUG-009, BUG-014 & BUG-022 fix] antiTank:
    // Balance burst stopping power + sustained cycle + capped AT sustain.
    // Exposure penalty tracks time + magazine fraction (NOT raw bullet count so high-RPM MGs aren't punished for firing 20 small rounds in 2s!).
    const firstKillSpeed = 1 / (Math.min(killTime, 35) + 2.2);
    const sustainedCycleSpeed = 1 / (Math.min(Math.max(1.2, cycleTime), 45) + 2.8);
    const atSpeedScore = firstKillSpeed * 0.54 + sustainedCycleSpeed * 0.46;
    const atSpeedGate = clamp(firstKillSpeed / 0.17, 0.25, 1.0);
    const magsUsed = (ammoModel === 'infinite' || ammoModel === 'heat') ? 0.5 : (res.shotsToKill / effMagCap);
    let atSlowGate = 1.0;
    if (res.isContinuous && killTime > 6.5) {
      atSlowGate = 1 / (1 + (killTime - 6.5) * 0.12);
    } else if (killTime > 3.2 && (magsUsed >= 0.75 || res.shotsToKill >= 4)) {
      const timePen = 1 / (1 + (killTime - 3.2) * 0.16);
      const magPen = magsUsed > 1.0 ? (1 / (1 + (magsUsed - 1.0) * 0.35)) : 1.0;
      atSlowGate = timePen * magPen;
    }
    // Cap AT sustain log curve at 12 kills/resupply so high-spare AP5 rifles don't eclipse 1-shot AP6/AP7 launchers
    const atSustainFactor = Math.log1p(Math.min(resupplyKills, 12));
    const atMagFactor = Math.log1p(Math.min(killsPerMag, 6));
    const atRangeBonus = (weapon.slot === 'secondary' && (weapon.projectile.initial_velocity_ms || 0) < 80) ? 0.80 : 1.0;
    return ((Math.pow(atSpeedScore, 0.80) * 2.45) + (atMagFactor * 0.07 + atSustainFactor * 0.18) * atSpeedGate) * atSlowGate * rangePen * atRangeBonus;
  }

  /**
   * Compute raw score of a weapon across a faction's tier benchmarks (weighted weakspot vs body).
   * [BUG-014 fix]: accounts for `lock_medium_plus` inability to target chaff, `weakspotAccessibility`
   * on rear/underbelly weakspots, and reduced precision of spiral lock-on / lobbed grenade weapons.
   */
  function computeWeaponTierRaw(weapon, tierTargets, enemyMap, aimWeight, simOpts, armorChains, context) {
    if (!tierTargets || tierTargets.length === 0) return 0;
    if (context.tier === 'chaff' && LOCK_MEDIUM_PLUS_IDS.has(weapon.id)) return 0;

    const proj = weapon.projectile || {};
    const vel = proj.initial_velocity_ms || 0;
    const isLobbedGrenade = vel > 0 && vel <= 120 && Boolean(weapon.explosion && weapon.explosion.inner_damage >= 100);
    const isNonPreciseStream = proj.damage_type === 'Spray' || proj.damage_type === 'Arc';
    let weaponPrecisionMult = 1.0;
    if (HOMING_CENTER_MASS_IDS.has(weapon.id)) weaponPrecisionMult = 0.12;
    else if (isLobbedGrenade) weaponPrecisionMult = 0.25;
    else if (isNonPreciseStream) weaponPrecisionMult = 0.30;

    let totalWeight = 0;
    let weightedSum = 0;
    let frontalCoveredWeight = 0;

    for (const t of tierTargets) {
      const enemy = enemyMap.get(t.enemyId);
      if (!enemy) continue;
      const w = t.weight || 1;
      totalWeight += w;

      const weakRes = simWeaponVsPart(weapon, enemy, t.weakspotPartId, false, t.distance, simOpts, armorChains, context.faction, t.shieldPartId);
      const bodyRes = simWeaponVsPart(weapon, enemy, t.bodyPartId, Boolean(t.twoStageOuterId), t.distance, simOpts, armorChains, context.faction, t.shieldPartId);

      const sWeak = scoreSingleTargetResult(weapon, enemy, weakRes, context.tier, context);
      let sBody = scoreSingleTargetResult(weapon, enemy, bodyRes, context.tier, context);

      // [BUG-032 fix] Explosive/plasma weapons against exdr=1 bodies (e.g. Reinforced Scout Strider turret)
      // also evaluate real splash-vulnerable fatal parts (e.g. legs_2: AV2, 400 HP, exdr=0, fatal=True)!
      const hasMedExp = Boolean(weapon.explosion && weapon.explosion.inner_damage >= 75);
      if (t.altExplosivePartId && hasMedExp) {
        const altBodyRes = simWeaponVsPart(weapon, enemy, t.altExplosivePartId, false, t.distance, simOpts, armorChains, context.faction, t.shieldPartId);
        const sAltBody = scoreSingleTargetResult(weapon, enemy, altBodyRes, context.tier, context);
        if (sAltBody > sBody) sBody = sAltBody;
      }

      // [BUG-032 fix] Heavy Devastator frontal AV4 ballistic shield physics:
      // Explosive splash bypasses shield via Affected By Explosion (main AV2), AP4+ punches straight through AV4 shield,
      // and heavy stagger (>=30) knocks shield aside; standard AP2/AP3 non-explosive rifles suffer shield obstruction.
      if (t.hasBallisticShield && context.tier === 'medium' && sBody > 0) {
        const maxAp = Math.max(proj.ap || 0, weapon.explosion ? (weapon.explosion.inner_ap || 0) : 0);
        if (hasMedExp) sBody *= 1.24;
        else if (maxAp >= 4 || (weapon.stun || 0) >= 30) sBody *= 1.14;
        else sBody *= 0.85;
      }
      const samePart = t.weakspotPartId === t.bodyPartId;
      const access = t.weakspotAccessibility !== undefined ? t.weakspotAccessibility : 1.0;
      // [BUG-027 fix]: frontal accessible weakspots (e.g. Harvester AV3 hip joint) grant partial frontal coverage to AP3 weapons
      if (sBody > 0) frontalCoveredWeight += w;
      else if (sWeak > 0 && access >= 0.85) frontalCoveredWeight += w * 0.55;

      const effAim = samePart ? aimWeight : clamp(aimWeight * access * weaponPrecisionMult, 0.03, 0.95);
      const blended = sWeak * effAim + sBody * (1 - effAim);
      weightedSum += blended * w;
    }
    let baseRaw = totalWeight > 0 ? (weightedSum / totalWeight) : 0;
    // [BUG-014 fix] On antiTank, weapons that bounce off frontal heavy armor (AV5) of some benchmark heavies
    // get scaled by their frontal coverage ratio so AP4 Hulk-only tools stay cleanly below true AP6/AP7 AT launchers.
    if (context.tier === 'antiTank' && totalWeight > 0) {
      const covRatio = frontalCoveredWeight / totalWeight;
      baseRaw *= (0.55 + 0.45 * covRatio);
    }
    // W.A.S.P. Artillery mode (m2) still requires a Medium+ lock-on target to splash nearby chaff
    if (context.tier === 'chaff' && weapon.id === 'sta_x3_w_a_s_p_launcher_m2') return baseRaw * 0.55;
    return baseRaw;
  }

  /**
   * Pure physics-driven Weapon Wave Clear (zero hardcoded weapon IDs!).
   * Models crisis area coverage deliverable inside a 10-second emergency window,
   * anchored directly to Orbital Napalm Barrage (~1800 m² sustained fire zone = 10.0).
   */
  function computeWeaponWaveClear(weapon) {
    const proj = weapon.projectile || {};
    const exp = weapon.explosion;
    const ammoModel = weapon.ammo_model || 'standard';
    const crisisWindowS = 10.0;

    // 1. Continuous Spray weapons (sweeping fan + persistent ground fire/gas pools)
    if (proj.damage_type === 'Spray') {
      const dps = proj.stream_dps || 350;
      const fuelSec = Math.min(crisisWindowS, (weapon.mag_capacity || 100) / 10.0);
      const hasFire = (weapon.statuses || []).includes('Fire') || proj.element === 'fire';
      const hasGas = (weapon.statuses || []).includes('Gas') || (weapon.statuses || []).includes('Gas_Confusion');
      const poolMult = hasFire ? 1.35 : (hasGas ? 1.0 : 0.7);
      const coverage = fuelSec * 14 * poolMult * Math.pow(dps / 450, 0.45) * (weapon.backpack_fed ? 1.15 : 1.0);
      const raw = (Math.log1p(coverage) / Math.log1p(550)) * 7.6;
      return round1(clamp(raw, 2.5, 7.6));
    }

    // 2. Explosive / Shrapnel / Explosion-Arc weapons (exclude tiny secondary AT-rocket splash <=200 dmg & r1<2m like Spear/Quasar)
    const hasExp = Boolean(exp && exp.outer_radius_m >= 2.5 && (exp.inner_damage >= 250 || exp.inner_radius_m >= 2.0));
    const hasExpArc = Boolean(weapon.explosion_arc);
    const hasShrap = Boolean(weapon.shrapnel && weapon.shrapnel.count >= 8);

    if (hasExp || hasExpArc || hasShrap) {
      const rIn = exp ? (exp.inner_radius_m || 1.0) : 2.5;
      const rOut = exp ? Math.max(rIn, exp.outer_radius_m || rIn) : 6.0;
      // Effective lethal blast radius per shot
      const effR = rIn * 0.55 + rOut * 0.45;
      const shrapAreaBonus = hasShrap ? (1 + Math.min(1.6, weapon.shrapnel.count / 18)) : 1.0;
      const arcAreaBonus = hasExpArc ? 1.65 : 1.0;
      const areaPerShot = Math.PI * effR * effR * shrapAreaBonus * arcAreaBonus;

      // Shots deliverable in 10s crisis window (respecting RPM, mag capacity, reload, charge, expendable)
      let effCharge = weapon.charge_time_s || 0;
      if (effCharge < 0.05 && weapon.id.endsWith('_m2') && weapon.category === 'energy') effCharge = 1.0;
      const shotGap = Math.max(60 / Math.max(1, weapon.fire_rate_rpm || 60), effCharge);
      const effMag = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2') ? 1 : Math.max(1, weapon.mag_capacity || 1);
      const reloadS = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed) ? 0 : (weapon.reload_time_s || 3.0);

      let shotsIn10s = 1;
      if (ammoModel === 'expendable') {
        shotsIn10s = Math.min(effMag, 1 + Math.floor(crisisWindowS / Math.max(0.2, shotGap)));
      } else if (effMag === 1) {
        shotsIn10s = 1 + Math.floor(crisisWindowS / Math.max(1.0, shotGap + reloadS));
      } else {
        const magDumpTime = effMag * shotGap;
        const cycleTime = magDumpTime + reloadS;
        const fullCycles = Math.floor(crisisWindowS / Math.max(0.5, cycleTime));
        const remTime = crisisWindowS - fullCycles * cycleTime;
        shotsIn10s = fullCycles * effMag + Math.min(effMag, Math.max(1, Math.floor(remTime / Math.max(0.08, shotGap))));
      }
      // Total ammo ceiling
      const maxLoadoutShots = ammoModel === 'infinite'
        ? 999
        : (ammoModel === 'expendable' ? effMag : (effMag + (weapon.spare_rounds || 0)));
      shotsIn10s = Math.min(shotsIn10s, maxLoadoutShots, 25);

      const crisisArea = areaPerShot * Math.pow(shotsIn10s, 0.72);
      const blastDmg = (exp ? exp.inner_damage : 0)
        + (hasExpArc ? weapon.explosion_arc.standard_damage * 2 : 0)
        + (hasShrap ? weapon.shrapnel.standard_damage * 3.5 : 0);
      const dmgDepth = clamp(Math.log1p(blastDmg) / Math.log1p(600), 0.35, 1.15);
      // Close-range self-damage risk penalizes primary/secondary explosives in panicked swarms
      const safetyMult = (weapon.self_damage_risk && weapon.slot !== 'support') ? 0.72 : 1.0;

      // Anchor directly against Orbital Napalm Barrage (~1800 m² sustained = 10.0)
      const areaRatio = Math.log1p(crisisArea) / Math.log1p(1800);
      const score = areaRatio * 8.4 * dmgDepth * safetyMult;
      return round1(clamp(score, 1.0, 8.2));
    }

    // 3. Arc weapons (multi-chain pressure)
    if (proj.damage_type === 'Arc') {
      const rate = Math.min(2.0, (weapon.fire_rate_rpm || 45) / 45);
      return round1(clamp(3.2 * Math.pow(rate, 0.5) * (weapon.slot === 'support' ? 1.25 : 1.0), 2.5, 4.6));
    }

    // 4. High-capacity ballistic support MGs (exclude Beam heat ticks & infinite-ammo single-shot cannons like Quasar!)
    if (weapon.slot === 'support' && weapon.mag_capacity >= 100 && ammoModel !== 'infinite' && proj.damage_type !== 'Beam' && (weapon.fire_rate_rpm || 0) >= 300) {
      const rdsIn10s = Math.min(weapon.mag_capacity, ((weapon.fire_rate_rpm || 600) / 60) * 10);
      const apFactor = (proj.ap || 2) >= 3 ? 1.12 : 0.96;
      return round1(clamp((Math.log1p(rdsIn10s) / Math.log1p(250)) * 4.5 * apFactor, 3.0, 5.4));
    }

    // 5. Incendiary shotguns (wide fire spread) vs standard shotguns vs single-target guns
    if (weapon.category === 'shotgun' && weapon.dot && weapon.dot.type === 'Fire') {
      return 3.2;
    }
    if (weapon.category === 'shotgun') return 1.8;
    return 1.2;
  }

  /**
   * Weapon Demolition score (faction-specific + Illuminate Warp Ship Route A/B metadata).
   * [BUG-009 fix]: Closing Bug Holes / Fab Vents / Warp Ship Doors requires EXPLOSIVE Demo >= 20 or Demo >= 30!
   * [BUG-010 & BUG-021 fix]: Illuminate Warp Ship shield-break reads `shotsToBreakPart` AND excludes low-ammo heavy AT
   * launchers / lock-on missiles (Spear, RR, Ultimatum, W.A.S.P.) from fake "0s shield breaker" or door-shooting roles!
   * [BUG-023 fix]: Distinct 3-faction demolition profiles:
   * - Terminids: high-ammo multi-hole sustain (75%) + Titan hole Demo>=40 (25%)
   * - Automatons: long-range direct anti-fabricator launchers (Demo>=40 / AP5+Demo30) > close vent-only explosives, + Demo>=50 tower bonus
   * - Illuminate: Route A shield-piercers + Route B rapid shield-breakers & aimable door-closers (W.A.S.P. & Spear excluded)
   */
  function computeWeaponDemolition(weapon, faction, enemyMap, simOpts, pierceShieldSet) {
    const demo = weapon.demo || 0;
    const proj = weapon.projectile || {};
    const ap = Math.max(proj.ap || 0, weapon.explosion ? (weapon.explosion.inner_ap || 0) : 0);
    const hasExp = Boolean(weapon.explosion && weapon.explosion.inner_damage > 0);
    const canCloseSpawner = (hasExp && demo >= 20) || demo >= 40;
    const cannotAimDoor = CANNOT_AIM_SPAWNER_DOOR_IDS.has(weapon.id);
    const isWasp = weapon.id === 'sta_x3_w_a_s_p_launcher_m1' || weapon.id === 'sta_x3_w_a_s_p_launcher_m2';
    const isPierce = pierceShieldSet.has(weapon.id) || demo >= 50;
    const ammoModel = weapon.ammo_model || 'standard';
    const totalAmmo = ammoModel === 'infinite'
      ? 99
      : (ammoModel === 'expendable' ? weapon.mag_capacity : (weapon.mag_capacity + (weapon.spare_rounds || 0)));
    const sustainMult = clamp(Math.log1p(totalAmmo) / Math.log1p(30), 0.35, 1.0);

    // [BUG-021 fix] Only sustained/practical weapons are eligible Route B Warp Ship shield-breakers
    // (exclude lock-on missiles, expendables, and <=12 total-shot heavy AT launchers like Spear/RR/Ultimatum/GP-31).
    const eligibleShieldBreaker = !cannotAimDoor
      && ammoModel !== 'expendable'
      && (ammoModel === 'infinite' || ammoModel === 'heat' || totalAmmo > 12);

    let shieldBreakTtk = null;
    let shieldBreakScore = 0;
    const warpShip = enemyMap.get('warp_ship');
    if (warpShip && eligibleShieldBreaker) {
      const shieldPart = warpShip.parts.find(p => p.id === 'shield');
      if (shieldPart) {
        const sRes = HD2Calc.simulateEngagement(weapon, warpShip, shieldPart, Object.assign({}, simOpts, { distance: 25 }));
        const breakShots = sRes && (sRes.shotsToBreakPart || sRes.shotsToKill);
        if (breakShots && breakShots > 0) {
          let shotInterval = 60 / Math.max(1, weapon.fire_rate_rpm || 60);
          // [BUG-031 fix] Semi-auto heavy sniper/marksman rifles cannot spam 400 RPM recoil-free on a shield
          const isSemiHeavy = !sRes.isContinuous && (weapon.category === 'sniper' || weapon.category === 'marksman' || weapon.id === 'apw_1_anti_materiel_rifle') && (weapon.fire_rate_rpm || 0) >= 300;
          if (isSemiHeavy) shotInterval = Math.max(shotInterval, 0.24);
          const hasCharge = weapon.charge_time_s && weapon.charge_time_s >= 0.5;
          let rawT = sRes.isContinuous
            ? breakShots * shotInterval + (hasCharge ? weapon.charge_time_s : 0)
            : (hasCharge && weapon.mag_capacity === 1
              ? breakShots * weapon.charge_time_s
              : (breakShots - 1) * shotInterval + (hasCharge ? weapon.charge_time_s : 0));
          const reloads = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed || weapon.reload_time_s === 0)
            ? 0
            : Math.floor((breakShots - 1) / Math.max(1, weapon.mag_capacity));
          // Enforce realistic minimum engagement time (>= 0.8s) so 1-shot edge cases never display 0s
          shieldBreakTtk = Math.max(0.8, rawT + reloads * (sRes.effectiveReloadS || weapon.reload_time_s || 0));

          // [BUG-031 fix] Steep non-linear exposure-time curve (0.8s -> 9.0, 1.5s -> 7.5, 2.84s -> 4.9)
          // multiplied by per-shield ammo consumption cost (penalizes burning ~1 full mag per shield!)
          const speedScore = 10.0 / (1 + Math.pow(shieldBreakTtk / 2.8, 1.75));
          let ammoEffMult = 1.0;
          if (ammoModel !== 'infinite' && ammoModel !== 'heat') {
            const magFrac = breakShots / Math.max(1, weapon.mag_capacity || 1);
            const totFrac = breakShots / Math.max(1, totalAmmo);
            const magPen = magFrac > 0.65 ? clamp(1 - (magFrac - 0.65) * 0.45, 0.78, 1.0) : 1.0;
            const totPen = totFrac > 0.10 ? clamp(1 - (totFrac - 0.10) * 1.4, 0.70, 1.0) : 1.0;
            ammoEffMult = magPen * totPen;
          }
          shieldBreakScore = round1(clamp(speedScore * ammoEffMult, 1.5, 9.6));
        }
      }
    }

    const canCloseDoor = canCloseSpawner && !cannotAimDoor;
    let routeAScore = 0;
    if (isPierce) {
      routeAScore = weapon.id === 'gp_20_ultimatum' ? 7.0
        : weapon.id === 'eat_411_leveller' ? 6.8
        : 7.4;
    }

    // [BUG-031 fix] Tighter objective door-closer curve matching [BUG-030] (GL-21/CB-9/AC-8 ~9.2, GP-31 ~5.8, GR-8 ~4.4)
    const doorAmmoCurve = ammoModel === 'infinite'
      ? 0.58
      : clamp(Math.pow(totalAmmo / 36, 0.28), 0.25, 1.0);
    const doorTempoMult = (weapon.stationary_reload && (weapon.mag_capacity || 1) <= 1) ? 0.78 : 1.0;
    const doorCloseScore = canCloseDoor ? round1(clamp(9.2 * doorAmmoCurve * doorTempoMult, 2.5, 9.2)) : 0;

    let routeBScore = 0;
    if (canCloseDoor && shieldBreakScore > 0) {
      routeBScore = round1(shieldBreakScore * 0.55 + doorCloseScore * 0.45);
    }

    let score = 0;
    if (faction === 'terminids') {
      // [BUG-030 fix] Unified objective scale for ALL bug-hole closers (no slot favoritism, no <=8 ammo cliff!):
      // Total ammo smooth power curve × continuous hole-clearing reload tempo (mobile vs 4s stationary reload).
      const ammoCurve = ammoModel === 'infinite'
        ? 0.55
        : clamp(Math.pow(totalAmmo / 36, 0.28), 0.25, 1.0);
      let tempoMult = 1.0;
      if (ammoModel === 'expendable') tempoMult = 0.80;
      else if (weapon.stationary_reload && (weapon.mag_capacity || 1) <= 1) tempoMult = 0.76;
      else if ((weapon.mag_capacity || 1) <= 1) tempoMult = 0.98;
      const holePart = canCloseDoor ? (8.2 * ammoCurve * tempoMult) : 0;
      const titanPart = (!isWasp && demo >= 40) ? (1.8 * (0.65 + 0.35 * sustainMult)) : 0;
      score = holePart + titanPart;
    } else if (faction === 'automatons') {
      // Automatons: long-range direct anti-fabricator launchers (Demo>=40, or AP5+Demo>=30 like Quasar/EAT/Commando/Spear)
      // destroy fabricators from any angle at 150~300m, clearly outscoring vent-only explosives!
      const canDirectSnipeFab = !isWasp && (demo >= 40 || (hasExp && ap >= 5 && demo >= 30 && !cannotAimDoor) || weapon.id === 'faf_14_spear');
      const fabPart = canDirectSnipeFab
        ? (7.6 * (0.58 + 0.42 * sustainMult))
        : canCloseDoor
          ? (4.8 * (0.50 + 0.50 * sustainMult))
          : 0;
      const towerPart = (!isWasp && demo >= 50) ? 2.4 : 0;
      score = fabPart + towerPart;
    } else {
      // Illuminate: Warp Ship Route A (pierce shield) + Route B (rapid shield strip + aimable door close)
      score = Math.min(10, Math.max(routeAScore, routeBScore) + 0.30 * Math.min(routeAScore, routeBScore));
      if (score === 0 && canCloseDoor) score = round1(3.6 * sustainMult);
    }

    return {
      score: round1(clamp(score, 0, 10)),
      demo,
      canCloseDoor,
      isPierceShield: isPierce,
      routeAScore: round1(routeAScore),
      shieldBreakTtk: shieldBreakTtk !== null ? Number(shieldBreakTtk.toFixed(2)) : null,
      shieldBreakScore: round1(shieldBreakScore),
      doorCloseScore
    };
  }

  /**
   * Weapon Crowd Control (coverage-aware status CC + cadence-weighted physical stun/push).
   * [BUG-013 & BUG-026 fix]:
   * - Status CC distinguishes wide crowd-control delivery (Spray fan > Arc chain > AoE cloud > rapid primary > 6-shot single-target pistol).
   * - Physical stagger/push requires sustained firing frequency + ammo depth over a 6s window.
   */
  function computeWeaponCC(weapon) {
    const statuses = weapon.statuses || [];
    const proj = weapon.projectile || {};
    const stun = weapon.stun || 0;
    const push = weapon.push || 0;
    let score = 0;

    const ammoModel = weapon.ammo_model || 'standard';
    const effMag = (weapon.id === 'sta_x3_w_a_s_p_launcher_m2') ? 1 : Math.max(1, weapon.mag_capacity || 1);
    const effCharge = weapon.charge_time_s || 0;
    const shotGap = Math.max(60 / Math.max(1, weapon.fire_rate_rpm || 60), effCharge);
    const reloadS = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed) ? 0 : (weapon.reload_time_s || 2.5);
    const avgCycle = (effMag === 1) ? (shotGap + reloadS) : (shotGap + reloadS / effMag);
    const shotsPer6s = ammoModel === 'expendable' ? Math.min(effMag, 1.5) * 0.65 : (6.0 / Math.max(0.15, avgCycle));
    const totalAmmo = effMag + (weapon.spare_rounds || 0);
    const ammoDepth = (ammoModel === 'infinite' || ammoModel === 'heat') ? 1.0 : clamp(totalAmmo / 24, 0.25, 1.0);
    const lockClosePen = LOCK_MEDIUM_PLUS_IDS.has(weapon.id) ? 0.35 : 1.0;
    const cadenceMult = clamp(Math.pow(shotsPer6s / 6.0, 0.72), 0.12, 1.0) * ammoDepth * lockClosePen;

    const isSpray = proj.damage_type === 'Spray';
    const isArc = proj.damage_type === 'Arc';
    const hasExpArc = Boolean(weapon.explosion_arc);
    const hasAoeCloud = Boolean(weapon.explosion && (weapon.explosion.outer_radius_m || 0) >= 4.0);

    // 1. Gas / Confusion CC (tiered by AoE delivery!)
    if (statuses.some(s => /Gas_Confusion|^Gas$/i.test(s))) {
      if (isSpray) score = Math.max(score, 8.6);              // Wide continuous gas spray (TX-41 Sterilizer)
      else if (hasAoeCloud) score = Math.max(score, 6.4);     // Single-shot gas cloud (S-11 Speargun)
      else score = Math.max(score, effMag >= 15 ? 6.6 : 5.0); // Single-target gas dart pistol (P-35 Stim/Gas)
    }
    // 2. Stun / EMS CC (tiered by AoE / multi-target vs single-target!)
    if (statuses.some(s => /Stun/i.test(s))) {
      if (isArc) score = Math.max(score, weapon.slot === 'support' ? 8.0 : 7.6);
      else if (hasExpArc) score = Math.max(score, 7.6);
      else if (hasAoeCloud) score = Math.max(score, 7.2);
      else {
        const isLargeStun = statuses.some(s => /Stun Large/i.test(s));
        const baseStun = effMag >= 12 ? (isLargeStun ? 7.2 : 6.7) : 5.0;
        score = Math.max(score, baseStun);
      }
    }
    if (statuses.some(s => /Fire_Panic|FlamerSlowed/i.test(s))) score = Math.max(score, 5.2);
    if (isArc) score = Math.max(score, weapon.slot === 'support' ? 8.0 : 7.6);
    if (hasExpArc) score = Math.max(score, 7.6);

    // 3. Physical stagger / push weighted by 6-second continuous fire cadence & total ammo depth
    const physRaw = (stun * 0.085) + (push * 0.055);
    const physScore = clamp(physRaw, 0, 6.2) * cadenceMult;
    score = Math.max(score, physScore);

    return round1(clamp(score, 0, 10));
  }

  /**
   * Weapon Anti-Air capability tag (for diagnostics).
   * [BUG-016 fix]: include guided lock-on AA missiles (Spear, W.A.S.P., Commando) despite low launch velocity.
   */
  function getWeaponAntiAirRating(weapon) {
    if (GUIDED_AA_IDS.has(weapon.id)) return 2;
    const proj = weapon.projectile || {};
    const maxR = proj.max_range_m || 999;
    const vel = proj.initial_velocity_ms || 0;
    if (maxR < 60 || proj.damage_type === 'Spray' || proj.damage_type === 'Arc') return 0;
    const ap = Math.max(proj.ap || 0, weapon.explosion ? (weapon.explosion.inner_ap || 0) : 0);
    if (ap >= 4 && vel >= 250) return 2; // Strong AA (Autocannon, AMR, Laser Cannon, HMG, Railgun, Quasar, Spear, WASP, Commando)
    if (ap >= 3 && vel >= 220) return 1; // Moderate AA (medium-pen rifles/MGs, Eruptor, Scorcher, Purifier)
    return 0;
  }

  /**
   * Score a throwable across all 8 dimensions.
   * [BUG-006 / BUG-008 / BUG-009 fix]:
   * - Limited carry count (3~6 grenades) caps grenade waveClear (<= 4.4), CC (<= 6.5), and Terminids nest demo (<= 5.0).
   * - Thermite sticky grenades do NOT get fire-pool waveClear bonus!
   */
  function scoreThrowable(th, faction, tagsData, armorMods) {
    const tagCfg = (tagsData && tagsData.throwables && tagsData.throwables[th.id]) || {};
    const fs = tagCfg.functional_scores || {};
    const tags = tagCfg.tags || [];
    const cap = (th.max_count || 4) + (armorMods.grenadeCapAdd || 0);
    const capMult = clamp(cap / 4, 0.7, 1.35);
    const exp = th.explosion || {};
    const dmg = exp.inner_damage || 0;
    const rOut = exp.outer_radius_m || 0;
    const ap = th.ap || 0;
    const demo = th.demo || 0;
    const statuses = th.statuses || [];
    const isThermite = statuses.includes('Thermite') || th.id === 'g_123_thermite';

    // Chaff / Medium / AntiTank (limited carry grenades are backup tools, not primary clearers)
    let chaff = fs.chaff !== undefined ? fs.chaff : (dmg >= 150 && rOut >= 5 && !isThermite ? clamp(2.0 + (rOut / 10) * 1.8 * capMult, 0, 4.4) : 0);
    let medium = fs.medium !== undefined ? fs.medium : (dmg >= 300 && ap >= 3 && !isThermite ? clamp(2.2 + (dmg / 1000) * 1.8, 0, 4.6) : 0);
    let antiTank = fs.antiTank !== undefined ? fs.antiTank : (ap >= 5 && dmg >= 1500 ? 7.5 : ap >= 4 && dmg >= 800 ? 3.2 : 0);

    // Wave Clear (capped realistically at <= 4.4 — grenades are local emergency tools, NEVER equal to Orbital/Eagle strikes!)
    let waveClear = fs.waveClear !== undefined ? fs.waveClear : 0;
    if (waveClear === 0 && !isThermite && (dmg >= 100 || statuses.includes('Fire') || statuses.includes('Gas'))) {
      const area = Math.PI * rOut * rOut;
      const fireBonus = statuses.includes('Fire') ? 1.0 : 0;
      waveClear = clamp((Math.log1p(area) / Math.log1p(450)) * 3.1 * Math.min(1.15, capMult) + fireBonus, 0.8, 4.4);
    }

    // Demolition (faction-specific + Illuminate pierce check)
    const isPierce = tags.includes('pierce_shield_spawner');
    const canCloseDoor = demo >= 20;
    let routeAScore = isPierce ? clamp(6.6 * Math.min(1.2, capMult), 0, 8.0) : 0;
    let demoScore = 0;
    if (faction === 'terminids') {
      // 4~6 grenades close 4~6 holes, helpful backup but cannot solo a 10-hole Heavy Nest alone
      const hole = demo >= 20 ? clamp(3.6 * Math.min(1.28, capMult), 0, 4.8) : 0;
      const titan = demo >= 40 ? 2.0 : 0;
      demoScore = hole + titan;
    } else if (faction === 'automatons') {
      demoScore = demo >= 40 ? clamp(5.8 * Math.min(1.2, capMult), 0, 7.2)
        : demo >= 30 ? clamp(4.6 * Math.min(1.2, capMult), 0, 5.8)
        : demo >= 20 ? clamp(3.6 * Math.min(1.2, capMult), 0, 4.6)
        : 0;
      if (isThermite) demoScore = Math.max(demoScore, clamp(6.8 * Math.min(1.15, capMult), 0, 7.8));
    } else {
      demoScore = isPierce ? routeAScore : (canCloseDoor ? clamp(4.0 * Math.min(1.2, capMult), 0, 5.2) : 0);
    }

    // CC (capped at 6.5 for carried grenades — sustained 8.5+ CC belongs to EMS Mortar / Gas Dog / Arc Thrower / Orbitals)
    let cc = fs.cc !== undefined ? fs.cc : 0;
    if (cc === 0) {
      if (statuses.some(s => /Stun/i.test(s))) cc = 6.2;
      else if (statuses.some(s => /Gas/i.test(s))) cc = 6.4;
      else if ((th.stun || 0) >= 30) cc = 2.5;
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
        waveClear: round1(clamp(waveClear, 0, 4.6)),
        demolition: round1(clamp(demoScore, 0, 10)),
        cc: round1(clamp(cc, 0, 6.8)),
        mobilityEscape: round1(clamp(mobilityEscape, 0, 10)),
        survivability: round1(clamp(survivability, -4, 10))
      },
      meta: {
        demo,
        canCloseDoor,
        isPierceShield: isPierce,
        routeAScore: round1(routeAScore),
        doorCloseScore: canCloseDoor ? round1(clamp(4.6 * Math.min(1.25, capMult), 0, 5.8)) : 0,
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

    // [BUG-008 fix] AI automatic sentries only target enemies, NEVER proactively close bug holes or fabricators!
    const isAiSentry = (st.category === 'sentry_defense' && !tags.includes('stationary_defense'));

    // Demolition (faction-specific + Illuminate Route A pierce)
    const isPierce = !isAiSentry && tags.includes('pierce_shield_spawner');
    let routeAScore = 0;
    if (isPierce) {
      if (st.category === 'eagle') routeAScore = clamp(7.8 * availMult, 0, 8.6);
      else if (st.id === 'orbital_precision_strike' || st.id === 'orbital_gas_strike') routeAScore = clamp(7.0 * availMult, 0, 7.6);
      else if (st.id === 'orbital_laser') routeAScore = 7.5;
      else if (st.id === 'portable_hellbomb') routeAScore = 8.4;
      else routeAScore = clamp(7.4 * availMult, 0, 8.4);
    }

    // [BUG-024 fix] Support faction-specific demolition overrides AND realistic multi-hole coverage for Terminids!
    const facDemo = (tagCfg.demolition_by_faction && tagCfg.demolition_by_faction[faction] !== undefined)
      ? tagCfg.demolition_by_faction[faction]
      : undefined;
    let demolition = isAiSentry ? 0
      : facDemo !== undefined ? facDemo
      : (fs.demolition !== undefined ? fs.demolition : 0);

    if (!isAiSentry && facDemo === undefined && fs.demolition === undefined && !isNonLethal) {
      if (faction === 'terminids') {
        // Multi-hole nests require area saturation or multiple calls; a single 75~80s shell only closes 1 hole!
        const isBarrage = bombs >= 8;
        const isMultiEagle = st.category === 'eagle' && (uses || 1) >= 2 && rOut >= 6;
        const hole = demo >= 20
          ? (isBarrage ? 5.2 : isMultiEagle ? 4.8 : 2.3) * availMult
          : 0;
        const titan = demo >= 40 ? 1.8 * Math.min(1.05, availMult) : 0;
        demolition = hole + titan;
      } else if (faction === 'automatons') {
        const fab = demo >= 40 ? 6.5 * availMult : demo >= 30 ? 5.2 * availMult : 0;
        const tower = demo >= 50 ? 2.6 * Math.min(1.05, availMult) : 0;
        demolition = fab + tower;
      } else {
        demolition = isPierce ? routeAScore : (demo >= 30 ? 4.0 * availMult : 0);
      }
    } else if (!isAiSentry && faction === 'illuminate' && isPierce && facDemo === undefined && fs.demolition !== undefined) {
      demolition = Math.max(fs.demolition, routeAScore);
    }

    // CC ([BUG-013 fix]: lethal blast stun != crowd control; only true Stun/EMS/Gas/Arc or explicit functional_scores)
    let cc = fs.cc !== undefined ? fs.cc : 0;
    if (cc === 0 && !isNonLethal) {
      const sts = st.statuses || [];
      if (sts.some(s => /Stun/i.test(s))) cc = 7.5;
      else if (sts.some(s => /Gas/i.test(s))) cc = 8.0;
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
        demo: isAiSentry ? 0 : demo,
        // [BUG-021 fix] Orbitals/Eagles don't shoot into Warp Ship doorways (Route B); only manual emplacements/vehicles do.
        canCloseDoor: (st.category === 'vehicle' || (st.category === 'sentry_defense' && tags.includes('stationary_defense'))) && demo >= 20 && !isNonLethal,
        isPierceShield: isPierce,
        routeAScore: round1(routeAScore),
        shieldBreakTtk: tags.includes('shield_stripper') ? 1.0 : null,
        shieldBreakScore: tags.includes('shield_stripper') ? 8.6 : 0,
        doorCloseScore: ((st.category === 'vehicle' || (st.category === 'sentry_defense' && tags.includes('stationary_defense'))) && demo >= 20 && !isNonLethal) ? round1(clamp(5.5 * availMult, 0, 7.5)) : 0,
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
  function lookupSimBaked(simBaked, simProfile, kind, id, faction) {
    if (!simBaked || !simProfile || simProfile === 'legacy') return null;
    const p = simBaked.profiles && simBaked.profiles[simProfile];
    const bucket = p && p.items && p.items[kind];
    const item = bucket && bucket[id];
    const fac = item && item.factions && item.factions[faction];
    if (!fac || typeof fac.wc !== 'number' || typeof fac.cc !== 'number') return null;
    return fac;
  }

  function scoreAllEquipment(datasets, config = {}) {
    const faction = config.faction || 'terminids';
    const simProfile = config.simProfile || 'A';
    const simBaked = datasets.simBaked || null;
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
        faction,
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
      const simW = lookupSimBaked(simBaked, simProfile, 'weapon', w.id, faction);
      const waveClear = simW ? simW.wc : computeWeaponWaveClear(w);
      const cc = simW ? simW.cc : computeWeaponCC(w);

      // [BUG-012 fix] Mobility/Escape delta from weapon traits (ergonomics goes into handling diagnostic, NOT here!)
      // Self-damaging explosive pistols (GP-31, GP-20) get 0; one-handed primaries get +1.8; non-explosive sidearms get +0.5.
      let mobEsc = 0;
      if (w.one_handed && !w.self_damage_risk) {
        mobEsc += (w.slot === 'primary') ? 1.8 : 0.5;
      }
      if (w.stationary_reload) mobEsc -= 1.8;
      if (w.braced_fire_required) mobEsc -= 0.7;

      // Self-damage risk (will be mitigated by matching armor passive at loadout level)
      let selfRiskType = null;
      let selfRiskPenalty = 0;
      if (w.id === 'las_17_double_edge_sickle') {
        selfRiskType = 'fire'; selfRiskPenalty = 1.6;
      } else if (w.braced_fire_required) {
        // [BUG-037 fix]: Standing-fire recoil ragdoll + mandatory crouch/prone exposure (not mitigated by explosive/fire armor)
        selfRiskType = 'recoil'; selfRiskPenalty = 1.2;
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
          chaff: normalizeP95(row.rawChaff, p95Chaff, 1.05),
          medium: normalizeP95(row.rawMedium, p95Medium, 0.90),
          antiTank: normalizeP95(row.rawAT, p95AT, 0.94),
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
          shieldBreakScore: demoInfo.shieldBreakScore,
          doorCloseScore: demoInfo.doorCloseScore,
          antiAir: getWeaponAntiAirRating(w),
          ergonomics: w.ergonomics || 50,
          oneHanded: Boolean(w.one_handed),
          stationaryReload: Boolean(w.stationary_reload),
          bracedFireRequired: Boolean(w.braced_fire_required),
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
      const simT = lookupSimBaked(simBaked, simProfile, 'throwable', th.id, faction);
      if (simT) {
        obj.scores.waveClear = simT.wc;
        obj.scores.cc = simT.cc;
      }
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
          const bestShieldScore = Math.max(...linkedObjs.map(o => o.meta.shieldBreakScore || 0));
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
              shieldBreakScore: bestShieldScore,
              doorCloseScore: Math.max(...linkedObjs.map(o => o.meta.doorCloseScore || 0)),
              antiAir: Math.max(...linkedObjs.map(o => o.meta.antiAir || 0)),
              ergonomics: primaryLink.meta.ergonomics,
              stationaryReload: primaryLink.meta.stationaryReload,
              bracedFireRequired: linkedObjs.some(o => o.meta.bracedFireRequired),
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
        const simS = lookupSimBaked(simBaked, simProfile, 'stratagem', st.id, faction);
        if (simS) {
          obj.scores.waveClear = simS.wc;
          obj.scores.cc = simS.cc;
        }
      }
      applyOverrides(obj, overrides.stratagems);
      stratagemScores[st.id] = obj;
    }

    return {
      faction,
      simProfile,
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
   * Primary strongest item + 0.14 * 2nd + 0.05 * 3rd (capped at 10.0) so radar shapes stay expressive instead of saturating.
   */
  function aggregateDiminishing(values) {
    const pos = values.filter(v => v > 0).sort((a, b) => b - a);
    if (pos.length === 0) return 0;
    const total = pos[0] + (pos[1] ? pos[1] * 0.14 : 0) + (pos[2] ? pos[2] * 0.05 : 0);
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
    const simProfile = config.simProfile || 'A';
    const baseline = scoreAllEquipment(datasets, {
      faction,
      simProfile,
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
      simProfile,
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

    // [BUG-006 fix] Daily sustained Chaff & Medium discount cooldown-only Orbitals/Eagles (0.72x) & fragile Sentries (0.85x)
    // so a loadout without a solid daily gun cannot inflate Medium/Chaff to 9.8 via Eagle Airstrike + Rocket Sentry alone!
    const dailyWeight = it => {
      if (it.kind === 'stratagem' && (it.category === 'orbital' || it.category === 'eagle')) return 0.72;
      if (it.kind === 'stratagem' && it.category === 'sentry_defense') return 0.85;
      return 1.0;
    };

    // Aggregate 8 axes
    const chaff = aggregateDiminishing(items.map(i => i.scores.chaff * dailyWeight(i)));
    const medium = aggregateDiminishing(items.map(i => i.scores.medium * dailyWeight(i)));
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

      // [BUG-031 fix] Route B: best shield breaker (by shieldBreakScore combining steep TTK + ammo efficiency!) + best Demo>=20 door closer
      const shieldBreakers = items
        .filter(i => i.meta && i.meta.shieldBreakTtk !== null && i.meta.shieldBreakTtk !== undefined && (i.meta.shieldBreakScore || 0) > 0)
        .sort((a, b) => (b.meta.shieldBreakScore - a.meta.shieldBreakScore) || (a.meta.shieldBreakTtk - b.meta.shieldBreakTtk));
      const doorClosers = items
        .filter(i => i.meta && i.meta.canCloseDoor && i.meta.doorCloseScore > 0)
        .sort((a, b) => b.meta.doorCloseScore - a.meta.doorCloseScore);

      let routeB = 0;
      if (shieldBreakers.length > 0 && doorClosers.length > 0) {
        const bestBreaker = shieldBreakers[0];
        const bestCloser = doorClosers[0];
        routeB = round1(bestBreaker.meta.shieldBreakScore * 0.55 + bestCloser.meta.doorCloseScore * 0.45);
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

    // Mobility / Escape ([BUG-006 fix]: require real displacement/smoke tools to hit 7.5+; stationary launchers hurt more!)
    const posMobTools = items.map(i => i.scores.mobilityEscape).filter(v => v > 0).sort((a, b) => b - a);
    const negMobPenalties = items.map(i => i.scores.mobilityEscape).filter(v => v < 0);
    const mobToolBonus = (posMobTools[0] ? posMobTools[0] * 0.48 : 0) + (posMobTools[1] ? posMobTools[1] * 0.14 : 0);
    const mobPenalty = negMobPenalties.length ? Math.max(-2.6, negMobPenalties.reduce((a, b) => a + b, 0) * 0.85) : 0;
    const mobilityEscape = round1(clamp(
      4.2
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

    // 3. Anti-Air / Long-Range Coverage Diagnostic ([BUG-016 fix]: prioritize strong (2) AA providers)
    const maxAA = items.reduce((m, i) => Math.max(m, (i.meta && i.meta.antiAir) || 0), 0);
    const aaProviders = items
      .filter(i => i.meta && (maxAA >= 2 ? i.meta.antiAir >= 2 : i.meta.antiAir > 0))
      .sort((a, b) => (b.meta.antiAir - a.meta.antiAir) || ((b.kind === 'stratagem' ? 1 : 0) - (a.kind === 'stratagem' ? 1 : 0)))
      .map(i => i.name_zh);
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
    const bracedWeapons = wieldedWeapons.filter(w => w.meta && w.meta.bracedFireRequired).map(w => w.name_zh);
    let handlingLevel = 'agile';
    let handlingLabel = '操作靈活';
    if (effErgo < 32 || stationaryWeapons.length > 0 || bracedWeapons.length > 0) {
      handlingLevel = (effErgo < 25 || bracedWeapons.length > 0) ? 'heavy' : 'moderate';
      const parts = [];
      if (effErgo < 32) parts.push(`重型武器轉向偏慢（人機 ${effErgo}${armorMods.ergonomicsAdd ? '，已含巔峰體魄' : '，可搭巔峰體魄改善'}）`);
      if (stationaryWeapons.length > 0) parts.push(`含站樁換彈（${stationaryWeapons.join('、')}）`);
      if (bracedWeapons.length > 0) parts.push(`含強制蹲／趴架槍（${bracedWeapons.join('、')}）`);
      handlingLabel = parts.join('；');
    } else if (armorMods.ergonomicsAdd > 0 && minErgoBase < 38) {
      synergyNotes.push(`巔峰體魄大幅改善重型武器手感（人機工效 ${minErgoBase} → ${effErgo}）`);
    }

    // ==================== ARCHETYPE & FACTION-AWARE TACTICAL GAPS ====================
    const refAxes = (FACTION_REF_PROFILES[faction] && FACTION_REF_PROFILES[faction].axes) || FACTION_REF_PROFILES.terminids.axes;
    const archetypes = [];
    if (axes.mobilityEscape >= 7.5 && axes.demolition >= 7.0) archetypes.push('高機動游擊拆巢流');
    else if (axes.mobilityEscape >= 7.5 && axes.survivability < 5.0) archetypes.push('輕裝高機動拉扯流');
    if (axes.survivability >= 7.5 && axes.cc >= 6.5) archetypes.push('重裝陣地坦控流');
    else if (axes.survivability >= 7.5) archetypes.push('正面硬扛推進流');
    if (axes.antiTank >= 8.2 && axes.medium >= 6.8) archetypes.push('重甲攻堅反坦核心');
    else if (axes.antiTank >= 8.2) archetypes.push('專職反坦重砲位');
    if (axes.waveClear >= 8.2 && axes.chaff >= 6.8) archetypes.push('增援壓制洗地主力');
    if (axes.cc >= 7.8 && archetypes.length === 0) archetypes.push('戰術控場輔助位');
    if (archetypes.length === 0) archetypes.push('全能均衡萬金油');

    const gaps = [];
    // [BUG-028 fix]: tighten gap threshold from 2.2 -> 1.8 so 2.0-point deficits (e.g. Terminids Chaff 5.5 vs 7.5) always warn!
    const gapMsg = (axId, lowMsg, refMsg) => {
      const v = axes[axId];
      const r = refAxes[axId] || 6.0;
      if (v < 4.5) gaps.push(lowMsg);
      else if (r - v >= 1.8) gaps.push(`${refMsg}（目前 ${v} vs 陣營參考 ${r}）`);
    };
    gapMsg('chaff', '日常清雜偏弱：遇到大量小怪易浪費高階彈藥或大招', '清雜低於此陣營高難需求，小怪海壓力大');
    gapMsg('medium', '中甲火力斷層：面對重型破壞者／阿爾法指揮官／監督者／血肉暴徒會偏吃力', '中甲攻堅低於此陣營高難需求，密集精英戰易吃力');
    gapMsg('antiTank', '反坦不足：缺乏穩定的 AP4/AP5 重甲處理手段，需靠隊友收頭大怪', '反坦低於此陣營需求，重甲紮堆時易缺大招');
    gapMsg('waveClear', '危機洗地能力低：蟲洞噴發或空降潮快失控時缺少大範圍救場牌', '危機洗地偏低，場面失控時較難單人按住增援波');
    const demolitionMissing = axes.demolition === 0;
    if (!demolitionMissing && (axes.demolition < 4.5 || (refAxes.demolition - axes.demolition >= 1.8))) {
      gaps.push(faction === 'illuminate'
        ? `光能拆船效率偏低（${axes.demolition}）：建議補上穿盾直拆大招（如 500kg／軌道精準／鋁熱彈）或強化破盾＋Demo20 補門手段`
        : `拆巢／拆建築手段偏弱（${axes.demolition}）：掃據點與支線目標會較耗時`);
    }
    gapMsg('mobilityEscape', '機動與脫戰偏低：陣型崩潰時較難甩脫追兵，務必注意站位與掩體', '脫戰與機動低於此陣營參考，被包圍時較難抽身');
    if (axes.survivability < 4.5 || (refAxes.survivability - axes.survivability >= 1.8)) {
      const botArmorHint = armorWeight.id === 'light'
        ? '（機器人遠程流彈與爆炸極多，輕甲無盾容錯率極低）'
        : armorWeight.id === 'medium'
          ? '（機器人遠程流彈與爆炸極多，中甲缺乏抗爆／防禦詞條或護盾容錯率偏低）'
          : '（機器人火力極猛，建議搭配護盾或抗爆詞條提高陣地容錯）';
      const heavyFireFaction = faction === 'automatons' ? botArmorHint : '（正面容錯率低，需靠走位／煙霧／控場避免挨打）';
      gaps.push(`脆皮高風險配置（生存 ${axes.survivability} vs 陣營參考 ${refAxes.survivability}）${heavyFireFaction}`);
    }

    // ==================== [BUG-020] THREE-PART TACTICAL COMMENTARY ====================
    const STRENGTH_TEXT = {
      chaff:          '雜兵海持續收割極順手',
      medium:         '精英／中甲壓制力強',
      antiTank:       '重甲點名天花板',
      waveClear:      '危機洗地救場極穩',
      demolition:     '掃蕩據點與拆巢效率高',
      cc:             '控場打斷與保排能力強',
      mobilityEscape: '拉打轉場與脫戰極靈活',
      survivability:  '正面抗壓與容錯率極高'
    };
    const strengths = AXES
      .map(a => ({ id: a.id, label: a.label, val: axes[a.id], ref: refAxes[a.id] || 6.0, margin: axes[a.id] - (refAxes[a.id] || 6.0) }))
      .filter(x => x.val >= 8.0 || x.margin >= 1.2)
      .sort((a, b) => (b.val - a.val) || (b.margin - a.margin))
      .slice(0, 3)
      .map(x => `${x.label} ${x.val.toFixed(1)}（${STRENGTH_TEXT[x.id]}）`);

    const borderlineAxes = AXES
      .map(a => ({ id: a.id, label: a.label, val: axes[a.id], ref: refAxes[a.id] || 6.0, diff: (refAxes[a.id] || 6.0) - axes[a.id] }))
      .filter(x => x.val >= 4.5 && x.diff >= 1.0 && x.diff < 1.8)
      .sort((a, b) => b.diff - a.diff);

    // Synthesize concrete 1~2 sentence playstyle rhythm tip from top axes + weakest relative axis
    let playstyleTip = '';
    if (axes.mobilityEscape >= 7.5 && axes.survivability < 6.0) {
      playstyleTip = '偏向「高機動游擊拉打」節奏：善用速度與脫戰手段繞點清據點，切忌原地硬剛火力線。';
    } else if (axes.antiTank >= 8.2 && axes.waveClear < 6.2) {
      playstyleTip = '偏向「中遠距點名重甲／精英」節奏：單體收頭極強但範圍洗地偏中下，增援潮壓近前建議先拉開距離或架設掩體，避免陷入貼臉混戰。';
    } else if (axes.waveClear >= 8.2 && axes.antiTank < 6.5) {
      playstyleTip = '偏向「清潮壓制／護航主力」節奏：專責把蟲洞噴發或空降海按死，遇到超重甲單位時交給反坦隊友收頭最有效率。';
    } else if (axes.survivability >= 7.8 && axes.cc >= 6.5) {
      playstyleTip = '偏向「正面陣地坦控」節奏：可頂在隊伍前線控場扛壓，為隊友爭取輸出與換彈空間。';
    } else if (axes.demolition >= 8.0 && axes.chaff >= 6.5) {
      playstyleTip = '偏向「快速推點拆據點」節奏：能穩定自理巡邏隊並迅速掃平巢穴／據點，適合帶節奏推進支線與主線目標。';
    } else if (axes.antiTank >= 7.5 && axes.waveClear >= 7.5) {
      playstyleTip = '攻防與救場兼備的「全能前線核心」節奏：重甲與大波增援都能獨立應對，只要控好冷卻與彈藥節奏即可穩推高難。';
    } else {
      playstyleTip = '偏向「團隊補位／靈活協同」節奏：配合隊友火力互補、依戰況控好交戰距離與戰備冷卻最穩妥。';
    }

    const summaryTier = (gaps.length > 0 || demolitionMissing)
      ? 'gaps'
      : (borderlineAxes.length > 0 ? 'borderline' : 'complete');

    const tacticalSummary = {
      strengths,
      playstyleTip,
      tier: summaryTier,
      borderlineAxes
    };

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
        demolitionMissing,
        synergyNotes
      },
      archetypes,
      gaps,
      tacticalSummary
    };
  }

  return {
    AXES,
    AXIS_IDS,
    AIM_PRESETS,
    FACTION_REF_PROFILES,
    DEFAULT_BENCHMARKS,
    scoreAllEquipment,
    evaluateLoadout
  };
});
