/**
 * Helldivers 2 實戰集火／破甲沙盒介面模組（模式 4）
 * 支援 HTTPS fetch 與離線 window.HD2_DATA（data/bundle.js）雙軌載入。
 * 不更動模式 1／2／3 之既有模組與評分邏輯。
 */
(function () {
  'use strict';

  const ACTOR_COLORS = [
    { name: 'gold', hex: '#f5c518', soft: 'rgba(245, 197, 24, 0.14)' },
    { name: 'cyan', hex: '#38bdf8', soft: 'rgba(56, 189, 248, 0.14)' },
    { name: 'green', hex: '#34d399', soft: 'rgba(52, 211, 153, 0.14)' },
    { name: 'purple', hex: '#a78bfa', soft: 'rgba(167, 139, 250, 0.14)' }
  ];

  const PRESETS = {
    charger_solo_relay: {
      title: '① 單人切槍：EAT-17 破衝鋒蟲前腿甲 → AR-23 掃射內層肉',
      mode: 'sequential',
      switchDelayS: 0.6,
      superiorPacking: false,
      faction: 'terminids',
      enemyId: 'charger',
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
        },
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
    },
    factory_strider_duo: {
      title: '② 雙人合作：破移動工廠頭甲＋集火內部結構',
      mode: 'simultaneous',
      switchDelayS: 0.6,
      superiorPacking: true,
      faction: 'automatons',
      enemyId: 'factory_strider',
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
          label: '隊友 #2（集火頭內結構）',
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
    },
    vox_engine_trio: {
      title: '③ 三人聯合：集火躁轟引擎雙主砲＋背散熱口',
      mode: 'simultaneous',
      switchDelayS: 0.6,
      superiorPacking: true,
      faction: 'automatons',
      enemyId: 'vox_engine',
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
  };

  let WEAPONS_DATA = null;
  let ENEMIES_DATA = null;
  let ARMOR_CHAINS = null;
  let WEAPONS_BY_ID = Object.create(null);

  const state = {
    mode: 'sequential',
    switchDelayS: 0.6,
    superiorPacking: false,
    faction: 'all',
    enemySearch: '',
    enemyId: 'charger',
    timelineShowAll: false,
    activePreset: 'charger_solo_relay',
    actions: []
  };

  function escapeHtml(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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

  function applyPreset(presetKey) {
    const p = PRESETS[presetKey];
    if (!p) return;
    state.activePreset = presetKey;
    state.mode = p.mode;
    state.switchDelayS = p.switchDelayS;
    state.superiorPacking = p.superiorPacking;
    state.faction = 'all';
    state.enemySearch = '';
    state.enemyId = getEnemyById(p.enemyId).id;
    state.actions = p.actions.map(a => Object.assign({}, a, {
      weaponId: getWeaponById(a.weaponId).id
    }));

    const facSel = document.getElementById('m4-faction');
    const searchEl = document.getElementById('m4-enemy-search');
    const delayEl = document.getElementById('m4-switch-delay');
    const spmEl = document.getElementById('m4-spm');
    if (facSel) facSel.value = state.faction;
    if (searchEl) searchEl.value = '';
    if (delayEl) delayEl.value = String(state.switchDelayS);
    if (spmEl) spmEl.checked = state.superiorPacking;

    populateEnemies();
    syncModeButtons();
    updatePresetButtons();
    renderEnemyPreview();
    renderActorCards();
    runAndRenderResults();
  }

  function updatePresetButtons() {
    document.querySelectorAll('#m4-presets [data-preset]').forEach(btn => {
      btn.classList.toggle('active-preset', btn.dataset.preset === state.activePreset);
    });
  }

  function syncModeButtons() {
    const isSeq = state.mode === 'sequential';
    const seqBtn = document.getElementById('m4-mode-seq');
    const simBtn = document.getElementById('m4-mode-sim');
    const delayWrap = document.getElementById('m4-switch-delay-wrap');
    if (seqBtn) {
      seqBtn.classList.toggle('active', isSeq);
      seqBtn.setAttribute('aria-pressed', String(isSeq));
    }
    if (simBtn) {
      simBtn.classList.toggle('active', !isSeq);
      simBtn.setAttribute('aria-pressed', String(!isSeq));
    }
    if (delayWrap) delayWrap.classList.toggle('hidden', !isSeq);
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
      state.actions.forEach(a => { a.targetPartId = defPart; });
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

    // 篩選關鍵部位預覽（致死部位、可破甲外甲、多重致死部位，最多 6 個）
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

  function buildPartOptionsHtml(enemy, selectedPartId) {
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
    const lockedOrMain = unique.filter(p => p.is_main_pool || chains.lockedByMap[p.id]);

    let html = '';
    if (exposed.length > 0) {
      html += `<optgroup label="可直接命中部位">${exposed.map(fmt).join('')}</optgroup>`;
    }
    if (lockedOrMain.length > 0) {
      html += `<optgroup label="鎖定中內層部位／總血池">${lockedOrMain.map(fmt).join('')}</optgroup>`;
    }
    return html;
  }

  function renderActorCards() {
    const wrap = document.getElementById('m4-actors-list');
    const addBtn = document.getElementById('m4-add-actor');
    if (!wrap) return;
    if (addBtn) addBtn.disabled = state.actions.length >= 4;

    const enemy = getEnemyById(state.enemyId);
    const chains = HD2Sandbox.getArmorChainsForEnemy(enemy, ARMOR_CHAINS);

    wrap.innerHTML = state.actions.map((act, idx) => {
      const color = ACTOR_COLORS[idx % ACTOR_COLORS.length];
      const w = getWeaponById(act.weaponId);
      const proj = w.projectile;
      const isCont = proj.damage_type === 'Beam' || proj.damage_type === 'Spray';
      const hasChain = Boolean(chains.chainInfoMap[act.targetPartId]);
      const isLocked = Boolean(chains.lockedByMap[act.targetPartId]);
      const hasAssist = Boolean(w.assisted_reload_time_s);
      const hasExpOrDot = Boolean(w.explosion || w.explosion_arc || w.dot);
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

      const moveUpBtn = (state.mode === 'sequential' && idx > 0)
        ? `<button type="button" class="m4-mini-btn" data-move-up="${idx}" title="往前移">↑</button>` : '';
      const moveDownBtn = (state.mode === 'sequential' && idx < state.actions.length - 1)
        ? `<button type="button" class="m4-mini-btn" data-move-down="${idx}" title="往後移">↓</button>` : '';
      const removeBtn = state.actions.length > 2
        ? `<button type="button" class="btn-remove" data-remove-idx="${idx}">移除</button>` : '';

      return `
        <div class="m4-actor-card" data-actor-idx="${idx}" style="--actor-color:${color.hex};">
          <div class="m4-actor-head">
            <div class="m4-actor-title-row">
              <span class="m4-actor-badge" style="background:${color.hex};">#${idx + 1}</span>
              <input type="text" class="m4-actor-label-input" data-idx="${idx}" maxlength="22" value="${escapeHtml(act.label)}" aria-label="動作名稱" />
            </div>
            <div class="m4-actor-ops">${moveUpBtn}${moveDownBtn}${removeBtn}</div>
          </div>

          <div class="m4-weapon-row">
            ${thumbHtml}
            <div class="m4-weapon-select-wrap">
              <label>使用武器</label>
              <select data-field="weaponId" data-idx="${idx}">${buildWeaponOptionsHtml(w.id)}</select>
              <div class="m4-mini-spec">AP${proj.ap}｜直擊 ${dmgHint}｜${ammoHint}｜換彈 ${w.reload_time_s}s${w.charge_time_s > 0 ? `｜蓄力 ${w.charge_time_s}s` : ''}</div>
            </div>
          </div>

          <div class="form-row">
            <label>目標部位${isLocked ? ' <span class="m4-inline-lock">🔒 等待破甲解鎖</span>' : ''}</label>
            <select data-field="targetPartId" data-idx="${idx}">${buildPartOptionsHtml(enemy, act.targetPartId)}</select>
          </div>

          <div class="m4-actor-controls-grid">
            <div class="form-row" style="margin-bottom:0;">
              <label>距離：<strong id="m4-dist-val-${idx}">${act.distance} m</strong></label>
              <input type="range" data-field="distance" data-idx="${idx}" min="0" max="200" step="5" value="${act.distance}" />
              <div id="m4-dist-hint-${idx}" class="m4-range-warn ${outOfRange ? '' : 'hidden'}">${outOfRange ? `⚠ 超出上限 ${proj.max_range_m}m` : ''}</div>
            </div>

            <div class="form-row" style="margin-bottom:0;">
              <label>執行／停止條件</label>
              <div class="m4-stop-row">
                <select data-field="stopOn" data-idx="${idx}">
                  <option value="kill" ${act.stopOn === 'kill' ? 'selected' : ''}>打到擊殺／彈盡</option>
                  <option value="break" ${act.stopOn === 'break' ? 'selected' : ''}>打到破甲／部位爆</option>
                  <option value="shots" ${act.stopOn === 'shots' ? 'selected' : ''}>指定射擊發數</option>
                </select>
                ${act.stopOn === 'shots' ? `<input type="number" class="m4-shot-input" data-field="shotLimit" data-idx="${idx}" min="1" max="500" value="${act.shotLimit}" title="${isCont ? '連續武器每 1 單位 = 0.1 秒' : '射擊發數'}" />` : ''}
              </div>
              ${act.stopOn === 'shots' && isCont ? `<div class="m4-mini-spec">連續武器：${(act.shotLimit * 0.1).toFixed(1)} 秒（1 跳 = 0.1s）</div>` : ''}
            </div>
          </div>

          <div class="m4-actor-checks">
            ${hasChain ? `
              <label class="checkbox-label m4-check-sm">
                <input type="checkbox" data-field="followInner" data-idx="${idx}" ${act.followInner !== false ? 'checked' : ''} />
                破甲後自動接續內層
              </label>` : ''}
            ${hasAssist ? `
              <label class="checkbox-label m4-check-sm">
                <input type="checkbox" data-field="teamReload" data-idx="${idx}" ${act.teamReload ? 'checked' : ''} />
                隊友協助裝填（${w.reload_time_s}s → ${w.assisted_reload_time_s}s）
              </label>` : ''}
            ${(w.explosion || w.explosion_arc) ? `
              <label class="checkbox-label m4-check-sm">
                <input type="checkbox" data-field="includeExplosion" data-idx="${idx}" ${act.includeExplosion !== false ? 'checked' : ''} />
                計入爆炸
              </label>` : ''}
            ${w.dot ? `
              <label class="checkbox-label m4-check-sm">
                <input type="checkbox" data-field="includeDot" data-idx="${idx}" ${act.includeDot !== false ? 'checked' : ''} />
                計入 DoT（${escapeHtml(w.dot.type === 'Gas' ? '毒氣' : '燃燒')}）
              </label>` : ''}
          </div>
          ${(!hasExpOrDot && !hasAssist && !hasChain) ? `<div class="m4-mini-spec" style="margin-top:4px;">預設散彈滿彈丸／破片採期望命中數計算。</div>` : ''}
        </div>
      `;
    }).join('');

    bindActorCardEvents(wrap);
  }

  function bindActorCardEvents(wrap) {
    wrap.querySelectorAll('.m4-actor-label-input').forEach(inp => {
      inp.addEventListener('input', e => {
        const idx = Number(e.target.dataset.idx);
        state.actions[idx].label = e.target.value;
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('select[data-field]').forEach(sel => {
      sel.addEventListener('change', e => {
        const idx = Number(e.target.dataset.idx);
        const field = e.target.dataset.field;
        state.actions[idx][field] = e.target.value;
        if (field === 'weaponId') {
          const w = getWeaponById(e.target.value);
          if (!w.assisted_reload_time_s) state.actions[idx].teamReload = false;
        }
        state.activePreset = null;
        updatePresetButtons();
        renderActorCards();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('input[type="range"][data-field="distance"]').forEach(rng => {
      rng.addEventListener('input', e => {
        const idx = Number(e.target.dataset.idx);
        const d = Number(e.target.value);
        state.actions[idx].distance = d;
        const valEl = document.getElementById(`m4-dist-val-${idx}`);
        if (valEl) valEl.textContent = `${d} m`;
        const w = getWeaponById(state.actions[idx].weaponId);
        const hintEl = document.getElementById(`m4-dist-hint-${idx}`);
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

    wrap.querySelectorAll('input[type="number"][data-field="shotLimit"]').forEach(num => {
      num.addEventListener('input', e => {
        const idx = Number(e.target.dataset.idx);
        state.actions[idx].shotLimit = Math.max(1, Math.min(500, Math.floor(Number(e.target.value) || 1)));
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('input[type="checkbox"][data-field]').forEach(chk => {
      chk.addEventListener('change', e => {
        const idx = Number(e.target.dataset.idx);
        const field = e.target.dataset.field;
        state.actions[idx][field] = e.target.checked;
        state.activePreset = null;
        updatePresetButtons();
        runAndRenderResults();
      });
    });

    wrap.querySelectorAll('button[data-remove-idx]').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = Number(e.target.dataset.removeIdx);
        if (state.actions.length > 2) {
          state.actions.splice(idx, 1);
          state.activePreset = null;
          updatePresetButtons();
          renderActorCards();
          runAndRenderResults();
        }
      });
    });

    wrap.querySelectorAll('button[data-move-up]').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = Number(e.target.dataset.moveUp);
        if (idx > 0) {
          const tmp = state.actions[idx - 1];
          state.actions[idx - 1] = state.actions[idx];
          state.actions[idx] = tmp;
          state.activePreset = null;
          updatePresetButtons();
          renderActorCards();
          runAndRenderResults();
        }
      });
    });

    wrap.querySelectorAll('button[data-move-down]').forEach(btn => {
      btn.addEventListener('click', e => {
        const idx = Number(e.target.dataset.moveDown);
        if (idx < state.actions.length - 1) {
          const tmp = state.actions[idx + 1];
          state.actions[idx + 1] = state.actions[idx];
          state.actions[idx] = tmp;
          state.activePreset = null;
          updatePresetButtons();
          renderActorCards();
          runAndRenderResults();
        }
      });
    });
  }

  function runAndRenderResults() {
    const enemy = getEnemyById(state.enemyId);
    if (!enemy || state.actions.length === 0) return;

    const result = HD2Sandbox.simulateSandbox(
      enemy,
      state.actions,
      WEAPONS_BY_ID,
      ARMOR_CHAINS,
      {
        mode: state.mode,
        switchDelayS: state.switchDelayS,
        superiorPacking: state.superiorPacking
      }
    );

    renderKpis(result);
    renderHpBars(result);
    renderContributions(result);
    renderTimeline(result);
  }

  function renderKpis(res) {
    const el = document.getElementById('m4-kpis');
    if (!el) return;
    const modeLabel = res.mode === 'simultaneous' ? '最短團隊 TTK' : '依序接力總耗時';
    const timeVal = res.killed ? `${res.totalTimeS.toFixed(2)} 秒` : `${res.totalTimeS.toFixed(2)}s（未擊殺）`;
    const timeSub = res.killed
      ? (res.bleedoutTimeS > 0
        ? `觸發流血，預計 ${res.totalTimeWithBleedS.toFixed(2)}s 斷氣`
        : (res.mode === 'sequential' ? `已含切槍延遲 ${res.switchDelayS.toFixed(2)}s／次` : '含蓄力、換彈與破甲等待'))
      : '可調整武器、目標部位或增加隊友';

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
      killerVal = `<span class="m4-killer-tag" style="border-color:${kColor}; color:${kColor};">#${res.killer.idx + 1} ${escapeHtml(res.killer.label)}</span>`;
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
        <div class="kpi-value" style="font-size:1.15rem; margin-top:4px;">${killerVal}</div>
        <div class="kpi-sub">${killerSub}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">本體最終剩餘 HP</div>
        <div class="kpi-value">${mainVal}</div>
        <div class="kpi-sub">${mainSub}</div>
      </div>
    `;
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
      return `<div class="m4-stack-seg" style="width:${a.sharePct}%; background:${c};" title="#${a.idx + 1} ${escapeHtml(a.label)}：${a.sharePct}%"></div>`;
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
              <span class="m4-actor-badge sm" style="background:${color.hex};">#${a.idx + 1}</span>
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

    const events = state.timelineShowAll ? res.events.slice(0, 120) : res.keyEvents;
    if (summaryEl) {
      summaryEl.textContent = `5. 關鍵事件時間軸（點擊展開｜共 ${res.keyEvents.length} 筆關鍵事件，總計 ${res.events.length} 筆）`;
    }

    if (events.length === 0) {
      listEl.innerHTML = `<div class="hint" style="margin:6px 0 0;">尚無事件紀錄。</div>`;
      return;
    }

    listEl.innerHTML = events.map(ev => {
      const hasActor = typeof ev.actorIdx === 'number' && ev.actorIdx >= 0;
      const dotColor = hasActor ? ACTOR_COLORS[ev.actorIdx % ACTOR_COLORS.length].hex : '#94a3b8';
      const cls = ['m4-ev-row', `ev-${ev.type}`].join(' ');
      return `
        <div class="${cls}">
          <span class="m4-ev-time">${ev.t.toFixed(2)}s</span>
          <span class="m4-ev-dot" style="background:${dotColor};"></span>
          <span class="m4-ev-text">${escapeHtml(ev.text)}</span>
        </div>
      `;
    }).join('') + (state.timelineShowAll && res.events.length > 120
      ? `<div class="hint" style="margin:8px 0 0;">（逐發明細僅顯示前 120 筆，其餘已省略）</div>`
      : '');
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
        renderActorCards();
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
        renderActorCards();
        runAndRenderResults();
      });
    }

    const enemySel = document.getElementById('m4-enemy');
    if (enemySel) {
      enemySel.addEventListener('change', e => {
        state.enemyId = e.target.value;
        const enemy = getEnemyById(state.enemyId);
        const defPart = getDefaultExposedPartId(enemy);
        state.actions.forEach(a => { a.targetPartId = defPart; });
        state.activePreset = null;
        updatePresetButtons();
        renderEnemyPreview();
        renderActorCards();
        runAndRenderResults();
      });
    }

    const seqBtn = document.getElementById('m4-mode-seq');
    const simBtn = document.getElementById('m4-mode-sim');
    if (seqBtn) {
      seqBtn.addEventListener('click', () => {
        state.mode = 'sequential';
        state.activePreset = null;
        syncModeButtons();
        updatePresetButtons();
        renderActorCards();
        runAndRenderResults();
      });
    }
    if (simBtn) {
      simBtn.addEventListener('click', () => {
        state.mode = 'simultaneous';
        state.activePreset = null;
        syncModeButtons();
        updatePresetButtons();
        renderActorCards();
        runAndRenderResults();
      });
    }

    const delayEl = document.getElementById('m4-switch-delay');
    if (delayEl) {
      delayEl.addEventListener('input', e => {
        state.switchDelayS = Math.max(0, Math.min(10, Number(e.target.value) || 0));
        state.activePreset = null;
        updatePresetButtons();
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

    const addBtn = document.getElementById('m4-add-actor');
    if (addBtn) {
      addBtn.addEventListener('click', () => {
        if (state.actions.length >= 4) return;
        const enemy = getEnemyById(state.enemyId);
        const nextIdx = state.actions.length + 1;
        state.actions.push({
          label: state.mode === 'sequential' ? `接力步驟 #${nextIdx}` : `隊友 #${nextIdx}`,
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
        renderActorCards();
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
  }

  async function bootstrap() {
    if (!document.getElementById('mode4-panel')) return;
    const ok = await loadData();
    if (!ok) return;
    populateFactions();
    bindGlobalEvents();
    applyPreset('charger_solo_relay');
  }

  bootstrap();
})();
