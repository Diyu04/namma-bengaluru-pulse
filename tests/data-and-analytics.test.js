import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  formatIndianNumber,
  formatCrore,
  formatHour,
  filterStations,
  sortStations,
  getTopStations,
  getJobHubStations,
  getResidentialOriginStations,
  computeStationCongestionStats,
  filterBudgetItems,
  filterStressWards,
  haversineKm,
  computeStationWaterStress,
  getBestAndWorstRideHours,
  compareTwoStations,
  computeTaxRupeeSplit,
  buildCrowdHeatmapMatrix,
  validateBundleIntegrity,
} from '../src/analytics.js';
import { answerLocally, buildGeminiPrompt, askCivicAnalyst } from '../src/analyst.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.resolve(__dirname, '../data/processed/bengaluru_pulse_data.json');
const bundle = JSON.parse(fs.readFileSync(dataPath, 'utf-8'));

test('real dataset bundle passes strict integrity checks including 24h entries & exits', () => {
  const result = validateBundleIntegrity(bundle);
  assert.equal(result.ok, true, `Integrity errors: ${result.errors.join('; ')}`);

  assert.equal(bundle.metro.summary.station_count, 83);
  assert.equal(bundle.metro.summary.rti_entry_rows, 92280);
  assert.equal(bundle.metro.summary.rti_exit_rows, 95616);
  assert.equal(bundle.metro.summary.rti_total_entries, 33837882);
  assert.equal(bundle.metro.summary.tracker_days, 512);
  assert.equal(bundle.budget.summary.total_expenditure_cr, 19927.08);
  assert.equal(bundle.budget.summary.spv_off_budget_cr, 73600);
  assert.equal(bundle.groundwater.summary.critical_ward_count, 80);
});

test('Namma Metro real rankings & line shares match verified RTI totals', () => {
  const top3 = getTopStations(bundle.metro.stations, 3);
  assert.equal(top3[0].name, 'Nadaprabhu Kempegowda Station, Majestic');
  assert.equal(top3[1].name, 'Benniganahalli');
  assert.equal(top3[2].name, 'Indiranagar');
  assert.ok(top3[1].avg_daily_entries > top3[2].avg_daily_entries);

  const sepShares = Object.fromEntries(bundle.metro.line_share_sep.map((x) => [x.key, x.share_pct]));
  assert.equal(sepShares.purple, 50.46);
  assert.equal(sepShares.green, 36.39);
  assert.equal(sepShares.yellow, 7.26);

  const sumShare = bundle.metro.line_share_sep.reduce((a, x) => a + x.share_pct, 0);
  assert.ok(Math.abs(sumShare - 100) < 0.05, `Expected ~100%, got ${sumShare}`);
});

test('morning tidal job hubs and residential origin filters work cleanly', () => {
  const jobHubs = getJobHubStations(bundle.metro.stations, 3000, 5);
  assert.equal(jobHubs[0].name, 'Sri Sathya Sai Hospital');
  assert.equal(jobHubs[0].am_exit_entry_ratio, 10.56);

  const resOrigins = getResidentialOriginStations(bundle.metro.stations, 2000, 5);
  assert.ok(resOrigins[0].am_exit_entry_ratio < 0.25);

  const yellowStations = filterStations(bundle.metro.stations, { line: 'yellow' });
  assert.equal(yellowStations.length, 16);

  const interchanges = filterStations(bundle.metro.stations, { line: 'interchange' });
  assert.equal(interchanges.length, 2);

  const searchMatches = filterStations(bundle.metro.stations, { query: 'benniganahalli' });
  assert.equal(searchMatches.length, 1);
  assert.equal(searchMatches[0].code, 'JTPM');
});

test('Best Time to Ride planner computes quietest window & shift savings accurately', () => {
  const indiranagar = bundle.metro.stations.find((s) => s.name === 'Indiranagar');
  const plan = getBestAndWorstRideHours(indiranagar, 'entries');
  assert.equal(plan.worstHour, 18);
  assert.ok(plan.bestHour >= 7 && plan.bestHour <= 21);
  assert.ok(plan.worstVolume > plan.bestVolume);
  assert.ok(plan.shiftSavingsPct > 0 && plan.shiftSavingsPct < 90);
  assert.ok(plan.quieterMultiple >= 2);
});

test('Area Comparator & IISc Haversine groundwater proximity work on real stations', () => {
  const d = haversineKm(12.9757, 77.5729, 12.9783, 77.6387);
  assert.ok(d > 6 && d < 8, `Expected Majestic-Indiranagar ~7.1km, got ${d}`);

  const whitefield = bundle.metro.stations.find((s) => s.name === 'Whitefield (Kadugodi)');
  const indiranagar = bundle.metro.stations.find((s) => s.name === 'Indiranagar');
  const water = computeStationWaterStress(indiranagar, bundle.groundwater.wards, 3.0);
  assert.ok(water.nearestWard !== null);
  assert.ok(['Critical', 'High', 'Moderate', 'Lower'].includes(water.riskLevel));

  const comp = compareTwoStations(whitefield, indiranagar, bundle.groundwater.wards, bundle.metro.stations);
  assert.equal(comp.a.radarScores.length, 5);
  assert.equal(comp.b.radarScores.length, 5);
  assert.ok(comp.verdict.includes('Indiranagar'));
});

