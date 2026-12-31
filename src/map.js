/**
 * Deck.gl 24-Hour Living Bengaluru Metro & Groundwater Pulse Map.
 *
 * Features:
 * - Label-free minimalist Esri Dark/Light Gray Base (zero suburb text clutter)
 * - Animated TripsLayer commuter light-trails gliding along Purple, Green, Yellow lines
 * - Dynamic Tidal Color Mode: stations glow CYAN when net boarding (commuters leaving)
 *   and NEON CORAL when net alighting (commuters arriving), reversing between 9 AM & 6 PM!
 * - Smooth GPU HeatmapLayer for IISc's 80 critically groundwater-stressed wards
 */

import { formatIndianNumber } from './analytics.js?v=6';

const LINE_RGB = {
  purple: [192, 132, 252],
  green: [52, 211, 153],
  yellow: [250, 204, 21],
  interchange: [56, 189, 248],
};

const CYAN_RGB = [34, 211, 238]; // Net Boarding (Residential departure surge)
const CORAL_RGB = [251, 113, 133]; // Net Alighting (Office arrival surge)
const BALANCED_RGB = [192, 132, 252];

const ANCHOR_LABELS = new Set([
  'Nadaprabhu Kempegowda Station, Majestic',
  'Benniganahalli',
  'Indiranagar',
  'Sri Sathya Sai Hospital',
  'Yeshwantpur',
  'Electronic City',
]);

const LABEL_SHORT = {
  'Nadaprabhu Kempegowda Station, Majestic': 'MAJESTIC',
  Benniganahalli: 'BENNIGANAHALLI (#2)',
  Indiranagar: 'INDIRANAGAR',
  'Sri Sathya Sai Hospital': 'WHITEFIELD IT (10.6×)',
  Yeshwantpur: 'YESHWANTPUR',
  'Electronic City': 'ELECTRONIC CITY',
};

const LOOP_LENGTH = 1000;

function buildAnimatedTrips(polylines) {
  const trips = [];
  const counts = { purple: 18, green: 15, yellow: 9 };

  for (const [lineKey, latLngs] of Object.entries(polylines)) {
    const forward = latLngs.map(([lat, lng]) => [lng, lat]);
    const backward = [...forward].reverse();
    const color = LINE_RGB[lineKey] || LINE_RGB.purple;
    const n = counts[lineKey] || 10;

    for (let i = 0; i < n; i += 1) {
      const path = i % 2 === 0 ? forward : backward;
      const phaseOffset = (i / n) * LOOP_LENGTH;
      const duration = 350 + (i % 4) * 55;
      for (const shift of [-LOOP_LENGTH, 0, LOOP_LENGTH]) {
        const start = phaseOffset + shift;
        const timestamps = path.map((_, idx) => start + (idx / (path.length - 1)) * duration);
        trips.push({ line: lineKey, color, path, timestamps });
      }
    }
  }
  return trips;
}

function createCleanStyle(theme = 'dark') {
  const isLight = theme === 'light';
  const tileUrl = isLight
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';

  return {
    version: 8,
    sources: {
      'esri-clean': {
        type: 'raster',
        tiles: [tileUrl],
        tileSize: 256,
        attribution: '&copy; Esri, OpenStreetMap contributors',
      },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': isLight ? '#F1F5F9' : '#050811' } },
      {
        id: 'esri-base',
        type: 'raster',
        source: 'esri-clean',
        paint: isLight
          ? { 'raster-opacity': 0.92, 'raster-contrast': 0.1 }
          : { 'raster-opacity': 0.88, 'raster-brightness-max': 0.62, 'raster-contrast': 0.24, 'raster-saturation': -0.85 },
      },
    ],
  };
}

