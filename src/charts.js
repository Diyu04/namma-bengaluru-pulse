/**
 * High-contrast dark-obsidian Chart.js visual builders for Namma Bengaluru Pulse.
 */

import { formatIndianNumber, formatCrore } from './analytics.js';

const FONT_FAMILY = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO_FAMILY = "'JetBrains Mono', ui-monospace, monospace";
const GRID_COLOR = 'rgba(148, 163, 184, 0.12)';
const TICK_COLOR = '#94A3B8';
const LABEL_BRIGHT = '#E2E8F0';

const DARK_TOOLTIP = {
  backgroundColor: 'rgba(7, 11, 20, 0.94)',
  titleColor: '#F8FAFC',
  bodyColor: '#CBD5E1',
  borderColor: 'rgba(148, 163, 184, 0.25)',
  borderWidth: 1,
  padding: 10,
  cornerRadius: 8,
};

const LINE_ACCENT = {
  purple: '#C084FC',
  green: '#34D399',
  yellow: '#FACC15',
  interchange: '#38BDF8',
};

function getChartCtor() {
  const Chart = window.Chart;
  if (!Chart) throw new Error('Chart.js failed to load');
  Chart.defaults.font.family = FONT_FAMILY;
  Chart.defaults.color = TICK_COLOR;
  return Chart;
}

export function renderStationHourlyChart(canvas, station, existingChart) {
  const Chart = getChartCtor();
  if (existingChart) existingChart.destroy();

  const hours = Array.from({ length: 20 }, (_, i) => i + 4);
  const labels = hours.map((h) => `${String(h).padStart(2, '0')}:00`);
  const entries = hours.map((h) => station.hourly_avg_entries[h]);
  const exits = hours.map((h) => station.hourly_avg_exits[h]);
  const accent = LINE_ACCENT[station.primary_line] || LINE_ACCENT.purple;

  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 180);
  grad.addColorStop(0, `${accent}55`);
  grad.addColorStop(1, `${accent}04`);

  return new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Entries / hr',
          data: entries,
          borderColor: accent,
          backgroundColor: grad,
          fill: true,
          tension: 0.34,
          borderWidth: 2.4,
          pointRadius: 1.5,
          pointHoverRadius: 5,
        },
        {
          label: 'Exits / hr',
          data: exits,
          borderColor: '#F8FAFC',
          backgroundColor: 'transparent',
          borderDash: [5, 4],
          tension: 0.34,
          borderWidth: 1.9,
          pointRadius: 1,
          pointHoverRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'top',
          align: 'end',
          labels: { color: LABEL_BRIGHT, boxWidth: 10, usePointStyle: true, font: { size: 11, weight: '600' } },
        },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (c) => ` ${c.dataset.label}: ${formatIndianNumber(c.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: TICK_COLOR, maxTicksLimit: 7, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
            color: TICK_COLOR,
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v),
          },
        },
      },
    },
  });
}

export function renderLineShareChart(canvas, lineShareSep) {
  const Chart = getChartCtor();
  const colors = ['#A855F7', '#10B981', '#FACC15', '#38BDF8', '#64748B'];

  return new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: lineShareSep.map((x) => x.label),
      datasets: [
        {
          data: lineShareSep.map((x) => x.share_pct),
          backgroundColor: colors,
          borderColor: '#0F1624',
          borderWidth: 3,
          hoverOffset: 7,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '66%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: LABEL_BRIGHT, boxWidth: 10, padding: 10, font: { size: 11, weight: '500' } },
        },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (ctx) => {
              const row = lineShareSep[ctx.dataIndex];
              return ` ${row.share_pct}% (${formatIndianNumber(row.entries)} entries)`;
            },
          },
        },
      },
    },
  });
}

export function renderSystemHourlyChart(canvas, systemHourly) {
  const Chart = getChartCtor();
  const active = systemHourly.filter((x) => x.hour >= 4);

  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: active.map((x) => x.label),
      datasets: [
        {
          label: 'Avg Daily Entries / Hr',
          data: active.map((x) => x.avg_entries),
          backgroundColor: active.map((x) =>
            x.hour === 18
              ? '#FB7185'
              : x.hour === 9
                ? '#C084FC'
                : 'rgba(148, 163, 184, 0.34)',
          ),
          borderRadius: 5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (ctx) => {
              const row = active[ctx.dataIndex];
              return ` ${formatIndianNumber(row.avg_entries)} avg/hr (${row.share_pct}% of daily rides)`;
            },
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: TICK_COLOR, maxTicksLimit: 10, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
            color: TICK_COLOR,
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => `${Math.round(v / 1000)}k`,
          },
        },
      },
    },
  });
}

export function renderTicketingTrendChart(canvas, monthlyTracker) {
  const Chart = getChartCtor();

  return new Chart(canvas, {
    type: 'line',
    data: {
      labels: monthlyTracker.map((m) => m.month),
      datasets: [
        {
          label: 'Smart Cards',
          data: monthlyTracker.map((m) => m.avg_smart_cards),
          borderColor: '#C084FC',
          backgroundColor: 'transparent',
          borderWidth: 2,
          tension: 0.28,
          pointRadius: 1.5,
        },
        {
          label: 'Tokens',
          data: monthlyTracker.map((m) => m.avg_tokens),
          borderColor: '#64748B',
          backgroundColor: 'transparent',
          borderWidth: 1.8,
          tension: 0.28,
          pointRadius: 1,
        },
        {
          label: 'QR Tickets',
          data: monthlyTracker.map((m) => m.avg_qr),
          borderColor: '#34D399',
          backgroundColor: 'transparent',
          borderWidth: 2,
          tension: 0.28,
          pointRadius: 1.5,
        },
        {
          label: 'NCMC (35.9×)',
          data: monthlyTracker.map((m) => m.avg_ncmc),
          borderColor: '#FB923C',
          backgroundColor: 'rgba(251, 146, 60, 0.16)',
          fill: true,
          borderWidth: 2.6,
          tension: 0.28,
          pointRadius: 2.2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: LABEL_BRIGHT, boxWidth: 10, padding: 10, font: { size: 11, weight: '600' } },
        },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatIndianNumber(ctx.parsed.y)}/day`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { color: TICK_COLOR, maxTicksLimit: 9, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
            color: TICK_COLOR,
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => `${Math.round(v / 1000)}k`,
          },
        },
      },
    },
  });
}

