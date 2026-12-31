/**
 * Apache ECharts 5 editorial visualization suite for Namma Bengaluru Pulse.
 * Includes:
 * - Station 24-hour Entry/Exit spline with gradient fill
 * - 24-Hour Radial Commuter Pulse Clock (polar chart)
 * - Corridor Ridership Donut with bold center metric
 * - 512-Day Ridership & NCMC Surge interactive trend
 * - BBMP Budget 2025-26 Interactive Sankey Money-Flow Diagram
 * - BBMP Functional Budget Proportional Treemap
 * - 7-Year Receipts & OSR Composition Flip stacked bar
 * - ₹73,600 Cr Off-Budget SPV Mega-Projects horizontal bars with direct labels
 * - IISc 80 Groundwater Stress Wards by GBA Corporation
 */

import { formatIndianNumber, formatCrore } from './analytics.js';

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, monospace";
const GRID_LINE = 'rgba(148, 163, 184, 0.12)';
const MUTED = '#94A3B8';
const BRIGHT = '#E2E8F0';

const TOOLTIP_BASE = {
  backgroundColor: 'rgba(7, 11, 20, 0.96)',
  borderColor: 'rgba(148, 163, 184, 0.28)',
  borderWidth: 1,
  textStyle: { color: '#F8FAFC', fontFamily: FONT, fontSize: 12 },
  padding: [10, 12],
};

const LINE_ACCENT = {
  purple: '#C084FC',
  green: '#34D399',
  yellow: '#FACC15',
  interchange: '#38BDF8',
};

const chartRegistry = new Set();
let resizeBound = false;

function initChart(el, existing = null) {
  const echarts = window.echarts;
  if (!echarts) throw new Error('Apache ECharts failed to load');
  if (existing) {
    chartRegistry.delete(existing);
    existing.dispose();
  }
  const inst = echarts.init(el, null, { renderer: 'canvas' });
  chartRegistry.add(inst);

  if (!resizeBound) {
    resizeBound = true;
    window.addEventListener('resize', () => {
      for (const c of chartRegistry) {
        if (!c.isDisposed()) c.resize();
      }
    });
  }
  return inst;
}

