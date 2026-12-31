/**
 * Interactive Dark-Mode Leaflet Map Controller for Namma Bengaluru Pulse.
 * Uses Esri World Dark Gray Canvas (zero API key, ultra-clean cartography)
 * with dual-pass glowing Namma Metro corridors + IISc 80 critical water wards.
 */

import { formatIndianNumber, formatHour } from './analytics.js';

const MAP_COLORS = {
  purple: { core: '#C084FC', glow: '#9333EA' },
  green: { core: '#34D399', glow: '#10B981' },
  yellow: { core: '#FACC15', glow: '#EAB308' },
  interchange: { core: '#F8FAFC', glow: '#38BDF8' },
};

export function createBengaluruMap(containerId, data, { onSelectStation } = {}) {
  const L = window.L;
  if (!L) throw new Error('Leaflet failed to load');

  const map = L.map(containerId, {
    center: [12.962, 77.596],
    zoom: 11,
    minZoom: 10,
    maxZoom: 16,
    scrollWheelZoom: false,
    zoomControl: true,
  });

  // Clean architectural dark canvas + crisp subtle place labels (100% free, zero watermark)
  L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    {
      attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap contributors',
      maxZoom: 16,
    },
  ).addTo(map);

  L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 16,
      opacity: 0.65,
      pane: 'overlayPane',
    },
  ).addTo(map);

  const waterGroup = L.layerGroup().addTo(map);
  const lineGroup = L.layerGroup().addTo(map);
  const stationGroup = L.layerGroup().addTo(map);

  const stationMarkers = new Map();
  const wardMarkers = new Map();
  let selectedStationName = null;
  let currentLayerMode = 'both';

  // Dual-pass glowing GTFS polylines for Purple, Green, Yellow corridors
  for (const [lineKey, coords] of Object.entries(data.metro.polylines)) {
    const pal = MAP_COLORS[lineKey] || MAP_COLORS.purple;
    // Soft outer glow halo
    L.polyline(coords, {
      color: pal.glow,
      weight: 10,
      opacity: 0.22,
      lineJoin: 'round',
      lineCap: 'round',
      interactive: false,
    }).addTo(lineGroup);
    // Crisp luminous core
    L.polyline(coords, {
      color: pal.core,
      weight: 3.4,
      opacity: 0.95,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(lineGroup);
  }

  // All 80 IISc Critically Groundwater-Stressed Wards (luminous crimson radar rings)
  for (const ward of data.groundwater.wards) {
    const marker = L.circleMarker([ward.lat, ward.lng], {
      radius: 7.5,
      color: '#FB7185',
      weight: 1.5,
      opacity: 0.85,
      fillColor: '#EF4444',
      fillOpacity: 0.16,
    });
    marker.bindTooltip(
      `<div class="map-tip">
        <div class="tip-eyebrow tip-water">IISc Critical Water Ward</div>
        <strong>Ward #${ward.bbmp_ward_no}: ${ward.bbmp_ward_name}</strong>
        <div class="tip-meta">GBA ${ward.gba_corporation} · ${ward.gba_ward_name}</div>
      </div>`,
      { direction: 'top', offset: [0, -6], className: 'dark-tooltip' },
    );
    marker.bindPopup(
      `<div class="map-popup">
        <div class="popup-tag water">IISc Critical Groundwater Ward</div>
        <h4>${ward.bbmp_ward_name} (BBMP #${ward.bbmp_ward_no})</h4>
        <p><strong>GBA 2025 Ward:</strong> ${ward.gba_ward_name} (#${ward.gba_ward_no})</p>
        <p><strong>Corporation:</strong> ${ward.gba_corporation}</p>
        <p class="popup-src">Source: IISc Interim Report II (Jan 2025) via OpenCity</p>
      </div>`,
      { className: 'dark-popup' },
    );
    marker.addTo(waterGroup);
    wardMarkers.set(ward.bbmp_ward_no, marker);
  }

  function radiusForStation(avgDaily) {
    return Math.max(4.5, Math.min(15.5, 3.6 + Math.sqrt(avgDaily) * 0.066));
  }

  function renderStations(stations) {
    stationGroup.clearLayers();
    stationMarkers.clear();

    for (const s of stations) {
      const pal = MAP_COLORS[s.primary_line] || MAP_COLORS.purple;
      const isSelected = s.name === selectedStationName;
      const r = radiusForStation(s.avg_daily_entries);

      if (isSelected) {
        L.circleMarker([s.lat, s.lng], {
          radius: r + 7,
          color: '#FFFFFF',
          weight: 1.5,
          opacity: 0.65,
          fillColor: pal.core,
          fillOpacity: 0.22,
          interactive: false,
        }).addTo(stationGroup);
      }

      const marker = L.circleMarker([s.lat, s.lng], {
        radius: isSelected ? r + 2 : r,
        color: isSelected ? '#FFFFFF' : '#070B14',
        weight: isSelected ? 2.8 : 1.4,
        fillColor: pal.core,
        fillOpacity: isSelected ? 1 : 0.92,
      });

      marker.bindTooltip(
        `<div class="map-tip">
          <div class="tip-eyebrow">#${s.rank} · ${s.code} · ${s.commuter_profile}</div>
          <strong>${s.short_name}</strong>
          <div class="tip-meta">${formatIndianNumber(s.avg_daily_entries)} avg entries/day · AM ${s.am_exit_entry_ratio}× · Peak ${formatHour(s.peak_hour)}</div>
        </div>`,
        { direction: 'top', offset: [0, -8], className: 'dark-tooltip' },
      );

      marker.on('click', () => {
        selectedStationName = s.name;
        renderStations(stations);
        if (onSelectStation) onSelectStation(s);
      });

      marker.addTo(stationGroup);
      stationMarkers.set(s.name, marker);
    }
  }

  function setLayerMode(mode) {
    currentLayerMode = mode;
    if (mode === 'metro') {
      if (!map.hasLayer(lineGroup)) map.addLayer(lineGroup);
      if (!map.hasLayer(stationGroup)) map.addLayer(stationGroup);
      if (map.hasLayer(waterGroup)) map.removeLayer(waterGroup);
    } else if (mode === 'water') {
      if (map.hasLayer(lineGroup)) map.removeLayer(lineGroup);
      if (map.hasLayer(stationGroup)) map.removeLayer(stationGroup);
      if (!map.hasLayer(waterGroup)) map.addLayer(waterGroup);
    } else {
      if (!map.hasLayer(waterGroup)) map.addLayer(waterGroup);
      if (!map.hasLayer(lineGroup)) map.addLayer(lineGroup);
      if (!map.hasLayer(stationGroup)) map.addLayer(stationGroup);
    }
  }

  function focusStation(station, allVisibleStations) {
    selectedStationName = station.name;
    if (currentLayerMode === 'water') {
      setLayerMode('both');
    }
    if (allVisibleStations) renderStations(allVisibleStations);
    map.flyTo([station.lat, station.lng], 13, { duration: 0.65 });
    const mk = stationMarkers.get(station.name);
    if (mk) mk.openTooltip();
  }

  function focusWard(ward) {
    if (currentLayerMode === 'metro') {
      setLayerMode('both');
    }
    map.flyTo([ward.lat, ward.lng], 13, { duration: 0.65 });
    const mk = wardMarkers.get(ward.bbmp_ward_no);
    if (mk) mk.openPopup();
  }

  renderStations(data.metro.stations);

  return {
    map,
    renderStations,
    setLayerMode,
    getLayerMode: () => currentLayerMode,
    focusStation,
    focusWard,
    setSelectedStation(name, stations) {
      selectedStationName = name;
      renderStations(stations);
    },
  };
}
