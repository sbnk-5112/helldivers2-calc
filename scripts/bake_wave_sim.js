'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const dataDir = path.join(ROOT, 'data');

function readJson(relPath) {
  let raw = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  if (raw.charCodeAt(0) === 0xFEFF) raw = raw.slice(1);
  return JSON.parse(raw);
}

const HD2WaveSim = require(path.join(ROOT, 'js', 'wave_sim_engine.js'));

const args = process.argv.slice(2);
const runsIdx = args.indexOf('--runs');
const runsOverride = runsIdx >= 0 ? Math.max(5, Number(args[runsIdx + 1]) || 50) : null;

const t0 = Date.now();
console.log('[bake_wave_sim] Loading datasets...');
const datasets = {
  weapons: readJson('data/weapons.json'),
  enemies: readJson('data/enemies.json'),
  throwables: readJson('data/throwables.json'),
  stratagems: readJson('data/stratagems.json')
};
const simParams = readJson('data/sim_params.json');
const tagsData = readJson('data/stratagem_tags.json');

const runsPerCase = runsOverride || simParams.timing.runs_per_case || 50;
console.log(`[bake_wave_sim] Baking profiles A & B (${runsPerCase} runs/case × 3 factions × 2 scenarios, Diff-10 waves)...`);
const baked = HD2WaveSim.bakeAll(datasets, simParams, { runsPerCase });

const outPath = path.join(dataDir, 'sim_baked.json');
fs.writeFileSync(outPath, JSON.stringify(baked), 'utf8'); // compact JSON for fast web/bundle loading
const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
console.log(`[bake_wave_sim] Saved ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB) in ${elapsed}s.`);

function printSideBySide(faction, field, n = 22) {
  const pA = baked.profiles.A.items;
  const pB = baked.profiles.B.items;
  const rows = [];
  for (const kind of ['stratagem', 'weapon', 'throwable']) {
    for (const id of Object.keys(pA[kind])) {
      const a = pA[kind][id].factions[faction];
      const b = pB[kind][id].factions[faction];
      const oldVal = (kind === 'stratagem' && tagsData.stratagems[id] && tagsData.stratagems[id].functional_scores)
        ? tagsData.stratagems[id].functional_scores[field === 'wc' ? 'waveClear' : 'cc']
        : '-';
      rows.push({
        kind, id, name: pA[kind][id].name_zh,
        aVal: a[field], bVal: b[field],
        aKill: a.corridor.killPct, bKill: b.corridor.killPct,
        old: oldVal !== undefined ? oldVal : '-'
      });
    }
  }
  rows.sort((x, y) => y.aVal - x.aVal);
  console.log(`\n=== ${faction.toUpperCase()} TOP ${n} ${field.toUpperCase()} (Sorted by Profile A) ===`);
  rows.slice(0, n).forEach((r, i) => {
    const tag = r.kind === 'stratagem' ? 'S' : r.kind === 'weapon' ? 'W' : 'T';
    console.log(`${String(i + 1).padStart(2)}. [${tag}] ${r.name.padEnd(22)} | A=${r.aVal.toFixed(1).padStart(4)} (k=${String(r.aKill).padStart(4)}%) | B=${r.bVal.toFixed(1).padStart(4)} (k=${String(r.bKill).padStart(4)}%) | old=${r.old}`);
  });
}

function printFocusCheck(faction) {
  const pA = baked.profiles.A.items;
  const pB = baked.profiles.B.items;
  const picks = [
    ['stratagem', 'orbital_napalm_barrage'],
    ['stratagem', 'orbital_120mm_he_barrage'],
    ['stratagem', 'eagle_cluster_bomb'],
    ['stratagem', 'eagle_napalm_airstrike'],
    ['stratagem', 'eagle_500kg_bomb'],
    ['stratagem', 'orbital_380mm_he_barrage'],
    ['stratagem', 'orbital_laser'],
    ['stratagem', 'incendiary_mines'],
    ['stratagem', 'tesla_tower'],
    ['stratagem', 'grenadier_battlement'],
    ['stratagem', 'gatling_sentry'],
    ['stratagem', 'machine_gun_sentry'],
    ['stratagem', 'eagle_strafing_run'],
    ['weapon', 'rl_77_airburst_rocket_launcher_m1'],
    ['weapon', 'b_flam_80_cremator'],
    ['weapon', 'ac_8_autocannon_m2'],
    ['weapon', 'gl_21_grenade_launcher'],
    ['weapon', 'flam_40_flamethrower'],
    ['weapon', 'sta_x3_w_a_s_p_launcher_m1'],
    ['weapon', 'r_36_eruptor'],
    ['weapon', 'plas_101_purifier_m2'],
    ['weapon', 'ar_23_liberator'],
    ['throwable', 'g_8_immolation'],
    ['throwable', 'g_10_incendiary'],
    ['throwable', 'g_6_frag'],
    ['throwable', 'g_23_stun']
  ];
  console.log(`\n=== BUG-039 KEY ITEMS COMPARISON [${faction.toUpperCase()}] ===`);
  for (const [k, id] of picks) {
    const a = pA[k][id]?.factions?.[faction];
    const b = pB[k][id]?.factions?.[faction];
    if (!a || !b) continue;
    const tag = k[0].toUpperCase();
    console.log(`  [${tag}] ${pA[k][id].name_zh.padEnd(24)} | WC: A=${a.wc.toFixed(1).padStart(4)} B=${b.wc.toFixed(1).padStart(4)} | CC: A=${a.cc.toFixed(1).padStart(4)} B=${b.cc.toFixed(1).padStart(4)}`);
  }
}

printSideBySide('terminids', 'wc', 20);
printSideBySide('terminids', 'cc', 14);
printFocusCheck('terminids');
printSideBySide('automatons', 'wc', 10);
printSideBySide('illuminate', 'wc', 10);
