/**
 * Minimal, high-impact UI orchestrator for Namma Bengaluru Pulse.
 * Full-bleed 100vh 3D MapLibre stage + focused Apache ECharts visual story + Spotlight AI bar.
 */

import {
  formatIndianNumber,
  formatHour,
  filterStations,
} from './analytics.js?v=4';
import { askCivicAnalyst } from './analyst.js?v=4';
import { createBengaluruMap } from './map.js?v=4';
import {
  renderStationHourlyChart,
  renderSystemHourlyChart,
  renderTicketingTrendChart,
  renderBbmpSankeyChart,
  renderBbmpDepartmentsChart,
  renderBbmpReceiptsChart,
  renderSpvChart,
  renderGroundwaterChart,
} from './charts.js?v=4';

const STORAGE_KEY_GEMINI = 'nbp_gemini_api_key';

const LINE_PILL = {
  purple: { label: 'Purple', bg: 'rgba(192, 132, 252, 0.18)', text: '#E9D5FF', border: 'rgba(192, 132, 252, 0.45)' },
  green: { label: 'Green', bg: 'rgba(52, 211, 153, 0.18)', text: '#A7F3D0', border: 'rgba(52, 211, 153, 0.45)' },
  yellow: { label: 'Yellow', bg: 'rgba(250, 204, 21, 0.18)', text: '#FEF08A', border: 'rgba(250, 204, 21, 0.45)' },
  interchange: { label: 'Interchange', bg: 'rgba(56, 189, 248, 0.18)', text: '#BAE6FD', border: 'rgba(56, 189, 248, 0.45)' },
};

const COMPACT_PROMPTS = [
  { label: '#2 Busiest Station?', q: 'Which metro stations are the busiest and which is #2?' },
  { label: '10.6× Job Surge', q: 'Which stations have the sharpest morning job-hub surge?' },
  { label: 'Purple vs Green vs Yellow', q: 'Compare Purple, Green, and Yellow Line ridership share' },
  { label: 'Trees vs Tunnels', q: 'Compare BBMP Urban Forestry vs Street Dogs & Tunnel Roads' },
  { label: 'Why Budget Risky?', q: 'Why is BBMP revenue projection risky?' },
  { label: 'Water Crisis Zones', q: 'Which Bengaluru zones have the most IISc groundwater stress wards?' },
];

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

function lineBadgesHtml(lines) {
  return lines
    .map((ln) => {
      const m = LINE_PILL[ln] || LINE_PILL.purple;
      return `<span class="pill-line" style="background:${m.bg};color:${m.text};border-color:${m.border}">${m.label}</span>`;
    })
    .join('');
}

