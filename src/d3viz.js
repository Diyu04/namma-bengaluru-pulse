/**
 * Bespoke D3.js v7 SVG Data Art Suite for Namma Bengaluru Pulse.
 *
 * Hand-crafted editorial visualizations (zero generic dashboard chart boxes):
 * 1. Station Live 24h Sparkline with moving clock cursor synced to Deck.gl map
 * 2. Commuter Ridgeline ("Joy-Plot" of 12 iconic stations across 24 hours)
 * 3. BBMP ₹19,927 Cr Alluvial Ribbon Flow (Receipts -> Departments)
 * 4. Proportional True-Area Circle Shock (₹73,600 Cr SPV vs ₹19,927 Cr vs ₹51.69 Cr Forestry)
 * 5. NCMC 35.9x Ticketing Shift Smooth Curves + IISc 80-Ward Interactive Unit Dot Matrix
 */

import { formatIndianNumber, formatCrore } from './analytics.js';

const LINE_HEX = {
  purple: '#C084FC',
  green: '#34D399',
  yellow: '#FACC15',
  interchange: '#38BDF8',
};

const CORP_HEX = {
  West: '#FB7185',
  North: '#FB923C',
  Central: '#FACC15',
  South: '#38BDF8',
  East: '#2DD4BF',
};

let sharedTip = null;
function getTooltip() {
  if (sharedTip) return sharedTip;
  sharedTip = document.createElement('div');
  sharedTip.className = 'd3-tip hidden';
  document.body.appendChild(sharedTip);
  return sharedTip;
}

function showTip(evt, html) {
  const tip = getTooltip();
  tip.innerHTML = html;
  tip.classList.remove('hidden');
  const pad = 14;
  const x = Math.min(window.innerWidth - 260, evt.clientX + pad);
  const y = Math.max(12, evt.clientY - 14);
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hideTip() {
  getTooltip().classList.add('hidden');
}

/**
 * 1. Live Station 24-Hour D3 Sparkline (with synced moving vertical hour cursor)
 */
export function renderStationSparkline(container, station, currentHour = 18) {
  const d3 = window.d3;
  container.innerHTML = '';

  const width = container.clientWidth || 300;
  const height = 112;
  const margin = { top: 10, right: 8, bottom: 20, left: 8 };
  const hours = d3.range(5, 24);
  const accent = LINE_HEX[station.primary_line] || LINE_HEX.purple;

  const entries = hours.map((h) => ({ h, v: station.hourly_avg_entries[h] || 0 }));
  const exits = hours.map((h) => ({ h, v: station.hourly_avg_exits[h] || 0 }));
  const maxVal = Math.max(100, d3.max(entries, (d) => d.v), d3.max(exits, (d) => d.v));

  const x = d3.scaleLinear().domain([5, 23]).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, maxVal * 1.1]).range([height - margin.bottom, margin.top]);

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', '100%')
    .attr('height', height);

  const gradId = `spark-grad-${station.code}`;
  const defs = svg.append('defs');
  const grad = defs.append('linearGradient').attr('id', gradId).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  grad.append('stop').attr('offset', '0%').attr('stop-color', accent).attr('stop-opacity', 0.42);
  grad.append('stop').attr('offset', '100%').attr('stop-color', accent).attr('stop-opacity', 0.02);

  const area = d3.area().x((d) => x(d.h)).y0(height - margin.bottom).y1((d) => y(d.v)).curve(d3.curveCatmullRom);
  const line = d3.line().x((d) => x(d.h)).y((d) => y(d.v)).curve(d3.curveCatmullRom);

  svg.append('path').datum(entries).attr('d', area).attr('fill', `url(#${gradId})`);
  svg.append('path').datum(entries).attr('d', line).attr('fill', 'none').attr('stroke', accent).attr('stroke-width', 2);
  svg
    .append('path')
    .datum(exits)
    .attr('d', line)
    .attr('fill', 'none')
    .attr('stroke', 'rgba(248,250,252,0.72)')
    .attr('stroke-width', 1.4)
    .attr('stroke-dasharray', '3,3');

  // Minimal hour labels
  for (const hr of [6, 9, 12, 15, 18, 21]) {
    svg
      .append('text')
      .attr('x', x(hr))
      .attr('y', height - 4)
      .attr('text-anchor', 'middle')
      .attr('fill', '#64748B')
      .attr('font-family', "'JetBrains Mono', monospace")
      .attr('font-size', 9)
      .text(`${String(hr).padStart(2, '0')}h`);
  }

  // Live cursor synced with Deck.gl clock
  const cursor = svg
    .append('line')
    .attr('class', 'spark-cursor')
    .attr('x1', x(currentHour))
    .attr('x2', x(currentHour))
    .attr('y1', margin.top)
    .attr('y2', height - margin.bottom)
    .attr('stroke', '#FFFFFF')
    .attr('stroke-width', 1.2)
    .attr('stroke-opacity', 0.65);

  return {
    updateCursor(hr) {
      const cx = x(Math.max(5, Math.min(23, hr)));
      cursor.attr('x1', cx).attr('x2', cx);
    },
  };
}