export function renderStationHourlyChart(el, station, existing = null) {
  const chart = initChart(el, existing);
  const hours = Array.from({ length: 20 }, (_, i) => i + 4);
  const labels = hours.map((h) => `${String(h).padStart(2, '0')}:00`);
  const entries = hours.map((h) => station.hourly_avg_entries[h]);
  const exits = hours.map((h) => station.hourly_avg_exits[h]);
  const accent = LINE_ACCENT[station.primary_line] || LINE_ACCENT.purple;

  chart.setOption({
    animationDuration: 450,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'axis',
      axisPointer: { type: 'line', lineStyle: { color: 'rgba(248,250,252,0.28)' } },
      formatter: (params) => {
        const head = `<div style="font-family:${MONO};font-size:11px;color:#94A3B8;margin-bottom:4px">${params[0].axisValue}</div>`;
        return (
          head +
          params
            .map((p) => `${p.marker} ${p.seriesName}: <strong>${formatIndianNumber(p.value)}</strong>/hr`)
            .join('<br/>')
        );
      },
    },
    legend: {
      top: 0,
      right: 4,
      textStyle: { color: BRIGHT, fontSize: 11, fontFamily: FONT },
      itemWidth: 12,
      itemHeight: 8,
    },
    grid: { top: 28, left: 42, right: 12, bottom: 24 },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontFamily: MONO, fontSize: 10, interval: 3 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: {
        color: MUTED,
        fontFamily: MONO,
        fontSize: 10,
        formatter: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`),
      },
    },
    series: [
      {
        name: 'Entries',
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        data: entries,
        lineStyle: { width: 2.5, color: accent },
        itemStyle: { color: accent },
        areaStyle: {
          color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: `${accent}66` },
            { offset: 1, color: `${accent}03` },
          ]),
        },
      },
      {
        name: 'Exits',
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        data: exits,
        lineStyle: { width: 2, color: '#F8FAFC', type: 'dashed' },
        itemStyle: { color: '#F8FAFC' },
      },
    ],
  });
  return chart;
}

export function renderLineShareChart(el, lineShareSep) {
  const chart = initChart(el);
  const colors = ['#A855F7', '#10B981', '#FACC15', '#38BDF8', '#64748B'];
  const totalSep = lineShareSep.reduce((a, x) => a + x.entries, 0);

  chart.setOption({
    animationDuration: 650,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'item',
      formatter: (p) => {
        const row = lineShareSep[p.dataIndex];
        return `<strong>${row.label}</strong><br/>${row.share_pct}% (${formatIndianNumber(row.entries)} entries)`;
      },
    },
    legend: {
      bottom: 0,
      textStyle: { color: BRIGHT, fontSize: 11, fontFamily: FONT },
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 10,
    },
    title: {
      text: `${(totalSep / 1_000_000).toFixed(1)}M`,
      subtext: 'Sep 2025',
      left: 'center',
      top: '34%',
      textStyle: { color: '#FFFFFF', fontFamily: "'Space Grotesk', sans-serif", fontSize: 22, fontWeight: 700 },
      subtextStyle: { color: MUTED, fontFamily: MONO, fontSize: 10 },
    },
    series: [
      {
        type: 'pie',
        radius: ['52%', '74%'],
        center: ['50%', '41%'],
        avoidLabelOverlap: true,
        itemStyle: { borderRadius: 6, borderColor: '#0F1624', borderWidth: 3 },
        label: { show: false },
        data: lineShareSep.map((x, idx) => ({
          name: x.label.replace(' (36 excl. stns)', '').replace(' (30 excl. stns)', '').replace(' (15 excl. stns)', ''),
          value: x.share_pct,
          itemStyle: { color: colors[idx] },
        })),
      },
    ],
  });
  return chart;
}

/**
 * 24-Hour Radial Commuter Pulse Clock (ECharts Polar Bar)
 */
export function renderSystemHourlyChart(el, systemHourly) {
  const chart = initChart(el);
  const active = systemHourly.filter((x) => x.hour >= 4);

  chart.setOption({
    animationDuration: 700,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'item',
      formatter: (p) => {
        const row = active[p.dataIndex];
        return `<strong>${row.label}</strong><br/>${formatIndianNumber(row.avg_entries)} avg entries/hr<br/><span style="color:#38BDF8">${row.share_pct}% of all daily rides</span>`;
      },
    },
    polar: { radius: ['20%', '84%'], center: ['50%', '52%'] },
    angleAxis: {
      type: 'category',
      data: active.map((x) => `${String(x.hour).padStart(2, '0')}h`),
      startAngle: 90,
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisTick: { show: false },
      axisLabel: {
        color: MUTED,
        fontFamily: MONO,
        fontSize: 9.5,
        interval: 1,
      },
    },
    radiusAxis: {
      show: true,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { show: false },
      splitLine: { lineStyle: { color: GRID_LINE } },
    },
    series: [
      {
        type: 'bar',
        coordinateSystem: 'polar',
        roundCap: true,
        barWidth: '72%',
        data: active.map((x) => ({
          value: x.avg_entries,
          itemStyle: {
            color:
              x.hour === 18
                ? '#FB7185'
                : x.hour === 17 || x.hour === 19
                  ? 'rgba(251, 113, 133, 0.58)'
                  : x.hour === 9
                    ? '#C084FC'
                    : x.hour === 8 || x.hour === 10
                      ? 'rgba(192, 132, 252, 0.52)'
                      : 'rgba(148, 163, 184, 0.28)',
          },
        })),
      },
    ],
  });
  return chart;
}

export function renderTicketingTrendChart(el, monthlyTracker) {
  const chart = initChart(el);

  chart.setOption({
    animationDuration: 650,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'axis',
      formatter: (params) => {
        const head = `<div style="font-family:${MONO};font-size:11px;color:#94A3B8;margin-bottom:4px">${params[0].axisValue}</div>`;
        return (
          head +
          params
            .map((p) => `${p.marker} ${p.seriesName}: <strong>${formatIndianNumber(p.value)}</strong>/d`)
            .join('<br/>')
        );
      },
    },
    legend: {
      bottom: 0,
      textStyle: { color: BRIGHT, fontSize: 10.5, fontFamily: FONT },
      itemWidth: 10,
      itemHeight: 8,
    },
    grid: { top: 18, left: 42, right: 14, bottom: 42 },
    xAxis: {
      type: 'category',
      data: monthlyTracker.map((m) => m.month),
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontFamily: MONO, fontSize: 9.5, interval: 4 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: {
        color: MUTED,
        fontFamily: MONO,
        fontSize: 10,
        formatter: (v) => `${Math.round(v / 1000)}k`,
      },
    },
    series: [
      {
        name: 'Smart Cards',
        type: 'line',
        smooth: 0.3,
        showSymbol: false,
        data: monthlyTracker.map((m) => m.avg_smart_cards),
        lineStyle: { width: 2, color: '#C084FC' },
        itemStyle: { color: '#C084FC' },
      },
      {
        name: 'Tokens',
        type: 'line',
        smooth: 0.3,
        showSymbol: false,
        data: monthlyTracker.map((m) => m.avg_tokens),
        lineStyle: { width: 1.7, color: '#64748B' },
        itemStyle: { color: '#64748B' },
      },
      {
        name: 'QR Tickets',
        type: 'line',
        smooth: 0.3,
        showSymbol: false,
        data: monthlyTracker.map((m) => m.avg_qr),
        lineStyle: { width: 2, color: '#34D399' },
        itemStyle: { color: '#34D399' },
      },
      {
        name: 'NCMC (35.9×)',
        type: 'line',
        smooth: 0.3,
        showSymbol: false,
        data: monthlyTracker.map((m) => m.avg_ncmc),
        lineStyle: { width: 2.6, color: '#FB923C' },
        itemStyle: { color: '#FB923C' },
        areaStyle: {
          color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(251, 146, 60, 0.35)' },
            { offset: 1, color: 'rgba(251, 146, 60, 0.02)' },
          ]),
        },
      },
    ],
  });
  return chart;
}

/**
 * Interactive BBMP Budget 2025-26 Sankey Flow Diagram:
 * Receipts (Sources) -> FY 2025-26 Pool (₹19,927 Cr) -> Functional Departments
 */
export function renderBbmpSankeyChart(el, budget) {
  const chart = initChart(el);
  const fy26 = budget.receipts_history[budget.receipts_history.length - 1];

  const nodes = [
    // Left: Receipts
    { name: 'State & Central Grants', itemStyle: { color: '#FACC15' } },
    { name: 'Non-Tax (FAR + Ads)', itemStyle: { color: '#FB923C' } },
    { name: 'Property Tax', itemStyle: { color: '#34D399' } },
    { name: 'Extra-Ordinary', itemStyle: { color: '#94A3B8' } },
    { name: 'Other Taxes & Cess', itemStyle: { color: '#64748B' } },
    // Center Pool
    { name: 'BBMP FY 25–26 Pool', itemStyle: { color: '#38BDF8' } },
    // Right: Departments
    { name: 'Public Works (72%)', itemStyle: { color: '#38BDF8' } },
    { name: 'Solid Waste (12%)', itemStyle: { color: '#10B981' } },
    { name: 'Admin & Welfare (8%)', itemStyle: { color: '#818CF8' } },
    { name: 'Health & Revenue (6%)', itemStyle: { color: '#C084FC' } },
    { name: 'Horticulture & Plan (3%)', itemStyle: { color: '#2DD4BF' } },
    { name: 'Public Education (1%)', itemStyle: { color: '#FACC15' } },
    { name: 'Urban Forestry (0.3%)', itemStyle: { color: '#FB7185' } },
  ];

  const links = [
    // Receipts -> Pool (exact FY 2025-26 BE Crore values)
    { source: 'State & Central Grants', target: 'BBMP FY 25–26 Pool', value: fy26.grants },
    { source: 'Non-Tax (FAR + Ads)', target: 'BBMP FY 25–26 Pool', value: fy26.non_tax },
    { source: 'Property Tax', target: 'BBMP FY 25–26 Pool', value: fy26.property_tax },
    { source: 'Extra-Ordinary', target: 'BBMP FY 25–26 Pool', value: fy26.extraordinary },
    { source: 'Other Taxes & Cess', target: 'BBMP FY 25–26 Pool', value: fy26.other_tax_cess },
    // Pool -> Departments
    { source: 'BBMP FY 25–26 Pool', target: 'Public Works (72%)', value: 14250 },
    { source: 'BBMP FY 25–26 Pool', target: 'Solid Waste (12%)', value: 2391 },
    { source: 'BBMP FY 25–26 Pool', target: 'Admin & Welfare (8%)', value: 1594 },
    { source: 'BBMP FY 25–26 Pool', target: 'Health & Revenue (6%)', value: 1196 },
    { source: 'BBMP FY 25–26 Pool', target: 'Horticulture & Plan (3%)', value: 598 },
    { source: 'BBMP FY 25–26 Pool', target: 'Public Education (1%)', value: 184 },
    { source: 'BBMP FY 25–26 Pool', target: 'Urban Forestry (0.3%)', value: 52 },
  ];

  chart.setOption({
    animationDuration: 750,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'item',
      formatter: (p) => {
        if (p.dataType === 'edge') {
          return `<strong>${p.data.source} → ${p.data.target}</strong><br/><span style="color:#38BDF8">${formatCrore(p.data.value)}</span>`;
        }
        return `<strong>${p.name}</strong><br/>${formatCrore(p.value)}`;
      },
    },
    series: [
      {
        type: 'sankey',
        left: 10,
        right: 175,
        top: 12,
        bottom: 12,
        nodeWidth: 14,
        nodeGap: 11,
        emphasis: { focus: 'adjacency' },
        lineStyle: { color: 'gradient', curveness: 0.5, opacity: 0.42 },
        label: {
          color: BRIGHT,
          fontFamily: FONT,
          fontSize: 11,
          fontWeight: 600,
        },
        data: nodes,
        links,
      },
    ],
  });
  return chart;
}

/**
 * Interactive BBMP Budget Proportional Treemap
 */
export function renderBbmpDepartmentsChart(el, departments) {
  const chart = initChart(el);
  const palette = {
    'Public Works': '#0284C7',
    'Solid Waste Management': '#059669',
    'General Administration': '#4F46E5',
    'Social Welfare': '#7C3AED',
    'Public Health': '#9333EA',
    Revenue: '#0D9488',
    Horticulture: '#16A34A',
    'Town Planning & Regulation': '#CA8A04',
    'Public Education': '#EA580C',
    'Urban Forestry': '#E11D48',
  };

  chart.setOption({
    animationDuration: 650,
    tooltip: {
      ...TOOLTIP_BASE,
      formatter: (p) => {
        const d = departments[p.dataIndex] || departments.find((x) => x.department === p.name);
        if (!d) return p.name;
        const cr = d.exact_published ? formatCrore(d.crore, 2) : `~${formatCrore(d.crore, 0)} (implied)`;
        return `<strong>${d.department}</strong><br/>Share: <strong style="color:#38BDF8">${d.share_pct}%</strong> · ${cr}<br/><span style="color:#94A3B8;font-size:11px">${d.notes}</span>`;
      },
    },
    series: [
      {
        type: 'treemap',
        left: 0,
        right: 0,
        top: 0,
        bottom: 0,
        roam: false,
        nodeClick: false,
        breadcrumb: { show: false },
        itemStyle: {
          borderColor: '#0F1624',
          borderWidth: 2,
          gapWidth: 2,
          borderRadius: 6,
        },
        label: {
          show: true,
          formatter: (p) => `${p.name}\n${p.data.share_pct}%`,
          color: '#FFFFFF',
          fontFamily: FONT,
          fontSize: 11,
          fontWeight: 700,
          lineHeight: 15,
        },
        data: departments.map((d) => ({
          name: d.department,
          value: d.share_pct,
          share_pct: d.share_pct,
          itemStyle: { color: palette[d.department] || '#475569' },
        })),
      },
    ],
  });
  return chart;
}

export function renderBbmpReceiptsChart(el, receiptsHistory, mode = 'total', existing = null) {
  const chart = initChart(el, existing);
  const labels = receiptsHistory.map((r) => r.fy.replace(/^20/, '').replace(' (', '\n').replace(')', ''));

  const series =
    mode === 'osr'
      ? [
          { name: 'Property Tax', data: receiptsHistory.map((r) => r.property_tax), color: '#38BDF8' },
          { name: 'Non-Tax (FAR + Ads)', data: receiptsHistory.map((r) => r.non_tax), color: '#FB923C' },
          { name: 'Other Taxes & Cess', data: receiptsHistory.map((r) => r.other_tax_cess), color: '#64748B' },
        ]
      : [
          { name: 'Own Source Revenue', data: receiptsHistory.map((r) => r.osr), color: '#34D399' },
          { name: 'State & Central Grants', data: receiptsHistory.map((r) => r.grants), color: '#FACC15' },
          { name: 'Extra-Ordinary', data: receiptsHistory.map((r) => r.extraordinary), color: '#64748B' },
        ];

  chart.setOption({
    animationDuration: 550,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const rawFy = receiptsHistory[params[0].dataIndex]?.fy || params[0].axisValue;
        const head = `<div style="font-family:${MONO};font-size:11px;color:#94A3B8;margin-bottom:4px">${rawFy}</div>`;
        const sum = params.reduce((a, p) => a + p.value, 0);
        return (
          head +
          params.map((p) => `${p.marker} ${p.seriesName}: <strong>${formatCrore(p.value)}</strong>`).join('<br/>') +
          `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.2)">Total: <strong>${formatCrore(sum)}</strong></div>`
        );
      },
    },
    legend: {
      bottom: 0,
      textStyle: { color: BRIGHT, fontSize: 10.5, fontFamily: FONT },
      itemWidth: 10,
      itemHeight: 8,
    },
    grid: { top: 14, left: 46, right: 10, bottom: 72 },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisTick: { show: false },
      axisLabel: { color: MUTED, fontFamily: MONO, fontSize: 9.5, lineHeight: 13, interval: 0 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: { color: MUTED, fontFamily: MONO, fontSize: 10, formatter: (v) => `₹${(v / 1000).toFixed(0)}k` },
    },
    series: series.map((s) => ({
      name: s.name,
      type: 'bar',
      stack: 'receipts',
      barMaxWidth: 26,
      data: s.data,
      itemStyle: { color: s.color, borderRadius: [2, 2, 0, 0] },
    })),
  });
  return chart;
}

