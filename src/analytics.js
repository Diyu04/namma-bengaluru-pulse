/**
 * Pure analytics, filtering, and formatting utilities for Namma Bengaluru Pulse.
 * Zero DOM dependencies so every function is directly unit-tested with `node --test`.
 */

export const LINE_META = {
  purple: { label: 'Purple Line', short: 'Purple', color: '#7B2CBF', bg: '#F3E8FF', text: '#581C87' },
  green: { label: 'Green Line', short: 'Green', color: '#15803D', bg: '#DCFCE7', text: '#14532D' },
  yellow: { label: 'Yellow Line', short: 'Yellow', color: '#CA8A04', bg: '#FEF9C3', text: '#713F12' },
  interchange: { label: 'Interchange', short: 'Interchange', color: '#0F172A', bg: '#E2E8F0', text: '#0F172A' },
};

export function formatIndianNumber(n) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  return new Intl.NumberFormat('en-IN').format(Math.round(Number(n)));
}

export function formatCrore(n, decimals = 0) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const num = Number(n);
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(num)} Cr`;
}

export function formatHour(hour) {
  const h = Number(hour);
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

export function filterStations(stations, { line = 'all', profile = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return stations.filter((s) => {
    if (line !== 'all') {
      if (line === 'interchange') {
        if (!s.is_interchange) return false;
      } else if (!s.lines.includes(line)) {
        return false;
      }
    }
    if (profile !== 'all' && s.commuter_profile !== profile) {
      return false;
    }
    if (q) {
      const hay = `${s.name} ${s.short_name} ${s.code} ${s.lines.join(' ')} ${s.commuter_profile}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function sortStations(stations, sortBy = 'avg_daily_entries', dir = 'desc') {
  const mult = dir === 'asc' ? 1 : -1;
  return [...stations].sort((a, b) => {
    if (sortBy === 'name' || sortBy === 'short_name') {
      return mult * a.short_name.localeCompare(b.short_name);
    }
    return mult * ((a[sortBy] ?? 0) - (b[sortBy] ?? 0));
  });
}

export function getTopStations(stations, limit = 10, metric = 'avg_daily_entries') {
  return sortStations(stations, metric, 'desc').slice(0, limit);
}

export function getJobHubStations(stations, minDailyEntries = 3000, limit = 8) {
  return stations
    .filter((s) => s.avg_daily_entries >= minDailyEntries)
    .sort((a, b) => b.am_exit_entry_ratio - a.am_exit_entry_ratio)
    .slice(0, limit);
}

export function getResidentialOriginStations(stations, minDailyEntries = 2000, limit = 8) {
  return stations
    .filter((s) => s.avg_daily_entries >= minDailyEntries && s.am_exit_entry_ratio > 0)
    .sort((a, b) => a.am_exit_entry_ratio - b.am_exit_entry_ratio)
    .slice(0, limit);
}

export function computeStationCongestionStats(stations) {
  if (!stations.length) {
    return { totalAvgDaily: 0, top10SharePct: 0, medianAvgDaily: 0, busiest: null, quietest: null };
  }
  const sorted = sortStations(stations, 'avg_daily_entries', 'desc');
  const totalAvgDaily = sorted.reduce((acc, s) => acc + s.avg_daily_entries, 0);
  const top10Sum = sorted.slice(0, 10).reduce((acc, s) => acc + s.avg_daily_entries, 0);
  const mid = Math.floor(sorted.length / 2);
  const medianAvgDaily = sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1].avg_daily_entries + sorted[mid].avg_daily_entries) / 2)
    : sorted[mid].avg_daily_entries;

  return {
    totalAvgDaily,
    top10SharePct: Number(((top10Sum / totalAvgDaily) * 100).toFixed(1)),
    medianAvgDaily,
    busiest: sorted[0],
    quietest: sorted[sorted.length - 1],
  };
}

export function filterBudgetItems(items, { query = '', category = 'all' } = {}) {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (q) {
      const hay = Object.values(item).join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function filterStressWards(wards, { corporation = 'all', query = '' } = {}) {
  const q = query.trim().toLowerCase();
  return wards.filter((w) => {
    if (corporation !== 'all' && w.gba_corporation !== corporation) return false;
    if (q) {
      const hay = `${w.bbmp_ward_no} ${w.bbmp_ward_name} ${w.gba_ward_name} ${w.gba_corporation}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function validateBundleIntegrity(data) {
  const errors = [];
  if (!data?.metro?.stations || data.metro.stations.length !== 83) {
    errors.push(`Expected 83 metro stations, got ${data?.metro?.stations?.length}`);
  }
  if (!data?.budget?.departments || data.budget.departments.length !== 10) {
    errors.push(`Expected 10 BBMP departments, got ${data?.budget?.departments?.length}`);
  }
  if (!data?.groundwater?.wards || data.groundwater.wards.length !== 80) {
    errors.push(`Expected 80 IISc stress wards, got ${data?.groundwater?.wards?.length}`);
  }

  for (const s of data?.metro?.stations ?? []) {
    if (typeof s.lat !== 'number' || typeof s.lng !== 'number' || Number.isNaN(s.lat) || Number.isNaN(s.lng)) {
      errors.push(`Invalid coordinates for station ${s.name}`);
    } else if (s.lat < 12.7 || s.lat > 13.2 || s.lng < 77.4 || s.lng > 77.8) {
      errors.push(`Out-of-bounds Bengaluru coordinates for ${s.name}: (${s.lat}, ${s.lng})`);
    }
    if (!Array.isArray(s.hourly_avg_entries) || s.hourly_avg_entries.length !== 24) {
      errors.push(`Expected 24 hourly entries for ${s.name}`);
    }
  }

  const spvSum = (data?.budget?.spv_megaprojects ?? []).reduce((a, x) => a + x.crore, 0);
  if (spvSum !== 73600) {
    errors.push(`Expected SPV megaprojects sum 73600 Cr, got ${spvSum}`);
  }

  return { ok: errors.length === 0, errors };
}
