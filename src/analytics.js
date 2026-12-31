/**
 * Pure analytics, geospatial proximity, comparator, crowd-planning, and tax-split
 * utilities for Namma Bengaluru Pulse. Zero DOM dependencies for `node --test`.
 */

export const LINE_META = {
  purple: { label: 'Purple Line', short: 'Purple', color: '#A855F7', bg: '#F3E8FF', text: '#581C87' },
  green: { label: 'Green Line', short: 'Green', color: '#10B981', bg: '#DCFCE7', text: '#14532D' },
  yellow: { label: 'Yellow Line', short: 'Yellow', color: '#EAB308', bg: '#FEF9C3', text: '#713F12' },
  interchange: { label: 'Interchange', short: 'Interchange', color: '#38BDF8', bg: '#E0F2FE', text: '#0C4A6E' },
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

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Evaluates groundwater stress proximity for any Bengaluru Metro station
 * using real IISc Jan 2025 80-ward centroids.
 */
export function computeStationWaterStress(station, wards, radiusKm = 3.0) {
  const withDist = wards
    .map((w) => ({ ...w, distance_km: Number(haversineKm(station.lat, station.lng, w.lat, w.lng).toFixed(2)) }))
    .sort((a, b) => a.distance_km - b.distance_km);

  const nearby = withDist.filter((w) => w.distance_km <= radiusKm);
  const nearest = withDist[0] || null;
  let riskLevel = 'Lower';
  if (nearby.length >= 4 || (nearest && nearest.distance_km <= 0.9)) riskLevel = 'Critical';
  else if (nearby.length >= 2) riskLevel = 'High';
  else if (nearby.length === 1) riskLevel = 'Moderate';

  return {
    nearbyCount: nearby.length,
    radiusKm,
    nearestWard: nearest,
    nearbyWards: nearby.slice(0, 6),
    riskLevel,
  };
}

/**
 * Finds the Best Time to Ride (quietest practical commute hour 07:00-21:00)
 * vs Peak Crush Hour, plus exact crowd reduction from shifting +/- 1 hr.
 */
export function getBestAndWorstRideHours(station, mode = 'entries') {
  const arr = mode === 'exits' ? station.hourly_avg_exits : station.hourly_avg_entries;
  const commuteHours = [];
  for (let h = 7; h <= 21; h += 1) {
    commuteHours.push({ hour: h, volume: arr[h] || 0 });
  }
  const worst = commuteHours.reduce((best, cur) => (cur.volume > best.volume ? cur : best), commuteHours[0]);
  const best = commuteHours.reduce((min, cur) => (cur.volume < min.volume ? cur : min), commuteHours[0]);

  const prevVol = arr[Math.max(6, worst.hour - 1)] || 0;
  const nextVol = arr[Math.min(22, worst.hour + 1)] || 0;
  const betterShiftHour = prevVol <= nextVol ? Math.max(6, worst.hour - 1) : Math.min(22, worst.hour + 1);
  const betterShiftVol = Math.min(prevVol, nextVol);
  const shiftSavingsPct = worst.volume > 0 ? Math.round(((worst.volume - betterShiftVol) / worst.volume) * 100) : 0;

  return {
    worstHour: worst.hour,
    worstVolume: worst.volume,
    bestHour: best.hour,
    bestVolume: best.volume,
    betterShiftHour,
    betterShiftVol,
    shiftSavingsPct,
    quieterMultiple: best.volume > 0 ? Number((worst.volume / best.volume).toFixed(1)) : 1,
  };
}

/**
 * Side-by-side Neighbourhood / Station Comparator ("Compare Any 2 Bengaluru Areas").
 */
export function compareTwoStations(stationA, stationB, wards, allStations) {
  const maxDaily = Math.max(...allStations.map((s) => s.avg_daily_entries), 1);
  const maxPeak = Math.max(...allStations.map((s) => s.peak_hour_avg_entries), 1);

  function profileOne(s) {
    const water = computeStationWaterStress(s, wards, 3.0);
    const ride = getBestAndWorstRideHours(s, 'entries');
    const weekendShare = s.avg_weekday_entries > 0
      ? Math.round((s.avg_weekend_entries / s.avg_weekday_entries) * 100)
      : 0;

    return {
      station: s,
      water,
      ride,
      weekendSharePct: weekendShare,
      radarScores: [
        Math.round((s.avg_daily_entries / maxDaily) * 100), // Daily Traffic
        Math.round((s.peak_hour_avg_entries / maxPeak) * 100), // Peak Crush
        Math.min(100, Math.round((s.am_exit_entry_ratio / 7.5) * 100)), // Office Magnet
        Math.min(100, water.nearbyCount * 16 + (water.nearestWard?.distance_km < 1.5 ? 25 : 0)), // Water Stress
        Math.min(100, weekendShare), // Weekend Buzz
      ],
    };
  }

  const a = profileOne(stationA);
  const b = profileOne(stationB);

  const busier = a.station.avg_daily_entries >= b.station.avg_daily_entries ? a.station : b.station;
  const quieter = busier === a.station ? b.station : a.station;
  const ratio = quieter.avg_daily_entries > 0
    ? (busier.avg_daily_entries / quieter.avg_daily_entries).toFixed(1)
    : '1.0';

  const drier = a.water.nearbyCount >= b.water.nearbyCount ? a : b;
  const verdict = `${busier.short_name} handles ${ratio}× more daily riders than ${quieter.short_name}. Groundwater stress is heavier near ${drier.station.short_name} (${drier.water.nearbyCount} IISc critical wards within 3 km).`;

  return { a, b, verdict };
}

/**
 * Interactive BBMP Tax-Rupee Calculator ("Where Does My ₹10,000 Property Tax Go?").
 */
export function computeTaxRupeeSplit(amountInr, budget) {
  const amt = Math.max(0, Number(amountInr) || 0);
  const totalCr = budget.summary.total_expenditure_cr;
  const depts = budget.departments.map((d) => {
    const rupees = d.exact_published
      ? Number(((amt * d.crore) / totalCr).toFixed(2))
      : Number(((amt * d.share_pct) / 100).toFixed(2));
    return {
      department: d.department,
      share_pct: d.share_pct,
      rupees,
    };
  });
  const streetDogsRupees = Number(((amt * budget.summary.street_dog_budget_cr) / totalCr).toFixed(2));
  const forestryRupees = Number(((amt * budget.summary.urban_forestry_cr) / totalCr).toFixed(2));

  return {
    amountInr: amt,
    departments: depts,
    streetDogsRupees,
    forestryRupees,
  };
}

/**
 * Builds the 18-hour (06:00-23:00) x N-station Crowd Heatmap matrix for ECharts 5.
 */
export function buildCrowdHeatmapMatrix(stations, { line = 'all', mode = 'entries', limit = 25 } = {}) {
  const hours = Array.from({ length: 18 }, (_, i) => i + 6); // 06..23
  const filtered = sortStations(filterStations(stations, { line }), 'avg_daily_entries', 'desc').slice(0, limit);
  const yLabels = filtered.map((s) => s.short_name.replace(' (Interchange)', ''));
  const xLabels = hours.map((h) => `${String(h).padStart(2, '0')}:00`);

  const cells = [];
  let maxVal = 0;
  filtered.forEach((s, yIdx) => {
    const arr = mode === 'exits' ? s.hourly_avg_exits : s.hourly_avg_entries;
    hours.forEach((h, xIdx) => {
      const v = arr[h] || 0;
      if (v > maxVal) maxVal = v;
      cells.push([xIdx, yIdx, v]);
    });
  });

  return { stations: filtered, xLabels, yLabels, cells, maxVal };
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
    if (!Array.isArray(s.hourly_avg_exits) || s.hourly_avg_exits.length !== 24) {
      errors.push(`Expected 24 hourly exits for ${s.name}`);
    }
  }

  const spvSum = (data?.budget?.spv_megaprojects ?? []).reduce((a, x) => a + x.crore, 0);
  if (spvSum !== 73600) {
    errors.push(`Expected SPV megaprojects sum 73600 Cr, got ${spvSum}`);
  }

  return { ok: errors.length === 0, errors };
}