test('Crowd Heatmap matrix and BBMP Tax-Rupee Calculator return exact real figures', () => {
  const matrix = buildCrowdHeatmapMatrix(bundle.metro.stations, { line: 'purple', mode: 'entries', limit: 20 });
  assert.equal(matrix.xLabels.length, 18);
  assert.equal(matrix.yLabels.length, 20);
  assert.equal(matrix.cells.length, 18 * 20);
  assert.ok(matrix.maxVal > 2000);

  const tax = computeTaxRupeeSplit(10000, bundle.budget);
  assert.equal(tax.departments[0].department, 'Public Works');
  assert.ok(tax.departments[0].rupees > 7100 && tax.departments[0].rupees < 7250);
  assert.ok(tax.forestryRupees < tax.streetDogsRupees);
});

test('station congestion stats and formatting utilities are accurate', () => {
  const stats = computeStationCongestionStats(bundle.metro.stations);
  assert.equal(stats.busiest.name, 'Nadaprabhu Kempegowda Station, Majestic');
  assert.equal(stats.quietest.name, 'Beratena Agrahara');
  assert.ok(stats.top10SharePct > 20 && stats.top10SharePct < 40);

  assert.equal(formatIndianNumber(19927), '19,927');
  assert.equal(formatCrore(14249.98, 2), '₹14,249.98 Cr');
  assert.equal(formatHour(9), '9 AM');
  assert.equal(formatHour(18), '6 PM');

  const alphaSorted = sortStations(bundle.metro.stations, 'short_name', 'asc');
  assert.equal(alphaSorted[0].short_name, 'Attiguppe');
});

test('BBMP budget and IISc groundwater filters return exact subsets', () => {
  const forestry = filterBudgetItems(bundle.budget.departments, { query: 'forestry' });
  assert.equal(forestry.length, 1);
  assert.equal(forestry[0].crore, 51.69);
  assert.equal(forestry[0].share_pct, 0.3);

  const westWards = filterStressWards(bundle.groundwater.wards, { corporation: 'West' });
  const northWards = filterStressWards(bundle.groundwater.wards, { corporation: 'North' });
  const eastWards = filterStressWards(bundle.groundwater.wards, { corporation: 'East' });
  assert.equal(westWards.length, 26);
  assert.equal(northWards.length, 21);
  assert.equal(eastWards.length, 10);
});

test('Zero-Key Civic AI Analyst cites exact data rows across all domains', () => {
  const cases = [
    { q: 'Tell me about Benniganahalli', expect: ['26,055', 'JTPM'] },
    { q: 'Which stations have the sharpest morning job-hub surge?', expect: ['Sri Sathya Sai Hospital', '10.56'] },
    { q: 'Compare Purple, Green, and Yellow Line ridership share', expect: ['50.46%', '36.39%', '7.26%'] },
    { q: 'Why is BBMP revenue projection risky?', expect: ['23%', 'Premium FAR'] },
    { q: 'Compare Urban Forestry vs Street Dogs & Tunnel Roads', expect: ['51.69', '60 Cr', '73,600'] },
    { q: 'Which Bengaluru zones have the most IISc groundwater stress wards?', expect: ['West', '26', '58.8%'] },
  ];

  for (const tc of cases) {
    const res = answerLocally(tc.q, bundle);
    assert.equal(res.mode, 'local');
    assert.ok(res.citations.length >= 1, `Expected citations for: ${tc.q}`);
    const fullText = `${res.headline} ${res.answer} ${JSON.stringify(res.citations)}`;
    for (const token of tc.expect) {
      assert.ok(fullText.includes(token), `Expected "${token}" in answer for "${tc.q}"`);
    }
  }
});

test('askCivicAnalyst gracefully handles optional Gemini mode & fallback', async () => {
  const local = await askCivicAnalyst('Compare Purple and Green lines', bundle);
  assert.equal(local.mode, 'local');

  const prompt = buildGeminiPrompt('Compare Purple and Green lines', local);
  assert.ok(prompt.includes('50.46%'));

  const mockSuccess = await askCivicAnalyst('Compare Purple and Green lines', bundle, {
    apiKey: 'demo-key-for-unit-test',
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Purple Line leads at 50.46% vs Green at 36.39%.' }] } }],
      }),
    }),
  });
  assert.equal(mockSuccess.mode, 'gemini');
  assert.ok(mockSuccess.answer.includes('50.46%'));

  const mockFallback = await askCivicAnalyst('Compare Purple and Green lines', bundle, {
    apiKey: 'demo-key-for-unit-test',
    fetchImpl: async () => ({ ok: false, status: 401 }),
  });
  assert.equal(mockFallback.mode, 'local-fallback');
  assert.ok(mockFallback.citations.length >= 1);
});