/**
 * 2. Bespoke D3 Commuter Ridgeline ("Joy-Plot") across 12 iconic Bengaluru stations
 * Visually contrasts Morning Residential Launchpads vs Evening Job-Hub Exodus.
 */
export function renderCommuterRidgeline(container, stations, { onSelectStation } = {}) {
  const d3 = window.d3;
  container.innerHTML = '';

  const featuredNames = [
    'Sri Sathya Sai Hospital',
    'Trinity',
    'Mahatma Gandhi Road',
    'Pattandur Agrahara',
    'Indiranagar',
    'Nadaprabhu Kempegowda Station, Majestic',
    'Electronic City',
    'Benniganahalli',
    'Krishnarajapura',
    'Mantri Square Sampige Road',
    'Vijayanagar',
    'Whitefield (Kadugodi)',
  ];

  const rows = featuredNames
    .map((nm) => stations.find((s) => s.name === nm))
    .filter(Boolean);

  const width = container.clientWidth || 760;
  const rowStep = 36;
  const ridgePeak = 52;
  const margin = { top: 30, right: 24, bottom: 32, left: 176 };
  const height = margin.top + rows.length * rowStep + margin.bottom;

  const hours = d3.range(5, 24);
  const x = d3.scaleLinear().domain([5, 23]).range([margin.left, width - margin.right]);

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', '100%')
    .attr('height', height);

  // Subtle vertical peak guides at 09:00 and 18:00
  for (const [hr, label, col] of [
    [9, '9 AM', 'rgba(192,132,252,0.35)'],
    [18, '6 PM PEAK', 'rgba(251,113,133,0.42)'],
  ]) {
    svg
      .append('line')
      .attr('x1', x(hr))
      .attr('x2', x(hr))
      .attr('y1', margin.top - 10)
      .attr('y2', height - margin.bottom)
      .attr('stroke', col)
      .attr('stroke-dasharray', '3,4');
    svg
      .append('text')
      .attr('x', x(hr))
      .attr('y', 14)
      .attr('text-anchor', 'middle')
      .attr('fill', col.replace('0.35', '0.9').replace('0.42', '0.95'))
      .attr('font-family', "'JetBrains Mono', monospace")
      .attr('font-size', 9.5)
      .attr('font-weight', 600)
      .text(label);
  }

  const defs = svg.append('defs');

  rows.forEach((st, idx) => {
    const baseY = margin.top + (idx + 1) * rowStep;
    const isJobHub = st.am_exit_entry_ratio >= 2.0;
    const isRes = st.am_exit_entry_ratio <= 0.45;
    const color = isJobHub ? '#FB7185' : isRes ? '#38BDF8' : (LINE_HEX[st.primary_line] || '#C084FC');

    const series = hours.map((h) => ({ h, v: st.hourly_avg_entries[h] || 0 }));
    const localMax = Math.max(1, d3.max(series, (d) => d.v));
    const yScale = d3.scaleLinear().domain([0, localMax]).range([baseY, baseY - ridgePeak]);

    const gradId = `ridge-${idx}`;
    const g = defs.append('linearGradient').attr('id', gradId).attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
    g.append('stop').attr('offset', '0%').attr('stop-color', color).attr('stop-opacity', 0.62);
    g.append('stop').attr('offset', '100%').attr('stop-color', color).attr('stop-opacity', 0.04);

    const area = d3.area().x((d) => x(d.h)).y0(baseY).y1((d) => yScale(d.v)).curve(d3.curveCatmullRom);
    const line = d3.line().x((d) => x(d.h)).y((d) => yScale(d.v)).curve(d3.curveCatmullRom);

    const rowG = svg.append('g').attr('class', 'ridge-row').style('cursor', 'pointer');

    rowG
      .append('line')
      .attr('x1', margin.left)
      .attr('x2', width - margin.right)
      .attr('y1', baseY)
      .attr('y2', baseY)
      .attr('stroke', 'rgba(148,163,184,0.1)');

    rowG.append('path').datum(series).attr('d', area).attr('fill', `url(#${gradId})`);
    rowG.append('path').datum(series).attr('d', line).attr('fill', 'none').attr('stroke', color).attr('stroke-width', 1.9);

    rowG
      .append('text')
      .attr('x', margin.left - 12)
      .attr('y', baseY - 4)
      .attr('text-anchor', 'end')
      .attr('fill', '#E2E8F0')
      .attr('font-size', 11.5)
      .attr('font-weight', 600)
      .text(st.short_name.replace(' (Interchange)', ''));

    rowG
      .append('text')
      .attr('x', margin.left - 12)
      .attr('y', baseY + 8)
      .attr('text-anchor', 'end')
      .attr('fill', color)
      .attr('font-family', "'JetBrains Mono', monospace")
      .attr('font-size', 9)
      .text(`${formatIndianNumber(st.avg_daily_entries)}/d · ${st.am_exit_entry_ratio.toFixed(1)}× AM`);

    rowG
      .on('mousemove', (evt) => {
        const [mx] = d3.pointer(evt, svg.node());
        const hr = Math.max(5, Math.min(23, Math.round(x.invert(mx))));
        showTip(
          evt,
          `<div class="dt-kicker">#${st.rank} · ${st.commuter_profile}</div>
           <div class="dt-title">${st.short_name}</div>
           <div class="dt-meta">${String(hr).padStart(2, '0')}:00 → <strong>${formatIndianNumber(st.hourly_avg_entries[hr])}</strong> entries / <strong>${formatIndianNumber(st.hourly_avg_exits[hr])}</strong> exits</div>`,
        );
      })
      .on('mouseleave', hideTip)
      .on('click', () => {
        if (onSelectStation) onSelectStation(st);
      });
  });

  // Bottom time axis
  for (const hr of [5, 8, 11, 14, 17, 20, 23]) {
    svg
      .append('text')
      .attr('x', x(hr))
      .attr('y', height - 8)
      .attr('text-anchor', 'middle')
      .attr('fill', '#8B9BB4')
      .attr('font-family', "'JetBrains Mono', monospace")
      .attr('font-size', 10)
      .text(`${String(hr).padStart(2, '0')}:00`);
  }
}