export function renderSpvChart(el, spvProjects) {
  const chart = initChart(el);
  const shortLabels = {
    'Urban Vehicular Tunnel Roads': 'Tunnel Roads',
    'Elevated Corridors & Flyovers (110 km)': 'Elevated Corridors',
    'Integrated Metro-Road Double-Decker (40 km)': 'Double-Decker',
    'White Topping of Major Roads': 'White Topping',
    'Storm Water Drain (Rajakaluve) Link Roads (300 km)': 'SWD Link Roads',
    'Bengaluru Sky-Deck': 'Sky-Deck',
  };
  const colors = ['#FB7185', '#F43F5E', '#FB923C', '#FACC15', '#2DD4BF', '#94A3B8'];
  const reversed = [...spvProjects].reverse();
  const revColors = [...colors].reverse();

  chart.setOption({
    animationDuration: 650,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'item',
      formatter: (p) => {
        const proj = reversed[p.dataIndex];
        return `<strong>${proj.project}</strong><br/><span style="color:#FB7185">${formatCrore(proj.crore)}</span><br/><span style="color:#94A3B8;font-size:11px">${proj.notes}</span>`;
      },
    },
    grid: { top: 8, left: 112, right: 64, bottom: 18 },
    xAxis: {
      type: 'value',
      max: 50000,
      splitLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: { show: false },
    },
    yAxis: {
      type: 'category',
      data: reversed.map((p) => shortLabels[p.project] || p.project),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: BRIGHT, fontFamily: FONT, fontSize: 11, fontWeight: 600 },
    },
    series: [
      {
        type: 'bar',
        barWidth: 18,
        data: reversed.map((p, idx) => ({
          value: p.crore,
          itemStyle: { color: revColors[idx], borderRadius: [0, 5, 5, 0] },
        })),
        label: {
          show: true,
          position: 'right',
          color: BRIGHT,
          fontFamily: MONO,
          fontSize: 10.5,
          formatter: (p) =>
            p.value >= 1000
              ? `₹${(p.value / 1000).toFixed(1).replace('.0', '')}k Cr`
              : `₹${p.value} Cr`,
        },
      },
    ],
  });
  return chart;
}

