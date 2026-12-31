/**
 * Interactive 3D WebGL MapLibre GL JS Controller for Namma Bengaluru Pulse.
 * Renders Bengaluru on OpenFreeMap Dark Vector Tiles (zero API key) with:
 * - Dual-pass glowing Namma Metro corridors (Purple, Green, Yellow)
 * - 3D extruded ridership towers sized by real daily RTI boardings
 * - WebGL heatmap + glowing crimson rings for IISc's 80 critical groundwater wards
 */

import { formatIndianNumber, formatHour } from './analytics.js';

const MAP_COLORS = {
  purple: '#C084FC',
  green: '#34D399',
  yellow: '#FACC15',
  interchange: '#38BDF8',
};

const GLOW_COLORS = {
  purple: '#9333EA',
  green: '#10B981',
  yellow: '#EAB308',
};

function makeHexPolygon(lng, lat, radiusMeters = 165) {
  const sides = 6;
  const latDeg = radiusMeters / 111320;
  const lngDeg = radiusMeters / (111320 * Math.cos((lat * Math.PI) / 180));
  const ring = [];
  for (let i = 0; i <= sides; i += 1) {
    const angle = (i / sides) * Math.PI * 2 + Math.PI / 6;
    ring.push([
      Number((lng + Math.cos(angle) * lngDeg).toFixed(6)),
      Number((lat + Math.sin(angle) * latDeg).toFixed(6)),
    ]);
  }
  return [ring];
}

function buildStationPillarsGeoJSON(stations, selectedName) {
  return {
    type: 'FeatureCollection',
    features: stations.map((s) => {
      const isSelected = s.name === selectedName;
      const baseColor = MAP_COLORS[s.primary_line] || MAP_COLORS.purple;
      const radiusM = Math.max(135, Math.min(255, 115 + Math.sqrt(s.avg_daily_entries) * 0.72));
      return {
        type: 'Feature',
        properties: {
          name: s.name,
          short_name: s.short_name,
          code: s.code,
          rank: s.rank,
          avg_daily_entries: s.avg_daily_entries,
          am_exit_entry_ratio: s.am_exit_entry_ratio,
          commuter_profile: s.commuter_profile,
          peak_hour: s.peak_hour,
          primary_line: s.primary_line,
          height_m: Math.max(140, Math.round(s.avg_daily_entries * 0.145)),
          color: isSelected ? '#FFFFFF' : baseColor,
          is_selected: isSelected ? 1 : 0,
        },
        geometry: {
          type: 'Polygon',
          coordinates: makeHexPolygon(s.lng, s.lat, isSelected ? radiusM + 35 : radiusM),
        },
      };
    }),
  };
}

function buildStationPointsGeoJSON(stations, selectedName) {
  return {
    type: 'FeatureCollection',
    features: stations.map((s) => ({
      type: 'Feature',
      properties: {
        name: s.name,
        short_name: s.short_name,
        code: s.code,
        rank: s.rank,
        avg_daily_entries: s.avg_daily_entries,
        am_exit_entry_ratio: s.am_exit_entry_ratio,
        commuter_profile: s.commuter_profile,
        peak_hour: s.peak_hour,
        color: s.name === selectedName ? '#FFFFFF' : (MAP_COLORS[s.primary_line] || MAP_COLORS.purple),
        radius: Math.max(4, Math.min(11, 3 + Math.sqrt(s.avg_daily_entries) * 0.042)),
        is_selected: s.name === selectedName ? 1 : 0,
      },
      geometry: {
        type: 'Point',
        coordinates: [s.lng, s.lat],
      },
    })),
  };
}

function buildLinesGeoJSON(polylines) {
  return {
    type: 'FeatureCollection',
    features: Object.entries(polylines).map(([lineKey, latLngs]) => ({
      type: 'Feature',
      properties: {
        line: lineKey,
        core: MAP_COLORS[lineKey] || MAP_COLORS.purple,
        glow: GLOW_COLORS[lineKey] || GLOW_COLORS.purple,
      },
      geometry: {
        type: 'LineString',
        coordinates: latLngs.map(([lat, lng]) => [lng, lat]),
      },
    })),
  };
}