/**
 * 3. Custom D3.js Alluvial Ribbon Flow for BBMP ₹19,927 Cr Budget
 */
export function renderBudgetAlluvial(container, budget) {
  const d3 = window.d3;
  container.innerHTML = '';

  const fy26 = budget.receipts_history[budget.receipts_history.length - 1];
  const width = container.clientWidth || 1100;
  const height = 370;
  const padX = 165;
  const topY = 18;
  const usableH = height - 36;
  const barW = 14;
  const leftX = padX;
  const midX = width / 2 - barW / 2;
  const rightX = width - padX - barW;

  const leftItems = [
    { name: 'State & Central Grants', value: fy26.grants, color: '#FACC15' },
    { name: 'Non-Tax (FAR + Ads)', value: fy26.non_tax, color: '#FB923C' },
    { name: 'Property Tax', value: fy26.property_tax, color: '#34D399' },
    { name: 'Other & Extra-Ord.', value: fy26.extraordinary + fy26.other_tax_cess, color: '#64748B' },
  ];

  const rightItems = [
    { name: 'Public Works', share: '72%', value: 14250, color: '#38BDF8' },
    { name: 'Solid Waste', share: '12%', value: 2391, color: '#10B981' },
    { name: 'Admin & Welfare', share: '8%', value: 1594, color: '#818CF8' },
    { name: 'Health & Revenue', share: '6%', value: 1196, color: '#C084FC' },
    { name: 'Horticulture & Plan', share: '3%', value: 598, color: '#2DD4BF' },
    { name: 'Education', share: '1%', value: 184, color: '#FACC15' },
    { name: 'Urban Forestry', share: '0.3%', value: 52, color: '#FB7185' },
  ];

  function layoutColumn(items, gap = 8) {
    const total = d3.sum(items, (d) => d.value);
    const totalGap = gap * (items.length - 1);
    const scale = (usableH - totalGap) / total;
    let y = topY;
    return items.map((d) => {
      const h = Math.max(4, d.value * scale);
      const out = { ...d, y0: y, y1: y + h, h };
      y += h + gap;
      return out;
    });
  }

  const leftNodes = layoutColumn(leftItems, 10);
  const rightNodes = layoutColumn(rightItems, 8);
  const leftTotal = d3.sum(leftItems, (d) => d.value);
  const rightTotal = d3.sum(rightItems, (d) => d.value);

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', '100%')
    .attr('height', height);

  const defs = svg.append('defs');

  function ribbonPath(x0, y0a, y0b, x1, y1a, y1b) {
    const mx = (x0 + x1) / 2;
    return `M${x0},${y0a} C${mx},${y0a} ${mx},${y1a} ${x1},${y1a} L${x1},${y1b} C${mx},${y1b} ${mx},${y0b} ${x0},${y0b} Z`;
  }

  // Center pool bar
  const poolH = usableH * 0.92;
  const poolY0 = topY + (usableH - poolH) / 2;

  // Left -> Center ribbons
  let curMidY = poolY0;
  leftNodes.forEach((n, i) => {
    const sliceH = (n.value / leftTotal) * poolH;
    const gid = `al-l-${i}`;
    const g = defs.append('linearGradient').attr('id', gid).attr('x1', '0%').attr('x2', '100%');
    g.append('stop').attr('offset', '0%').attr('stop-color', n.color).attr('stop-opacity', 0.58);
    g.append('stop').attr('offset', '100%').attr('stop-color', '#38BDF8').attr('stop-opacity', 0.25);

    svg
      .append('path')
      .attr('class', 'alluvial-ribbon')
      .attr('d', ribbonPath(leftX + barW, n.y0, n.y1, midX, curMidY, curMidY + sliceH))
      .attr('fill', `url(#${gid})`)
      .on('mousemove', (evt) =>
        showTip(evt, `<div class="dt-kicker">FY 2025–26 RECEIPT SOURCE</div><div class="dt-title">${n.name}</div><div class="dt-meta">${formatCrore(n.value)} (${((n.value / leftTotal) * 100).toFixed(1)}%)</div>`),
      )
      .on('mouseleave', hideTip);

    curMidY += sliceH;
  });

  // Center -> Right ribbons
  curMidY = poolY0;
  rightNodes.forEach((n, i) => {
    const sliceH = (n.value / rightTotal) * poolH;
    const gid = `al-r-${i}`;
    const g = defs.append('linearGradient').attr('id', gid).attr('x1', '0%').attr('x2', '100%');
    g.append('stop').attr('offset', '0%').attr('stop-color', '#38BDF8').attr('stop-opacity', 0.28);
    g.append('stop').attr('offset', '100%').attr('stop-color', n.color).attr('stop-opacity', 0.65);

    svg
      .append('path')
      .attr('class', 'alluvial-ribbon')
      .attr('d', ribbonPath(midX + barW, curMidY, curMidY + sliceH, rightX, n.y0, n.y1))
      .attr('fill', `url(#${gid})`)
      .on('mousemove', (evt) =>
        showTip(evt, `<div class="dt-kicker">FY 2025–26 ALLOCATION</div><div class="dt-title">${n.name} (${n.share})</div><div class="dt-meta">${formatCrore(n.value)}</div>`),
      )
      .on('mouseleave', hideTip);

    curMidY += sliceH;
  });

  // Draw Left Nodes + Labels
  leftNodes.forEach((n) => {
    svg.append('rect').attr('x', leftX).attr('y', n.y0).attr('width', barW).attr('height', n.h).attr('rx', 3).attr('fill', n.color);
    svg.append('text').attr('x', leftX - 10).attr('y', n.y0 + n.h / 2 - 2).attr('text-anchor', 'end').attr('fill', '#F8FAFC').attr('font-size', 11.5).attr('font-weight', 600).text(n.name);
    svg.append('text').attr('x', leftX - 10).attr('y', n.y0 + n.h / 2 + 11).attr('text-anchor', 'end').attr('fill', n.color).attr('font-family', "'JetBrains Mono', monospace").attr('font-size', 10).text(formatCrore(n.value));
  });

  // Center Node
  svg.append('rect').attr('x', midX).attr('y', poolY0).attr('width', barW).attr('height', poolH).attr('rx', 4).attr('fill', '#38BDF8');
  svg.append('text').attr('x', midX + barW / 2).attr('y', poolY0 - 6).attr('text-anchor', 'middle').attr('fill', '#38BDF8').attr('font-family', "'JetBrains Mono', monospace").attr('font-size', 10).attr('font-weight', 700).text('₹19,927 Cr POOL');

  // Draw Right Nodes + Labels
  rightNodes.forEach((n) => {
    svg.append('rect').attr('x', rightX).attr('y', n.y0).attr('width', barW).attr('height', n.h).attr('rx', 3).attr('fill', n.color);
    svg.append('text').attr('x', rightX + barW + 10).attr('y', n.y0 + n.h / 2 + 4).attr('fill', n.name === 'Urban Forestry' ? '#FB7185' : '#F8FAFC').attr('font-size', 11).attr('font-weight', 600).text(`${n.name} · ${n.share}`);
  });
}

