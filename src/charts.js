/**
 * Chart.js visual builders for Namma Bengaluru Pulse.
 * Editorial Economist / Pudding.cool chart styling with crisp typography and tabular tooltips.
 */

import { LINE_META, formatIndianNumber, formatCrore } from './analytics.js';

const FONT_FAMILY = "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO_FAMILY = "'JetBrains Mono', ui-monospace, monospace";
const GRID_COLOR = '#ECE7DE';
const TEXT_MUTED = '#57534E';

function getChartCtor() {
  const Chart = window.Chart;
  if (!Chart) throw new Error('Chart.js failed to load');
  Chart.defaults.font.family = FONT_FAMILY;
  Chart.defaults.color = TEXT_MUTED;
  return Chart;
}

export function renderStationHourlyChart(canvas, station, existingChart) {
  const Chart = getChartCtor();
  if (existingChart) existingChart.destroy();

  const hours = Array.from({ length: 20 }, (_, i) => i + 4); // 04:00 to 23:00
  const labels = hours.map((h) => `${String(h).padStart(2, '0')}:00`);
  const entries = hours.map((h) => station.hourly_avg_entries[h]);
  const exits = hours.map((h) => station.hourly_avg_exits[h]);
  const lineColor = (LINE_META[station.primary_line] || LINE_META.purple).color;

  return new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Avg Entries',
          data: entries,
          borderColor: lineColor,
          backgroundColor: `${lineColor}22`,
          fill: true,
          tension: 0.32,
          borderWidth: 2.2,
          pointRadius: 2,
          pointHoverRadius: 5,
        },
        {
          label: 'Avg Exits',
          data: exits,
          borderColor: '#0F172A',
          backgroundColor: 'transparent',
          borderDash: [5, 4],
          tension: 0.32,
          borderWidth: 2,
          pointRadius: 1.5,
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
          labels: { boxWidth: 12, usePointStyle: true, font: { size: 11, weight: '600' } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatIndianNumber(ctx.parsed.y)} / hr`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { maxTicksLimit: 7, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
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
  const colors = ['#7B2CBF', '#15803D', '#CA8A04', '#0F172A', '#64748B'];

  return new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: lineShareSep.map((x) => x.label),
      datasets: [
        {
          data: lineShareSep.map((x) => x.share_pct),
          backgroundColor: colors,
          borderColor: '#FFFFFF',
          borderWidth: 2.5,
          hoverOffset: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '62%',
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 10, padding: 10, font: { size: 11, weight: '500' } },
        },
        tooltip: {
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
            x.hour === 18 ? '#B91C1C' : x.hour === 9 ? '#7B2CBF' : '#CBD5E1',
          ),
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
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
          ticks: { maxTicksLimit: 10, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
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
          borderColor: '#7B2CBF',
          backgroundColor: 'transparent',
          borderWidth: 2,
          tension: 0.25,
          pointRadius: 2,
        },
        {
          label: 'Tokens',
          data: monthlyTracker.map((m) => m.avg_tokens),
          borderColor: '#94A3B8',
          backgroundColor: 'transparent',
          borderWidth: 1.8,
          tension: 0.25,
          pointRadius: 1.5,
        },
        {
          label: 'QR Tickets',
          data: monthlyTracker.map((m) => m.avg_qr),
          borderColor: '#15803D',
          backgroundColor: 'transparent',
          borderWidth: 2,
          tension: 0.25,
          pointRadius: 2,
        },
        {
          label: 'NCMC Cards (35.9× growth)',
          data: monthlyTracker.map((m) => m.avg_ncmc),
          borderColor: '#EA580C',
          backgroundColor: '#EA580C18',
          fill: true,
          borderWidth: 2.5,
          tension: 0.25,
          pointRadius: 2.5,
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
          labels: { boxWidth: 10, padding: 10, font: { size: 11, weight: '600' } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatIndianNumber(ctx.parsed.y)}/day`,
          },
        },
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { maxTicksLimit: 9, font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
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
              ? '#0F172A'
              : d.department === 'Urban Forestry'
                ? '#DC2626'
                : d.department === 'Solid Waste Management'
                  ? '#0D9488'
                  : '#64748B',
          ),
          borderRadius: 4,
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
          ticks: { font: { family: MONO_FAMILY, size: 10 }, callback: (v) => `${v}%` },
        },
        y: {
          grid: { display: false },
          ticks: { font: { size: 11, weight: '600' }, color: '#18181B' },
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
            backgroundColor: '#0F172A',
            borderRadius: 3,
          },
          {
            label: 'Non-Tax Revenue (FAR + Ads)',
            data: receiptsHistory.map((r) => r.non_tax),
            backgroundColor: '#EA580C',
            borderRadius: 3,
          },
          {
            label: 'Other Taxes & Cess',
            data: receiptsHistory.map((r) => r.other_tax_cess),
            backgroundColor: '#94A3B8',
            borderRadius: 3,
          },
        ]
      : [
          {
            label: 'Own Source Revenue (OSR)',
            data: receiptsHistory.map((r) => r.osr),
            backgroundColor: '#0D9488',
            borderRadius: 3,
          },
          {
            label: 'Central & State Grants',
            data: receiptsHistory.map((r) => r.grants),
            backgroundColor: '#CA8A04',
            borderRadius: 3,
          },
          {
            label: 'Extra-Ordinary Receipts',
            data: receiptsHistory.map((r) => r.extraordinary),
            backgroundColor: '#94A3B8',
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
          labels: { boxWidth: 10, padding: 10, font: { size: 11, weight: '600' } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.dataset.label}: ${formatCrore(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        x: {
          stacked: true,
          grid: { display: false },
          ticks: { font: { family: MONO_FAMILY, size: 10 } },
        },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: {
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => `₹${(v / 1000).toFixed(0)}k Cr`,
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
          backgroundColor: ['#B91C1C', '#DC2626', '#EA580C', '#D97706', '#0D9488', '#64748B'],
          borderRadius: 4,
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
            font: { family: MONO_FAMILY, size: 10 },
            callback: (v) => `₹${(v / 1000).toFixed(0)}k Cr`,
          },
        },
        y: {
          grid: { display: false },
          ticks: { font: { size: 11, weight: '600' }, color: '#18181B' },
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
          backgroundColor: ['#B91C1C', '#DC2626', '#F97316', '#EAB308', '#0D9488'],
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
          callbacks: {
            label: (ctx) => {
              const row = byCorporation[ctx.dataIndex];
              return ` ${row.ward_count} critical wards (${row.share_pct}% of 80)`;
            },
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } },
        y: {
          beginAtZero: true,
          grid: { color: GRID_COLOR },
          ticks: { font: { family: MONO_FAMILY, size: 10 }, stepSize: 5 },
        },
      },
    },
  });
}