export function renderGroundwaterChart(el, byCorporation) {
  const chart = initChart(el);
  const colors = ['#FB7185', '#FB923C', '#FACC15', '#38BDF8', '#2DD4BF'];

  chart.setOption({
    animationDuration: 650,
    tooltip: {
      ...TOOLTIP_BASE,
      trigger: 'item',
      formatter: (p) => {
        const row = byCorporation[p.dataIndex];
        return `<strong>GBA ${row.corporation}</strong><br/>${row.ward_count} critical wards (<strong style="color:#FB7185">${row.share_pct}%</strong> of 80)`;
      },
    },
    grid: { top: 28, left: 32, right: 12, bottom: 28 },
    xAxis: {
      type: 'category',
      data: byCorporation.map((c) => c.corporation),
      axisLine: { lineStyle: { color: GRID_LINE } },
      axisTick: { show: false },
      axisLabel: { color: BRIGHT, fontFamily: FONT, fontSize: 11.5, fontWeight: 600 },
    },
    yAxis: {
      type: 'value',
      max: 30,
      splitLine: { lineStyle: { color: GRID_LINE } },
      axisLabel: { color: MUTED, fontFamily: MONO, fontSize: 10 },
    },
    series: [
      {
        type: 'bar',
        barWidth: '52%',
        data: byCorporation.map((c, idx) => ({
          value: c.ward_count,
          itemStyle: { color: colors[idx], borderRadius: [6, 6, 0, 0] },
        })),
        label: {
          show: true,
          position: 'top',
          color: '#FFFFFF',
          fontFamily: MONO,
          fontSize: 11.5,
          fontWeight: 700,
          formatter: (p) => `${p.value}`,
        },
      },
    ],
  });
  return chart;
}