/**
 * 4. True-Area Proportional Circle Shock (Visually compares ₹73,600 Cr SPV vs ₹19,927 Cr vs ₹51.69 Cr Forestry)
 */
export function renderBudgetBubbleShock(container) {
  const d3 = window.d3;
  container.innerHTML = '';

  const width = container.clientWidth || 540;
  const height = 260;

  const items = [
    { label: 'Off-Budget SPV', sub: 'Tunnels + Flyovers', crore: 73600, color: '#FB7185', cx: width * 0.28, cy: height * 0.52 },
    { label: 'BBMP Annual', sub: 'FY 2025–26 Total', crore: 19927, color: '#38BDF8', cx: width * 0.66, cy: height * 0.52 },
    { label: 'Street Dogs', sub: '₹60 Cr', crore: 60, color: '#FACC15', cx: width * 0.86, cy: height * 0.37 },
    { label: 'Urban Forestry', sub: '₹51.69 Cr (0.3%)', crore: 51.69, color: '#34D399', cx: width * 0.86, cy: height * 0.68 },
  ];

  // True mathematical area scale: radius proportional to sqrt(crore)
  const rScale = d3.scaleSqrt().domain([0, 73600]).range([0, 102]);

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', '100%')
    .attr('height', height);

  items.forEach((d) => {
    const r = Math.max(4.5, rScale(d.crore));
    const g = svg.append('g').style('cursor', 'pointer');

    // Soft halo
    g.append('circle').attr('cx', d.cx).attr('cy', d.cy).attr('r', r + 6).attr('fill', d.color).attr('fill-opacity', 0.12);
    g.append('circle').attr('cx', d.cx).attr('cy', d.cy).attr('r', r).attr('fill', d.color).attr('fill-opacity', d.crore > 1000 ? 0.24 : 0.95).attr('stroke', d.color).attr('stroke-width', 2);

    if (d.crore > 1000) {
      g.append('text').attr('x', d.cx).attr('y', d.cy - 4).attr('text-anchor', 'middle').attr('fill', '#FFFFFF').attr('font-family', "'Space Grotesk', sans-serif").attr('font-size', d.crore > 50000 ? 20 : 15).attr('font-weight', 700).text(`₹${formatIndianNumber(d.crore)} Cr`);
      g.append('text').attr('x', d.cx).attr('y', d.cy + 14).attr('text-anchor', 'middle').attr('fill', d.color).attr('font-size', 11).attr('font-weight', 600).text(d.label);
      g.append('text').attr('x', d.cx).attr('y', d.cy + 28).attr('text-anchor', 'middle').attr('fill', '#94A3B8').attr('font-size', 9.5).text(d.sub);
    } else {
      g.append('text').attr('x', d.cx).attr('y', d.cy - 14).attr('text-anchor', 'middle').attr('fill', d.color).attr('font-size', 10.5).attr('font-weight', 700).text(d.label);
      g.append('text').attr('x', d.cx).attr('y', d.cy + 19).attr('text-anchor', 'middle').attr('fill', '#CBD5E1').attr('font-family', "'JetBrains Mono', monospace").attr('font-size', 9.5).text(d.sub);
    }

    g.on('mousemove', (evt) =>
      showTip(evt, `<div class="dt-kicker">TRUE-AREA SCALE</div><div class="dt-title">${d.label}</div><div class="dt-meta">${formatCrore(d.crore, d.crore < 100 ? 2 : 0)} · ${d.sub}</div>`),
    ).on('mouseleave', hideTip);
  });
}

