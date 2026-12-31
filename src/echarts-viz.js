/**
 * Apache ECharts 5 Interactive Visualization Suite (Dark & Light theme aware)
 * for Namma Bengaluru Pulse's 5-tab interactive experience.
 */

import { formatIndianNumber, formatCrore, formatHour } from './analytics.js?v=6';

const FONT = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
const MONO = "'JetBrains Mono', ui-monospace, monospace";

const registry = new Set();
let resizeWired = false;

function palette(theme) {
  const light = theme === 'light';
  return {
    bg: light ? '#FFFFFF' : '#0D1424',
    ink: light ? '#0F172A' : '#F8FAFC',
    soft: light ? '#334155' : '#CBD5E1',
    muted: light ? '#64748B' : '#8B9BB4',
    grid: light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.12)',
    tipBg: light ? 'rgba(255, 255, 255, 0.98)' : 'rgba(5, 8, 17, 0.96)',
    tipBorder: light ? '#CBD5E1' : 'rgba(148, 163, 184, 0.3)',
  };
}

function initEChart(el, existing = null) {
  const echarts = window.echarts;
  if (!echarts) throw new Error('Apache ECharts failed to load');
  if (existing && !existing.isDisposed()) {
    registry.delete(existing);
    existing.dispose();
  }
  const inst = echarts.init(el, null, { renderer: 'canvas' });
  registry.add(inst);
  if (!resizeWired) {
    resizeWired = true;
    window.addEventListener('resize', () => resizeAllCharts());
  }
  return inst;
}

export function resizeAllCharts() {
  for (const c of registry) {
    if (!c.isDisposed()) c.resize();
  }
}

/**
 * Tab 1 (#pulse): Station Hourly Crowd Fingerprint (Entries vs Exits + live hour line)
 */
