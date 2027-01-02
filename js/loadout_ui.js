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

  const PRESET_LABELS = {
    guerrilla: '範本：輕甲游擊拆巢',
    tank_flame: '範本：重甲火噴坦控',
    bot_at: '範本：反坦萬金油',
    illum_ship: '範本：光能破盾拆船'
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
    simProfile: 'A',
    showRef: true,
    overlayItemKey: null,
    compareB: '',
    compareC: '',
    snapshotB: null,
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
      const [wR, eR, tR, sR, stR, aR, oR, sbR] = await Promise.all([
        fetch('./data/weapons.json'),
        fetch('./data/enemies.json'),
        fetch('./data/throwables.json'),
        fetch('./data/stratagems.json'),
        fetch('./data/stratagem_tags.json'),
        fetch('./data/armor_chains.json'),
        fetch('./data/rating_overrides.json'),
        fetch('./data/sim_baked.json')
      ]);
      if (!wR.ok || !eR.ok || !sR.ok) throw new Error('fetch failed');
      DATASETS = {
        weaponsData: await wR.json(),
        enemiesData: await eR.json(),
        throwablesData: tR.ok ? await tR.json() : { throwables: [] },
        stratagemsData: await sR.json(),
        stratagemTags: stR.ok ? await stR.json() : {},
        armorChains: aR.ok ? await aR.json() : { chains: {} },
        ratingOverrides: oR.ok ? await oR.json() : {},
        simBaked: sbR.ok ? await sbR.json() : null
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
   * Resolve a compare selector key (saved:<name>, preset:<key>, or snap:b) into { label, loadout }
   */
  function resolveCompareSlot(slotKey) {
    if (!slotKey) return null;
    if (slotKey === 'snap:b' && state.snapshotB) {
      return { label: state.snapshotB.name || '現況快照', loadout: state.snapshotB.loadout };
    }
    if (slotKey.startsWith('preset:')) {
      const pk = slotKey.slice(7);
      const p = PRESETS[pk];
      if (!p) return null;
      return {
        label: PRESET_LABELS[pk] || pk,
        loadout: {
          primaryId: p.primaryId,
          secondaryId: p.secondaryId,
          throwableId: p.throwableId,
          armorWeightId: p.armorWeightId,
          armorPassiveId: p.armorPassiveId,
          stratagemIds: p.stratagemIds.slice()
        }
      };
    }
    if (slotKey.startsWith('saved:')) {
      const sName = slotKey.slice(6);
      const found = getSavedLoadouts().find(x => x.name === sName);
      if (!found) return null;
      return { label: found.name, loadout: found.loadout || found };
    }
    return null;
  }

  function populateCompareSelectors() {
    const saved = getSavedLoadouts();
    const buildOpts = (allowSnap) => {
      let html = `<option value="">（不疊加對比）</option>`;
      if (allowSnap && state.snapshotB) {
        html += `<option value="snap:b">📸 ${escapeHtml(state.snapshotB.name)}</option>`;
      }
      if (saved.length > 0) {
        html += `<optgroup label="已儲存自訂配裝">${saved.map(it =>
          `<option value="saved:${escapeHtml(it.name)}">[${FACTION_SHORT[it.faction] || '全'}] ${escapeHtml(it.name)}</option>`
        ).join('')}</optgroup>`;
      }
      html += `<optgroup label="內建快速範本">${Object.keys(PRESETS).map(pk =>
        `<option value="preset:${pk}">${escapeHtml(PRESET_LABELS[pk] || pk)}</option>`
      ).join('')}</optgroup>`;
      return html;
    };

    const selB = document.getElementById('m3-cmp-b');
    const selC = document.getElementById('m3-cmp-c');
    if (selB) {
      selB.innerHTML = buildOpts(true);
      if (!Array.from(selB.options).some(o => o.value === state.compareB)) state.compareB = '';
      selB.value = state.compareB;
    }
    if (selC) {
      selC.innerHTML = buildOpts(false);
      if (!Array.from(selC.options).some(o => o.value === state.compareC)) state.compareC = '';
      selC.value = state.compareC;
    }
    const clrBtn = document.getElementById('m3-cmp-clear');
    if (clrBtn) clrBtn.classList.toggle('hidden', !state.compareB && !state.compareC);
  }

  /**
   * Render native SVG 8-axis Octagon Radar Chart (supports 2-3 loadout overlay comparison)
   */
  function renderRadarSvg(axesObj, refObj, overlayItem, compareSeries) {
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

    // Compare loadout polygons (B = cyan, C = purple)
    const cmpList = Array.isArray(compareSeries) ? compareSeries : [];
    const cmpPolysSvg = cmpList.map(cs => {
      const vals = axes.map(a => cs.axes[a.id] || 0);
      const dots = vals.map((v, i) => {
        const [x, y] = pt(i, v);
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${cs.stroke}" stroke="#0b0e14" stroke-width="1.2" />`;
      }).join('');
      return `<polygon points="${polyPoints(vals)}" fill="${cs.fill}" stroke="${cs.stroke}" stroke-width="2.1" stroke-linejoin="round" />${dots}`;
    }).join('');

    // Current loadout polygon
    const curVals = axes.map(a => axesObj[a.id] || 0);
    const curPoly = `<polygon points="${polyPoints(curVals)}" fill="rgba(245,197,24,0.20)" stroke="#f5c518" stroke-width="2.5" stroke-linejoin="round" />`;
    const curDots = curVals.map((v, i) => {
      const [x, y] = pt(i, v);
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#f5c518" stroke="#0b0e14" stroke-width="1.5" />`;
    }).join('');

    // Optional single-item overlay polygon (switches to emerald dashed when compare B/C is active to avoid color clash)
    let overlaySvg = '';
    const hasCmp = cmpList.length > 0;
    const ovStroke = hasCmp ? '#34d399' : '#38bdf8';
    const ovFill = hasCmp ? 'rgba(52,211,153,0.18)' : 'rgba(56,189,248,0.22)';
    if (overlayItem) {
      const oVals = axes.map(a => Math.max(0, overlayItem.scores[a.id] || 0));
      overlaySvg = `<polygon points="${polyPoints(oVals)}" fill="${ovFill}" stroke="${ovStroke}" stroke-width="2" ${hasCmp ? 'stroke-dasharray="4 3"' : ''} stroke-linejoin="round" />`;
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
        ${cmpPolysSvg}
        ${curPoly}
        ${overlaySvg}
        ${curDots}
        ${labels}
      </svg>
    `;

    const legendItems = [`<span><i class="leg-dot leg-gold"></i>目前配裝</span>`];
    cmpList.forEach(cs => {
      legendItems.push(`<span><i class="leg-dot" style="background:${cs.stroke};"></i>${escapeHtml(cs.tag)}：${escapeHtml(cs.label)}</span>`);
    });
    if (state.showRef && refObj) {
      legendItems.push(`<span><i class="leg-dot leg-ref"></i>${refObj.label}</span>`);
    }
    if (overlayItem) {
      legendItems.push(`<span><i class="leg-dot" style="background:${ovStroke};"></i>單件疊加：${escapeHtml(overlayItem.name_zh)}</span>`);
    }
    document.getElementById('m3-radar-legend').innerHTML = legendItems.join('');
  }

  function renderCompareTable(curAxes, compareSeries) {
    const wrap = document.getElementById('m3-cmp-table-wrap');
    if (!wrap) return;
    if (!compareSeries || compareSeries.length === 0) {
      wrap.classList.add('hidden');
      wrap.innerHTML = '';
      return;
    }
    wrap.classList.remove('hidden');

    const axes = HD2Rating.AXES;
    const fmtDelta = (v, base) => {
      const diff = Number((v - base).toFixed(1));
      if (Math.abs(diff) < 0.05) return '<span class="m3-delta flat">±0</span>';
      return diff > 0
        ? `<span class="m3-delta pos">+${diff.toFixed(1)}</span>`
        : `<span class="m3-delta neg">${diff.toFixed(1)}</span>`;
    };

    const headCols = compareSeries.map(cs =>
      `<th><span style="color:${cs.stroke};">${escapeHtml(cs.tag)}</span> ${escapeHtml(cs.label)}</th>`
    ).join('');

    const rowsHtml = axes.map(a => {
      const curV = curAxes[a.id] || 0;
      const allVals = [curV, ...compareSeries.map(cs => cs.axes[a.id] || 0)];
      const maxV = Math.max(...allVals);
      const minV = Math.min(...allVals);
      const hasSpread = (maxV - minV) >= 0.05;
      const curBest = hasSpread && Math.abs(curV - maxV) < 0.05;

      const cmpCells = compareSeries.map(cs => {
        const v = cs.axes[a.id] || 0;
        const isBest = hasSpread && Math.abs(v - maxV) < 0.05;
        return `<td class="${isBest ? 'cell-best' : ''}"><strong>${v.toFixed(1)}</strong> ${fmtDelta(v, curV)}</td>`;
      }).join('');

      return `
        <tr>
          <td><strong>${a.label}</strong></td>
          <td class="${curBest ? 'cell-best' : ''}"><strong>${curV.toFixed(1)}</strong></td>
          ${cmpCells}
          <td class="m3-team-max">${maxV.toFixed(1)}</td>
        </tr>
      `;
    }).join('');

    wrap.innerHTML = `
      <div class="m3-cmp-title">📊 八維橫向差值對照（統一以目前陣營／槍法／艦船基準重算）</div>
      <div class="table-wrap">
        <table class="data-table m3-cmp-table">
          <thead>
            <tr>
              <th>維度</th>
              <th><span style="color:#f5c518;">●</span> 目前配裝</th>
              ${headCols}
              <th title="若作為小隊隊友共同出擊時，各維度最高覆蓋值">小隊峰值</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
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

    // Rich Tactical Commentary (Strengths + Playstyle Rhythm + Combos + Faction Checkup + Tiered Verdict)
    const ts = ev.tacticalSummary;
    if (ts) {
      const strHtml = ts.strengths && ts.strengths.length > 0
        ? `<div class="m3-strength-pills">${ts.strengths.map(s => `<span class="m3-strength-pill">⭐ ${s}</span>`).join('')}</div>`
        : `<div style="font-size:0.8rem; color:var(--muted);">尚無單點超過 7.8 的突出長板（偏向平均型配置）</div>`;
      const comboHtml = ts.comboNotes && ts.comboNotes.length > 0
        ? `<div class="m3-combo-list">${ts.comboNotes.map(c => `<div class="m3-combo-item">${c}</div>`).join('')}</div>`
        : '';
      const cautionHtml = ts.cautionNotes && ts.cautionNotes.length > 0
        ? `<div class="m3-combo-list">${ts.cautionNotes.map(c => `<div class="m3-caution-item">${c}</div>`).join('')}</div>`
        : '';
      const factionHtml = ts.factionNote
        ? `<div class="m3-faction-note">${ts.factionNote}</div>`
        : '';
      blocks.push(`
        <div class="m3-tactical-box">
          <div class="m3-sum-label" style="margin-bottom:0;">🧭 實戰優勢與打法節奏</div>
          ${strHtml}
          <div class="m3-playstyle-tip">${ts.playstyleTip}</div>
          ${comboHtml}
          ${cautionHtml}
          ${factionHtml}
        </div>
      `);
    }

    // Tactical Gaps / Tiered Verdict ([BUG-028 fix]: never swallow borderlineAxes when gaps exist!)
    const hasBorderline = Boolean(ts && ts.borderlineAxes && ts.borderlineAxes.length > 0);
    const bListStr = hasBorderline
      ? ts.borderlineAxes.map(b => `${b.label} ${b.val.toFixed(1)}（參考 ${b.ref}）`).join('、')
      : '';
    const squadHtml = (ts && ts.squadPairing)
      ? `<div class="m3-squad-tip">🤝 ${ts.squadPairing}</div>`
      : '';
    if (ev.gaps.length > 0) {
      blocks.push(`
        <div class="m3-alert m3-alert-warn">
          <strong>📌 客觀缺口與隊友協作提醒：</strong>
          <ul>${ev.gaps.map(g => `<li>${g}</li>`).join('')}</ul>
          ${hasBorderline ? `<div style="margin-top:6px; font-size:0.8rem; opacity:0.9;">💡 另留意（略低於陣營參考）：${bListStr}</div>` : ''}
          ${squadHtml}
        </div>
      `);
    } else if (!d.demolitionMissing && ts && ts.tier === 'borderline' && hasBorderline) {
      blocks.push(`
        <div class="m3-alert m3-alert-info">
          <strong>${ts.verdictTitle || '✅ 八維均達實戰門檻，無致命短板！'}</strong>
          <div style="margin-top:4px;">惟 <strong>${bListStr}</strong> 略低於此陣營高難參考線，${ts.verdictBody || '遇到對應高壓戰況時建議注意站位節奏或與隊友互補。'}</div>
          ${squadHtml}
        </div>
      `);
    } else if (!d.demolitionMissing) {
      blocks.push(`
        <div class="m3-alert m3-alert-good">
          <strong>${(ts && ts.verdictTitle) || '🏆 陣營高難完全體輪廓'}：</strong>${(ts && ts.verdictBody) || '八維全面覆蓋此陣營高壓需求，可獨立應對絕大多數戰況！'}
          ${squadHtml}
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
      shipUpgrades: state.shipUpgrades,
      simProfile: state.simProfile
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

    const evalCfg = {
      faction: state.faction,
      aimPreset: state.aimPreset,
      shipUpgrades: state.shipUpgrades,
      simProfile: state.simProfile
    };
    const ev = HD2Rating.evaluateLoadout(state.loadout, DATASETS, evalCfg);

    const compareSeries = [];
    const slotDefs = [
      { key: state.compareB, tag: '對比 B', stroke: '#38bdf8', fill: 'rgba(56,189,248,0.16)' },
      { key: state.compareC, tag: '對比 C', stroke: '#a78bfa', fill: 'rgba(167,139,250,0.16)' }
    ];
    for (const sd of slotDefs) {
      const resolved = resolveCompareSlot(sd.key);
      if (!resolved) continue;
      const cmpEv = HD2Rating.evaluateLoadout(resolved.loadout, DATASETS, evalCfg);
      compareSeries.push({
        tag: sd.tag,
        label: resolved.label,
        stroke: sd.stroke,
        fill: sd.fill,
        axes: cmpEv.axes
      });
    }
    const clrBtn = document.getElementById('m3-cmp-clear');
    if (clrBtn) clrBtn.classList.toggle('hidden', compareSeries.length === 0);

    const simNote = document.getElementById('m3-sim-note');
    if (simNote) {
      if (state.simProfile === 'B') {
        simNote.textContent = '⚠ 進階參考：假設 15 秒站樁全力傾瀉＋耗光整袋手榴彈（非一鍵救場標準，慎防高估武器／手榴彈）。';
        simNote.style.color = '#fbbf24';
      } else if (state.simProfile === 'legacy') {
        simNote.textContent = '除錯對照：顯示改版前舊版洗地／控場評分公式與手動值。';
        simNote.style.color = 'var(--muted)';
      } else {
        simNote.textContent = '2D 模擬（70% 推進走廊＋30% 包圍、Diff-10 大潮、脫手時間與資源折算；手榴彈限 2 顆）。';
        simNote.style.color = 'var(--muted)';
      }
    }

    // Resolve overlay item if selected
    let overlayItem = null;
    if (state.overlayItemKey) {
      ev.contributions.forEach((c, idx) => {
        if (`${c.slotLabel}:${c.id}:${idx}` === state.overlayItemKey) overlayItem = c;
      });
      if (!overlayItem) state.overlayItemKey = null;
    }

    const refObj = (HD2Rating.FACTION_REF_PROFILES && HD2Rating.FACTION_REF_PROFILES[state.faction]) || FACTION_REF_PROFILES[state.faction];
    renderRadarSvg(ev.axes, refObj, overlayItem, compareSeries);
    renderCompareTable(ev.axes, compareSeries);
    renderSummary(ev);
    renderBreakdownTable(ev);
    renderCatalogExplorer();
  }

  const STORAGE_KEY = 'hd2_saved_loadouts_v1';
  const FACTION_SHORT = { terminids: '蟲', automatons: '機', illuminate: '光' };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  }

  function showToast(msg, isWarn) {
    const el = document.getElementById('m3-save-toast');
    if (!el) return;
    el.textContent = msg;
    el.style.color = isWarn ? '#fbbf24' : '#34d399';
    clearTimeout(el._timer);
    el._timer = setTimeout(() => { el.textContent = ''; }, 3000);
  }

  function getSavedLoadouts() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function setSavedLoadouts(arr) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(arr));
    } catch (_) {}
  }

  function syncSelectorsFromState() {
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el && Array.from(el.options).some(o => o.value === v)) el.value = v;
    };
    setVal('m3-faction', state.faction);
    setVal('m3-aim', state.aimPreset);
    setVal('m3-ship', state.shipUpgrades);
    setVal('m3-primary', state.loadout.primaryId);
    setVal('m3-secondary', state.loadout.secondaryId);
    setVal('m3-throwable', state.loadout.throwableId);
    setVal('m3-armor-weight', state.loadout.armorWeightId);
    setVal('m3-armor-passive', state.loadout.armorPassiveId);
    for (let i = 0; i < 4; i++) {
      setVal(`m3-strat-${i}`, state.loadout.stratagemIds[i] || '');
    }
  }

  function applyLoadoutPayload(p) {
    if (!p) return;
    if (p.faction) state.faction = p.faction;
    if (p.aimPreset) state.aimPreset = p.aimPreset;
    if (p.shipUpgrades) state.shipUpgrades = p.shipUpgrades;
    state.overlayItemKey = null;
    const ld = p.loadout || p;
    state.loadout = {
      primaryId: ld.primaryId || state.loadout.primaryId,
      secondaryId: ld.secondaryId || state.loadout.secondaryId,
      throwableId: ld.throwableId || state.loadout.throwableId,
      armorWeightId: ld.armorWeightId || state.loadout.armorWeightId,
      armorPassiveId: ld.armorPassiveId || state.loadout.armorPassiveId,
      stratagemIds: Array.isArray(ld.stratagemIds)
        ? [ld.stratagemIds[0] || '', ld.stratagemIds[1] || '', ld.stratagemIds[2] || '', ld.stratagemIds[3] || '']
        : state.loadout.stratagemIds.slice()
    };
    syncSelectorsFromState();
    renderMode3();
  }

  function renderSavedLoadouts() {
    const wrap = document.getElementById('m3-saved-list');
    if (!wrap) return;
    const list = getSavedLoadouts();
    populateCompareSelectors();
    if (!list.length) {
      wrap.innerHTML = `<span class="m3-saved-empty">尚無已儲存配裝（命名後按「💾 儲存配裝」即可一鍵保存，或按「🔗 複製分享連結」跨裝置傳給手機／隊友）</span>`;
      return;
    }
    wrap.innerHTML = list.map((item, idx) => `
      <span class="m3-saved-chip">
        <button type="button" class="m3-saved-load" data-load-idx="${idx}" title="點擊載入「${escapeHtml(item.name)}」">
          <span class="m3-saved-fac">${FACTION_SHORT[item.faction] || '全'}</span>
          <span>${escapeHtml(item.name)}</span>
        </button>
        <button type="button" class="m3-saved-del" data-del-idx="${idx}" title="刪除">×</button>
      </span>
    `).join('');

    wrap.querySelectorAll('button[data-load-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const it = getSavedLoadouts()[Number(btn.dataset.loadIdx)];
        if (!it) return;
        applyLoadoutPayload(it);
        const nameInp = document.getElementById('m3-save-name');
        if (nameInp) nameInp.value = it.name;
        showToast(`已載入「${it.name}」`);
      });
    });

    wrap.querySelectorAll('button[data-del-idx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const arr = getSavedLoadouts();
        const removed = arr.splice(Number(btn.dataset.delIdx), 1)[0];
        setSavedLoadouts(arr);
        renderSavedLoadouts();
        renderMode3();
        if (removed) showToast(`已刪除「${removed.name}」`, true);
      });
    });
  }

  function encodeShareCode() {
    const compact = {
      f: state.faction,
      a: state.aimPreset,
      s: state.shipUpgrades,
      p: state.loadout.primaryId,
      se: state.loadout.secondaryId,
      t: state.loadout.throwableId,
      aw: state.loadout.armorWeightId,
      ap: state.loadout.armorPassiveId,
      st: state.loadout.stratagemIds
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
      const code = params.get('l');
      if (!code) return false;
      const b64 = code.replace(/-/g, '+').replace(/_/g, '/');
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const obj = JSON.parse(new TextDecoder().decode(bytes));
      applyLoadoutPayload({
        faction: obj.f,
        aimPreset: obj.a,
        shipUpgrades: obj.s,
        loadout: {
          primaryId: obj.p,
          secondaryId: obj.se,
          throwableId: obj.t,
          armorWeightId: obj.aw,
          armorPassiveId: obj.ap,
          stratagemIds: obj.st
        }
      });
      // Switch to Mode 3 tab automatically when opening a shared loadout URL
      const tab3 = document.querySelector('.tab-btn[data-mode="mode3"]');
      if (tab3) tab3.click();
      showToast('已從分享連結自動載入配裝！');
      return true;
    } catch (_) {
      return false;
    }
  }

  function applyPreset(presetKey) {
    const p = PRESETS[presetKey];
    if (!p) return;
    applyLoadoutPayload(p);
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
    const simProfSel = document.getElementById('m3-sim-profile');
    if (simProfSel) {
      simProfSel.value = state.simProfile;
      simProfSel.addEventListener('change', e => {
        state.simProfile = e.target.value;
        renderMode3();
      });
    }
    document.getElementById('m3-show-ref').addEventListener('change', e => {
      state.showRef = e.target.checked;
      renderMode3();
    });
    const cmpBSel = document.getElementById('m3-cmp-b');
    if (cmpBSel) {
      cmpBSel.addEventListener('change', e => {
        state.compareB = e.target.value;
        renderMode3();
      });
    }
    const cmpCSel = document.getElementById('m3-cmp-c');
    if (cmpCSel) {
      cmpCSel.addEventListener('change', e => {
        state.compareC = e.target.value;
        renderMode3();
      });
    }
    const snapBBtn = document.getElementById('m3-cmp-snap-b');
    if (snapBBtn) {
      snapBBtn.addEventListener('click', () => {
        const wMap = new Map(DATASETS.weaponsData.weapons.map(w => [w.id, w]));
        const pri = wMap.get(state.loadout.primaryId);
        const shortPri = pri ? pri.name_zh.split(' ')[0] : '快照';
        state.snapshotB = {
          name: `現況快照（${shortPri}）`,
          loadout: {
            primaryId: state.loadout.primaryId,
            secondaryId: state.loadout.secondaryId,
            throwableId: state.loadout.throwableId,
            armorWeightId: state.loadout.armorWeightId,
            armorPassiveId: state.loadout.armorPassiveId,
            stratagemIds: state.loadout.stratagemIds.slice()
          }
        };
        state.compareB = 'snap:b';
        populateCompareSelectors();
        renderMode3();
        showToast('已將目前配裝鎖定至「對比 B」，現在修改裝備即可即時看差異！');
      });
    }
    const cmpClearBtn = document.getElementById('m3-cmp-clear');
    if (cmpClearBtn) {
      cmpClearBtn.addEventListener('click', () => {
        state.compareB = '';
        state.compareC = '';
        populateCompareSelectors();
        renderMode3();
      });
    }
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

    // [FEAT-001] Save loadout to localStorage & Copy Share URL
    const saveBtn = document.getElementById('m3-save-btn');
    if (saveBtn) {
      saveBtn.addEventListener('click', () => {
        const inp = document.getElementById('m3-save-name');
        const rawName = (inp && inp.value.trim()) || '';
        const name = rawName || `${FACTION_SHORT[state.faction] || ''}配裝 ${new Date().toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })}`;
        const list = getSavedLoadouts();
        const entry = {
          name,
          faction: state.faction,
          aimPreset: state.aimPreset,
          shipUpgrades: state.shipUpgrades,
          loadout: {
            primaryId: state.loadout.primaryId,
            secondaryId: state.loadout.secondaryId,
            throwableId: state.loadout.throwableId,
            armorWeightId: state.loadout.armorWeightId,
            armorPassiveId: state.loadout.armorPassiveId,
            stratagemIds: state.loadout.stratagemIds.slice()
          }
        };
        const existIdx = list.findIndex(x => x.name === name);
        if (existIdx >= 0) {
          list[existIdx] = entry;
          showToast(`已覆寫更新「${name}」`);
        } else {
          list.unshift(entry);
          if (list.length > 20) list.pop();
          showToast(`已儲存「${name}」`);
        }
        setSavedLoadouts(list);
        if (inp) inp.value = '';
        renderSavedLoadouts();
      });
    }

    const shareBtn = document.getElementById('m3-share-btn');
    if (shareBtn) {
      shareBtn.addEventListener('click', async () => {
        const code = encodeShareCode();
        const base = window.location.href.split('?')[0].split('#')[0];
        const url = `${base}?m=3&l=${code}`;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
            showToast('已複製配裝分享連結！');
            return;
          }
        } catch (_) {}
        window.prompt('請複製下方配裝分享連結：', url);
      });
    }
  }

  async function initMode3() {
    if (!document.getElementById('mode3-panel')) return;
    const ok = await loadAllDatasets();
    if (!ok) return;
    populateLoadoutSelectors();
    bindMode3Events();
    renderSavedLoadouts();
    if (!tryLoadFromUrl()) {
      renderMode3();
    }
  }

  initMode3();
})();
