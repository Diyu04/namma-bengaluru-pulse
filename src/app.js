/**
 * Main orchestrator for Namma Bengaluru Pulse (Deck.gl Animated 24h Pulse + D3.js Data Art).
 */

import { formatIndianNumber, formatHour } from './analytics.js?v=5';
import { askCivicAnalyst } from './analyst.js?v=5';
import { createBengaluruPulseMap } from './map.js?v=5';
import {
  renderStationSparkline,
  renderCommuterRidgeline,
  renderBudgetAlluvial,
  renderBudgetBubbleShock,
  renderWaterUnitMatrix,
  renderTicketingD3,
} from './d3viz.js?v=5';

const STORAGE_KEY_GEMINI = 'nbp_gemini_api_key';

const LINE_PILL = {
  purple: { label: 'Purple', bg: 'rgba(192,132,252,0.18)', text: '#E9D5FF', border: 'rgba(192,132,252,0.45)' },
  green: { label: 'Green', bg: 'rgba(52,211,153,0.18)', text: '#A7F3D0', border: 'rgba(52,211,153,0.45)' },
  yellow: { label: 'Yellow', bg: 'rgba(250,204,21,0.18)', text: '#FEF08A', border: 'rgba(250,204,21,0.45)' },
  interchange: { label: 'Interchange', bg: 'rgba(56,189,248,0.18)', text: '#BAE6FD', border: 'rgba(56,189,248,0.45)' },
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

function phaseForHour(h) {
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

  const state = {
    selectedStation: data.metro.stations[1], // #2 Benniganahalli
    geminiKey: window.localStorage.getItem(STORAGE_KEY_GEMINI) || '',
  };

  let sparkCtrl = null;

  const ms = data.metro.summary;
  document.getElementById('kpi-entries').textContent = `${(ms.rti_total_entries / 1_000_000).toFixed(2)}M`;
  document.getElementById('kpi-peak').textContent = `${(ms.tracker_peak_day.total / 1_000_000).toFixed(2)}M`;

  document.getElementById('station-datalist').innerHTML = data.metro.stations
    .map((s) => `<option value="${escapeHtml(s.short_name)}"></option>`)
    .join('');

  const clockTimeEl = document.getElementById('clock-time');
  const clockPhaseEl = document.getElementById('clock-phase');
  const liveRidersEl = document.getElementById('live-riders-hr');
  const hourSlider = document.getElementById('hour-slider');
  const playBtn = document.getElementById('play-toggle-btn');

  function syncClockUi(hrFloat) {
    const h = Math.max(5, Math.min(23, Math.floor(hrFloat)));
    clockTimeEl.textContent = `${String(h).padStart(2, '0')}:00`;
    clockPhaseEl.textContent = phaseForHour(h);
    const sysRow = data.metro.system_hourly[h];
    if (sysRow) liveRidersEl.textContent = formatIndianNumber(sysRow.avg_entries);
    if (document.activeElement !== hourSlider) hourSlider.value = String(hrFloat.toFixed(2));
    if (sparkCtrl) sparkCtrl.updateCursor(hrFloat);
  }

  // 1. Deck.gl Animated 24h Pulse Map
  const mapCtrl = createBengaluruPulseMap('bengaluru-map', data, {
    onSelectStation: (station) => {
      state.selectedStation = station;
      renderInspector(station);
    },
    onHourTick: (hrFloat) => syncClockUi(hrFloat),
  });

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
      <div id="station-sparkline"></div>
    `;
    sparkCtrl = renderStationSparkline(
      document.getElementById('station-sparkline'),
      station,
      mapCtrl.getHour(),
    );
  }

  // Time scrubber controls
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

  function setLayerUi(mode) {
    document.querySelectorAll('[data-layer-mode]').forEach((b) => {
      b.classList.toggle('active', b.dataset.layerMode === mode);
    });
  }

  document.querySelectorAll('[data-layer-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.layerMode;
      mapCtrl.setLayerMode(m);
      setLayerUi(m);
    });
  });

  // Jump to station
  const jumpInput = document.getElementById('station-jump-input');
  jumpInput.addEventListener('change', () => {
    const q = jumpInput.value.trim().toLowerCase();
    if (!q) return;
    const match = data.metro.stations.find(
      (s) => s.short_name.toLowerCase() === q || s.name.toLowerCase().includes(q) || s.code.toLowerCase() === q,
    );
    if (!match) return;
    state.selectedStation = match;
    mapCtrl.focusStation(match, data.metro.stations);
    setLayerUi(mapCtrl.getLayerMode());
    renderInspector(match);
  });

  function flyToNamed(name) {
    const st = data.metro.stations.find((s) => s.name === name);
    if (!st) return;
    state.selectedStation = st;
    mapCtrl.focusStation(st, data.metro.stations);
    setLayerUi(mapCtrl.getLayerMode());
    renderInspector(st);
  }

  document.getElementById('preset-benniganahalli').addEventListener('click', () => flyToNamed('Benniganahalli'));
  document.getElementById('preset-sai').addEventListener('click', () => flyToNamed('Sri Sathya Sai Hospital'));
  document.getElementById('preset-majestic').addEventListener('click', () => flyToNamed('Nadaprabhu Kempegowda Station, Majestic'));

  // 2. Bespoke D3.js Data Art Gallery
  function renderAllD3() {
    renderCommuterRidgeline(document.getElementById('d3-ridgeline'), data.metro.stations, {
      onSelectStation: (st) => {
        state.selectedStation = st;
        mapCtrl.focusStation(st, data.metro.stations);
        setLayerUi(mapCtrl.getLayerMode());
        renderInspector(st);
        document.getElementById('atlas-stage').scrollIntoView({ behavior: 'smooth' });
      },
    });
    renderWaterUnitMatrix(document.getElementById('d3-water-matrix'), data.groundwater, {
      onSelectWard: (w) => {
        mapCtrl.focusWard(w);
        setLayerUi('water');
        document.getElementById('atlas-stage').scrollIntoView({ behavior: 'smooth' });
      },
    });
    renderTicketingD3(document.getElementById('d3-ticketing'), data.metro.monthly_tracker);
    renderBudgetAlluvial(document.getElementById('d3-alluvial'), data.budget);
    renderBudgetBubbleShock(document.getElementById('d3-bubble-shock'));
  }

  renderAllD3();
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      renderAllD3();
      if (state.selectedStation) renderInspector(state.selectedStation);
    }, 200);
  });

  // 3. Spotlight AI Analyst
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

  // Footer source strip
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
      return src ? `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.label)}</a>` : '';
    })
    .join('');

  syncKeyUi();
  syncClockUi(18);
  renderInspector(state.selectedStation);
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