/**
 * 5. IISc 80-Ward Interactive Unit Dot Matrix (1 glowing dot = 1 real critical ward!)
 */
export function renderWaterUnitMatrix(container, groundwater, { onSelectWard } = {}) {
  const d3 = window.d3;
  container.innerHTML = '';

  const width = container.clientWidth || 540;
  const groups = ['West', 'North', 'Central', 'South', 'East'];
  const byCorp = groups.map((corp) => ({
    corp,
    color: CORP_HEX[corp],
    wards: groundwater.wards.filter((w) => w.gba_corporation === corp),
  }));

  const rowH = 44;
  const margin = { top: 14, left: 108, right: 20, bottom: 10 };
  const height = margin.top + byCorp.length * rowH + margin.bottom;
  const dotSpacing = Math.min(15.5, (width - margin.left - margin.right) / 27);

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', '100%')
    .attr('height', height);

  byCorp.forEach((grp, rIdx) => {
    const cy = margin.top + rIdx * rowH + 20;

    svg
      .append('text')
      .attr('x', margin.left - 14)
      .attr('y', cy + 1)
      .attr('text-anchor', 'end')
      .attr('fill', '#F8FAFC')
      .attr('font-size', 12)
      .attr('font-weight', 700)
      .text(grp.corp);

    svg
      .append('text')
      .attr('x', margin.left - 14)
      .attr('y', cy + 14)
      .attr('text-anchor', 'end')
      .attr('fill', grp.color)
      .attr('font-family', "'JetBrains Mono', monospace")
      .attr('font-size', 9.5)
      .text(`${grp.wards.length} wards`);

    grp.wards.forEach((w, cIdx) => {
      const cx = margin.left + cIdx * dotSpacing + 6;
      svg
        .append('circle')
        .attr('cx', cx)
        .attr('cy', cy + 4)
        .attr('r', 5)
        .attr('fill', grp.color)
        .attr('fill-opacity', 0.85)
        .style('cursor', 'pointer')
        .on('mousemove', (evt) => {
          d3.select(evt.currentTarget).attr('r', 7.5).attr('fill-opacity', 1);
          showTip(
            evt,
            `<div class="dt-kicker dt-water">IISc CRITICAL WARD · GBA ${w.gba_corporation}</div>
             <div class="dt-title">#${w.bbmp_ward_no} ${w.bbmp_ward_name}</div>
             <div class="dt-meta">GBA 2025: ${w.gba_ward_name} · Click to locate on map</div>`,
          );
        })
        .on('mouseleave', (evt) => {
          d3.select(evt.currentTarget).attr('r', 5).attr('fill-opacity', 0.85);
          hideTip();
        })
        .on('click', () => {
          if (onSelectWard) onSelectWard(w);
        });
    });
  });
}

