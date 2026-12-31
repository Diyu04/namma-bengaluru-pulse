/**
 * Deck.gl Animated 24-Hour Bengaluru Transit & Groundwater Pulse Engine.
 *
 * Uses a 100% label-free minimalist Esri Dark Gray Base canvas inside MapLibre GL
 * overlaid with Deck.gl WebGL layers:
 * - PathLayer: sleek architectural metro corridors
 * - TripsLayer: live animated luminous commuter trails gliding along all 3 lines
 * - ScatterplotLayer: breathing soft-bloom halos sized by REAL hourly RTI ridership
 * - HeatmapLayer: smooth GPU thermal glow for IISc's 80 groundwater-stressed wards
 * - TextLayer: ONLY 6 anchor landmarks so the map stays gallery-clean
 */

import { formatIndianNumber, formatHour } from './analytics.js';

const LINE_RGB = {
  purple: [192, 132, 252],
  green: [52, 211, 153],
  yellow: [250, 204, 21],
  interchange: [56, 189, 248],
};

const ANCHOR_LABELS = new Set([
  'Nadaprabhu Kempegowda Station, Majestic',
  'Benniganahalli',
  'Indiranagar',
  'Whitefield (Kadugodi)',
  'Yeshwantpur',
  'Electronic City',
]);

const LABEL_SHORT = {
  'Nadaprabhu Kempegowda Station, Majestic': 'MAJESTIC',
  Benniganahalli: 'BENNIGANAHALLI (#2)',
  Indiranagar: 'INDIRANAGAR',
  'Whitefield (Kadugodi)': 'WHITEFIELD',
  Yeshwantpur: 'YESHWANTPUR',
  'Electronic City': 'ELECTRONIC CITY',
};

const LOOP_LENGTH = 1000;

/**
 * Generates bi-directional animated trips along each real GTFS corridor polyline
 * so luminous light-particles glide continuously across Bengaluru.
 */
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
      const duration = 360 + (i % 4) * 55;

      // Repeat across 2 cycles so Trails wrap seamlessly around LOOP_LENGTH
      for (const shift of [-LOOP_LENGTH, 0, LOOP_LENGTH]) {
        const start = phaseOffset + shift;
        const timestamps = path.map((_, idx) => start + (idx / (path.length - 1)) * duration);
        trips.push({ line: lineKey, color, path, timestamps });
      }
    }
  }
  return trips;
}

/**
 * Label-free minimalist dark raster style (Esri World Dark Gray Base ONLY — zero suburb text clutter).
 */
function createCleanDarkStyle() {
  return {
    version: 8,
    sources: {
      'esri-dark-clean': {
        type: 'raster',
        tiles: [
          'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
        ],
        tileSize: 256,
        attribution: '&copy; Esri, OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: 'bg-ink',
        type: 'background',
        paint: { 'background-color': '#050811' },
      },
      {
        id: 'esri-base',
        type: 'raster',
        source: 'esri-dark-clean',
        paint: {
          'raster-opacity': 0.88,
          'raster-brightness-min': 0.0,
          'raster-brightness-max': 0.62,
          'raster-contrast': 0.24,
          'raster-saturation': -0.85,
        },
      },
    ],
  };
}

