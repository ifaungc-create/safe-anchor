// Self-hosted map: tiles come from this site (one PMTiles file), so no map company sees where anyone is looking.
/* global maplibregl, pmtiles */
const TILES = '/tiles/triangle-v1.pmtiles';
let protocolReady = false;

function style() {
  const src = 'base';
  const road = (id, kinds, color, stops, minzoom = 0) => ({
    id, type: 'line', source: src, 'source-layer': 'roads', minzoom,
    filter: ['in', ['get', 'kind'], ['literal', kinds]],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], ...stops] },
  });
  return {
    version: 8,
    sources: { [src]: { type: 'vector', url: `pmtiles://${TILES}`, attribution: '© OpenStreetMap contributors · Protomaps' } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#F3F1EA' } },
      { id: 'park', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['in', ['get', 'kind'], ['literal', ['park', 'forest', 'wood', 'nature_reserve', 'golf_course', 'recreation_ground']]], paint: { 'fill-color': '#E1E7CF' } },
      { id: 'school', type: 'fill', source: src, 'source-layer': 'landuse', filter: ['in', ['get', 'kind'], ['literal', ['school', 'university', 'college']]], paint: { 'fill-color': '#F0E4C8' } },
      { id: 'water', type: 'fill', source: src, 'source-layer': 'water', paint: { 'fill-color': '#BFD6F2' } },
      road('minor', ['minor_road', 'other'], '#C9C2B4', [12, 0.4, 16, 4], 12),
      road('major', ['major_road'], '#2B2B2B', [9, 0.5, 13, 1.6, 16, 6]),
      road('highway', ['highway'], '#111111', [7, 0.6, 12, 2, 16, 8]),
    ],
  };
}

export function makeMap(el, { center, zoom = 12, interactive = true } = {}) {
  if (typeof maplibregl === 'undefined') return null;
  // Offline: the map tiles are not saved on the phone, so hide the map and let the list do the work.
  if (typeof navigator !== 'undefined' && navigator.onLine === false) { el.hidden = true; return null; }
  if (!protocolReady && typeof pmtiles !== 'undefined') {
    const p = new pmtiles.Protocol();
    maplibregl.addProtocol('pmtiles', p.tile);
    maplibregl.setWorkerUrl('/assets/vendor/maplibre-gl-csp-worker.js');
    protocolReady = true;
  }
  const map = new maplibregl.Map({
    container: el, style: style(), center: [center.lon, center.lat], zoom,
    minZoom: 7, maxZoom: 17, attributionControl: { compact: true }, interactive,
    dragRotate: false, pitchWithRotate: false, touchPitch: false,
    maxBounds: [[-81.2, 34.3], [-76.0, 37.3]],
  });
  map.touchZoomRotate && map.touchZoomRotate.disableRotation();
  return map;
}

// Draws points. kinds: police (blue), fire (red), ez (yellow ring), meet (white), you (blue dot), pin (big yellow).
export function setPoints(map, id, features) {
  const data = { type: 'FeatureCollection', features: features.map((f, i) => ({ type: 'Feature', id: i, properties: { k: f.k, i: f.i ?? i }, geometry: { type: 'Point', coordinates: [f.lon, f.lat] } })) };
  const apply = () => {
    if (map.getSource(id)) { map.getSource(id).setData(data); return; }
    map.addSource(id, { type: 'geojson', data });
    map.addLayer({ id: `${id}-c`, type: 'circle', source: id, paint: {
      'circle-radius': ['match', ['get', 'k'], 'you', 7, 'pin', 13, 'teen', 12, 8],
      'circle-color': ['match', ['get', 'k'], 'police', '#0E5FB8', 'fire', '#D8341F', 'ez', '#FFC629', 'meet', '#FFFFFF', 'you', '#0E5FB8', 'pin', '#FFC629', 'teen', '#D8341F', 'spot', '#FFC629', 'dest', '#12804F', '#FFFFFF'],
      'circle-stroke-color': ['match', ['get', 'k'], 'you', '#FFFFFF', '#111111'],
      'circle-stroke-width': ['match', ['get', 'k'], 'you', 3, 'pin', 4, 'teen', 4, 2.5],
    } });
  };
  if (map.isStyleLoaded()) apply(); else map.once('load', apply);
}

export function fit(map, pts, maxZoom = 14) {
  if (!pts.length) return;
  if (pts.length === 1) { map.jumpTo({ center: [pts[0].lon, pts[0].lat], zoom: Math.min(maxZoom, 14) }); return; }
  const lons = pts.map((p) => p.lon), lats = pts.map((p) => p.lat);
  map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 50, maxZoom, duration: 0 });
}
