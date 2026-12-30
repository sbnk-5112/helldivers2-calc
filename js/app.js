(function () {
  'use strict';

  let WEAPONS_DATA = null;
  let ENEMIES_DATA = null;
  let ARMOR_CHAINS = null;

  const state = {
    mode: 'mode1',
    m1: {
      category: 'all',
      weaponSearch: '',
      weaponId: 'ar_23_liberator',
      faction: 'all',
      enemySearch: '',
      enemyId: 'alpha_commander',
      partId: 'head',
      twoStage: true,
      distance: 25,
      pelletsHit: null,
      shrapnelHits: null,
      expArcHits: null,
      includeExplosion: true,
      includeDot: true,
      superiorPacking: false,
      teamReload: false,
      allPartsSort: 'btk',
      allPartsHideUnviable: false
    },
    m2: {
      faction: 'all',
      enemySearch: '',
      enemyId: 'alpha_commander',
      partId: 'head',
      twoStage: true,
      distance: 25,
      superiorPacking: false,
      teamReload: false,
      weaponIds: ['ar_23_liberator', 'ar_23p_liberator_penetrator', 'r_36_eruptor']
    }
  };

  async function loadData() {
    try {
      const [wRes, eRes, aRes] = await Promise.all([
        fetch('./data/weapons.json'),
        fetch('./data/enemies.json'),
        fetch('./data/armor_chains.json')
      ]);
      if (!wRes.ok || !eRes.ok) throw new Error('HTTP load failed');
      WEAPONS_DATA = await wRes.json();
      ENEMIES_DATA = await eRes.json();
      ARMOR_CHAINS = aRes.ok ? await aRes.json() : { chains: {} };
    } catch (_) {
      if (window.HD2_DATA) {
        WEAPONS_DATA = window.HD2_DATA.weaponsData;
        ENEMIES_DATA = window.HD2_DATA.enemiesData;
        ARMOR_CHAINS = window.HD2_DATA.armorChains || { chains: {} };
      } else {
        alert('無法載入武器與敵人資料檔，請確認 data/bundle.js 存在。');
        return false;
      }
    }
    return true;
  }

  function getArmorChain(enemy, part) {
    if (!ARMOR_CHAINS || !ARMOR_CHAINS.chains || !enemy || !part) return null;
    const enemyMap = ARMOR_CHAINS.chains[enemy.id];
    if (!enemyMap || !enemyMap[part.id]) return null;
    const cfg = enemyMap[part.id];
    const innerPart = enemy.parts.find(p => p.id === cfg.next_part_id);
    if (!innerPart) return null;
    return { innerPart, label: cfg.label };
  }

  // Returns true if enemy's 'main' part is an abstract main health pool (for explosions/DoT/transfer) rather than a directly shootable hitbox
  function isAbstractMainPool(enemy, part) {
    if (!enemy || !part || part.id !== 'main') return false;
    if (/Main[_ ]Health/i.test(part.front_image_url || '')) return true;
    return enemy.parts.some(p =>
      p.id !== 'main' && /^(torso|chest|chest_armor|torso_armor|body|chassis|carapace|hull|fuselage)/i.test(p.id)
    );
  }

  // Returns Map<innerPartId, string[]> of parts physically covered by outer armor/helmet
  function getCoveredInnerMap(enemy) {
    const map = new Map();
    if (!enemy) return map;
    const enemyMap = (ARMOR_CHAINS && ARMOR_CHAINS.chains) ? ARMOR_CHAINS.chains[enemy.id] : null;
    if (enemyMap) {
      Object.keys(enemyMap).forEach(outerId => {
        if (outerId === 'shield') return; // Energy shields cover the whole unit, not just one inner part
        const innerId = enemyMap[outerId].next_part_id;
        if (enemy.id === 'vox_engine' && innerId === 'vents_6') return; // Rear/undercarriage vents are directly exposed
        const outerPart = enemy.parts.find(p => p.id === outerId);
        const innerPart = enemy.parts.find(p => p.id === innerId);
        if (!outerPart || !innerPart || innerPart.is_main_pool) return;
        if (!map.has(innerId)) map.set(innerId, []);
        map.get(innerId).push(outerPart.name_zh);
      });
    }
    enemy.parts.forEach(p => {
      if (p.is_main_pool || map.has(p.id)) return;
      if (/broken|inner flesh|leg flesh|innards|exposed leg|internals/i.test(p.name_en || '')) {
        map.set(p.id, ['外層護甲']);
      }
    });
    return map;
  }

  function getWeaponById(id) {
    return WEAPONS_DATA.weapons.find(w => w.id === id) || WEAPONS_DATA.weapons[0];
  }

  function getEnemyById(id) {
    return ENEMIES_DATA.enemies.find(e => e.id === id) || ENEMIES_DATA.enemies[0];
  }

  function getPartById(enemy, partId) {
    return enemy.parts.find(p => p.id === partId) || enemy.parts[0];
  }

  function penBadge(pen) {
    const cls = pen.icon === 'red' ? 'badge-red' : pen.icon === 'white' ? 'badge-white' : 'badge-ricochet';
    return `<span class="badge ${cls}">${pen.label}</span>`;
  }

  function formatResupplyShort(res) {
    if (!res.shotsToKill) return '—';
    if (res.ammoModel === 'infinite') return '∞ 無限';
    if (res.ammoModel === 'expendable') return '拋棄式';
    if (res.ammoModel === 'heat') return `∞ 控溫 (上限 ${res.killsPerResupply.toFixed(1)})`;
    return `${res.killsPerResupply.toFixed(2)} 隻`;
  }

  function formatBtkShort(res) {
    if (!res.shotsToKill) return '無法擊殺';
    if (res.isContinuous) return `照射 ${res.continuousSeconds.toFixed(1)} 秒`;
    return `${res.shotsToKill} 發`;
  }

  function renderAnatomyVisual(containerId, enemy, part, innerPart) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const tiles = [];
    if (enemy.image_url) {
      tiles.push(`
        <div class="anatomy-tile">
          <img class="img-loading" src="${enemy.image_url}" alt="${enemy.variant_zh}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.closest('.anatomy-tile').style.display='none'" />
          <span>${enemy.variant_zh}（整體）</span>
        </div>
      `);
    }
    if (part.front_image_url) {
      tiles.push(`
        <div class="anatomy-tile">
          <img class="img-loading" src="${part.front_image_url}" alt="${part.name_zh} 正面" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.closest('.anatomy-tile').style.display='none'" />
          <span>${innerPart ? '階段 A：' : ''}${part.name_zh}（正面）</span>
        </div>
      `);
    }
    if (!innerPart && part.side_image_url) {
      tiles.push(`
        <div class="anatomy-tile">
          <img class="img-loading" src="${part.side_image_url}" alt="${part.name_zh} 側面" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.closest('.anatomy-tile').style.display='none'" />
          <span>${part.name_zh}（側面弱點）</span>
        </div>
      `);
    }
    if (innerPart) {
      const innerImg = innerPart.front_image_url || innerPart.side_image_url;
      if (innerImg) {
        tiles.push(`
          <div class="anatomy-tile">
            <img class="img-loading" src="${innerImg}" alt="${innerPart.name_zh}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.closest('.anatomy-tile').style.display='none'" />
            <span>階段 B 露出：${innerPart.name_zh}</span>
          </div>
        `);
      } else {
        tiles.push(`
          <div class="anatomy-tile">
            <div class="anatomy-placeholder">破甲露出：AV${innerPart.av} / ${innerPart.hp} HP</div>
            <span>階段 B：${innerPart.name_zh}</span>
          </div>
        `);
      }
    } else if (!part.front_image_url && !part.side_image_url) {
      tiles.push(`
        <div class="anatomy-tile">
          <div class="anatomy-placeholder">Wiki 暫無此部位單獨紅標圖</div>
          <span>${part.name_zh}</span>
        </div>
      `);
    }
    el.innerHTML = tiles.join('');
    el.classList.toggle('hidden', tiles.length === 0);
  }

  // ==================== INIT & TABS ====================
  function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        state.mode = mode;
        document.querySelectorAll('.tab-btn').forEach(b => {
          b.classList.toggle('active', b.dataset.mode === mode);
          b.setAttribute('aria-selected', String(b.dataset.mode === mode));
        });
        document.querySelectorAll('.mode-panel').forEach(p => {
          p.classList.toggle('active', p.id === `${mode}-panel`);
        });
      });
    });
  }

  // ==================== MODE 1 ====================
  function populateM1Categories() {
    const sel = document.getElementById('m1-weapon-cat');
    sel.innerHTML = `<option value="all">全部種類 (${WEAPONS_DATA.weapons.length})</option>` +
      WEAPONS_DATA.categories.map(c => {
        const cnt = WEAPONS_DATA.weapons.filter(w => w.category === c.id).length;
        return `<option value="${c.id}">${c.name_zh} (${cnt})</option>`;
      }).join('');
    sel.value = state.m1.category;
  }

  function populateM1Weapons() {
    const sel = document.getElementById('m1-weapon');
    const q = state.m1.weaponSearch.trim().toLowerCase();
    let list = state.m1.category === 'all'
      ? WEAPONS_DATA.weapons
      : WEAPONS_DATA.weapons.filter(w => w.category === state.m1.category);

    if (q) {
      list = list.filter(w =>
        w.name_zh.toLowerCase().includes(q) ||
        w.name_en.toLowerCase().includes(q) ||
        w.id.toLowerCase().includes(q)
      );
    }

    if (list.length === 0) {
      sel.innerHTML = `<option value="">（查無符合武器）</option>`;
      return;
    }

    sel.innerHTML = list.map(w => `<option value="${w.id}">${w.name_zh}</option>`).join('');
    if (!list.some(w => w.id === state.m1.weaponId)) {
      state.m1.weaponId = list[0].id;
      resetWeaponSpecificMods();
    }
    sel.value = state.m1.weaponId;
  }

  function resetWeaponSpecificMods() {
    const w = getWeaponById(state.m1.weaponId);
    if (!w) return;
    state.m1.pelletsHit = w.projectile.pellets || 1;
    state.m1.shrapnelHits = w.shrapnel ? w.shrapnel.default_hit_count : 0;
    state.m1.expArcHits = w.explosion_arc ? w.explosion_arc.default_hits : 0;
    state.m1.includeExplosion = true;
    state.m1.includeDot = true;
  }

  function populateFactions(selectId, currentVal) {
    const sel = document.getElementById(selectId);
    sel.innerHTML = `<option value="all">全部陣營 (${ENEMIES_DATA.enemies.length})</option>` +
      ENEMIES_DATA.factions.map(f => {
        const cnt = ENEMIES_DATA.enemies.filter(e => e.faction === f.id).length;
        return `<option value="${f.id}">${f.name_zh} (${cnt})</option>`;
      }).join('');
    sel.value = currentVal;
  }

  function populateEnemies(selectId, factionVal, searchVal, currentEnemyId) {
    const sel = document.getElementById(selectId);
    const q = (searchVal || '').trim().toLowerCase();
    let list = factionVal === 'all'
      ? ENEMIES_DATA.enemies
      : ENEMIES_DATA.enemies.filter(e => e.faction === factionVal);

    if (q) {
      list = list.filter(e =>
        e.variant_zh.toLowerCase().includes(q) ||
        e.name_en.toLowerCase().includes(q)
      );
    }

    if (list.length === 0) {
      sel.innerHTML = `<option value="">（查無符合敵人）</option>`;
      return currentEnemyId;
    }

    sel.innerHTML = list.map(e =>
      `<option value="${e.id}">${e.variant_zh} (${e.name_en})</option>`
    ).join('');

    const nextId = list.some(e => e.id === currentEnemyId) ? currentEnemyId : list[0].id;
    sel.value = nextId;
    return nextId;
  }

  function populateParts(selectId, enemyId, currentPartId) {
    const sel = document.getElementById(selectId);
    const enemy = getEnemyById(enemyId);
    if (!enemy) return '';
    const coveredMap = getCoveredInnerMap(enemy);

    const buildOpt = p => {
      const hasChain = Boolean(getArmorChain(enemy, p));
      const coveredBy = coveredMap.get(p.id);
      const abstractMain = isAbstractMainPool(enemy, p);
      const tags = [];
      if (hasChain) tags.push('[可破甲連打]');
      if (coveredBy) tags.push(`[需先破${coveredBy.join('／')}]`);
      if (abstractMain) tags.push('[總血池／爆炸與DoT用]');
      if (p.fatal && p.fatal_count > 1) tags.push(`[需全破 ${p.fatal_count} 個]`);
      if (p.demo_only) tags.push('[純爆破目標]');
      const tag = tags.length ? ' ' + tags.join(' ') : '';
      const hasConstExtra = !p.is_main_pool && p.bleed_hp > 0 && p.bleed_rate === 0;
      const hpText = p.demo_only
        ? '純破壞力目標'
        : (hasConstExtra ? `有效 ${p.hp + p.bleed_hp} HP (${p.hp}+${p.bleed_hp})` : `${p.hp} HP`);
      const dispName = abstractMain ? '本體總血池' : p.name_zh;
      return `<option value="${p.id}">${dispName}（AV${p.av}｜${hpText}｜耐久 ${Math.round(p.durability * 100)}%）${tag}</option>`;
    };

    const exposedParts = enemy.parts.filter(p => !coveredMap.has(p.id) && !isAbstractMainPool(enemy, p));
    const coveredParts = enemy.parts.filter(p => coveredMap.has(p.id) || isAbstractMainPool(enemy, p));

    if (coveredParts.length > 0) {
      sel.innerHTML =
        `<optgroup label="可直接命中部位">${exposedParts.map(buildOpt).join('')}</optgroup>` +
        `<optgroup label="內層部位／抽象總血池（非直接射擊）">${coveredParts.map(buildOpt).join('')}</optgroup>`;
    } else {
      sel.innerHTML = enemy.parts.map(buildOpt).join('');
    }

    const defaultPart = exposedParts[0] || enemy.parts[0];
    const nextPartId = enemy.parts.some(p => p.id === currentPartId) ? currentPartId : defaultPart.id;
    sel.value = nextPartId;
    return nextPartId;
  }

  function updateM1ModifiersUI(weapon) {
    // Max range hint
    const mrHint = document.getElementById('m1-maxrange-hint');
    if (weapon.projectile.max_range_m) {
      mrHint.classList.remove('hidden');
      const exceeded = state.m1.distance > weapon.projectile.max_range_m;
      mrHint.textContent = exceeded
        ? `⚠ 目前距離 (${state.m1.distance}m) 已超出此武器有效射程上限 ${weapon.projectile.max_range_m}m，請拉近距離計算！`
        : `ℹ 此武器有效射程上限：${weapon.projectile.max_range_m} m`;
    } else {
      mrHint.classList.add('hidden');
    }

    // Pellets
    const pelWrap = document.getElementById('m1-pellets-wrap');
    const pelInput = document.getElementById('m1-pellets');
    const pelVal = document.getElementById('m1-pellets-val');
    if (weapon.projectile.pellets > 1) {
      pelWrap.classList.remove('hidden');
      pelInput.max = weapon.projectile.pellets;
      pelInput.value = state.m1.pelletsHit;
      pelVal.textContent = `${state.m1.pelletsHit} / ${weapon.projectile.pellets}`;
    } else {
      pelWrap.classList.add('hidden');
    }

    // Shrapnel
    const shWrap = document.getElementById('m1-shrapnel-wrap');
    const shInput = document.getElementById('m1-shrapnel');
    const shVal = document.getElementById('m1-shrapnel-val');
    if (weapon.shrapnel) {
      shWrap.classList.remove('hidden');
      shInput.max = weapon.shrapnel.count;
      shInput.value = state.m1.shrapnelHits;
      shVal.textContent = `${state.m1.shrapnelHits} / ${weapon.shrapnel.count}`;
    } else {
      shWrap.classList.add('hidden');
    }

    // Explosion Arc (e.g., GL-52)
    const eaWrap = document.getElementById('m1-exparc-wrap');
    const eaInput = document.getElementById('m1-exparc');
    const eaVal = document.getElementById('m1-exparc-val');
    if (weapon.explosion_arc) {
      eaWrap.classList.remove('hidden');
      eaInput.max = weapon.explosion_arc.max_hits;
      eaInput.value = state.m1.expArcHits;
      eaVal.textContent = `${state.m1.expArcHits} / ${weapon.explosion_arc.max_hits}`;
    } else {
      eaWrap.classList.add('hidden');
    }

    // Explosion toggle
    const expWrap = document.getElementById('m1-exp-wrap');
    if (weapon.explosion || weapon.explosion_arc) {
      expWrap.classList.remove('hidden');
      document.getElementById('m1-include-exp').checked = state.m1.includeExplosion;
    } else {
      expWrap.classList.add('hidden');
    }

    // DoT toggle
    const dotWrap = document.getElementById('m1-dot-wrap');
    if (weapon.dot) {
      dotWrap.classList.remove('hidden');
      document.getElementById('m1-include-dot').checked = state.m1.includeDot;
    } else {
      dotWrap.classList.add('hidden');
    }

    // Team Reload toggle (only for backpack team-reloadable support weapons)
    const trWrap = document.getElementById('m1-teamreload-wrap');
    if (weapon.assisted_reload_time_s) {
      trWrap.classList.remove('hidden');
      document.getElementById('m1-teamreload').checked = state.m1.teamReload;
    } else {
      trWrap.classList.add('hidden');
    }
  }

  function renderMode1() {
    const weapon = getWeaponById(state.m1.weaponId);
    const enemy = getEnemyById(state.m1.enemyId);
    if (!weapon || !enemy) return;
    const part = getPartById(enemy, state.m1.partId);

    updateM1ModifiersUI(weapon);

    // Weapon visual
    const wVis = document.getElementById('m1-weapon-visual');
    if (weapon.image_url) {
      wVis.classList.remove('hidden');
      wVis.innerHTML = `<img class="img-loading" src="${weapon.image_url}" alt="${weapon.name_zh}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.parentElement.classList.add('hidden')" />`;
    } else {
      wVis.classList.add('hidden');
    }

    // Check two-stage armor-stripping chain
    const chain = getArmorChain(enemy, part);
    const tsBox = document.getElementById('m1-twostage-box');
    const useTwoStage = Boolean(chain && state.m1.twoStage);
    if (chain) {
      tsBox.classList.remove('hidden');
      document.getElementById('m1-twostage').checked = state.m1.twoStage;
      document.getElementById('m1-twostage-label').textContent = `破甲後自動接續攻擊「${chain.innerPart.name_zh}」（兩階段模擬）`;
      document.getElementById('m1-twostage-desc').textContent = chain.label;
    } else {
      tsBox.classList.add('hidden');
    }

    // Enemy & Part anatomy visual
    renderAnatomyVisual('m1-enemy-visual', enemy, part, useTwoStage ? chain.innerPart : null);

    const p = weapon.projectile;
    const pelText = p.pellets > 1 ? `×${p.pellets} 彈丸` : '';
    const ammoModel = weapon.ammo_model || 'standard';
    const isCont = p.damage_type === 'Beam' || p.damage_type === 'Spray';
    const spm = state.m1.superiorPacking;
    const supRds = spm ? weapon.resupply_rounds_spm : weapon.resupply_rounds;

    let ammoLine = '';
    if (ammoModel === 'infinite') {
      ammoLine = `<strong>彈藥：</strong>無限彈藥（無彈匣・無需換彈・不消耗補給包）`;
    } else if (ammoModel === 'expendable') {
      ammoLine = `<strong>彈藥：</strong>拋棄式（單管 ${weapon.mag_capacity} 發・不可由補給包補彈）`;
    } else if (ammoModel === 'heat') {
      const capSec = isCont ? `${(weapon.mag_capacity / 10).toFixed(1)} 秒/散熱片` : `${weapon.mag_capacity} 發/散熱片`;
      const supPieces = weapon.mag_capacity > 0 ? Math.round(supRds / weapon.mag_capacity) : 0;
      ammoLine = `<strong>彈藥：</strong>散熱匣（${capSec}・控溫無限｜備用 ${weapon.spare_mags} 片｜單補給回 ${supPieces} 片｜過熱換片 ${weapon.reload_time_s}s）`;
    } else if (weapon.backpack_fed) {
      const unit = isCont ? '格燃料' : '發';
      ammoLine = `<strong>彈藥：</strong>背包直供 ${weapon.mag_capacity} ${unit}（免手動換彈）｜單補給包回 <strong>${supRds}</strong> ${unit}${spm ? '（優良打包法補滿）' : `（優良打包法可補滿 ${weapon.resupply_rounds_spm} ${unit}）`}`;
    } else {
      const unit = isCont ? '格燃料' : '發';
      const reloadText = (weapon.assisted_reload_time_s && state.m1.teamReload)
        ? `換彈 <s>${weapon.reload_time_s}s</s> → <strong>協裝 ${weapon.assisted_reload_time_s}s</strong>`
        : `換彈 ${weapon.reload_time_s}s${weapon.assisted_reload_time_s ? `（支援協裝 ${weapon.assisted_reload_time_s}s）` : ''}`;
      ammoLine = `<strong>彈藥：</strong>${weapon.mag_capacity} ${unit}/匣｜備用 ${weapon.spare_rounds} ${unit}｜單補給包回 <strong>${supRds}</strong> ${unit}｜${reloadText}`;
    }

    const dmgLine = isCont
      ? `<strong>持續輸出：</strong>${p.beam_dps || p.stream_dps} DPS 標準 / ${p.beam_durable_dps || p.stream_dps} DPS 耐久｜<strong>AP${p.ap}</strong>`
      : `<strong>直擊：</strong>${p.standard_damage}${pelText} 標準 / ${p.durable_damage}${pelText} 耐久｜<strong>AP${p.ap}</strong>｜射速 ${weapon.fire_rate_rpm} RPM`;

    document.getElementById('m1-weapon-brief').innerHTML = `
      <div>${dmgLine}</div>
      <div>${ammoLine}</div>
      <div><strong>彈道：</strong>初速 ${p.initial_velocity_ms} m/s｜阻力 ${Math.round(p.drag_coeff * 100)}%${weapon.explosion && weapon.explosion.inner_damage > 0 ? `｜<strong>爆炸：</strong>${weapon.explosion.inner_damage} (AP${weapon.explosion.inner_ap})` : ''}${weapon.explosion_arc ? `｜<strong>爆炸電弧：</strong>${weapon.explosion_arc.standard_damage}/${weapon.explosion_arc.durable_damage} (AP${weapon.explosion_arc.ap})` : ''}${weapon.shrapnel ? (weapon.shrapnel.explosion ? `｜<strong>子母彈爆破：</strong>${weapon.shrapnel.explosion.inner_damage}/${weapon.shrapnel.explosion.inner_durable} (AP${weapon.shrapnel.explosion.inner_ap}, r=${weapon.shrapnel.explosion.inner_radius_m}/${weapon.shrapnel.explosion.outer_radius_m}m) ×${weapon.shrapnel.count}` : `｜<strong>破片：</strong>${weapon.shrapnel.standard_damage}/${weapon.shrapnel.durable_damage} (AP${weapon.shrapnel.ap}) ×${weapon.shrapnel.count}`) : ''}</div>
      ${weapon.notes ? `<div style="margin-top:4px;">${weapon.notes}</div>` : ''}
    `;

    const hasConstExtra = !part.is_main_pool && part.bleed_hp > 0 && part.bleed_rate === 0;
    const effPartHp = hasConstExtra ? (part.hp + part.bleed_hp) : part.hp;
    const hpBriefText = hasConstExtra
      ? `<strong>有效 ${effPartHp} HP</strong>（基礎 ${part.hp} ＋ 無衰減體質 ${part.bleed_hp}）`
      : `${part.hp} HP`;
    const bleedBriefText = part.bleed_hp > 0
      ? (part.bleed_rate > 0
        ? `（擊破觸發 ${part.bleed_hp} HP / ${part.bleed_rate}/s 流血）`
        : `（體質 ${part.bleed_hp} HP 衰減率 0/s，不會自動流血，等效額外血量）`)
      : '';

    document.getElementById('m1-part-brief').innerHTML = `
      <div><strong>部位數值：</strong>${part.demo_only ? '純破壞力目標（無血量條）' : hpBriefText}（本體 ${enemy.main_hp} HP）｜<strong>AV${part.av}</strong>｜耐久 ${Math.round(part.durability * 100)}%｜爆炸抗性 ${Math.round(part.exdr * 100)}%</div>
      <div><strong>致死性：</strong>${part.demo_only ? '純爆破致死（需 Demo 炸毀）' : (part.fatal ? (part.fatal_count > 1 ? `致命部位（需全部 ${part.fatal_count} 個皆擊破，合計 ${effPartHp * part.fatal_count} HP）` : '致命部位') : '非致命部位')}${bleedBriefText}｜傳導至本體 ${Math.round(part.percent_to_main * 100)}%${part.dmg_cap_main ? '（有溢出上限）' : ''}</div>
      <div style="margin-top:4px;">${part.notes}</div>
    `;

    const opts = {
      distance: state.m1.distance,
      pelletsHit: state.m1.pelletsHit,
      shrapnelHits: state.m1.shrapnelHits,
      expArcHits: state.m1.expArcHits,
      includeExplosion: state.m1.includeExplosion,
      includeDot: state.m1.includeDot,
      superiorPacking: state.m1.superiorPacking,
      teamReload: state.m1.teamReload
    };

    const res = useTwoStage
      ? HD2Calc.simulateTwoStageEngagement(weapon, enemy, part, chain.innerPart, opts)
      : HD2Calc.simulateEngagement(weapon, enemy, part, opts);
    const finalPartForReason = (useTwoStage && !res.killedDuringStageA && res.failedAtStage !== 'A') ? chain.innerPart : part;
    const reasonText = HD2Calc.formatKillReasonZh(res, finalPartForReason);

    // KPI Cards
    const kpiEl = document.getElementById('m1-kpis');
    let btkLabel = useTwoStage
      ? (res.isContinuous ? '兩階段總輸出時間' : '兩階段總擊殺發數')
      : (res.isContinuous ? '持續輸出時間' : '擊殺所需發數 (BTK)');
    let btkDisplay = '無法擊殺';
    let btkSub = '—';
    if (res.shotsToKill) {
      if (res.isContinuous) {
        const actionWord = p.damage_type === 'Beam' ? '照射' : '噴射';
        btkDisplay = `${actionWord} ${res.continuousSeconds.toFixed(1)} 秒`;
        if (useTwoStage) {
          btkSub = res.killedDuringStageA
            ? `階段 A 直接擊殺 (${res.stageASeconds.toFixed(1)}s)`
            : `破甲 ${res.stageASeconds.toFixed(1)}s ＋ 打肉 ${res.stageBSeconds.toFixed(1)}s`;
        } else {
          const barName = ammoModel === 'heat' ? '單片熱槽' : '單罐燃料';
          btkSub = `消耗${barName} ${res.magUsagePct.toFixed(1)}%${res.dotDamageTotal > 0 ? `（含 DoT ${res.dotDamageTotal} 傷）` : ''}`;
        }
      } else {
        btkDisplay = `${res.shotsToKill} 發`;
        if (useTwoStage) {
          btkSub = res.killedDuringStageA
            ? `階段 A 內直接擊殺 (${res.shotsA} 發)`
            : `破甲 ${res.shotsA} 發 ＋ 打肉 ${res.shotsB} 發`;
        } else {
          btkSub = res.shotsToFinishBleed
            ? `擊破流血 ${res.shotsToKill} 發｜硬補死約 ${res.shotsToFinishBleed} 發`
            : (res.killReason === 'part_fatal_multi'
              ? `斷單側 ${res.shotsToBreakPart} 發｜全破 ${part.fatal_count || 2} 個共 ${res.shotsToKill} 發`
              : (res.shotsToBreakPart && res.shotsToBreakPart !== res.shotsToKill
                ? `破部位 ${res.shotsToBreakPart} 發｜打空本體 ${res.shotsToKill} 發`
                : (ammoModel === 'infinite' ? '無彈匣限制' : `佔單彈匣 ${res.magUsagePct.toFixed(1)}%`)));
        }
      }
    }

    const ttkDisplay = res.ttkWithReload !== null ? `${res.ttkWithReload.toFixed(2)} 秒` : '—';
    const ttkSub = res.ttkNoReload !== null
      ? (useTwoStage && !res.killedDuringStageA
        ? `破甲 ${res.stageASeconds.toFixed(2)}s ＋ 打肉 ${res.stageBSeconds.toFixed(2)}s｜共換彈 ${res.reloadsNeeded} 次${res.usedTeamReload ? `（協裝）` : ''}`
        : `純輸出 ${res.ttkNoReload.toFixed(2)}s｜需換彈 ${res.reloadsNeeded} 次${res.usedTeamReload ? `（協裝 ${res.effectiveReloadS}s/次）` : ''}`)
      : '無法完成擊殺';

    const statusBadge = res.shotsToKill
      ? (res.bleedoutTimeS > 0 ? `<span class="badge badge-warn">流血致死</span>` : `<span class="badge badge-good">直接擊殺</span>`)
      : `<span class="badge badge-ricochet">無效／不致死</span>`;

    let resupplyVal = '—';
    let resupplySub = '—';
    if (ammoModel === 'infinite') {
      resupplyVal = '∞ 無限彈藥';
      resupplySub = '無需換彈・完全不消耗補給包';
    } else if (ammoModel === 'expendable') {
      resupplyVal = '不可補給';
      resupplySub = res.shotsToKill ? `拋棄式武器｜單管可殺 ${res.killsPerMag.toFixed(2)} 隻` : '拋棄式武器（依冷卻呼叫）';
    } else if (ammoModel === 'heat') {
      resupplyVal = res.shotsToKill ? '∞ 控溫無限' : '—';
      const supPieces = weapon.mag_capacity > 0 ? Math.round(res.resupplyRounds / weapon.mag_capacity) : 0;
      resupplySub = res.shotsToKill
        ? `若極限過熱：單補給回 ${supPieces} 片可殺 ${res.killsPerResupply.toFixed(1)} 隻｜滿片 ${res.killsPerLoadout.toFixed(1)} 隻`
        : '控溫不燒毀可無限續航';
    } else if (res.shotsToKill) {
      resupplyVal = `${res.killsPerResupply.toFixed(2)} 隻`;
      resupplySub = `單補給回 ${res.resupplyRounds} 發｜單匣 ${res.killsPerMag.toFixed(2)} 隻｜滿彈 ${res.killsPerLoadout.toFixed(2)} 隻`;
    }

    kpiEl.innerHTML = `
      <div class="kpi-card highlight">
        <div class="kpi-label">${btkLabel}</div>
        <div class="kpi-value">${btkDisplay}</div>
        <div class="kpi-sub">${btkSub}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">擊殺時間 (TTK，含換彈／蓄力)</div>
        <div class="kpi-value">${ttkDisplay}</div>
        <div class="kpi-sub">${ttkSub}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">擊破判定與流血狀態</div>
        <div style="margin: 4px 0;">${statusBadge}</div>
        <div class="kpi-sub">${reasonText}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">單補給包彈藥效率</div>
        <div class="kpi-value">${resupplyVal}</div>
        <div class="kpi-sub">${resupplySub}</div>
      </div>
    `;

    // Steps Breakdown
    const stepsHtml = [];
    if (useTwoStage) {
      const sA = res.shotA;
      const sB = res.shotB;
      const inner = chain.innerPart;
      const effOuterHp = HD2Calc.getEffectivePartHp(part, enemy);
      const effInnerHp = HD2Calc.getEffectivePartHp(inner, enemy);
      stepsHtml.push(`
        <div class="step-block">
          <h3>階段 A：擊破外甲「${part.name_zh}」（AV${part.av}｜有效 ${effOuterHp} HP｜耐久 ${Math.round(part.durability * 100)}%） ${penBadge(sA.direct.pen)}</h3>
          <div class="formula">單次直擊 = <strong>${sA.direct.partDamage}</strong>${sA.explosion && sA.explosion.partDamage > 0 ? ` ＋ 爆炸 ${sA.explosion.partDamage}` : ''}${sA.explosionArc && sA.explosionArc.partDamage > 0 ? ` ＋ 電弧 ${sA.explosionArc.partDamage}` : ''}${sA.shrapnel && sA.shrapnel.partDamage > 0 ? ` ＋ 破片 ${sA.shrapnel.partDamage}` : ''} → 單次對外甲總傷 = <strong>${sA.totalPartDamagePerShot}</strong></div>
          <div>${res.outerBroken ? `擊破外甲需 <strong>${res.isContinuous ? res.stageASeconds.toFixed(1) + ' 秒' : res.shotsA + ' 發'}</strong>` : (res.killedDuringStageA ? `外甲未破前即於第 <strong>${res.shotsA} 發</strong> 直接清空本體擊殺！` : '<span class="cell-bad">無法擊破外層護甲</span>')}</div>
        </div>
      `);
      if (res.outerBroken && !res.killedDuringStageA) {
        stepsHtml.push(`
          <div class="stage-divider">
            🔓 外甲已擊破！露出 <strong>${inner.name_zh}</strong>（AV${inner.av}｜有效 ${effInnerHp} HP｜耐久 ${Math.round(inner.durability * 100)}%），此時敵人本體剩餘血量：<strong>${res.mainHpAfterA} / ${enemy.main_hp} HP</strong>
          </div>
        `);
        stepsHtml.push(`
          <div class="step-block">
            <h3>階段 B：接續攻擊「${inner.name_zh}」（AV${inner.av}｜有效 ${effInnerHp} HP） ${penBadge(sB.direct.pen)}</h3>
            <div class="formula">單次直擊 = <strong>${sB.direct.partDamage}</strong>${sB.explosion && sB.explosion.partDamage > 0 ? ` ＋ 爆炸 ${sB.explosion.partDamage}` : ''}${sB.explosionArc && sB.explosionArc.partDamage > 0 ? ` ＋ 電弧 ${sB.explosionArc.partDamage}` : ''}${sB.shrapnel && sB.shrapnel.partDamage > 0 ? ` ＋ 破片 ${sB.shrapnel.partDamage}` : ''} → 單次對內層總傷 = <strong>${sB.totalPartDamagePerShot}</strong>（對本體 ${sB.totalMainDamagePerShot.toFixed(1)}）</div>
            <div>${res.shotsToKill ? `階段 B 需 <strong>${res.isContinuous ? res.stageBSeconds.toFixed(1) + ' 秒' : res.shotsB + ' 發'}</strong> 完成收頭。` : '<span class="cell-bad">階段 B 無法完成擊殺</span>'}</div>
          </div>
        `);
      }
      stepsHtml.push(`
        <div class="step-block">
          <h3>兩階段總結（共享彈匣與換彈週期）</h3>
          <div>結論：<strong>${reasonText}</strong>${res.shotsToKill ? `，合計需 <strong>${formatBtkShort(res)}</strong>（共換彈 ${res.reloadsNeeded} 次，總 TTK ${res.ttkWithReload.toFixed(2)} 秒）。` : '。'}</div>
        </div>
      `);
    } else {
      const s = res.shot;
      const tickLabel = s.isContinuous ? '（每 0.1 秒結算）' : '';
      stepsHtml.push(`
        <div class="step-block">
          <h3>步驟 1：直擊傷害${tickLabel} ${penBadge(s.direct.pen)}</h3>
          <div>武器 AP${s.direct.ap} vs 部位 AV${part.av}，部位耐久度 ${Math.round(part.durability * 100)}%</div>
          <div class="formula">耐久混合 = ${p.standard_damage} × ${(1 - part.durability).toFixed(2)} + ${p.durable_damage} × ${part.durability.toFixed(2)} = ${s.direct.mixedExact.toFixed(2)}</div>
          <div class="formula">套用穿甲 (${s.direct.pen.mult}) 與距離 (${state.m1.distance}m → 速度保留 ${(s.falloff.velocityRatio * 100).toFixed(1)}%) = <strong>${s.direct.perPelletDamage}</strong>${p.pellets > 1 ? ` × ${s.direct.pelletsHit} 彈丸 = <strong>${s.direct.partDamage}</strong>` : ''}</div>
        </div>
      `);

      if (s.explosion && s.explosion.innerDamage > 0) {
        const ex = s.explosion;
        stepsHtml.push(`
          <div class="step-block">
            <h3>步驟 2：爆炸傷害（內圈直擊）</h3>
            <div>爆炸 AP${ex.ap}｜對部位 ${penBadge(ex.partPen)}（部位爆炸抗性 ${Math.round(ex.partExdr * 100)}%）</div>
            <div class="formula">對部位爆炸傷 = floor(${ex.innerDamage} × ${ex.partPen.mult} × ${(1 - ex.partExdr).toFixed(2)}) = <strong>${ex.partDamage}</strong></div>
            <div>對本體 ${penBadge(ex.mainPen)}（本體 AV${enemy.main_av}，爆炸抗性 ${Math.round(ex.mainExdr * 100)}%，單次爆炸僅計一次本體傷害）</div>
            <div class="formula">對本體爆炸傷 = floor(${ex.innerDamage} × ${ex.mainPen.mult} × ${(1 - ex.mainExdr).toFixed(2)}) = <strong>${ex.mainDamage}</strong></div>
          </div>
        `);
      }

      if (s.explosionArc) {
        const ea = s.explosionArc;
        stepsHtml.push(`
          <div class="step-block">
            <h3>步驟 2b：爆炸釋放電弧（預計命中 ${ea.hits} / ${ea.maxHits} 次） ${penBadge(ea.pen)}</h3>
            <div class="formula">單次電弧 (AP${ea.ap}) = floor((${weapon.explosion_arc.standard_damage}×${(1 - part.durability).toFixed(2)} + ${weapon.explosion_arc.durable_damage}×${part.durability.toFixed(2)}) × ${ea.pen.mult}) = ${ea.perHitDamage}｜合計 = <strong>${ea.partDamage}</strong></div>
          </div>
        `);
      }

      if (s.shrapnel) {
        const sh = s.shrapnel;
        if (sh.isExplosiveSubmunition && weapon.shrapnel.explosion) {
          const se = weapon.shrapnel.explosion;
          const mainNote = sh.mainAffectedDamage > 0
            ? `｜部位免爆轉傷本體 (AV${enemy.main_av}) = <strong>${sh.mainAffectedDamage}</strong>`
            : '';
          stepsHtml.push(`
            <div class="step-block">
              <h3>步驟 3：子母彈爆破傷害（預估重疊命中 ${sh.hits} / ${sh.countMax} 顆，r=${se.inner_radius_m}/${se.outer_radius_m}m） ${penBadge(sh.pen)}</h3>
              <div class="formula">單顆子母彈對部位 = floor((${se.inner_damage}×${(1 - part.durability).toFixed(2)} + ${se.inner_durable}×${part.durability.toFixed(2)}) × ${sh.pen.mult} × (1 - ${part.exdr})) = ${sh.perPieceDamage}｜部位合計 = <strong>${sh.partDamage}</strong>${mainNote}</div>
            </div>
          `);
        } else {
          stepsHtml.push(`
            <div class="step-block">
              <h3>步驟 3：破片傷害（預估命中 ${sh.hits} / ${sh.countMax} 片） ${penBadge(sh.pen)}</h3>
              <div class="formula">單片傷害 = floor((${weapon.shrapnel.standard_damage}×${(1 - part.durability).toFixed(2)} + ${weapon.shrapnel.durable_damage}×${part.durability.toFixed(2)}) × ${sh.pen.mult}) = ${sh.perPieceDamage}｜合計 = <strong>${sh.partDamage}</strong></div>
            </div>
          `);
        }
      }

      if (s.dot) {
        stepsHtml.push(`
          <div class="step-block">
            <h3>持續狀態 DoT：${s.dot.label} ${penBadge(s.dot.mainPen)}</h3>
            <div class="formula">對本體 (AV${enemy.main_av}) 有效 DoT = <strong>${s.dot.effectiveDps.toFixed(1)} DPS</strong>${res.dotDamageTotal > 0 ? `｜本次擊殺期間累計造成約 <strong>${res.dotDamageTotal}</strong> 點本體傷害` : ''}</div>
          </div>
        `);
      }

      const partHpSummary = part.demo_only
        ? '純爆破目標（無血量條）'
        : (part.fatal && part.fatal_count > 1
          ? `單側 ${effPartHp} HP × ${part.fatal_count} 個（各側獨立計算，不跨肢溢出）`
          : `部位有效血量 ${effPartHp} HP`);
      stepsHtml.push(`
        <div class="step-block">
          <h3>總結：單次結算與擊殺模擬</h3>
          <div class="formula">單次對部位總傷 = <strong>${s.totalPartDamagePerShot}</strong>（${partHpSummary}）｜單次對本體總傷 = <strong>${s.totalMainDamagePerShot.toFixed(1)}</strong>（本體 ${enemy.main_hp} HP）</div>
          <div>結論：<strong>${reasonText}</strong>${res.shotsToKill ? `，共需 <strong>${formatBtkShort(res)}</strong>。` : '。'}</div>
        </div>
      `);
    }
    document.getElementById('m1-steps').innerHTML = stepsHtml.join('');

    // Distance profile table
    const profile = useTwoStage
      ? HD2Calc.simulateTwoStageDistanceProfile(weapon, enemy, part, chain.innerPart, opts, [0, 25, 50, 100, 150, 200])
      : HD2Calc.simulateDistanceProfile(weapon, enemy, part, opts, [0, 25, 50, 100, 150, 200]);
    const tbody = document.querySelector('#m1-dist-table tbody');
    tbody.innerHTML = profile.map(row => `
      <tr>
        <td><strong>${row.distance} m</strong></td>
        <td>${row.outOfRange ? '<span class="cell-bad">超射程</span>' : (row.velocityRatio * 100).toFixed(1) + '%'}</td>
        <td>${row.outOfRange ? '—' : row.partDamage}</td>
        <td>${row.shotsToKill ? (useTwoStage && !row.isContinuous ? `${row.shotsToKill} 發 (${row.shotsA}+${row.shotsB})` : formatBtkShort(row)) : '<span class="cell-bad">無法擊殺</span>'}</td>
        <td>${row.ttkWithReload !== null ? row.ttkWithReload.toFixed(2) + ' s' : '—'}</td>
        <td>${formatResupplyShort(row)}</td>
      </tr>
    `).join('');

    renderM1AllPartsTable(weapon, enemy, opts);
  }

  function renderM1AllPartsTable(weapon, enemy, opts) {
    const tbody = document.querySelector('#m1-allparts-table tbody');
    const ctxEl = document.getElementById('m1-allparts-context');
    if (!tbody) return;
    if (ctxEl) {
      ctxEl.textContent = `${weapon.name_zh} vs ${enemy.variant_zh} @ ${opts.distance}m`;
    }

    const coveredMap = getCoveredInnerMap(enemy);
    const rows = enemy.parts.map((p, origIdx) => {
      const chain = getArmorChain(enemy, p);
      const useChain = Boolean(chain && state.m1.twoStage);
      const coveredBy = coveredMap.get(p.id) || null;
      const abstractMain = isAbstractMainPool(enemy, p);
      const isSecondaryRef = Boolean(coveredBy || abstractMain);
      const res = useChain
        ? HD2Calc.simulateTwoStageEngagement(weapon, enemy, p, chain.innerPart, opts)
        : HD2Calc.simulateEngagement(weapon, enemy, p, opts);
      const effHp = HD2Calc.getEffectivePartHp(p, enemy);
      const viable = res.shotsToKill !== null;
      const btkMetric = viable ? (res.isContinuous ? res.continuousSeconds : res.shotsToKill) : Infinity;
      const ttkMetric = (viable && res.ttkWithReload !== null) ? res.ttkWithReload : Infinity;
      return { part: p, origIdx, chain, useChain, coveredBy, abstractMain, isSecondaryRef, res, effHp, viable, btkMetric, ttkMetric };
    });

    // Only directly attackable (exposed) parts compete for "Optimal Weakspot" and green best highlights!
    const exposedViable = rows.filter(r => !r.isSecondaryRef && r.viable);
    const minBtk = exposedViable.length ? Math.min(...exposedViable.map(r => r.btkMetric)) : null;
    const minTtk = exposedViable.length ? Math.min(...exposedViable.map(r => r.ttkMetric)) : null;
    const finiteRes = exposedViable.filter(r => r.res.killsPerResupply !== null && Number.isFinite(r.res.killsPerResupply));
    const maxResupply = finiteRes.length ? Math.max(...finiteRes.map(r => r.res.killsPerResupply)) : null;

    const sortRows = arr => {
      const out = state.m1.allPartsHideUnviable ? arr.filter(r => r.viable) : arr.slice();
      if (state.m1.allPartsSort === 'btk') {
        out.sort((a, b) => (a.btkMetric - b.btkMetric) || (a.ttkMetric - b.ttkMetric) || (a.origIdx - b.origIdx));
      } else if (state.m1.allPartsSort === 'ttk') {
        out.sort((a, b) => (a.ttkMetric - b.ttkMetric) || (a.btkMetric - b.btkMetric) || (a.origIdx - b.origIdx));
      }
      return out;
    };

    const exposedDisplay = sortRows(rows.filter(r => !r.isSecondaryRef));
    const coveredDisplay = sortRows(rows.filter(r => r.isSecondaryRef));

    if (exposedDisplay.length === 0 && coveredDisplay.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; color:var(--muted);">目前武器與距離對所有部位皆無法擊殺（請取消勾選「隱藏無法擊殺」或拉近距離）。</td></tr>`;
      return;
    }

    const renderRow = (r, isCovered) => {
      const p = r.part;
      const isSelected = p.id === state.m1.partId;
      const isBestBtk = !isCovered && r.viable && minBtk !== null && Math.abs(r.btkMetric - minBtk) < 1e-6;
      const isBestTtk = !isCovered && r.viable && minTtk !== null && Math.abs(r.ttkMetric - minTtk) < 1e-6;
      const isBestRes = !isCovered && r.viable && maxResupply !== null && r.res.killsPerResupply !== null && Number.isFinite(r.res.killsPerResupply) && Math.abs(r.res.killsPerResupply - maxResupply) < 1e-6;

      const tags = [];
      if (isSelected) tags.push('<span class="tag-mini tag-active">檢視中</span>');
      if (isBestBtk && isBestTtk) tags.push('<span class="tag-mini tag-optimal">★ 最優弱點</span>');
      else if (isBestBtk) tags.push('<span class="tag-mini tag-optimal">最省彈</span>');
      else if (isBestTtk) tags.push('<span class="tag-mini tag-optimal">最快殺</span>');
      if (r.useChain) tags.push(`<span class="tag-mini tag-chain">破甲→${r.chain.innerPart.name_zh}</span>`);
      if (r.coveredBy) tags.push(`<span class="tag-mini tag-covered">需先擊破：${r.coveredBy.join('／')}</span>`);
      if (r.abstractMain) tags.push('<span class="tag-mini tag-covered">本體總血池（爆炸／DoT 基準，非直接射擊）</span>');
      if (p.fatal && p.fatal_count > 1) tags.push(`<span class="tag-mini">需全破 ${p.fatal_count} 個</span>`);
      if (p.demo_only) tags.push('<span class="tag-mini">純爆破目標</span>');

      const penHtml = r.useChain
        ? `${penBadge(r.res.shotA.direct.pen)} → ${penBadge(r.res.shotB.direct.pen)}`
        : penBadge(r.res.shot.direct.pen);

      const actionWord = weapon.projectile.damage_type === 'Spray' ? '噴射' : '照射';
      let btkHtml = '<span class="cell-bad">無法擊殺</span>';
      if (r.viable) {
        if (r.useChain && !r.res.killedDuringStageA) {
          btkHtml = r.res.isContinuous
            ? `${actionWord} ${r.res.continuousSeconds.toFixed(1)} 秒 (${r.res.stageASeconds.toFixed(1)}+${r.res.stageBSeconds.toFixed(1)}s)`
            : `${r.res.shotsToKill} 發 (${r.res.shotsA}+${r.res.shotsB})`;
        } else if (r.res.isContinuous) {
          btkHtml = `${actionWord} ${r.res.continuousSeconds.toFixed(1)} 秒`;
        } else {
          btkHtml = `${r.res.shotsToKill} 發`;
        }
      }

      const ttkHtml = r.viable && r.res.ttkWithReload !== null
        ? `${r.res.ttkWithReload.toFixed(2)} s${r.res.reloadsNeeded > 0 ? ` <span style="color:var(--muted);font-size:0.78rem;">(換${r.res.reloadsNeeded})</span>` : ''}`
        : '—';

      const finalPart = (r.useChain && !r.res.killedDuringStageA && r.res.failedAtStage !== 'A') ? r.chain.innerPart : p;
      let killTag = '<span class="cell-bad">無法擊殺</span>';
      if (r.viable) {
        if (r.res.bleedoutTimeS > 0) {
          killTag = `<span class="badge badge-warn">流血 ${r.res.bleedoutTimeS.toFixed(1)}s</span>`;
        } else if (r.useChain && !r.res.killedDuringStageA) {
          killTag = '<span class="badge badge-good">破甲收頭</span>';
        } else if (r.res.killReason === 'main_hp' && !finalPart.is_main_pool) {
          killTag = '<span class="badge badge-good">清空本體</span>';
        } else if (r.res.killReason === 'part_fatal_multi') {
          killTag = `<span class="badge badge-good">全破 ${p.fatal_count} 個擊殺</span>`;
        } else {
          killTag = '<span class="badge badge-good">直接擊殺</span>';
        }
      } else {
        const failMap = {
          ricochet: '跳彈／不穿甲',
          out_of_range: '超出射程',
          non_fatal_cap: '非致命傳導上限',
          stage_a_failed: '無法破甲',
          demo_only: '需手榴彈／高Demo'
        };
        killTag = `<span class="cell-bad">${failMap[r.res.killReason] || '無法擊殺'}</span>`;
      }

      const rowCls = [isSelected ? 'row-active' : '', isCovered ? 'row-covered' : '', !r.viable ? 'row-unviable' : ''].filter(Boolean).join(' ');
      const hasConst = !p.is_main_pool && p.bleed_hp > 0 && p.bleed_rate === 0;
      const hpStr = p.demo_only
        ? '純爆破'
        : (p.fatal && p.fatal_count > 1
          ? `${p.hp}×${p.fatal_count} HP`
          : (hasConst ? `${r.effHp} HP (${p.hp}+${p.bleed_hp})` : `${p.hp} HP`));

      const dispTitle = r.abstractMain ? '本體總血池' : p.name_zh;
      return `
        <tr class="${rowCls}" data-part-id="${p.id}" title="點擊切換至「${dispTitle}」查看紅標圖與算式">
          <td>
            <strong>${dispTitle}</strong>
            ${tags.length ? `<div class="part-meta-tags">${tags.join('')}</div>` : ''}
          </td>
          <td>AV${p.av}｜${hpStr}｜${Math.round(p.durability * 100)}%</td>
          <td>${penHtml}</td>
          <td class="${isBestBtk ? 'cell-best' : ''}">${btkHtml}</td>
          <td class="${isBestTtk ? 'cell-best' : ''}">${ttkHtml}</td>
          <td class="${isBestRes ? 'cell-best' : ''}">${formatResupplyShort(r.res)}</td>
          <td>${killTag}</td>
        </tr>
      `;
    };

    const htmlParts = [];
    if (exposedDisplay.length > 0) {
      htmlParts.push(exposedDisplay.map(r => renderRow(r, false)).join(''));
    } else {
      htmlParts.push(`<tr><td colspan="7" style="text-align:center; color:var(--muted);">可直接命中之部位均無法擊殺。</td></tr>`);
    }

    if (coveredDisplay.length > 0) {
      htmlParts.push(`
        <tr class="section-divider-row">
          <td colspan="7">🔒 需先破甲才露出之內層部位 ／ 抽象本體總血池（僅供破甲後補槍或爆炸／DoT 結算參考，不參與上方最優弱點排名）</td>
        </tr>
      `);
      htmlParts.push(coveredDisplay.map(r => renderRow(r, true)).join(''));
    }

    tbody.innerHTML = htmlParts.join('');

    tbody.querySelectorAll('tr[data-part-id]').forEach(tr => {
      tr.addEventListener('click', () => {
        const nextPartId = tr.dataset.partId;
        if (!nextPartId || nextPartId === state.m1.partId) return;
        state.m1.partId = nextPartId;
        const partSel = document.getElementById('m1-part');
        if (partSel) partSel.value = nextPartId;
        renderMode1();
      });
    });
  }

  // ==================== MODE 2 ====================
  function buildWeaponOptgroupsHtml(selectedId) {
    return WEAPONS_DATA.categories.map(cat => {
      const items = WEAPONS_DATA.weapons.filter(w => w.category === cat.id);
      if (items.length === 0) return '';
      return `<optgroup label="${cat.name_zh}">${items.map(w =>
        `<option value="${w.id}" ${w.id === selectedId ? 'selected' : ''}>${w.name_zh}</option>`
      ).join('')}</optgroup>`;
    }).join('');
  }

  function renderM2Slots() {
    const wrap = document.getElementById('m2-weapon-slots');
    wrap.innerHTML = state.m2.weaponIds.map((wid, idx) => {
      const w = getWeaponById(wid);
      const imgHtml = w && w.image_url
        ? `<img class="slot-thumb img-loading" src="${w.image_url}" alt="${w.name_zh}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.style.display='none'" />`
        : '';
      return `
        <div class="slot-card">
          <div class="slot-header">
            <span>武器 #${idx + 1}</span>
            ${state.m2.weaponIds.length > 2 ? `<button class="btn-remove" data-remove-idx="${idx}">移除</button>` : ''}
          </div>
          ${imgHtml}
          <select data-slot-idx="${idx}">${buildWeaponOptgroupsHtml(w ? w.id : '')}</select>
        </div>
      `;
    }).join('');

    wrap.querySelectorAll('select[data-slot-idx]').forEach(sel => {
      sel.addEventListener('change', e => {
        const idx = Number(e.target.dataset.slotIdx);
        state.m2.weaponIds[idx] = e.target.value;
        renderM2Slots();
        renderMode2Table();
      });
    });

    wrap.querySelectorAll('button[data-remove-idx]').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = Number(e.target.dataset.removeIdx);
        if (state.m2.weaponIds.length > 2) {
          state.m2.weaponIds.splice(idx, 1);
          renderM2Slots();
          renderMode2Table();
        }
      });
    });

    document.getElementById('m2-add-weapon').disabled = state.m2.weaponIds.length >= 4;
  }

  function renderMode2Table() {
    const enemy = getEnemyById(state.m2.enemyId);
    if (!enemy) return;
    const part = getPartById(enemy, state.m2.partId);

    const chain = getArmorChain(enemy, part);
    const useTwoStage = Boolean(chain && state.m2.twoStage);
    const m2TsWrap = document.getElementById('m2-twostage-wrap');
    if (m2TsWrap) {
      m2TsWrap.classList.toggle('hidden', !chain);
      if (chain) {
        document.getElementById('m2-twostage').checked = state.m2.twoStage;
        document.getElementById('m2-twostage-label').textContent = `破甲連打（→ ${chain.innerPart.name_zh}）`;
      }
    }

    renderAnatomyVisual('m2-target-visual', enemy, part, useTwoStage ? chain.innerPart : null);

    const effHpM2 = HD2Calc.getEffectivePartHp(part, enemy);
    const effInnerM2 = useTwoStage ? HD2Calc.getEffectivePartHp(chain.innerPart, enemy) : 0;
    document.getElementById('m2-part-brief').innerHTML = useTwoStage
      ? `兩階段目標：<strong>${enemy.variant_zh} — ${part.name_zh}</strong>（AV${part.av}｜有效 ${effHpM2}HP）→ <strong>${chain.innerPart.name_zh}</strong>（AV${chain.innerPart.av}｜有效 ${effInnerM2}HP）`
      : `目標：<strong>${enemy.variant_zh} — ${part.name_zh}</strong>（有效 ${effHpM2} HP｜AV${part.av}｜耐久 ${Math.round(part.durability * 100)}%｜爆炸抗性 ${Math.round(part.exdr * 100)}%）`;

    const hasTeamReloadWeapon = state.m2.weaponIds.some(wid => {
      const w = getWeaponById(wid);
      return Boolean(w && w.assisted_reload_time_s);
    });
    const m2TrWrap = document.getElementById('m2-teamreload-wrap');
    if (m2TrWrap) {
      m2TrWrap.classList.toggle('hidden', !hasTeamReloadWeapon);
    }

    const results = state.m2.weaponIds.map(wid => {
      const w = getWeaponById(wid);
      const opts2 = {
        distance: state.m2.distance,
        superiorPacking: state.m2.superiorPacking,
        teamReload: state.m2.teamReload
      };
      const res = useTwoStage
        ? HD2Calc.simulateTwoStageEngagement(w, enemy, part, chain.innerPart, opts2)
        : HD2Calc.simulateEngagement(w, enemy, part, opts2);
      return { weapon: w, res };
    });

    const valid = results.filter(r => r.res.shotsToKill !== null);
    const discreteValid = valid.filter(r => !r.res.isContinuous);
    const minBtk = discreteValid.length ? Math.min(...discreteValid.map(r => r.res.shotsToKill)) : null;
    const minTtk = valid.length ? Math.min(...valid.map(r => r.res.ttkWithReload)) : null;
    const maxPartDmg = Math.max(...results.map(r => r.res.shot.totalPartDamagePerShot));
    const maxStageBDmg = useTwoStage ? Math.max(...results.map(r => r.res.shotB.totalPartDamagePerShot)) : 0;

    const finiteMag = valid.filter(r => Number.isFinite(r.res.killsPerMag));
    const maxMagKills = finiteMag.length ? Math.max(...finiteMag.map(r => r.res.killsPerMag)) : null;
    const finiteRes = valid.filter(r => r.res.killsPerResupply !== null && Number.isFinite(r.res.killsPerResupply));
    const maxResupplyKills = finiteRes.length ? Math.max(...finiteRes.map(r => r.res.killsPerResupply)) : null;

    const thead = document.querySelector('#m2-compare-table thead');
    const tbody = document.querySelector('#m2-compare-table tbody');

    thead.innerHTML = `<tr><th>比較指標</th>${results.map(r => `
      <th>
        <div class="th-weapon">
          ${r.weapon.image_url ? `<img class="th-thumb img-loading" src="${r.weapon.image_url}" alt="${r.weapon.name_zh}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.style.display='none'" />` : ''}
          <span>${r.weapon.name_zh}</span>
        </div>
      </th>
    `).join('')}</tr>`;

    const rows = useTwoStage ? [
      {
        label: `階段 A 破甲（${part.name_zh}）`,
        cells: results.map(r => {
          const v = r.res.shotA.totalPartDamagePerShot;
          const best = v > 0 && v === maxPartDmg;
          const cnt = r.res.outerBroken ? (r.res.isContinuous ? `${r.res.stageASeconds.toFixed(1)}s` : `${r.res.shotsA} 發`) : '無法破甲';
          return `<td class="${best ? 'cell-best' : (v === 0 ? 'cell-bad' : '')}">${penBadge(r.res.shotA.direct.pen)} ${v} 傷｜<strong>${cnt}</strong></td>`;
        })
      },
      {
        label: `階段 B 打肉（${chain.innerPart.name_zh}）`,
        cells: results.map(r => {
          const v = r.res.shotB.totalPartDamagePerShot;
          const best = v > 0 && v === maxStageBDmg;
          const cnt = r.res.killedDuringStageA ? '階段 A 已擊殺' : (r.res.shotsToKill ? (r.res.isContinuous ? `${r.res.stageBSeconds.toFixed(1)}s` : `${r.res.shotsB} 發`) : '—');
          return `<td class="${best ? 'cell-best' : ''}">${penBadge(r.res.shotB.direct.pen)} ${v} 傷｜<strong>${cnt}</strong></td>`;
        })
      },
      {
        label: '兩階段總發數（破甲 + 打肉）',
        cells: results.map(r => {
          if (!r.res.shotsToKill) return `<td class="cell-bad">無法擊殺</td>`;
          const isBest = !r.res.isContinuous && r.res.shotsToKill === minBtk;
          const txt = r.res.isContinuous
            ? `${r.res.continuousSeconds.toFixed(1)} 秒 (${r.res.stageASeconds.toFixed(1)}+${r.res.stageBSeconds.toFixed(1)}s)`
            : `${r.res.shotsToKill} 發 (${r.res.shotsA} + ${r.res.shotsB})`;
          return `<td class="${isBest ? 'cell-best' : ''}">${txt}</td>`;
        })
      },
      {
        label: '兩階段總 TTK (含換彈)',
        cells: results.map(r => {
          const v = r.res.ttkWithReload;
          if (v === null) return `<td class="cell-bad">—</td>`;
          return `<td class="${v === minTtk ? 'cell-best' : ''}">${v.toFixed(2)} 秒${r.res.reloadsNeeded > 0 ? ` (換彈 ${r.res.reloadsNeeded} 次)` : ''}</td>`;
        })
      },
      {
        label: '擊破結果／流血',
        cells: results.map(r => {
          const fp = (!r.res.killedDuringStageA && r.res.failedAtStage !== 'A') ? chain.innerPart : part;
          return `<td>${HD2Calc.formatKillReasonZh(r.res, fp)}</td>`;
        })
      },
      {
        label: '單彈匣可擊殺數',
        cells: results.map(r => {
          if (!r.res.shotsToKill) return `<td>—</td>`;
          if (r.res.ammoModel === 'infinite') return `<td class="cell-best">∞ 無彈匣</td>`;
          const v = r.res.killsPerMag;
          return `<td class="${v === maxMagKills ? 'cell-best' : ''}">${v.toFixed(2)} 隻</td>`;
        })
      },
      {
        label: '單補給包彈藥效率',
        cells: results.map(r => {
          if (!r.res.shotsToKill) return `<td>—</td>`;
          if (r.res.ammoModel === 'infinite') return `<td class="cell-best">∞ 無限彈藥</td>`;
          if (r.res.ammoModel === 'expendable') return `<td>拋棄式（不可補給）</td>`;
          if (r.res.ammoModel === 'heat') return `<td class="cell-best">∞ 控溫（上限 ${r.res.killsPerResupply.toFixed(1)} 隻）</td>`;
          const v = r.res.killsPerResupply;
          return `<td class="${v === maxResupplyKills ? 'cell-best' : ''}">${v.toFixed(2)} 隻 (補 ${r.res.resupplyRounds} 發)</td>`;
        })
      }
    ] : [
      {
        label: '直擊穿甲狀態',
        cells: results.map(r => `<td>${penBadge(r.res.shot.direct.pen)} (AP${r.weapon.projectile.ap})</td>`)
      },
      {
        label: `單次部位傷害 (${state.m2.distance}m)`,
        cells: results.map(r => {
          const v = r.res.shot.totalPartDamagePerShot;
          const best = v > 0 && v === maxPartDmg;
          return `<td class="${best ? 'cell-best' : (v === 0 ? 'cell-bad' : '')}">${v}${r.res.isContinuous ? ' /0.1s' : ''}</td>`;
        })
      },
      {
        label: '擊殺發數／照射時間',
        cells: results.map(r => {
          if (!r.res.shotsToKill) return `<td class="cell-bad">無法擊殺</td>`;
          const isBest = !r.res.isContinuous && r.res.shotsToKill === minBtk;
          return `<td class="${isBest ? 'cell-best' : ''}">${formatBtkShort(r.res)}</td>`;
        })
      },
      {
        label: '擊殺時間 TTK (含換彈)',
        cells: results.map(r => {
          const v = r.res.ttkWithReload;
          if (v === null) return `<td class="cell-bad">—</td>`;
          return `<td class="${v === minTtk ? 'cell-best' : ''}">${v.toFixed(2)} 秒${r.res.reloadsNeeded > 0 ? ` (換彈 ${r.res.reloadsNeeded} 次)` : ''}</td>`;
        })
      },
      {
        label: '擊破結果／流血',
        cells: results.map(r => `<td>${HD2Calc.formatKillReasonZh(r.res, part)}</td>`)
      },
      {
        label: '單彈匣可擊殺數',
        cells: results.map(r => {
          if (!r.res.shotsToKill) return `<td>—</td>`;
          if (r.res.ammoModel === 'infinite') return `<td class="cell-best">∞ 無彈匣</td>`;
          const v = r.res.killsPerMag;
          return `<td class="${v === maxMagKills ? 'cell-best' : ''}">${v.toFixed(2)} 隻</td>`;
        })
      },
      {
        label: '單補給包彈藥效率',
        cells: results.map(r => {
          if (!r.res.shotsToKill) return `<td>—</td>`;
          if (r.res.ammoModel === 'infinite') return `<td class="cell-best">∞ 無限彈藥</td>`;
          if (r.res.ammoModel === 'expendable') return `<td>拋棄式（不可補給）</td>`;
          if (r.res.ammoModel === 'heat') return `<td class="cell-best">∞ 控溫（上限 ${r.res.killsPerResupply.toFixed(1)} 隻）</td>`;
          const v = r.res.killsPerResupply;
          return `<td class="${v === maxResupplyKills ? 'cell-best' : ''}">${v.toFixed(2)} 隻 (補 ${r.res.resupplyRounds} 發)</td>`;
        })
      }
    ];

    tbody.innerHTML = rows.map(row => `<tr><td><strong>${row.label}</strong></td>${row.cells.join('')}</tr>`).join('');
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    document.getElementById('m1-weapon-cat').addEventListener('change', e => {
      state.m1.category = e.target.value;
      populateM1Weapons();
      renderMode1();
    });
    document.getElementById('m1-weapon-search').addEventListener('input', e => {
      state.m1.weaponSearch = e.target.value;
      populateM1Weapons();
      renderMode1();
    });
    document.getElementById('m1-weapon').addEventListener('change', e => {
      state.m1.weaponId = e.target.value;
      resetWeaponSpecificMods();
      renderMode1();
    });
    document.getElementById('m1-faction').addEventListener('change', e => {
      state.m1.faction = e.target.value;
      state.m1.enemyId = populateEnemies('m1-enemy', state.m1.faction, state.m1.enemySearch, state.m1.enemyId);
      state.m1.partId = populateParts('m1-part', state.m1.enemyId, state.m1.partId);
      renderMode1();
    });
    document.getElementById('m1-enemy-search').addEventListener('input', e => {
      state.m1.enemySearch = e.target.value;
      state.m1.enemyId = populateEnemies('m1-enemy', state.m1.faction, state.m1.enemySearch, state.m1.enemyId);
      state.m1.partId = populateParts('m1-part', state.m1.enemyId, '');
      renderMode1();
    });
    document.getElementById('m1-enemy').addEventListener('change', e => {
      state.m1.enemyId = e.target.value;
      state.m1.partId = populateParts('m1-part', state.m1.enemyId, '');
      renderMode1();
    });
    document.getElementById('m1-part').addEventListener('change', e => {
      state.m1.partId = e.target.value;
      renderMode1();
    });
    document.getElementById('m1-twostage').addEventListener('change', e => {
      state.m1.twoStage = e.target.checked;
      renderMode1();
    });
    document.getElementById('m1-distance').addEventListener('input', e => {
      state.m1.distance = Number(e.target.value);
      document.getElementById('m1-distance-val').textContent = `${state.m1.distance} m`;
      renderMode1();
    });
    document.getElementById('m1-pellets').addEventListener('input', e => {
      state.m1.pelletsHit = Number(e.target.value);
      renderMode1();
    });
    document.getElementById('m1-shrapnel').addEventListener('input', e => {
      state.m1.shrapnelHits = Number(e.target.value);
      renderMode1();
    });
    document.getElementById('m1-exparc').addEventListener('input', e => {
      state.m1.expArcHits = Number(e.target.value);
      renderMode1();
    });
    document.getElementById('m1-include-exp').addEventListener('change', e => {
      state.m1.includeExplosion = e.target.checked;
      renderMode1();
    });
    document.getElementById('m1-include-dot').addEventListener('change', e => {
      state.m1.includeDot = e.target.checked;
      renderMode1();
    });
    document.getElementById('m1-spm').addEventListener('change', e => {
      state.m1.superiorPacking = e.target.checked;
      renderMode1();
    });
    document.getElementById('m1-teamreload').addEventListener('change', e => {
      state.m1.teamReload = e.target.checked;
      renderMode1();
    });
    document.getElementById('m1-allparts-sort').addEventListener('change', e => {
      state.m1.allPartsSort = e.target.value;
      renderMode1();
    });
    document.getElementById('m1-allparts-hide-unviable').addEventListener('change', e => {
      state.m1.allPartsHideUnviable = e.target.checked;
      renderMode1();
    });

    // Mode 2
    document.getElementById('m2-faction').addEventListener('change', e => {
      state.m2.faction = e.target.value;
      state.m2.enemyId = populateEnemies('m2-enemy', state.m2.faction, state.m2.enemySearch, state.m2.enemyId);
      state.m2.partId = populateParts('m2-part', state.m2.enemyId, state.m2.partId);
      renderMode2Table();
    });
    document.getElementById('m2-enemy-search').addEventListener('input', e => {
      state.m2.enemySearch = e.target.value;
      state.m2.enemyId = populateEnemies('m2-enemy', state.m2.faction, state.m2.enemySearch, state.m2.enemyId);
      state.m2.partId = populateParts('m2-part', state.m2.enemyId, '');
      renderMode2Table();
    });
    document.getElementById('m2-enemy').addEventListener('change', e => {
      state.m2.enemyId = e.target.value;
      state.m2.partId = populateParts('m2-part', state.m2.enemyId, '');
      renderMode2Table();
    });
    document.getElementById('m2-part').addEventListener('change', e => {
      state.m2.partId = e.target.value;
      renderMode2Table();
    });
    document.getElementById('m2-twostage').addEventListener('change', e => {
      state.m2.twoStage = e.target.checked;
      renderMode2Table();
    });
    document.getElementById('m2-distance').addEventListener('input', e => {
      state.m2.distance = Number(e.target.value);
      document.getElementById('m2-distance-val').textContent = `${state.m2.distance} m`;
      renderMode2Table();
    });
    document.getElementById('m2-spm').addEventListener('change', e => {
      state.m2.superiorPacking = e.target.checked;
      renderMode2Table();
    });
    document.getElementById('m2-teamreload').addEventListener('change', e => {
      state.m2.teamReload = e.target.checked;
      renderMode2Table();
    });
    document.getElementById('m2-add-weapon').addEventListener('click', () => {
      if (state.m2.weaponIds.length < 4) {
        const unused = WEAPONS_DATA.weapons.find(w => !state.m2.weaponIds.includes(w.id));
        state.m2.weaponIds.push(unused ? unused.id : WEAPONS_DATA.weapons[0].id);
        renderM2Slots();
        renderMode2Table();
      }
    });
  }

  async function bootstrap() {
    const ok = await loadData();
    if (!ok) return;

    document.getElementById('meta-version').textContent = WEAPONS_DATA.game_version || 'Latest';
    document.getElementById('meta-counts').textContent = `${WEAPONS_DATA.weapons.length} 組武器｜${ENEMIES_DATA.enemies.length} 種敵人`;
    initTabs();

    state.m1.weaponId = getWeaponById(state.m1.weaponId).id;
    state.m1.enemyId = getEnemyById(state.m1.enemyId).id;
    state.m2.enemyId = getEnemyById(state.m2.enemyId).id;
    state.m2.weaponIds = state.m2.weaponIds.map(id => getWeaponById(id).id);

    populateM1Categories();
    populateM1Weapons();
    resetWeaponSpecificMods();

    populateFactions('m1-faction', state.m1.faction);
    state.m1.enemyId = populateEnemies('m1-enemy', state.m1.faction, '', state.m1.enemyId);
    state.m1.partId = populateParts('m1-part', state.m1.enemyId, 'head');

    populateFactions('m2-faction', state.m2.faction);
    state.m2.enemyId = populateEnemies('m2-enemy', state.m2.faction, '', state.m2.enemyId);
    state.m2.partId = populateParts('m2-part', state.m2.enemyId, 'head');

    bindEvents();
    renderMode1();
    renderM2Slots();
    renderMode2Table();
  }

  bootstrap();
})();