export function createBengaluruPulseMap(containerId, data, { onSelectStation, onHourTick, initialTheme = 'dark' } = {}) {
  const maplibregl = window.maplibregl;
  const deck = window.deck;
  if (!maplibregl || !deck) throw new Error('MapLibre GL / Deck.gl failed to load');

  const INITIAL_VIEW = {
    center: [77.602, 12.956],
    zoom: 11.2,
    pitch: 32,
    bearing: -8,
  };

  const map = new maplibregl.Map({
    container: containerId,
    style: createCleanStyle(initialTheme),
    center: INITIAL_VIEW.center,
    zoom: INITIAL_VIEW.zoom,
    pitch: INITIAL_VIEW.pitch,
    bearing: INITIAL_VIEW.bearing,
    minZoom: 9.8,
    maxZoom: 15.5,
    antialias: true,
    attributionControl: true,
  });

  const tooltipEl = document.createElement('div');
  tooltipEl.className = 'deck-tooltip hidden';
  document.getElementById(containerId).parentElement.appendChild(tooltipEl);

  const linePaths = Object.entries(data.metro.polylines).map(([lineKey, latLngs]) => ({
    line: lineKey,
    color: LINE_RGB[lineKey] || LINE_RGB.purple,
    path: latLngs.map(([lat, lng]) => [lng, lat]),
  }));

  const allTrips = buildAnimatedTrips(data.metro.polylines);
  const anchorStations = data.metro.stations.filter((s) => ANCHOR_LABELS.has(s.name));

  let visibleStations = data.metro.stations;
  let selectedStationName = data.metro.stations[1]?.name || null;
  let layerMode = 'metro'; // 'metro' | 'both' | 'water'
  let colorMode = 'tide'; // 'tide' (Cyan boarding vs Coral alighting) | 'line'
  let theme = initialTheme;
  let currentHourFloat = 9.0; // Start at 09:00 AM to immediately showcase Cyan origins vs Coral job hubs!
  let playing = true;
  let tripTime = 0;
  let lastFrameTs = performance.now();
  let lastReportedHour = 9;

  const overlay = new deck.MapboxOverlay({ interleaved: false, layers: [] });
  map.addControl(overlay);

  function interpFlow(station, hourFloat) {
    const h0 = Math.floor(hourFloat) % 24;
    const h1 = (h0 + 1) % 24;
    const f = hourFloat - Math.floor(hourFloat);
    const entries = (station.hourly_avg_entries[h0] || 0) * (1 - f) + (station.hourly_avg_entries[h1] || 0) * f;
    const exits = (station.hourly_avg_exits[h0] || 0) * (1 - f) + (station.hourly_avg_exits[h1] || 0) * f;
    return { entries, exits, total: entries + exits };
  }

  function colorForStation(station, hourFloat) {
    if (colorMode === 'line') return LINE_RGB[station.primary_line] || LINE_RGB.purple;
    const { entries, exits } = interpFlow(station, hourFloat);
    const total = entries + exits;
    if (total < 10) return BALANCED_RGB;
    const ratio = exits / Math.max(1, entries);
    if (ratio >= 1.35) return CORAL_RGB; // Office / Destination flare
    if (ratio <= 0.74) return CYAN_RGB; // Residential / Origin launchpad
    return BALANCED_RGB;
  }

  function showTooltip(info) {
    if (!info || !info.object) {
      tooltipEl.classList.add('hidden');
      return;
    }
    const obj = info.object;
    if (obj.code) {
      const hr = Math.floor(currentHourFloat);
      const en = obj.hourly_avg_entries[hr] || 0;
      const ex = obj.hourly_avg_exits[hr] || 0;
      const tag = ex > en * 1.3 ? 'NET ARRIVALS (CORAL)' : en > ex * 1.3 ? 'NET BOARDINGS (CYAN)' : 'BALANCED FLOW';
      tooltipEl.innerHTML = `
        <div class="dt-kicker">#${obj.rank} · ${obj.code} · ${tag}</div>
        <div class="dt-title">${obj.short_name}</div>
        <div class="dt-meta">${String(hr).padStart(2, '0')}:00 → <strong>${formatIndianNumber(en)}</strong> in / <strong>${formatIndianNumber(ex)}</strong> out · ${formatIndianNumber(obj.avg_daily_entries)}/day</div>
      `;
    } else if (obj.bbmp_ward_name) {
      tooltipEl.innerHTML = `
        <div class="dt-kicker dt-water">IISc Critical Water Ward</div>
        <div class="dt-title">#${obj.bbmp_ward_no} ${obj.bbmp_ward_name}</div>
        <div class="dt-meta">GBA ${obj.gba_corporation} · ${obj.gba_ward_name}</div>
      `;
    } else {
      tooltipEl.classList.add('hidden');
      return;
    }
    tooltipEl.style.left = `${Math.min(window.innerWidth - 280, info.x + 14)}px`;
    tooltipEl.style.top = `${Math.max(12, info.y - 12)}px`;
    tooltipEl.classList.remove('hidden');
  }

  function buildLayers() {
    const showMetro = layerMode === 'metro' || layerMode === 'both';
    const showWater = layerMode === 'water' || layerMode === 'both';
    const hrBucket = Math.round(currentHourFloat * 4);
    const layers = [];

    if (showWater) {
      layers.push(
        new deck.HeatmapLayer({
          id: 'iisc-water-heatmap',
          data: data.groundwater.wards,
          getPosition: (w) => [w.lng, w.lat],
          getWeight: 1,
          radiusPixels: layerMode === 'water' ? 54 : 42,
          intensity: layerMode === 'water' ? 1.55 : 0.9,
          threshold: 0.06,
          colorRange: [
            [159, 18, 57, 30],
            [190, 18, 60, 95],
            [225, 29, 72, 150],
            [244, 63, 94, 195],
            [251, 113, 133, 230],
            [254, 205, 211, 250],
          ],
        }),
      );
      if (layerMode === 'water') {
        layers.push(
          new deck.ScatterplotLayer({
            id: 'iisc-water-dots',
            data: data.groundwater.wards,
            getPosition: (w) => [w.lng, w.lat],
            getRadius: 180,
            radiusMinPixels: 3.5,
            radiusMaxPixels: 7,
            getFillColor: [251, 113, 133, 210],
            stroked: true,
            getLineColor: [255, 255, 255, 180],
            lineWidthMinPixels: 1,
            pickable: true,
            onHover: showTooltip,
          }),
        );
      }
    }

    if (showMetro) {
      layers.push(
        new deck.PathLayer({
          id: 'metro-tracks-base',
          data: linePaths,
          getPath: (d) => d.path,
          getColor: (d) => [...d.color, theme === 'light' ? 115 : 85],
          widthUnits: 'pixels',
          getWidth: 2.5,
          capRounded: true,
          jointRounded: true,
        }),
        new deck.TripsLayer({
          id: 'metro-live-trips',
          data: allTrips,
          getPath: (d) => d.path,
          getTimestamps: (d) => d.timestamps,
          getColor: (d) => d.color,
          opacity: 0.92,
          widthMinPixels: 3.4,
          rounded: true,
          fadeTrail: true,
          trailLength: 92,
          currentTime: tripTime,
        }),
        new deck.ScatterplotLayer({
          id: 'metro-pulse-halos',
          data: visibleStations,
          getPosition: (s) => [s.lng, s.lat],
          getRadius: (s) => {
            const { total } = interpFlow(s, currentHourFloat);
            return Math.max(140, Math.min(860, 100 + Math.sqrt(total) * 10.4));
          },
          radiusMinPixels: 6,
          radiusMaxPixels: 36,
          getFillColor: (s) => {
            const rgb = colorForStation(s, currentHourFloat);
            return s.name === selectedStationName ? [...rgb, 115] : [...rgb, 66];
          },
          updateTriggers: {
            getRadius: [hrBucket],
            getFillColor: [hrBucket, colorMode, selectedStationName],
          },
        }),
        new deck.ScatterplotLayer({
          id: 'metro-station-cores',
          data: visibleStations,
          getPosition: (s) => [s.lng, s.lat],
          getRadius: (s) => {
            const { total } = interpFlow(s, currentHourFloat);
            return (s.name === selectedStationName ? 185 : 98) + Math.sqrt(total) * 2.1;
          },
          radiusMinPixels: 4,
          radiusMaxPixels: 13.5,
          getFillColor: (s) =>
            s.name === selectedStationName
              ? [255, 255, 255, 255]
              : [...colorForStation(s, currentHourFloat), 245],
          stroked: true,
          getLineColor: (s) =>
            s.name === selectedStationName
              ? [147, 51, 234, 255]
              : theme === 'light'
                ? [255, 255, 255, 230]
                : [5, 8, 17, 230],
          lineWidthMinPixels: 1.6,
          pickable: true,
          onHover: showTooltip,
          onClick: (info) => {
            if (!info.object) return;
            selectedStationName = info.object.name;
            overlay.setProps({ layers: buildLayers() });
            if (onSelectStation) onSelectStation(info.object);
          },
          updateTriggers: {
            getRadius: [hrBucket, selectedStationName],
            getFillColor: [hrBucket, colorMode, selectedStationName],
            getLineColor: [selectedStationName, theme],
          },
        }),
        new deck.TextLayer({
          id: 'metro-anchor-labels',
          data: anchorStations,
          getPosition: (s) => [s.lng, s.lat],
          getText: (s) => LABEL_SHORT[s.name] || s.short_name.toUpperCase(),
          getSize: 10.5,
          getColor: theme === 'light' ? [15, 23, 42, 235] : [226, 232, 240, 220],
          getPixelOffset: [0, -17],
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: 600,
          background: true,
          getBackgroundColor: theme === 'light' ? [255, 255, 255, 205] : [5, 8, 17, 175],
          backgroundPadding: [5, 2],
          updateTriggers: { getColor: [theme], getBackgroundColor: [theme] },
        }),
      );
    }

    return layers;
  }

  function animate(now) {
    const dt = Math.min(0.08, (now - lastFrameTs) / 1000);
    lastFrameTs = now;
    tripTime = (tripTime + dt * 115) % LOOP_LENGTH;

    if (playing) {
      currentHourFloat += dt * 0.5;
      if (currentHourFloat >= 23.2) currentHourFloat = 5.0;
      const whole = Math.floor(currentHourFloat);
      if (whole !== lastReportedHour) {
        lastReportedHour = whole;
        if (onHourTick) onHourTick(currentHourFloat);
      }
    }

    overlay.setProps({ layers: buildLayers() });
    window.requestAnimationFrame(animate);
  }

  map.on('load', () => {
    overlay.setProps({ layers: buildLayers() });
    lastFrameTs = performance.now();
    window.requestAnimationFrame(animate);
  });

  return {
    map,
    setHour(hr) {
      currentHourFloat = Math.max(5, Math.min(23, Number(hr)));
      lastReportedHour = Math.floor(currentHourFloat);
      overlay.setProps({ layers: buildLayers() });
      if (onHourTick) onHourTick(currentHourFloat);
    },
    getHour: () => currentHourFloat,
    setPlaying(flag) { playing = Boolean(flag); },
    isPlaying: () => playing,
    setLayerMode(m) { layerMode = m; overlay.setProps({ layers: buildLayers() }); },
    getLayerMode: () => layerMode,
    setColorMode(m) { colorMode = m; overlay.setProps({ layers: buildLayers() }); },
    getColorMode: () => colorMode,
    setTheme(nextTheme) {
      theme = nextTheme;
      map.setStyle(createCleanStyle(nextTheme));
      overlay.setProps({ layers: buildLayers() });
    },
    focusStation(station) {
      selectedStationName = station.name;
      if (layerMode === 'water') layerMode = 'both';
      overlay.setProps({ layers: buildLayers() });
      map.flyTo({ center: [station.lng, station.lat], zoom: 13.0, pitch: 38, bearing: -12, duration: 850 });
    },
    resetView() {
      map.flyTo({ ...INITIAL_VIEW, duration: 750 });
    },
    resize() {
      map.resize();
    },
  };
}
