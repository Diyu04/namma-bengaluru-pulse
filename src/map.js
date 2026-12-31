/**
 * Interactive Leaflet Map Controller for Namma Bengaluru Pulse.
 * Renders all 83 operational Namma Metro stations (Purple, Green, Yellow lines)
 * sized by real daily RTI ridership + 80 IISc critically groundwater-stressed wards.
 */

import { LINE_META, formatIndianNumber, formatHour } from './analytics.js';

export function createBengaluruMap(containerId, data, { onSelectStation } = {}) {
  const L = window.L;
  if (!L) throw new Error('Leaflet failed to load');

  const map = L.map(containerId, {
    center: [12.968, 77.595],
    zoom: 11,
    minZoom: 10,
    maxZoom: 16,
    scrollWheelZoom: false,
  });

  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '&copy; OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);

  const lineGroup = L.layerGroup().addTo(map);
  const stationGroup = L.layerGroup().addTo(map);
  const waterGroup = L.layerGroup();

  const stationMarkers = new Map();
  const wardMarkers = new Map();
  let selectedStationName = null;
  let currentLayerMode = 'metro';

  // Draw authentic GTFS polylines for Purple, Green, Yellow corridors
  const lineColors = {
    purple: LINE_META.purple.color,
    green: LINE_META.green.color,
    yellow: LINE_META.yellow.color,
  };
  for (const [lineKey, coords] of Object.entries(data.metro.polylines)) {
    L.polyline(coords, {
      color: lineColors[lineKey],
      weight: 3.5,
      opacity: 0.72,
      lineJoin: 'round',
    }).addTo(lineGroup);
  }

  // Draw all 80 IISc Critically Groundwater-Stressed Wards
  for (const ward of data.groundwater.wards) {
    const marker = L.circleMarker([ward.lat, ward.lng], {
      radius: 7,
      color: '#DC2626',
      weight: 1.5,
      fillColor: '#EF4444',
      fillOpacity: 0.24,
    });
    marker.bindTooltip(
      `<div class="map-tip"><strong>Ward #${ward.bbmp_ward_no}: ${ward.bbmp_ward_name}</strong><br/>IISc Critical Water Ward · GBA ${ward.gba_corporation}</div>`,
      { direction: 'top', offset: [0, -6] },
    );
    marker.bindPopup(
      `<div class="map-popup">
        <div class="popup-tag water">IISc Critical Groundwater Ward</div>
        <h4>${ward.bbmp_ward_name} (BBMP #${ward.bbmp_ward_no})</h4>
        <p><strong>GBA 2025 Ward:</strong> ${ward.gba_ward_name} (#${ward.gba_ward_no})</p>
        <p><strong>Corporation:</strong> ${ward.gba_corporation}</p>
        <p class="popup-src">Source: IISc Interim Report II (Jan 2025) via OpenCity</p>
      </div>`,
    );
    marker.addTo(waterGroup);
    wardMarkers.set(ward.bbmp_ward_no, marker);
  }

  function radiusForStation(avgDaily) {
    return Math.max(4.5, Math.min(16, 3.6 + Math.sqrt(avgDaily) * 0.068));
  }

  function renderStations(stations) {
    stationGroup.clearLayers();
    stationMarkers.clear();

    for (const s of stations) {
      const meta = LINE_META[s.primary_line] || LINE_META.purple;
      const isSelected = s.name === selectedStationName;
      const marker = L.circleMarker([s.lat, s.lng], {
        radius: radiusForStation(s.avg_daily_entries) + (isSelected ? 2.5 : 0),
        color: isSelected ? '#0F172A' : '#FFFFFF',
        weight: isSelected ? 3 : 1.6,
        fillColor: meta.color,
        fillOpacity: isSelected ? 1 : 0.88,
      });

      marker.bindTooltip(
        `<div class="map-tip">
          <strong>#${s.rank} ${s.short_name}</strong><br/>
          <span>${formatIndianNumber(s.avg_daily_entries)} avg entries/day · ${s.commuter_profile}</span><br/>
          <span>AM exit/entry: ${s.am_exit_entry_ratio}× · Peak: ${formatHour(s.peak_hour)}</span>
        </div>`,
        { direction: 'top', offset: [0, -8] },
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
      // 'both'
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
