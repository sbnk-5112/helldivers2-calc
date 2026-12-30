/**
 * Helldivers 2 Damage & Efficiency Calculation Engine
 * Pure logic module — works in both Browser (window.HD2Calc) and Node.js (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.HD2Calc = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const AIR_DENSITY = 1.225; // kg/m^3

  const AP_LABELS = {
    0: '0 甲（無甲）',
    1: '1 甲（無甲）',
    2: '2 甲（輕甲）',
    3: '3 甲（中甲）',
    4: '4 甲（重甲）',
    5: '5 甲（反坦克 I）',
    6: '6 甲（反坦克 II）',
    7: '7 甲（反坦克 III）'
  };

  function getArmorPenResult(ap, av) {
    if (ap > av) {
      return { mult: 1.0, status: 'full', label: '全傷穿透 (100%)', icon: 'red' };
    }
    if (ap === av) {
      return { mult: 0.65, status: 'partial', label: '同級減傷 (65%)', icon: 'white' };
    }
    return { mult: 0.0, status: 'ricochet', label: '跳彈無效 (0%)', icon: 'ricochet' };
  }

  function getDistanceFalloff(projectile, distanceMeters) {
    const d = Math.max(0, Number(distanceMeters) || 0);
    if (projectile.max_range_m && d > projectile.max_range_m) {
      return {
        distance: d,
        velocityRatio: 0,
        velocityMs: 0,
        outOfRange: true,
        maxRangeM: projectile.max_range_m,
        k: 0
      };
    }
    if (d === 0 || !projectile.drag_coeff || projectile.drag_coeff <= 0) {
      return {
        distance: d,
        velocityRatio: 1.0,
        velocityMs: projectile.initial_velocity_ms || 0,
        outOfRange: false,
        maxRangeM: projectile.max_range_m || null,
        k: 0
      };
    }
    const radiusM = (projectile.size_mm / 1000) / 2;
    const areaM2 = Math.PI * radiusM * radiusM;
    const massKg = projectile.mass_g / 1000;
    const k = (AIR_DENSITY * areaM2 * projectile.drag_coeff) / (2 * massKg);
    const ratio = Math.exp(-k * d);
    return {
      distance: d,
      velocityRatio: ratio,
      velocityMs: (projectile.initial_velocity_ms || 0) * ratio,
      outOfRange: false,
      maxRangeM: projectile.max_range_m || null,
      k: k
    };
  }

  function computeShotBreakdown(weapon, enemy, part, options = {}) {
    const distance = Math.max(0, Number(options.distance) || 0);
    const proj = weapon.projectile;
    const isContinuous = proj.damage_type === 'Beam' || proj.damage_type === 'Spray';
    const pelletsMax = proj.pellets || 1;
    const pelletsHit = options.pelletsHit !== undefined
      ? Math.max(0, Math.min(pelletsMax, Number(options.pelletsHit)))
      : pelletsMax;

    const includeExplosion = options.includeExplosion !== false;
    const includeDot = options.includeDot !== false;

    const shrapnelHits = (weapon.shrapnel && options.shrapnelHits !== undefined)
      ? Math.max(0, Math.min(weapon.shrapnel.count, Number(options.shrapnelHits)))
      : (weapon.shrapnel ? weapon.shrapnel.default_hit_count : 0);

    const expArcHits = (weapon.explosion_arc && options.expArcHits !== undefined)
      ? Math.max(0, Math.min(weapon.explosion_arc.max_hits, Number(options.expArcHits)))
      : (weapon.explosion_arc ? weapon.explosion_arc.default_hits : 0);

    // 1. Direct projectile / beam / spray / arc
    const falloff = getDistanceFalloff(proj, distance);
    const directPen = getArmorPenResult(proj.ap, part.av);
    const directMixedExact = proj.standard_damage * (1 - part.durability) + proj.durable_damage * part.durability;
    const directAfterPenExact = directMixedExact * directPen.mult;
    const directPerPelletExact = directAfterPenExact * falloff.velocityRatio;
    // Continuous beam/spray deals smooth DPS over 0.1s ticks; keep 1 decimal precision for ticks, floor discrete projectiles
    const directPerPelletDmg = falloff.outOfRange
      ? 0
      : (isContinuous ? Number(directPerPelletExact.toFixed(2)) : Math.floor(directPerPelletExact));
    const directPartTotal = Number((directPerPelletDmg * pelletsHit).toFixed(2));

    // 2. Explosion
    let expResult = null;
    if (weapon.explosion && includeExplosion && !falloff.outOfRange) {
      const exp = weapon.explosion;
      const expPenPart = getArmorPenResult(exp.inner_ap, part.av);
      const expMixedPart = exp.inner_damage * (1 - part.durability) + exp.inner_durable * part.durability;
      const expPartExact = expMixedPart * expPenPart.mult * (1 - part.exdr);
      const expPartDmg = Math.floor(expPartExact);

      const expPenMain = getArmorPenResult(exp.inner_ap, enemy.main_av);
      const expMixedMain = exp.inner_damage * (1 - enemy.main_durability) + exp.inner_durable * enemy.main_durability;
      const expMainExact = expMixedMain * expPenMain.mult * (1 - enemy.main_exdr);
      const expMainDmg = Math.floor(expMainExact);

      expResult = {
        innerDamage: exp.inner_damage,
        innerDurable: exp.inner_durable,
        ap: exp.inner_ap,
        partPen: expPenPart,
        partExdr: part.exdr,
        partExact: expPartExact,
        partDamage: expPartDmg,
        mainPen: expPenMain,
        mainExdr: enemy.main_exdr,
        mainExact: expMainExact,
        mainDamage: expMainDmg
      };
    }

    // 2b. Level-3 Arc emitted from Explosion (e.g., GL-52 De-Escalator)
    let expArcResult = null;
    if (weapon.explosion_arc && includeExplosion && !falloff.outOfRange) {
      const ea = weapon.explosion_arc;
      const eaPen = getArmorPenResult(ea.ap, part.av);
      const eaMixed = ea.standard_damage * (1 - part.durability) + ea.durable_damage * part.durability;
      const eaPerHitExact = eaMixed * eaPen.mult;
      const eaPerHitDmg = Math.floor(eaPerHitExact);
      const eaPartTotal = eaPerHitDmg * expArcHits;

      expArcResult = {
        maxHits: ea.max_hits,
        hits: expArcHits,
        ap: ea.ap,
        pen: eaPen,
        perHitExact: eaPerHitExact,
        perHitDamage: eaPerHitDmg,
        partDamage: eaPartTotal
      };
    }

    // 3. Shrapnel / Explosive Submunitions (e.g. RL-77 25× cluster bomblets with 500 AP3 blast each)
    let shrapnelResult = null;
    if (weapon.shrapnel && !falloff.outOfRange) {
      const shrap = weapon.shrapnel;
      if (shrap.explosion && includeExplosion) {
        const sExp = shrap.explosion;
        const shrapPen = getArmorPenResult(sExp.inner_ap, part.av);
        const shrapMixed = sExp.inner_damage * (1 - part.durability) + (sExp.inner_durable !== undefined ? sExp.inner_durable : sExp.inner_damage) * part.durability;
        const shrapPerPieceExact = shrapMixed * shrapPen.mult * (1 - part.exdr);
        const shrapPerPieceFloored = Math.floor(shrapPerPieceExact);
        const shrapPartTotal = shrapPerPieceFloored * shrapnelHits;

        const shrapMainPen = getArmorPenResult(sExp.inner_ap, enemy.main_av);
        const shrapMainExdr = enemy.main_exdr !== undefined ? enemy.main_exdr : 0;
        const shrapMainPerPiece = Math.floor(sExp.inner_damage * shrapMainPen.mult * (1 - shrapMainExdr));
        const shrapMainAffectedTotal = (part.is_main_pool || part.exdr >= 1) ? (shrapMainPerPiece * shrapnelHits) : 0;

        shrapnelResult = {
          isExplosiveSubmunition: true,
          countMax: shrap.count,
          hits: shrapnelHits,
          ap: sExp.inner_ap,
          pen: shrapPen,
          mainPen: shrapMainPen,
          perPieceExact: shrapPerPieceExact,
          perPieceDamage: shrapPerPieceFloored,
          partDamage: shrapPartTotal,
          mainPerPieceDamage: shrapMainPerPiece,
          mainAffectedDamage: shrapMainAffectedTotal
        };
      } else if (!shrap.explosion) {
        const shrapPen = getArmorPenResult(shrap.ap, part.av);
        const shrapMixed = shrap.standard_damage * (1 - part.durability) + shrap.durable_damage * part.durability;
        const shrapPerPieceExact = shrapMixed * shrapPen.mult;
        const shrapPerPieceFloored = Math.floor(shrapPerPieceExact);
        const shrapPartTotal = shrapPerPieceFloored * shrapnelHits;

        shrapnelResult = {
          isExplosiveSubmunition: false,
          countMax: shrap.count,
          hits: shrapnelHits,
          ap: shrap.ap,
          pen: shrapPen,
          perPieceExact: shrapPerPieceExact,
          perPieceDamage: shrapPerPieceFloored,
          partDamage: shrapPartTotal,
          mainAffectedDamage: 0
        };
      }
    }

    // 4. Status DoT (Fire / Gas) applied to Main HP over firing duration
    let dotResult = null;
    if (weapon.dot && includeDot && !falloff.outOfRange) {
      const dotPenMain = getArmorPenResult(weapon.dot.ap, enemy.main_av);
      const effectiveDps = weapon.dot.dps * dotPenMain.mult;
      dotResult = {
        type: weapon.dot.type,
        label: weapon.dot.label,
        ap: weapon.dot.ap,
        rawDps: weapon.dot.dps,
        mainPen: dotPenMain,
        effectiveDps
      };
    }

    const totalPartDamagePerShot = Number((
      directPartTotal +
      (expResult ? expResult.partDamage : 0) +
      (expArcResult ? expArcResult.partDamage : 0) +
      (shrapnelResult ? shrapnelResult.partDamage : 0)
    ).toFixed(2));

    const isSubmunitionExp = Boolean(shrapnelResult && shrapnelResult.isExplosiveSubmunition);
    const ballisticPartDmg =
      directPartTotal +
      (expArcResult ? expArcResult.partDamage : 0) +
      ((shrapnelResult && !isSubmunitionExp) ? shrapnelResult.partDamage : 0);

    // [BUG-033 fix] Official Wiki Damage#Explosion_Damage:
    // - Explosion-vulnerable parts (exdr < 1): part explosion damage transfers to Main via percent_to_main IGNORING Main AV & Main ExDR.
    // - 100% Explosion-immune parts (exdr >= 1): part takes 0 explosion damage, triggering 1× "Affected By Explosion" onto Main (checks Main AV).
    const expPartToMain = (
      ((expResult && !part.is_main_pool && part.exdr < 1) ? expResult.partDamage : 0) +
      ((isSubmunitionExp && !part.is_main_pool && part.exdr < 1) ? shrapnelResult.partDamage : 0)
    ) * part.percent_to_main;
    const affectedByExpToMain =
      ((expResult && (part.is_main_pool || part.exdr >= 1)) ? expResult.mainDamage : 0) +
      (isSubmunitionExp ? (shrapnelResult.mainAffectedDamage || 0) : 0);

    const ballisticToMainPerShot = ballisticPartDmg * part.percent_to_main + expPartToMain;
    const explosionToMainPerShot = affectedByExpToMain;
    const totalMainDamagePerShot = ballisticToMainPerShot + explosionToMainPerShot;

    return {
      distance,
      isContinuous,
      falloff,
      direct: {
        pelletsMax,
        pelletsHit,
        ap: proj.ap,
        pen: directPen,
        mixedExact: directMixedExact,
        afterPenExact: directAfterPenExact,
        perPelletExact: directPerPelletExact,
        perPelletDamage: directPerPelletDmg,
        partDamage: directPartTotal
      },
      explosion: expResult,
      explosionArc: expArcResult,
      shrapnel: shrapnelResult,
      dot: dotResult,
      totalPartDamagePerShot,
      ballisticToMainPerShot,
      explosionToMainPerShot,
      totalMainDamagePerShot
    };
  }

  /**
   * Effective health of a part:
   * If bleed_hp > 0 and bleed_rate === 0 (non-decaying Constitution),
   * constitution does NOT bleed out over time and behaves directly as extra HP (part.hp + part.bleed_hp).
   */
  function getEffectivePartHp(part, enemy) {
    if (part.is_main_pool) {
      const mainExtra = (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate === 0) ? enemy.main_bleed_hp : 0;
      return enemy.main_hp + mainExtra;
    }
    const extraConst = (part.bleed_hp > 0 && part.bleed_rate === 0) ? part.bleed_hp : 0;
    return part.hp + extraConst;
  }

  function simulateEngagement(weapon, enemy, part, options = {}) {
    const shot = computeShotBreakdown(weapon, enemy, part, options);
    const ammoModel = weapon.ammo_model || 'standard';
    const MAX_SHOTS = shot.isContinuous ? 1000 : 500;
    const shotInterval = 60 / weapon.fire_rate_rpm;

    const effectivePartMaxHp = getEffectivePartHp(part, enemy);
    const effectiveMainMaxHp = enemy.main_hp + ((enemy.main_bleed_hp > 0 && enemy.main_bleed_rate === 0) ? enemy.main_bleed_hp : 0);
    const fatalCount = (part.fatal && part.fatal_count && part.fatal_count > 1) ? part.fatal_count : 1;

    let partHp = effectivePartMaxHp;
    let mainHp = effectiveMainMaxHp;
    let partBroken = false;
    let brokenCount = 0;
    let shotsToBreakPart = null;
    let shotsToKill = null;
    let killReason = null;
    let bleedoutTimeS = 0;
    let shotsToFinishBleed = null;
    let dotDamageTotal = 0;

    let remainingMainTransferCap = part.dmg_cap_main
      ? effectivePartMaxHp * part.percent_to_main
      : Infinity;

    const dotDps = (shot.dot && shot.dot.effectiveDps > 0) ? shot.dot.effectiveDps : 0;
    const canDamageAnything = !part.demo_only && (
      shot.totalPartDamagePerShot > 0 ||
      shot.explosionToMainPerShot > 0 ||
      dotDps > 0
    );

    if (canDamageAnything) {
      for (let s = 1; s <= MAX_SHOTS; s++) {
        const dotTick = (s > 1 || shot.isContinuous) ? dotDps * shotInterval : 0;
        dotDamageTotal += dotTick;

        if (part.is_main_pool) {
          mainHp -= (shot.totalMainDamagePerShot + dotTick);
          partHp = mainHp;
          if (mainHp <= 0) {
            shotsToBreakPart = s;
            shotsToKill = s;
            if (part.bleed_hp > 0 && part.bleed_rate > 0) {
              killReason = 'main_bleedout';
              bleedoutTimeS = part.bleed_hp / part.bleed_rate;
            } else if (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate > 0) {
              killReason = 'main_bleedout';
              bleedoutTimeS = enemy.main_bleed_hp / enemy.main_bleed_rate;
            } else {
              killReason = 'main_hp';
            }
            break;
          }
        } else {
          if (!partBroken && shot.totalPartDamagePerShot > 0) {
            partHp -= shot.totalPartDamagePerShot;
          }

          let transferred = shot.ballisticToMainPerShot;
          if (part.dmg_cap_main) {
            transferred = Math.min(transferred, remainingMainTransferCap);
            remainingMainTransferCap = Math.max(0, remainingMainTransferCap - transferred);
          }
          mainHp -= (transferred + shot.explosionToMainPerShot + dotTick);

          if (!partBroken && partHp <= 0) {
            brokenCount++;
            if (shotsToBreakPart === null) shotsToBreakPart = s;

            if (part.fatal && brokenCount < fatalCount) {
              // Destroyed 1 of N required parts (e.g. 1 of 2 claws); move to next intact limb (no cross-limb overkill)
              partHp = effectivePartMaxHp;
              if (part.dmg_cap_main) {
                remainingMainTransferCap = effectivePartMaxHp * part.percent_to_main;
              }
            } else {
              partBroken = true;
              if (part.fatal) {
                shotsToKill = s;
                if (part.bleed_hp > 0 && part.bleed_rate > 0) {
                  killReason = 'part_bleedout';
                  bleedoutTimeS = part.bleed_hp / part.bleed_rate;
                  if (shot.totalPartDamagePerShot > 0) {
                    const overkill = Math.abs(partHp);
                    const remainingBleed = Math.max(0, part.bleed_hp - overkill);
                    shotsToFinishBleed = s + Math.ceil(remainingBleed / shot.totalPartDamagePerShot);
                  }
                } else {
                  killReason = fatalCount > 1 ? 'part_fatal_multi' : 'part_fatal';
                }
                break;
              }
            }
          }

          if (mainHp <= 0) {
            shotsToKill = s;
            if (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate > 0) {
              killReason = 'main_bleedout';
              bleedoutTimeS = enemy.main_bleed_hp / enemy.main_bleed_rate;
            } else {
              killReason = 'main_hp';
            }
            break;
          }

          if (partBroken && remainingMainTransferCap <= 0 && shot.explosionToMainPerShot <= 0 && dotDps <= 0) {
            break;
          }
        }
      }
    }

    if (!shotsToKill) {
      killReason = part.demo_only
        ? 'demo_only'
        : (shot.falloff.outOfRange
          ? 'out_of_range'
          : (!canDamageAnything ? 'ricochet' : 'non_fatal_cap'));
    }

    // Timing & Ammo / Resupply Efficiency (supports optional armor modifiers reloadMult & spareMagsMult)
    const spm = Boolean(options.superiorPacking);
    const reloadMult = (typeof options.reloadMult === 'number' && options.reloadMult > 0) ? options.reloadMult : 1.0;
    const spareMagsMult = (typeof options.spareMagsMult === 'number' && options.spareMagsMult > 0) ? options.spareMagsMult : 1.0;
    let resupplyRounds = 0;
    let fullLoadoutRounds = 0;

    if (ammoModel === 'infinite') {
      resupplyRounds = Infinity;
      fullLoadoutRounds = Infinity;
    } else if (ammoModel === 'expendable') {
      resupplyRounds = 0;
      fullLoadoutRounds = weapon.mag_capacity;
    } else {
      const hasExplicitResupply = typeof weapon.resupply_rounds === 'number';
      if (hasExplicitResupply) {
        resupplyRounds = spm ? weapon.resupply_rounds_spm : weapon.resupply_rounds;
      } else {
        const resupplyMags = (spm && weapon.slot === 'support')
          ? weapon.spare_mags
          : weapon.mags_per_resupply;
        resupplyRounds = Math.round(resupplyMags * weapon.mag_capacity);
      }
      const baseSpareRds = typeof weapon.spare_rounds === 'number'
        ? weapon.spare_rounds
        : Math.round(weapon.spare_mags * weapon.mag_capacity);
      const spareRds = Math.round(baseSpareRds * spareMagsMult);
      if (spareMagsMult > 1 && weapon.slot !== 'support') {
        // Siege-Ready expands total reserve; resupply still refills up to new spare capacity proportionally
        resupplyRounds = Math.round(resupplyRounds * Math.min(spareMagsMult, 1.25));
      }
      fullLoadoutRounds = weapon.mag_capacity + spareRds;
    }

    let ttkNoReload = null;
    let ttkWithReload = null;
    let reloadsNeeded = 0;
    let killsPerMag = null;
    let killsPerLoadout = null;
    let killsPerResupply = null;
    let magUsagePct = null;
    let continuousSeconds = null;

    if (shotsToKill) {
      const hasCharge = weapon.charge_time_s && weapon.charge_time_s > 0;
      const isPerShotCharge = hasCharge && weapon.mag_capacity === 1;
      const firstCharge = (hasCharge && weapon.charge_time_s >= 0.5) ? weapon.charge_time_s : 0;

      if (shot.isContinuous) {
        continuousSeconds = shotsToKill * shotInterval;
        ttkNoReload = continuousSeconds + firstCharge;
      } else if (isPerShotCharge) {
        // Single-shot charge weapon (e.g., RS-422 Railgun): each shot charges for charge_time_s
        ttkNoReload = shotsToKill * weapon.charge_time_s;
      } else {
        ttkNoReload = (shotsToKill - 1) * shotInterval + firstCharge;
      }

      if (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed || weapon.reload_time_s === 0) {
        reloadsNeeded = 0;
      } else {
        reloadsNeeded = Math.floor((shotsToKill - 1) / weapon.mag_capacity);
      }
      const usedTeamReload = Boolean(options.teamReload && weapon.assisted_reload_time_s);
      const effectiveReloadS = Number(((usedTeamReload ? weapon.assisted_reload_time_s : weapon.reload_time_s) * reloadMult).toFixed(3));
      ttkWithReload = ttkNoReload + reloadsNeeded * effectiveReloadS;

      if (ammoModel === 'infinite') {
        killsPerMag = Infinity;
        killsPerLoadout = Infinity;
        killsPerResupply = Infinity;
        magUsagePct = 0;
      } else if (ammoModel === 'expendable') {
        killsPerMag = weapon.mag_capacity / shotsToKill;
        killsPerLoadout = fullLoadoutRounds / shotsToKill;
        killsPerResupply = null; // Not resuppliable
        magUsagePct = (shotsToKill / weapon.mag_capacity) * 100;
      } else {
        killsPerMag = weapon.mag_capacity / shotsToKill;
        killsPerLoadout = fullLoadoutRounds / shotsToKill;
        killsPerResupply = resupplyRounds / shotsToKill;
        magUsagePct = (shotsToKill / weapon.mag_capacity) * 100;
      }
    }

    const usedTeamReloadFinal = Boolean(options.teamReload && weapon.assisted_reload_time_s);
    const effectiveReloadFinal = Number(((usedTeamReloadFinal ? weapon.assisted_reload_time_s : weapon.reload_time_s) * reloadMult).toFixed(3));

    return {
      shot,
      ammoModel,
      isContinuous: shot.isContinuous,
      continuousSeconds,
      dotDamageTotal: Number(dotDamageTotal.toFixed(1)),
      usedTeamReload: usedTeamReloadFinal,
      effectiveReloadS: effectiveReloadFinal,
      shotsToBreakPart,
      shotsToKill,
      killReason,
      bleedoutTimeS,
      shotsToFinishBleed,
      ttkNoReload,
      ttkWithReload,
      reloadsNeeded,
      killsPerMag,
      killsPerLoadout,
      killsPerResupply,
      resupplyRounds,
      fullLoadoutRounds,
      magUsagePct
    };
  }

  /**
   * Two-stage armor-stripping engagement:
   * Stage A breaks outerPart (transferring applicable damage to Main HP),
   * Stage B seamlessly continues into exposed innerPart with remaining Main HP & shared magazine/reload accounting.
   */
  function simulateTwoStageEngagement(weapon, enemy, outerPart, innerPart, options = {}) {
    const shotA = computeShotBreakdown(weapon, enemy, outerPart, options);
    const shotB = computeShotBreakdown(weapon, enemy, innerPart, options);
    const ammoModel = weapon.ammo_model || 'standard';
    const isContinuous = shotA.isContinuous;
    const MAX_SHOTS = isContinuous ? 1000 : 500;
    const shotInterval = 60 / weapon.fire_rate_rpm;

    const effectiveOuterMaxHp = getEffectivePartHp(outerPart, enemy);
    const effectiveMainMaxHp = enemy.main_hp + ((enemy.main_bleed_hp > 0 && enemy.main_bleed_rate === 0) ? enemy.main_bleed_hp : 0);

    let outerHp = effectiveOuterMaxHp;
    let mainHp = effectiveMainMaxHp;
    let outerCap = outerPart.dmg_cap_main ? effectiveOuterMaxHp * outerPart.percent_to_main : Infinity;
    const dotDpsA = (shotA.dot && shotA.dot.effectiveDps > 0) ? shotA.dot.effectiveDps : 0;

    let shotsA = null;
    let outerBroken = false;
    let killedDuringStageA = false;
    let killReason = null;
    let bleedoutTimeS = 0;
    let dotDamageTotal = 0;

    const canDmgA = shotA.totalPartDamagePerShot > 0 || shotA.explosionToMainPerShot > 0 || dotDpsA > 0;
    if (canDmgA) {
      for (let s = 1; s <= MAX_SHOTS; s++) {
        const dotTick = (s > 1 || isContinuous) ? dotDpsA * shotInterval : 0;
        dotDamageTotal += dotTick;

        if (shotA.totalPartDamagePerShot > 0) {
          outerHp -= shotA.totalPartDamagePerShot;
        }
        let tr = shotA.ballisticToMainPerShot;
        if (outerPart.dmg_cap_main) {
          tr = Math.min(tr, outerCap);
          outerCap = Math.max(0, outerCap - tr);
        }
        mainHp -= (tr + shotA.explosionToMainPerShot + dotTick);

        if (mainHp <= 0) {
          shotsA = s;
          outerBroken = outerHp <= 0;
          killedDuringStageA = true;
          if (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate > 0) {
            killReason = 'main_bleedout';
            bleedoutTimeS = enemy.main_bleed_hp / enemy.main_bleed_rate;
          } else {
            killReason = 'main_hp';
          }
          break;
        }
        if (outerHp <= 0) {
          shotsA = s;
          outerBroken = true;
          if (outerPart.fatal) {
            killedDuringStageA = true;
            if (outerPart.bleed_hp > 0 && outerPart.bleed_rate > 0) {
              killReason = 'part_bleedout';
              bleedoutTimeS = outerPart.bleed_hp / outerPart.bleed_rate;
            } else {
              killReason = 'part_fatal';
            }
          }
          break;
        }
      }
    }

    const mainHpAfterA = Math.max(0, Number(mainHp.toFixed(1)));
    let shotsB = 0;
    let totalShots = null;
    let failedAtStage = null;

    if (killedDuringStageA) {
      totalShots = shotsA;
    } else if (!outerBroken) {
      failedAtStage = 'A';
      killReason = shotA.falloff.outOfRange
        ? 'out_of_range'
        : (!canDmgA ? 'ricochet' : 'stage_a_failed');
    } else {
      // Stage B: attack exposed innerPart starting from mainHpAfterA
      const effectiveInnerMaxHp = innerPart.is_main_pool ? mainHp : getEffectivePartHp(innerPart, enemy);
      let innerHp = effectiveInnerMaxHp;
      let innerCap = innerPart.dmg_cap_main ? effectiveInnerMaxHp * innerPart.percent_to_main : Infinity;
      const dotDpsB = (shotB.dot && shotB.dot.effectiveDps > 0) ? shotB.dot.effectiveDps : 0;
      const canDmgB = shotB.totalPartDamagePerShot > 0 || shotB.explosionToMainPerShot > 0 || dotDpsB > 0;
      let innerBroken = false;

      if (canDmgB) {
        for (let s = 1; s <= MAX_SHOTS; s++) {
          const dotTick = dotDpsB * shotInterval;
          dotDamageTotal += dotTick;

          if (innerPart.is_main_pool) {
            mainHp -= (shotB.totalMainDamagePerShot + dotTick);
            innerHp = mainHp;
            if (mainHp <= 0) {
              shotsB = s;
              totalShots = shotsA + shotsB;
              if (innerPart.bleed_hp > 0 && innerPart.bleed_rate > 0) {
                killReason = 'main_bleedout';
                bleedoutTimeS = innerPart.bleed_hp / innerPart.bleed_rate;
              } else if (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate > 0) {
                killReason = 'main_bleedout';
                bleedoutTimeS = enemy.main_bleed_hp / enemy.main_bleed_rate;
              } else {
                killReason = 'main_hp';
              }
              break;
            }
          } else {
            if (!innerBroken && shotB.totalPartDamagePerShot > 0) {
              innerHp -= shotB.totalPartDamagePerShot;
            }
            let tr = shotB.ballisticToMainPerShot;
            if (innerPart.dmg_cap_main) {
              tr = Math.min(tr, innerCap);
              innerCap = Math.max(0, innerCap - tr);
            }
            mainHp -= (tr + shotB.explosionToMainPerShot + dotTick);

            if (!innerBroken && innerHp <= 0) {
              innerBroken = true;
              if (innerPart.fatal) {
                shotsB = s;
                totalShots = shotsA + shotsB;
                if (innerPart.bleed_hp > 0 && innerPart.bleed_rate > 0) {
                  killReason = 'part_bleedout';
                  bleedoutTimeS = innerPart.bleed_hp / innerPart.bleed_rate;
                } else {
                  killReason = 'part_fatal';
                }
                break;
              }
            }
            if (mainHp <= 0) {
              shotsB = s;
              totalShots = shotsA + shotsB;
              if (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate > 0) {
                killReason = 'main_bleedout';
                bleedoutTimeS = enemy.main_bleed_hp / enemy.main_bleed_rate;
              } else {
                killReason = 'main_hp';
              }
              break;
            }
            if (innerBroken && innerCap <= 0 && shotB.explosionToMainPerShot <= 0 && dotDpsB <= 0) {
              break;
            }
          }
        }
      }

      if (!totalShots) {
        failedAtStage = 'B';
        killReason = shotB.falloff.outOfRange
          ? 'out_of_range'
          : (!canDmgB ? 'ricochet' : 'non_fatal_cap');
      }
    }

    // Combined timing & efficiency (seamless magazine/reload across Stage A + B)
    const spm = Boolean(options.superiorPacking);
    const reloadMult = (typeof options.reloadMult === 'number' && options.reloadMult > 0) ? options.reloadMult : 1.0;
    const spareMagsMult = (typeof options.spareMagsMult === 'number' && options.spareMagsMult > 0) ? options.spareMagsMult : 1.0;
    const usedTeamReload = Boolean(options.teamReload && weapon.assisted_reload_time_s);
    const effectiveReloadS = Number(((usedTeamReload ? weapon.assisted_reload_time_s : weapon.reload_time_s) * reloadMult).toFixed(3));

    let resupplyRounds = 0;
    let fullLoadoutRounds = 0;
    if (ammoModel === 'infinite') {
      resupplyRounds = Infinity;
      fullLoadoutRounds = Infinity;
    } else if (ammoModel === 'expendable') {
      resupplyRounds = 0;
      fullLoadoutRounds = weapon.mag_capacity;
    } else {
      resupplyRounds = typeof weapon.resupply_rounds === 'number'
        ? (spm ? weapon.resupply_rounds_spm : weapon.resupply_rounds)
        : Math.round(((spm && weapon.slot === 'support') ? weapon.spare_mags : weapon.mags_per_resupply) * weapon.mag_capacity);
      const baseSpareRds = typeof weapon.spare_rounds === 'number'
        ? weapon.spare_rounds
        : Math.round(weapon.spare_mags * weapon.mag_capacity);
      const spareRds = Math.round(baseSpareRds * spareMagsMult);
      if (spareMagsMult > 1 && weapon.slot !== 'support') {
        resupplyRounds = Math.round(resupplyRounds * Math.min(spareMagsMult, 1.25));
      }
      fullLoadoutRounds = weapon.mag_capacity + spareRds;
    }

    let ttkNoReload = null;
    let ttkWithReload = null;
    let reloadsNeeded = 0;
    let killsPerMag = null;
    let killsPerLoadout = null;
    let killsPerResupply = null;
    let magUsagePct = null;
    let continuousSeconds = null;
    let stageASeconds = null;
    let stageBSeconds = null;

    if (totalShots) {
      const hasCharge = weapon.charge_time_s && weapon.charge_time_s > 0;
      const isPerShotCharge = hasCharge && weapon.mag_capacity === 1;
      const firstCharge = (hasCharge && weapon.charge_time_s >= 0.5) ? weapon.charge_time_s : 0;

      if (isContinuous) {
        stageASeconds = shotsA * shotInterval;
        stageBSeconds = shotsB * shotInterval;
        continuousSeconds = totalShots * shotInterval;
        ttkNoReload = continuousSeconds + firstCharge;
      } else if (isPerShotCharge) {
        stageASeconds = shotsA * weapon.charge_time_s;
        stageBSeconds = shotsB * weapon.charge_time_s;
        ttkNoReload = totalShots * weapon.charge_time_s;
      } else {
        stageASeconds = Math.max(0, shotsA - 1) * shotInterval + firstCharge;
        stageBSeconds = shotsB * shotInterval;
        ttkNoReload = (totalShots - 1) * shotInterval + firstCharge;
      }

      reloadsNeeded = (ammoModel === 'infinite' || ammoModel === 'expendable' || weapon.backpack_fed || weapon.reload_time_s === 0)
        ? 0
        : Math.floor((totalShots - 1) / weapon.mag_capacity);
      ttkWithReload = ttkNoReload + reloadsNeeded * effectiveReloadS;

      if (ammoModel === 'infinite') {
        killsPerMag = Infinity;
        killsPerLoadout = Infinity;
        killsPerResupply = Infinity;
        magUsagePct = 0;
      } else if (ammoModel === 'expendable') {
        killsPerMag = weapon.mag_capacity / totalShots;
        killsPerLoadout = fullLoadoutRounds / totalShots;
        killsPerResupply = null;
        magUsagePct = (totalShots / weapon.mag_capacity) * 100;
      } else {
        killsPerMag = weapon.mag_capacity / totalShots;
        killsPerLoadout = fullLoadoutRounds / totalShots;
        killsPerResupply = resupplyRounds / totalShots;
        magUsagePct = (totalShots / weapon.mag_capacity) * 100;
      }
    }

    return {
      twoStage: true,
      outerPart,
      innerPart,
      shot: shotA,
      shotA,
      shotB,
      ammoModel,
      isContinuous,
      continuousSeconds,
      stageASeconds,
      stageBSeconds,
      shotsA,
      shotsB,
      shotsToKill: totalShots,
      outerBroken,
      killedDuringStageA,
      failedAtStage,
      mainHpAfterA,
      dotDamageTotal: Number(dotDamageTotal.toFixed(1)),
      usedTeamReload,
      effectiveReloadS,
      killReason,
      bleedoutTimeS,
      ttkNoReload,
      ttkWithReload,
      reloadsNeeded,
      killsPerMag,
      killsPerLoadout,
      killsPerResupply,
      resupplyRounds,
      fullLoadoutRounds,
      magUsagePct
    };
  }

  function simulateTwoStageDistanceProfile(weapon, enemy, outerPart, innerPart, options = {}, distances = [0, 25, 50, 100, 150, 200]) {
    return distances.map(d => {
      const res = simulateTwoStageEngagement(weapon, enemy, outerPart, innerPart, Object.assign({}, options, { distance: d }));
      return {
        distance: d,
        velocityRatio: res.shotA.falloff.velocityRatio,
        outOfRange: res.shotA.falloff.outOfRange,
        partDamage: `${res.shotA.totalPartDamagePerShot} → ${res.shotB.totalPartDamagePerShot}`,
        shotsToKill: res.shotsToKill,
        shotsA: res.shotsA,
        shotsB: res.shotsB,
        isContinuous: res.isContinuous,
        continuousSeconds: res.continuousSeconds,
        ammoModel: res.ammoModel,
        ttkWithReload: res.ttkWithReload,
        killsPerResupply: res.killsPerResupply,
        killReason: res.killReason
      };
    });
  }

  function simulateDistanceProfile(weapon, enemy, part, options = {}, distances = [0, 25, 50, 100, 150, 200]) {
    return distances.map(d => {
      const res = simulateEngagement(weapon, enemy, part, Object.assign({}, options, { distance: d }));
      return {
        distance: d,
        velocityRatio: res.shot.falloff.velocityRatio,
        outOfRange: res.shot.falloff.outOfRange,
        partDamage: res.shot.totalPartDamagePerShot,
        shotsToKill: res.shotsToKill,
        isContinuous: res.isContinuous,
        continuousSeconds: res.continuousSeconds,
        ammoModel: res.ammoModel,
        ttkWithReload: res.ttkWithReload,
        killsPerResupply: res.killsPerResupply,
        killReason: res.killReason
      };
    });
  }

  function formatKillReasonZh(res, part) {
    switch (res.killReason) {
      case 'part_fatal':
        return '擊破部位直接擊殺';
      case 'part_fatal_multi':
        return `需將全部 ${part.fatal_count || 2} 個部位（各 ${part.hp} HP）皆擊破方才致死`;
      case 'demo_only':
        return '純建築破壞力目標（需投擲手榴彈或高 Demo 爆炸物進入口引爆，無法以一般子彈擊破）';
      case 'part_bleedout':
        return `擊破部位觸發流血（${res.bleedoutTimeS.toFixed(1)} 秒後死亡）`;
      case 'main_hp':
        if (res.twoStage && res.outerBroken) {
          return '破甲後透過內層傳導清空本體血量擊殺';
        }
        if (part.is_main_pool) return '清空本體血量擊殺';
        return part.fatal
          ? '未破部位，靠爆炸／DoT／傳導直接清空本體擊殺'
          : '部位非致死，靠傷害傳導清空本體擊殺';
      case 'main_bleedout':
        return `清空本體進入倒地流血（${res.bleedoutTimeS.toFixed(1)} 秒後死亡）`;
      case 'ricochet':
        return '跳彈／無法穿透該部位裝甲';
      case 'out_of_range':
        return `超出武器最大有效射程（上限 ${res.shot.falloff.maxRangeM || '?'} m）`;
      case 'non_fatal_cap':
        return '部位非致命且傳導傷害達上限（無法單靠此部位擊殺）';
      case 'stage_a_failed':
        return '無法擊破外層護甲（未能解鎖內層部位）';
      default:
        return '無法擊殺';
    }
  }

  return {
    AP_LABELS,
    getArmorPenResult,
    getDistanceFalloff,
    getEffectivePartHp,
    computeShotBreakdown,
    simulateEngagement,
    simulateTwoStageEngagement,
    simulateDistanceProfile,
    simulateTwoStageDistanceProfile,
    formatKillReasonZh
  };
});
