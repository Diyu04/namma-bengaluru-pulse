/**
 * Namma Bengaluru Pulse — 5-Tab Hash-Routed Interactive Civic App
 * Tabs: #pulse | #compare | #crowds | #civic | #ask
 */

import {
  formatIndianNumber,
  formatHour,
  getBestAndWorstRideHours,
  computeStationWaterStress,
  compareTwoStations,
  computeTaxRupeeSplit,
  buildCrowdHeatmapMatrix,
} from './analytics.js?v=6';
import { askCivicAnalyst } from './analyst.js?v=6';
import { createBengaluruPulseMap } from './map.js?v=6';
import {
  renderStationFingerprintChart,
  renderCompareRadarChart,
  renderCompareHourlyChart,
  renderCrowdHeatmapChart,
  renderBbmpTreemapChart,
  renderWaterCorpChart,
  resizeAllCharts,
} from './echarts-viz.js?v=6';

const STORAGE_KEY_GEMINI = 'nbp_gemini_api_key';
const STORAGE_KEY_THEME = 'nbp_theme';
const VALID_TABS = ['pulse', 'compare', 'crowds', 'civic', 'ask'];

const COMPACT_PROMPTS = [
  { label: '#2 Busiest Station?', q: 'Which metro stations are the busiest and which is #2?' },
  { label: '10.6× Job Surge', q: 'Which stations have the sharpest morning job-hub surge?' },
  { label: 'Purple vs Green vs Yellow', q: 'Compare Purple, Green, and Yellow Line ridership share' },
  { label: 'Trees vs Tunnels', q: 'Compare BBMP Urban Forestry vs Street Dogs & Tunnel Roads' },
  { label: 'Why Budget Risky?', q: 'Why is BBMP revenue projection risky?' },
  { label: 'Water Crisis Zones', q: 'Which Bengaluru zones have the most IISc groundwater stress wards?' },
];

const aqiCache = new Map();