export function createBengaluruPulseMap(containerId, data, { onSelectStation, onHourTick } = {}) {
  const maplibregl = window.maplibregl;
  const deck = window.deck;
  if (!maplibregl) throw new Error('MapLibre GL failed to load');
  if (!deck) throw new Error('Deck.gl failed to load');

  const INITIAL_VIEW = {
    center: [77.602, 12.956],
    zoom: 11.25,
    pitch: 32,
    bearing: -8,
  };

  const map = new maplibregl.Map({
    container: containerId,
    style: createCleanDarkStyle(),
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
  let activeLineFilter = 'all';
  let selectedStationName = data.metro.stations[1]?.name || null;
  let layerMode = 'both'; // 'metro' | 'both' | 'water'
  let currentHourFloat = 18.0; // Start right at 18:00 (Bengaluru's peak crush hour!)
  let playing = true;
  let tripTime = 0;
  let lastFrameTs = performance.now();
  let lastReportedHour = 18;

  const overlay = new deck.MapboxOverlay({
    interleaved: false,
    layers: [],
  });

  map.addControl(overlay);

  function hourlyIntensity(station, hourFloat) {
    const h0 = Math.floor(hourFloat) % 24;
    const h1 = (h0 + 1) % 24;
    const frac = hourFloat - Math.floor(hourFloat);
    const e0 = (station.hourly_avg_entries[h0] || 0) + (station.hourly_avg_exits[h0] || 0);
    const e1 = (station.hourly_avg_entries[h1] || 0) + (station.hourly_avg_exits[h1] || 0);
    return e0 * (1 - frac) + e1 * frac;
  }

  function showTooltip(info) {
    if (!info || !info.object) {
      tooltipEl.classList.add('hidden');
      return;
    }
    const obj = info.object;
    if (obj.code) {
      const hr = Math.floor(currentHourFloat);
      const hrEntries = obj.hourly_avg_entries[hr] || 0;
      const hrExits = obj.hourly_avg_exits[hr] || 0;
      tooltipEl.innerHTML = `
        <div class="dt-kicker">#${obj.rank} · ${obj.code} · ${obj.commuter_profile}</div>
        <div class="dt-title">${obj.short_name}</div>
        <div class="dt-meta">${formatIndianNumber(obj.avg_daily_entries)}/day · At ${String(hr).padStart(2, '0')}:00 → ${formatIndianNumber(hrEntries)} in / ${formatIndianNumber(hrExits)} out</div>
      `;
    } else if (obj.bbmp_ward_name) {
      tooltipEl.innerHTML = `
        <div class="dt-kicker dt-water">IISc Critical Groundwater Ward</div>
        <div class="dt-title">Ward #${obj.bbmp_ward_no}: ${obj.bbmp_ward_name}</div>
        <div class="dt-meta">GBA ${obj.gba_corporation} · ${obj.gba_ward_name}</div>
      `;
    } else {
      tooltipEl.classList.add('hidden');
      return;
    }
    tooltipEl.style.left = `${info.x + 14}px`;
    tooltipEl.style.top = `${info.y - 12}px`;
    tooltipEl.classList.remove('hidden');
  }

  function buildLayers() {
    const showMetro = layerMode === 'metro' || layerMode === 'both';
    const showWater = layerMode === 'water' || layerMode === 'both';
    const layers = [];

    // 1. IISc 80 Groundwater Stress Wards — Smooth GPU Thermal Heatmap
    if (showWater) {
      layers.push(
        new deck.HeatmapLayer({
          id: 'iisc-water-heatmap',
          data: data.groundwater.wards,
          getPosition: (w) => [w.lng, w.lat],
          getWeight: 1,
          radiusPixels: layerMode === 'water' ? 54 : 42,
          intensity: layerMode === 'water' ? 1.55 : 0.95,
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

      // Subtle interactive dots for ward hover inspection in water-only mode
      if (layerMode === 'water') {
        layers.push(
          new deck.ScatterplotLayer({
            id: 'iisc-water-dots',
            data: data.groundwater.wards,
            getPosition: (w) => [w.lng, w.lat],
            getRadius: 190,
            radiusMinPixels: 3.5,
            radiusMaxPixels: 7,
            getFillColor: [251, 113, 133, 195],
            stroked: true,
            getLineColor: [255, 241, 242, 170],
            lineWidthMinPixels: 1,
            pickable: true,
            onHover: showTooltip,
          }),
        );
      }
    }

    if (showMetro) {
      const activePaths =
        activeLineFilter === 'all'
          ? linePaths
          : linePaths.filter((lp) => lp.line === activeLineFilter);

      const activeTrips =
        activeLineFilter === 'all'
          ? allTrips
          : allTrips.filter((t) => t.line === activeLineFilter);

      // 2. Crisp Architectural Corridor Base Tracks
      layers.push(
        new deck.PathLayer({
          id: 'metro-tracks-glow',
          data: activePaths,
          getPath: (d) => d.path,
          getColor: (d) => [...d.color, 55],
          widthUnits: 'pixels',
          getWidth: 7,
          capRounded: true,
          jointRounded: true,
        }),
        new deck.PathLayer({
          id: 'metro-tracks-core',
          data: activePaths,
          getPath: (d) => d.path,
          getColor: (d) => [...d.color, 165],
          widthUnits: 'pixels',
          getWidth: 2,
          capRounded: true,
          jointRounded: true,
        }),
      );

      // 3. LIVE Animated Commuter Light-Trails (TripsLayer)
      layers.push(
        new deck.TripsLayer({
          id: 'metro-live-trips',
          data: activeTrips,
          getPath: (d) => d.path,
          getTimestamps: (d) => d.timestamps,
          getColor: (d) => d.color,
          opacity: 0.95,
          widthMinPixels: 3.4,
          rounded: true,
          fadeTrail: true,
          trailLength: 92,
          currentTime: tripTime,
        }),
      );

      // 4. Breathing Soft-Bloom Station Pulse Halos (sized by REAL ridership at currentHourFloat!)
      layers.push(
        new deck.ScatterplotLayer({
          id: 'metro-pulse-halos',
          data: visibleStations,
          getPosition: (s) => [s.lng, s.lat],
          getRadius: (s) => {
            const flow = hourlyIntensity(s, currentHourFloat);
            return Math.max(130, Math.min(820, 95 + Math.sqrt(flow) * 9.8));
          },
          radiusMinPixels: 5,
          radiusMaxPixels: 34,
          getFillColor: (s) => {
            const rgb = LINE_RGB[s.primary_line] || LINE_RGB.purple;
            return s.name === selectedStationName ? [255, 255, 255, 85] : [...rgb, 62];
          },
          updateTriggers: {
            getRadius: [Math.round(currentHourFloat * 4)],
            getFillColor: [selectedStationName],
          },
        }),
      );

      // 5. Crisp Interactive Station Nodes
      layers.push(
        new deck.ScatterplotLayer({
          id: 'metro-station-cores',
          data: visibleStations,
          getPosition: (s) => [s.lng, s.lat],
          getRadius: (s) => {
            const isSel = s.name === selectedStationName;
            const flow = hourlyIntensity(s, currentHourFloat);
            return (isSel ? 175 : 95) + Math.sqrt(flow) * 2.1;
          },
          radiusMinPixels: 3.8,
          radiusMaxPixels: 13,
          getFillColor: (s) =>
            s.name === selectedStationName
              ? [255, 255, 255, 255]
              : [...(LINE_RGB[s.primary_line] || LINE_RGB.purple), 240],
          stroked: true,
          getLineColor: (s) =>
            s.name === selectedStationName ? [192, 132, 252, 255] : [5, 8, 17, 230],
          lineWidthMinPixels: 1.5,
          pickable: true,
          onHover: showTooltip,
          onClick: (info) => {
            if (!info.object) return;
            selectedStationName = info.object.name;
            overlay.setProps({ layers: buildLayers() });
            if (onSelectStation) onSelectStation(info.object);
          },
          updateTriggers: {
            getRadius: [Math.round(currentHourFloat * 4), selectedStationName],
            getFillColor: [selectedStationName],
            getLineColor: [selectedStationName],
          },
        }),
      );

      // 6. ONLY 6 Clean Anchor Landmark Labels (zero map clutter!)
      layers.push(
        new deck.TextLayer({
          id: 'metro-anchor-labels',
          data: anchorStations.filter((s) => visibleStations.includes(s)),
          getPosition: (s) => [s.lng, s.lat],
          getText: (s) => LABEL_SHORT[s.name] || s.short_name.toUpperCase(),
          getSize: 10.5,
          getColor: [226, 232, 240, 210],
          getPixelOffset: [0, -16],
          fontFamily: "'JetBrains Mono', monospace",
          fontWeight: 600,
          background: true,
          getBackgroundColor: [5, 8, 17, 165],
          backgroundPadding: [5, 2],
        }),
      );
    }

    return layers;
  }

  function animate(now) {
    const dt = Math.min(0.08, (now - lastFrameTs) / 1000);
    lastFrameTs = now;

    // Smooth continuous transit light-particle flow
    tripTime = (tripTime + dt * 115) % LOOP_LENGTH;

    // Advance 24-hour clock gently when playing (05:00 -> 23:00 loop)
    if (playing) {
      currentHourFloat += dt * 0.55;
      if (currentHourFloat >= 23.2) currentHourFloat = 5.0;
      const wholeHour = Math.floor(currentHourFloat);
      if (wholeHour !== lastReportedHour) {
        lastReportedHour = wholeHour;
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

  function setHour(hr) {
    currentHourFloat = Math.max(5, Math.min(23, Number(hr)));
    lastReportedHour = Math.floor(currentHourFloat);
    overlay.setProps({ layers: buildLayers() });
    if (onHourTick) onHourTick(currentHourFloat);
  }

  function setPlaying(flag) {
    playing = Boolean(flag);
  }

  function setLayerMode(mode) {
    layerMode = mode;
    overlay.setProps({ layers: buildLayers() });
  }

  function setLineFilter(line, filteredStations) {
    activeLineFilter = line;
    visibleStations = filteredStations;
    overlay.setProps({ layers: buildLayers() });
  }

  function focusStation(station, filteredStations) {
    selectedStationName = station.name;
    if (filteredStations) visibleStations = filteredStations;
    if (layerMode === 'water') layerMode = 'both';
    overlay.setProps({ layers: buildLayers() });
    map.flyTo({
      center: [station.lng, station.lat],
      zoom: 13.1,
      pitch: 38,
      bearing: -12,
      duration: 900,
    });
  }

  function focusWard(ward) {
    layerMode = 'water';
    overlay.setProps({ layers: buildLayers() });
    map.flyTo({
      center: [ward.lng, ward.lat],
      zoom: 12.8,
      pitch: 24,
      duration: 850,
    });
  }

  function resetView() {
    map.flyTo({
      center: INITIAL_VIEW.center,
      zoom: INITIAL_VIEW.zoom,
      pitch: INITIAL_VIEW.pitch,
      bearing: INITIAL_VIEW.bearing,
      duration: 800,
    });
  }

  return {
    map,
    setHour,
    getHour: () => currentHourFloat,
    setPlaying,
    isPlaying: () => playing,
    setLayerMode,
    getLayerMode: () => layerMode,
    setLineFilter,
    focusStation,
    focusWard,
    resetView,
  };
}
