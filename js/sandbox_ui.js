/**
 * Helldivers 2 實戰集火／破甲沙盒介面模組（模式 4 v2：多階段混合編排＋存檔分享）
 * 支援 HTTPS fetch 與離線 window.HD2_DATA（data/bundle.js）雙軌載入。
 * 不更動模式 1／2／3 之既有模組與評分邏輯。
 */
(function () {
  'use strict';

  const STORAGE_KEY = 'hd2_sandbox_scenarios_v2';
  const FACTION_SHORT = { terminids: '蟲', automatons: '機', illuminate: '光' };

  const ACTOR_COLORS = [
    { name: 'gold', hex: '#f5c518', soft: 'rgba(245, 197, 24, 0.14)' },
    { name: 'cyan', hex: '#38bdf8', soft: 'rgba(56, 189, 248, 0.14)' },
    { name: 'green', hex: '#34d399', soft: 'rgba(52, 211, 153, 0.14)' },
    { name: 'purple', hex: '#a78bfa', soft: 'rgba(167, 139, 250, 0.14)' },
    { name: 'orange', hex: '#fb923c', soft: 'rgba(251, 146, 60, 0.14)' },
    { name: 'pink', hex: '#f472b6', soft: 'rgba(244, 114, 182, 0.14)' }
  ];

  const PRESETS = {
    charger_solo_relay: {
      title: '① 單人切槍：EAT-17 破衝鋒蟲前腿甲 → AR-23 掃射內層肉',
      superiorPacking: false,
      enemyId: 'charger',
      phases: [
        {
          name: '階段 1：EAT-17 破前腿護甲',
          endCondition: 'part_broken',
          endPartId: 'front_leg_armor_2',
          durationS: 3,
          transitionDelayS: 0,
          actions: [
            {
              label: '切槍起手（破甲）',
              weaponId: 'eat_17_expendable_anti_tank',
              targetPartId: 'front_leg_armor_2',
              distance: 25,
              stopOn: 'break',
              shotLimit: 1,
              followInner: false,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        },
        {
          name: '階段 2：切主武掃射內層腿肉',
          endCondition: 'all_done',
          endPartId: '',
          durationS: 3,
          transitionDelayS: 0.6,
          actions: [
            {
              label: '切主武收頭（打肉）',
              weaponId: 'ar_23_liberator',
              targetPartId: 'leg_flesh_4',
              distance: 25,
              stopOn: 'kill',
              shotLimit: 30,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        }
      ]
    },
    factory_strider_duo: {
      title: '② 雙人合作：破移動工廠頭甲＋同時集火頭內結構',
      superiorPacking: true,
      enemyId: 'factory_strider',
      phases: [
        {
          name: '階段 1：雙人協同破頭甲並集火內結構',
          endCondition: 'all_done',
          endPartId: '',
          durationS: 3,
          transitionDelayS: 0,
          actions: [
            {
              label: '隊友 #1（反坦破頭甲）',
              weaponId: 'gr_8_recoilless_rifle_m1',
              targetPartId: 'head_armor',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 2,
              followInner: true,
              teamReload: true,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #2（等破甲集火頭內）',
              weaponId: 'ac_8_autocannon_m1',
              targetPartId: 'head_body_broken_head_armor',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 10,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        }
      ]
    },
    factory_strider_3phase: {
      title: '③ 三階段小隊：拆背上主砲 → 轟開正面護甲 → 四人全火力集火電路',
      superiorPacking: true,
      enemyId: 'factory_strider',
      phases: [
        {
          name: '階段 1：先拆背上主砲塔',
          endCondition: 'part_broken',
          endPartId: 'cannon_turret',
          durationS: 3,
          transitionDelayS: 0,
          actions: [
            {
              label: '隊友 #1（無後座拆主砲）',
              weaponId: 'gr_8_recoilless_rifle_m1',
              targetPartId: 'cannon_turret',
              distance: 50,
              stopOn: 'break',
              shotLimit: 2,
              followInner: false,
              teamReload: true,
              includeExplosion: true,
              includeDot: true
            }
          ]
        },
        {
          name: '階段 2：雙人轟開正面護甲（露出 AV3 電路）',
          endCondition: 'part_broken',
          endPartId: 'front_armor',
          durationS: 3,
          transitionDelayS: 0.4,
          actions: [
            {
              label: '隊友 #1（無後座轟前甲）',
              weaponId: 'gr_8_recoilless_rifle_m1',
              targetPartId: 'front_armor',
              distance: 50,
              stopOn: 'break',
              shotLimit: 2,
              followInner: false,
              teamReload: true,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #2（EAT 協同破甲）',
              weaponId: 'eat_17_expendable_anti_tank',
              targetPartId: 'front_armor',
              distance: 50,
              stopOn: 'break',
              shotLimit: 1,
              followInner: false,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        },
        {
          name: '階段 3：四人全火力集火露出之正面電路',
          endCondition: 'all_done',
          endPartId: '',
          durationS: 3,
          transitionDelayS: 0.2,
          actions: [
            {
              label: '隊友 #1（機砲集火）',
              weaponId: 'ac_8_autocannon_m1',
              targetPartId: 'circuits_front_broken_front_armor',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 10,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #2（重機槍掃射）',
              weaponId: 'mg_206_heavy_machine_gun',
              targetPartId: 'circuits_front_broken_front_armor',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 40,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #3（反器材連點）',
              weaponId: 'apw_1_anti_materiel_rifle',
              targetPartId: 'circuits_front_broken_front_armor',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 7,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #4（穿甲步槍補刀）',
              weaponId: 'ar_23p_liberator_penetrator',
              targetPartId: 'circuits_front_broken_front_armor',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 30,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        }
      ]
    },
    vox_engine_trio: {
      title: '④ 三人同時集火：躁轟引擎雙主砲＋背散熱口',
      superiorPacking: true,
      enemyId: 'vox_engine',
      phases: [
        {
          name: '階段 1：三人同時集火',
          endCondition: 'all_done',
          endPartId: '',
          durationS: 3,
          transitionDelayS: 0,
          actions: [
            {
              label: '隊友 #1（無後座轟雙砲）',
              weaponId: 'gr_8_recoilless_rifle_m1',
              targetPartId: 'cannons_2_macro_culverins',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 4,
              followInner: true,
              teamReload: true,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #2（機砲協裝拆雙砲）',
              weaponId: 'ac_8_autocannon_m1',
              targetPartId: 'cannons_2_macro_culverins',
              distance: 50,
              stopOn: 'kill',
              shotLimit: 20,
              followInner: true,
              teamReload: true,
              includeExplosion: true,
              includeDot: true
            },
            {
              label: '隊友 #3（重機槍掃散熱口）',
              weaponId: 'mg_206_heavy_machine_gun',
              targetPartId: 'vents_6',
              distance: 35,
              stopOn: 'kill',
              shotLimit: 60,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        }
      ]
    }
  };

  let WEAPONS_DATA = null;
  let ENEMIES_DATA = null;
  let ARMOR_CHAINS = null;
  let WEAPONS_BY_ID = Object.create(null);

  const state = {
    superiorPacking: false,
    faction: 'all',
    enemySearch: '',
    enemyId: 'charger',
    timelineShowAll: false,
    activePreset: 'charger_solo_relay',
    phases: []
  };

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg, isWarn) {
    const el = document.getElementById('m4-save-toast');
    if (!el) return;
    el.textContent = msg;
    el.style.color = isWarn ? '#fbbf24' : '#34d399';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.textContent = ''; }, 3200);
  }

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
        return false;
      }
    }
    WEAPONS_BY_ID = Object.create(null);
    (WEAPONS_DATA.weapons || []).forEach(w => {
      WEAPONS_BY_ID[w.id] = w;
    });
    return true;
  }

  function getEnemyById(id) {
    return (ENEMIES_DATA.enemies || []).find(e => e.id === id) || ENEMIES_DATA.enemies[0];
  }

  function getWeaponById(id) {
    return WEAPONS_BY_ID[id] || WEAPONS_DATA.weapons[0];
  }

  function getDefaultExposedPartId(enemy) {
    const chains = HD2Sandbox.getArmorChainsForEnemy(enemy, ARMOR_CHAINS);
    const unique = HD2Sandbox.getUniqueParts(enemy).list;
    const exposed = unique.find(p => !p.is_main_pool && !p.demo_only && !chains.lockedByMap[p.id]);
    return exposed ? exposed.id : (unique[0] ? unique[0].id : 'main');
  }

  function cloneAction(act, fallbackPartId) {
    return {
      label: act.label || '攻擊動作',
      weaponId: getWeaponById(act.weaponId).id,
      targetPartId: act.targetPartId || fallbackPartId,
      distance: Math.max(0, Number(act.distance ?? 25)),
      stopOn: (act.stopOn === 'break' || act.stopOn === 'shots') ? act.stopOn : 'kill',
      shotLimit: Math.max(1, Math.floor(Number(act.shotLimit) || 10)),
      followInner: act.followInner !== false,
      teamReload: Boolean(act.teamReload),
      includeExplosion: act.includeExplosion !== false,
      includeDot: act.includeDot !== false
    };
  }

  function clonePhase(ph, idx, fallbackPartId) {
    const actions = Array.isArray(ph.actions) && ph.actions.length > 0
      ? ph.actions.map(a => cloneAction(a, fallbackPartId))
      : [cloneAction({ label: '隊友 #1', weaponId: 'ar_23_liberator', targetPartId: fallbackPartId }, fallbackPartId)];
    return {
      name: (ph.name && ph.name.trim()) ? ph.name.trim() : `階段 ${idx + 1}`,
      endCondition: ['all_done', 'part_broken', 'any_armor_unlock', 'duration'].includes(ph.endCondition) ? ph.endCondition : 'all_done',
      endPartId: ph.endPartId || fallbackPartId,
      durationS: Math.max(0.1, Number(ph.durationS ?? 3)),
      transitionDelayS: idx === 0 ? 0 : Math.max(0, Number(ph.transitionDelayS ?? 0.5)),
      actions
    };
  }

  function applyScenarioPayload(payload, presetKey) {
    if (!payload) return;
    state.activePreset = presetKey || null;
    state.superiorPacking = Boolean(payload.superiorPacking);
    state.faction = 'all';
    state.enemySearch = '';
    const enemy = getEnemyById(payload.enemyId);
    state.enemyId = enemy.id;
    const defPart = getDefaultExposedPartId(enemy);

    const rawPhases = Array.isArray(payload.phases) && payload.phases.length > 0
      ? payload.phases
      : [{ name: '階段 1', endCondition: 'all_done', transitionDelayS: 0, actions: payload.actions || [] }];
    state.phases = rawPhases.map((ph, i) => clonePhase(ph, i, defPart));

    const facSel = document.getElementById('m4-faction');
    const searchEl = document.getElementById('m4-enemy-search');
    const spmEl = document.getElementById('m4-spm');
    if (facSel) facSel.value = state.faction;
    if (searchEl) searchEl.value = '';
    if (spmEl) spmEl.checked = state.superiorPacking;

    populateEnemies();
    updatePresetButtons();
    renderEnemyPreview();
    renderPhases();
    runAndRenderResults();
  }

  function applyPreset(presetKey) {
    const p = PRESETS[presetKey];
    if (!p) return;
    applyScenarioPayload(p, presetKey);
  }

  function updatePresetButtons() {
    document.querySelectorAll('#m4-presets [data-preset]').forEach(btn => {
      btn.classList.toggle('active-preset', btn.dataset.preset === state.activePreset);
    });
  }

  function populateFactions() {
    const sel = document.getElementById('m4-faction');
    if (!sel) return;
    sel.innerHTML = `<option value="all">全部陣營 (${ENEMIES_DATA.enemies.length})</option>` +
      ENEMIES_DATA.factions.map(f => {
        const cnt = ENEMIES_DATA.enemies.filter(e => e.faction === f.id).length;
        return `<option value="${f.id}">${escapeHtml(f.name_zh)} (${cnt})</option>`;
      }).join('');
    sel.value = state.faction;
  }

  function populateEnemies() {
    const sel = document.getElementById('m4-enemy');
    if (!sel) return;
    const q = (state.enemySearch || '').trim().toLowerCase();
    let list = state.faction === 'all'
      ? ENEMIES_DATA.enemies
      : ENEMIES_DATA.enemies.filter(e => e.faction === state.faction);
    if (q) {
      list = list.filter(e =>
        e.variant_zh.toLowerCase().includes(q) ||
        e.name_en.toLowerCase().includes(q)
      );
    }
    if (list.length === 0) {
      sel.innerHTML = `<option value="">（查無符合敵人）</option>`;
      return;
    }
    sel.innerHTML = list.map(e =>
      `<option value="${e.id}">${escapeHtml(e.variant_zh)} (${escapeHtml(e.name_en)})</option>`
    ).join('');
    if (!list.some(e => e.id === state.enemyId)) {
      state.enemyId = list[0].id;
      const enemy = getEnemyById(state.enemyId);
      const defPart = getDefaultExposedPartId(enemy);
      state.phases.forEach(ph => {
        ph.endPartId = defPart;
        ph.actions.forEach(a => { a.targetPartId = defPart; });
      });
    }
    sel.value = state.enemyId;
  }

  function renderEnemyPreview() {
    const el = document.getElementById('m4-enemy-preview');
    if (!el) return;
    const enemy = getEnemyById(state.enemyId);
    if (!enemy) {
      el.innerHTML = '';
      return;
    }
    const chains = HD2Sandbox.getArmorChainsForEnemy(enemy, ARMOR_CHAINS);
    const uniqueParts = HD2Sandbox.getUniqueParts(enemy).list;
    const mainMaxHp = HD2Sandbox.getMainMaxHp(enemy);
    const hasMainConst = enemy.main_bleed_hp > 0 && enemy.main_bleed_rate === 0;
    const hasMainBleedout = enemy.main_bleed_hp > 0 && enemy.main_bleed_rate > 0;

    const keyParts = uniqueParts.filter(p =>
      !p.is_main_pool && (p.fatal || chains.chainInfoMap[p.id] || (p.fatal_count && p.fatal_count > 1))
    ).slice(0, 6);

    const badgesHtml = keyParts.map(p => {
      const effHp = HD2Calc.getEffectivePartHp(p, enemy);
      const flags = [];
      if (p.fatal && p.fatal_count > 1) flags.push(`全破×${p.fatal_count}`);
      else if (p.fatal) flags.push('致死');
      if (chains.chainInfoMap[p.id]) flags.push('可破甲');
      if (chains.lockedByMap[p.id]) flags.push('🔒內層');
      if (p.dmg_cap_main) flags.push('傳導上限');
      return `
        <span class="m4-part-chip">
          <strong>${escapeHtml(p.name_zh)}</strong>
          <span>AV${p.av}｜${p.demo_only ? '純爆破' : `${effHp} HP`}${flags.length ? '｜' + flags.join('・') : ''}</span>
        </span>
      `;
    }).join('');

    const imgHtml = enemy.image_url
      ? `<div class="m4-enemy-thumb"><img class="img-loading" src="${escapeHtml(enemy.image_url)}" alt="${escapeHtml(enemy.variant_zh)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.parentElement.style.display='none'" /></div>`
      : '';

    el.innerHTML = `
      ${imgHtml}
      <div class="m4-enemy-meta">
        <div class="m4-enemy-title">
          <strong>${escapeHtml(enemy.variant_zh)}</strong>
          <span class="m4-enemy-en">${escapeHtml(enemy.name_en)}</span>
        </div>
        <div class="m4-enemy-stats">
          <span>本體有效 HP：<strong>${mainMaxHp}</strong>${hasMainConst ? `（${enemy.main_hp}+無衰減體質 ${enemy.main_bleed_hp}）` : ''}</span>
          <span>本體裝甲：<strong>AV${enemy.main_av}</strong></span>
          <span>耐久：<strong>${Math.round(enemy.main_durability * 100)}%</strong></span>
          <span>爆抗：<strong>${Math.round(enemy.main_exdr * 100)}%</strong></span>
          ${hasMainBleedout ? `<span class="m4-bleed-note">歸零流血 ${enemy.main_bleed_hp}/${enemy.main_bleed_rate}/s（${(enemy.main_bleed_hp / enemy.main_bleed_rate).toFixed(1)}s）</span>` : ''}
        </div>
        ${badgesHtml ? `<div class="m4-part-chip-row">${badgesHtml}</div>` : ''}
      </div>
    `;
  }

  function buildWeaponOptionsHtml(selectedId) {
    return (WEAPONS_DATA.categories || []).map(cat => {
      const items = WEAPONS_DATA.weapons.filter(w => w.category === cat.id);
      if (items.length === 0) return '';
      return `<optgroup label="${escapeHtml(cat.name_zh)}">${items.map(w =>
        `<option value="${w.id}" ${w.id === selectedId ? 'selected' : ''}>${escapeHtml(w.name_zh)} (AP${w.projectile.ap})</option>`
      ).join('')}</optgroup>`;
    }).join('');
  }

  function buildPartOptionsHtml(enemy, selectedPartId, nonMainOnly) {
    const chains = HD2Sandbox.getArmorChainsForEnemy(enemy, ARMOR_CHAINS);
    const unique = HD2Sandbox.getUniqueParts(enemy).list;

    const fmt = p => {
      const effHp = HD2Calc.getEffectivePartHp(p, enemy);
      const tags = [];
      const chainCfg = chains.chainInfoMap[p.id];
      const lockedBy = chains.lockedByMap[p.id];
      if (chainCfg) {
        const inner = unique.find(u => u.id === chainCfg.nextPartId);
        tags.push(`→${inner ? inner.name_zh : chainCfg.nextPartId}`);
      }
      if (lockedBy) {
        const blockerNames = lockedBy.map(oid => {
          const op = unique.find(u => u.id === oid);
          return op ? op.name_zh : oid;
        }).join('／');
        tags.push(`🔒需先破${blockerNames}`);
      }
      if (p.fatal && p.fatal_count > 1) tags.push(`全破×${p.fatal_count}`);
      else if (p.fatal && !p.is_main_pool) tags.push('致死');
      if (p.dmg_cap_main) tags.push('有上限');
      if (p.demo_only) tags.push('純爆破');
      const hpStr = p.demo_only
        ? '純爆破'
        : (p.bleed_hp > 0 && p.bleed_rate === 0 && !p.is_main_pool ? `有效 ${effHp}` : `${effHp} HP`);
      const name = p.is_main_pool ? '本體（總血池）' : p.name_zh;
      return `<option value="${p.id}" ${p.id === selectedPartId ? 'selected' : ''}>${escapeHtml(name)}（AV${p.av}｜${hpStr}）${tags.length ? ' [' + escapeHtml(tags.join('・')) + ']' : ''}</option>`;
    };

    const exposed = unique.filter(p => !p.is_main_pool && !chains.lockedByMap[p.id]);
    const lockedOrMain = unique.filter(p => (nonMainOnly ? !p.is_main_pool : true) && (p.is_main_pool || chains.lockedByMap[p.id]));

    let html = '';
    if (exposed.length > 0) {
      html += `<optgroup label="可直接命中部位">${exposed.map(fmt).join('')}</optgroup>`;
    }
    if (lockedOrMain.length > 0) {
      html += `<optgroup label="${nonMainOnly ? '鎖定中內層部位' : '鎖定中內層部位／總血池'}">${lockedOrMain.map(fmt).join('')}</optgroup>`;
    }
    return html;
  }

  function renderPhases() {
    const wrap = document.getElementById('m4-phases-list');
    if (!wrap) return;

    const enemy = getEnemyById(state.enemyId);
    const chains = HD2Sandbox.getArmorChainsForEnemy(enemy, ARMOR_CHAINS);
    let globalActorCounter = 0;

    wrap.innerHTML = state.phases.map((ph, pIdx) => {
      const moveUpBtn = pIdx > 0
        ? `<button type="button" class="m4-mini-btn" data-p-up="${pIdx}" title="將此階段往前移">↑</button>` : '';
      const moveDownBtn = pIdx < state.phases.length - 1
        ? `<button type="button" class="m4-mini-btn" data-p-down="${pIdx}" title="將此階段往後移">↓</button>` : '';
      const dupBtn = `<button type="button" class="m4-mini-btn" data-p-dup="${pIdx}" title="複製此階段">複製</button>`;
      const delBtn = state.phases.length > 1
        ? `<button type="button" class="btn-remove" data-p-del="${pIdx}">刪除階段</button>` : '';

      const delayHtml = pIdx > 0 ? `
        <label class="m4-phase-ctrl">
          <span>接力轉場延遲</span>
          <input type="number" class="m4-num-sm" data-p-field="transitionDelayS" data-p-idx="${pIdx}" min="0" max="15" step="0.1" value="${ph.transitionDelayS}" />
          <span>秒</span>
        </label>
      ` : `<span class="m4-phase-start-pill">起始階段（t = 0.0s）</span>`;

      const condExtraHtml = ph.endCondition === 'part_broken'
        ? `<select class="m4-phase-part-sel" data-p-field="endPartId" data-p-idx="${pIdx}" aria-label="結束條件指定部位">${buildPartOptionsHtml(enemy, ph.endPartId, true)}</select>`
        : (ph.endCondition === 'duration'
          ? `<label class="m4-phase-ctrl"><input type="number" class="m4-num-sm" data-p-field="durationS" data-p-idx="${pIdx}" min="0.1" max="60" step="0.1" value="${ph.durationS}" /><span>秒</span></label>`
          : '');

      const actorsHtml = ph.actions.map((act, aIdx) => {
        const gIdx = globalActorCounter++;
        const color = ACTOR_COLORS[gIdx % ACTOR_COLORS.length];
        const w = getWeaponById(act.weaponId);
        const proj = w.projectile;
        const isCont = proj.damage_type === 'Beam' || proj.damage_type === 'Spray';
        const hasChain = Boolean(chains.chainInfoMap[act.targetPartId]);
        const isLocked = Boolean(chains.lockedByMap[act.targetPartId]);
        const hasAssist = Boolean(w.assisted_reload_time_s);
        const outOfRange = Boolean(proj.max_range_m && act.distance > proj.max_range_m);

        const ammoHint = w.ammo_model === 'infinite'
          ? '無限彈藥'
          : (w.ammo_model === 'expendable'
            ? `拋棄式 ${w.mag_capacity} 發`
            : `${w.mag_capacity}/匣・備 ${w.spare_rounds ?? Math.round((w.spare_mags || 0) * w.mag_capacity)}`);
        const dmgHint = isCont
          ? `${proj.beam_dps || proj.stream_dps} DPS`
          : `${proj.standard_damage}${proj.pellets > 1 ? '×' + proj.pellets : ''}`;

        const thumbHtml = w.image_url
          ? `<img class="m4-actor-thumb img-loading" src="${escapeHtml(w.image_url)}" alt="${escapeHtml(w.name_zh)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onload="this.classList.replace('img-loading','img-loaded')" onerror="this.style.display='none'" />`
          : '';

        const removeActBtn = ph.actions.length > 1
          ? `<button type="button" class="btn-remove" data-a-del="${pIdx}:${aIdx}">移除</button>` : '';

        return `
          <div class="m4-actor-card" style="--actor-color:${color.hex};">
            <div class="m4-actor-head">
              <div class="m4-actor-title-row">
                <span class="m4-actor-badge" style="background:${color.hex};">P${pIdx + 1}-${aIdx + 1}</span>
                <input type="text" class="m4-actor-label-input" data-a-label="${pIdx}:${aIdx}" maxlength="22" value="${escapeHtml(act.label)}" aria-label="動作名稱" />
              </div>
              <div class="m4-actor-ops">${removeActBtn}</div>
            </div>

            <div class="m4-weapon-row">
              ${thumbHtml}
              <div class="m4-weapon-select-wrap">
                <label>使用武器</label>
                <select data-a-field="weaponId" data-a-pos="${pIdx}:${aIdx}">${buildWeaponOptionsHtml(w.id)}</select>
                <div class="m4-mini-spec">AP${proj.ap}｜直擊 ${dmgHint}｜${ammoHint}｜換彈 ${w.reload_time_s}s${w.charge_time_s > 0 ? `｜蓄力 ${w.charge_time_s}s` : ''}</div>
              </div>
            </div>

            <div class="form-row">
              <label>目標部位${isLocked ? ' <span class="m4-inline-lock">🔒 若前階段已破甲則立即開火，否則等解鎖</span>' : ''}</label>
              <select data-a-field="targetPartId" data-a-pos="${pIdx}:${aIdx}">${buildPartOptionsHtml(enemy, act.targetPartId, false)}</select>
            </div>

            <div class="m4-actor-controls-grid">
              <div class="form-row" style="margin-bottom:0;">
                <label>距離：<strong id="m4-dist-val-${pIdx}-${aIdx}">${act.distance} m</strong></label>
                <input type="range" data-a-field="distance" data-a-pos="${pIdx}:${aIdx}" min="0" max="200" step="5" value="${act.distance}" />
                <div id="m4-dist-hint-${pIdx}-${aIdx}" class="m4-range-warn ${outOfRange ? '' : 'hidden'}">${outOfRange ? `⚠ 超出上限 ${proj.max_range_m}m` : ''}</div>
              </div>

              <div class="form-row" style="margin-bottom:0;">
                <label>個人停止條件</label>
                <div class="m4-stop-row">
                  <select data-a-field="stopOn" data-a-pos="${pIdx}:${aIdx}">
                    <option value="kill" ${act.stopOn === 'kill' ? 'selected' : ''}>打到擊殺／彈盡</option>
                    <option value="break" ${act.stopOn === 'break' ? 'selected' : ''}>打到破甲／部位爆</option>
                    <option value="shots" ${act.stopOn === 'shots' ? 'selected' : ''}>指定射擊發數</option>
                  </select>
                  ${act.stopOn === 'shots' ? `<input type="number" class="m4-shot-input" data-a-field="shotLimit" data-a-pos="${pIdx}:${aIdx}" min="1" max="500" value="${act.shotLimit}" title="${isCont ? '連續武器每 1 單位 = 0.1 秒' : '射擊發數'}" />` : ''}
                </div>
                ${act.stopOn === 'shots' && isCont ? `<div class="m4-mini-spec">連續武器：${(act.shotLimit * 0.1).toFixed(1)} 秒（1 跳 = 0.1s）</div>` : ''}
              </div>
            </div>

            <div class="m4-actor-checks">
              ${hasChain ? `
                <label class="checkbox-label m4-check-sm">
                  <input type="checkbox" data-a-field="followInner" data-a-pos="${pIdx}:${aIdx}" ${act.followInner !== false ? 'checked' : ''} />
                  破甲後自動接續內層
                </label>` : ''}
              ${hasAssist ? `
                <label class="checkbox-label m4-check-sm">
                  <input type="checkbox" data-a-field="teamReload" data-a-pos="${pIdx}:${aIdx}" ${act.teamReload ? 'checked' : ''} />
                  隊友協助裝填（${w.reload_time_s}s → ${w.assisted_reload_time_s}s）
                </label>` : ''}
              ${(w.explosion || w.explosion_arc) ? `
                <label class="checkbox-label m4-check-sm">
                  <input type="checkbox" data-a-field="includeExplosion" data-a-pos="${pIdx}:${aIdx}" ${act.includeExplosion !== false ? 'checked' : ''} />
                  計入爆炸
                </label>` : ''}
              ${w.dot ? `
                <label class="checkbox-label m4-check-sm">
                  <input type="checkbox" data-a-field="includeDot" data-a-pos="${pIdx}:${aIdx}" ${act.includeDot !== false ? 'checked' : ''} />
                  計入 DoT（${escapeHtml(w.dot.type === 'Gas' ? '毒氣' : '燃燒')}）
                </label>` : ''}
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="m4-phase-card" data-phase-idx="${pIdx}">
          <div class="m4-phase-head">
            <div class="m4-phase-title-row">
              <span class="m4-phase-pill">Phase ${pIdx + 1}</span>
              <input type="text" class="m4-phase-name-input" data-p-name="${pIdx}" maxlength="32" value="${escapeHtml(ph.name)}" aria-label="階段名稱" />
              <span class="m4-phase-count-badge">${ph.actions.length} 條同時並行</span>
            </div>
            <div class="m4-actor-ops">
              <button type="button" class="btn-secondary btn-xs" data-p-add-act="${pIdx}">+ 新增同時動作</button>
              ${moveUpBtn}${moveDownBtn}${dupBtn}${delBtn}
            </div>
          </div>
          <div class="m4-phase-rule-bar">
            ${delayHtml}
            <label class="m4-phase-ctrl">
              <span>轉入下階段條件：</span>
              <select class="m4-phase-cond-sel" data-p-field="endCondition" data-p-idx="${pIdx}">
                <option value="all_done" ${ph.endCondition === 'all_done' ? 'selected' : ''}>本階段全部動作完成</option>
                <option value="part_broken" ${ph.endCondition === 'part_broken' ? 'selected' : ''}>指定部位擊破立即轉場</option>
                <option value="any_armor_unlock" ${ph.endCondition === 'any_armor_unlock' ? 'selected' : ''}>任一外甲破甲解鎖即轉場</option>
                <option value="duration" ${ph.endCondition === 'duration' ? 'selected' : ''}>持續指定秒數即轉場</option>
              </select>
            </label>
            ${condExtraHtml}
          </div>
          <div class="m4-actors-grid">${actorsHtml}</div>
        </div>
      `;
    }).join('');

    bindPhaseEvents(wrap);
  }

  function parsePos(str) {
    const parts = String(str).split(':');
    return [Number(parts[0]), Number(parts[1])];
  }

  function bindPhaseEvents(wrap) {
    wrap.querySelectorAll('input[data-p-name]').forEach(inp => {
      inp.addEventListener('input', e => {
        const pIdx = Number(e.target.dataset.pName);
        state.phases[pIdx].name = e.target.value;
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('[data-p-field]').forEach(el => {
      const evt = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(evt, e => {
        const pIdx = Number(e.target.dataset.pIdx);
        const field = e.target.dataset.pField;
        if (field === 'transitionDelayS') {
          state.phases[pIdx].transitionDelayS = Math.max(0, Math.min(15, Number(e.target.value) || 0));
        } else if (field === 'durationS') {
          state.phases[pIdx].durationS = Math.max(0.1, Math.min(60, Number(e.target.value) || 1));
        } else {
          state.phases[pIdx][field] = e.target.value;
          if (field === 'endCondition') {
            const enemy = getEnemyById(state.enemyId);
            if (e.target.value === 'part_broken' && !state.phases[pIdx].endPartId) {
              state.phases[pIdx].endPartId = getDefaultExposedPartId(enemy);
            }
            renderPhases();
          }
        }
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('button[data-p-add-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const pIdx = Number(btn.dataset.pAddAct);
        const enemy = getEnemyById(state.enemyId);
        const ph = state.phases[pIdx];
        ph.actions.push({
          label: `隊友 #${ph.actions.length + 1}`,
          weaponId: getWeaponById('ar_23_liberator').id,
          targetPartId: getDefaultExposedPartId(enemy),
          distance: 25,
          stopOn: 'kill',
          shotLimit: 10,
          followInner: true,
          teamReload: false,
          includeExplosion: true,
          includeDot: true
        });
        state.activePreset = null;
        updatePresetButtons();
        renderPhases();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('button[data-p-up]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.pUp);
        if (i > 0) {
          const tmp = state.phases[i - 1];
          state.phases[i - 1] = state.phases[i];
          state.phases[i] = tmp;
          state.phases[0].transitionDelayS = 0;
          state.activePreset = null;
          updatePresetButtons();
          renderPhases();
          runAndRenderResults();
        }
      });
    });

    wrap.querySelectorAll('button[data-p-down]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.pDown);
        if (i < state.phases.length - 1) {
          const tmp = state.phases[i + 1];
          state.phases[i + 1] = state.phases[i];
          state.phases[i] = tmp;
          state.phases[0].transitionDelayS = 0;
          state.activePreset = null;
          updatePresetButtons();
          renderPhases();
          runAndRenderResults();
        }
      });
    });

    wrap.querySelectorAll('button[data-p-dup]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.pDup);
        const enemy = getEnemyById(state.enemyId);
        const copy = clonePhase(state.phases[i], state.phases.length, getDefaultExposedPartId(enemy));
        copy.name = `${state.phases[i].name}（複本）`;
        copy.transitionDelayS = 0.4;
        state.phases.splice(i + 1, 0, copy);
        state.activePreset = null;
        updatePresetButtons();
        renderPhases();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('button[data-p-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = Number(btn.dataset.pDel);
        if (state.phases.length > 1) {
          state.phases.splice(i, 1);
          state.phases[0].transitionDelayS = 0;
          state.activePreset = null;
          updatePresetButtons();
          renderPhases();
          runAndRenderResults();
        }
      });
    });

    wrap.querySelectorAll('input[data-a-label]').forEach(inp => {
      inp.addEventListener('input', e => {
        const [pIdx, aIdx] = parsePos(e.target.dataset.aLabel);
        state.phases[pIdx].actions[aIdx].label = e.target.value;
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('select[data-a-field]').forEach(sel => {
      sel.addEventListener('change', e => {
        const [pIdx, aIdx] = parsePos(e.target.dataset.aPos);
        const field = e.target.dataset.aField;
        state.phases[pIdx].actions[aIdx][field] = e.target.value;
        if (field === 'weaponId') {
          const w = getWeaponById(e.target.value);
          if (!w.assisted_reload_time_s) state.phases[pIdx].actions[aIdx].teamReload = false;
        }
        state.activePreset = null;
        updatePresetButtons();
        renderPhases();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('input[type="range"][data-a-field="distance"]').forEach(rng => {
      rng.addEventListener('input', e => {
        const [pIdx, aIdx] = parsePos(e.target.dataset.aPos);
        const d = Number(e.target.value);
        const act = state.phases[pIdx].actions[aIdx];
        act.distance = d;
        const valEl = document.getElementById(`m4-dist-val-${pIdx}-${aIdx}`);
        if (valEl) valEl.textContent = `${d} m`;
        const w = getWeaponById(act.weaponId);
        const hintEl = document.getElementById(`m4-dist-hint-${pIdx}-${aIdx}`);
        if (hintEl) {
          const over = Boolean(w.projectile.max_range_m && d > w.projectile.max_range_m);
          hintEl.classList.toggle('hidden', !over);
          hintEl.textContent = over ? `⚠ 超出上限 ${w.projectile.max_range_m}m` : '';
        }
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('input[type="number"][data-a-field="shotLimit"]').forEach(num => {
      num.addEventListener('input', e => {
        const [pIdx, aIdx] = parsePos(e.target.dataset.aPos);
        state.phases[pIdx].actions[aIdx].shotLimit = Math.max(1, Math.min(500, Math.floor(Number(e.target.value) || 1)));
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('input[type="checkbox"][data-a-field]').forEach(chk => {
      chk.addEventListener('change', e => {
        const [pIdx, aIdx] = parsePos(e.target.dataset.aPos);
        const field = e.target.dataset.aField;
        state.phases[pIdx].actions[aIdx][field] = e.target.checked;
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('button[data-a-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [pIdx, aIdx] = parsePos(btn.dataset.aDel);
        if (state.phases[pIdx].actions.length > 1) {
          state.phases[pIdx].actions.splice(aIdx, 1);
          state.activePreset = null;
          updatePresetButtons();
          renderPhases();
          runAndRenderResults();
        }
      });
    });
  }

  function runAndRenderResults() {
    const enemy = getEnemyById(state.enemyId);
    if (!enemy || state.phases.length === 0) return;

    const result = HD2Sandbox.simulatePhasedSandbox(
      enemy,
      state.phases,
      WEAPONS_BY_ID,
      ARMOR_CHAINS,
      { superiorPacking: state.superiorPacking }
    );

    renderKpis(result);
    renderPhaseStrip(result);
    renderHpBars(result);
    renderContributions(result);
    renderTimeline(result);
  }

  function renderKpis(res) {
    const el = document.getElementById('m4-kpis');
    if (!el) return;
    const totalPhases = res.phases ? res.phases.length : 1;
    const totalActors = res.actors ? res.actors.length : 0;
    const modeLabel = totalPhases > 1 ? `多階段總耗時（${totalPhases} 階段）` : '最短團隊 TTK';
    const timeVal = res.killed ? `${res.totalTimeS.toFixed(2)} 秒` : `${res.totalTimeS.toFixed(2)}s（未擊殺）`;
    const timeSub = res.killed
      ? (res.bleedoutTimeS > 0
        ? `觸發流血，預計 ${res.totalTimeWithBleedS.toFixed(2)}s 斷氣`
        : `共 ${totalPhases} 階段／${totalActors} 條動作，含蓄力、換彈與轉場延遲`)
      : '可調整武器、目標部位或新增階段／隊友';

    const statusBadge = res.killed
      ? (res.bleedoutTimeS > 0
        ? `<span class="badge badge-warn">流血致死</span>`
        : `<span class="badge badge-good">成功擊殺</span>`)
      : `<span class="badge badge-ricochet">未擊殺</span>`;
    const outcomeText = HD2Sandbox.formatOutcomeZh(res);

    let killerVal = '—';
    let killerSub = '尚未完成擊殺';
    if (res.killed && res.killer) {
      const kColor = ACTOR_COLORS[res.killer.idx % ACTOR_COLORS.length].hex;
      killerVal = `<span class="m4-killer-tag" style="border-color:${kColor}; color:${kColor};">P${res.killer.phaseIdx + 1} ${escapeHtml(res.killer.label)}</span>`;
      killerSub = `於 ${res.totalTimeS.toFixed(2)}s 以「${escapeHtml(res.killer.weaponNameZh)}」收頭（${escapeHtml(res.killPartName || '')}）`;
    }

    const mainVal = `${Math.round(res.enemy.mainRemainingHp)} / ${res.enemy.mainMaxHp}`;
    const mainSub = res.enemy.mainRemainingHp <= 0
      ? '本體血量已歸零'
      : (res.killed ? `本體仍剩 ${res.enemy.mainHpPct}%（由致命部位直接致死）` : `本體剩餘 ${res.enemy.mainHpPct}% HP`);

    el.innerHTML = `
      <div class="kpi-card highlight">
        <div class="kpi-label">${modeLabel}</div>
        <div class="kpi-value">${timeVal}</div>
        <div class="kpi-sub">${timeSub}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">擊殺狀態與判定</div>
        <div style="margin:4px 0;">${statusBadge}</div>
        <div class="kpi-sub">${escapeHtml(outcomeText)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">收頭歸屬（Finisher）</div>
        <div class="kpi-value" style="font-size:1.12rem; margin-top:4px;">${killerVal}</div>
        <div class="kpi-sub">${killerSub}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">本體最終剩餘 HP</div>
        <div class="kpi-value">${mainVal}</div>
        <div class="kpi-sub">${mainSub}</div>
      </div>
    `;
  }

  function renderPhaseStrip(res) {
    const card = document.getElementById('m4-phase-strip-card');
    const el = document.getElementById('m4-phase-strip');
    if (!card || !el) return;
    if (!res.phases || res.phases.length <= 1) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');

    const reasonLabel = (r) => ({
      killed: '☠️ 階段內擊殺',
      part_broken: '💥 指定部位已破',
      any_armor_unlock: '🔓 破甲解鎖轉場',
      duration: '⏱ 達時間轉場',
      all_done: '✅ 動作全完成',
      skipped_already_dead: '⏭ 略過（目標已死）',
      killed_during_transition: '🔥 轉場期間 DoT 擊殺',
      max_time: '⏱ 達上限'
    }[r] || '完成');

    el.innerHTML = res.phases.map((ps, i) => {
      const arrow = i > 0
        ? `<div class="m4-strip-arrow">→${ps.transitionDelayS > 0 ? `<span>+${ps.transitionDelayS.toFixed(1)}s</span>` : '<span>即時</span>'}</div>`
        : '';
      const cls = ps.killedInPhase ? 'is-kill' : (ps.endReason === 'skipped_already_dead' ? 'is-skip' : '');
      return `
        ${arrow}
        <div class="m4-strip-node ${cls}">
          <div class="m4-strip-head">
            <span class="m4-phase-pill sm">P${ps.phaseIdx + 1}</span>
            <strong>${escapeHtml(ps.name)}</strong>
          </div>
          <div class="m4-strip-meta">${ps.startTimeS.toFixed(2)}s → ${ps.endTimeS.toFixed(2)}s（耗時 ${ps.durationS.toFixed(2)}s）</div>
          <div class="m4-strip-foot">${reasonLabel(ps.endReason)}｜本體剩 ${Math.round(ps.mainHpAfter)} HP</div>
        </div>
      `;
    }).join('');
  }

  function renderHpBars(res) {
    const el = document.getElementById('m4-hp-bars');
    if (!el) return;

    const mainPct = Math.max(0, Math.min(100, res.enemy.mainHpPct));
    const mainBarCls = res.enemy.mainRemainingHp <= 0 ? 'bar-dead' : 'bar-main';
    const mainConstNote = res.enemy.mainNonDecayingConstHp > 0
      ? `（基礎 ${res.enemy.mainHp} ＋ 無衰減體質 ${res.enemy.mainNonDecayingConstHp}）`
      : '';

    const partBarsHtml = res.parts.map(p => {
      const pct = Math.max(0, Math.min(100, p.hpPct));
      let barCls = 'bar-part';
      let stateTag = '';
      if (p.demoOnly) {
        barCls = 'bar-locked';
        stateTag = '<span class="tag-mini">純爆破目標</span>';
      } else if (p.locked) {
        barCls = 'bar-locked';
        stateTag = `<span class="tag-mini m4-tag-lock">🔒 鎖定中（需破 ${escapeHtml(p.lockedByNames.join('／'))}）</span>`;
      } else if (p.broken) {
        barCls = 'bar-dead';
        stateTag = `<span class="tag-mini m4-tag-broken">${p.fatal ? '已擊破（致命）' : '已擊破'}</span>`;
      } else if (p.unlockedAt !== null) {
        stateTag = `<span class="tag-mini tag-chain">🔓 ${p.unlockedAt.toFixed(2)}s 已解鎖</span>`;
      }

      if (p.fatalCount > 1) {
        const pips = [];
        for (let k = 1; k <= p.fatalCount; k++) {
          const isB = k <= p.brokenCount;
          pips.push(`<span class="m4-pip ${isB ? 'broken' : ''}">#${k}${isB ? '已破' : '存活'}</span>`);
        }
        stateTag += ` <span class="m4-pips">${pips.join('')}</span>`;
      }

      const capHtml = (p.dmgCapMain && p.damageCapMax !== null)
        ? `<div class="m4-cap-note">傳導上限消耗：${p.damageCapUsed} / ${p.damageCapMax} HP（${Math.round((p.damageCapUsed / Math.max(1, p.damageCapMax)) * 100)}%）</div>`
        : '';

      const hpText = p.demoOnly
        ? '純破壞力目標'
        : `${p.remainingHp} / ${p.maxHp} HP${p.nonDecayingConstHp > 0 ? ` (${p.baseHp}+${p.nonDecayingConstHp})` : ''}`;

      return `
        <div class="m4-bar-item ${p.locked ? 'is-locked' : ''} ${p.broken ? 'is-broken' : ''}">
          <div class="m4-bar-head">
            <span class="m4-bar-name">
              <strong>${escapeHtml(p.nameZh)}</strong>
              <span class="m4-bar-av">AV${p.av}・耐久 ${Math.round(p.durability * 100)}%</span>
              ${stateTag}
            </span>
            <span class="m4-bar-val">${hpText}</span>
          </div>
          <div class="m4-bar-track">
            <div class="m4-bar-fill ${barCls}" style="width:${pct}%;"></div>
          </div>
          ${capHtml}
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <div class="m4-bar-item m4-bar-main-wrap">
        <div class="m4-bar-head">
          <span class="m4-bar-name">
            <strong>敵人本體總血池</strong>
            <span class="m4-bar-av">AV${res.enemy.mainAv}</span>
            ${res.enemy.mainRemainingHp <= 0 ? '<span class="tag-mini m4-tag-broken">已歸零</span>' : ''}
          </span>
          <span class="m4-bar-val">${res.enemy.mainRemainingHp} / ${res.enemy.mainMaxHp} HP${mainConstNote}</span>
        </div>
        <div class="m4-bar-track main-track">
          <div class="m4-bar-fill ${mainBarCls}" style="width:${mainPct}%;"></div>
        </div>
      </div>
      ${partBarsHtml || '<div class="hint" style="margin:6px 0 0;">尚無額外受擊部位。</div>'}
    `;
  }

  function formatActorEndReason(reason) {
    const map = {
      killer: '<span class="badge badge-good">★ 收頭者</span>',
      assisted: '<span class="badge badge-white">協同輸出</span>',
      target_broken: '<span class="badge tag-chain">完成破甲</span>',
      phase_ended: '<span class="badge tag-chain">階段轉場</span>',
      phase_condition_met: '<span class="badge tag-chain">條件已達</span>',
      shot_limit: '<span class="badge badge-white">達指定發數</span>',
      out_of_ammo: '<span class="badge badge-warn">彈藥耗盡</span>',
      ricochet_ineffective: '<span class="badge badge-ricochet">跳彈無效</span>',
      out_of_range: '<span class="badge badge-warn">超出射程</span>',
      demo_only: '<span class="badge badge-ricochet">純爆破目標</span>',
      waiting_unlock_deadlock: '<span class="badge badge-red">外甲未破鎖死</span>',
      non_fatal_cap: '<span class="badge badge-warn">傳導上限耗盡</span>',
      target_already_dead: '<span class="badge badge-white">未出手（已擊殺）</span>',
      max_time: '<span class="badge badge-warn">達時間上限</span>',
      finished: '<span class="badge badge-white">完成</span>'
    };
    return map[reason] || '<span class="badge badge-white">完成</span>';
  }

  function renderContributions(res) {
    const el = document.getElementById('m4-contrib-section');
    if (!el) return;

    const stackSegs = res.actors.map(a => {
      const c = ACTOR_COLORS[a.idx % ACTOR_COLORS.length].hex;
      if (a.sharePct <= 0) return '';
      return `<div class="m4-stack-seg" style="width:${a.sharePct}%; background:${c};" title="[P${a.phaseIdx + 1}] ${escapeHtml(a.label)}：${a.sharePct}%"></div>`;
    }).join('');

    const cardsHtml = res.actors.map(a => {
      const color = ACTOR_COLORS[a.idx % ACTOR_COLORS.length];
      const shotText = a.isContinuous
        ? `${a.continuousSeconds.toFixed(1)}s（${a.shotsFired} 跳）`
        : `${a.shotsFired} 發`;

      let ammoText = '';
      if (a.ammoModel === 'infinite') {
        ammoText = '∞ 無限彈藥';
      } else if (a.ammoModel === 'expendable') {
        ammoText = `耗 ${a.ammoConsumed} / ${a.magCapacity} 發（拋棄式）`;
      } else {
        const resStr = a.resupplyPct !== null ? `｜佔單補給包 ${a.resupplyPct}%` : '';
        ammoText = `耗 ${a.ammoConsumed} 發（${a.reloadsDone} 次換彈${resStr}）`;
      }

      return `
        <div class="m4-contrib-card" style="border-left-color:${color.hex};">
          <div class="m4-contrib-head">
            <div class="m4-contrib-title">
              <span class="m4-actor-badge sm" style="background:${color.hex};">P${a.phaseIdx + 1}</span>
              <strong>${escapeHtml(a.label)}</strong>
              <span class="m4-contrib-w">${escapeHtml(a.weaponNameZh)}</span>
            </div>
            <div class="m4-contrib-right">
              <strong class="m4-pct" style="color:${color.hex};">${a.sharePct}%</strong>
              ${formatActorEndReason(a.endReason)}
            </div>
          </div>
          <div class="m4-contrib-metrics">
            <span>有效貢獻：<strong>${a.effectiveContrib}</strong></span>
            <span>部位有效傷：${a.effectivePartDmg}</span>
            <span>對本體傷：${a.effectiveMainDmg}${a.dotMainDmg > 0 ? `（含 DoT ${a.dotMainDmg}）` : ''}</span>
            <span>原始總傷：${a.rawTotalDmg}</span>
          </div>
          <div class="m4-contrib-metrics muted">
            <span>射擊：${shotText}</span>
            <span>${ammoText}</span>
            ${a.teamReload ? '<span class="m4-assist-pill">協裝加速</span>' : ''}
          </div>
        </div>
      `;
    }).join('');

    el.innerHTML = `
      <div class="m4-stack-wrap">
        <div class="m4-stack-label">有效輸出佔比（依實際扣除部位 HP ＋ 直接扣本體之 DoT／無部位爆傷計算）</div>
        <div class="m4-stack-bar">${stackSegs || '<div class="m4-stack-empty">無有效傷害輸出</div>'}</div>
      </div>
      <div class="m4-contrib-list">${cardsHtml}</div>
    `;
  }

  function renderTimeline(res) {
    const summaryEl = document.getElementById('m4-timeline-summary');
    const listEl = document.getElementById('m4-timeline-list');
    if (!listEl) return;

    const events = state.timelineShowAll ? res.events.slice(0, 150) : res.keyEvents;
    if (summaryEl) {
      summaryEl.textContent = `5. 關鍵事件時間軸（點擊展開｜共 ${res.keyEvents.length} 筆關鍵事件，總計 ${res.events.length} 筆）`;
    }

    if (events.length === 0) {
      listEl.innerHTML = `<div class="hint" style="margin:6px 0 0;">尚無事件紀錄。</div>`;
      return;
    }

    listEl.innerHTML = events.map(ev => {
      const hasActor = typeof ev.actorIdx === 'number' && ev.actorIdx >= 0;
      const dotColor = hasActor
        ? ACTOR_COLORS[ev.actorIdx % ACTOR_COLORS.length].hex
        : (ev.type === 'phase_start' || ev.type === 'phase_transition' || ev.type === 'phase_end' ? '#f5c518' : '#94a3b8');
      const cls = ['m4-ev-row', `ev-${ev.type}`].join(' ');
      return `
        <div class="${cls}">
          <span class="m4-ev-time">${ev.t.toFixed(2)}s</span>
          <span class="m4-ev-dot" style="background:${dotColor};"></span>
          <span class="m4-ev-text">${escapeHtml(ev.text)}</span>
        </div>
      `;
    }).join('') + (state.timelineShowAll && res.events.length > 150
      ? `<div class="hint" style="margin:8px 0 0;">（逐發明細僅顯示前 150 筆，其餘已省略）</div>`
      : '');
  }

  // ==================== LOCALSTORAGE SAVE & SHARE URL ====================
  function getSavedScenarios() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function setSavedScenarios(arr) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
    } catch (_) {}
  }

  function renderSavedScenarios() {
    const wrap = document.getElementById('m4-saved-list');
    if (!wrap) return;
    const list = getSavedScenarios();
    if (!list.length) {
      wrap.innerHTML = `<span class="m3-saved-empty">尚無已儲存沙盒情境（命名後按「💾 儲存情境」保存，或按「🔗 複製分享連結」傳給隊友直接還原整套多階段劇本）</span>`;
      return;
    }
    wrap.innerHTML = list.map((item, idx) => {
      const e = getEnemyById(item.enemyId);
      const fTag = FACTION_SHORT[e && e.faction] || '全';
      const pCnt = (item.phases && item.phases.length) || 1;
      return `
        <span class="m3-saved-chip">
          <button type="button" class="m3-saved-load" data-m4-load="${idx}" title="點擊載入「${escapeHtml(item.name)}」">
            <span class="m3-saved-fac">${fTag}・${pCnt}段</span>
            <span>${escapeHtml(item.name)}</span>
          </button>
          <button type="button" class="m3-saved-del" data-m4-del="${idx}" title="刪除">×</button>
        </span>
      `;
    }).join('');

    wrap.querySelectorAll('button[data-m4-load]').forEach(btn => {
      btn.addEventListener('click', () => {
        const it = getSavedScenarios()[Number(btn.dataset.m4Load)];
        if (!it) return;
        applyScenarioPayload(it, null);
        const inp = document.getElementById('m4-save-name');
        if (inp) inp.value = it.name;
        showToast(`已載入情境「${it.name}」`);
      });
    });

    wrap.querySelectorAll('button[data-m4-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        const arr = getSavedScenarios();
        const removed = arr.splice(Number(btn.dataset.m4Del), 1)[0];
        setSavedScenarios(arr);
        renderSavedScenarios();
        if (removed) showToast(`已刪除情境「${removed.name}」`, true);
      });
    });
  }

  function encodeShareCode() {
    const compact = {
      e: state.enemyId,
      sp: state.superiorPacking ? 1 : 0,
      ph: state.phases.map(p => ({
        n: p.name,
        c: p.endCondition,
        ep: p.endPartId || '',
        du: p.durationS,
        dl: p.transitionDelayS,
        a: p.actions.map(a => ({
          l: a.label,
          w: a.weaponId,
          p: a.targetPartId,
          d: a.distance,
          s: a.stopOn,
          sl: a.shotLimit,
          fi: a.followInner !== false ? 1 : 0,
          tr: a.teamReload ? 1 : 0,
          ex: a.includeExplosion !== false ? 1 : 0,
          dt: a.includeDot !== false ? 1 : 0
        }))
      }))
    };
    const json = JSON.stringify(compact);
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function tryLoadFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('s');
      if (!code) return false;
      const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const obj = JSON.parse(new TextDecoder().decode(bytes));
      const phases = (obj.ph || []).map(p => ({
        name: p.n,
        endCondition: p.c,
        endPartId: p.ep,
        durationS: p.du,
        transitionDelayS: p.dl,
        actions: (p.a || []).map(a => ({
          label: a.l,
          weaponId: a.w,
          targetPartId: a.p,
          distance: a.d,
          stopOn: a.s,
          shotLimit: a.sl,
          followInner: a.fi !== 0,
          teamReload: a.tr === 1,
          includeExplosion: a.ex !== 0,
          includeDot: a.dt !== 0
        }))
      }));
      applyScenarioPayload({
        enemyId: obj.e,
        superiorPacking: obj.sp === 1,
        phases
      }, null);
      const tab4 = document.querySelector('.tab-btn[data-mode="mode4"]');
      if (tab4) tab4.click();
      showToast('已從分享連結自動載入多階段戰術情境！');
      return true;
    } catch (_) {
      return false;
    }
  }

  function bindGlobalEvents() {
    document.querySelectorAll('#m4-presets [data-preset]').forEach(btn => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });

    const facSel = document.getElementById('m4-faction');
    if (facSel) {
      facSel.addEventListener('change', e => {
        state.faction = e.target.value;
        state.activePreset = null;
        updatePresetButtons();
        populateEnemies();
        renderEnemyPreview();
        renderPhases();
        runAndRenderResults();
      });
    }

    const searchEl = document.getElementById('m4-enemy-search');
    if (searchEl) {
      searchEl.addEventListener('input', e => {
        state.enemySearch = e.target.value;
        state.activePreset = null;
        updatePresetButtons();
        populateEnemies();
        renderEnemyPreview();
        renderPhases();
        runAndRenderResults();
      });
    }

    const enemySel = document.getElementById('m4-enemy');
    if (enemySel) {
      enemySel.addEventListener('change', e => {
        state.enemyId = e.target.value;
        const enemy = getEnemyById(state.enemyId);
        const defPart = getDefaultExposedPartId(enemy);
        state.phases.forEach(ph => {
          ph.endPartId = defPart;
          ph.actions.forEach(a => { a.targetPartId = defPart; });
        });
        state.activePreset = null;
        updatePresetButtons();
        renderEnemyPreview();
        renderPhases();
        runAndRenderResults();
      });
    }

    const spmEl = document.getElementById('m4-spm');
    if (spmEl) {
      spmEl.addEventListener('change', e => {
        state.superiorPacking = e.target.checked;
        runAndRenderResults();
      });
    }

    const addPhaseBtn = document.getElementById('m4-add-phase');
    if (addPhaseBtn) {
      addPhaseBtn.addEventListener('click', () => {
        const enemy = getEnemyById(state.enemyId);
        const defPart = getDefaultExposedPartId(enemy);
        const nextNum = state.phases.length + 1;
        state.phases.push({
          name: `階段 ${nextNum}：接續火力`,
          endCondition: 'all_done',
          endPartId: defPart,
          durationS: 3,
          transitionDelayS: 0.4,
          actions: [
            {
              label: '隊友 #1',
              weaponId: getWeaponById('ar_23_liberator').id,
              targetPartId: defPart,
              distance: 25,
              stopOn: 'kill',
              shotLimit: 10,
              followInner: true,
              teamReload: false,
              includeExplosion: true,
              includeDot: true
            }
          ]
        });
        state.activePreset = null;
        updatePresetButtons();
        renderPhases();
        runAndRenderResults();
      });
    }

    const showAllEl = document.getElementById('m4-timeline-showall');
    if (showAllEl) {
      showAllEl.addEventListener('change', e => {
        state.timelineShowAll = e.target.checked;
        runAndRenderResults();
      });
    }

    const saveBtn = document.getElementById('m4-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const inp = document.getElementById('m4-save-name');
        const rawName = (inp && inp.value.trim()) || '';
        const enemy = getEnemyById(state.enemyId);
        const name = rawName || `${enemy ? enemy.variant_zh : '沙盒'}（${state.phases.length}段）`;
        const list = getSavedScenarios();
        const entry = {
          name,
          enemyId: state.enemyId,
          superiorPacking: state.superiorPacking,
          phases: state.phases.map((p, i) => clonePhase(p, i, getDefaultExposedPartId(enemy)))
        };
        const existIdx = list.findIndex(x => x.name === name);
        if (existIdx >= 0) {
          list[existIdx] = entry;
          showToast(`已覆寫更新情境「${name}」`);
        } else {
          list.unshift(entry);
          if (list.length > 20) list.pop();
          showToast(`已儲存情境「${name}」`);
        }
        setSavedScenarios(list);
        if (inp) inp.value = '';
        renderSavedScenarios();
      });
    }

    const shareBtn = document.getElementById('m4-share-btn');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        const code = encodeShareCode();
        const base = window.location.href.split('?')[0].split('#')[0];
        const url = `${base}?m=4&s=${code}`;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            showToast('已複製多階段沙盒分享連結！');
            return;
          }
        } catch (_) {}
        window.prompt('請複製下方戰術情境分享連結：', url);
      });
    }
  }

  async function bootstrap() {
    if (!document.getElementById('mode4-panel')) return;
    const ok = await loadData();
    if (!ok) return;
    populateFactions();
    bindGlobalEvents();
    renderSavedScenarios();
    if (!tryLoadFromUrl()) {
      applyPreset('factory_strider_3phase');
    }
  }

  bootstrap();
})();