async function fetchLiveAqi(lat, lng) {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (aqiCache.has(key)) return aqiCache.get(key);
  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${lat.toFixed(4)}&longitude=${lng.toFixed(4)}&current=us_aqi,pm2_5,pm10`;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    const cur = j.current || {};
    const out = {
      aqi: cur.us_aqi ?? null,
      pm25: cur.pm2_5 ?? null,
      pm10: cur.pm10 ?? null,
    };
    aqiCache.set(key, out);
    return out;
  } catch {
    return { aqi: null, pm25: null, pm10: null };
  }
}

function aqiBadgeHtml(aqiObj) {
  if (!aqiObj || aqiObj.aqi === null) return '<span class="aqi-pill">Live AQI …</span>';
  const v = Math.round(aqiObj.aqi);
  const cls = v > 100 ? 'aqi-bad' : v > 50 ? 'aqi-mod' : '';
  return `<span class="aqi-pill ${cls}">AQI ${v} · PM2.5 ${aqiObj.pm25}</span>`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBoldMarkdown(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

function phaseLabel(h) {
  if (h >= 8 && h <= 10) return 'MORNING SURGE';
  if (h >= 17 && h <= 19) return 'EVENING CRUSH';
  if (h >= 11 && h <= 16) return 'MIDDAY FLOW';
  if (h >= 20) return 'LATE RETURN';
  return 'EARLY COMMUTE';
}

async function init() {
  const resp = await fetch('./data/processed/bengaluru_pulse_data.json');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();

  const stations = data.metro.stations;
  const sortedByName = [...stations].sort((a, b) => a.short_name.localeCompare(b.short_name));

  const state = {
    theme: window.localStorage.getItem(STORAGE_KEY_THEME) || 'dark',
    activeTab: 'pulse',
    selectedStation: stations.find((s) => s.name === 'Benniganahalli') || stations[0],
    compareA: stations.find((s) => s.name === 'Whitefield (Kadugodi)') || stations[0],
    compareB: stations.find((s) => s.name === 'Indiranagar') || stations[2],
    plannerStation: stations.find((s) => s.name === 'Indiranagar') || stations[2],
    crowdMode: 'entries',
    heatLine: 'all',
    taxAmount: 10000,
    includeSpv: false,
    treeView: 'treemap',
    geminiKey: window.localStorage.getItem(STORAGE_KEY_GEMINI) || '',
  };

  let fpChart = null;
  let radarChart = null;
  let compareHourlyChart = null;
  let heatChart = null;
  let treeChart = null;
  let waterCorpChart = null;

  // Apply saved theme immediately
  document.documentElement.setAttribute('data-theme', state.theme);

  // Populate station datalists & dropdowns
  document.getElementById('all-stations-list').innerHTML = stations
    .map((s) => `<option value="${escapeHtml(s.short_name)}"></option>`)
    .join('');

  const optionsHtml = sortedByName
    .map((s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.short_name)} (#${s.rank})</option>`)
    .join('');

  const selA = document.getElementById('compare-a');
  const selB = document.getElementById('compare-b');
  const selPlan = document.getElementById('planner-station');
  selA.innerHTML = optionsHtml;
  selB.innerHTML = optionsHtml;
  selPlan.innerHTML = optionsHtml;
  selA.value = state.compareA.name;
  selB.value = state.compareB.name;
  selPlan.value = state.plannerStation.name;

  // ==========================================================
  // TAB 1 (#pulse): 24-HOUR LIVING DECK.GL PULSE
  // ==========================================================
  const clockTimeEl = document.getElementById('clock-time');
  const clockPhaseEl = document.getElementById('clock-phase');
  const liveRidersEl = document.getElementById('live-riders-hr');
  const hourSlider = document.getElementById('hour-slider');
  const playBtn = document.getElementById('play-toggle-btn');

  function syncClockUi(hrFloat) {
    const h = Math.max(5, Math.min(23, Math.floor(hrFloat)));
    clockTimeEl.textContent = `${String(h).padStart(2, '0')}:00`;
    clockPhaseEl.textContent = phaseLabel(h);
    const sys = data.metro.system_hourly[h];
    if (sys) liveRidersEl.textContent = formatIndianNumber(sys.avg_entries);
    if (document.activeElement !== hourSlider) hourSlider.value = String(hrFloat.toFixed(2));
    if (fpChart && !fpChart.isDisposed()) {
      const idx = Math.max(0, Math.min(18, h - 5));
      fpChart.setOption({ series: [{ markLine: { data: [{ xAxis: idx }] } }] });
    }
  }

  const mapCtrl = createBengaluruPulseMap('bengaluru-map', data, {
    initialTheme: state.theme,
    onSelectStation: (st) => {
      state.selectedStation = st;
      renderPulseStationCard(st);
    },
    onHourTick: (hr) => syncClockUi(hr),
  });

  async function renderPulseStationCard(st) {
    const ride = getBestAndWorstRideHours(st, 'entries');
    const water = computeStationWaterStress(st, data.groundwater.wards, 3.0);
    const host = document.getElementById('pulse-station-body');

    host.innerHTML = `
      <div class="st-head">
        <div>
          <div class="st-rank">RANK #${st.rank}/83 · ${escapeHtml(st.code)} · ${escapeHtml(st.commuter_profile)}</div>
          <h2 class="st-name">${escapeHtml(st.short_name)}</h2>
        </div>
        <div id="pulse-aqi-slot"><span class="aqi-pill">AQI …</span></div>
      </div>
      <div class="fp-pills">
        <div class="fp-box">
          <div class="fp-l">Best Time to Ride</div>
          <div class="fp-v text-green">${formatHour(ride.bestHour)} (${formatIndianNumber(ride.bestVolume)}/h)</div>
        </div>
        <div class="fp-box">
          <div class="fp-l">Peak Crush Hour</div>
          <div class="fp-v text-coral">${formatHour(ride.worstHour)} (${formatIndianNumber(ride.worstVolume)}/h)</div>
        </div>
      </div>
      <div id="pulse-fp-chart" class="echart-fp"></div>
      <div class="fp-actions">
        <button type="button" id="fp-compare-btn" class="fp-btn fp-btn-primary">Compare This Area →</button>
        <button type="button" id="fp-water-btn" class="fp-btn">${water.nearbyCount} Water Wards (&lt;3km)</button>
      </div>
    `;

    fpChart = renderStationFingerprintChart(
      document.getElementById('pulse-fp-chart'),
      st,
      mapCtrl.getHour(),
      state.theme,
      fpChart,
    );

    document.getElementById('fp-compare-btn').addEventListener('click', () => {
      state.compareA = st;
      selA.value = st.name;
      if (state.compareB.name === st.name) {
        state.compareB = stations.find((x) => x.name !== st.name) || stations[0];
        selB.value = state.compareB.name;
      }
      switchTab('compare');
    });

    document.getElementById('fp-water-btn').addEventListener('click', () => {
      mapCtrl.setLayerMode('both');
      document.querySelectorAll('[data-layer-mode]').forEach((b) => b.classList.toggle('active', b.dataset.layerMode === 'both'));
    });

    const aqi = await fetchLiveAqi(st.lat, st.lng);
    const slot = document.getElementById('pulse-aqi-slot');
    if (slot && state.selectedStation.name === st.name) {
      slot.innerHTML = aqiBadgeHtml(aqi);
    }
  }

  hourSlider.addEventListener('input', () => {
    mapCtrl.setPlaying(false);
    playBtn.innerHTML = '<i data-lucide="play" class="ico"></i>';
    if (window.lucide) window.lucide.createIcons();
    mapCtrl.setHour(Number(hourSlider.value));
  });

  playBtn.addEventListener('click', () => {
    const next = !mapCtrl.isPlaying();
    mapCtrl.setPlaying(next);
    playBtn.innerHTML = `<i data-lucide="${next ? 'pause' : 'play'}" class="ico"></i>`;
    if (window.lucide) window.lucide.createIcons();
  });

  document.querySelectorAll('[data-layer-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.layerMode;
      mapCtrl.setLayerMode(m);
      document.querySelectorAll('[data-layer-mode]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  const colorModeBtn = document.getElementById('color-mode-btn');
  colorModeBtn.addEventListener('click', () => {
    const next = mapCtrl.getColorMode() === 'tide' ? 'line' : 'tide';
    mapCtrl.setColorMode(next);
    colorModeBtn.textContent = next === 'tide' ? 'Lines View' : 'Tide View';
  });

  const pulseSearch = document.getElementById('pulse-station-search');
  pulseSearch.addEventListener('change', () => {
    const q = pulseSearch.value.trim().toLowerCase();
    const st = stations.find((s) => s.short_name.toLowerCase() === q || s.name.toLowerCase().includes(q) || s.code.toLowerCase() === q);
    if (!st) return;
    state.selectedStation = st;
    mapCtrl.focusStation(st);
    renderPulseStationCard(st);
  });

  // ==========================================================
  // TAB 2 (#compare): COMPARE ANY 2 BENGALURU AREAS
  // ==========================================================
  function getCompareShareUrl() {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}#compare?a=${encodeURIComponent(state.compareA.code)}&b=${encodeURIComponent(state.compareB.code)}`;
  }

  function updateShareLinks(verdictText) {
    const shareUrl = getCompareShareUrl();
    const xBtn = document.getElementById('share-x-btn');
    const liBtn = document.getElementById('share-li-btn');
    const tweetText = `${state.compareA.short_name} vs ${state.compareB.short_name} on Namma Bengaluru Pulse: ${verdictText}`;
    if (xBtn) {
      xBtn.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}&url=${encodeURIComponent(shareUrl)}`;
    }
    if (liBtn) {
      liBtn.href = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareUrl)}`;
    }
  }

  async function renderCompareTab() {
    const comp = compareTwoStations(state.compareA, state.compareB, data.groundwater.wards, stations);
    document.getElementById('compare-verdict').textContent = comp.verdict;
    updateShareLinks(comp.verdict);
    if (state.activeTab === 'compare') {
      const targetHash = `#compare?a=${encodeURIComponent(state.compareA.code)}&b=${encodeURIComponent(state.compareB.code)}`;
      if (window.location.hash !== targetHash) window.history.replaceState(null, '', targetHash);
    }

    const renderAreaCard = (side, cls, slotId) => {
      const s = side.station;
      return `
        <article class="card area-card ${cls}">
          <div class="ac-top">
            <div>
              <div class="card-tag">RANK #${s.rank} · ${escapeHtml(s.lines.join(' + ').toUpperCase())} LINE</div>
              <h3 class="ac-name">${escapeHtml(s.short_name)}</h3>
            </div>
            <div id="${slotId}"><span class="aqi-pill">Live AQI …</span></div>
          </div>
          <div class="ac-grid">
            <div class="ac-stat">
              <div class="ac-l">Daily Metro Riders</div>
              <div class="ac-v">${formatIndianNumber(s.avg_daily_entries)}</div>
              <div class="ac-s">${formatIndianNumber(s.avg_weekday_entries)} weekday</div>
            </div>
            <div class="ac-stat">
              <div class="ac-l">Commute DNA (7–10 AM)</div>
              <div class="ac-v">${s.am_exit_entry_ratio.toFixed(2)}×</div>
              <div class="ac-s">${escapeHtml(s.commuter_profile)}</div>
            </div>
            <div class="ac-stat">
              <div class="ac-l">Best / Worst Ride Hour</div>
              <div class="ac-v"><span class="text-green">${formatHour(side.ride.bestHour)}</span> / <span class="text-coral">${formatHour(side.ride.worstHour)}</span></div>
              <div class="ac-s">Shift 1h → ${side.ride.shiftSavingsPct}% calmer</div>
            </div>
            <div class="ac-stat">
              <div class="ac-l">IISc Water Stress (&lt;3km)</div>
              <div class="ac-v">${side.water.nearbyCount} wards (${side.water.riskLevel})</div>
              <div class="ac-s">Nearest: ${escapeHtml(side.water.nearestWard?.bbmp_ward_name || '—')} (${side.water.nearestWard?.distance_km ?? '—'} km)</div>
            </div>
          </div>
        </article>
      `;
    };

    document.getElementById('compare-cards').innerHTML =
      renderAreaCard(comp.a, 'area-a', 'cmp-aqi-a') +
      renderAreaCard(comp.b, 'area-b', 'cmp-aqi-b');

    radarChart = renderCompareRadarChart(document.getElementById('chart-compare-radar'), comp, state.theme, radarChart);
    compareHourlyChart = renderCompareHourlyChart(document.getElementById('chart-compare-hourly'), state.compareA, state.compareB, state.theme, compareHourlyChart);

    const [aqiA, aqiB] = await Promise.all([
      fetchLiveAqi(state.compareA.lat, state.compareA.lng),
      fetchLiveAqi(state.compareB.lat, state.compareB.lng),
    ]);
    const elA = document.getElementById('cmp-aqi-a');
    const elB = document.getElementById('cmp-aqi-b');
    if (elA) elA.innerHTML = aqiBadgeHtml(aqiA);
    if (elB) elB.innerHTML = aqiBadgeHtml(aqiB);
  }

  selA.addEventListener('change', () => {
    state.compareA = stations.find((s) => s.name === selA.value) || stations[0];
    renderCompareTab();
  });

  selB.addEventListener('change', () => {
    state.compareB = stations.find((s) => s.name === selB.value) || stations[1];
    renderCompareTab();
  });

  document.querySelectorAll('[data-pair]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [na, nb] = btn.dataset.pair.split('|');
      const sa = stations.find((s) => s.name === na);
      const sb = stations.find((s) => s.name === nb);
      if (sa && sb) {
        state.compareA = sa;
        state.compareB = sb;
        selA.value = sa.name;
        selB.value = sb.name;
        renderCompareTab();
      }
    });
  });

  const copyVerdictBtn = document.getElementById('copy-verdict-btn');
  copyVerdictBtn.addEventListener('click', async () => {
    const txt = `${document.getElementById('compare-verdict').textContent} ${getCompareShareUrl()}`;
    try {
      await navigator.clipboard.writeText(txt);
      copyVerdictBtn.textContent = 'Copied!';
      setTimeout(() => { copyVerdictBtn.innerHTML = '<i data-lucide="copy" class="ico"></i> Copy'; if (window.lucide) window.lucide.createIcons(); }, 1600);
    } catch {
      copyVerdictBtn.textContent = 'Ready to share';
    }
  });

  // ==========================================================
  // TAB 3 (#crowds): BEST TIME TO RIDE PLANNER & HEATMAP
  // ==========================================================
  function renderCrowdsTab() {
    const plan = getBestAndWorstRideHours(state.plannerStation, state.crowdMode);
    document.getElementById('planner-result').innerHTML = `
      <div class="ptile">
        <div class="ptile-l">Sweet Spot (Least Crowded)</div>
        <div class="ptile-v text-green">${formatHour(plan.bestHour)}</div>
        <div class="ptile-s">${formatIndianNumber(plan.bestVolume)}/hr (${plan.quieterMultiple}× calmer than peak)</div>
      </div>
      <div class="ptile">
        <div class="ptile-l">Avoid Crush Hour</div>
        <div class="ptile-v text-coral">${formatHour(plan.worstHour)}</div>
        <div class="ptile-s">${formatIndianNumber(plan.worstVolume)} riders/hr</div>
      </div>
      <div class="ptile">
        <div class="ptile-l">Shift by 1 Hour → ${formatHour(plan.betterShiftHour)}</div>
        <div class="ptile-v text-cyan">-${plan.shiftSavingsPct}% crowd</div>
        <div class="ptile-s">Drops to ${formatIndianNumber(plan.betterShiftVol)}/hr</div>
      </div>
    `;

    const matrix = buildCrowdHeatmapMatrix(stations, { line: state.heatLine, mode: state.crowdMode, limit: 25 });
    heatChart = renderCrowdHeatmapChart(
      document.getElementById('chart-crowd-heatmap'),
      matrix,
      state.theme,
      {
        onSelectStation: (st) => {
          state.plannerStation = st;
          selPlan.value = st.name;
          renderCrowdsTab();
        },
      },
      heatChart,
    );
  }

  selPlan.addEventListener('change', () => {
    state.plannerStation = stations.find((s) => s.name === selPlan.value) || stations[0];
    renderCrowdsTab();
  });

  document.querySelectorAll('[data-crowd-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.crowdMode = btn.dataset.crowdMode;
      document.querySelectorAll('[data-crowd-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCrowdsTab();
    });
  });

  document.querySelectorAll('[data-heat-line]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.heatLine = btn.dataset.heatLine;
      document.querySelectorAll('[data-heat-line]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCrowdsTab();
    });
  });

  // ==========================================================
  // TAB 4 (#civic): TAX-RUPEE CALCULATOR + TREEMAP/SUNBURST
  // ==========================================================
  function renderTaxCalculator() {
    const split = computeTaxRupeeSplit(state.taxAmount, data.budget);
    const barColors = ['#38BDF8', '#10B981', '#818CF8', '#A855F7', '#F43F5E', '#2DD4BF', '#22C55E', '#EAB308', '#FB923C', '#E11D48'];
    const shown = [split.departments[0], split.departments[1], split.departments[3], split.departments[4], split.departments[8], split.departments[9]];

    document.getElementById('tax-split-bars').innerHTML = shown
      .map((d, i) => {
        const w = Math.max(1.2, (d.share_pct / 72) * 100);
        return `
          <div class="tb-row">
            <span class="tb-name">${escapeHtml(d.department)}</span>
            <div class="tb-track"><div class="tb-fill" style="width:${w}%;background:${barColors[i]}"></div></div>
            <span class="mono tb-val">₹${formatIndianNumber(d.rupees)}</span>
          </div>`;
      })
      .join('');

    document.getElementById('tax-shock-note').innerHTML =
      `Out of your <strong>₹${formatIndianNumber(split.amountInr)}</strong> tax, only <strong>₹${split.forestryRupees.toFixed(0)}</strong> goes to <strong>Urban Forestry</strong> — less than <strong>₹${split.streetDogsRupees.toFixed(0)}</strong> for street dog maintenance.`;
  }

  function renderCivicTab() {
    renderTaxCalculator();
    waterCorpChart = renderWaterCorpChart(document.getElementById('chart-water-corp'), data.groundwater, state.theme, waterCorpChart);
    document.getElementById('treemap-title').textContent = state.includeSpv
      ? 'BBMP (₹19,927 Cr) Dwarfed by Off-Budget SPV (₹73,600 Cr)'
      : 'BBMP Annual Outlay: ₹19,927 Crore (72% Public Works, 0.3% Forestry)';
    treeChart = renderBbmpTreemapChart(
      document.getElementById('chart-bbmp-treemap'),
      data.budget,
      { includeSpv: state.includeSpv, view: state.treeView, theme: state.theme },
      treeChart,
    );
  }

  const taxInput = document.getElementById('tax-amount-input');
  taxInput.addEventListener('input', () => {
    state.taxAmount = Number(taxInput.value) || 0;
    renderTaxCalculator();
  });

  document.querySelectorAll('[data-tax]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.taxAmount = Number(btn.dataset.tax);
      taxInput.value = String(state.taxAmount);
      document.querySelectorAll('[data-tax]').forEach((b) => b.classList.toggle('active', b === btn));
      renderTaxCalculator();
    });
  });

  document.querySelectorAll('[data-spv-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.includeSpv = btn.dataset.spvMode === 'on';
      document.querySelectorAll('[data-spv-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCivicTab();
    });
  });

  document.querySelectorAll('[data-tree-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.treeView = btn.dataset.treeView;
      document.querySelectorAll('[data-tree-view]').forEach((b) => b.classList.toggle('active', b === btn));
      renderCivicTab();
    });
  });

  // ==========================================================
  // TAB 5 (#ask): GROUNDED CIVIC AI ANALYST
  // ==========================================================
  const chipsEl = document.getElementById('ai-prompt-chips');
  chipsEl.innerHTML = COMPACT_PROMPTS.map(
    (p) => `<button type="button" class="prompt-chip" data-q="${escapeHtml(p.q)}">${escapeHtml(p.label)}</button>`,
  ).join('');

  const aiForm = document.getElementById('ai-form');
  const aiInput = document.getElementById('ai-input');
  const aiOutput = document.getElementById('ai-output');
  const keyBtn = document.getElementById('gemini-toggle-btn');
  const keyDrawer = document.getElementById('gemini-key-drawer');
  const keyInput = document.getElementById('gemini-key-input');

  function syncKeyUi() {
    keyBtn.classList.toggle('key-active', Boolean(state.geminiKey));
    keyInput.value = state.geminiKey;
  }

  keyBtn.addEventListener('click', () => keyDrawer.classList.toggle('hidden'));
  document.getElementById('gemini-save-btn').addEventListener('click', () => {
    state.geminiKey = keyInput.value.trim();
    if (state.geminiKey) window.localStorage.setItem(STORAGE_KEY_GEMINI, state.geminiKey);
    else window.localStorage.removeItem(STORAGE_KEY_GEMINI);
    syncKeyUi();
    keyDrawer.classList.add('hidden');
  });
  document.getElementById('gemini-clear-btn').addEventListener('click', () => {
    state.geminiKey = '';
    window.localStorage.removeItem(STORAGE_KEY_GEMINI);
    syncKeyUi();
  });

  async function runQuery(q) {
    aiInput.value = q;
    const res = await askCivicAnalyst(q, data, { apiKey: state.geminiKey });
    const mode = res.mode === 'gemini' ? 'GEMINI 2.0 FLASH · GROUNDED' : 'ZERO-KEY LOCAL ENGINE · CITED ROWS';
    const cites = res.citations
      .slice(0, 4)
      .map((c) => `<div class="cite-pill"><strong>${escapeHtml(c.row)}</strong><span>${escapeHtml(c.metric)}</span></div>`)
      .join('');
    aiOutput.innerHTML = `
      <div class="ai-answer-card">
        <div class="ai-answer-meta">${mode}</div>
        <h3 class="ai-answer-headline">${escapeHtml(res.headline)}</h3>
        <p class="ai-answer-text">${renderBoldMarkdown(res.answer)}</p>
        <div class="ai-cite-grid">${cites}</div>
      </div>
    `;
  }

  aiForm.addEventListener('submit', (e) => { e.preventDefault(); runQuery(aiInput.value); });
  chipsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.prompt-chip');
    if (btn) runQuery(btn.dataset.q);
  });

  const srcList = [
    { key: 'station-hourly.csv.zip', label: 'BMRCL RTI (187,896 rows)' },
    { key: 'bmrcl-gtfs-stops.txt', label: 'BMRCL GTFS' },
    { key: 'Janaagraha_BBMP_Budget_2025_26.pdf', label: 'BBMP Budget 2025–26' },
    { key: 'bangalore-iisc-stress-wards-2025.json', label: 'IISc Water Report (Jan 2025)' },
  ];
  document.getElementById('sources-strip').innerHTML =
    srcList.map((x) => `<a href="${escapeHtml(data.sources[x.key].url)}" target="_blank" rel="noopener noreferrer">${x.label}</a>`).join('') +
    '<a href="https://open-meteo.com/en/docs/air-quality-api" target="_blank" rel="noopener noreferrer">Open-Meteo Live AQI</a>';

  // ==========================================================
  // HASH ROUTER & DARK/LIGHT THEME TOGGLE
  // ==========================================================
  function parseHash() {
    const raw = window.location.hash.replace(/^#/, '');
    const [tabPart, queryPart] = raw.split('?');
    const tab = VALID_TABS.includes(tabPart) ? tabPart : 'pulse';
    const params = new URLSearchParams(queryPart || '');
    return { tab, params };
  }

  function applyCompareParams(params) {
    const codeA = params.get('a');
    const codeB = params.get('b');
    if (codeA) {
      const sa = stations.find((s) => s.code.toLowerCase() === codeA.toLowerCase() || s.short_name.toLowerCase() === codeA.toLowerCase());
      if (sa) { state.compareA = sa; selA.value = sa.name; }
    }
    if (codeB) {
      const sb = stations.find((s) => s.code.toLowerCase() === codeB.toLowerCase() || s.short_name.toLowerCase() === codeB.toLowerCase());
      if (sb) { state.compareB = sb; selB.value = sb.name; }
    }
  }

  function switchTab(tabName) {
    const target = VALID_TABS.includes(tabName) ? tabName : 'pulse';
    state.activeTab = target;
    if (target !== 'compare' && window.location.hash !== `#${target}`) {
      window.history.replaceState(null, '', `#${target}`);
    }

    document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('active', p.dataset.panel === target));
    document.querySelectorAll('[data-tab]').forEach((a) => a.classList.toggle('active', a.dataset.tab === target));

    if (target === 'pulse') {
      setTimeout(() => { mapCtrl.resize(); resizeAllCharts(); }, 40);
    } else if (target === 'compare') {
      renderCompareTab();
      setTimeout(resizeAllCharts, 40);
    } else if (target === 'crowds') {
      renderCrowdsTab();
      setTimeout(resizeAllCharts, 40);
    } else if (target === 'civic') {
      renderCivicTab();
      setTimeout(resizeAllCharts, 40);
    }
  }

  window.addEventListener('hashchange', () => {
    const { tab, params } = parseHash();
    if (tab === 'compare') applyCompareParams(params);
    switchTab(tab);
  });

  document.querySelectorAll('[data-tab]').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      switchTab(a.dataset.tab);
    });
  });

  const themeBtn = document.getElementById('theme-toggle');
  function syncThemeIcon() {
    themeBtn.innerHTML = `<i data-lucide="${state.theme === 'dark' ? 'sun' : 'moon'}" class="ico"></i>`;
    if (window.lucide) window.lucide.createIcons();
  }

  themeBtn.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    window.localStorage.setItem(STORAGE_KEY_THEME, state.theme);
    syncThemeIcon();
    mapCtrl.setTheme(state.theme);
    renderPulseStationCard(state.selectedStation);
    if (state.activeTab === 'compare') renderCompareTab();
    if (state.activeTab === 'crowds') renderCrowdsTab();
    if (state.activeTab === 'civic') renderCivicTab();
  });

  // Boot
  syncThemeIcon();
  syncKeyUi();
  syncClockUi(9);
  renderPulseStationCard(state.selectedStation);
  runQuery(COMPACT_PROMPTS[0].q);

  const initRoute = parseHash();
  if (initRoute.tab === 'compare') applyCompareParams(initRoute.params);
  switchTab(initRoute.tab);
  if (window.lucide) window.lucide.createIcons();
}

init().catch((err) => {
  console.error('Namma Bengaluru Pulse init error:', err);
  const b = document.getElementById('error-banner');
  if (b) {
    b.textContent = `App error: ${err.message}`;
    b.classList.remove('hidden');
  }
});