export function renderStationFingerprintChart(el, station, currentHour, theme = 'dark', existing = null) {
  const chart = initEChart(el, existing);
  const pal = palette(theme);
  const hours = Array.from({ length: 19 }, (_, i) => i + 5); // 05..23
  const labels = hours.map((h) => `${String(h).padStart(2, '0')}h`);
  const entries = hours.map((h) => station.hourly_avg_entries[h] || 0);
  const exits = hours.map((h) => station.hourly_avg_exits[h] || 0);
  const curIdx = Math.max(0, Math.min(18, Math.floor(currentHour) - 5));

  chart.setOption({
    animationDuration: 350,
    tooltip: {
      trigger: 'axis',
      backgroundColor: pal.tipBg,
      borderColor: pal.tipBorder,
      textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
      formatter: (params) => {
        const h = params[0].axisValue;
        return (
          `<div style="font-family:${MONO};font-size:11px;color:${pal.muted};margin-bottom:4px">${h}:00</div>` +
          params.map((p) => `${p.marker} ${p.seriesName}: <strong>${formatIndianNumber(p.value)}</strong>`).join('<br/>')
        );
      },
    },
    legend: {
      top: 0,
      right: 2,
      textStyle: { color: pal.soft, fontSize: 10.5 },
      itemWidth: 10,
      itemHeight: 7,
    },
    grid: { top: 26, left: 38, right: 8, bottom: 22 },
    xAxis: {
      type: 'category',
      data: labels,
      axisLine: { lineStyle: { color: pal.grid } },
      axisTick: { show: false },
      axisLabel: { color: pal.muted, fontFamily: MONO, fontSize: 9.5, interval: 2 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: pal.grid } },
      axisLabel: {
        color: pal.muted,
        fontFamily: MONO,
        fontSize: 9.5,
        formatter: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`),
      },
    },
    series: [
      {
        name: 'Entries (Cyan)',
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        data: entries,
        lineStyle: { width: 2.3, color: '#22D3EE' },
        itemStyle: { color: '#22D3EE' },
        areaStyle: {
          color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(34, 211, 238, 0.35)' },
            { offset: 1, color: 'rgba(34, 211, 238, 0.02)' },
          ]),
        },
        markLine: {
          silent: true,
          symbol: 'none',
          lineStyle: { color: pal.ink, width: 1.3, type: 'solid', opacity: 0.55 },
          label: { show: false },
          data: [{ xAxis: curIdx }],
        },
      },
      {
        name: 'Exits (Coral)',
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        data: exits,
        lineStyle: { width: 2.2, color: '#FB7185' },
        itemStyle: { color: '#FB7185' },
        areaStyle: {
          color: new window.echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: 'rgba(251, 113, 133, 0.28)' },
            { offset: 1, color: 'rgba(251, 113, 133, 0.02)' },
          ]),
        },
      },
    ],
  });
  return chart;
}

/**
 * Tab 2 (#compare): 5-Axis Neighbourhood Showdown Radar
 */
export function renderCompareRadarChart(el, comp, theme = 'dark', existing = null) {
  const chart = initEChart(el, existing);
  const pal = palette(theme);

  chart.setOption({
    animationDuration: 550,
    tooltip: {
      backgroundColor: pal.tipBg,
      borderColor: pal.tipBorder,
      textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
    },
    legend: {
      bottom: 0,
      textStyle: { color: pal.soft, fontSize: 11.5, fontWeight: 600 },
    },
    radar: {
      radius: '64%',
      center: ['50%', '46%'],
      indicator: [
        { name: 'Daily Volume', max: 100 },
        { name: 'Peak Crush', max: 100 },
        { name: 'Job Magnet', max: 100 },
        { name: 'Water Stress', max: 100 },
        { name: 'Weekend Buzz', max: 100 },
      ],
      axisName: { color: pal.soft, fontFamily: FONT, fontSize: 11, fontWeight: 600 },
      splitArea: { areaStyle: { color: ['transparent'] } },
      splitLine: { lineStyle: { color: pal.grid } },
      axisLine: { lineStyle: { color: pal.grid } },
    },
    series: [
      {
        type: 'radar',
        data: [
          {
            value: comp.a.radarScores,
            name: comp.a.station.short_name,
            lineStyle: { width: 2.5, color: '#22D3EE' },
            itemStyle: { color: '#22D3EE' },
            areaStyle: { color: 'rgba(34, 211, 238, 0.24)' },
          },
          {
            value: comp.b.radarScores,
            name: comp.b.station.short_name,
            lineStyle: { width: 2.5, color: '#FB7185' },
            itemStyle: { color: '#FB7185' },
            areaStyle: { color: 'rgba(251, 113, 133, 0.24)' },
          },
        ],
      },
    ],
  });
  return chart;
}

/**
 * Tab 2 (#compare): Side-by-side 24h Crowd Overlay
 */
export function renderCompareHourlyChart(el, stationA, stationB, theme = 'dark', existing = null) {
  const chart = initEChart(el, existing);
  const pal = palette(theme);
  const hours = Array.from({ length: 19 }, (_, i) => i + 5);

  chart.setOption({
    animationDuration: 500,
    tooltip: {
      trigger: 'axis',
      backgroundColor: pal.tipBg,
      borderColor: pal.tipBorder,
      textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
      formatter: (params) =>
        `<div style="font-family:${MONO};font-size:11px;color:${pal.muted};margin-bottom:4px">${params[0].axisValue}</div>` +
        params.map((p) => `${p.marker} ${p.seriesName}: <strong>${formatIndianNumber(p.value)}</strong>/hr`).join('<br/>'),
    },
    legend: { bottom: 0, textStyle: { color: pal.soft, fontSize: 11.5, fontWeight: 600 } },
    grid: { top: 18, left: 44, right: 14, bottom: 42 },
    xAxis: {
      type: 'category',
      data: hours.map((h) => `${String(h).padStart(2, '0')}:00`),
      axisLine: { lineStyle: { color: pal.grid } },
      axisTick: { show: false },
      axisLabel: { color: pal.muted, fontFamily: MONO, fontSize: 10, interval: 2 },
    },
    yAxis: {
      type: 'value',
      splitLine: { lineStyle: { color: pal.grid } },
      axisLabel: {
        color: pal.muted,
        fontFamily: MONO,
        fontSize: 10,
        formatter: (v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}`),
      },
    },
    series: [
      {
        name: stationA.short_name,
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        data: hours.map((h) => (stationA.hourly_avg_entries[h] || 0) + (stationA.hourly_avg_exits[h] || 0)),
        lineStyle: { width: 2.6, color: '#22D3EE' },
        itemStyle: { color: '#22D3EE' },
        areaStyle: { color: 'rgba(34, 211, 238, 0.14)' },
      },
      {
        name: stationB.short_name,
        type: 'line',
        smooth: 0.35,
        showSymbol: false,
        data: hours.map((h) => (stationB.hourly_avg_entries[h] || 0) + (stationB.hourly_avg_exits[h] || 0)),
        lineStyle: { width: 2.6, color: '#FB7185' },
        itemStyle: { color: '#FB7185' },
        areaStyle: { color: 'rgba(251, 113, 133, 0.14)' },
      },
    ],
  });
  return chart;
}