export function renderBbmpDepartmentsChart(canvas, departments) {
  const Chart = getChartCtor();

  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: departments.map((d) => d.department),
      datasets: [
        {
          label: 'Share of ₹19,927 Cr Outlay (%)',
          data: departments.map((d) => d.share_pct),
          backgroundColor: departments.map((d) =>
            d.department === 'Public Works'
              ? '#38BDF8'
              : d.department === 'Solid Waste Management'
                ? '#34D399'
                : d.department === 'Urban Forestry'
                  ? '#FB7185'
                  : 'rgba(148, 163, 184, 0.45)',
          ),
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (ctx) => {
              const d = departments[ctx.dataIndex];
              const crLabel = d.exact_published ? formatCrore(d.crore, 2) : `~${formatCrore(d.crore, 0)} (implied)`;
              return ` ${d.share_pct}% · ${crLabel}`;
            },
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          max: 80,
          grid: { color: GRID_COLOR },
          ticks: { color: TICK_COLOR, font: { family: MONO_FAMILY, size: 10 }, callback: (v) => `${v}%` },
        },
        y: {
          grid: { display: false },
          ticks: { color: LABEL_BRIGHT, font: { size: 11, weight: '600' } },
        },
      },
    },
  });
}

export function renderBbmpReceiptsChart(canvas, receiptsHistory, mode = 'total', existingChart = null) {
  const Chart = getChartCtor();
  if (existingChart) existingChart.destroy();

  const labels = receiptsHistory.map((r) => r.fy);
  const datasets =
    mode === 'osr'
      ? [
          {
            label: 'Property Tax',
            data: receiptsHistory.map((r) => r.property_tax),
            backgroundColor: '#38BDF8',
            borderRadius: 3,
          },
          {
            label: 'Non-Tax (FAR + Ads)',
            data: receiptsHistory.map((r) => r.non_tax),
            backgroundColor: '#FB923C',
            borderRadius: 3,
          },
          {
            label: 'Other Taxes & Cess',
            data: receiptsHistory.map((r) => r.other_tax_cess),
            backgroundColor: '#64748B',
            borderRadius: 3,
          },
        ]
      : [
          {
            label: 'Own Source Revenue',
            data: receiptsHistory.map((r) => r.osr),
            backgroundColor: '#34D399',
            borderRadius: 3,
          },
          {
            label: 'State & Central Grants',
            data: receiptsHistory.map((r) => r.grants),
            backgroundColor: '#FACC15',
            borderRadius: 3,
          },
          {
            label: 'Extra-Ordinary',
            data: receiptsHistory.map((r) => r.extraordinary),
            backgroundColor: '#64748B',
            borderRadius: 3,
          },
        ];

  return new Chart(canvas, {
    type: 'bar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { color: LABEL_BRIGHT, boxWidth: 10, padding: 10, font: { size: 11, weight: '600' } },
        },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatCrore(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: { color: TICK_COLOR, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
            color: TICK_COLOR,
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => `₹${(v / 1000).toFixed(0)}k`,
          },
        },
      },
    },
  });
}

