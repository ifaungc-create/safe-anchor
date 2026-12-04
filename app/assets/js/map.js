// Self-hosted map: tiles, fonts and icons all come from this site (or from inside the phone app),
// so no map company sees where anyone is looking.
/* global maplibregl, pmtiles */
import { LAYERS } from './map-style.js';
import { getLang } from './i18n.js';
import { isNative } from './native.js';

const TILES = '/tiles/triangle-v1.pmtiles';
let protocolReady = false;

function style() {
  const base = typeof location !== 'undefined' ? location.origin : '';
  const lang = getLang() === 'es' ? 'es' : 'en';
  return {
    version: 8,
    glyphs: `${base}/assets/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${base}/assets/map/sprites/light`,
    sources: { base: { type: 'vector', url: `pmtiles://${TILES}`, attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a> · Protomaps' } },
    layers: LAYERS[lang],
  };
}

export function makeMap(el, { center, zoom = 12, interactive = true } = {}) {
  if (typeof maplibregl === 'undefined') return null;
  // Website offline: the map tiles are not saved, so hide the map and let the list do the work.
  // The phone apps carry the map inside, so they keep it.
  if (!isNative && typeof navigator !== 'undefined' && navigator.onLine === false) { el.hidden = true; return null; }
  if (!protocolReady && typeof pmtiles !== 'undefined') {
    const p = new pmtiles.Protocol();
    maplibregl.addProtocol('pmtiles', p.tile);
    maplibregl.setWorkerUrl('/assets/vendor/maplibre-gl-csp-worker.js');
    protocolReady = true;
  }
  const map = new maplibregl.Map({
    container: el, style: style(), center: [center.lon, center.lat], zoom, localIdeographFontFamily: 'sans-serif',
    minZoom: 7, maxZoom: 17, attributionControl: { compact: true }, interactive,
    dragRotate: false, pitchWithRotate: false, touchPitch: false,
    maxBounds: [[-81.2, 34.3], [-76.0, 37.3]],
  });
  map.touchZoomRotate && map.touchZoomRotate.disableRotation();
  // Leaving the screen cancels requests that are still loading. That is not a problem, so only report real errors.
  map.on('error', (e) => { const err = e && e.error; if (err && /abort/i.test(String(err.message || err.name || ''))) return; console.error(err || e); });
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
  if (pts.length === 1) { map.jumpTo({ center: [pts[0].lon, pts[0].lat], zoom: maxZoom }); return; }
  const lons = pts.map((p) => p.lon), lats = pts.map((p) => p.lat);
  map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: 50, maxZoom, duration: 0 });
}
