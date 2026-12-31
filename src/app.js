/**
 * Main UI orchestrator for Namma Bengaluru Pulse.
 * Zero-build static ES Module app.
 */

import {
  LINE_META,
  formatIndianNumber,
  formatCrore,
  formatHour,
  filterStations,
  sortStations,
  filterBudgetItems,
  filterStressWards,
} from './analytics.js';
import { SUGGESTED_PROMPTS, askCivicAnalyst } from './analyst.js';
import { createBengaluruMap } from './map.js';
import {
  renderStationHourlyChart,
  renderLineShareChart,
  renderSystemHourlyChart,
  renderTicketingTrendChart,
  renderBbmpSankeyChart,
  renderBbmpDepartmentsChart,
  renderBbmpReceiptsChart,
  renderSpvChart,
  renderGroundwaterChart,
} from './charts.js';

const STORAGE_KEY_GEMINI = 'nbp_gemini_api_key';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderBoldMarkdown(text) {
  const escaped = escapeHtml(text);
  return escaped.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

const DARK_LINE_PILL = {
  purple: { label: 'Purple', bg: 'rgba(192, 132, 252, 0.16)', text: '#E9D5FF', border: 'rgba(192, 132, 252, 0.4)' },
  green: { label: 'Green', bg: 'rgba(52, 211, 153, 0.16)', text: '#A7F3D0', border: 'rgba(52, 211, 153, 0.4)' },
  yellow: { label: 'Yellow', bg: 'rgba(250, 204, 21, 0.16)', text: '#FEF08A', border: 'rgba(250, 204, 21, 0.4)' },
  interchange: { label: 'Interchange', bg: 'rgba(56, 189, 248, 0.16)', text: '#BAE6FD', border: 'rgba(56, 189, 248, 0.4)' },
};

function lineBadgesHtml(lines) {
  return lines
    .map((ln) => {
      const m = DARK_LINE_PILL[ln] || DARK_LINE_PILL.purple;
      return `<span class="pill-line" style="background:${m.bg};color:${m.text};border-color:${m.border}">${escapeHtml(m.label)}</span>`;
    })
    .join('');
}

function profileBadgeHtml(profile) {
  const cls =
    profile === 'Job Hub'
      ? 'badge-job'
      : profile === 'Residential Origin'
        ? 'badge-res'
        : 'badge-bal';
  return `<span class="pill-profile ${cls}">${escapeHtml(profile)}</span>`;
}

async function init() {
  const resp = await fetch('./data/processed/bengaluru_pulse_data.json');
  if (!resp.ok) throw new Error(`Failed to load dataset bundle (HTTP ${resp.status})`);
  const data = await resp.json();

  // State
  const state = {
    lineFilter: 'all',
    profileFilter: 'all',
    stationQuery: '',
    stationSortBy: 'avg_daily_entries',
    stationSortDir: 'desc',
    selectedStation: data.metro.stations[1], // Default to #2 Benniganahalli (viral surprise!)
    budgetTab: 'departments',
    budgetQuery: '',
    receiptsMode: 'total',
    waterCorpFilter: 'all',
    waterQuery: '',
    geminiKey: window.localStorage.getItem(STORAGE_KEY_GEMINI) || '',
  };

  let stationHourlyChart = null;
  let receiptsChart = null;

  // 1. Populate dynamic Hero KPIs
  const ms = data.metro.summary;
  const bs = data.budget.summary;
  const gs = data.groundwater.summary;

  document.getElementById('kpi-metro-entries').textContent = `${(ms.rti_total_entries / 1_000_000).toFixed(2)}M`;
  document.getElementById('kpi-metro-sub').textContent = `${ms.station_count} stations · ${ms.rti_days} RTI days · Peak ${formatIndianNumber(ms.tracker_peak_day.total)}/d`;

  document.getElementById('kpi-line-share').textContent = `${data.metro.line_share_sep[0].share_pct.toFixed(1)}% / ${data.metro.line_share_sep[1].share_pct.toFixed(1)}%`;
  document.getElementById('kpi-line-sub').textContent = `Purple vs Green (Sep '25) · Yellow ${data.metro.line_share_sep[2].share_pct.toFixed(1)}% (+${ms.yellow_launch_pct_jump}% post-launch)`;

  document.getElementById('kpi-budget-total').textContent = formatCrore(bs.total_expenditure_cr, 0);
  document.getElementById('kpi-budget-sub').textContent = `+${bs.yoy_vs_re_pct}% vs RE · 72% Public Works · ${formatCrore(bs.spv_off_budget_cr)} off-budget SPV`;

  document.getElementById('kpi-water-wards').textContent = `${gs.critical_ward_count} / ${gs.total_legacy_bbmp_wards}`;
  document.getElementById('kpi-water-sub').textContent = `${gs.share_of_city_wards_pct}% of legacy wards · West+North = 58.8% (47 wards)`;

  // 2. Initialize Interactive Leaflet Map
  const mapCtrl = createBengaluruMap('bengaluru-map', data, {
    onSelectStation: (station) => {
      state.selectedStation = station;
      renderStationInspector(station);
      highlightActiveStationRow();
    },
  });

  function updateLayerButtons(mode) {
    document.querySelectorAll('[data-layer-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layerMode === mode);
    });
  }

  document.querySelectorAll('[data-layer-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.layerMode;
      mapCtrl.setLayerMode(mode);
      updateLayerButtons(mode);
    });
  });

  const toggle3dBtn = document.getElementById('map-toggle-3d');
  if (toggle3dBtn) {
    toggle3dBtn.addEventListener('click', () => {
      const next = !mapCtrl.is3DMode();
      mapCtrl.set3DMode(next);
      toggle3dBtn.classList.toggle('active', next);
      toggle3dBtn.textContent = next ? '3D Skyline' : '2D Top-Down';
    });
  }

  const resetViewBtn = document.getElementById('map-reset-view');
  if (resetViewBtn) {
    resetViewBtn.addEventListener('click', () => mapCtrl.resetView());
  }

  // 3. Station Inspector Panel
  function renderStationInspector(station) {
    const panel = document.getElementById('station-inspector-body');
    const wdPremium = station.avg_weekend_entries > 0
      ? Math.round(((station.avg_weekday_entries - station.avg_weekend_entries) / station.avg_weekend_entries) * 100)
      : 0;

    panel.innerHTML = `
      <div class="inspector-top">
        <div>
          <div class="inspector-rank">RANK #${station.rank} OF 83 · CODE ${escapeHtml(station.code)}</div>
          <h3 class="inspector-name">${escapeHtml(station.short_name)}</h3>
          <div class="inspector-fullname">${escapeHtml(station.name)}</div>
        </div>
        <div class="inspector-badges">
          ${lineBadgesHtml(station.lines)}
          ${profileBadgeHtml(station.commuter_profile)}
        </div>
      </div>
      <div class="inspector-metrics">
        <div class="im-box">
          <div class="im-label">Avg Daily Entries</div>
          <div class="im-val">${formatIndianNumber(station.avg_daily_entries)}</div>
          <div class="im-sub">${formatIndianNumber(station.total_entries)} in ${station.active_days}d</div>
        </div>
        <div class="im-box">
          <div class="im-label">Weekday vs Weekend</div>
          <div class="im-val">${formatIndianNumber(station.avg_weekday_entries)}</div>
          <div class="im-sub">${formatIndianNumber(station.avg_weekend_entries)} wknd (${wdPremium >= 0 ? '+' : ''}${wdPremium}%)</div>
        </div>
        <div class="im-box">
          <div class="im-label">AM Tidal Ratio (7–10)</div>
          <div class="im-val">${station.am_exit_entry_ratio.toFixed(2)}×</div>
          <div class="im-sub">exits per entry</div>
        </div>
        <div class="im-box">
          <div class="im-label">Peak Boarding Hour</div>
          <div class="im-val">${formatHour(station.peak_hour)}</div>
          <div class="im-sub">${formatIndianNumber(station.peak_hour_avg_entries)} avg/hr</div>
        </div>
      </div>
      <div class="inspector-chart-wrap">
        <div class="mini-label">24-Hour Entry vs Exit Rhythm (Avg per Active Day)</div>
        <div id="station-hourly-chart" class="echart-sm"></div>
      </div>
    `;

    const chartEl = document.getElementById('station-hourly-chart');
    stationHourlyChart = renderStationHourlyChart(chartEl, station, stationHourlyChart);

    document.querySelectorAll('.quick-station-pill').forEach((p) => {
      p.classList.toggle('active', p.dataset.station === station.name);
    });
  }

  // Quick spotlight station pills in inspector
  const spotlightNames = [
    'Nadaprabhu Kempegowda Station, Majestic',
    'Benniganahalli',
    'Sri Sathya Sai Hospital',
    'Indiranagar',
    'Electronic City',
  ];
  const quickStrip = document.getElementById('quick-station-strip');
  quickStrip.innerHTML = spotlightNames
    .map((nm) => {
      const st = data.metro.stations.find((s) => s.name === nm);
      if (!st) return '';
      return `<button type="button" class="quick-station-pill" data-station="${escapeHtml(st.name)}">#${st.rank} ${escapeHtml(st.short_name.replace(' (Interchange)', ''))}</button>`;
    })
    .join('');

  quickStrip.addEventListener('click', (e) => {
    const btn = e.target.closest('.quick-station-pill');
    if (!btn) return;
    const st = data.metro.stations.find((s) => s.name === btn.dataset.station);
    if (!st) return;
    state.selectedStation = st;
    mapCtrl.focusStation(st, getVisibleStations());
    updateLayerButtons(mapCtrl.getLayerMode());
    renderStationInspector(st);
    highlightActiveStationRow();
  });

  // 4. Filterable, Sortable 83-Station Explorer Table + Map Sync
  function getVisibleStations() {
    const filtered = filterStations(data.metro.stations, {
      line: state.lineFilter,
      profile: state.profileFilter,
      query: state.stationQuery,
    });
    return sortStations(filtered, state.stationSortBy, state.stationSortDir);
  }

  function highlightActiveStationRow() {
    document.querySelectorAll('#stations-tbody tr').forEach((tr) => {
      tr.classList.toggle('row-selected', tr.dataset.station === state.selectedStation?.name);
    });
  }

  function renderStationsTableAndMap() {
    const visible = getVisibleStations();
    mapCtrl.setSelectedStation(state.selectedStation?.name, visible);
    document.getElementById('stations-count-label').textContent = `Showing ${visible.length} of ${data.metro.stations.length} stations`;

    const tbody = document.getElementById('stations-tbody');
    tbody.innerHTML = visible
      .map(
        (s) => `
      <tr data-station="${escapeHtml(s.name)}" class="${s.name === state.selectedStation?.name ? 'row-selected' : ''}">
        <td class="mono num">#${s.rank}</td>
        <td>
          <div class="td-title">${escapeHtml(s.short_name)}</div>
          <div class="td-sub">${escapeHtml(s.code)} · ${s.active_days}d RTI</div>
        </td>
        <td>${lineBadgesHtml(s.lines)}</td>
        <td class="mono num bold">${formatIndianNumber(s.avg_daily_entries)}</td>
        <td class="mono num">${formatIndianNumber(s.avg_weekday_entries)}</td>
        <td class="mono num">${s.am_exit_entry_ratio.toFixed(2)}×</td>
        <td>${profileBadgeHtml(s.commuter_profile)}</td>
        <td class="mono num">${formatHour(s.peak_hour)}</td>
      </tr>`,
      )
      .join('');
  }

  document.getElementById('stations-tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-station]');
    if (!tr) return;
    const st = data.metro.stations.find((s) => s.name === tr.dataset.station);
    if (!st) return;
    state.selectedStation = st;
    mapCtrl.focusStation(st, getVisibleStations());
    updateLayerButtons(mapCtrl.getLayerMode());
    renderStationInspector(st);
    highlightActiveStationRow();
    document.getElementById('metro-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.querySelectorAll('[data-line-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lineFilter = btn.dataset.lineFilter;
      document.querySelectorAll('[data-line-filter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderStationsTableAndMap();
    });
  });

  document.getElementById('profile-filter').addEventListener('change', (e) => {
    state.profileFilter = e.target.value;
    renderStationsTableAndMap();
  });

  document.getElementById('station-search').addEventListener('input', (e) => {
    state.stationQuery = e.target.value;
    renderStationsTableAndMap();
  });

  document.getElementById('station-sort').addEventListener('change', (e) => {
    const [col, dir] = e.target.value.split(':');
    state.stationSortBy = col;
    state.stationSortDir = dir;
    renderStationsTableAndMap();
  });

  // 5. Render Apache ECharts Visualizations
  renderLineShareChart(document.getElementById('chart-line-share'), data.metro.line_share_sep);
  renderSystemHourlyChart(document.getElementById('chart-system-hourly'), data.metro.system_hourly);
  renderTicketingTrendChart(document.getElementById('chart-ticketing'), data.metro.monthly_tracker);
  renderBbmpSankeyChart(document.getElementById('chart-bbmp-sankey'), data.budget);
  renderBbmpDepartmentsChart(document.getElementById('chart-bbmp-depts'), data.budget.departments);
  receiptsChart = renderBbmpReceiptsChart(
    document.getElementById('chart-bbmp-receipts'),
    data.budget.receipts_history,
    state.receiptsMode,
    receiptsChart,
  );
  renderSpvChart(document.getElementById('chart-bbmp-spv'), data.budget.spv_megaprojects);
  renderGroundwaterChart(document.getElementById('chart-groundwater'), data.groundwater.by_corporation);

  if (window.lucide) {
    window.lucide.createIcons();
  }

  // Receipts chart mode toggle (Total Receipts vs OSR Composition Flip)
  document.querySelectorAll('[data-receipts-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.receiptsMode = btn.dataset.receiptsMode;
      document.querySelectorAll('[data-receipts-mode]').forEach((b) => b.classList.toggle('active', b === btn));
      receiptsChart = renderBbmpReceiptsChart(
        document.getElementById('chart-bbmp-receipts'),
        data.budget.receipts_history,
        state.receiptsMode,
        receiptsChart,
      );
    });
  });

  // 6. BBMP Searchable Budget Tables (Departments / Heads / Line Items)
  function renderBudgetTable() {
    const thead = document.getElementById('budget-thead');
    const tbody = document.getElementById('budget-tbody');
    const q = state.budgetQuery;

    if (state.budgetTab === 'departments') {
      const rows = filterBudgetItems(data.budget.departments, { query: q });
      thead.innerHTML = '<tr><th>Department / Function</th><th class="num">Share (%)</th><th class="num">FY 2025-26 Outlay</th><th>Notes &amp; Audit Context</th></tr>';
      tbody.innerHTML = rows
        .map(
          (d) => `
        <tr>
          <td class="bold">${escapeHtml(d.department)}</td>
          <td class="mono num bold">${d.share_pct.toFixed(1)}%</td>
          <td class="mono num">${d.exact_published ? formatCrore(d.crore, 2) : `~${formatCrore(d.crore, 0)} <span class="td-sub">(implied)</span>`}</td>
          <td class="td-note">${escapeHtml(d.notes)}</td>
        </tr>`,
        )
        .join('');
      document.getElementById('budget-count-label').textContent = `Showing ${rows.length} of ${data.budget.departments.length} departments`;
    } else if (state.budgetTab === 'heads') {
      const rows = filterBudgetItems(data.budget.expenditure_heads, { query: q });
      thead.innerHTML = '<tr><th>Expenditure Head</th><th>Category</th><th class="num">FY 2025-26 (BE)</th><th class="num">Share</th><th>Source</th></tr>';
      tbody.innerHTML = rows
        .map(
          (h) => `
        <tr>
          <td class="bold">${escapeHtml(h.head)}</td>
          <td><span class="pill-neutral">${escapeHtml(h.type)}</span></td>
          <td class="mono num bold">${formatCrore(h.crore, 2)}</td>
          <td class="mono num">${h.share_pct.toFixed(1)}%</td>
          <td class="td-note">${escapeHtml(h.source_page)}</td>
        </tr>`,
        )
        .join('');
      document.getElementById('budget-count-label').textContent = `Showing ${rows.length} of ${data.budget.expenditure_heads.length} expenditure heads`;
    } else {
      const rows = filterBudgetItems(data.budget.notable_line_items, { query: q });
      thead.innerHTML = '<tr><th>Budget Line Item / Scheme</th><th>Sector</th><th class="num">Allocation (₹ Cr)</th><th>Primary Source</th></tr>';
      tbody.innerHTML = rows
        .map(
          (item) => `
        <tr>
          <td class="bold">${escapeHtml(item.item)}</td>
          <td><span class="pill-neutral">${escapeHtml(item.category)}</span></td>
          <td class="mono num bold">${formatCrore(item.crore, 2)}</td>
          <td class="td-note">${escapeHtml(item.source)}</td>
        </tr>`,
        )
        .join('');
      document.getElementById('budget-count-label').textContent = `Showing ${rows.length} of ${data.budget.notable_line_items.length} line items`;
    }
  }

  document.querySelectorAll('[data-budget-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.budgetTab = btn.dataset.budgetTab;
      document.querySelectorAll('[data-budget-tab]').forEach((b) => b.classList.toggle('active', b === btn));
      renderBudgetTable();
    });
  });

  document.getElementById('budget-search').addEventListener('input', (e) => {
    state.budgetQuery = e.target.value;
    renderBudgetTable();
  });

  // 7. IISc 80 Groundwater Stress Wards Table
  function renderWaterWardsTable() {
    const rows = filterStressWards(data.groundwater.wards, {
      corporation: state.waterCorpFilter,
      query: state.waterQuery,
    });
    document.getElementById('water-count-label').textContent = `Showing ${rows.length} of ${data.groundwater.wards.length} critical wards`;
    const tbody = document.getElementById('water-tbody');
    tbody.innerHTML = rows
      .map(
        (w) => `
      <tr data-ward="${w.bbmp_ward_no}">
        <td class="mono num">#${w.bbmp_ward_no}</td>
        <td class="bold">${escapeHtml(w.bbmp_ward_name)}</td>
        <td>${escapeHtml(w.gba_ward_name)} <span class="td-sub">(#${w.gba_ward_no})</span></td>
        <td><span class="pill-water corp-${escapeHtml(w.gba_corporation.toLowerCase())}">${escapeHtml(w.gba_corporation)}</span></td>
        <td class="mono num td-sub">${w.lat.toFixed(4)}, ${w.lng.toFixed(4)}</td>
      </tr>`,
      )
      .join('');
  }

  document.getElementById('water-tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-ward]');
    if (!tr) return;
    const wardNo = Number(tr.dataset.ward);
    const ward = data.groundwater.wards.find((w) => w.bbmp_ward_no === wardNo);
    if (!ward) return;
    mapCtrl.focusWard(ward);
    updateLayerButtons(mapCtrl.getLayerMode());
    document.getElementById('metro-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.getElementById('water-corp-filter').addEventListener('change', (e) => {
    state.waterCorpFilter = e.target.value;
    renderWaterWardsTable();
  });

  document.getElementById('water-search').addEventListener('input', (e) => {
    state.waterQuery = e.target.value;
    renderWaterWardsTable();
  });

  // 8. Viral Story Cards Click Actions
  document.getElementById('story-card-metro').addEventListener('click', () => {
    const st = data.metro.stations.find((s) => s.name === 'Benniganahalli');
    if (st) {
      state.selectedStation = st;
      mapCtrl.focusStation(st, getVisibleStations());
      updateLayerButtons(mapCtrl.getLayerMode());
      renderStationInspector(st);
      highlightActiveStationRow();
    }
    document.getElementById('metro-section').scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('story-card-budget').addEventListener('click', () => {
    document.getElementById('budget-section').scrollIntoView({ behavior: 'smooth' });
  });

  document.getElementById('story-card-water').addEventListener('click', () => {
    mapCtrl.setLayerMode('both');
    updateLayerButtons('both');
    document.getElementById('metro-section').scrollIntoView({ behavior: 'smooth' });
  });

  // 9. Grounded Civic AI Analyst (Zero-Key Local Mode + Optional Gemini API Key)
  const promptChipsEl = document.getElementById('ai-prompt-chips');
  promptChipsEl.innerHTML = SUGGESTED_PROMPTS.map(
    (p) => `<button type="button" class="prompt-chip" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`,
  ).join('');

  const aiForm = document.getElementById('ai-form');
  const aiInput = document.getElementById('ai-input');
  const aiOutput = document.getElementById('ai-output');
  const aiModePill = document.getElementById('ai-mode-pill');
  const geminiToggleBtn = document.getElementById('gemini-toggle-btn');
  const geminiDrawer = document.getElementById('gemini-key-drawer');
  const geminiKeyInput = document.getElementById('gemini-key-input');
  const geminiSaveBtn = document.getElementById('gemini-save-btn');
  const geminiClearBtn = document.getElementById('gemini-clear-btn');

  function refreshAiModeUi() {
    if (state.geminiKey) {
      aiModePill.textContent = 'Gemini 2.0 Flash + Grounded Rows';
      aiModePill.classList.add('mode-gemini');
      geminiKeyInput.value = state.geminiKey;
    } else {
      aiModePill.textContent = 'Zero-Key Local Mode · Instant Cited Engine';
      aiModePill.classList.remove('mode-gemini');
      geminiKeyInput.value = '';
    }
  }

  geminiToggleBtn.addEventListener('click', () => {
    geminiDrawer.classList.toggle('hidden');
  });

  geminiSaveBtn.addEventListener('click', () => {
    const k = geminiKeyInput.value.trim();
    state.geminiKey = k;
    if (k) {
      window.localStorage.setItem(STORAGE_KEY_GEMINI, k);
    } else {
      window.localStorage.removeItem(STORAGE_KEY_GEMINI);
    }
    refreshAiModeUi();
    geminiDrawer.classList.add('hidden');
  });

  geminiClearBtn.addEventListener('click', () => {
    state.geminiKey = '';
    window.localStorage.removeItem(STORAGE_KEY_GEMINI);
    refreshAiModeUi();
  });

  async function runAnalystQuery(question) {
    aiInput.value = question;
    aiOutput.innerHTML = '<div class="ai-loading">Querying verified Bengaluru datasets…</div>';

    const result = await askCivicAnalyst(question, data, { apiKey: state.geminiKey });
    const modeLabel =
      result.mode === 'gemini'
        ? 'Synthesized by Gemini 2.0 Flash · Grounded in exact local rows'
        : result.mode === 'local-fallback'
          ? `Zero-Key Local Engine (Gemini fallback: ${escapeHtml(result.fallbackReason || 'unavailable')})`
          : 'Zero-Key Local Engine · 100% Deterministic Cited Rows';

    const citationsHtml = result.citations.length
      ? `
        <div class="ai-citations">
          <div class="ai-cite-title">Exact Cited Data Rows (${result.citations.length})</div>
          <div class="ai-cite-grid">
            ${result.citations
              .map(
                (c) => `
              <div class="cite-card">
                <div class="cite-ds">${escapeHtml(c.dataset)}</div>
                <div class="cite-row">${escapeHtml(c.row)}</div>
                <div class="cite-metric mono">${escapeHtml(c.metric)}</div>
              </div>`,
              )
              .join('')}
          </div>
        </div>`
      : '';

    aiOutput.innerHTML = `
      <div class="ai-answer-card">
        <div class="ai-answer-meta">${modeLabel}</div>
        <h4 class="ai-answer-headline">${escapeHtml(result.headline)}</h4>
        <p class="ai-answer-text">${renderBoldMarkdown(result.answer)}</p>
        ${citationsHtml}
      </div>
    `;
  }

  aiForm.addEventListener('submit', (e) => {
    e.preventDefault();
    runAnalystQuery(aiInput.value);
  });

  promptChipsEl.addEventListener('click', (e) => {
    const chip = e.target.closest('.prompt-chip');
    if (!chip) return;
    runAnalystQuery(chip.dataset.prompt);
  });

  // 10. Populate Exact Data Provenance Footer
  const sourcesList = document.getElementById('sources-list');
  sourcesList.innerHTML = Object.values(data.sources)
    .map(
      (src) => `
      <li class="source-item">
        <a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.title)}</a>
        <div class="source-meta">${escapeHtml(src.publisher)} · <span>${escapeHtml(src.date_range)}</span></div>
      </li>`,
    )
    .join('');

  // Initial renders
  refreshAiModeUi();
  renderStationInspector(state.selectedStation);
  renderStationsTableAndMap();
  renderBudgetTable();
  renderWaterWardsTable();
  runAnalystQuery(SUGGESTED_PROMPTS[0]);
}

init().catch((err) => {
  console.error('Namma Bengaluru Pulse failed to initialize:', err);
  const banner = document.getElementById('error-banner');
  if (banner) {
    banner.textContent = `Could not load dataset: ${err.message}`;
    banner.classList.remove('hidden');
  }
});