async function init() {
  const resp = await fetch('./data/processed/bengaluru_pulse_data.json');
  if (!resp.ok) throw new Error(`Failed to load dataset (HTTP ${resp.status})`);
  const data = await resp.json();

  const state = {
    lineFilter: 'all',
    selectedStation: data.metro.stations[1], // #2 Benniganahalli
    budgetView: 'sankey',
    geminiKey: window.localStorage.getItem(STORAGE_KEY_GEMINI) || '',
  };

  let stationChart = null;
  let mainBudgetChart = null;

  // Populate quick KPIs
  const ms = data.metro.summary;
  document.getElementById('kpi-metro-entries').textContent = `${(ms.rti_total_entries / 1_000_000).toFixed(2)}M`;
  document.getElementById('kpi-peak-day').textContent = `${(ms.tracker_peak_day.total / 1_000_000).toFixed(2)}M`;
  document.getElementById('kpi-line-share').textContent = `${data.metro.line_share_sep[0].share_pct.toFixed(1)}% / ${data.metro.line_share_sep[1].share_pct.toFixed(1)}%`;
  document.getElementById('kpi-ncmc').textContent = `${ms.ncmc_growth_multiple}×`;

  // Populate station quick-jump datalist
  const datalist = document.getElementById('station-datalist');
  datalist.innerHTML = data.metro.stations
    .map((s) => `<option value="${escapeHtml(s.short_name)}"></option>`)
    .join('');

  // 1. 3D MapLibre GL Atlas
  const mapCtrl = createBengaluruMap('bengaluru-map', data, {
    onSelectStation: (station) => {
      state.selectedStation = station;
      renderInspector(station);
    },
  });

  function setLayerUi(mode) {
    document.querySelectorAll('[data-layer-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.layerMode === mode);
    });
  }

  document.querySelectorAll('[data-layer-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.layerMode;
      mapCtrl.setLayerMode(mode);
      setLayerUi(mode);
    });
  });

  document.querySelectorAll('[data-line-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lineFilter = btn.dataset.lineFilter;
      document.querySelectorAll('[data-line-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      const filtered = filterStations(data.metro.stations, { line: state.lineFilter });
      mapCtrl.setSelectedStation(state.selectedStation?.name, filtered);
    });
  });

  const toggle3d = document.getElementById('map-toggle-3d');
  toggle3d.addEventListener('click', () => {
    const next = !mapCtrl.is3DMode();
    mapCtrl.set3DMode(next);
    toggle3d.classList.toggle('active', next);
    toggle3d.textContent = next ? '3D' : '2D';
  });

  document.getElementById('map-reset-view').addEventListener('click', () => {
    mapCtrl.resetView();
  });

  // Floating Station Inspector
  function renderInspector(station) {
    const box = document.getElementById('station-inspector-body');
    box.innerHTML = `
      <div class="insp-top">
        <div>
          <div class="insp-rank">RANK #${station.rank} / 83 · ${escapeHtml(station.code)}</div>
          <h2 class="insp-name">${escapeHtml(station.short_name)}</h2>
        </div>
        <div>${lineBadgesHtml(station.lines)}</div>
      </div>
      <div class="insp-stats">
        <div class="ist">
          <div class="ist-v">${formatIndianNumber(station.avg_daily_entries)}</div>
          <div class="ist-l">Daily Avg</div>
        </div>
        <div class="ist">
          <div class="ist-v">${station.am_exit_entry_ratio.toFixed(2)}×</div>
          <div class="ist-l">AM Exit/In</div>
        </div>
        <div class="ist">
          <div class="ist-v">${formatHour(station.peak_hour)}</div>
          <div class="ist-l">Peak Hr</div>
        </div>
      </div>
      <div id="station-hourly-chart" class="echart-mini"></div>
    `;
    stationChart = renderStationHourlyChart(
      document.getElementById('station-hourly-chart'),
      station,
      stationChart,
    );
  }

  // Station jump input
  const jumpInput = document.getElementById('station-jump-input');
  jumpInput.addEventListener('change', () => {
    const val = jumpInput.value.trim().toLowerCase();
    if (!val) return;
    const match = data.metro.stations.find(
      (s) => s.short_name.toLowerCase() === val || s.name.toLowerCase().includes(val) || s.code.toLowerCase() === val,
    );
    if (!match) return;
    state.selectedStation = match;
    const filtered = filterStations(data.metro.stations, { line: state.lineFilter });
    mapCtrl.focusStation(match, filtered);
    setLayerUi(mapCtrl.getLayerMode());
    renderInspector(match);
  });

  // 3 One-Tap Story Camera Presets
  document.getElementById('preset-benniganahalli').addEventListener('click', () => {
    const st = data.metro.stations.find((s) => s.name === 'Benniganahalli');
    if (!st) return;
    state.selectedStation = st;
    mapCtrl.focusStation(st, data.metro.stations);
    setLayerUi(mapCtrl.getLayerMode());
    renderInspector(st);
  });

  document.getElementById('preset-sai').addEventListener('click', () => {
    const st = data.metro.stations.find((s) => s.name === 'Sri Sathya Sai Hospital');
    if (!st) return;
    state.selectedStation = st;
    mapCtrl.focusStation(st, data.metro.stations);
    setLayerUi(mapCtrl.getLayerMode());
    renderInspector(st);
  });

  document.getElementById('preset-water').addEventListener('click', () => {
    mapCtrl.setLayerMode('water');
    setLayerUi('water');
    mapCtrl.resetView();
  });

  // 2. Act 2 & Act 3 Apache ECharts Visuals
  renderSystemHourlyChart(document.getElementById('chart-system-hourly'), data.metro.system_hourly);
  renderTicketingTrendChart(document.getElementById('chart-ticketing'), data.metro.monthly_tracker);
  renderSpvChart(document.getElementById('chart-bbmp-spv'), data.budget.spv_megaprojects);
  renderGroundwaterChart(document.getElementById('chart-groundwater'), data.groundwater.by_corporation);

  function renderMainBudgetVisual(view) {
    const el = document.getElementById('chart-bbmp-main');
    if (mainBudgetChart) {
      mainBudgetChart.dispose();
      mainBudgetChart = null;
    }
    if (view === 'sankey') {
      mainBudgetChart = renderBbmpSankeyChart(el, data.budget);
    } else if (view === 'treemap') {
      mainBudgetChart = renderBbmpDepartmentsChart(el, data.budget.departments);
    } else {
      mainBudgetChart = renderBbmpReceiptsChart(el, data.budget.receipts_history, 'osr');
    }
  }

  document.querySelectorAll('[data-budget-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.budgetView = btn.dataset.budgetView;
      document.querySelectorAll('[data-budget-view]').forEach((b) => b.classList.toggle('active', b === btn));
      renderMainBudgetVisual(state.budgetView);
    });
  });

  // 3. Act 4 Minimal Spotlight AI Analyst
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

  async function runQuery(question) {
    aiInput.value = question;
    const res = await askCivicAnalyst(question, data, { apiKey: state.geminiKey });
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

  aiForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runQuery(aiInput.value);
  });

  chipsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.prompt-chip');
    if (btn) runQuery(btn.dataset.q);
  });

  // Compact Source Links in Footer
  const sourceLabels = [
    { key: 'station-hourly.csv.zip', label: 'BMRCL RTI (Aug–Sep 2025)' },
    { key: 'bmrcl-gtfs-stops.txt', label: 'BMRCL GTFS' },
    { key: 'NammaMetro_Ridership_Dataset.csv', label: 'Daily Tracker (512d)' },
    { key: 'Janaagraha_BBMP_Budget_2025_26.pdf', label: 'BBMP Budget 2025–26' },
    { key: 'bangalore-iisc-stress-wards-2025.json', label: 'IISc Water Report (Jan 2025)' },
  ];
  document.getElementById('sources-strip').innerHTML = sourceLabels
    .map((item) => {
      const src = data.sources[item.key];
      return src
        ? `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label)}</a>`
        : '';
    })
    .join('');

  // Initial renders
  syncKeyUi();
  renderInspector(state.selectedStation);
  renderMainBudgetVisual('sankey');
  runQuery(COMPACT_PROMPTS[0].q);

  if (window.lucide) window.lucide.createIcons();
}

init().catch((err) => {
  console.error('Namma Bengaluru Pulse init error:', err);
  const b = document.getElementById('error-banner');
  if (b) {
    b.textContent = `Dataset error: ${err.message}`;
    b.classList.remove('hidden');
  }
});