/**
 * Tab 3 (#crowds): Interactive 18-Hour x Station Crowd Heatmap ("Best Time to Ride")
 */
export function renderCrowdHeatmapChart(el, matrix, theme = 'dark', { onSelectStation } = {}, existing = null) {
  const chart = initEChart(el, existing);
  const pal = palette(theme);

  chart.setOption({
    animationDuration: 450,
    tooltip: {
      position: 'top',
      backgroundColor: pal.tipBg,
      borderColor: pal.tipBorder,
      textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
      formatter: (p) => {
        const [xIdx, yIdx, val] = p.data;
        const st = matrix.stations[yIdx];
        const hr = matrix.xLabels[xIdx];
        return `<strong>${st.short_name}</strong> · ${hr}<br/>Avg riders/hr: <strong style="color:#FB7185">${formatIndianNumber(val)}</strong>`;
      },
    },
    grid: { top: 14, left: 162, right: 20, bottom: 52 },
    xAxis: {
      type: 'category',
      data: matrix.xLabels,
      splitArea: { show: false },
      axisLine: { lineStyle: { color: pal.grid } },
      axisTick: { show: false },
      axisLabel: { color: pal.muted, fontFamily: MONO, fontSize: 10 },
    },
    yAxis: {
      type: 'category',
      data: matrix.yLabels,
      inverse: true,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: pal.soft, fontFamily: FONT, fontSize: 11, fontWeight: 600 },
    },
    visualMap: {
      min: 0,
      max: Math.max(1000, matrix.maxVal),
      calculable: false,
      orient: 'horizontal',
      left: 'center',
      bottom: 4,
      text: ['Crush Hour', 'Calm'],
      textStyle: { color: pal.muted, fontSize: 10.5 },
      inRange: {
        color:
          theme === 'light'
            ? ['#ECFDF5', '#6EE7B7', '#FDE047', '#FB923C', '#E11D48']
            : ['#0F172A', '#134E4A', '#10B981', '#FACC15', '#F97316', '#E11D48'],
      },
    },
    series: [
      {
        type: 'heatmap',
        data: matrix.cells,
        itemStyle: { borderColor: pal.bg, borderWidth: 1.5, borderRadius: 3 },
        emphasis: { itemStyle: { borderColor: '#FFFFFF', borderWidth: 2 } },
      },
    ],
  });

  chart.off('click');
  chart.on('click', (p) => {
    if (!p.data || !onSelectStation) return;
    const st = matrix.stations[p.data[1]];
    if (st) onSelectStation(st);
  });

  return chart;
}

/**
 * Tab 4 (#civic): Interactive BBMP Budget Treemap / Sunburst (with On-Book vs +SPV toggle)
 */
