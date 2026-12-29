/**
 * Stage 3: Loadout Simulator & Eight-Dimension SVG Radar Chart UI (Mode 3)
 * Pure vanilla JS + inline SVG — zero external dependencies, works offline via data/bundle.js.
 */
(function () {
  'use strict';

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

  const PRESETS = {
    guerrilla: {
      faction: 'terminids',
      primaryId: 'cb_9_exploding_crossbow',
      secondaryId: 'p_19_redeemer',
      throwableId: 'g_4_gas',
      armorWeightId: 'light',
      armorPassiveId: 'scout',
      stratagemIds: ['jump_pack', 'eagle_500kg_bomb', 'orbital_napalm_barrage', 'quasar_cannon']
    },
    tank_flame: {
      faction: 'terminids',
      primaryId: 'sg_451_cookout',
      secondaryId: 'gp_31_grenade_pistol',
      throwableId: 'g_23_stun',
      armorWeightId: 'heavy',
      armorPassiveId: 'inflammable',
      stratagemIds: ['shield_generator_pack', 'flamethrower', 'orbital_ems_strike', 'orbital_gas_strike']
    },
    bot_at: {
      faction: 'automatons',
      primaryId: 'ar_23p_liberator_penetrator',
      secondaryId: 'p_4_senator',
      throwableId: 'g_123_thermite',
      armorWeightId: 'medium',
      armorPassiveId: 'fortified',
      stratagemIds: ['recoilless_rifle', 'eagle_airstrike', 'orbital_120mm_he_barrage', 'rocket_sentry']
    },
    illum_ship: {
      faction: 'illuminate',
      primaryId: 'ar_23a_liberator_carbine',
      secondaryId: 'gp_31_grenade_pistol',
      throwableId: 'g_123_thermite',
      armorWeightId: 'medium',
      armorPassiveId: 'siege_ready',
      stratagemIds: ['machine_gun', 'supply_pack', 'eagle_500kg_bomb', 'eagle_strafing_run']
    }
  };

  const STRAT_CAT_LABELS = {
    support_weapon: '支援武器',
    orbital: '軌道打擊',
    eagle: '飛鷹空襲',
    sentry_defense: '哨戒／防禦／地雷',
    backpack: '戰術背包',
    vehicle: '載具／機甲'
  };

  let DATASETS = null;

  const state = {
    faction: 'terminids',
    aimPreset: 'practical',
    shipUpgrades: 'max',
    showRef: true,
    overlayItemKey: null,
    loadout: {
      primaryId: 'ar_23p_liberator_penetrator',
      secondaryId: 'gp_31_grenade_pistol',
      throwableId: 'g_4_gas',
      armorWeightId: 'medium',
      armorPassiveId: 'none',
      stratagemIds: ['quasar_cannon', 'jump_pack', 'eagle_500kg_bomb', 'orbital_napalm_barrage']
    },
    catalog: {
      kind: 'weapons',
      sort: 'chaff',
      search: ''
    }
  };

  async function loadAllDatasets() {
    try {
      const [wR, eR, tR, sR, stR, aR, oR] = await Promise.all([
        fetch('./data/weapons.json'),
        fetch('./data/enemies.json'),
        fetch('./data/throwables.json'),
        fetch('./data/stratagems.json'),
        fetch('./data/stratagem_tags.json'),
        fetch('./data/armor_chains.json'),
        fetch('./data/rating_overrides.json')
      ]);
      if (!wR.ok || !eR.ok || !sR.ok) throw new Error('fetch failed');
      DATASETS = {
        weaponsData: await wR.json(),
        enemiesData: await eR.json(),
        throwablesData: tR.ok ? await tR.json() : { throwables: [] },
        stratagemsData: await sR.json(),
        stratagemTags: stR.ok ? await stR.json() : {},
        armorChains: aR.ok ? await aR.json() : { chains: {} },
        ratingOverrides: oR.ok ? await oR.json() : {}
      };
    } catch (_) {
      if (window.HD2_DATA) {
        DATASETS = window.HD2_DATA;
      } else {
        return false;
      }
    }
    return Boolean(DATASETS && window.HD2Rating);
  }

  function populateLoadoutSelectors() {
    const weapons = DATASETS.weaponsData.weapons || [];
    const cats = DATASETS.weaponsData.categories || [];
    const throwables = (DATASETS.throwablesData && DATASETS.throwablesData.throwables) || [];
    const stratagems = (DATASETS.stratagemsData && DATASETS.stratagemsData.stratagems) || [];
    const tags = DATASETS.stratagemTags || {};

    // Primary weapons grouped by category
    const priSel = document.getElementById('m3-primary');
    const priCats = cats.filter(c => c.id !== 'secondary' && c.id !== 'support');
    priSel.innerHTML = priCats.map(cat => {
      const list = weapons.filter(w => w.category === cat.id);
      if (!list.length) return '';
      return `<optgroup label="${cat.name_zh}">${list.map(w => `<option value="${w.id}">${w.name_zh}</option>`).join('')}</optgroup>`;
    }).join('');
    priSel.value = state.loadout.primaryId;

    // Secondary weapons
    const secSel = document.getElementById('m3-secondary');
    const secList = weapons.filter(w => w.slot === 'secondary');
    secSel.innerHTML = secList.map(w => `<option value="${w.id}">${w.name_zh}</option>`).join('');
    secSel.value = state.loadout.secondaryId;

    // Throwables
    const thSel = document.getElementById('m3-throwable');
    thSel.innerHTML = throwables.map(t => `<option value="${t.id}">${t.name_zh}（上限 ${t.max_count}｜Demo ${t.demo || 0}）</option>`).join('');
    thSel.value = state.loadout.throwableId;

    // Armor weights & passives
    const awSel = document.getElementById('m3-armor-weight');
    awSel.innerHTML = (tags.armor_weights || []).map(a => `<option value="${a.id}">${a.name_zh}</option>`).join('');
    awSel.value = state.loadout.armorWeightId;

    const apSel = document.getElementById('m3-armor-passive');
    apSel.innerHTML = (tags.armor_passives || []).map(p => `<option value="${p.id}">${p.name_zh}</option>`).join('');
    apSel.value = state.loadout.armorPassiveId;

    // Stratagems #1~#4 grouped by category
    const stratOrder = ['support_weapon', 'orbital', 'eagle', 'sentry_defense', 'backpack', 'vehicle'];
    const stratHtml = `<option value="">（空欄／不攜帶）</option>` + stratOrder.map(catId => {
      const list = stratagems.filter(s => s.category === catId);
      if (!list.length) return '';
      return `<optgroup label="${STRAT_CAT_LABELS[catId] || catId}">${list.map(s =>
        `<option value="${s.id}">${s.name_zh}${s.is_backpack ? ' [背包]' : ''}</option>`
      ).join('')}</optgroup>`;
    }).join('');

    for (let i = 0; i < 4; i++) {
      const sel = document.getElementById(`m3-strat-${i}`);
      sel.innerHTML = stratHtml;
      sel.value = state.loadout.stratagemIds[i] || '';
    }
  }

  function setPreviewImg(elId, url, alt) {
    const el = document.getElementById(elId);
    if (!el) return;
    if (url) {
      el.innerHTML = `<img src="${url}" alt="${alt || ''}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.style.display='none'" />`;
    } else {
      el.innerHTML = `<span class="m3-no-img">—</span>`;
    }
  }

  function updateSlotPreviews() {
    const wMap = new Map(DATASETS.weaponsData.weapons.map(w => [w.id, w]));
    const tMap = new Map(((DATASETS.throwablesData && DATASETS.throwablesData.throwables) || []).map(t => [t.id, t]));
    const sMap = new Map(((DATASETS.stratagemsData && DATASETS.stratagemsData.stratagems) || []).map(s => [s.id, s]));

    const pri = wMap.get(state.loadout.primaryId);
    const sec = wMap.get(state.loadout.secondaryId);
    const th = tMap.get(state.loadout.throwableId);
    setPreviewImg('m3-primary-img', pri && pri.image_url, pri && pri.name_zh);
    setPreviewImg('m3-secondary-img', sec && sec.image_url, sec && sec.name_zh);
    setPreviewImg('m3-throwable-img', th && th.image_url, th && th.name_zh);

    for (let i = 0; i < 4; i++) {
      const s = sMap.get(state.loadout.stratagemIds[i]);
      setPreviewImg(`m3-strat-${i}-img`, s && s.image_url, s && s.name_zh);
    }

    const passives = (DATASETS.stratagemTags && DATASETS.stratagemTags.armor_passives) || [];
    const pObj = passives.find(p => p.id === state.loadout.armorPassiveId);
    const descEl = document.getElementById('m3-armor-desc');
    if (descEl) descEl.textContent = pObj ? pObj.summary : '';
  }

  /**
   * Render native SVG 8-axis Octagon Radar Chart
   */
  function renderRadarSvg(axesObj, refObj, overlayItem) {
    const axes = HD2Rating.AXES;
    const n = axes.length;
    const cx = 210;
    const cy = 195;
    const maxR = 132;

    const pt = (idx, val) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
      const r = (Math.max(0, Math.min(10, val)) / 10) * maxR;
      return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)];
    };

    const polyPoints = vals => vals.map((v, i) => pt(i, v).map(x => x.toFixed(1)).join(',')).join(' ');

    // Concentric rings at 2, 4, 6, 8, 10
    const rings = [2, 4, 6, 8, 10].map(lv => {
      const pts = axes.map((_, i) => pt(i, lv).map(x => x.toFixed(1)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="none" stroke="#2a3447" stroke-width="${lv === 10 ? 1.4 : 0.9}" stroke-dasharray="${lv === 10 ? '' : '3 3'}" />`;
    }).join('');

    // Ring labels along top axis
    const ringLabels = [4, 8, 10].map(lv => {
      const [, y] = pt(0, lv);
      return `<text x="${cx + 4}" y="${(y + 3).toFixed(1)}" fill="#64748b" font-size="10">${lv}</text>`;
    }).join('');

    // Spokes
    const spokes = axes.map((_, i) => {
      const [x, y] = pt(i, 10);
      return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#2a3447" stroke-width="1" />`;
    }).join('');

    // Reference polygon (optional)
    let refSvg = '';
    if (state.showRef && refObj) {
      const rVals = axes.map(a => refObj.axes[a.id] || 0);
      refSvg = `<polygon points="${polyPoints(rVals)}" fill="rgba(148,163,184,0.08)" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 4" />`;
    }

    // Current loadout polygon
    const curVals = axes.map(a => axesObj[a.id] || 0);
    const curPoly = `<polygon points="${polyPoints(curVals)}" fill="rgba(245,197,24,0.22)" stroke="#f5c518" stroke-width="2.4" stroke-linejoin="round" />`;
    const curDots = curVals.map((v, i) => {
      const [x, y] = pt(i, v);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#f5c518" stroke="#0b0e14" stroke-width="1.5" />`;
    }).join('');

    // Optional single-item overlay polygon
    let overlaySvg = '';
    if (overlayItem) {
      const oVals = axes.map(a => Math.max(0, overlayItem.scores[a.id] || 0));
      overlaySvg = `<polygon points="${polyPoints(oVals)}" fill="rgba(56,189,248,0.22)" stroke="#38bdf8" stroke-width="2" stroke-linejoin="round" />`;
    }

    // Axis labels + exact score numbers
    const labels = axes.map((a, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      const lr = maxR + 28;
      const x = cx + lr * Math.cos(angle);
      const y = cy + lr * Math.sin(angle);
      const val = (axesObj[a.id] || 0).toFixed(1);
      let anchor = 'middle';
      if (Math.cos(angle) > 0.25) anchor = 'start';
      else if (Math.cos(angle) < -0.25) anchor = 'end';
      const valColor = axesObj[a.id] >= 7.5 ? '#34d399' : axesObj[a.id] < 4.2 ? '#f87171' : '#f5c518';
      return `
        <text x="${x.toFixed(1)}" y="${(y - 2).toFixed(1)}" text-anchor="${anchor}" fill="#e6edf5" font-size="12" font-weight="700">${a.label}</text>
        <text x="${x.toFixed(1)}" y="${(y + 13).toFixed(1)}" text-anchor="${anchor}" fill="${valColor}" font-size="12" font-weight="800">${val}</text>
      `;
    }).join('');

    document.getElementById('m3-radar-wrap').innerHTML = `
      <svg viewBox="-38 0 496 398" class="m3-radar-svg" role="img" aria-label="配裝八維戰術雷達圖">
        ${rings}
        ${spokes}
        ${ringLabels}
        ${refSvg}
        ${curPoly}
        ${overlaySvg}
        ${curDots}
        ${labels}
      </svg>
    `;

    const legendItems = [`<span><i class="leg-dot leg-gold"></i>目前配裝</span>`];
    if (state.showRef && refObj) {
      legendItems.push(`<span><i class="leg-dot leg-ref"></i>${refObj.label}</span>`);
    }
    if (overlayItem) {
      legendItems.push(`<span><i class="leg-dot leg-cyan"></i>單件疊加：${overlayItem.name_zh}</span>`);
    }
    document.getElementById('m3-radar-legend').innerHTML = legendItems.join('');
  }

  function scoreCellHtml(v) {
    if (v === null || v === undefined) return '<td>—</td>';
    const cls = v >= 7.5 ? 'cell-best' : (v < 0 ? 'cell-bad' : '');
    const txt = v === 0 ? '<span style="color:var(--muted);">0</span>' : (v > 0 ? v.toFixed(1) : v.toFixed(1));
    return `<td class="${cls}">${txt}</td>`;
  }

  function renderSummary(ev) {
    const d = ev.diagnostics;
    const blocks = [];

    // Archetypes
    blocks.push(`
      <div class="m3-sum-block">
        <div class="m3-sum-label">實戰打法定位</div>
        <div class="m3-pill-row">
          ${ev.archetypes.map(a => `<span class="m3-arch-pill">${a}</span>`).join('')}
        </div>
      </div>
    `);

    // Conflicts (high visibility!)
    if (d.conflicts.length > 0) {
      blocks.push(`
        <div class="m3-alert m3-alert-bad">
          <strong>⚠ 欄位衝突提醒：</strong>
          <ul>${d.conflicts.map(c => `<li>${c}</li>`).join('')}</ul>
        </div>
      `);
    }

    // [BUG-017 fix] Prominent red alert when loadout has ZERO demolition capability
    if (d.demolitionMissing || ev.axes.demolition === 0) {
      const targetStr = state.faction === 'terminids' ? '蟲洞'
        : state.faction === 'automatons' ? '機器人製造廠'
        : '光能者曲速船';
      blocks.push(`
        <div class="m3-alert m3-alert-bad">
          <strong>⛔ 完全沒有拆巢／拆建築能力（0.0）：</strong>
          <div>目前配裝缺少任何 <code>Demo ≥ 20</code> 爆炸武器、手榴彈或拆建築戰備，無法單獨摧毀${targetStr}，只能靠空投艙砸毀或完全依賴隊友。</div>
        </div>
      `);
    }

    // Diagnostics (independent badges)
    const ammoCls = d.ammoEconomy.level === 'self_sufficient' ? 'badge-good' : (d.ammoEconomy.level === 'ammo_hungry' ? 'badge-warn' : 'badge-white');
    const aaCls = d.antiAir.level === 'strong' ? 'badge-good' : (d.antiAir.level === 'moderate' ? 'badge-warn' : 'badge-red');
    const handCls = d.handling.level === 'agile' ? 'badge-good' : (d.handling.level === 'moderate' ? 'badge-warn' : 'badge-red');

    blocks.push(`
      <div class="m3-sum-block">
        <div class="m3-sum-label">獨立配裝診斷指標（不塞進八邊形）</div>
        <div class="m3-diag-list">
          <div><span class="badge ${ammoCls}">彈藥續航</span> ${d.ammoEconomy.label}</div>
          <div><span class="badge ${aaCls}">對空覆蓋</span> ${d.antiAir.label}${d.antiAir.providers.length ? `（${d.antiAir.providers.slice(0, 3).join('、')}）` : ''}</div>
          <div><span class="badge ${handCls}">操作手感</span> ${d.handling.label}</div>
        </div>
      </div>
    `);

    // Illuminate Warp Ship Dual-Route detail
    if (ev.demoDetail) {
      const dd = ev.demoDetail;
      blocks.push(`
        <div class="m3-sum-block">
          <div class="m3-sum-label">🛸 光能者曲速船拆船雙路線明細</div>
          <div class="m3-diag-list">
            <div><strong>路線 A（穿盾直拆）：${dd.routeA} 分</strong>${dd.routeABest ? ` — 主力：${dd.routeABest}` : ' — 尚無穿盾直拆手段'}</div>
            <div><strong>路線 B（破盾 2500HP → 拆門）：${dd.routeB} 分</strong> — 最快破盾：${dd.shieldBreakerBest ? `${dd.shieldBreakerBest.name} (${dd.shieldBreakerBest.ttk}s)` : '無'}｜補門：${dd.doorCloserBest || '缺 Demo≥20 武器'}</div>
            <div style="font-size:0.78rem; color:var(--muted);">合併公式：min(10, max(A, B) + 0.30 × min(A, B)) ＝ <strong>${ev.axes.demolition}</strong></div>
          </div>
        </div>
      `);
    }

    // Synergy Notes
    if (d.synergyNotes.length > 0) {
      blocks.push(`
        <div class="m3-alert m3-alert-good">
          <strong>✨ 裝備／護甲連動加成：</strong>
          <ul>${d.synergyNotes.map(s => `<li>${s}</li>`).join('')}</ul>
        </div>
      `);
    }

    // Tactical Gaps
    if (ev.gaps.length > 0) {
      blocks.push(`
        <div class="m3-alert m3-alert-warn">
          <strong>📌 客觀缺口與隊友協作提醒：</strong>
          <ul>${ev.gaps.map(g => `<li>${g}</li>`).join('')}</ul>
        </div>
      `);
    } else {
      blocks.push(`
        <div class="m3-alert m3-alert-good">
          <strong>✅ 八維均達實戰門檻，無明顯單點短板！</strong>
        </div>
      `);
    }

    document.getElementById('m3-summary-body').innerHTML = blocks.join('');
  }

  function renderBreakdownTable(ev) {
    const tbody = document.querySelector('#m3-breakdown-table tbody');
    const clearBtn = document.getElementById('m3-clear-overlay');
    if (clearBtn) clearBtn.classList.toggle('hidden', !state.overlayItemKey);

    tbody.innerHTML = ev.contributions.map((c, idx) => {
      const key = `${c.slotLabel}:${c.id}:${idx}`;
      const active = state.overlayItemKey === key;
      const s = c.scores;
      return `
        <tr class="${active ? 'row-active' : ''}" data-ov-key="${key}" title="點擊在上方雷達圖疊加此裝備的單件輪廓">
          <td>
            <span class="tag-mini">${c.slotLabel}</span>
            <strong style="margin-left:4px;">${c.name_zh}</strong>
          </td>
          ${scoreCellHtml(s.chaff)}
          ${scoreCellHtml(s.medium)}
          ${scoreCellHtml(s.antiTank)}
          ${scoreCellHtml(s.waveClear)}
          ${scoreCellHtml(s.demolition)}
          ${scoreCellHtml(s.cc)}
          ${scoreCellHtml(s.mobilityEscape)}
          ${scoreCellHtml(s.survivability)}
          <td style="font-size:0.78rem; color:var(--muted); max-width:260px;">${c.notes || '—'}</td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('tr[data-ov-key]').forEach(tr => {
      tr.addEventListener('click', () => {
        const k = tr.dataset.ovKey;
        state.overlayItemKey = (state.overlayItemKey === k) ? null : k;
        renderMode3();
      });
    });
  }

  function renderCatalogExplorer() {
    const details = document.getElementById('m3-catalog-details');
    if (!details || !details.open) return;

    const scored = HD2Rating.scoreAllEquipment(DATASETS, {
      faction: state.faction,
      aimPreset: state.aimPreset,
      shipUpgrades: state.shipUpgrades
    });
    const grp = scored[state.catalog.kind] || {};
    const q = state.catalog.search.trim().toLowerCase();
    let list = Object.values(grp);
    if (q) {
      list = list.filter(it => (it.name_zh || '').toLowerCase().includes(q) || (it.id || '').toLowerCase().includes(q));
    }
    const sortAx = state.catalog.sort;
    list.sort((a, b) => (b.scores[sortAx] || 0) - (a.scores[sortAx] || 0));

    const tbody = document.querySelector('#m3-catalog-table tbody');
    tbody.innerHTML = list.map(it => {
      const s = it.scores;
      return `
        <tr>
          <td><strong>${it.name_zh}</strong></td>
          ${scoreCellHtml(s.chaff)}
          ${scoreCellHtml(s.medium)}
          ${scoreCellHtml(s.antiTank)}
          ${scoreCellHtml(s.waveClear)}
          ${scoreCellHtml(s.demolition)}
          ${scoreCellHtml(s.cc)}
          ${scoreCellHtml(s.mobilityEscape)}
          ${scoreCellHtml(s.survivability)}
        </tr>
      `;
    }).join('');
  }

  function renderMode3() {
    if (!DATASETS || !window.HD2Rating) return;
    updateSlotPreviews();

    const ev = HD2Rating.evaluateLoadout(state.loadout, DATASETS, {
      faction: state.faction,
      aimPreset: state.aimPreset,
      shipUpgrades: state.shipUpgrades
    });

    // Resolve overlay item if selected
    let overlayItem = null;
    if (state.overlayItemKey) {
      ev.contributions.forEach((c, idx) => {
        if (`${c.slotLabel}:${c.id}:${idx}` === state.overlayItemKey) overlayItem = c;
      });
      if (!overlayItem) state.overlayItemKey = null;
    }

    const refObj = (HD2Rating.FACTION_REF_PROFILES && HD2Rating.FACTION_REF_PROFILES[state.faction]) || FACTION_REF_PROFILES[state.faction];
    renderRadarSvg(ev.axes, refObj, overlayItem);
    renderSummary(ev);
    renderBreakdownTable(ev);
    renderCatalogExplorer();
  }

  function applyPreset(presetKey) {
    const p = PRESETS[presetKey];
    if (!p) return;
    state.faction = p.faction;
    state.overlayItemKey = null;
    state.loadout = {
      primaryId: p.primaryId,
      secondaryId: p.secondaryId,
      throwableId: p.throwableId,
      armorWeightId: p.armorWeightId,
      armorPassiveId: p.armorPassiveId,
      stratagemIds: p.stratagemIds.slice()
    };
    document.getElementById('m3-faction').value = state.faction;
    document.getElementById('m3-primary').value = state.loadout.primaryId;
    document.getElementById('m3-secondary').value = state.loadout.secondaryId;
    document.getElementById('m3-throwable').value = state.loadout.throwableId;
    document.getElementById('m3-armor-weight').value = state.loadout.armorWeightId;
    document.getElementById('m3-armor-passive').value = state.loadout.armorPassiveId;
    for (let i = 0; i < 4; i++) {
      document.getElementById(`m3-strat-${i}`).value = state.loadout.stratagemIds[i] || '';
    }
    renderMode3();
  }

  function bindMode3Events() {
    document.getElementById('m3-faction').addEventListener('change', e => {
      state.faction = e.target.value;
      renderMode3();
    });
    document.getElementById('m3-aim').addEventListener('change', e => {
      state.aimPreset = e.target.value;
      renderMode3();
    });
    document.getElementById('m3-ship').addEventListener('change', e => {
      state.shipUpgrades = e.target.value;
      renderMode3();
    });
    document.getElementById('m3-show-ref').addEventListener('change', e => {
      state.showRef = e.target.checked;
      renderMode3();
    });
    document.getElementById('m3-primary').addEventListener('change', e => {
      state.loadout.primaryId = e.target.value;
      state.overlayItemKey = null;
      renderMode3();
    });
    document.getElementById('m3-secondary').addEventListener('change', e => {
      state.loadout.secondaryId = e.target.value;
      state.overlayItemKey = null;
      renderMode3();
    });
    document.getElementById('m3-throwable').addEventListener('change', e => {
      state.loadout.throwableId = e.target.value;
      state.overlayItemKey = null;
      renderMode3();
    });
    document.getElementById('m3-armor-weight').addEventListener('change', e => {
      state.loadout.armorWeightId = e.target.value;
      renderMode3();
    });
    document.getElementById('m3-armor-passive').addEventListener('change', e => {
      state.loadout.armorPassiveId = e.target.value;
      renderMode3();
    });
    for (let i = 0; i < 4; i++) {
      document.getElementById(`m3-strat-${i}`).addEventListener('change', e => {
        state.loadout.stratagemIds[i] = e.target.value;
        state.overlayItemKey = null;
        renderMode3();
      });
    }
    document.querySelectorAll('#m3-presets button[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
    });
    document.getElementById('m3-clear-overlay').addEventListener('click', () => {
      state.overlayItemKey = null;
      renderMode3();
    });
    document.getElementById('m3-catalog-details').addEventListener('toggle', () => renderCatalogExplorer());
    document.getElementById('m3-cat-kind').addEventListener('change', e => {
      state.catalog.kind = e.target.value;
      renderCatalogExplorer();
    });
    document.getElementById('m3-cat-sort').addEventListener('change', e => {
      state.catalog.sort = e.target.value;
      renderCatalogExplorer();
    });
    document.getElementById('m3-cat-search').addEventListener('input', e => {
      state.catalog.search = e.target.value;
      renderCatalogExplorer();
    });
  }

  async function initMode3() {
    if (!document.getElementById('mode3-panel')) return;
    const ok = await loadAllDatasets();
    if (!ok) return;
    populateLoadoutSelectors();
    bindMode3Events();
    renderMode3();
  }

  initMode3();
})();