/**
 * 6. D3 Smooth 512-Day Ticketing Shift (NCMC 35.9x Surge)
 */
export function renderTicketingD3(container, monthlyTracker) {
  const d3 = window.d3;
  container.innerHTML = '';

  const width = container.clientWidth || 540;
  const height = 240;
  const margin = { top: 20, right: 16, bottom: 30, left: 42 };

  const x = d3.scalePoint().domain(monthlyTracker.map((d) => d.month)).range([margin.left, width - margin.right]);
  const maxY = d3.max(monthlyTracker, (d) => Math.max(d.avg_smart_cards, d.avg_tokens, d.avg_qr, d.avg_ncmc)) * 1.1;
  const y = d3.scaleLinear().domain([0, maxY]).range([height - margin.bottom, margin.top]);

  const svg = d3
    .select(container)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .attr('width', '100%')
    .attr('height', height);

  // Gridlines
  for (const t of y.ticks(4)) {
    svg.append('line').attr('x1', margin.left).attr('x2', width - margin.right).attr('y1', y(t)).attr('y2', y(t)).attr('stroke', 'rgba(148,163,184,0.1)');
    svg.append('text').attr('x', margin.left - 8).attr('y', y(t) + 3).attr('text-anchor', 'end').attr('fill', '#64748B').attr('font-family', "'JetBrains Mono', monospace").attr('font-size', 9.5).text(`${Math.round(t / 1000)}k`);
  }

  const defs = svg.append('defs');
  const g = defs.append('linearGradient').attr('id', 'ncmc-area').attr('x1', 0).attr('x2', 0).attr('y1', 0).attr('y2', 1);
  g.append('stop').attr('offset', '0%').attr('stop-color', '#FB923C').attr('stop-opacity', 0.38);
  g.append('stop').attr('offset', '100%').attr('stop-color', '#FB923C').attr('stop-opacity', 0.02);

  const ncmcArea = d3.area().x((d) => x(d.month)).y0(height - margin.bottom).y1((d) => y(d.avg_ncmc)).curve(d3.curveCatmullRom);
  svg.append('path').datum(monthlyTracker).attr('d', ncmcArea).attr('fill', 'url(#ncmc-area)');

  const series = [
    { key: 'avg_smart_cards', label: 'Smart Cards', color: '#C084FC', w: 2 },
    { key: 'avg_tokens', label: 'Tokens', color: '#64748B', w: 1.5 },
    { key: 'avg_qr', label: 'QR', color: '#34D399', w: 2 },
    { key: 'avg_ncmc', label: 'NCMC 35.9×', color: '#FB923C', w: 2.8 },
  ];

  series.forEach((s) => {
    const ln = d3.line().x((d) => x(d.month)).y((d) => y(d[s.key])).curve(d3.curveCatmullRom);
    svg.append('path').datum(monthlyTracker).attr('d', ln).attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', s.w);
  });

  // Clean x labels (prevent right-edge collision)
  const lastIdx = monthlyTracker.length - 1;
  monthlyTracker.forEach((d, idx) => {
    if ((idx % 6 === 0 && lastIdx - idx >= 4) || idx === lastIdx) {
      svg.append('text').attr('x', x(d.month)).attr('y', height - 8).attr('text-anchor', idx === lastIdx ? 'end' : 'middle').attr('fill', '#8B9BB4').attr('font-family', "'JetBrains Mono', monospace").attr('font-size', 9.5).text(d.month);
    }
  });

  // Inline top-left minimal legend
  series.forEach((s, i) => {
    const lx = margin.left + i * 96;
    svg.append('circle').attr('cx', lx).attr('cy', 9).attr('r', 3.5).attr('fill', s.color);
    svg.append('text').attr('x', lx + 8).attr('y', 12).attr('fill', '#CBD5E1').attr('font-size', 10).attr('font-weight', 600).text(s.label);
  });
}