export function renderSpvChart(canvas, spvProjects) {
  const Chart = getChartCtor();
  const shortLabels = {
    'Urban Vehicular Tunnel Roads': 'Tunnel Roads',
    'Elevated Corridors & Flyovers (110 km)': 'Elevated Corridors',
    'Integrated Metro-Road Double-Decker (40 km)': 'Metro Double-Decker',
    'White Topping of Major Roads': 'White Topping',
    'Storm Water Drain (Rajakaluve) Link Roads (300 km)': 'SWD Link Roads',
    'Bengaluru Sky-Deck': 'Sky-Deck',
  };

  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: spvProjects.map((p) => shortLabels[p.project] || p.project),
      datasets: [
        {
          label: 'Off-Budget SPV Outlay (₹ Cr)',
          data: spvProjects.map((p) => p.crore),
          backgroundColor: ['#FB7185', '#F43F5E', '#FB923C', '#FACC15', '#2DD4BF', '#94A3B8'],
          borderRadius: 5,
        },
      ],
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            title: (items) => spvProjects[items[0].dataIndex].project,
            label: (ctx) => ` ${formatCrore(ctx.parsed.x)}`,
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
            color: TICK_COLOR,
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => `₹${(v / 1000).toFixed(0)}k`,
          },
        },
        y: {
          grid: { display: false },
          ticks: { color: LABEL_BRIGHT, font: { size: 11, weight: '600' } },
        },
      },
    },
  });
}

export function renderGroundwaterChart(canvas, byCorporation) {
  const Chart = getChartCtor();

  return new Chart(canvas, {
    type: 'bar',
    data: {
      labels: byCorporation.map((c) => `GBA ${c.corporation}`),
      datasets: [
        {
          label: 'Critically Stressed Wards',
          data: byCorporation.map((c) => c.ward_count),
          backgroundColor: ['#FB7185', '#F97316', '#FACC15', '#38BDF8', '#2DD4BF'],
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...DARK_TOOLTIP,
          callbacks: {
            label: (ctx) => {
              const row = byCorporation[ctx.dataIndex];
              return ` ${row.ward_count} critical wards (${row.share_pct}% of 80)`;
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: LABEL_BRIGHT, font: { size: 11, weight: '600' } } },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: { color: TICK_COLOR, font: { family: MONO_FAMILY, size: 10 }, stepSize: 5 },
        },
      },
    },
  });
}
