/**
 * Helldivers 2 實戰集火／破甲沙盒引擎（模式 4）
 * 純邏輯模組 — 支援瀏覽器（window.HD2Sandbox）與 Node.js（module.exports）。
 * 復用現有 HD2Calc.computeShotBreakdown、HD2Calc.getEffectivePartHp 與 data/armor_chains.json，
 * 不更動模式 1／2／3 之既有評分與計算行為。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const calc = require('./calculator.js');
    module.exports = factory(calc);
  } else {
    root.HD2Sandbox = factory(root.HD2Calc);
  }
})(typeof self !== 'undefined' ? self : this, function (HD2Calc) {
  'use strict';

  const DEFAULT_DOT_DURATION_S = 2.5;
  const DEFAULT_MAX_SIM_TIME_S = 120;
  const DEFAULT_MAX_SHOT_EVENTS = 4000;
  const EPS = 1e-9;

  /**
   * 取得敵人扣除重複 part.id 後的唯一部位清單與索引（部分資料如 factory_strider.neck 會重複出現）
   */
  function getUniqueParts(enemy) {
    const list = [];
    const byId = Object.create(null);
    if (!enemy || !Array.isArray(enemy.parts)) return { list, byId };
    enemy.parts.forEach(p => {
      if (!byId[p.id]) {
        byId[p.id] = p;
        list.push(p);
      }
    });
    return { list, byId };
  }

  /**
   * 計算敵人本體最大有效血量（計入 bleed_rate === 0 的無衰減體質額外 HP）
   */
  function getMainMaxHp(enemy) {
    if (!enemy) return 0;
    return HD2Calc.getEffectivePartHp({ is_main_pool: true }, enemy);
  }

  /**
   * 依據 data/armor_chains.json 解析指定敵人的外甲解鎖關係
   * - 排除 energy shield 全身護盾對個別部位的硬鎖定（與模式 1/2 app.js 規則一致）
   * - 排除 vox_engine.vents_6（後方／底盤散熱口可直接攻擊）
   * - 排除 innerPart.is_main_pool（避免鎖定爆炸／DoT 總血池結算）
   */
  function getArmorChainsForEnemy(enemy, armorChains) {
    const unlockMap = Object.create(null);     // outerId -> [{ nextPartId, label }]
    const lockedByMap = Object.create(null);   // innerId -> [outerId, ...]
    const chainInfoMap = Object.create(null);  // outerId -> { nextPartId, label }

    if (!enemy || !armorChains || !armorChains.chains) {
      return { unlockMap, lockedByMap, chainInfoMap };
    }
    const { byId } = getUniqueParts(enemy);
    const enemyMap = armorChains.chains[enemy.id];
    if (!enemyMap) {
      return { unlockMap, lockedByMap, chainInfoMap };
    }

    Object.keys(enemyMap).forEach(outerId => {
      const outerPart = byId[outerId];
      const cfg = enemyMap[outerId];
      if (!outerPart || !cfg || !cfg.next_part_id) return;
      const innerId = cfg.next_part_id;
      const innerPart = byId[innerId];
      if (!innerPart) return;

      chainInfoMap[outerId] = { nextPartId: innerId, label: cfg.label || '' };
      if (!unlockMap[outerId]) unlockMap[outerId] = [];
      unlockMap[outerId].push({ nextPartId: innerId, label: cfg.label || '' });

      if (outerId === 'shield') return;
      if (enemy.id === 'vox_engine' && innerId === 'vents_6') return;
      if (innerPart.is_main_pool) return;

      if (!lockedByMap[innerId]) lockedByMap[innerId] = [];
      if (!lockedByMap[innerId].includes(outerId)) {
        lockedByMap[innerId].push(outerId);
      }
    });

    return { unlockMap, lockedByMap, chainInfoMap };
  }

  /**
   * 取得武器補給包回復發數（支援優良打包法開關）
   */
  function getWeaponResupplyRounds(weapon, superiorPacking) {
    const ammoModel = weapon.ammo_model || 'standard';
    if (ammoModel === 'infinite') return Infinity;
    if (ammoModel === 'expendable') return 0;
    if (typeof weapon.resupply_rounds === 'number') {
      return superiorPacking ? weapon.resupply_rounds_spm : weapon.resupply_rounds;
    }
    const resupplyMags = (superiorPacking && weapon.slot === 'support')
      ? weapon.spare_mags
      : weapon.mags_per_resupply;
    return Math.round(resupplyMags * weapon.mag_capacity);
  }

  /**
   * 初始化武器彈藥設定
   */
  function getWeaponAmmoSetup(weapon, superiorPacking) {
    const ammoModel = weapon.ammo_model || 'standard';
    const magCapacity = Math.max(1, Number(weapon.mag_capacity) || 1);
    const resupplyRounds = getWeaponResupplyRounds(weapon, superiorPacking);

    if (ammoModel === 'infinite') {
      return {
        ammoModel,
        magCapacity,
        magRemaining: Infinity,
        spareRemaining: Infinity,
        totalLoadoutRounds: Infinity,
        resupplyRounds: Infinity
      };
    }
    if (ammoModel === 'expendable') {
      return {
        ammoModel,
        magCapacity,
        magRemaining: magCapacity,
        spareRemaining: 0,
        totalLoadoutRounds: magCapacity,
        resupplyRounds: 0
      };
    }
    const spareRounds = typeof weapon.spare_rounds === 'number'
      ? weapon.spare_rounds
      : Math.round((weapon.spare_mags || 0) * magCapacity);
    return {
      ammoModel,
      magCapacity,
      magRemaining: magCapacity,
      spareRemaining: spareRounds,
      totalLoadoutRounds: magCapacity + spareRounds,
      resupplyRounds
    };
  }

  function round2(n) {
    return Number((Number(n) || 0).toFixed(2));
  }

  function round1(n) {
    return Number((Number(n) || 0).toFixed(1));
  }

  /**
   * 建構目標敵人的有狀態資料結構
   */
  function createTargetState(enemy, chains) {
    const { list, byId } = getUniqueParts(enemy);
    const mainMaxHp = getMainMaxHp(enemy);
    const partsState = Object.create(null);

    list.forEach(part => {
      const isMain = Boolean(part.is_main_pool);
      const maxHp = isMain ? mainMaxHp : HD2Calc.getEffectivePartHp(part, enemy);
      const fatalCount = (part.fatal && part.fatal_count && part.fatal_count > 1)
        ? part.fatal_count
        : 1;
      const lockedBy = chains.lockedByMap[part.id] ? chains.lockedByMap[part.id].slice() : [];
      const pctToMain = typeof part.percent_to_main === 'number' ? part.percent_to_main : 1;
      const dmgCapMax = part.dmg_cap_main ? (maxHp * pctToMain) : Infinity;

      partsState[part.id] = {
        id: part.id,
        part,
        nameZh: isMain ? '本體（總血池）' : part.name_zh,
        av: part.av,
        durability: part.durability,
        exdr: part.exdr,
        isMainPool: isMain,
        demoOnly: Boolean(part.demo_only),
        baseHp: part.hp || 0,
        nonDecayingConstHp: (!isMain && part.bleed_hp > 0 && part.bleed_rate === 0) ? part.bleed_hp : 0,
        maxHp,
        hp: maxHp,
        fatal: Boolean(part.fatal),
        fatalCount,
        brokenCount: 0,
        broken: false,
        dmgCapMain: Boolean(part.dmg_cap_main),
        percentToMain: pctToMain,
        damageCapMax: dmgCapMax,
        damageCapUsed: 0,
        remainingMainTransferCap: dmgCapMax,
        bleedHp: part.bleed_hp || 0,
        bleedRate: part.bleed_rate || 0,
        locked: lockedBy.length > 0,
        lockedBy,
        unlockedAt: null,
        unlockedBy: null,
        everTargeted: false,
        totalDmgReceived: 0,
        instancesBroken: []
      };
    });

    return {
      enemy,
      uniqueParts: list,
      partsById: byId,
      mainMaxHp,
      mainBaseHp: enemy.main_hp || 0,
      mainNonDecayingConstHp: (enemy.main_bleed_hp > 0 && enemy.main_bleed_rate === 0) ? enemy.main_bleed_hp : 0,
      mainHp: mainMaxHp,
      mainBleedHp: enemy.main_bleed_hp || 0,
      mainBleedRate: enemy.main_bleed_rate || 0,
      partsState,
      activeDots: Object.create(null), // type -> { type, label, dps, ap, remainingS, ownerIdx, appliedDmg }
      killed: false,
      killedAt: null,
      killerActorIdx: null,
      killPartId: null,
      killPartName: null,
      killReason: null,
      killViaDot: false,
      bleedoutTimeS: 0
    };
  }

  /**
   * 建構各攻擊動作列（隊友／切槍步驟）之狀態
   */
  function createActorState(action, idx, weapon, targetState, superiorPacking) {
    const proj = weapon.projectile;
    const isContinuous = proj.damage_type === 'Beam' || proj.damage_type === 'Spray';
    const ammo = getWeaponAmmoSetup(weapon, superiorPacking);
    const hasCharge = Boolean(weapon.charge_time_s && weapon.charge_time_s > 0);
    const isPerShotCharge = hasCharge && ammo.magCapacity === 1;
    const firstCharge = (hasCharge && weapon.charge_time_s >= 0.5) ? weapon.charge_time_s : 0;
    const teamReload = Boolean(action.teamReload && weapon.assisted_reload_time_s);
    const reloadTime = teamReload ? weapon.assisted_reload_time_s : (weapon.reload_time_s || 0);
    const shotInterval = 60 / Math.max(1, weapon.fire_rate_rpm || 60);

    const validPartId = targetState.partsState[action.targetPartId]
      ? action.targetPartId
      : (targetState.uniqueParts[0] ? targetState.uniqueParts[0].id : 'main');

    return {
      idx,
      label: action.label && action.label.trim() ? action.label.trim() : `動作 #${idx + 1}`,
      weapon,
      initialTargetPartId: validPartId,
      targetPartId: validPartId,
      distance: Math.max(0, Number(action.distance ?? 25)),
      stopOn: action.stopOn === 'break' || action.stopOn === 'shots' ? action.stopOn : 'kill',
      shotLimit: Math.max(1, Math.floor(Number(action.shotLimit) || 1)),
      followInner: action.followInner !== false,
      teamReload,
      includeExplosion: action.includeExplosion !== false,
      includeDot: action.includeDot !== false,
      pelletsHit: action.pelletsHit,
      shrapnelHits: action.shrapnelHits,
      expArcHits: action.expArcHits,
      isContinuous,
      shotInterval,
      hasCharge,
      isPerShotCharge,
      firstCharge,
      reloadTime,
      ammoModel: ammo.ammoModel,
      magCapacity: ammo.magCapacity,
      magRemaining: ammo.magRemaining,
      spareRemaining: ammo.spareRemaining,
      totalLoadoutRounds: ammo.totalLoadoutRounds,
      resupplyRounds: ammo.resupplyRounds,
      status: 'pending',       // pending | ready | reloading | waiting_unlock | done
      pendingAction: null,     // shot | reload_done | null
      nextTime: Infinity,
      endReason: null,
      waitingLogEmitted: false,
      shotsFired: 0,
      reloadsDone: 0,
      ammoConsumed: 0,
      stats: {
        effectivePartDmg: 0,
        effectiveMainDmg: 0,
        directMainBypassDmg: 0, // 直接打在主血池／爆炸主傷／DoT 之實際扣血（供貢獻度避免重複計算）
        dotMainDmg: 0,
        rawTotalDmg: 0,
        firstShotAt: null,
        lastShotAt: null,
        targetsHit: []
      }
    };
  }

  /**
   * 同步主血池對應部位之剩餘血量
   */
  function syncMainPoolPart(targetState) {
    Object.keys(targetState.partsState).forEach(pid => {
      const ps = targetState.partsState[pid];
      if (ps.isMainPool) {
        ps.hp = Math.max(0, targetState.mainHp);
      }
    });
  }

  /**
   * 取得下一個要切換之內層部位（若已解鎖且存在）
   */
  function getNextUnlockedInnerPartId(partId, chains, targetState) {
    const cfg = chains.chainInfoMap[partId];
    if (!cfg) return null;
    const innerState = targetState.partsState[cfg.nextPartId];
    if (!innerState) return null;
    if (innerState.locked) return null;
    return innerState.id;
  }

  /**
   * 判斷是否還有任一其他未結束動作有可能擊破鎖定目標所需之外甲
   */
  function checkUnlockReachable(partState, actors, targetState, chains, excludeActorIdx) {
    if (!partState.locked) return true;
    for (let i = 0; i < actors.length; i++) {
      if (i === excludeActorIdx) continue;
      const a = actors[i];
      if (a.status === 'done') continue;
      if (partState.lockedBy.includes(a.targetPartId)) return true;
      // 若對方攻擊的是更外層且一路連鎖可解鎖目標外甲（保守檢查一層）
      const chainCfg = chains.chainInfoMap[a.targetPartId];
      if (chainCfg && partState.lockedBy.includes(chainCfg.nextPartId)) return true;
    }
    return false;
  }

  /**
   * 執行實戰集火／破甲沙盒模擬
   * @param {Object} enemy - 敵人資料物件
   * @param {Array} actions - 2～4 條攻擊動作設定
   * @param {Object} weaponsById - id -> weapon 對照表（或陣列）
   * @param {Object} armorChains - data/armor_chains.json 內容
   * @param {Object} globalOptions - { mode, switchDelayS, superiorPacking, maxSimTimeS, maxShotEvents }
   */
  function simulateSandbox(enemy, actions, weaponsById, armorChains, globalOptions) {
    const opts = globalOptions || {};
    const mode = opts.mode === 'simultaneous' ? 'simultaneous' : 'sequential';
    const switchDelayS = Math.max(0, Number(opts.switchDelayS ?? 0.6));
    const superiorPacking = Boolean(opts.superiorPacking);
    const maxSimTimeS = Math.max(1, Number(opts.maxSimTimeS ?? DEFAULT_MAX_SIM_TIME_S));
    const maxShotEvents = Math.max(50, Number(opts.maxShotEvents ?? DEFAULT_MAX_SHOT_EVENTS));

    const lookupWeapon = id => {
      if (!weaponsById) return null;
      if (typeof weaponsById.get === 'function') return weaponsById.get(id);
      if (Array.isArray(weaponsById)) return weaponsById.find(w => w.id === id) || null;
      return weaponsById[id] || null;
    };

    const chains = getArmorChainsForEnemy(enemy, armorChains);
    const targetState = createTargetState(enemy, chains);
    const validActions = (actions || []).slice(0, 4);
    const actors = validActions.map((act, idx) => {
      const w = lookupWeapon(act.weaponId);
      if (!w) {
        throw new Error(`找不到武器資料：${act.weaponId}`);
      }
      return createActorState(act, idx, w, targetState, superiorPacking);
    });

    const events = [];
    let currentTime = 0;
    let shotEventCount = 0;

    function pushEvent(type, text, extra) {
      const ev = Object.assign({
        t: round2(currentTime),
        type,
        isKey: type !== 'shot',
        text
      }, extra || {});
      events.push(ev);
    }

    function recordTargetHit(actor, partId) {
      if (!actor.stats.targetsHit.includes(partId)) {
        actor.stats.targetsHit.push(partId);
      }
      const ps = targetState.partsState[partId];
      if (ps) ps.everTargeted = true;
    }

    function setMainDead(killerIdx, killPartId, killPartName, viaDot) {
      targetState.mainHp = 0;
      syncMainPoolPart(targetState);
      targetState.killed = true;
      targetState.killedAt = currentTime;
      targetState.killerActorIdx = killerIdx;
      targetState.killPartId = killPartId;
      targetState.killPartName = killPartName;
      targetState.killViaDot = Boolean(viaDot);
      if (targetState.mainBleedHp > 0 && targetState.mainBleedRate > 0) {
        targetState.killReason = 'main_bleedout';
        targetState.bleedoutTimeS = targetState.mainBleedHp / targetState.mainBleedRate;
      } else {
        targetState.killReason = 'main_hp';
      }
      const killer = actors[killerIdx];
      const reasonDesc = targetState.killReason === 'main_bleedout'
        ? `清空本體進入倒地流血（${targetState.bleedoutTimeS.toFixed(1)} 秒後死亡）`
        : (viaDot ? '燃燒／毒氣 DoT 清空本體擊殺' : '清空本體 HP 擊殺');
      pushEvent('kill', `☠️ 擊殺！${killer ? killer.label : 'DoT'}（${killer ? killer.weapon.name_zh : ''}）於 ${round2(currentTime).toFixed(2)}s ${reasonDesc}`, {
        actorIdx: killerIdx,
        partId: killPartId,
        viaDot: Boolean(viaDot)
      });
    }

    /**
     * 在時間區間 [currentTime, targetTime] 內推進所有作用中的 DoT（燃燒／毒氣）
     * 若期間擊殺目標，將 currentTime 精準停在擊殺瞬間並回傳 true
     */
    function advanceDotsTo(targetTime) {
      if (targetState.killed || targetTime <= currentTime + EPS) {
        if (!targetState.killed && targetTime > currentTime) {
          currentTime = targetTime;
        }
        return targetState.killed;
      }

      while (currentTime < targetTime - EPS && !targetState.killed) {
        const dotKeys = Object.keys(targetState.activeDots);
        if (dotKeys.length === 0) {
          currentTime = targetTime;
          return false;
        }

        let minRem = targetTime - currentTime;
        let totalDps = 0;
        let primaryDot = null;
        dotKeys.forEach(k => {
          const d = targetState.activeDots[k];
          if (d.remainingS > EPS && d.dps > 0) {
            totalDps += d.dps;
            if (d.remainingS < minRem) minRem = d.remainingS;
            if (!primaryDot || d.dps >= primaryDot.dps) primaryDot = d;
          }
        });

        if (totalDps <= 0) {
          currentTime = targetTime;
          return false;
        }

        const dt = Math.min(minRem, targetTime - currentTime);
        const totalDamageThisStep = totalDps * dt;

        if (targetState.mainHp <= totalDamageThisStep + EPS) {
          const dtKill = Math.max(0, targetState.mainHp / totalDps);
          currentTime += dtKill;
          dotKeys.forEach(k => {
            const d = targetState.activeDots[k];
            if (d.remainingS > EPS && d.dps > 0) {
              const dmg = d.dps * dtKill;
              d.appliedDmg += dmg;
              d.remainingS = Math.max(0, d.remainingS - dtKill);
              const owner = actors[d.ownerIdx];
              if (owner) {
                owner.stats.effectiveMainDmg += dmg;
                owner.stats.directMainBypassDmg += dmg;
                owner.stats.dotMainDmg += dmg;
                owner.stats.rawTotalDmg += dmg;
              }
            }
          });
          setMainDead(primaryDot.ownerIdx, 'main', '本體（DoT 持續傷害）', true);
          return true;
        }

        targetState.mainHp -= totalDamageThisStep;
        syncMainPoolPart(targetState);
        currentTime += dt;

        dotKeys.forEach(k => {
          const d = targetState.activeDots[k];
          const dmg = d.dps * dt;
          d.appliedDmg += dmg;
          d.remainingS -= dt;
          const owner = actors[d.ownerIdx];
          if (owner) {
            owner.stats.effectiveMainDmg += dmg;
            owner.stats.directMainBypassDmg += dmg;
            owner.stats.dotMainDmg += dmg;
            owner.stats.rawTotalDmg += dmg;
          }
          if (d.remainingS <= EPS) {
            pushEvent('dot_end', `🔥 ${d.label} 狀態結束（本段累計造成 ${round1(d.appliedDmg)} 本體傷害）`, {
              actorIdx: d.ownerIdx,
              dotType: d.type
            });
            delete targetState.activeDots[k];
          }
        });
      }

      return targetState.killed;
    }

    /**
     * 解鎖由剛擊破外甲所保護的內層部位，並喚醒正在等待解鎖的隊友
     */
    function processUnlocks(brokenOuterState, killerActor) {
      const list = chains.unlockMap[brokenOuterState.id];
      if (!list || list.length === 0) return;

      list.forEach(cfg => {
        const innerState = targetState.partsState[cfg.nextPartId];
        if (!innerState) return;
        if (innerState.locked) {
          innerState.locked = false;
          innerState.unlockedAt = round2(currentTime);
          innerState.unlockedBy = brokenOuterState.id;
          pushEvent('armor_unlock', `🔓 外甲「${brokenOuterState.nameZh}」擊破，解鎖「${innerState.nameZh}」（AV${innerState.av}｜有效 ${innerState.maxHp} HP）`, {
            actorIdx: killerActor.idx,
            outerPartId: brokenOuterState.id,
            innerPartId: innerState.id
          });
        }
        // 在同時集火模式下，立即喚醒等待此內層部位的隊友
        if (mode === 'simultaneous') {
          actors.forEach(other => {
            if (other.status === 'waiting_unlock' && other.targetPartId === innerState.id && !targetState.killed) {
              other.status = 'ready';
              other.pendingAction = 'shot';
              other.waitingLogEmitted = false;
              const startDelay = other.isContinuous
                ? (other.firstCharge + other.shotInterval)
                : (other.isPerShotCharge ? other.weapon.charge_time_s : other.firstCharge);
              other.nextTime = currentTime + startDelay;
              pushEvent('wake_unlock', `⚡ ${other.label} 目標「${innerState.nameZh}」已解鎖，立即開始開火！`, {
                actorIdx: other.idx,
                partId: innerState.id
              });
            }
          });
        }
      });
    }

    function scheduleNextAfterShot(actor) {
      if (actor.ammoModel === 'infinite' || actor.weapon.backpack_fed || actor.reloadTime === 0) {
        if (actor.ammoModel !== 'infinite' && actor.magRemaining <= 0 && actor.spareRemaining <= 0) {
          actor.status = 'done';
          actor.pendingAction = null;
          actor.nextTime = Infinity;
          actor.endReason = 'out_of_ammo';
          pushEvent('out_of_ammo', `📭 ${actor.label}（${actor.weapon.name_zh}）彈藥耗盡`, { actorIdx: actor.idx });
          return;
        }
        actor.status = 'ready';
        actor.pendingAction = 'shot';
        actor.nextTime = currentTime + (actor.isPerShotCharge ? actor.weapon.charge_time_s : actor.shotInterval);
        return;
      }

      if (actor.magRemaining <= 0) {
        if (actor.spareRemaining > 0) {
          actor.status = 'reloading';
          actor.pendingAction = 'reload_done';
          actor.reloadsDone++;
          actor.nextTime = currentTime + actor.reloadTime;
          pushEvent('reload_start', `🔄 ${actor.label}（${actor.weapon.name_zh}）開始換彈（耗時 ${actor.reloadTime.toFixed(2)}s${actor.teamReload ? '，隊友協裝' : ''}）`, {
            actorIdx: actor.idx,
            reloadTime: actor.reloadTime
          });
        } else {
          actor.status = 'done';
          actor.pendingAction = null;
          actor.nextTime = Infinity;
          actor.endReason = 'out_of_ammo';
          pushEvent('out_of_ammo', `📭 ${actor.label}（${actor.weapon.name_zh}）彈藥耗盡`, { actorIdx: actor.idx });
        }
      } else {
        actor.status = 'ready';
        actor.pendingAction = 'shot';
        actor.nextTime = currentTime + (actor.isPerShotCharge ? actor.weapon.charge_time_s : actor.shotInterval);
      }
    }

    function finishReload(actor) {
      const need = actor.magCapacity - actor.magRemaining;
      const take = Math.min(need, actor.spareRemaining);
      actor.spareRemaining -= take;
      actor.magRemaining += take;
      pushEvent('reload_end', `✅ ${actor.label} 換彈完成（彈匣 ${actor.magRemaining}/${actor.magCapacity}，剩備彈 ${actor.spareRemaining}）`, {
        actorIdx: actor.idx
      });

      const ps = targetState.partsState[actor.targetPartId];
      if (!ps || targetState.killed) {
        actor.status = 'done';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        return;
      }
      if (ps.locked) {
        actor.status = 'waiting_unlock';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        return;
      }
      actor.status = 'ready';
      actor.pendingAction = 'shot';
      const resumeDelay = actor.isContinuous
        ? (actor.firstCharge + actor.shotInterval)
        : (actor.isPerShotCharge ? actor.weapon.charge_time_s : actor.firstCharge);
      actor.nextTime = currentTime + resumeDelay;
    }

    function getActorShotOptions(actor) {
      const o = {
        distance: actor.distance,
        includeExplosion: actor.includeExplosion,
        includeDot: actor.includeDot
      };
      if (actor.pelletsHit !== undefined && actor.pelletsHit !== null) o.pelletsHit = actor.pelletsHit;
      if (actor.shrapnelHits !== undefined && actor.shrapnelHits !== null) o.shrapnelHits = actor.shrapnelHits;
      if (actor.expArcHits !== undefined && actor.expArcHits !== null) o.expArcHits = actor.expArcHits;
      return o;
    }

    function prepareActorStart(actor) {
      const ps = targetState.partsState[actor.targetPartId];
      if (!ps) {
        actor.status = 'done';
        actor.endReason = 'invalid_part';
        actor.nextTime = Infinity;
        return;
      }
      if (ps.demoOnly) {
        actor.status = 'done';
        actor.endReason = 'demo_only';
        actor.nextTime = Infinity;
        pushEvent('demo_only', `⚠️ ${actor.label} 目標「${ps.nameZh}」為純建築破壞力目標，一般武器射擊無效`, {
          actorIdx: actor.idx,
          partId: ps.id
        });
        return;
      }
      if (ps.locked) {
        actor.status = 'waiting_unlock';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        const blockerNames = ps.lockedBy.map(oid => targetState.partsState[oid] ? targetState.partsState[oid].nameZh : oid).join('／');
        pushEvent('waiting_unlock', `🔒 ${actor.label} 等待「${blockerNames}」擊破以解鎖「${ps.nameZh}」`, {
          actorIdx: actor.idx,
          partId: ps.id,
          lockedBy: ps.lockedBy.slice()
        });
        actor.waitingLogEmitted = true;
        return;
      }
      actor.status = 'ready';
      actor.pendingAction = 'shot';
      const firstDelay = actor.isContinuous
        ? (actor.firstCharge + actor.shotInterval)
        : (actor.isPerShotCharge ? actor.weapon.charge_time_s : actor.firstCharge);
      actor.nextTime = currentTime + firstDelay;
    }

    function fireActorShot(actor) {
      if (targetState.killed) {
        actor.status = 'done';
        actor.nextTime = Infinity;
        return;
      }

      const ps = targetState.partsState[actor.targetPartId];
      if (!ps) {
        actor.status = 'done';
        actor.endReason = 'invalid_part';
        actor.nextTime = Infinity;
        return;
      }

      if (ps.demoOnly) {
        actor.status = 'done';
        actor.endReason = 'demo_only';
        actor.nextTime = Infinity;
        pushEvent('demo_only', `⚠️ ${actor.label} 目標「${ps.nameZh}」為純爆破目標，無法射擊破壞`, {
          actorIdx: actor.idx,
          partId: ps.id
        });
        return;
      }

      if (ps.locked) {
        actor.status = 'waiting_unlock';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        if (!actor.waitingLogEmitted) {
          const blockerNames = ps.lockedBy.map(oid => targetState.partsState[oid] ? targetState.partsState[oid].nameZh : oid).join('／');
          pushEvent('waiting_unlock', `🔒 ${actor.label} 目標「${ps.nameZh}」仍受「${blockerNames}」保護，等待破甲解鎖`, {
            actorIdx: actor.idx,
            partId: ps.id
          });
          actor.waitingLogEmitted = true;
        }
        return;
      }

      // 若原目標已被隊友打爆
      if (!ps.isMainPool && ps.broken) {
        if (actor.stopOn === 'break') {
          actor.status = 'done';
          actor.pendingAction = null;
          actor.nextTime = Infinity;
          actor.endReason = 'target_broken';
          pushEvent('actor_done', `✅ ${actor.label} 目標「${ps.nameZh}」已擊破，停止輸出`, {
            actorIdx: actor.idx,
            partId: ps.id
          });
          return;
        }
        if (actor.followInner) {
          const innerId = getNextUnlockedInnerPartId(ps.id, chains, targetState);
          if (innerId) {
            actor.targetPartId = innerId;
            const innerState = targetState.partsState[innerId];
            pushEvent('switch_inner', `🎯 ${actor.label} 轉移射擊已露出之「${innerState.nameZh}」`, {
              actorIdx: actor.idx,
              partId: innerId
            });
            fireActorShot(actor);
            return;
          }
        }
      }

      const activePartState = targetState.partsState[actor.targetPartId];
      const shot = HD2Calc.computeShotBreakdown(actor.weapon, enemy, activePartState.part, getActorShotOptions(actor));
      const dotEffectiveDps = (shot.dot && shot.dot.effectiveDps > 0) ? shot.dot.effectiveDps : 0;

      // 超出射程檢查
      if (shot.falloff.outOfRange) {
        actor.status = 'done';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        actor.endReason = 'out_of_range';
        pushEvent('out_of_range', `⚠️ ${actor.label}（${actor.weapon.name_zh}）距離 ${actor.distance}m 超出有效射程上限 ${shot.falloff.maxRangeM}m`, {
          actorIdx: actor.idx,
          distance: actor.distance
        });
        return;
      }

      // 消耗 1 發（含試射跳彈檢查）
      shotEventCount++;
      actor.shotsFired++;
      if (actor.ammoModel !== 'infinite') {
        actor.magRemaining = Math.max(0, actor.magRemaining - 1);
        actor.ammoConsumed++;
      }
      if (actor.stats.firstShotAt === null) actor.stats.firstShotAt = round2(currentTime);
      actor.stats.lastShotAt = round2(currentTime);
      recordTargetHit(actor, activePartState.id);

      const canDamagePart = !activePartState.isMainPool && !activePartState.broken && shot.totalPartDamagePerShot > 0;
      const canTransferBallistic = !activePartState.isMainPool && shot.ballisticToMainPerShot > 0 && (!activePartState.dmgCapMain || activePartState.remainingMainTransferCap > EPS);
      const canDamageMainDirectly = activePartState.isMainPool
        ? shot.totalMainDamagePerShot > 0
        : (shot.explosionToMainPerShot > 0 || dotEffectiveDps > 0 || canTransferBallistic);

      if (!canDamagePart && !canDamageMainDirectly) {
        if (shot.direct.pen.mult === 0 && shot.totalPartDamagePerShot === 0) {
          actor.endReason = 'ricochet_ineffective';
          pushEvent('ricochet_stop', `⛔ ${actor.label}（${actor.weapon.name_zh}，AP${shot.direct.ap}）對「${activePartState.nameZh}」（AV${activePartState.av}）跳彈無效，停止浪費彈藥`, {
            actorIdx: actor.idx,
            partId: activePartState.id
          });
        } else {
          actor.endReason = 'non_fatal_cap';
          pushEvent('cap_stop', `⚠️ ${actor.label} 目標「${activePartState.nameZh}」已破且傳導上限耗盡，無法再造成有效傷害`, {
            actorIdx: actor.idx,
            partId: activePartState.id
          });
        }
        actor.status = 'done';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        return;
      }

      // 施加燃燒／毒氣 DoT
      if (dotEffectiveDps > 0) {
        const dt = shot.dot.type;
        const existing = targetState.activeDots[dt];
        if (!existing) {
          pushEvent('dot_apply', `🔥 ${actor.label} 施加「${shot.dot.label}」（對本體有效 ${dotEffectiveDps.toFixed(1)} DPS）`, {
            actorIdx: actor.idx,
            dotType: dt
          });
        }
        targetState.activeDots[dt] = {
          type: dt,
          label: shot.dot.label,
          dps: dotEffectiveDps,
          ap: shot.dot.ap,
          remainingS: DEFAULT_DOT_DURATION_S,
          ownerIdx: actor.idx,
          appliedDmg: existing ? existing.appliedDmg : 0
        };
      }

      // 結算傷害
      let partDmgApplied = 0;
      let mainDmgApplied = 0;

      if (activePartState.isMainPool) {
        const rawMain = shot.totalMainDamagePerShot;
        const prevMain = targetState.mainHp;
        targetState.mainHp -= rawMain;
        mainDmgApplied = Math.max(0, prevMain - Math.max(0, targetState.mainHp));
        syncMainPoolPart(targetState);
        activePartState.totalDmgReceived += mainDmgApplied;
        actor.stats.effectiveMainDmg += mainDmgApplied;
        actor.stats.directMainBypassDmg += mainDmgApplied;
        actor.stats.rawTotalDmg += rawMain;

        pushEvent('shot', `${actor.label} → ${activePartState.nameZh}：${round1(rawMain)}（本體剩 ${round1(Math.max(0, targetState.mainHp))}/${targetState.mainMaxHp}）`, {
          actorIdx: actor.idx,
          partId: activePartState.id,
          dmg: round1(rawMain)
        });

        if (targetState.mainHp <= EPS) {
          setMainDead(actor.idx, activePartState.id, activePartState.nameZh, false);
          return;
        }
      } else {
        // 部位直擊／爆炸／破片
        if (!activePartState.broken && shot.totalPartDamagePerShot > 0) {
          const prevPart = activePartState.hp;
          activePartState.hp -= shot.totalPartDamagePerShot;
          partDmgApplied = Math.max(0, prevPart - Math.max(0, activePartState.hp));
          activePartState.totalDmgReceived += partDmgApplied;
          actor.stats.effectivePartDmg += partDmgApplied;
          actor.stats.rawTotalDmg += shot.totalPartDamagePerShot;
        } else {
          actor.stats.rawTotalDmg += shot.explosionToMainPerShot;
        }

        // 傳導至本體（嚴格遵守 dmg_cap_main 上限）
        let transferred = shot.ballisticToMainPerShot;
        if (activePartState.dmgCapMain) {
          transferred = Math.min(transferred, activePartState.remainingMainTransferCap);
          activePartState.remainingMainTransferCap = Math.max(0, activePartState.remainingMainTransferCap - transferred);
          activePartState.damageCapUsed = Math.min(activePartState.damageCapMax, activePartState.damageCapUsed + transferred);
        }
        const totalToMain = transferred + shot.explosionToMainPerShot;
        const prevMain = targetState.mainHp;
        targetState.mainHp -= totalToMain;
        mainDmgApplied = Math.max(0, prevMain - Math.max(0, targetState.mainHp));
        syncMainPoolPart(targetState);
        actor.stats.effectiveMainDmg += mainDmgApplied;
        if (shot.explosionToMainPerShot > 0 && partDmgApplied === 0) {
          actor.stats.directMainBypassDmg += Math.min(mainDmgApplied, shot.explosionToMainPerShot);
        }

        pushEvent('shot', `${actor.label} → ${activePartState.nameZh}：部位 -${round1(shot.totalPartDamagePerShot)}（剩 ${round1(Math.max(0, activePartState.hp))}/${activePartState.maxHp}）｜本體 -${round1(totalToMain)}（剩 ${round1(Math.max(0, targetState.mainHp))}）`, {
          actorIdx: actor.idx,
          partId: activePartState.id,
          dmg: round1(shot.totalPartDamagePerShot),
          mainDmg: round1(totalToMain)
        });

        // 檢查部位擊破
        let justBrokeWholePart = false;
        if (!activePartState.broken && activePartState.hp <= EPS) {
          activePartState.brokenCount++;
          activePartState.instancesBroken.push({
            t: round2(currentTime),
            actorIdx: actor.idx,
            instance: activePartState.brokenCount
          });

          if (activePartState.fatal && activePartState.brokenCount < activePartState.fatalCount) {
            // 多重致死部位（如 vox_engine 雙主砲）：無跨肢溢出，重置下一側滿血與傳導上限
            activePartState.hp = activePartState.maxHp;
            activePartState.remainingMainTransferCap = activePartState.damageCapMax;
            pushEvent('part_multi_progress', `💥 ${actor.label} 擊破「${activePartState.nameZh}」第 ${activePartState.brokenCount}/${activePartState.fatalCount} 個（不跨肢溢出，剩餘 ${activePartState.fatalCount - activePartState.brokenCount} 個）`, {
              actorIdx: actor.idx,
              partId: activePartState.id,
              brokenCount: activePartState.brokenCount,
              fatalCount: activePartState.fatalCount
            });
          } else {
            activePartState.hp = 0;
            activePartState.broken = true;
            justBrokeWholePart = true;
            pushEvent('part_break', `💥 ${actor.label}（${actor.weapon.name_zh}）於 ${round2(currentTime).toFixed(2)}s 擊破「${activePartState.nameZh}」${activePartState.fatalCount > 1 ? `（全數 ${activePartState.fatalCount}/${activePartState.fatalCount} 已破）` : ''}`, {
              actorIdx: actor.idx,
              partId: activePartState.id
            });

            // 外甲爆裂立即解鎖內層部位
            processUnlocks(activePartState, actor);

            if (activePartState.fatal) {
              targetState.killed = true;
              targetState.killedAt = currentTime;
              targetState.killerActorIdx = actor.idx;
              targetState.killPartId = activePartState.id;
              targetState.killPartName = activePartState.nameZh;
              targetState.killViaDot = false;
              if (activePartState.bleedHp > 0 && activePartState.bleedRate > 0) {
                targetState.killReason = 'part_bleedout';
                targetState.bleedoutTimeS = activePartState.bleedHp / activePartState.bleedRate;
              } else {
                targetState.killReason = activePartState.fatalCount > 1 ? 'part_fatal_multi' : 'part_fatal';
              }
              const killDesc = targetState.killReason === 'part_bleedout'
                ? `擊破致命部位「${activePartState.nameZh}」觸發流血（${targetState.bleedoutTimeS.toFixed(1)} 秒後死亡）`
                : (targetState.killReason === 'part_fatal_multi'
                  ? `全破 ${activePartState.fatalCount} 個「${activePartState.nameZh}」致死！`
                  : `擊破致命部位「${activePartState.nameZh}」直接擊殺！`);
              pushEvent('kill', `☠️ 擊殺！${actor.label}（${actor.weapon.name_zh}）於 ${round2(currentTime).toFixed(2)}s ${killDesc}`, {
                actorIdx: actor.idx,
                partId: activePartState.id
              });
              return;
            }
          }
        }

        // 檢查本體血量歸零
        if (targetState.mainHp <= EPS) {
          setMainDead(actor.idx, activePartState.id, activePartState.nameZh, false);
          return;
        }

        // 停止條件檢查（指定發數／打到破甲停止／破甲後自動接續內層）
        if (actor.stopOn === 'shots' && actor.shotsFired >= actor.shotLimit) {
          actor.status = 'done';
          actor.pendingAction = null;
          actor.nextTime = Infinity;
          actor.endReason = 'shot_limit';
          pushEvent('actor_done', `⏹️ ${actor.label} 已達指定射擊數（${actor.shotsFired} ${actor.isContinuous ? '跳 / ' + round1(actor.shotsFired * actor.shotInterval) + 's' : '發'}）`, {
            actorIdx: actor.idx
          });
          return;
        }

        if (justBrokeWholePart) {
          if (actor.stopOn === 'break') {
            actor.status = 'done';
            actor.pendingAction = null;
            actor.nextTime = Infinity;
            actor.endReason = 'target_broken';
            pushEvent('actor_done', `✅ ${actor.label} 完成破甲任務「${activePartState.nameZh}」，交棒下一步`, {
              actorIdx: actor.idx,
              partId: activePartState.id
            });
            return;
          }
          if (actor.followInner && (actor.ammoModel === 'infinite' || actor.magRemaining > 0 || actor.spareRemaining > 0)) {
            const innerId = getNextUnlockedInnerPartId(activePartState.id, chains, targetState);
            if (innerId) {
              actor.targetPartId = innerId;
              const innerState = targetState.partsState[innerId];
              pushEvent('switch_inner', `🎯 ${actor.label} 破甲後自動接續攻擊「${innerState.nameZh}」`, {
                actorIdx: actor.idx,
                partId: innerId
              });
            }
          }
        }

        // 若為指定發數且打的是本體（已在上面處理 non-main；此處額外防漏）
      }

      if (activePartState.isMainPool && actor.stopOn === 'shots' && actor.shotsFired >= actor.shotLimit) {
        actor.status = 'done';
        actor.pendingAction = null;
        actor.nextTime = Infinity;
        actor.endReason = 'shot_limit';
        pushEvent('actor_done', `⏹️ ${actor.label} 已達指定射擊數（${actor.shotsFired} ${actor.isContinuous ? '跳' : '發'}）`, {
          actorIdx: actor.idx
        });
        return;
      }

      scheduleNextAfterShot(actor);
    }

    // ==================== 主迴圈執行 ====================
    if (mode === 'sequential') {
      let prevFired = false;
      for (let i = 0; i < actors.length; i++) {
        if (targetState.killed) {
          actors[i].status = 'done';
          actors[i].endReason = 'target_already_dead';
          continue;
        }
        const actor = actors[i];
        if (prevFired && switchDelayS > 0) {
          const nextStart = currentTime + switchDelayS;
          pushEvent('switch_actor', `🔁 切槍／接力延遲 ${switchDelayS.toFixed(2)}s → 切換至 ${actor.label}（${actor.weapon.name_zh}）`, {
            actorIdx: actor.idx,
            delayS: switchDelayS
          });
          if (advanceDotsTo(nextStart)) {
            actor.status = 'done';
            actor.endReason = 'target_already_dead';
            continue;
          }
        } else {
          pushEvent('actor_start', `▶ ${actor.label}（${actor.weapon.name_zh}）開始攻擊「${(targetState.partsState[actor.targetPartId] || {}).nameZh || actor.targetPartId}」`, {
            actorIdx: actor.idx
          });
        }

        prepareActorStart(actor);
        if (actor.status === 'waiting_unlock') {
          actor.status = 'done';
          actor.endReason = 'waiting_unlock_deadlock';
          continue;
        }

        while (actor.status !== 'done' && !targetState.killed && shotEventCount < maxShotEvents) {
          if (actor.nextTime > maxSimTimeS) {
            advanceDotsTo(maxSimTimeS);
            actor.status = 'done';
            actor.endReason = 'max_time';
            pushEvent('max_time', `⏱ 達到模擬時間上限 ${maxSimTimeS}s，停止模擬`, { actorIdx: actor.idx });
            break;
          }
          if (advanceDotsTo(actor.nextTime)) break;
          if (actor.pendingAction === 'reload_done') {
            finishReload(actor);
          } else if (actor.pendingAction === 'shot') {
            fireActorShot(actor);
          } else {
            break;
          }
        }

        prevFired = actor.shotsFired > 0;
      }

      // 所有依序動作結束後，若仍有燃燒／毒氣 DoT 尚未跳完且目標未死，讓餘燼跳完
      if (!targetState.killed && Object.keys(targetState.activeDots).length > 0) {
        advanceDotsTo(Math.min(maxSimTimeS, currentTime + DEFAULT_DOT_DURATION_S + 0.1));
      }
    } else {
      // 同時集火（多人聯合攻擊，事件驅動時間軸）
      actors.forEach(a => {
        pushEvent('actor_start', `▶ ${a.label}（${a.weapon.name_zh}）瞄準「${(targetState.partsState[a.targetPartId] || {}).nameZh || a.targetPartId}」（${a.distance}m）`, {
          actorIdx: a.idx
        });
        prepareActorStart(a);
      });

      while (!targetState.killed && shotEventCount < maxShotEvents) {
        let minTime = Infinity;
        for (let i = 0; i < actors.length; i++) {
          const a = actors[i];
          if ((a.status === 'ready' || a.status === 'reloading') && a.nextTime < minTime) {
            minTime = a.nextTime;
          }
        }

        if (!Number.isFinite(minTime)) {
          // 沒有任何可執行射擊／換彈動作；先讓剩餘 DoT 跳完
          if (Object.keys(targetState.activeDots).length > 0) {
            if (advanceDotsTo(Math.min(maxSimTimeS, currentTime + DEFAULT_DOT_DURATION_S + 0.1))) {
              break;
            }
          }
          // 檢查是否仍有卡在等待破甲解鎖的隊友
          let anyDeadlocked = false;
          actors.forEach(a => {
            if (a.status === 'waiting_unlock') {
              const ps = targetState.partsState[a.targetPartId];
              if (!checkUnlockReachable(ps, actors, targetState, chains, a.idx)) {
                a.status = 'done';
                a.endReason = 'waiting_unlock_deadlock';
                anyDeadlocked = true;
                const blockerNames = ps.lockedBy.map(oid => targetState.partsState[oid] ? targetState.partsState[oid].nameZh : oid).join('／');
                pushEvent('unlock_deadlock', `⛔ ${a.label} 無法開火：目標「${ps.nameZh}」仍被「${blockerNames}」保護，且無隊友負責破甲`, {
                  actorIdx: a.idx,
                  partId: ps.id
                });
              }
            }
          });
          if (!anyDeadlocked) break;
          break;
        }

        if (minTime > maxSimTimeS) {
          advanceDotsTo(maxSimTimeS);
          actors.forEach(a => {
            if (a.status !== 'done') {
              a.status = 'done';
              a.endReason = 'max_time';
            }
          });
          pushEvent('max_time', `⏱ 達到模擬時間上限 ${maxSimTimeS}s，停止模擬`);
          break;
        }

        if (advanceDotsTo(minTime)) break;

        // 依動作列順序處理所有於此時間點到期之事件（確保同毫秒事件順序穩定可重現）
        for (let i = 0; i < actors.length; i++) {
          if (targetState.killed) break;
          const a = actors[i];
          if ((a.status === 'ready' || a.status === 'reloading') && a.nextTime <= currentTime + EPS) {
            if (a.pendingAction === 'reload_done') {
              finishReload(a);
            } else if (a.pendingAction === 'shot') {
              fireActorShot(a);
            }
          }
        }
      }
    }

    // ==================== 整理統計輸出 ====================
    const totalTimeS = targetState.killed ? round2(targetState.killedAt) : round2(currentTime);
    const totalEffectiveContrib = actors.reduce(
      (sum, a) => sum + a.stats.effectivePartDmg + a.stats.directMainBypassDmg,
      0
    );

    const actorSummaries = actors.map(a => {
      const effectiveContrib = a.stats.effectivePartDmg + a.stats.directMainBypassDmg;
      const sharePct = totalEffectiveContrib > 0
        ? round1((effectiveContrib / totalEffectiveContrib) * 100)
        : 0;
      const continuousSec = a.isContinuous ? round2(a.shotsFired * a.shotInterval) : null;
      return {
        idx: a.idx,
        label: a.label,
        weaponId: a.weapon.id,
        weaponNameZh: a.weapon.name_zh,
        weaponImageUrl: a.weapon.image_url || '',
        ammoModel: a.ammoModel,
        isContinuous: a.isContinuous,
        continuousSeconds: continuousSec,
        initialTargetPartId: a.initialTargetPartId,
        finalTargetPartId: a.targetPartId,
        distance: a.distance,
        teamReload: a.teamReload,
        stopOn: a.stopOn,
        shotLimit: a.shotLimit,
        shotsFired: a.shotsFired,
        reloadsDone: a.reloadsDone,
        ammoConsumed: a.ammoConsumed,
        magCapacity: a.magCapacity,
        totalLoadoutRounds: a.totalLoadoutRounds,
        resupplyRounds: a.resupplyRounds,
        resupplyPct: (Number.isFinite(a.resupplyRounds) && a.resupplyRounds > 0)
          ? round1((a.ammoConsumed / a.resupplyRounds) * 100)
          : null,
        effectivePartDmg: round1(a.stats.effectivePartDmg),
        effectiveMainDmg: round1(a.stats.effectiveMainDmg),
        dotMainDmg: round1(a.stats.dotMainDmg),
        rawTotalDmg: round1(a.stats.rawTotalDmg),
        effectiveContrib: round1(effectiveContrib),
        sharePct,
        firstShotAt: a.stats.firstShotAt,
        lastShotAt: a.stats.lastShotAt,
        targetsHit: a.stats.targetsHit.slice(),
        endReason: targetState.killed && targetState.killerActorIdx === a.idx
          ? 'killer'
          : (a.endReason || (targetState.killed ? 'assisted' : 'finished'))
      };
    });

    // 整理顯示用部位血條清單（含受擊過、初始指定、以及有連鎖關係的內／外甲部位）
    const relevantPartIds = new Set();
    actors.forEach(a => {
      relevantPartIds.add(a.initialTargetPartId);
      relevantPartIds.add(a.targetPartId);
      const chainCfg = chains.chainInfoMap[a.initialTargetPartId];
      if (chainCfg) relevantPartIds.add(chainCfg.nextPartId);
    });
    targetState.uniqueParts.forEach(p => {
      const ps = targetState.partsState[p.id];
      if (ps && (ps.everTargeted || ps.broken || ps.brokenCount > 0 || ps.unlockedAt !== null)) {
        relevantPartIds.add(p.id);
      }
      if (ps && ps.lockedBy.some(oid => relevantPartIds.has(oid))) {
        relevantPartIds.add(p.id);
      }
    });

    const partsSummary = [];
    relevantPartIds.forEach(pid => {
      const ps = targetState.partsState[pid];
      if (!ps || ps.isMainPool) return;
      partsSummary.push({
        id: ps.id,
        nameZh: ps.nameZh,
        av: ps.av,
        durability: ps.durability,
        maxHp: ps.maxHp,
        baseHp: ps.baseHp,
        nonDecayingConstHp: ps.nonDecayingConstHp,
        remainingHp: round1(Math.max(0, ps.hp)),
        hpPct: ps.maxHp > 0 ? round1((Math.max(0, ps.hp) / ps.maxHp) * 100) : 0,
        fatal: ps.fatal,
        fatalCount: ps.fatalCount,
        brokenCount: ps.brokenCount,
        broken: ps.broken,
        locked: ps.locked,
        lockedBy: ps.lockedBy.slice(),
        lockedByNames: ps.lockedBy.map(oid => targetState.partsState[oid] ? targetState.partsState[oid].nameZh : oid),
        unlockedAt: ps.unlockedAt,
        unlockedByName: ps.unlockedBy && targetState.partsState[ps.unlockedBy] ? targetState.partsState[ps.unlockedBy].nameZh : null,
        dmgCapMain: ps.dmgCapMain,
        damageCapMax: Number.isFinite(ps.damageCapMax) ? round1(ps.damageCapMax) : null,
        damageCapUsed: round1(ps.damageCapUsed),
        totalDmgReceived: round1(ps.totalDmgReceived),
        demoOnly: ps.demoOnly
      });
    });

    // 判斷整體失敗原因
    let failureReason = null;
    if (!targetState.killed) {
      if (actorSummaries.every(a => a.endReason === 'waiting_unlock_deadlock')) {
        failureReason = 'waiting_unlock_deadlock';
      } else if (actorSummaries.some(a => a.endReason === 'waiting_unlock_deadlock')) {
        failureReason = 'waiting_unlock_deadlock';
      } else if (actorSummaries.every(a => a.endReason === 'ricochet_ineffective')) {
        failureReason = 'ricochet';
      } else if (actorSummaries.every(a => a.endReason === 'out_of_range')) {
        failureReason = 'out_of_range';
      } else if (actorSummaries.some(a => a.endReason === 'max_time')) {
        failureReason = 'max_time';
      } else if (actorSummaries.every(a => a.endReason === 'demo_only')) {
        failureReason = 'demo_only';
      } else {
        failureReason = 'not_killed';
      }
    }

    const killer = targetState.killerActorIdx !== null ? actorSummaries[targetState.killerActorIdx] : null;
    const keyEvents = events.filter(ev => ev.isKey);

    return {
      mode,
      switchDelayS: mode === 'sequential' ? switchDelayS : 0,
      superiorPacking,
      enemy: {
        id: enemy.id,
        variantZh: enemy.variant_zh,
        nameEn: enemy.name_en,
        mainHp: targetState.mainBaseHp,
        mainNonDecayingConstHp: targetState.mainNonDecayingConstHp,
        mainMaxHp: targetState.mainMaxHp,
        mainRemainingHp: round1(Math.max(0, targetState.mainHp)),
        mainHpPct: targetState.mainMaxHp > 0 ? round1((Math.max(0, targetState.mainHp) / targetState.mainMaxHp) * 100) : 0,
        mainAv: enemy.main_av,
        mainBleedHp: targetState.mainBleedHp,
        mainBleedRate: targetState.mainBleedRate
      },
      killed: targetState.killed,
      totalTimeS,
      bleedoutTimeS: round1(targetState.bleedoutTimeS),
      totalTimeWithBleedS: targetState.killed ? round2(targetState.killedAt + targetState.bleedoutTimeS) : null,
      killReason: targetState.killReason,
      failureReason,
      killViaDot: targetState.killViaDot,
      killPartId: targetState.killPartId,
      killPartName: targetState.killPartName,
      killer,
      actors: actorSummaries,
      parts: partsSummary,
      events,
      keyEvents,
      truncatedByMaxShots: shotEventCount >= maxShotEvents
    };
  }

  function formatOutcomeZh(result) {
    if (!result) return '';
    if (result.killed) {
      switch (result.killReason) {
        case 'part_fatal':
          return `擊破致命部位「${result.killPartName}」直接擊殺`;
        case 'part_fatal_multi':
          return `全破「${result.killPartName}」所有必破部位後致死`;
        case 'part_bleedout':
          return `擊破「${result.killPartName}」觸發流血（+${result.bleedoutTimeS.toFixed(1)}s 死亡）`;
        case 'main_bleedout':
          return `清空本體 HP 進入倒地流血（+${result.bleedoutTimeS.toFixed(1)}s 死亡）`;
        case 'main_hp':
          return result.killViaDot ? '燃燒／毒氣 DoT 清空本體擊殺' : '清空本體 HP 擊殺';
        default:
          return '成功擊殺';
      }
    }
    switch (result.failureReason) {
      case 'waiting_unlock_deadlock':
        return '內層部位仍被外甲鎖定（無動作擊破外甲）';
      case 'ricochet':
        return '全部動作皆跳彈無效（穿甲不足）';
      case 'out_of_range':
        return '超出武器最大有效射程';
      case 'demo_only':
        return '純建築破壞力目標（無法以射擊破壞）';
      case 'max_time':
        return '達到模擬時間上限仍未擊殺';
      default:
        return '未能在彈量／動作條件內完成擊殺';
    }
  }

  return {
    getUniqueParts,
    getMainMaxHp,
    getArmorChainsForEnemy,
    getWeaponResupplyRounds,
    getWeaponAmmoSetup,
    simulateSandbox,
    formatOutcomeZh
  };
});