function buildWardsGeoJSON(wards) {
  return {
    type: 'FeatureCollection',
    features: wards.map((w) => ({
      type: 'Feature',
      properties: {
        bbmp_ward_no: w.bbmp_ward_no,
        bbmp_ward_name: w.bbmp_ward_name,
        gba_ward_no: w.gba_ward_no,
        gba_ward_name: w.gba_ward_name,
        gba_corporation: w.gba_corporation,
      },
      geometry: {
        type: 'Point',
        coordinates: [w.lng, w.lat],
      },
    })),
  };
}

export function createBengaluruMap(containerId, data, { onSelectStation } = {}) {
  const maplibregl = window.maplibregl;
  if (!maplibregl) throw new Error('MapLibre GL JS failed to load');

  const INITIAL_VIEW = {
    center: [77.595, 12.956],
    zoom: 10.9,
    pitch: 48,
    bearing: -16,
  };

  const map = new maplibregl.Map({
    container: containerId,
    style: 'https://tiles.openfreemap.org/styles/dark',
    center: INITIAL_VIEW.center,
    zoom: INITIAL_VIEW.zoom,
    pitch: INITIAL_VIEW.pitch,
    bearing: INITIAL_VIEW.bearing,
    minZoom: 9.5,
    maxZoom: 16,
    antialias: true,
    attributionControl: true,
  });

  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-left');

  const hoverPopup = new maplibregl.Popup({
    closeButton: false,
    closeOnClick: false,
    offset: 14,
    className: 'ml-dark-popup',
  });

  const clickPopup = new maplibregl.Popup({
    closeButton: true,
    closeOnClick: true,
    offset: 14,
    className: 'ml-dark-popup',
  });

  const stationsByName = new Map(data.metro.stations.map((s) => [s.name, s]));
  let visibleStations = data.metro.stations;
  let selectedStationName = data.metro.stations[1]?.name || null;
  let currentLayerMode = 'both';
  let is3D = true;
  let loaded = false;

  function applyLayerVisibility() {
    if (!loaded) return;
    const showMetro = currentLayerMode === 'metro' || currentLayerMode === 'both';
    const showWater = currentLayerMode === 'water' || currentLayerMode === 'both';

    const metroLayers = ['metro-lines-glow', 'metro-lines-core', 'metro-nodes', 'metro-pillars-3d'];
    const waterLayers = ['water-heat', 'water-points'];

    for (const id of metroLayers) {
      if (map.getLayer(id)) {
        const vis = id === 'metro-pillars-3d' ? (showMetro && is3D) : showMetro;
        map.setLayoutProperty(id, 'visibility', vis ? 'visible' : 'none');
      }
    }
    for (const id of waterLayers) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', showWater ? 'visible' : 'none');
      }
    }
  }

  function syncStationSources() {
    if (!loaded) return;
    const pSrc = map.getSource('metro-pillars');
    const nSrc = map.getSource('metro-points');
    if (pSrc) pSrc.setData(buildStationPillarsGeoJSON(visibleStations, selectedStationName));
    if (nSrc) nSrc.setData(buildStationPointsGeoJSON(visibleStations, selectedStationName));
  }

  map.on('load', () => {
    loaded = true;

    map.addSource('iisc-wards', {
      type: 'geojson',
      data: buildWardsGeoJSON(data.groundwater.wards),
    });

    map.addSource('metro-lines', {
      type: 'geojson',
      data: buildLinesGeoJSON(data.metro.polylines),
    });

    map.addSource('metro-points', {
      type: 'geojson',
      data: buildStationPointsGeoJSON(visibleStations, selectedStationName),
    });

    map.addSource('metro-pillars', {
      type: 'geojson',
      data: buildStationPillarsGeoJSON(visibleStations, selectedStationName),
    });

    // 1. IISc Groundwater WebGL Heatmap
    map.addLayer({
      id: 'water-heat',
      type: 'heatmap',
      source: 'iisc-wards',
      paint: {
        'heatmap-weight': 1,
        'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 13, 1.3],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 9, 20, 13, 38],
        'heatmap-opacity': 0.55,
        'heatmap-color': [
          'interpolate',
          ['linear'],
          ['heatmap-density'],
          0, 'rgba(225, 29, 72, 0)',
          0.25, 'rgba(225, 29, 72, 0.25)',
          0.55, 'rgba(244, 63, 94, 0.52)',
          0.85, 'rgba(251, 113, 133, 0.78)',
          1, 'rgba(254, 205, 211, 0.92)',
        ],
      },
    });

    // 2. IISc Groundwater Ward Rings
    map.addLayer({
      id: 'water-points',
      type: 'circle',
      source: 'iisc-wards',
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5, 14, 9],
        'circle-color': 'rgba(244, 63, 94, 0.22)',
        'circle-stroke-color': '#FB7185',
        'circle-stroke-width': 1.5,
      },
    });

    // 3. Metro Corridors Outer Neon Glow + Crisp Core
    map.addLayer({
      id: 'metro-lines-glow',
      type: 'line',
      source: 'metro-lines',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'glow'],
        'line-width': 10,
        'line-blur': 6,
        'line-opacity': 0.42,
      },
    });

    map.addLayer({
      id: 'metro-lines-core',
      type: 'line',
      source: 'metro-lines',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': ['get', 'core'],
        'line-width': 3.2,
        'line-opacity': 0.96,
      },
    });

    // 4. Station Base Nodes (always crisp in 2D & anchors 3D pillars)
    map.addLayer({
      id: 'metro-nodes',
      type: 'circle',
      source: 'metro-points',
      paint: {
        'circle-radius': ['get', 'radius'],
        'circle-color': ['get', 'color'],
        'circle-stroke-color': '#070B14',
        'circle-stroke-width': 1.5,
        'circle-opacity': 0.92,
      },
    });

    // 5. 3D Extruded Ridership Towers (tallest = Majestic & Benniganahalli!)
    map.addLayer({
      id: 'metro-pillars-3d',
      type: 'fill-extrusion',
      source: 'metro-pillars',
      paint: {
        'fill-extrusion-color': ['get', 'color'],
        'fill-extrusion-height': ['get', 'height_m'],
        'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 0.92,
        'fill-extrusion-vertical-gradient': true,
      },
    });

    // Hover & click interactions for stations (both 3D pillars and 2D nodes)
    const handleStationHover = (e) => {
      if (!e.features?.length) return;
      map.getCanvas().style.cursor = 'pointer';
      const p = e.features[0].properties;
      hoverPopup
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="map-tip">
            <div class="tip-eyebrow">#${p.rank} · ${p.code} · ${p.commuter_profile}</div>
            <strong>${p.short_name}</strong>
            <div class="tip-meta">${formatIndianNumber(p.avg_daily_entries)} avg entries/day · AM ${Number(p.am_exit_entry_ratio).toFixed(2)}× · Peak ${formatHour(p.peak_hour)}</div>
          </div>`,
        )
        .addTo(map);
    };

    const handleStationLeave = () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.remove();
    };

    const handleStationClick = (e) => {
      if (!e.features?.length) return;
      const st = stationsByName.get(e.features[0].properties.name);
      if (!st) return;
      selectedStationName = st.name;
      syncStationSources();
      if (onSelectStation) onSelectStation(st);
    };

    for (const layerId of ['metro-pillars-3d', 'metro-nodes']) {
      map.on('mousemove', layerId, handleStationHover);
      map.on('mouseleave', layerId, handleStationLeave);
      map.on('click', layerId, handleStationClick);
    }

    // Hover & click for IISc Groundwater Stress Wards
    map.on('mouseenter', 'water-points', (e) => {
      if (!e.features?.length) return;
      map.getCanvas().style.cursor = 'pointer';
      const p = e.features[0].properties;
      hoverPopup
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="map-tip">
            <div class="tip-eyebrow tip-water">IISc Critical Water Ward</div>
            <strong>Ward #${p.bbmp_ward_no}: ${p.bbmp_ward_name}</strong>
            <div class="tip-meta">GBA ${p.gba_corporation} · ${p.gba_ward_name}</div>
          </div>`,
        )
        .addTo(map);
    });

    map.on('mouseleave', 'water-points', () => {
      map.getCanvas().style.cursor = '';
      hoverPopup.remove();
    });

    map.on('click', 'water-points', (e) => {
      if (!e.features?.length) return;
      const p = e.features[0].properties;
      clickPopup
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="map-popup">
            <div class="popup-tag water">IISc Critical Groundwater Ward</div>
            <h4>${p.bbmp_ward_name} (BBMP #${p.bbmp_ward_no})</h4>
            <p><strong>GBA 2025 Ward:</strong> ${p.gba_ward_name} (#${p.gba_ward_no})</p>
            <p><strong>Corporation:</strong> ${p.gba_corporation}</p>
            <p class="popup-src">Source: IISc Interim Report II (Jan 2025) via OpenCity</p>
          </div>`,
        )
        .addTo(map);
    });

    applyLayerVisibility();
  });

  function setLayerMode(mode) {
    currentLayerMode = mode;
    applyLayerVisibility();
  }

  function set3DMode(enabled) {
    is3D = Boolean(enabled);
    applyLayerVisibility();
    map.easeTo({
      pitch: is3D ? 48 : 0,
      bearing: is3D ? -16 : 0,
      duration: 650,
    });
  }

  function resetView() {
    map.flyTo({
      center: INITIAL_VIEW.center,
      zoom: INITIAL_VIEW.zoom,
      pitch: is3D ? INITIAL_VIEW.pitch : 0,
      bearing: is3D ? INITIAL_VIEW.bearing : 0,
      duration: 750,
    });
  }

  function renderStations(stations) {
    visibleStations = stations;
    syncStationSources();
  }

  function focusStation(station, allVisibleStations) {
    selectedStationName = station.name;
    if (allVisibleStations) visibleStations = allVisibleStations;
    if (currentLayerMode === 'water') {
      currentLayerMode = 'both';
      applyLayerVisibility();
    }
    syncStationSources();
    map.flyTo({
      center: [station.lng, station.lat],
      zoom: 13.1,
      pitch: is3D ? 55 : 0,
      bearing: is3D ? -20 : 0,
      duration: 850,
    });
  }

  function focusWard(ward) {
    if (currentLayerMode === 'metro') {
      currentLayerMode = 'both';
      applyLayerVisibility();
    }
    map.flyTo({
      center: [ward.lng, ward.lat],
      zoom: 13.0,
      pitch: is3D ? 42 : 0,
      duration: 850,
    });
    clickPopup
      .setLngLat([ward.lng, ward.lat])
      .setHTML(
        `<div class="map-popup">
          <div class="popup-tag water">IISc Critical Groundwater Ward</div>
          <h4>${ward.bbmp_ward_name} (BBMP #${ward.bbmp_ward_no})</h4>
          <p><strong>GBA 2025 Ward:</strong> ${ward.gba_ward_name} (#${ward.gba_ward_no})</p>
          <p><strong>Corporation:</strong> ${ward.gba_corporation}</p>
          <p class="popup-src">Source: IISc Interim Report II (Jan 2025) via OpenCity</p>
        </div>`,
      )
      .addTo(map);
  }

  return {
    map,
    renderStations,
    setLayerMode,
    getLayerMode: () => currentLayerMode,
    set3DMode,
    is3DMode: () => is3D,
    resetView,
    focusStation,
    focusWard,
    setSelectedStation(name, stations) {
      selectedStationName = name;
      if (stations) visibleStations = stations;
      syncStationSources();
    },
  };
}
