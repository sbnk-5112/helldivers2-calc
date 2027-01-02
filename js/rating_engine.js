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
    const isGasCloud = statuses.some(s => /^Gas$/i.test(s)) || statuses.includes('Gas_Confusion');
    const isFirePool = statuses.includes('Fire') && !isThermite;
    const isArcGrenade = Boolean(th.projectile && th.projectile.damage_type === 'Arc');

    // [BUG-046 fix]: Chaff / Medium / AntiTank (include sustained Gas/Fire DoT clouds & Arc bounce grenades, not only instant blast dmg!)
    let chaff = fs.chaff !== undefined ? fs.chaff
      : (dmg >= 150 && rOut >= 5 && !isThermite) ? clamp(2.0 + (rOut / 10) * 1.8 * capMult, 0, 4.4)
      : (isFirePool && rOut >= 4) ? clamp(2.2 + (rOut / 10) * 1.2 * Math.min(1.25, capMult), 0, 3.7)
      : (isGasCloud && rOut >= 5) ? clamp(1.7 + (rOut / 10) * 1.5 * Math.min(1.25, capMult), 0, 3.2)
      : isArcGrenade ? clamp(1.8 * Math.min(1.2, capMult), 0, 2.4)
      : 0;
    let medium = fs.medium !== undefined ? fs.medium
      : (dmg >= 300 && ap >= 3 && !isThermite) ? clamp(2.2 + (dmg / 1000) * 1.8, 0, 4.6)
      : (isFirePool && rOut >= 4) ? clamp(1.1 + (rOut / 10) * 0.5, 0, 1.8)
      : isArcGrenade ? clamp(1.2 * Math.min(1.15, capMult), 0, 1.6)
      : 0;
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
      const isStatusUtility = (st.statuses || []).some(s => /Gas|Smoke|Stun/i.test(s)) || /gas|smoke|ems/i.test(st.id);
      if (fs.antiTank === undefined && !isStatusUtility && ap >= 5 && dmg >= 500) {
        antiTank = clamp((Math.log1p(dmg) / Math.log1p(4000)) * 6.2, 0, 6.8);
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
      else if (st.id === 'orbital_gatling_barrage') routeAScore = clamp(6.6 * availMult, 0, 7.0);
      else if (st.id === 'orbital_laser') routeAScore = 7.5;
      else if (st.id === 'portable_hellbomb') routeAScore = 8.4;
      else if (st.id === 'c4_pack') routeAScore = 8.0;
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

    // [#57 fix]: map mitigable stratagem self-risks (Tesla Tower -> arc; mortar/mine -> explosive) so resist armors trigger synergy
    let selfRiskType = null;
    let selfRiskPenalty = 0;
    if (survivability < 0) {
      selfRiskPenalty = Math.abs(survivability);
      if (st.id === 'tesla_tower' || tags.includes('cc_arc')) {
        selfRiskType = 'arc';
      } else if (st.id === 'mortar_sentry' || st.id === 'anti_personnel_minefield') {
        selfRiskType = 'explosive';
      } else if (tags.includes('fire_dot')) {
        selfRiskType = 'fire';
      } else if (tags.includes('gas_confusion')) {
        selfRiskType = 'gas';
      }
    }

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
        notes: tagCfg.notes || '',
        selfRiskType,
        selfRiskPenalty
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
      const isSupport = w.slot === 'support';
      const reloadMult = isPrimary
        ? (armorMods.primaryReloadMult || 1.0)
        : isSecondary
          ? (armorMods.secondaryReloadMult || 1.0)
          : isSupport ? (armorMods.supportReloadMult || 1.0) : 1.0;
      const spareMagsMult = w.requires_backpack ? 1.0 : (armorMods.spareMagsMult || 1.0);
      const simOpts = {
        superiorPacking: shipParams.superiorPacking,
        reloadMult,
        spareMagsMult,
        includeExplosion: true,
        includeDot: true
      };

      // [BUG-047 fix]: read true expendable cooldown directly from stratagems.json (EAT-17=70s, EAT-700=100s, Commando=120s, EAT-411=140s)
      const linkedStrat = stratagems.find(s =>
        s.linked_weapon && w.name_en && s.linked_weapon.toUpperCase() === w.name_en.toUpperCase()
      );
      const baseExpCd = (linkedStrat && linkedStrat.cooldown_s)
        ? linkedStrat.cooldown_s
        : (w.id === 'eat_17_expendable_anti_tank' ? 70
          : w.id === 'eat_700_expendable_napalm' ? 100
          : w.id === 'mls_4x_commando' ? 120
          : w.id === 'eat_411_leveller' ? 140
          : 120);
      const expCd = baseExpCd * shipParams.cooldownMult;
      const expTubes = (w.id === 'eat_17_expendable_anti_tank' || w.id === 'eat_700_expendable_napalm') ? 2 : 1;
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
      if (w.id.startsWith('las_17_double_edge_sickle')) {
        // [BUG-040 fix]: match all heat-stage modes (_m1.._m4) so Inflammable / Acclimated / Desert Stormer properly mitigate self-burn!
        selfRiskType = 'fire'; selfRiskPenalty = 1.6;
      } else if (w.braced_fire_required) {
        // [BUG-037 fix]: Standing-fire recoil ragdoll + mandatory crouch/prone exposure (not mitigated by explosive/fire armor)
        selfRiskType = 'recoil'; selfRiskPenalty = 1.2;
      } else if (w.self_damage_risk) {
        if ((w.statuses || []).some(s => /Gas/i.test(s)) && (!w.explosion || w.explosion.inner_damage < 50)) {
          selfRiskType = 'gas'; selfRiskPenalty = 1.0;
        } else if (w.projectile && w.projectile.damage_type === 'Spray') {
          selfRiskType = 'fire'; selfRiskPenalty = 1.2;
        } else if (w.explosion && w.explosion.inner_radius_m >= 2.0) {
          selfRiskType = 'explosive'; selfRiskPenalty = 1.4;
        } else if (w.explosion && w.explosion.inner_radius_m <= 1.2 && (w.explosion.inner_damage || 0) <= 125) {
          // [BUG-043 fix]: Mild close-range plasma splash (e.g. PLAS-1 Scorcher 1m/100dmg) — hurts at point-blank, lighter than 3~4m blast
          selfRiskType = 'explosive'; selfRiskPenalty = 0.6;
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
          ap: (w.projectile && w.projectile.ap) || 0,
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
      supportReloadMult: em.support_reload_mult || 1.0,
      spareMagsMult: em.spare_mags_mult || 1.0,
      ergonomicsAdd: em.ergonomics_add || 0,
      grenadeCapAdd: em.grenade_cap_add || 0,
      stimAdd: em.stim_add || 0,
      explosiveSelfRiskReduction: em.explosive_self_risk_reduction || 0,
      fireSelfRiskReduction: em.fire_self_risk_reduction || 0,
      gasSelfRiskReduction: em.gas_self_risk_reduction || 0,
      arcSelfRiskReduction: em.arc_self_risk_reduction || 0,
      recoilReduction: em.recoil_reduction || 0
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
        shieldBreakerBest: shieldBreakers.length ? { name: shieldBreakers[0].name_zh, ttk: shieldBreakers[0].meta.shieldBreakTtk, isCooldownStrike: shieldBreakers[0].category === 'orbital' || shieldBreakers[0].category === 'eagle' } : null,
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
      // [#52 fix]: c4_pack detonator occupies the support weapon slot in addition to backpack slot
      const occupiesSupport = sObj.category === 'support_weapon' || Boolean(sObj.meta && sObj.meta.tags && sObj.meta.tags.includes('occupies_support_weapon'));
      if (occupiesSupport) supportWeaponItems.push(sObj.name_zh);
    }
    if (backpackItems.length > 1) {
      conflicts.push(`背包欄位衝突：同時帶了 ${backpackItems.join(' ＋ ')}（無法同時背負）`);
    }
    if (supportWeaponItems.length > 1) {
      const nonExp = stratIds.filter(sid => {
        const s = scored.stratagems[sid];
        if (!s) return false;
        const occ = s.category === 'support_weapon' || Boolean(s.meta && s.meta.tags && s.meta.tags.includes('occupies_support_weapon'));
        return occ && (!s.meta || s.meta.ammoModel !== 'expendable');
      });
      if (nonExp.length > 1) {
        conflicts.push(`支援武器欄位重疊：${supportWeaponItems.join(' ＋ ')}（僅能同時持有一把主支援武器）`);
      }
    }

    // 2. Ammo Economy / Sustain Diagnostic
    const primaryItem = items.find(i => i.slotLabel === '主武器');
    const secondaryItem = items.find(i => i.slotLabel === '副武器');
    const throwableItem = items.find(i => i.slotLabel === '手榴彈');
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
      if (effErgo < 32) parts.push(`重型武器轉向偏慢（人機 ${effErgo}${armorMods.ergonomicsAdd ? `，已含${armorPassive.name_zh}` : '，可搭巔峰體魄／硬漢精神改善'}）`);
      if (stationaryWeapons.length > 0) parts.push(`含站樁換彈（${stationaryWeapons.join('、')}）`);
      if (bracedWeapons.length > 0) parts.push(`含強制蹲／趴架槍（${bracedWeapons.join('、')}）`);
      handlingLabel = parts.join('；');
    } else if (armorMods.ergonomicsAdd > 0 && minErgoBase < 38) {
      synergyNotes.push(`${armorPassive.name_zh} 改善重型武器手感（人機工效 ${minErgoBase} → ${effErgo}）`);
    }
    if (armorMods.primaryReloadMult < 1.0 && primaryItem) {
      const spareTxt = armorMods.spareMagsMult > 1.0 ? '並提升非背包武器備彈 +20%' : '';
      synergyNotes.push(`${armorPassive.name_zh} 加快主武器「${primaryItem.name_zh}」換彈速度（+30%）${spareTxt}`);
    }
    if (armorMods.secondaryReloadMult < 1.0 && secondaryItem) {
      synergyNotes.push(`${armorPassive.name_zh} 強化副武器「${secondaryItem.name_zh}」換彈速度（+40%）與拔槍穩定度`);
    }
    if (armorMods.supportReloadMult < 1.0 && supportItem) {
      synergyNotes.push(`${armorPassive.name_zh} 顯著加快支援武器「${supportItem.name_zh}」換彈速度（+30%）`);
    }
    if (armorMods.grenadeCapAdd > 0 && throwableItem) {
      synergyNotes.push(`${armorPassive.name_zh} 額外 +${armorMods.grenadeCapAdd} 顆「${throwableItem.name_zh}」，拆巢與爆破續航大增`);
    }
    if (armorMods.stimAdd > 0) {
      synergyNotes.push(`${armorPassive.name_zh} 額外 +${armorMods.stimAdd} 支治療針且無敵時間延長 2 秒，高壓換血容錯顯著提高`);
    }
    if (armorMods.recoilReduction > 0) {
      const highRecoilIds = new Set([
        'br_14_adjudicator', 'jar_5_dominator', 'ar_23_liberator', 'ar_23p_liberator_penetrator', 'ar_23c_liberator_concussive',
        'ar_61_tenderizer', 'ar_32_pacifier', 'ma5c_assault_rifle', 'sg_225_breaker', 'sg_225ie_breaker_incendiary',
        'mg_43_machine_gun', 'mg_206_heavy_machine_gun', 'm_105_stalwart', 'm_1000_maxigun', 'ac_8_autocannon_m1', 'ac_8_autocannon_m2'
      ]);
      const recoilTargets = wieldedWeapons.filter(w =>
        highRecoilIds.has(w.id) || (w.linkedWeaponIds && w.linkedWeaponIds.some(lid => highRecoilIds.has(lid)))
      );
      if (recoilTargets.length > 0) {
        const tNames = recoilTargets.slice(0, 2).map(w => w.name_zh).join('、');
        synergyNotes.push(`${armorPassive.name_zh} 蹲／趴降後座力加持，明顯提升「${tNames}」中遠距連射穩定度`);
      }
    }

    // ==================== ARCHETYPE & FACTION-AWARE TACTICAL GAPS ====================
    const refAxes = (FACTION_REF_PROFILES[faction] && FACTION_REF_PROFILES[faction].axes) || FACTION_REF_PROFILES.terminids.axes;

    // Composition trait signals (for richer archetypes, combo notes & faction commentary)
    const stratTagOf = (sid) => ((tagsData && tagsData.stratagems && tagsData.stratagems[sid]) ? (tagsData.stratagems[sid].tags || []) : []);
    const allStratTags = stratIds.flatMap(sid => stratTagOf(sid));
    // [#34 fix]: split sentry_defense cleanly into turrets, mines, manual emplacements & shield relay
    const defenseStratIds = stratIds.filter(sid => {
      const s = scored.stratagems[sid];
      return s && s.category === 'sentry_defense';
    });
    const turretSentryCount = defenseStratIds.filter(sid => /_sentry$|^tesla_tower$/.test(sid)).length;
    const mortarCount = defenseStratIds.filter(sid => /mortar_sentry$/.test(sid)).length;
    const directTurretCount = turretSentryCount - mortarCount;
    const mineCount = defenseStratIds.filter(sid => /mine/.test(sid)).length;
    const emplacementCount = defenseStratIds.filter(sid => /emplacement|battlement/.test(sid)).length;
    const hasShieldRelay = defenseStratIds.includes('shield_generator_relay');
    const defenseStratCount = defenseStratIds.length;
    const hasGuardDog = stratIds.some(sid => stratTagOf(sid).includes('drone_auto'));
    const hasSeekerGrenade = Boolean(throwableItem && throwableItem.id === 'g_50_seeker');
    const hasStealthDemoPack = stratIds.includes('c4_pack') || stratIds.includes('portable_hellbomb');
    const selfRiskItemCount = items.filter(i => ((i.meta && i.meta.selfRiskPenalty) || 0) > 0 || i.scores.survivability < 0).length;
    const isMartyrNukeBuild = (armorPassive.id === 'integrated_explosives' && stratIds.includes('portable_hellbomb'))
      || (selfRiskItemCount >= 4 && axes.demolition >= 9.5);
    const hasRedStrike = stratIds.some(sid => {
      const s = scored.stratagems[sid];
      return s && (s.category === 'orbital' || s.category === 'eagle');
    });
    const vehicleCount = stratIds.filter(sid => {
      const s = scored.stratagems[sid];
      return s && s.category === 'vehicle';
    }).length;
    const hasSmoke = allStratTags.includes('smoke') || items.some(i => /smoke|煙霧/i.test(i.id + ' ' + i.name_zh));
    const hasMobilityPack = allStratTags.includes('mobility') || stratIds.some(sid => /jump_pack|hover_pack|warp_pack/i.test(sid));
    const hasJumpOrHover = stratIds.includes('jump_pack') || stratIds.includes('hover_pack');
    const hasFireGear = items.some(i => /napalm|flam|incendiary|torcher|crisper|cremator|pyrotech|immolation|cookout|breaker_incendiary/i.test(i.id));
    const hasGasGear = items.some(i => /gas|sterilizer|speargun|dog_breath/i.test(i.id));
    const hasAreaGasOrEms = items.some(i => i.id !== 'dog_breath' && /gas|ems|sterilizer|stun|urchin/i.test(i.id));
    const hasArcGear = items.some(i => /arc_|blitzer|tesla|de_escalator|k_9|g_31_arc/i.test(i.id));
    const hasEmsOrStun = items.some(i => /ems|stun|arc_|blitzer|de_escalator|urchin/i.test(i.id));
    const hasAmmoHungrySupport = Boolean(supportItem && ['gl_21_grenade_launcher', 'mg_206_heavy_machine_gun', 'm_1000_maxigun', 'b_flam_80_cremator', 'rs_422_railgun', 'ac_8_autocannon_m1'].some(wid => (supportItem.linkedWeaponIds || [supportItem.id]).includes(wid)));
    const hasPrecisionSupport = Boolean(supportItem && /anti_materiel_rifle|railgun|laser_cannon|speargun|amw_20_apex/.test(supportItem.id + ' ' + (supportItem.linkedWeaponIds || []).join(' ')));
    const isDoubleEdgeSickle = Boolean(primaryItem && primaryItem.id.startsWith('las_17_double_edge_sickle'));
    const hasUnmitigatedDoubleEdge = isDoubleEdgeSickle && (armorMods.fireSelfRiskReduction || 0) < 0.4;
    const hasDoubleSelfBoom = Boolean(primaryItem && secondaryItem && primaryItem.meta.selfRiskType === 'explosive' && secondaryItem.meta.selfRiskType === 'explosive');
    const hasAnyExplosiveSelfRisk = items.some(i => i.meta && i.meta.selfRiskType === 'explosive');
    const hasIdleResistArmor = (armorPassive.id === 'inflammable' && !hasFireGear && !isDoubleEdgeSickle)
      || (armorPassive.id === 'advanced_filtration' && !hasGasGear)
      || (armorPassive.id === 'electrical_conduit' && !hasArcGear);
    const hasHeavySelfRisk = netRiskPenalty >= 1.8;
    const hasStationaryMobilityDrag = stationaryWeapons.length > 0 || bracedWeapons.length > 0;
    const portableDemoCount = items.filter(i => i.category !== 'orbital' && i.category !== 'eagle' && i.scores.demolition >= 4.5).length;
    const sortedAtItems = items.filter(i => i.scores.antiTank > 0).sort((a, b) => b.scores.antiTank - a.scores.antiTank);
    const onlyUltimatumAt = sortedAtItems.length > 0 && sortedAtItems[0].id === 'gp_20_ultimatum' && !sortedAtItems.slice(1).some(i => i.scores.antiTank >= 5.0);
    const isStealthArmor = armorPassive.id === 'reduced_signature' || armorPassive.id === 'scout';
    const maxCombatAxis = Math.max(axes.chaff, axes.medium, axes.antiTank, axes.waveClear);
    const coreCombatMin = Math.min(axes.chaff, axes.medium, axes.antiTank, axes.waveClear, axes.demolition);

    // Faction-specific vocabulary (eliminates cross-faction leaks in gaps & combos!)
    const FACTION_TERMS = {
      terminids: {
        chaff: '跳蟲／獵手小海',
        closeThreat: '跳蟲／獵手',
        medium: '阿爾法指揮官／膽汁噴吐蟲／蟲巢守衛',
        antiTank: '衝鋒蟲／泰坦／穿刺蟲',
        waveEvent: '蟲洞大噴發',
        spawner: '蟲巢',
        survivalThreat: '蟲群貼臉撲咬'
      },
      automatons: {
        chaff: '騎兵巡邏隊與火箭步兵',
        closeThreat: '狂戰士',
        medium: '重型破壞者／強化步行機／狂戰士',
        antiTank: '巨型殲滅者／坦克／移動工廠',
        waveEvent: '空降艇重裝海',
        spawner: '製造廠與探測塔',
        survivalThreat: '遠程流彈與火箭轟炸'
      },
      illuminate: {
        chaff: '無票者屍潮',
        closeThreat: '無票者／血肉暴徒',
        medium: '監督者／血肉暴徒',
        antiTank: '收割機／魟艦',
        waveEvent: '曲速船空降混編潮',
        spawner: '光能曲速船',
        survivalThreat: '屍潮包夾與監察官雷射'
      }
    };
    const F = FACTION_TERMS[faction] || FACTION_TERMS.terminids;

    const archetypes = [];
    // [#54] legendary martyr nuke archetype
    if (isMartyrNukeBuild) archetypes.push('民主獻身核爆教主');
    if (axes.survivability < 3.5 && axes.mobilityEscape >= 8.5) archetypes.push(hasMobilityPack ? '飛天玻璃大砲刺客' : '極限機動玻璃大砲');
    if (axes.mobilityEscape >= 7.2 && axes.demolition >= 7.0) archetypes.push('高機動游擊拆巢流');
    else if (axes.mobilityEscape >= 7.2 && (hasSmoke || hasMobilityPack)) archetypes.push('煙霧／位移拉扯脫戰流');
    else if (axes.mobilityEscape >= 7.2 && axes.survivability < 5.5) {
      // [#31 fix]: only say 輕裝 when actually wearing light armor
      archetypes.push(armorWeight.id === 'light' ? '輕裝高機動游擊流' : (isStealthArmor ? '高機動潛行游擊流' : '高機動拉打游擊流'));
    }
    if (turretSentryCount >= 4) archetypes.push('全自動砲塔艦隊');
    else if (turretSentryCount === 3) archetypes.push('絕地塔防工程師');
    else if (turretSentryCount === 2) archetypes.push(directTurretCount === 0 ? '曲射迫擊封鎖流' : '陣地砲塔防線流');
    if (mineCount >= 3) archetypes.push('步步驚心雷區教主');
    else if (mineCount === 2) archetypes.push('地雷封路焦土流');
    if (vehicleCount >= 1) archetypes.push('機甲／載具重裝突擊流');
    if ((hasFireGear && hasAreaGasOrEms) || (axes.cc >= 6.2 && axes.waveClear >= 7.2 && hasAreaGasOrEms)) archetypes.push('控殺一體焦土流');
    // [#56 fix]: prevent high-mobility guerrilla builds from being labeled 重裝陣地坦控流 simultaneously
    if (axes.survivability >= 7.2 && axes.cc >= 6.0 && axes.mobilityEscape < 7.0) archetypes.push('重裝陣地坦控流');
    else if (axes.mobilityEscape >= 7.2 && axes.cc >= 6.5) archetypes.push('高機動控場游擊流');
    else if (axes.survivability >= 7.2 && stationaryWeapons.length > 0 && axes.mobilityEscape < 5.0) archetypes.push('重裝掩體火力釘子');
    else if (axes.survivability >= 7.4 && axes.mobilityEscape < 7.5) archetypes.push('正面硬扛推進流');
    if (!isMartyrNukeBuild && maxCombatAxis >= 8.5 && axes.survivability < 3.8 && axes.mobilityEscape < 6.8) archetypes.push('高風險玻璃大砲流');
    // [#60] Elite all-target fire core (chaff + medium + antiTank all >= 8.5)
    if (axes.chaff >= 8.5 && axes.medium >= 8.5 && axes.antiTank >= 8.5) archetypes.push('全目標通殺火力核心');
    else if (axes.antiTank >= 8.2 && axes.medium >= 7.0 && axes.waveClear < 5.8) archetypes.push('遠程重甲點名專家');
    else if (axes.antiTank >= 8.2 && axes.medium >= 7.0) archetypes.push('重甲攻堅反坦核心');
    else if (axes.antiTank >= 8.2) archetypes.push('專職反坦重砲位');
    if (axes.waveClear >= 7.8 && axes.chaff >= 6.8) archetypes.push('增援壓制洗地主力');
    else if (axes.waveClear >= 8.2) archetypes.push('危機救場爆破王牌');
    // [#43 fix]: dedicated Chaff & Medium core archetypes so specialized horde/medium builds never fall into 萬金油
    if (axes.chaff >= 8.0 && axes.medium >= 8.0 && axes.antiTank < 6.0) archetypes.push('正面清潮火力絞肉機');
    else if (axes.chaff >= 8.2 && axes.medium < 8.0 && axes.waveClear < 7.8) archetypes.push('專職清雜護航位');
    else if (axes.medium >= 8.2 && axes.antiTank < 7.5 && axes.chaff < 8.0) archetypes.push('中甲精英獵殺專家');
    if (ammoLevel === 'self_sufficient' && axes.demolition >= 7.0 && axes.chaff >= 6.2 && !hasSupplyPack) archetypes.push('永動獨狼推點流');
    if (hasSupplyPack && (axes.chaff >= 6.8 || axes.medium >= 7.0)) archetypes.push('後勤補給火力支援位');
    if (axes.cc >= 6.8 && archetypes.length < 2) archetypes.push('戰術控場保排輔助位');
    if (coreCombatMin >= 6.5 && archetypes.length < 2) archetypes.push('六邊形全能前線核心');
    if (archetypes.length === 0) archetypes.push('均衡補位萬金油');
    if (archetypes.length > 3) archetypes.length = 3;

    // [#29 fix]: integer-tenth diff avoids JS float precision miss (e.g. 7.5 - 5.7 = 1.7999999999999998)
    const gapDiffTenths = (r, v) => Math.round((r - v) * 10);
    const isGapAxis = (axId) => {
      const v = axes[axId];
      const r = refAxes[axId] || 6.0;
      return v < 4.5 || gapDiffTenths(r, v) >= 18;
    };

    const gaps = [];
    const gapIds = [];

    // 1. Chaff gap (faction-specific)
    if (isGapAxis('chaff')) {
      gapIds.push('chaff');
      const v = axes.chaff, r = refAxes.chaff || 6.0;
      if (v < 4.5) {
        const ammoFix = (ammoLevel === 'ammo_hungry' && !hasSupplyPack) ? '（且目前偏耗彈，建議換連發主武或補 B-1 補給包）' : '';
        gaps.push(`日常清雜偏弱（${v}）：遇到大量${F.chaff}易浪費高階彈藥或被迫交大招${ammoFix}。`);
      } else {
        gaps.push(`日常清雜低於陣營參考（${v} vs ${r}）：面對綿延不斷的${F.chaff}時主武節奏偏緊，換彈空窗容易被逼退。`);
      }
    }

    // 2. Medium gap (faction-specific)
    if (isGapAxis('medium')) {
      gapIds.push('medium');
      const v = axes.medium, r = refAxes.medium || 6.0;
      if (v < 4.5) {
        gaps.push(`中甲火力斷層（${v}）：面對${F.medium}會明顯吃力，建議主／支援武至少補一件 AP3～4 穩定輸出。`);
      } else {
        gaps.push(`中甲攻堅偏弱（${v} vs 參考 ${r}）：高難成群的${F.medium}推進時壓制力不足，需優先瞄弱點或跟隊友集火。`);
      }
    }

    // 3. Anti-Tank gap (faction-specific + one-slot self-rescue tip when demo overflows)
    const hasSelfRescueDemoToAT = portableDemoCount >= 3 && axes.antiTank < 4.5;
    if (isGapAxis('antiTank')) {
      gapIds.push('antiTank');
      const v = axes.antiTank, r = refAxes.antiTank || 6.0;
      if (v < 4.5) {
        const selfRescue = hasSelfRescueDemoToAT
          ? '；自救提示：拆巢已溢出，將副武或手雷改帶鋁熱彈／最後通牒即可一格補齊'
          : '';
        gaps.push(`重甲反坦斷層（${v}）：面對${F.antiTank}缺乏穩定 AP4/AP5 殺傷手段，遇大怪需標記交給隊友收頭${selfRescue}。`);
      } else {
        gaps.push(`反坦低於陣營參考（${v} vs ${r}）：單隻${F.antiTank}尚可周旋，但多隻大怪同場時易缺大招或彈藥見底。`);
      }
    }

    // 4. Wave Clear gap (faction-specific + cause-specific)
    if (isGapAxis('waveClear')) {
      gapIds.push('waveClear');
      const v = axes.waveClear, r = refAxes.waveClear || 6.0;
      const recRed = faction === 'automatons' ? '軌道 120mm／380mm／飛鷹空襲' : '軌道凝固汽油／空爆／飛鷹集束';
      if (!hasRedStrike && turretSentryCount >= 3) {
        gaps.push(`缺乏瞬發洗地大招（${v} vs 參考 ${r}）：全砲塔配置在${F.waveEvent}壓境或砲塔被打爆時沒有紅球救場，可視任務挪一格帶${recRed}。`);
      } else if (!hasRedStrike) {
        gaps.push(`危機洗地偏低（${v} vs 參考 ${r}）：缺少範圍軌道／飛鷹救場牌，${F.waveEvent}快失控時單人較難按住場面（可考慮補${recRed}）。`);
      } else if (v < 4.5) {
        gaps.push(`危機洗地能力低（${v}）：現有戰備偏單體點殺，遇上${F.waveEvent}快失控時缺少大面積壓制牌（可補${recRed}）。`);
      } else {
        gaps.push(`危機洗地低於陣營參考（${v} vs ${r}）：${F.waveEvent}同時湧出時較難單人一口氣按住，建議提前拉開或交給洗地隊友連動。`);
      }
    }

    // 5. Demolition gap
    const demolitionMissing = axes.demolition === 0;
    if (demolitionMissing) gapIds.push('demolition');
    if (!demolitionMissing && isGapAxis('demolition')) {
      gapIds.push('demolition');
      const v = axes.demolition, r = refAxes.demolition || 6.0;
      gaps.push(faction === 'illuminate'
        ? `光能拆船效率偏低（${v} vs 參考 ${r}）：建議補上穿盾直拆大招（500kg／軌道精準／軌道毒氣／鋁熱彈）或強化破盾＋Demo20 補門手段。`
        : `拆巢／拆建築偏弱（${v} vs 參考 ${r}）：掃蕩大型${F.spawner}與支線目標會較耗時。`);
    }

    // 6. Mobility / Escape gap (cause-specific)
    if (isGapAxis('mobilityEscape')) {
      gapIds.push('mobilityEscape');
      const v = axes.mobilityEscape, r = refAxes.mobilityEscape || 6.0;
      if (hasStationaryMobilityDrag) {
        const dragNames = stationaryWeapons.concat(bracedWeapons).slice(0, 2).join('、');
        gaps.push(`機動受站樁重武拖累（${v} vs 參考 ${r}）：「${dragNames}」換彈／架槍期間極易遭包夾，開火前務必先卡掩體${turretSentryCount >= 1 ? '並善用自家哨戒吸引側翼火力' : '或緊跟清側翼隊友'}。`);
      } else if (armorWeight.id === 'heavy') {
        gaps.push(`重甲機動與轉點偏慢（${v} vs 參考 ${r}）：陣型崩潰時難靠跑速甩開追兵，建議提前規劃撤退路線或用煙霧／控場切斷追擊。`);
      } else {
        gaps.push(`脫戰與拉扯手段偏少（${v} vs 參考 ${r}）：缺少位移背包或煙霧彈，被${F.chaff}包圍時較難抽身，務必留意地形與退路。`);
      }
    }

    // 7. Survivability gap (cause-specific: unmitigated double-edge, double self-boom, multi self-risk, high-mob glass cannon, or faction armor baseline)
    if (isGapAxis('survivability')) {
      gapIds.push('survivability');
      const v = axes.survivability, r = refAxes.survivability || 6.0;
      if (hasUnmitigatedDoubleEdge) {
        gaps.push(`雙刃鐮刀自燃風險高（生存 ${v} vs 參考 ${r}）：未穿阻燃／抗火甲硬扛高熱自燒（裝備淨自傷扣 ${round1(netRiskPenalty)} 分），換回「阻燃」護甲即可立即大幅拉升生存。`);
      } else if (hasDoubleSelfBoom && hasIdleResistArmor) {
        gaps.push(`雙自爆＋護甲詞條空轉（生存 ${v} vs 參考 ${r}）：主副武皆有貼臉爆炸自傷，且「${armorPassive.name_zh}」未覆蓋爆炸（淨扣 ${round1(netRiskPenalty)} 分）；自救建議換穿「防禦工事」抗爆或改帶安全自衛副武。`);
      } else if (hasHeavySelfRisk) {
        gaps.push(`裝備自傷負擔偏重（生存 ${v} vs 參考 ${r}）：多件高危武器疊加扣掉 ${round1(netRiskPenalty)} 分生存，貼臉開火極易自爆自傷；建議拉開安全距離、改穿對應抗性甲或替換一件高危副武。`);
      } else if (axes.mobilityEscape >= 8.0) {
        // [#41 fix]: only mention 位移／高地 when carrying a mobility pack; light armor without pack uses 跑動走位／拉開距離
        const dodgeTool = hasMobilityPack ? '位移／高地' : '跑動走位／拉開距離';
        gaps.push(`高機動極限脆皮（生存 ${v} vs 參考 ${r}）：防線極薄但機動高達 ${axes.mobilityEscape}，請把${dodgeTool}當作你的隱形護盾，一旦停步硬扛${F.survivalThreat}幾乎零容錯。`);
      } else if (faction === 'automatons') {
        const botHint = armorWeight.id === 'light'
          ? '機器人遠程流彈與火箭極多，輕甲無盾容錯率極低，務必嚴格卡掩體探頭對射'
          : armorWeight.id === 'medium'
            ? '機器人遠程火力密集，中甲缺少抗爆詞條或能量護盾時切忌空地長曝露'
            : '機器人爆發火力極猛，建議搭配護盾或抗爆詞條提高陣地容錯';
        gaps.push(`正面容錯偏低（生存 ${v} vs 參考 ${r}）：${botHint}。`);
      } else {
        gaps.push(`正面容錯偏低（生存 ${v} vs 參考 ${r}）：面對${F.survivalThreat}扛不住幾下，務必靠拉打走位、煙霧或控場避免挨打。`);
      }
    }

    // ==================== RICH TACTICAL COMMENTARY ====================
    const STRENGTH_TIERS = {
      chaff:          { elite: '雜兵潮收割機，常規推進極順手', core: '雜兵海持續收割穩健', edge: '日常清雜高於陣營基準' },
      medium:         { elite: '中甲／精英蒸發器，重壓毫不手軟', core: '精英與中甲壓制力強', edge: '中甲處理領先陣營門檻' },
      antiTank:       { elite: '超重甲點名天花板，大怪見光死', core: '重甲反坦火力可靠', edge: '重甲應對餘裕充足' },
      waveClear:      { elite: '失控戰局核彈級救場王牌', core: '危機波次洗地壓制極穩', edge: '範圍救場能力出色' },
      demolition:     { elite: '據點推土機，掃巢拆營效率拉滿', core: '拆巢與支線推進效率高', edge: '拆建築手段充裕' },
      cc:             { elite: '全場定身鎖控大師，保排救場神隊友', core: '控場打斷與保排能力強', edge: '控場牽制表現突出' },
      mobilityEscape: { elite: '戰場鬼影，拉打轉場與脫戰極靈活', core: '拉打轉點與抽身能力強', edge: '機動容錯高於陣營基準' },
      survivability:  { elite: '正面移動堡壘，容錯率拉滿', core: '正面抗壓與生存極穩', edge: '生存防線優於陣營需求' }
    };
    const strengths = AXES
      .map(a => ({ id: a.id, label: a.label, val: axes[a.id], ref: refAxes[a.id] || 6.0, margin: axes[a.id] - (refAxes[a.id] || 6.0) }))
      .filter(x => x.val >= 7.8 || x.margin >= 1.2)
      .sort((a, b) => (b.val - a.val) || (b.margin - a.margin))
      .slice(0, 3)
      .map(x => {
        const t = STRENGTH_TIERS[x.id];
        const desc = x.val >= 9.0 ? t.elite : (x.val >= 7.8 ? t.core : t.edge);
        return `${x.label} ${x.val.toFixed(1)}（${desc}）`;
      });

    const borderlineAxes = AXES
      .map(a => ({ id: a.id, label: a.label, val: axes[a.id], ref: refAxes[a.id] || 6.0, diff: (refAxes[a.id] || 6.0) - axes[a.id], diffT: gapDiffTenths(refAxes[a.id] || 6.0, axes[a.id]) }))
      .filter(x => x.val >= 4.5 && x.diffT >= 10 && x.diffT < 18)
      .sort((a, b) => b.diffT - a.diffT);

    // Rich 18-branch playstyle rhythm commentary
    const axisValues = AXIS_IDS.map(k => axes[k]);
    const axisSpread = Math.max(...axisValues) - Math.min(...axisValues);
    let playstyleTip = '';
    if (isMartyrNukeBuild) {
      playstyleTip = `極致「民主獻身爆破」節奏：全身滿載超規格爆破物與核彈，直衝大型${F.spawner}或重兵據點一換多直接蒸發全場（引爆前務必先請隊友退後 50 公尺）！`;
    } else if (turretSentryCount >= 3) {
      if (directTurretCount === 0) {
        playstyleTip = `極致「曲射迫擊砲陣地封鎖」節奏：務必將迫擊砲藏在山坡或掩體後方避免遭集火拆毀，藉遠程曲射把戰場鎖成慢動作牢籠，自己${axes.antiTank < 4.5 ? `專注拉扯視野並標記${F.antiTank}交給反坦隊友收頭` : '專注保塔與點殺高威脅重甲'}。`;
      } else {
        playstyleTip = `極致「全自動塔防工程」節奏：守撤離、昇旗與防禦資產任務體驗拉滿，開戰前錯開高點架設直射砲塔${mortarCount > 0 ? '（迫擊砲則藏在掩體後方）' : ''}即可形成立體交叉火網，自己專注保塔與修補盲區。`;
      }
    } else if (mineCount >= 2) {
      playstyleTip = `偏向「區域封鎖佈雷」節奏：預先在${F.waveEvent}出口、撤退必經隘口與側翼撒雷，用連環地雷與控場把追兵活活拖死在雷區裡，自己順勢拉距離處理高威脅目標。`;
    } else if (turretSentryCount === 2) {
      // [#61 fix]: separate indirect mortars (hide behind cover) from direct turrets (high ground), and never tell antiTank < 4.5 to snipe heavies!
      if (directTurretCount === 0) {
        playstyleTip = `偏向「曲射迫擊砲陣地封鎖」節奏：觸發增援或守點前將迫擊砲藏在山坡／掩體後方防被打爆，藉遠程曲射持續癱瘓與消耗敵群，自己${axes.antiTank < 4.5 ? `專注拉扯視野並標記${F.antiTank}交給反坦隊友收頭` : `專注保砲台與點殺突進的${F.antiTank}`}。`;
      } else {
        const heavyTask = axes.antiTank < 4.5 ? `標記${F.antiTank}交給反坦隊友收頭` : `點殺突進的${F.antiTank}`;
        playstyleTip = `偏向「交叉火力陣地防線」節奏：觸發增援或守點前搶先在高地／側翼錯開架設哨戒${mortarCount > 0 ? '（迫擊砲藏在掩體後方）' : ''}，讓砲塔分擔正面雜兵與中甲壓力，自己專注保砲台並${heavyTask}。`;
      }
    } else if (vehicleCount >= 1) {
      // [#48 fix]: faction-accurate spawner name
      playstyleTip = `偏向「機甲重裝突破」節奏：平時靠隨身武器與低冷卻戰備推進，把載具留到大型${F.spawner}、旗幟或撤離點高壓波次一口氣輾壓。`;
    } else if ((hasFireGear && hasAreaGasOrEms) || (axes.cc >= 6.2 && axes.waveClear >= 7.2 && hasAreaGasOrEms)) {
      playstyleTip = '偏向「控殺一體焦土壓制」節奏：先用毒氣／靜電場把增援波釘在原地或打亂陣型，再讓火海與範圍爆炸吃滿全額傷害，控場兼收割效率極高。';
    } else if (axes.mobilityEscape >= 7.2 && axes.demolition >= 7.0) {
      playstyleTip = '偏向「高機動游擊拆點」節奏：靠高移速、位移或煙霧繞開正面泥淖，閃進據點秒拆目標後立刻抽身轉下一個點，打得快走得更快。';
    } else if (bracedWeapons.length > 0 || (stationaryWeapons.length > 0 && axes.mobilityEscape < 4.8)) {
      playstyleTip = '偏向「中遠距重砲架槍」節奏：正面火力兇猛但換彈／架槍空窗極吃站位，務必提前卡掩體或貼緊隊友側翼開火，別讓小怪海貼到臉上。';
    } else if (maxCombatAxis >= 8.5 && axes.survivability < 3.8 && axes.mobilityEscape < 6.8) {
      playstyleTip = '典型的「高風險玻璃大砲」節奏：輸出上限極高但容錯偏低，務必先搶掩體、先手秒高威脅目標，絕不跟敵人硬換血。';
    } else if (axes.mobilityEscape >= 7.2 && axes.survivability < 5.8) {
      const mobPrefix = armorWeight.id === 'light' ? '輕裝拉打拉扯' : (isStealthArmor ? '潛行高機動拉打' : '高機動拉打拉扯');
      playstyleTip = `偏向「${mobPrefix}」節奏：永遠保持移動與距離優勢，利用地形風箏追兵、切忌原地站樁硬剛火力線。`;
    } else if (axes.antiTank >= 8.2 && axes.waveClear < 5.8) {
      playstyleTip = '偏向「中遠距點名重甲／精英」節奏：單體點殺極強但缺乏危機範圍救場，增援潮成形前建議提早拉開距離或跟緊清潮隊友，別陷入貼臉混戰。';
    } else if (axes.waveClear >= 7.8 && axes.antiTank < 6.5) {
      playstyleTip = `偏向「增援壓制／護航主力」節奏：專責把${F.waveEvent}直接按死，遇到${F.antiTank}時標記交給反坦隊友收頭最省資源。`;
    } else if (axes.chaff >= 8.0 && axes.medium >= 8.0 && axes.antiTank < 6.0) {
      playstyleTip = `偏向「正面清潮與中甲絞肉」節奏：專責蒸發${F.chaff}與${F.medium}、替全隊清出乾淨空間，遇到${F.antiTank}立刻標記交給反坦隊友收頭。`;
    } else if (axes.chaff >= 8.2 && axes.medium < 8.0 && axes.waveClear < 7.8) {
      playstyleTip = `偏向「常駐清雜護航」節奏：貼緊重武隊友清理貼臉${F.chaff}與巡邏隊，不讓雜兵打斷隊友換彈與瞄準，遇${F.antiTank}標記交給專職反坦處理。`;
    } else if (axes.medium >= 8.2 && axes.antiTank < 7.5 && axes.chaff < 8.0) {
      playstyleTip = `偏向「精英中甲點殺」節奏：優先蒸發${F.medium}等中排高威脅核心，徹底瓦解敵方中堅火力線。`;
    } else if (axes.survivability >= 7.4 && axes.cc >= 6.0) {
      playstyleTip = '偏向「正面陣地坦控前排」節奏：能頂在隊伍最前方吃壓控場、打斷衝鋒與火力壓制，為隊友撐出安心換彈與瞄弱點的空間。';
    } else if (hasSupplyPack && hasAmmoHungrySupport) {
      playstyleTip = '偏向「彈藥自由持續火力」節奏：補給包直接解鎖高耗彈支援武器全力傾瀉，幾乎無須省子彈，還能順手幫反坦隊友補彈維持團隊節奏。';
    } else if (axes.demolition >= 7.8 && axes.chaff >= 6.5) {
      playstyleTip = '偏向「快節奏推點清道夫」節奏：巡邏隊能穩穩自理、據點巢穴拆得飛快，非常適合帶隊衝主支線目標。';
    } else if (axes.antiTank >= 7.5 && axes.waveClear >= 7.2) {
      playstyleTip = '攻防與救場兼備的「全能前線核心」節奏：重甲與失控增援波都能獨立接手，只要控好大招冷卻與彈藥節奏就能穩推高難。';
    } else if (axisSpread >= 5.0) {
      playstyleTip = '偏向「高度特化偏科」節奏：主力長板極為突出但另有明顯功能斷層，實戰務必圍繞強項發揮並仰賴隊友或補齊剩餘欄位。';
    } else {
      playstyleTip = '偏向「靈活補位／團隊協同」節奏：沒有過度極端的偏科，跟著團隊節奏控好交戰距離與戰備冷卻即可穩健發揮。';
    }

    // Build-specific combo / flavor highlights (max 3)
    const comboNotes = [];
    const arcItemCount = items.filter(i => /arc_|blitzer|tesla|de_escalator|k_9|g_31_arc/i.test(i.id)).length;
    // [#54] Martyr nuke build highlight
    if (isMartyrNukeBuild) {
      comboNotes.push(armorPassive.id === 'integrated_explosives'
        ? '☢️ 民主獻身核爆教主：內置炸藥＋滿身巨型爆破物，連陣亡都是輸出循環的一環——出發前唯一建議是請隊友與你保持 50 公尺安全距離！'
        : `☢️ 行走自走核彈：全身塞滿超規格爆破物（生存 ${axes.survivability}），火力毀天滅地——出發前唯一建議是請隊友與你保持 50 公尺安全距離！`);
    }
    // [#50] Ghost Demolition Agent
    if ((isStealthArmor || hasSmoke) && hasStealthDemoPack) {
      comboNotes.push('🕵️ 幽靈爆破特務：潛行匿蹤＋煙霧掩護＋遙控定點爆破，能全程避開正面團戰把敵方據點與支線目標拆個精光！');
    }
    // [#62] Dual-CC Mortar Cage & Iron Wall CC Tank
    if (stratIds.includes('ems_mortar_sentry') && stratIds.includes('gas_mortar_sentry')) {
      comboNotes.push('🌫️ 雙控迫擊毒霧牢籠：靜電迫擊砲原地定身＋毒氣迫擊砲持續致盲掉血，務必藏在山坡或掩體後方架設，能把整片戰場變成慢動作牢籠！');
    }
    if (axes.survivability >= 9.0 && axes.cc >= 9.0) {
      comboNotes.push('🛡️ 移動鐵壁控場聖坦：雙滿級坦度與控場讓你幾乎打不死也推不動，最適合幫重反坦與輸出隊友頂線開視野！');
    }
    // [#59] Full-Auto AI Fireteam
    if (hasGuardDog && turretSentryCount >= 1) {
      comboNotes.push(`🤖 AI 協同火力網：護衛犬護背＋哨戒砲架側翼${hasSeekerGrenade ? '＋追擊者無人機自動鎖敵' : ''}，一個人就能鋪出多角度立體交叉火力！`);
    }
    if (stratIds.includes('one_true_flag')) {
      const paladinExtra = (stratIds.includes('ballistic_shield_backpack') || armorPassive.id === 'peak_physique')
        ? '（搭配彈道盾／巔峰體魄近戰浪漫拉滿，但實戰火力仍請多仰賴機甲、戰備與隊友！）'
        : '（實戰火力請多仰賴機甲、戰備與隊友支援！）';
      comboNotes.push(`🚩 民主聖騎士認證：手舉唯一真旗衝鋒全場士氣 +1000%！${paladinExtra}`);
    }
    if ((armorMods.ergonomicsAdd || 0) >= 25 && minErgoBase <= 18) {
      comboNotes.push(`💪 肌肉猛男甩重砲：${armorPassive.name_zh}直接救活超低人機重武（人機 ${minErgoBase} → ${effErgo}），把笨重火神／重砲玩出指哪打哪手感！`);
    }
    if (arcItemCount >= 2) {
      comboNotes.push('⚡ 高壓電弧雷神流：多件電弧連鎖硬直能把大群近戰怪活活電到動彈不得，但務必提醒隊友保持安全距離或同穿導電甲！');
    }
    if (isDoubleEdgeSickle && armorMods.fireSelfRiskReduction >= 0.4) {
      comboNotes.push(hasSupplyPack
        ? `🔥 自燃永動體系：${armorPassive.name_zh}壓低雙刃鐮刀燒血代價，搭配補給包狂補治療針，就能常駐高熱 AP3/AP4 火力融化前線！`
        : `🔥 阻燃自燃組合：${armorPassive.name_zh}大幅壓低雙刃鐮刀高熱自燒代價，可更安心拉高熱度發揮 AP3/AP4 貫穿！`);
    }
    const pocketNukes = items.filter(i => i.id === 'gp_20_ultimatum' || i.id === 'g_123_thermite').map(i => i.name_zh);
    if (hasSupplyPack && pocketNukes.length > 0) {
      comboNotes.push(`🎒 移動爆破彈藥庫：補給包不只補治療針，更把「${pocketNukes.join('／')}」變成可連發的拆家與反坦常駐牌，極度解壓！`);
    } else if (hasSupplyPack && hasAmmoHungrySupport) {
      comboNotes.push('🔋 彈藥自由連動：補給包＋高耗彈重武徹底解除火力封印，可全程高壓輸出並支援隊友補給。');
    }
    if (primaryItem && secondaryItem && primaryItem.meta.ammoModel === 'standard' && secondaryItem.meta.ammoModel === 'heat') {
      comboNotes.push('🔁 實彈／散熱接力：主武換彈空窗切能量副武無縫補槍，常規清雜與中甲對射不斷檔。');
    }
    if (stationaryWeapons.length > 0 && turretSentryCount >= 1) {
      comboNotes.push('🛡️ 哨戒掩護換彈：哨戒砲能替站樁換彈的重武吸引火力與清側翼，開火前先架塔容錯大增。');
    }
    if (hasJumpOrHover && hasPrecisionSupport) {
      comboNotes.push(faction === 'illuminate'
        ? '🦅 屋頂飛天狙擊：靠飛行背包跳上城市屋頂徹底甩開無票者屍潮，從容點殺空中監察官、監視者與收割機關節！'
        : '🦅 制高點飛天狙擊：善用飛行背包搶佔高地制高點，避開近戰包圍同時安心點殺中遠距高威脅目標！');
    }
    if (stratIds.includes('warp_pack')) {
      comboNotes.push('🌀 閃現繞背拉線：傳送背包讓你秒躲火箭／衝鋒並瞬移抓側背弱點，把精準與蓄力武器的輸出窗口拉滿！');
    }
    if (mineCount >= 2) {
      comboNotes.push(`💣 連環雷區封鎖（${mineCount} 種地雷）：能把隘口、${F.waveEvent}落點與撤退路線鋪成死亡走廊，拖延與範圍殺傷效率極高。`);
    }
    if (axes.survivability < 3.5 && axes.mobilityEscape >= 8.5) {
      const kiteWord = hasMobilityPack ? '超高機動與位移搶高地／拉距離' : '輕甲高移速拉開距離與靈活走位';
      comboNotes.push(`🪽 極限拉打脆皮：靠${kiteWord}保命，但生存僅 ${axes.survivability}，貼臉幾乎零容錯！`);
    }
    if ((hasFireGear && hasAreaGasOrEms) || (hasEmsOrStun && axes.waveClear >= 7.0)) {
      comboNotes.push('🧪 控殺連攜生效：先上混亂／定身封住走位，再交範圍傷害或火池收割，實戰清場倍率遠超單獨施放。');
    }
    if ((hasSmoke || hasMobilityPack) && axes.demolition >= 7.0) {
      // [#37 fix]: faction-accurate spawner name
      comboNotes.push(`💨 獨狼推點套路：進點速拆${F.spawner}後立刻拉煙或位移脫戰，能極低戰損掃光支線據點。`);
    }
    if (turretSentryCount >= 3) {
      comboNotes.push(`🗼 全自動砲塔艦隊（${turretSentryCount} 座）：守撤離、昇旗與防禦任務火力覆蓋拉滿；但推大型據點較缺瞬發轟炸手段。`);
    } else if (turretSentryCount === 2 && directTurretCount >= 1) {
      comboNotes.push('🗼 多砲塔防線（2 座）：開戰前錯開高點架設可形成交叉火網，但記得優先清理會撞塔的重甲。');
    }
    if (ammoLevel === 'self_sufficient' && !hasSupplyPack) {
      comboNotes.push('⚡ 零補給依賴：全能量／散熱體系幾乎不吃補給箱，非常適合脫隊繞點並把補給留給重武隊友。');
    }
    if (faction === 'illuminate' && demoDetail && demoDetail.routeA >= 7.0 && demoDetail.routeB >= 6.5) {
      comboNotes.push('🛸 光能拆船雙保險：穿盾直拆大招冷卻時，依然能靠破盾＋補門順暢清營，完全不卡手。');
    }
    if (scored.aimPreset === 'spray' && axes.chaff >= 6.5 && axes.medium >= 6.5 && axes.antiTank >= 7.0) {
      comboNotes.push('🎯 低操作門檻認證：即使在「潑水容錯（15% 弱點）」基準下三階火力依然全面達標，亂戰不挑槍法、容錯極高！');
    }
    if (comboNotes.length > 3) comboNotes.length = 3;

    // Practical tactical cautions (ordered by real-world urgency; max 4 so critical warnings never get crowded out)
    const cautionNotes = [];
    if (stratIds.length < 4) {
      cautionNotes.push(`🧩 尚有 ${4 - stratIds.length} 個戰備格未填：可直接依下方缺口補上對應戰備（例如反坦、洗地或拆巢紅球）來完成配裝！`);
    }
    if (hasDoubleSelfBoom) {
      // [#55 fix]: faction-accurate close-range threat wording
      cautionNotes.push(`💥 雙自爆死角：主副武貼臉開火皆有爆炸自傷風險，被${F.closeThreat}貼身時沒有安全自衛手段，務必拉開距離或搭配控場手雷！`);
    }
    if (hasUnmitigatedDoubleEdge) {
      cautionNotes.push(`🔥 雙刃鐮刀未搭防火甲：未穿阻燃／抗火護甲時高熱自燒掉血極快，務必嚴格控溫或靠補給包頻繁插針${isStealthArmor ? '（且自燃發光配潛行甲略顯反差）' : ''}！`);
    }
    if (stratIds.includes('tesla_tower') && (armorMods.arcSelfRiskReduction || 0) < 0.5) {
      cautionNotes.push('⚡ 特斯拉電塔高壓警戒：未穿導電抗電甲時靠近極易被瞬間電成焦炭，務必架在側翼遠離隊友動線與近戰衝鋒路線！');
    }
    if (armorPassive.id === 'inflammable' && !hasFireGear && !isDoubleEdgeSickle) {
      cautionNotes.push(`🛡️ 護甲被動疑似空轉：目前穿「阻燃」但整套零火焰裝備（除針對焚燒兵團外可考慮換甲${hasAnyExplosiveSelfRisk ? '，有爆炸自傷可改搭防禦工事' : ''}）。`);
    } else if (armorPassive.id === 'advanced_filtration' && !hasGasGear) {
      cautionNotes.push('🛡️ 護甲被動疑似空轉：目前穿「進階過濾」但整套零毒氣裝備，建議確認是否忘記切換護甲。');
    } else if (armorPassive.id === 'electrical_conduit' && !hasArcGear) {
      cautionNotes.push('🛡️ 護甲被動疑似空轉：目前穿「導電」但整套零電弧裝備（除防光能電塔／收割機近戰外可考慮改搭其他被動）。');
    }
    if (mineCount >= 2) {
      cautionNotes.push(`⚠️ 友軍踩雷警戒：攜帶 ${mineCount} 種地雷極易封死隊友退路，投放時務必標記並避開撤離點正中央與隊友腳下！`);
    }
    if (stratIds.length >= 3 && defenseStratCount === stratIds.length && turretSentryCount >= 2) {
      cautionNotes.push('🏰 純防禦戰備結構：零瞬發轟炸與反坦支援武器，進攻大型據點或遭遇遠程坦克／移動工廠直壓砲塔時會較吃力。');
    }
    if (ammoLevel === 'ammo_hungry' && !hasSupplyPack) {
      cautionNotes.push('🪫 高耗彈提醒：目前武器體系極度吃彈且未帶補給包，務必緊跟團隊補給箱與地圖彈藥點，避免混戰斷彈！');
    }
    if (hasSelfRescueDemoToAT) {
      cautionNotes.push(`🧨 拆巢溢出／反坦斷層：隨身已帶 ${portableDemoCount} 件拆巢裝備（拆巢 ${axes.demolition}）但反坦僅 ${axes.antiTank}，建議釋放副武或手雷格改帶鋁熱彈／最後通牒補重甲。`);
    }
    if (onlyUltimatumAt) {
      cautionNotes.push(`🎯 反坦單點押寶留意：目前重甲火力幾乎全壓在超短拋物線的「GP-20 最後通牒」${hasSupplyPack ? '（幸好有補給包撐彈量）' : '（且未帶補給包僅 2 發！）'}，遇遠距重甲或連續多隻大怪極易卡手。`);
    }
    // [#51] Zero support weapon + light-pen primary sustained combat caution
    if (!supportItem && vehicleCount === 0 && primaryItem && primaryItem.meta && (primaryItem.meta.ap || 0) <= 2) {
      cautionNotes.push('🔫 零支援武＋輕穿主武留意：未攜帶常駐支援武器且主武僅輕穿（AP2），戰備／炸藥冷卻期難以正面硬拚高血量精英或重甲，建議嚴格靠脫戰拉扯或撿地圖支援武器補火力！');
    }
    if ((faction === 'automatons' || faction === 'illuminate') && antiAir.level === 'blind_spot') {
      const airThreat = faction === 'automatons' ? '砲艇巡邏隊與砲艇工廠' : '魟艦與高空監察官';
      cautionNotes.push(`✈️ 對空完全盲區：本套缺乏有效打擊${airThreat}的遠程對空手段，遇空中威脅務必先卡掩體並標記交給隊友！`);
    }
    if (stratIds.includes('ballistic_shield_backpack') && primaryItem && !primaryItem.meta.oneHanded) {
      cautionNotes.push(`🛡️ 彈道盾雙手武留意：主武器「${primaryItem.name_zh}」為雙手武器，手持時彈道護盾會收至背後護背，正面舉盾僅適用單手副武／旗幟／單手衝鋒槍。`);
    }
    if (throwableItem && throwableItem.id === 'k_2_throwing_knife') {
      cautionNotes.push('🔪 飛刀整活留意：K-2 飛刀無法拆巢或控場（八維貢獻皆為 0），高難實戰若非刻意追求無聲潛行／帥氣整活，建議改帶功能型手榴彈！');
    }
    if (stratIds.includes('eagle_cluster_bomb') && stratIds.includes('orbital_airburst_strike')) {
      cautionNotes.push(`💥 空爆＋集束雙誤傷王：兩張都是廣域清潮神牌兼友軍殺手，投放前務必標記並確認隊友${turretSentryCount >= 1 ? '與自家哨戒砲' : ''}安全距離！`);
    } else if (stratIds.includes('eagle_cluster_bomb') && (turretSentryCount >= 1 || hasGasGear)) {
      cautionNotes.push(`⚠️ 集束誤傷留意：飛鷹集束炸彈灑射範圍極寬且拆不了重建築，投放時記得避開隊友${turretSentryCount >= 1 ? '與自家哨戒砲' : '與近戰防線'}！`);
    }
    if (faction === 'illuminate' && demoDetail && demoDetail.routeA === 0 && demoDetail.shieldBreakerBest && demoDetail.shieldBreakerBest.isCooldownStrike) {
      cautionNotes.push(`🛸 無穿盾直拆留意：光能拆船完全仰賴路線 B，且最快破盾手為冷卻型戰備（${demoDetail.shieldBreakerBest.name}），連拆多艘曲速船時請留意冷卻與主武破盾彈藥節奏。`);
    }
    const hasOverchargeRiskWeapon = items.some(i =>
      /epoch|rs_422_railgun/.test(i.id) || (i.linkedWeaponIds && i.linkedWeaponIds.some(l => /epoch|rs_422_railgun/.test(l)))
    );
    if (hasOverchargeRiskWeapon && armorMods.explosiveSelfRiskReduction <= 0) {
      cautionNotes.push('⚡ 過充操作留意：配裝含高風險蓄力支援武器（紀元／磁軌砲）且無抗爆護甲，高壓混戰請抓準蓄力與近身爆風節奏。');
    }
    if (faction === 'automatons' && stratIds.includes('gatling_sentry')) {
      cautionNotes.push('⚠️ 機器人帶加特林哨戒留意：AP3 打重甲易跳彈且高速轉頭掃射容易誤傷隊友，建議架在側翼高點專清小兵。');
    }
    const portableHeavyAtCount = items.filter(i => i.category !== 'sentry_defense' && i.scores.antiTank >= 7.0).length;
    if (portableHeavyAtCount >= 3 && axes.cc < 2.0) {
      const ccWord = axes.cc < 0.8 ? '硬控近乎為零' : '硬控偏低';
      cautionNotes.push(`⚖️ 反坦溢出／${ccWord}留意：已帶 ${portableHeavyAtCount} 張隨身／空襲高反坦牌但${ccWord}（控場 ${axes.cc}），若實戰常被${F.closeThreat}貼臉，可把多餘反坦位換成毒氣或暈雷。`);
    }
    if (stratIds.includes('orbital_laser')) {
      cautionNotes.push('🔦 軌道雷射配額提醒：整場任務限用 3 次且冷卻偏長，建議留給大型據點、雙重增援或撤離救場再交。');
    }
    if (cautionNotes.length > 4) cautionNotes.length = 4;

    // Faction-specific tactical checkup (1 concise sentence tailored to current faction + radar)
    const hasReliablePortableAT = items.some(i => i.category !== 'sentry_defense' && i.category !== 'orbital' && i.scores.antiTank >= 7.0);
    let factionNote = '';
    if (faction === 'terminids') {
      if (axes.mobilityEscape < 5.0 && axes.cc < 5.0) {
        factionNote = '🪲 蟲族實戰體檢：機動與控場雙低，被跳蟲／掠食者貼臉時幾乎沒有容錯，務必提早清前排並預留後退路線。';
      } else if (axes.antiTank >= 7.8 && !hasReliablePortableAT) {
        factionNote = '🪲 蟲族實戰體檢：反坦高度依賴哨戒或弱點磨血補刀，砲塔冷卻或被撞碎時面對多隻衝鋒蟲／泰坦極吃走位與拉扯。';
      } else if (axes.chaff >= 7.5 && axes.waveClear >= 7.2 && axes.antiTank >= 7.5) {
        factionNote = '🪲 蟲族實戰體檢：小蟲海、蟲洞增援與衝鋒／泰坦全線有解，高難正面推巢與守撤離都相當紮實。';
      } else if (axes.antiTank >= 8.0 && axes.chaff < 6.0) {
        factionNote = '🪲 蟲族實戰體檢：處理衝鋒蟲與泰坦很輕鬆，但面對綿延不斷的跳蟲／獵手小海時主武壓力偏大。';
      } else if (axes.cc >= 6.5 || axes.mobilityEscape >= 7.5) {
        factionNote = '🪲 蟲族實戰體檢：拉扯與防貼臉能力優秀，打高壓蟲海時很能靠走位或控場替自己爭取輸出窗口。';
      } else {
        factionNote = '🪲 蟲族實戰體檢：常規火力穩定，實戰多留意蟲洞增援節奏與衝鋒蟲側襲角度即可。';
      }
    } else if (faction === 'automatons') {
      if (axes.survivability < 5.2) {
        factionNote = '🤖 機器人實戰體檢：機器人流彈與火箭密集，目前生存偏脆，建議嚴格卡掩體探頭對射、避免空地長曝露。';
      } else if (axes.medium >= 7.5 && axes.antiTank >= 7.8 && antiAir.level === 'strong') {
        factionNote = '🤖 機器人實戰體檢：重破壞者、強化步行機、坦克／工廠與砲艇全數覆蓋，標準的高難機器人硬核推線配置！';
      } else if (antiAir.level === 'blind_spot') {
        factionNote = '🤖 機器人實戰體檢：地面交戰OK，但缺乏對空手段，遇上砲艇巡邏隊或砲艇工廠會相當棘手。';
      } else if (axes.medium >= 7.5 && axes.antiTank < 6.8) {
        factionNote = '🤖 機器人實戰體檢：清中甲破壞者與步行機非常俐落，遇到移動工廠與多台坦克時建議搭配隊友重反坦速拆。';
      } else {
        factionNote = '🤖 機器人實戰體檢：中遠距交戰結構穩健，善用掩體節奏與遠拆製造廠能有效壓低敵方增援壓力。';
      }
    } else {
      // [#48 & #49 fix]: never praise shield breaking when demolition < 4.5 or shieldBreakTtk > 10s!
      const weakIllumShip = axes.demolition < 4.5 || (demoDetail && demoDetail.routeA === 0 && (!demoDetail.shieldBreakerBest || demoDetail.shieldBreakerBest.ttk > 10));
      if (axes.chaff >= 7.2 && axes.medium >= 7.0 && axes.demolition >= 7.0 && antiAir.level !== 'blind_spot') {
        factionNote = '🛸 光能實戰體檢：無票者屍潮、監察官／血肉暴徒與曲速船拆營節奏順暢，應對高難混編潮很得心應手。';
      } else if (weakIllumShip) {
        factionNote = `🛸 光能實戰體檢：缺乏快速破盾或穿盾直拆手段，掃蕩曲速船據點會非常吃力${antiAir.level === 'blind_spot' ? '，且對空盲區遇魟艦與高空監察官也極被動' : ''}。`;
      } else if (axes.chaff < 6.0) {
        factionNote = '🛸 光能實戰體檢：無票者數量極多且貼臉快，目前日常清雜偏吃緊，容易在換彈空窗被屍潮包夾。';
      } else if (axes.antiTank < 6.0) {
        factionNote = '🛸 光能實戰體檢：清無票者與監察官順手，但面對收割機破盾後的關節收頭與高血量單位會較耗時。';
      } else if (antiAir.level === 'blind_spot') {
        factionNote = '🛸 光能實戰體檢：地面清潮與拆營沒問題，但對空完全盲區，遇上魟艦俯衝與高空監察官只能卡掩體交給隊友。';
      } else {
        factionNote = '🛸 光能實戰體檢：破盾與多目標壓制節奏不錯，實戰優先處理空中的高階監察官與監視者避免無限叫援。';
      }
    }

    // Faction-authentic, non-redundant teammate complement & squad division-of-labor scripts
    // [#53 & #58 fix]: real hard gapIds ALWAYS take precedence over secondary cautions, never push Supply Pack to self-sufficient builds, and deduplicate Illuminate ship-destroyer hints!
    const playerHasGasOrStrongCc = hasGasGear || hasAreaGasOrEms || axes.cc >= 4.5;
    const playerNeedsAmmoBuddy = ammoLevel === 'ammo_hungry' && !hasSupplyPack;
    const alreadyHasIllumDemoBuddy = faction === 'illuminate' && gapIds.includes('demolition');
    const pairingHints = [];
    const addHint = (text) => {
      if (text && !pairingHints.includes(text)) pairingHints.push(text);
    };

    if (gapIds.includes('antiTank')) {
      addHint(faction === 'automatons'
        ? '帶無後座力／反坦克陣地／500kg 的「重坦與工廠拆遷隊友」'
        : faction === 'illuminate'
          ? '帶雷射砲／反器材／機砲的「收割機與魟艦點殺隊友」'
          : '帶無後座力／類星體／長矛的「衝鋒與泰坦點殺隊友」');
    }
    if (gapIds.includes('waveClear')) {
      addHint(faction === 'automatons'
        ? '帶軌道 120mm／380mm 或飛鷹空襲的「重火力壓制隊友」'
        : faction === 'illuminate'
          ? '帶飛鷹集束／凝固汽油或機槍哨戒的「屍潮清場隊友」'
          : '帶軌道凝固汽油／空爆或飛鷹集束的「蟲潮洗地救場隊友」');
    }
    if (gapIds.includes('demolition')) {
      addHint(faction === 'illuminate'
        ? '帶 500kg／軌道精準穿盾拆船的「拆營攻堅隊友」'
        : faction === 'automatons'
          ? '帶 500kg／飛鷹空襲／無後座力的「遠距拆廠隊友」'
          : '帶榴彈發射器／十字弓／500kg 的「高速清巢隊友」');
    }
    if (gapIds.includes('chaff')) {
      addHint(faction === 'automatons'
        ? '拿連發步槍／機槍／機槍哨戒的「清兵壓制隊友」'
        : faction === 'illuminate'
          ? '拿高射速機槍／電弧／火焰噴射器的「無票者清潮隊友」'
          : '拿機槍／噴火／高擊退霰彈的「前排清蟲護航隊友」');
    }
    if (gapIds.includes('medium')) {
      addHint(faction === 'automatons'
        ? '拿機砲／反器材／磁軌砲的「破壞者與步行機點殺手」'
        : faction === 'illuminate'
          ? '拿機砲／高射速機槍／電漿武器的「監察官與血肉暴徒殺手」'
          : '拿榴彈／機砲／重穿主武的「中甲精英清道夫」');
    }
    if (gapIds.includes('survivability') || gapIds.includes('mobilityEscape')) {
      if (hasStationaryMobilityDrag && axes.mobilityEscape < 6.0) {
        addHint(faction === 'automatons'
          ? '能架護盾中繼站或幫清側翼狂戰士的「陣地掩護隊友」'
          : faction === 'illuminate'
            ? '幫清無票者屍潮並掩護換彈空窗的「近衛護航隊友」'
            : '拿高擊退霰彈／機槍幫清貼臉小蟲的「近衛護航隊友」');
      } else if (!playerHasGasOrStrongCc) {
        addHint(faction === 'automatons'
          ? '帶護盾產生器中繼站或煙霧彈的「掩體保排隊友」'
          : faction === 'illuminate'
            ? '帶毒氣／靜電場或高射速清潮的「控場護航隊友」'
            : '帶毒氣／靜電場或高擊退清潮的「控場保排隊友」');
      } else if (axes.chaff >= 8.5) {
        // [#41 & #53 fix]: player dominates chaff; never repeat Illuminate demo hint if demolition gap already added it!
        addHint(faction === 'automatons'
          ? '帶護盾中繼站或遠程反坦的「陣地保排隊友」'
          : faction === 'illuminate'
            ? (alreadyHasIllumDemoBuddy
              ? '帶機砲／雷射砲負責遠程對空與點殺收割機的「防空火力隊友」'
              : '帶 500kg／軌道精準穿盾拆船與遠程對空的「攻堅點殺隊友」')
            : '帶無後座力／長矛遠程秒衝鋒與泰坦的「重反坦保排隊友」');
      } else {
        // Player already owns gas/strong CC: never recommend duplicate gas/CC or duplicate Illuminate demo!
        addHint(faction === 'automatons'
          ? '帶護盾中繼站或正面重甲拉仇恨的「前排抗線隊友」'
          : faction === 'illuminate'
            ? (alreadyHasIllumDemoBuddy
              ? '拿高射速機槍正面扛線破盾並幫清無票者的「前排護航隊友」'
              : '帶 500kg／軌道精準穿盾拆船或機槍正面扛線破盾的「前排攻堅隊友」')
            : '拿機槍／噴火正面扛線清蟲的「前排護航隊友」');
      }
    }
    // Secondary helpers (only fill remaining slots AFTER real hard gapIds)
    if (playerNeedsAmmoBuddy) {
      addHint('帶 B-1 補給包的「彈藥後勤隊友」');
    }
    if (!gapIds.includes('antiTank') && onlyUltimatumAt) {
      addHint(faction === 'automatons'
        ? '帶遠程無後座力／類星體的「中遠距反坦隊友」'
        : '能拉開距離收泰坦／重甲的「遠程重反坦隊友」');
    }

    let squadPairing = '';
    if (pairingHints.length > 0 && (gaps.length > 0 || demolitionMissing)) {
      // [#40 fix]: remove stray half-width spaces around topPicks
      const topPicks = pairingHints.slice(0, 2).join('＋');
      if (hasStationaryMobilityDrag && axes.mobilityEscape < 6.0) {
        squadPairing = `分工建議：開戰前請${topPicks}幫穩住側翼與換彈空窗，讓你安心架砲點殺高威脅目標。`;
      } else if (turretSentryCount >= 3 || mineCount >= 2) {
        squadPairing = `分工建議：你專職佈陣封鎖隘口與守點，搭配${topPicks}負責機動推點與收掉壓陣大怪最順手。`;
      } else if (axes.chaff >= 7.5 && axes.demolition >= 7.5 && gapIds.includes('antiTank')) {
        squadPairing = `分工建議：你專心當清潮拆點引擎，看到${F.antiTank}立刻標記交給隊友處理；最搭${topPicks}。`;
      } else if (axes.chaff >= 8.5 && axes.medium >= 8.5 && !hasMobilityPack) {
        squadPairing = `分工建議：你專責正面清潮與中甲火力壓制，交給${topPicks}幫補上防線漏洞與重甲收頭最順暢。`;
      } else if (axes.mobilityEscape >= 7.8) {
        squadPairing = `分工建議：你負責高機動繞點與精準側襲，交給${topPicks}穩住正面戰線就能把雙邊優勢拉滿。`;
      } else {
        squadPairing = `協作建議：最搭${topPicks}，把缺口補齊後就能無顧忌放大你的主力長板。`;
      }
    } else if (gaps.length === 0 && !demolitionMissing) {
      // 0-gap builds also get a crisp squad division-of-labor identity
      if (hasSupplyPack && axes.antiTank >= 8.5) {
        squadPairing = '隊伍分工定位：團隊「移動彈藥庫＋重甲破局主力」，收完大怪順手幫重武隊友補彈就能讓全隊節奏永不斷檔。';
      } else if (axes.mobilityEscape >= 7.5 && axes.demolition >= 7.5) {
        squadPairing = `隊伍分工定位：絕佳的「外圍掃點獨狼」，由隊友吸引正面增援注意力，你繞側翼高速清空支線${F.spawner}。`;
      } else if (axes.waveClear >= 8.0 && axes.chaff >= 7.0) {
        squadPairing = `隊伍分工定位：全隊「正面清潮壓制核心」，${F.waveEvent}一響直接接管防線，讓重反坦隊友安心瞄弱點。`;
      } else if (axes.antiTank >= 8.5) {
        squadPairing = `隊伍分工定位：團隊「重甲點名王牌」，遇${F.antiTank}主動標記速殺，替清潮隊友掃平推進障礙。`;
      } else {
        squadPairing = '隊伍分工定位：標準「全能補位核心」，可視隊友配裝彈性切進清潮、扛線或拆點，幾乎不挑陣容。';
      }
    }

    const summaryTier = (gaps.length > 0 || demolitionMissing)
      ? 'gaps'
      : (borderlineAxes.length > 0 ? 'borderline' : 'complete');

    // Varied top-tier verdict copy
    let verdictTitle = '';
    let verdictBody = '';
    if (summaryTier === 'complete') {
      const avgAll = AXIS_IDS.reduce((s, k) => s + axes[k], 0) / AXIS_IDS.length;
      if (avgAll >= 7.8 && axes.antiTank >= 8.0 && axes.waveClear >= 7.5) {
        verdictTitle = '🏆 頂級全能前線王牌';
        verdictBody = '八維不僅全面達標且多項逼近天花板，單刷高難或帶隊硬推都有極強兜底能力！';
      } else if (axes.mobilityEscape >= 7.5 && axes.demolition >= 7.5) {
        verdictTitle = '🏆 高難獨狼完全體輪廓';
        verdictBody = '跑得快、拆得快、火力與續航無短板，極適合高難地圖獨立掃點帶節奏！';
      } else if (axes.survivability >= 7.5) {
        verdictTitle = '🏆 鐵壁全能推進配置';
        verdictBody = '正面抗壓極穩且攻守兼備，幾乎任何增援亂戰都能站穩陣腳把局面扳回來！';
      } else {
        verdictTitle = '🏆 陣營高難完全體輪廓';
        verdictBody = '八維全面覆蓋此陣營高壓需求，無明顯單點短板，可獨立應對絕大多數實戰狀況！';
      }
    } else if (summaryTier === 'borderline') {
      verdictTitle = '✅ 八維均達實戰門檻，無致命短板！';
      verdictBody = '整體結構已經能穩打高難，僅少數維度略低於此陣營參考線，實戰抓好站位節奏或與隊友小幅互補即可。';
    }

    const tacticalSummary = {
      strengths,
      playstyleTip,
      comboNotes,
      cautionNotes,
      factionNote,
      squadPairing,
      verdictTitle,
      verdictBody,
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