export function renderBbmpTreemapChart(el, budget, { includeSpv = false, view = 'treemap', theme = 'dark' } = {}, existing = null) {
  const chart = initEChart(el, existing);
  const pal = palette(theme);

  const deptPalette = {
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

  const bbmpChildren = budget.departments.map((d) => ({
    name: d.department,
    value: Number(d.crore),
    share_pct: d.share_pct,
    note: d.notes,
    itemStyle: { color: deptPalette[d.department] || '#475569' },
  }));

  const spvChildren = budget.spv_megaprojects.map((p, idx) => ({
    name: p.project.replace(' (110 km)', '').replace(' (40 km)', '').replace(' (300 km)', ''),
    value: Number(p.crore),
    note: p.notes,
    itemStyle: { color: ['#BE123C', '#E11D48', '#F43F5E', '#FB7185', '#FB923C', '#94A3B8'][idx] || '#E11D48' },
  }));

  const treeData = includeSpv
    ? [
        { name: 'Off-Budget SPV (₹73,600 Cr)', itemStyle: { color: '#9F1239' }, children: spvChildren },
        { name: 'BBMP Annual Budget (₹19,927 Cr)', itemStyle: { color: '#0369A1' }, children: bbmpChildren },
      ]
    : bbmpChildren;

  if (view === 'sunburst') {
    chart.setOption({
      animationDuration: 600,
      tooltip: {
        backgroundColor: pal.tipBg,
        borderColor: pal.tipBorder,
        textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
        formatter: (p) => `<strong>${p.name}</strong><br/>${formatCrore(p.value, 1)}${p.data.note ? `<br/><span style="color:${pal.muted};font-size:11px">${p.data.note}</span>` : ''}`,
      },
      series: [
        {
          type: 'sunburst',
          radius: ['16%', '92%'],
          itemStyle: { borderRadius: 5, borderColor: pal.bg, borderWidth: 2 },
          label: { color: '#FFFFFF', fontSize: 10.5, fontWeight: 600, minAngle: 12 },
          data: treeData,
        },
      ],
    });
    return chart;
  }

  chart.setOption({
    animationDuration: 550,
    tooltip: {
      backgroundColor: pal.tipBg,
      borderColor: pal.tipBorder,
      textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
      formatter: (p) => {
        const extra = p.data.share_pct ? ` (${p.data.share_pct}% of BBMP)` : '';
        return `<strong>${p.name}</strong><br/><span style="color:#38BDF8">${formatCrore(p.value, 1)}</span>${extra}${p.data.note ? `<br/><span style="color:${pal.muted};font-size:11px">${p.data.note}</span>` : ''}`;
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
        upperLabel: { show: includeSpv, height: 24, color: '#FFFFFF', fontWeight: 700, fontSize: 11.5 },
        itemStyle: { borderColor: pal.bg, borderWidth: 2, gapWidth: 2, borderRadius: 6 },
        label: {
          show: true,
          formatter: (p) => `${p.name}\n₹${formatIndianNumber(p.value)} Cr`,
          color: '#FFFFFF',
          fontFamily: FONT,
          fontSize: 11,
          fontWeight: 700,
          lineHeight: 15,
        },
        data: treeData,
      },
    ],
  });
  return chart;
}

/**
 * Tab 4 (#civic): IISc 80 Groundwater Stress Wards by GBA Corporation
 */
export function renderWaterCorpChart(el, groundwater, theme = 'dark', existing = null) {
  const chart = initEChart(el, existing);
  const pal = palette(theme);
  const colors = ['#FB7185', '#FB923C', '#FACC15', '#38BDF8', '#2DD4BF'];

  chart.setOption({
    animationDuration: 550,
    tooltip: {
      backgroundColor: pal.tipBg,
      borderColor: pal.tipBorder,
      textStyle: { color: pal.ink, fontFamily: FONT, fontSize: 12 },
      formatter: (p) => {
        const row = groundwater.by_corporation[p.dataIndex];
        return `<strong>GBA ${row.corporation}</strong><br/>${row.ward_count} critical wards (${row.share_pct}% of 80)`;
      },
    },
    grid: { top: 24, left: 32, right: 12, bottom: 26 },
    xAxis: {
      type: 'category',
      data: groundwater.by_corporation.map((c) => c.corporation),
      axisLine: { lineStyle: { color: pal.grid } },
      axisTick: { show: false },
      axisLabel: { color: pal.soft, fontSize: 11, fontWeight: 600 },
    },
    yAxis: {
      type: 'value',
      max: 30,
      splitLine: { lineStyle: { color: pal.grid } },
      axisLabel: { color: pal.muted, fontFamily: MONO, fontSize: 10 },
    },
    series: [
      {
        type: 'bar',
        barWidth: '50%',
        data: groundwater.by_corporation.map((c, idx) => ({
          value: c.ward_count,
          itemStyle: { color: colors[idx], borderRadius: [6, 6, 0, 0] },
        })),
        label: { show: true, position: 'top', color: pal.ink, fontFamily: MONO, fontSize: 11, fontWeight: 700 },
      },
    ],
  });
  return chart;
}
