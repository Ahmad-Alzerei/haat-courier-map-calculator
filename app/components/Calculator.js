'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import { formatCoordPair, isValidCoordPair, parseCoordPair } from '../../lib/coords';
import { haversineMeters } from '../../lib/haversine';
import { getTranslations } from '../../lib/i18n';
import { REFUND_RATES, MIN_REFUND_METERS, calculateRefundIls } from '../../lib/refundRates';
import { fetchRoadRoutes, formatDriveTime } from '../../lib/routing';
import { SERVICE_AREAS, SERVICE_TOWNS } from '../../lib/serviceAreas';
import Confetti from './Confetti';
import PageBanner from './PageBanner';
import { PinIcon } from './icons';
import { createPlacesLayer, searchPlaces } from './mapPlaces';
import { useCountUp } from './useCountUp';

// Basemaps. Street and Clean are OpenFreeMap *vector* maps (free, no key,
// commercial use allowed) drawn from the same OpenStreetMap road data the OSRM
// router uses, so the blue route always sits exactly on a drawn road. (With
// Esri tiles, roads that exist in OSM but not in Esri's own data made the
// route look like it cut across fields.) They're rendered through MapLibre
// inside Leaflet (@maplibre/maplibre-gl-leaflet), each with a real dark
// variant, and their labels are forced to English (`tuneVectorStyle`).
const OFM = 'https://tiles.openfreemap.org/styles';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const VECTOR_ATTRIBUTION =
  '<a href="https://openfreemap.org">OpenFreeMap</a> &copy; <a href="https://www.openmaptiles.org/">OpenMapTiles</a> Data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const TILE_ATTRIBUTION = 'Imagery &copy; <a href="https://www.esri.com">Esri</a>';
const ROUTE_ATTRIBUTION = 'Routes &copy; <a href="https://project-osrm.org">OSRM</a>';
const BASEMAPS = [
  // Street keeps the detailed Liberty style in both themes (OpenFreeMap's own
  // dark style is too faint to read streets on); dark mode recolours it with a
  // CSS filter instead — see `.basemap-street` in globals.css.
  { key: 'street', label: (tr) => tr.layerStreet, vector: { light: `${OFM}/liberty`, dark: `${OFM}/liberty` } },
  { key: 'clean', label: (tr) => tr.layerClean, vector: { light: `${OFM}/positron`, dark: `${OFM}/dark` } },
  { key: 'satellite', label: (tr) => tr.layerSatellite, url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}` },
];
// Fallback for devices without WebGL2 (vector maps need it): OSM's own
// raster tiles, still the same road data as the router.
const OSM_RASTER = {
  key: 'street',
  label: (tr) => tr.layerStreet,
  url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
};

function supportsWebGL2() {
  try {
    return !!document.createElement('canvas').getContext('webgl2');
  } catch {
    return false;
  }
}

// English everywhere: OpenMapTiles carries name:en where OSM has it and a
// generated Latin transliteration (name:latin) for everything else.
const ENGLISH_NAME = ['coalesce', ['get', 'name:en'], ['get', 'name:latin']];

function readTheme() {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

// Our own place labels (mapPlaces.js) replace the basemap's town/village
// names — they're clickable, collision-managed and mark the service towns —
// so the style's own place labels are hidden. Every other label (roads,
// POIs, water) is switched to English.
function tuneVectorStyle(gl) {
  const style = gl.getStyle();
  if (!style) return;
  for (const layer of style.layers) {
    if (layer.type !== 'symbol') continue;
    if (layer['source-layer'] === 'place' && !/country/.test(layer.id)) {
      gl.setLayoutProperty(layer.id, 'visibility', 'none');
      continue;
    }
    const field = layer.layout?.['text-field'];
    if (field && JSON.stringify(field).includes('name')) gl.setLayoutProperty(layer.id, 'text-field', ENGLISH_NAME);
  }
}

const MIN_ZOOM = 7;
// Keeps the map framed on Israel & Palestine (with a little margin) rather
// than letting people pan/zoom out to the rest of the world.
const REGION_BOUNDS = [
  [29.3, 33.9],
  [33.5, 36.2],
];
const MARKER_COLORS = { a: '#e4231c', b: '#1c6fe4' };
const MARKER_LETTERS = { a: 'A', b: 'B' };
// Google-Maps-style route: bright blue line on a darker blue casing.
const ROAD_COLOR = '#4285f4';
const ROAD_CASING = '#1a56c4';
const ALT_ROAD_COLOR = '#9aa9c2';
// A pin further than this from the road it was snapped to gets a dotted
// "walk to the road" connector and a note.
const OFF_ROAD_METERS = 20;
// Minimum gap between live re-route requests while dragging the route.
const LIVE_ROUTE_MS = 450;
// The delivery motorbike: side view facing right, HAAT-red delivery box,
// spinning wheels (.ride-wheel). It rides the mini road in the result card —
// deliberately *not* on the map, where it got in the way (user request).
const RIDER_SVG = `<svg class="rider-svg" width="46" height="34" viewBox="0 0 48 36" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="2.5" y="7" width="14" height="13" rx="2.5" fill="#e4231c" stroke="#fff" stroke-width="1.2" />
  <rect x="2.5" y="11.5" width="14" height="3" fill="#ffc72c" />
  <path d="M10 23h20l5-10" stroke="#2b2b2b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
  <path d="M14 23c0-3.4 3.2-5.6 7.4-5.6h6.2L31 23z" fill="#ffc72c" stroke="#2b2b2b" stroke-width="1.2" stroke-linejoin="round" />
  <path d="M35 13l3.6 15" stroke="#2b2b2b" stroke-width="2.6" stroke-linecap="round" />
  <path d="M31.5 11.2h5.5" stroke="#2b2b2b" stroke-width="2.6" stroke-linecap="round" />
  <path d="M22.5 17.5l1.8-7.6 7 2.4" stroke="#3a2a52" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
  <circle cx="24.5" cy="5.6" r="4.2" fill="#e4231c" stroke="#fff" stroke-width="1.2" />
  <g class="ride-wheel"><circle cx="11" cy="28" r="6" fill="#2b2b2b" /><circle cx="11" cy="28" r="2.3" fill="#e9e9e9" /><path d="M11 23.2v9.6M6.2 28h9.6" stroke="#8a8a8a" stroke-width="1" /></g>
  <g class="ride-wheel"><circle cx="38" cy="28" r="6" fill="#2b2b2b" /><circle cx="38" cy="28" r="2.3" fill="#e9e9e9" /><path d="M38 23.2v9.6M33.2 28h9.6" stroke="#8a8a8a" stroke-width="1" /></g>
</svg>`;

const t = getTranslations('en');

const emptyPoint = () => ({
  mode: 'link',
  link: '',
  coords: '',
  resolved: null,
  status: '',
  error: '',
});

function formatDistance(meters) {
  if (meters == null) return null;
  if (meters < 1000) return `${meters.toFixed(2)} m`;
  return `${(meters / 1000).toFixed(2)} km`;
}

function pairKey(a, b) {
  return `${a.lat},${a.lng};${b.lat},${b.lng}`;
}

// Index of the path vertex nearest to `pt` (equirectangular, good enough at
// city scale).
function nearestIndex(path, pt) {
  const k = Math.cos((pt.lat * Math.PI) / 180);
  let best = 0;
  let bestD = Infinity;
  path.forEach((p, i) => {
    const dLat = p.lat - pt.lat;
    const dLng = (p.lng - pt.lng) * k;
    const d = dLat * dLat + dLng * dLng;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

// Slots a new via point into the existing ones in route order, judged by
// where each sits along the current route.
function insertVia(vias, point, path) {
  return [...vias, point]
    .map((v) => ({ v, i: nearestIndex(path, v) }))
    .sort((x, y) => x.i - y.i)
    .map((x) => x.v);
}

function roundLatLng(latlng) {
  return { lat: Number(latlng.lat.toFixed(6)), lng: Number(latlng.lng.toFixed(6)) };
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function roundedMeters(meters) {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

function fill(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
}

// Google-Maps-style measurement readout: "418.92 m (1,374.43 ft)" /
// "1.23 km (0.77 mi)".
function formatMeasure(meters) {
  const opts = { minimumFractionDigits: 2, maximumFractionDigits: 2 };
  if (meters < 1000) {
    return { metric: `${meters.toLocaleString('en-US', opts)} m`, imperial: `${(meters * 3.28084).toLocaleString('en-US', opts)} ft` };
  }
  return {
    metric: `${(meters / 1000).toLocaleString('en-US', opts)} km`,
    imperial: `${(meters / 1609.344).toLocaleString('en-US', opts)} mi`,
  };
}

function pathMeters(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) total += haversineMeters(points[i - 1], points[i]);
  return total;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Non-secure context or permission refused: the old textarea trick.
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  }
}

function pillHtml(kind, label, value) {
  return `<span class="map-pill map-pill-${kind}"><b>${label}</b>${value}</span>`;
}

function formatIls(amount) {
  if (amount == null) return null;
  return `₪${amount.toFixed(2)}`;
}

// Teardrop pin with a letter; anchored at its tip (bottom-centre, 34×44 box).
function pinHtml(side) {
  return `<div class="gm-pin" style="--pin-color:${MARKER_COLORS[side]}"><span class="gm-pin-pulse"></span><span class="gm-pin-head"><span class="gm-pin-letter">${MARKER_LETTERS[side]}</span></span><span class="gm-pin-shadow"></span></div>`;
}

export default function Calculator() {
  const [pointA, setPointA] = useState(emptyPoint);
  const [pointB, setPointB] = useState(emptyPoint);
  const [area, setArea] = useState('');
  const [pickSide, setPickSide] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [placesReady, setPlacesReady] = useState(false);
  // Road routing between the two resolved points (lib/routing.js).
  // status: idle | loading | ok | none | busy | error. While loading, `stale`
  // holds the previous route so it stays on screen (dimmed) instead of blinking.
  const [road, setRoad] = useState({ status: 'idle' });
  const [roadAttempt, setRoadAttempt] = useState(0);
  // Points the user dragged the blue route through. Tagged with the A/B pair
  // they belong to, so moving A or B quietly drops them.
  const [viaState, setViaState] = useState({ pair: '', points: [] });
  const [fullscreen, setFullscreen] = useState(false);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  // Right-click menu (Google-style): { x, y, lat, lng } in map-container px.
  const [ctxMenu, setCtxMenu] = useState(null);
  // "Measure distance" path, independent of the A/B case: { points: [{lat,lng}] }.
  const [measure, setMeasure] = useState(null);
  // Total while a measure dot is being dragged (null = use the committed path).
  const [measureLive, setMeasureLive] = useState(null);
  const [toast, setToast] = useState(null);

  const mapContainerRef = useRef(null);
  const leafletMapRef = useRef(null);
  const LRef = useRef(null);
  const markersRef = useRef({ a: null, b: null });
  const airLineRef = useRef(null);
  const overlayRef = useRef(null); // layer group: pills, road lines, connectors, via handles
  const placesRef = useRef([]);
  const placesLayerRef = useRef(null);
  const pickSideRef = useRef(null);
  const lastFitPairRef = useRef('');
  const routeDragRef = useRef(null);
  const vectorLayersRef = useRef([]);
  const suppressRouteClickRef = useRef(false);
  const measureGroupRef = useRef(null);
  const resizeObserverRef = useRef(null);
  const measureRef = useRef(measure);
  measureRef.current = measure;
  // Current A/B for the map's double-click handler, which is bound once.
  const pointsRef = useRef({ a: null, b: null });
  pointsRef.current = { a: pointA.resolved, b: pointB.resolved };
  // When a pick-mode click just placed a pin, the dblclick from the same
  // gesture must not place another one.
  const lastPickAtRef = useRef(0);
  // Set before a change that shouldn't re-frame the map (double-click drop,
  // releasing a point) — the user is already looking where they want.
  const quietFrameRef = useRef(false);

  // Mirrors for the fetch effect, which must not re-run on every road change.
  const roadRef = useRef(road);
  roadRef.current = road;
  const lastAttemptRef = useRef(roadAttempt);

  const pair = pointA.resolved && pointB.resolved ? pairKey(pointA.resolved, pointB.resolved) : '';
  const vias = useMemo(() => (viaState.pair === pair ? viaState.points : []), [viaState, pair]);
  const routeKey = `${pair}|${JSON.stringify(vias)}`;

  function applyMapPoint(side, latlng) {
    const { lat, lng } = roundLatLng(latlng);
    const setter = side === 'a' ? setPointA : setPointB;
    setter((prev) => ({
      ...prev,
      mode: 'manual',
      coords: formatCoordPair({ lat, lng }),
      resolved: { lat, lng },
      error: '',
      status: 'customPointNote',
    }));
  }

  function releasePoint(side) {
    const setter = side === 'a' ? setPointA : setPointB;
    quietFrameRef.current = true;
    setter((prev) => ({ ...emptyPoint(), mode: prev.mode }));
    if (pickSideRef.current === side) {
      pickSideRef.current = null;
      setPickSide(null);
    }
  }

  function showToast(text) {
    setToast({ text, id: Date.now() });
  }

  function startMeasure(latlng) {
    pickSideRef.current = null;
    setPickSide(null);
    setCtxMenu(null);
    leafletMapRef.current?.closePopup();
    setMeasure({ points: [roundLatLng(latlng)] });
  }

  async function copyCoords(menu) {
    setCtxMenu(null);
    const ok = await copyText(formatCoordPair({ lat: menu.lat, lng: menu.lng }));
    showToast(ok ? t.ctxCopied : t.ctxCopyFailed);
  }

  function updateMarker(side, point) {
    const L = LRef.current;
    const map = leafletMapRef.current;
    if (!L || !map) return;
    const markers = markersRef.current;

    if (!point) {
      if (markers[side]) {
        map.removeLayer(markers[side]);
        markers[side] = null;
      }
      return;
    }

    const latlng = [point.lat, point.lng];
    if (markers[side]) {
      markers[side].setLatLng(latlng);
      return;
    }

    const marker = L.marker(latlng, {
      icon: L.divIcon({
        className: 'pin-marker',
        html: pinHtml(side),
        iconSize: [34, 44],
        iconAnchor: [17, 44],
      }),
      draggable: true,
      zIndexOffset: 500,
    }).addTo(map);
    marker.on('dragend', (e) => applyMapPoint(side, e.target.getLatLng()));
    markers[side] = marker;
  }

  // A small card on the map for a place picked from search or clicked on the
  // map: its names, its delivery area (if it's a service town) and buttons to
  // drop the App / Real pin right there.
  function showPlaceCard(place) {
    const L = LRef.current;
    const map = leafletMapRef.current;
    if (!L || !map) return;
    const areaLine = place.area
      ? `<span class="place-card-area">${escapeHtml(t.deliveryAreaBadge)}: <b>${escapeHtml(place.area)}</b></span>`
      : '';
    const html = `<div class="place-card">
      <strong>${escapeHtml(place.name)}</strong>
      ${place.ar ? `<span class="place-card-ar" dir="rtl" lang="ar">${escapeHtml(place.ar)}</span>` : ''}
      ${areaLine}
      <div class="place-card-actions">
        <button type="button" data-side="a"><i style="background:${MARKER_COLORS.a}"></i>${escapeHtml(t.setAsApp)}</button>
        <button type="button" data-side="b"><i style="background:${MARKER_COLORS.b}"></i>${escapeHtml(t.setAsReal)}</button>
      </div>
    </div>`;
    const popup = L.popup({ className: 'place-popup', offset: [0, -6], autoPanPadding: [40, 40] })
      .setLatLng([place.lat, place.lng])
      .setContent(html)
      .openOn(map);
    popup.getElement()?.querySelectorAll('button[data-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyMapPoint(btn.dataset.side, { lat: place.lat, lng: place.lng });
        map.closePopup(popup);
      });
    });
  }

  function flyToPlace(place) {
    const map = leafletMapRef.current;
    if (!map) return;
    map.flyTo([place.lat, place.lng], Math.max(map.getZoom(), place.tier >= 2 ? 15 : 14), { duration: 1.1 });
    map.once('moveend', () => showPlaceCard(place));
  }

  // Initialize the Leaflet map once, client-side only.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const leafletModule = await import('leaflet');
      const L = leafletModule.default;
      if (cancelled || leafletMapRef.current || !mapContainerRef.current) return;

      const map = L.map(mapContainerRef.current, {
        minZoom: MIN_ZOOM,
        maxBounds: REGION_BOUNDS,
        maxBoundsViscosity: 1.0,
        zoomControl: false,
        // Double-click drops the A/B points instead of zooming.
        doubleClickZoom: false,
      });
      L.control.zoom({ position: 'bottomright' }).addTo(map);
      L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(map);

      const vectorOk = supportsWebGL2();
      if (vectorOk) {
        // MapLibre finds its web worker next to its own module file, which a
        // bundler moves; point it at the copy in public/ (kept in sync with
        // the installed version by the `postinstall` script).
        const maplibregl = await import('maplibre-gl');
        maplibregl.setWorkerUrl('/maplibre-gl-worker.mjs');
        // The bridge plugin registers L.maplibreGL on the same Leaflet module.
        await import('@maplibre/maplibre-gl-leaflet');
        if (cancelled) return;
      }
      const basemaps = vectorOk ? BASEMAPS : [OSM_RASTER, BASEMAPS.find((b) => b.key === 'satellite')];

      const theme = readTheme();
      const layers = {};
      const vectorLayers = [];
      for (const base of basemaps) {
        let layer;
        if (base.vector) {
          layer = L.maplibreGL({ style: base.vector[theme], attribution: VECTOR_ATTRIBUTION, key: base.key });
          layer.haatStyles = base.vector;
          // Each time this basemap is shown (a new GL map is created) and each
          // time its style reloads (theme switch), re-apply the English labels.
          layer.on('add', () => {
            const gl = layer.getMaplibreMap();
            if (!gl || gl.haatTuned) return;
            gl.haatTuned = true;
            gl.on('style.load', () => tuneVectorStyle(gl));
            if (gl.isStyleLoaded()) tuneVectorStyle(gl);
          });
          vectorLayers.push(layer);
        } else {
          layer = L.tileLayer(base.url, { maxZoom: 19, attribution: base.attribution || TILE_ATTRIBUTION, key: base.key });
        }
        layers[base.label(t)] = layer;
      }
      vectorLayersRef.current = vectorLayers;
      layers[basemaps[0].label(t)].addTo(map);
      L.control.layers(layers, null, { position: 'topright' }).addTo(map);
      // basemap-<key> on the container lets CSS treat each basemap differently
      // (dark-mode filter on Street only, light label text on Satellite).
      const tagBasemap = (key) => {
        const el = mapContainerRef.current;
        if (!el) return;
        for (const base of BASEMAPS) el.classList.toggle(`basemap-${base.key}`, base.key === key);
      };
      tagBasemap(basemaps[0].key);
      map.on('baselayerchange', (e) => tagBasemap(e.layer.options.key));
      map.attributionControl.addAttribution(ROUTE_ATTRIBUTION);

      // Open on the HAAT delivery areas (north + centre) rather than the
      // whole country down to Eilat.
      map.fitBounds(
        SERVICE_TOWNS.map((town) => [town.lat, town.lng]),
        { padding: [30, 30] }
      );
      map.on('click', (e) => {
        setCtxMenu(null);
        if (measureRef.current) {
          // Measuring: every click extends the path. The two clicks of a
          // double-click land on the same pixel — keep only one.
          const p = roundLatLng(e.latlng);
          setMeasure((prev) => {
            if (!prev) return prev;
            const last = prev.points[prev.points.length - 1];
            if (last && map.latLngToContainerPoint(last).distanceTo(e.containerPoint) < 5) return prev;
            return { points: [...prev.points, p] };
          });
          return;
        }
        const side = pickSideRef.current;
        if (!side) return;
        applyMapPoint(side, e.latlng);
        lastPickAtRef.current = Date.now();
        pickSideRef.current = null;
        setPickSide(null);
      });

      // Double-click: first one drops the App location, the next the Real
      // location. With both already set, it starts a new case.
      map.on('dblclick', (e) => {
        if (measureRef.current || Date.now() - lastPickAtRef.current < 700) return;
        const { a, b } = pointsRef.current;
        // The first click of the pair may have opened a place label's card.
        map.closePopup();
        quietFrameRef.current = true;
        if (!a) applyMapPoint('a', e.latlng);
        else if (!b) applyMapPoint('b', e.latlng);
        else {
          applyMapPoint('a', e.latlng);
          setPointB((prev) => ({ ...emptyPoint(), mode: prev.mode }));
        }
      });

      // Right-click (long-press on touch): Google-style menu.
      map.on('contextmenu', (e) => {
        const { lat, lng } = roundLatLng(e.latlng);
        const size = map.getSize();
        setCtxMenu({ x: e.containerPoint.x, y: e.containerPoint.y, w: size.x, h: size.y, lat, lng });
      });
      map.on('movestart zoomstart', () => setCtxMenu(null));

      overlayRef.current = L.layerGroup().addTo(map);
      measureGroupRef.current = L.layerGroup().addTo(map);
      // Leaflet only re-measures on window resize; the frame can also change
      // size on its own (layout breakpoints, fonts, the result card growing).
      // Zero sizes are skipped: the container collapses while the page unmounts,
      // and a resize then makes the MapLibre bridge schedule a frame for a map
      // that's already gone ("reading 'getZoom' of null").
      const resizeObserver = new ResizeObserver(([entry]) => {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0 && leafletMapRef.current === map) map.invalidateSize({ pan: false });
      });
      resizeObserver.observe(mapContainerRef.current);
      resizeObserverRef.current = resizeObserver;
      leafletMapRef.current = map;
      LRef.current = L;
      setMapReady(true);

      // Every city / town / village label (public/places.json, ~3k entries).
      try {
        const res = await fetch('/places.json');
        const places = await res.json();
        if (cancelled) return;
        placesRef.current = places;
        placesLayerRef.current = createPlacesLayer(L, map, {
          places,
          serviceTowns: SERVICE_TOWNS,
          onPlaceClick: (p) => showPlaceCard({ name: p.n, ar: p.ar, lat: p.lat, lng: p.lng }),
          onServiceClick: (town) => {
            setArea(town.area);
            if (map.getZoom() < 11) flyToPlace({ ...town, tier: 1 });
            else showPlaceCard(town);
          },
        });
        setPlacesReady(true);
      } catch {
        // Labels are a nice-to-have; the map works without them.
      }
    })();

    return () => {
      cancelled = true;
      resizeObserverRef.current?.disconnect();
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Light/dark: vector basemaps switch to their own dark style (no CSS
  // invert filter needed). A layer not currently shown picks the new style up
  // the next time it's added.
  useEffect(() => {
    if (!mapReady) return undefined;
    const apply = () => {
      const theme = readTheme();
      for (const layer of vectorLayersRef.current) {
        const url = layer.haatStyles[theme];
        if (layer.options.style === url) continue;
        layer.options.style = url;
        layer.getMaplibreMap?.()?.setStyle(url);
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => observer.disconnect();
  }, [mapReady]);

  // Full screen: the frame goes position:fixed, so Leaflet must re-measure.
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map) return undefined;
    // Re-measure right away and again once the open/close animation settles.
    const quick = setTimeout(() => map.invalidateSize({ pan: false }), 40);
    const timer = setTimeout(() => map.invalidateSize({ pan: false }), 400);
    if (!fullscreen)
      return () => {
        clearTimeout(quick);
        clearTimeout(timer);
      };
    const onKey = (e) => e.key === 'Escape' && setFullscreen(false);
    document.addEventListener('keydown', onKey);
    document.body.classList.add('map-fullscreen-open');
    return () => {
      clearTimeout(quick);
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('map-fullscreen-open');
    };
  }, [fullscreen]);

  const distanceMeters = useMemo(() => {
    if (!pointA.resolved || !pointB.resolved) return null;
    return haversineMeters(pointA.resolved, pointB.resolved);
  }, [pointA.resolved, pointB.resolved]);

  const refundRate = useMemo(() => REFUND_RATES.find((r) => r.area === area) || null, [area]);

  // Road distance of the selected route for the current points (null while
  // loading / when there is no route).
  const roadMeters =
    road.status === 'ok' && road.key === routeKey ? (road.routes[road.selected] || road.routes[0]).distance : null;
  const roadRefundIls = useMemo(() => calculateRefundIls(roadMeters, area), [roadMeters, area]);

  // Air distance ≤ 500 m: no refund by default, or — when the agent picks
  // "no direct way" and the real road is over 500 m — the road price.
  const shortAir = distanceMeters != null && distanceMeters <= MIN_REFUND_METERS;
  const roadOverMin = roadMeters != null && roadMeters > MIN_REFUND_METERS;
  const [shortChoiceState, setShortChoiceState] = useState({ pair: '', choice: 'none' });
  const shortChoice = shortChoiceState.pair === pair && roadOverMin ? shortChoiceState.choice : 'none';
  const setShortChoice = (choice) => setShortChoiceState({ pair, choice });

  const refundIls = useMemo(() => {
    if (!refundRate || distanceMeters == null) return null;
    if (!shortAir) return calculateRefundIls(distanceMeters, area);
    return shortChoice === 'road' ? roadRefundIls : 0;
  }, [refundRate, distanceMeters, area, shortAir, shortChoice, roadRefundIls]);
  // Displayed figures roll up to the real value instead of snapping.
  const shownDistance = useCountUp(distanceMeters, { duration: 900, decimals: 2 });
  const shownRefund = useCountUp(refundIls, { duration: 900, decimals: 2 });

  const searchResults = useMemo(
    () => (placesReady ? searchPlaces(query, placesRef.current, SERVICE_TOWNS) : []),
    [query, placesReady]
  );

  // Fetch road routes whenever both points (or the dragged vias) change.
  // Debounced so dragging a pin doesn't fire a request per frame; aborted
  // when superseded.
  useEffect(() => {
    const a = pointA.resolved;
    const b = pointB.resolved;
    if (!a || !b) {
      setRoad({ status: 'idle' });
      return undefined;
    }
    // A route drag commits its live result together with the new stops —
    // nothing to fetch then.
    const isRetry = lastAttemptRef.current !== roadAttempt;
    lastAttemptRef.current = roadAttempt;
    if (!isRetry && roadRef.current.status === 'ok' && roadRef.current.key === routeKey) return undefined;
    const controller = new AbortController();
    setRoad((prev) => ({ status: 'loading', stale: prev.status === 'ok' ? prev : prev.stale || null }));
    const timer = setTimeout(async () => {
      try {
        const result = await fetchRoadRoutes(a, b, { signal: controller.signal, vias });
        // OSRM orders routes fastest-first; we want the *shortest* road first.
        result.routes.sort((r1, r2) => r1.distance - r2.distance);
        setRoad({ status: 'ok', ...result, selected: 0, key: routeKey, pair: pairKey(a, b), vias });
      } catch (err) {
        if (controller.signal.aborted) return;
        const status = err.code === 'no-route' ? 'none' : err.code === 'busy' ? 'busy' : 'error';
        setRoad({ status });
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey, roadAttempt]);

  // Pins and the straight "air" line.
  useEffect(() => {
    if (!mapReady) return;
    const L = LRef.current;
    const map = leafletMapRef.current;

    updateMarker('a', pointA.resolved);
    updateMarker('b', pointB.resolved);

    if (airLineRef.current) {
      map.removeLayer(airLineRef.current);
      airLineRef.current = null;
    }

    if (pointA.resolved && pointB.resolved) {
      // `route-line` animates stroke-dashoffset in CSS so the dashes march
      // from the app location towards the real one.
      airLineRef.current = L.polyline(
        [
          [pointA.resolved.lat, pointA.resolved.lng],
          [pointB.resolved.lat, pointB.resolved.lng],
        ],
        { color: '#e4231c', weight: 4, dashArray: '8 8', lineCap: 'round', className: 'route-line', interactive: false }
      ).addTo(map);
      map.fitBounds(airLineRef.current.getBounds(), { padding: [60, 60], maxZoom: 17 });
    } else {
      const only = pointA.resolved || pointB.resolved;
      if (only && !quietFrameRef.current) map.setView([only.lat, only.lng], Math.max(map.getZoom(), 15));
    }
    quietFrameRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, pointA.resolved, pointB.resolved]);

  // Selected delivery area: only its town names light up (active badges) —
  // no outlines, circles or dimming; the whole map stays bright. If no case is
  // loaded yet the map flies to the area.
  useEffect(() => {
    if (!mapReady) return;
    const L = LRef.current;
    const map = leafletMapRef.current;
    placesLayerRef.current?.setSelectedArea(area);

    const entry = SERVICE_AREAS.find((s) => s.area === area);
    if (!entry || pointA.resolved || pointB.resolved) return;
    const bounds = L.latLngBounds(entry.towns.map((town) => [town.lat, town.lng]));
    map.flyToBounds(bounds.pad(0.25), { padding: [60, 60], maxZoom: 13, duration: 1.2 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, area, placesReady]);

  // Everything that depends on the road result: the road line(s), dragging
  // the route through new points, the "walk to the road" connectors and the
  // Air/Road pills.
  useEffect(() => {
    if (!mapReady) return undefined;
    const L = LRef.current;
    const map = leafletMapRef.current;
    const group = overlayRef.current;
    group.clearLayers();

    const a = pointA.resolved;
    const b = pointB.resolved;
    if (!a || !b || distanceMeters == null) return undefined;

    const airMid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
    L.marker(airMid, {
      icon: L.divIcon({ className: 'map-pill-wrap', html: pillHtml('air', t.airPill, formatDistance(distanceMeters)), iconSize: null }),
      interactive: false,
      zIndexOffset: 950,
    }).addTo(group);

    // The route to draw: the fresh one, or — while a new one loads — the
    // previous one for these same A/B points, dimmed.
    const pending = road.status === 'loading';
    const shown =
      road.status === 'ok' && road.key === routeKey
        ? road
        : pending && road.stale && road.stale.pair === pair
          ? road.stale
          : null;
    if (!shown) return undefined;

    const routes = shown.routes;
    const selected = routes[shown.selected] || routes[0];
    const currentVias = shown.vias || [];

    // Alternatives first (underneath), clickable to switch.
    routes.forEach((route, i) => {
      if (route === selected) return;
      const alt = L.polyline(route.path, {
        color: ALT_ROAD_COLOR,
        weight: 6,
        opacity: 0.85,
        lineCap: 'round',
        lineJoin: 'round',
        className: 'road-alt',
      }).addTo(group);
      alt.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setRoad((prev) => ({ ...prev, selected: i }));
      });
    });

    const drawIn = !pending && lastFitPairRef.current !== `${shown.key}#${shown.selected}`;
    const casing = L.polyline(selected.path, {
      color: ROAD_CASING,
      weight: 9,
      lineCap: 'round',
      lineJoin: 'round',
      className: `road-line road-casing${pending ? ' road-pending' : ''}${drawIn ? ' road-draw-in' : ''}`,
      interactive: false,
    }).addTo(group);
    // The main line is also the grab handle: a fat invisible hit-area line
    // sits on top so it's easy to catch with a mouse or finger.
    const main = L.polyline(selected.path, {
      color: ROAD_COLOR,
      weight: 6,
      lineCap: 'round',
      lineJoin: 'round',
      className: `road-line${pending ? ' road-pending' : ''}${drawIn ? ' road-draw-in' : ''}`,
      interactive: false,
    }).addTo(group);
    // pathLength=1 lets CSS "draw" the line from A to B whatever its length.
    if (drawIn) for (const line of [casing, main]) line.getElement()?.setAttribute('pathLength', '1');
    const grab = L.polyline(selected.path, {
      color: '#000',
      opacity: 0,
      weight: 22,
      lineCap: 'round',
      lineJoin: 'round',
      className: 'road-grab',
      bubblingMouseEvents: false,
    }).addTo(group);

    // Hover: a white dot follows the cursor along the route, Google-style.
    const ghost = L.marker(a, {
      icon: L.divIcon({ className: 'via-ghost-wrap', html: '<span class="via-handle via-ghost"></span>', iconSize: null }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 1100,
    });
    grab.on('mousemove', (e) => {
      if (routeDragRef.current) return;
      ghost.setLatLng(e.latlng);
      if (!group.hasLayer(ghost)) ghost.addTo(group);
    });
    grab.on('mouseout', () => group.removeLayer(ghost));

    // Live re-routing while a stop is being dragged: at most one request per
    // LIVE_ROUTE_MS (OSRM demo fair use), stale ones aborted. The fresh road
    // route is drawn as you move, replacing the straight dashed preview, and
    // the old route dims. On release the last live result is committed as-is,
    // so the line doesn't blink back while the final route loads.
    function startLiveRouting(previewLegs, handle) {
      let timer = null;
      let controller = null;
      let lastSent = 0;
      let liveLine = null;
      let last = null; // { stops, result }
      casing.getElement()?.classList.add('road-dimmed');
      main.getElement()?.classList.add('road-dimmed');

      function request(stops) {
        clearTimeout(timer);
        const wait = Math.max(0, LIVE_ROUTE_MS - (performance.now() - lastSent));
        timer = setTimeout(async () => {
          lastSent = performance.now();
          controller?.abort();
          controller = new AbortController();
          try {
            const result = await fetchRoadRoutes(a, b, { signal: controller.signal, vias: stops });
            const route = result.routes[0];
            last = { stops, result };
            if (!liveLine) {
              liveLine = L.polyline(route.path, {
                color: ROAD_COLOR,
                weight: 6,
                lineCap: 'round',
                lineJoin: 'round',
                interactive: false,
                className: 'road-live',
              }).addTo(group);
            } else {
              liveLine.setLatLngs(route.path);
            }
            previewLegs.setStyle({ opacity: 0 });
            const label = handle.getElement()?.querySelector('.via-live-label');
            if (label) label.textContent = `${formatDistance(route.distance)} · ${formatDriveTime(route.duration)}`;
          } catch {
            // Superseded or failed — the next move (or the release) retries.
          }
        }, wait);
      }

      return {
        request,
        // Returns the live result if it was computed for exactly `stops`.
        finish(stops) {
          clearTimeout(timer);
          controller?.abort();
          return last && JSON.stringify(last.stops) === JSON.stringify(stops) ? last.result : null;
        },
      };
    }

    // Commit a new set of stops; reuse a live result when it already matches.
    function commitStops(stops, liveResult) {
      if (liveResult) {
        liveResult.routes.sort((r1, r2) => r1.distance - r2.distance);
        const key = `${pair}|${JSON.stringify(stops)}`;
        // Already on screen — don't replay the draw-in animation.
        lastFitPairRef.current = `${key}#0`;
        setRoad({ status: 'ok', ...liveResult, selected: 0, key, pair, vias: stops });
      }
      setViaState({ pair, points: stops });
    }

    // Press on the route and drag: a stop follows the cursor and the road
    // route re-forms around it live; on release it's committed.
    grab.on('mousedown', (e) => {
      if (e.originalEvent.button !== 0 || pickSideRef.current) return;
      L.DomEvent.stopPropagation(e);
      L.DomEvent.preventDefault(e.originalEvent);
      map.dragging.disable();
      group.removeLayer(ghost);
      const order = insertVia(currentVias, roundLatLng(e.latlng), selected.path);
      const idx = order.findIndex((v) => v.lat === roundLatLng(e.latlng).lat && v.lng === roundLatLng(e.latlng).lng);
      const before = idx > 0 ? order[idx - 1] : a;
      const after = idx < order.length - 1 ? order[idx + 1] : b;
      const preview = L.polyline([before, e.latlng, after], {
        color: ROAD_CASING,
        weight: 4,
        dashArray: '6 8',
        opacity: 0.9,
        interactive: false,
        className: 'via-preview',
      }).addTo(group);
      const handle = L.marker(e.latlng, {
        icon: L.divIcon({
          className: 'via-handle-wrap',
          html: '<span class="via-handle dragging"></span><span class="via-live-label"></span>',
          iconSize: null,
        }),
        interactive: false,
        zIndexOffset: 1150,
      }).addTo(group);
      let moved = false;
      let live = null;
      routeDragRef.current = { handle };
      const stopsFor = (latlng) => insertVia(currentVias, roundLatLng(latlng), selected.path);

      const onMove = (ev) => {
        if (!moved) live = startLiveRouting(preview, handle);
        moved = true;
        handle.setLatLng(ev.latlng);
        preview.setLatLngs([before, ev.latlng, after]);
        live.request(stopsFor(ev.latlng));
      };
      const onUp = () => {
        map.off('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        map.dragging.enable();
        routeDragRef.current = null;
        if (!moved) {
          group.removeLayer(preview);
          group.removeLayer(handle);
          return;
        }
        suppressRouteClickRef.current = true;
        setTimeout(() => {
          suppressRouteClickRef.current = false;
        }, 0);
        const stops = stopsFor(handle.getLatLng());
        commitStops(stops, live.finish(stops));
      };
      map.on('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    // Touch (and a plain click): drop a stop on the route where tapped; it's
    // then a normal draggable handle.
    grab.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      const side = pickSideRef.current;
      if (side) {
        // Placing a pin wins over editing the route.
        applyMapPoint(side, e.latlng);
        pickSideRef.current = null;
        setPickSide(null);
        return;
      }
      if (suppressRouteClickRef.current) return;
      setViaState({ pair, points: insertVia(currentVias, roundLatLng(e.latlng), selected.path) });
    });

    // Existing stops: drag to move, click to remove.
    currentVias.forEach((via, i) => {
      const handle = L.marker(via, {
        icon: L.divIcon({
          className: 'via-handle-wrap',
          html: '<span class="via-handle"></span><span class="via-live-label"></span>',
          iconSize: null,
        }),
        draggable: true,
        title: t.viaRemoveHint,
        zIndexOffset: 1150,
      }).addTo(group);
      // Moving an existing stop (mouse or finger) re-routes live too.
      let live = null;
      const stopsFor = () => currentVias.map((v, j) => (j === i ? roundLatLng(handle.getLatLng()) : v));
      handle.on('dragstart', () => {
        const legs = L.polyline([], { opacity: 0, interactive: false }).addTo(group);
        live = startLiveRouting(legs, handle);
      });
      handle.on('drag', () => live?.request(stopsFor()));
      handle.on('dragend', () => {
        const stops = stopsFor();
        commitStops(stops, live?.finish(stops));
      });
      handle.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setViaState({ pair, points: currentVias.filter((_, j) => j !== i) });
      });
    });

    // Points away from any road: dotted connector from the pin to where the
    // route actually starts/ends.
    const snaps = shown.snapped;
    [
      [a, snaps[0]],
      [b, snaps[snaps.length - 1]],
    ].forEach(([pin, snap]) => {
      if (!snap || snap.offset < OFF_ROAD_METERS) return;
      L.polyline(
        [
          [pin.lat, pin.lng],
          [snap.lat, snap.lng],
        ],
        { color: '#5f6368', weight: 3, dashArray: '1 7', lineCap: 'round', interactive: false, className: 'offroad-line' }
      ).addTo(group);
    });

    // Put the Road pill on the part of the route furthest from the air line's
    // midpoint, so the two labels don't sit on top of each other.
    const path = selected.path;
    let roadMid = path[Math.floor(path.length / 2)];
    let best = -1;
    for (let i = Math.floor(path.length * 0.2); i <= Math.floor(path.length * 0.8); i += 1) {
      const dist = haversineMeters(path[i], airMid);
      if (dist > best) {
        best = dist;
        roadMid = path[i];
      }
    }
    L.marker(roadMid, {
      icon: L.divIcon({
        className: 'map-pill-wrap',
        html: pillHtml('road', t.roadPill, `${formatDistance(selected.distance)} · ${formatDriveTime(selected.duration)}`),
        iconSize: null,
      }),
      interactive: false,
      zIndexOffset: 950,
    }).addTo(group);

    // Only re-frame the map for a brand-new A/B pair — never after the user
    // drags the route or picks an alternative, which would yank the view.
    if (!pending && lastFitPairRef.current.split('|')[0] !== shown.pair) {
      const bounds = L.latLngBounds([
        [a.lat, a.lng],
        [b.lat, b.lng],
      ]);
      selected.path.forEach((p) => bounds.extend([p.lat, p.lng]));
      map.fitBounds(bounds, { padding: [70, 70], maxZoom: 17 });
    }
    if (!pending) lastFitPairRef.current = `${shown.key}#${shown.selected}`;
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, road, distanceMeters, routeKey]);

  // "Measure distance" path, drawn Google-style: a black line through white
  // dots, the running total beside the last dot. Click the map to extend it,
  // drag a dot to move it, click a dot to remove it, click the line to insert
  // a dot there.
  useEffect(() => {
    if (!mapReady) return undefined;
    const L = LRef.current;
    const map = leafletMapRef.current;
    const group = measureGroupRef.current;
    group.clearLayers();
    mapContainerRef.current?.classList.toggle('measuring', !!measure);
    if (!measure) return undefined;

    const points = measure.points;
    const line = L.polyline(points, {
      color: '#000',
      weight: 3,
      opacity: 0.85,
      interactive: false,
      className: 'measure-line',
    }).addTo(group);
    const hit = L.polyline(points, {
      color: '#000',
      opacity: 0,
      weight: 18,
      className: 'measure-hit',
      bubblingMouseEvents: false,
    }).addTo(group);
    hit.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      const pt = e.containerPoint;
      const px = points.map((p) => map.latLngToContainerPoint(p));
      let best = 0;
      let bestD = Infinity;
      for (let i = 1; i < px.length; i += 1) {
        const d = L.LineUtil.pointToSegmentDistance(pt, px[i - 1], px[i]);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      const next = points.slice();
      next.splice(best, 0, roundLatLng(e.latlng));
      setMeasure({ points: next });
    });

    const labelHtml = (pts) => `<span class="measure-label">${formatMeasure(pathMeters(pts)).metric}</span>`;
    const label =
      points.length > 1
        ? L.marker(points[points.length - 1], {
            icon: L.divIcon({ className: 'measure-label-wrap', html: labelHtml(points), iconSize: null }),
            interactive: false,
            keyboard: false,
            zIndexOffset: 1300,
          }).addTo(group)
        : null;

    points.forEach((p, i) => {
      const dot = L.marker(p, {
        icon: L.divIcon({ className: 'measure-dot-wrap', html: '<span class="measure-dot"></span>', iconSize: null }),
        draggable: true,
        keyboard: false,
        title: t.measureDotHint,
        zIndexOffset: 1250,
      }).addTo(group);
      let dragged = false;
      const livePoints = () => points.map((q, j) => (j === i ? dot.getLatLng() : q));
      dot.on('dragstart', () => {
        dragged = true;
      });
      dot.on('drag', () => {
        const pts = livePoints();
        line.setLatLngs(pts);
        hit.setLatLngs(pts);
        if (label) {
          label.setLatLng(pts[pts.length - 1]);
          const el = label.getElement();
          if (el) el.innerHTML = labelHtml(pts);
        }
        setMeasureLive(pathMeters(pts));
      });
      dot.on('dragend', () => {
        setMeasureLive(null);
        setMeasure({ points: livePoints().map(roundLatLng) });
      });
      dot.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (dragged) return;
        setMeasure({ points: points.filter((_, j) => j !== i) });
      });
    });
    return undefined;
  }, [mapReady, measure]);

  // Right-click menu closes on Escape or a press anywhere outside it.
  useEffect(() => {
    if (!ctxMenu) return undefined;
    const onKey = (e) => e.key === 'Escape' && setCtxMenu(null);
    const onDown = (e) => {
      if (!e.target.closest?.('.map-ctx')) setCtxMenu(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [ctxMenu]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const measureMeters = measure ? (measureLive ?? pathMeters(measure.points)) : null;

  function fitCase() {
    const L = LRef.current;
    const map = leafletMapRef.current;
    if (!L || !map) return;
    const pts = [pointA.resolved, pointB.resolved].filter(Boolean);
    if (!pts.length) {
      map.flyToBounds(REGION_BOUNDS, { duration: 1 });
      return;
    }
    const bounds = L.latLngBounds(pts.map((p) => [p.lat, p.lng]));
    const route = road.status === 'ok' ? road.routes[road.selected] : null;
    route?.path.forEach((p) => bounds.extend([p.lat, p.lng]));
    map.flyToBounds(bounds, { padding: [70, 70], maxZoom: 16, duration: 1 });
  }

  function chooseSearchResult(result) {
    setQuery('');
    setSearchOpen(false);
    if (result.area) setArea(result.area);
    flyToPlace(result);
  }

  async function resolveSide(sideState, setSideState) {
    if (sideState.mode === 'manual') {
      const text = sideState.coords.trim();
      if (!text) {
        setSideState((prev) => ({ ...prev, error: t.errorMissingCoords, resolved: null, status: '' }));
        return false;
      }
      const point = parseCoordPair(text);
      if (!point) {
        setSideState((prev) => ({ ...prev, error: t.errorInvalidCoords, resolved: null, status: '' }));
        return false;
      }
      if (!isValidCoordPair(point)) {
        setSideState((prev) => ({ ...prev, error: t.errorCoordsRange, resolved: null, status: '' }));
        return false;
      }
      setSideState((prev) => ({ ...prev, resolved: point, error: '', status: '' }));
      return true;
    }

    const link = sideState.link.trim();
    if (!link) {
      setSideState((prev) => ({ ...prev, error: t.errorMissingLink, resolved: null, status: '' }));
      return false;
    }

    setSideState((prev) => ({ ...prev, status: 'resolvingNote', error: '' }));
    try {
      const res = await fetch(`/api/parse?url=${encodeURIComponent(link)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || t.errorGeneric);
      setSideState((prev) => ({
        ...prev,
        resolved: data.point,
        error: '',
        status: data.kind === 'directions' ? 'directionsNote' : '',
      }));
      return true;
    } catch (err) {
      setSideState((prev) => ({ ...prev, error: err.message || t.errorGeneric, resolved: null, status: '' }));
      return false;
    }
  }

  async function handleCalculate(e) {
    e.preventDefault();
    setSubmitting(true);
    await Promise.all([resolveSide(pointA, setPointA), resolveSide(pointB, setPointB)]);
    setSubmitting(false);
  }

  function togglePick(side) {
    const next = pickSide === side ? null : side;
    pickSideRef.current = next;
    setPickSide(next);
  }

  const distanceText = distanceMeters == null ? null : formatDistance(shownDistance);

  return (
    <>
      <PageBanner variant="compact" title={t.appName} subtitle={t.subtitle} backHref="/" />

      <main className="container">
        <div className="calculator-layout">
          <div className="calculator-controls">
            <form className="card" onSubmit={handleCalculate}>
              <PointField
                side="a"
                label={t.pointALabel}
                state={pointA}
                setState={setPointA}
                pickActive={pickSide === 'a'}
                onTogglePick={() => togglePick('a')}
                onRelease={() => releasePoint('a')}
              />
              <PointField
                side="b"
                label={t.pointBLabel}
                state={pointB}
                setState={setPointB}
                pickActive={pickSide === 'b'}
                onTogglePick={() => togglePick('b')}
                onRelease={() => releasePoint('b')}
              />

              <div className="area-field">
                <label htmlFor="area-select">{t.areaLabel}</label>
                <select id="area-select" value={area} onChange={(e) => setArea(e.target.value)}>
                  <option value="">{t.areaPlaceholder}</option>
                  {REFUND_RATES.map((r) => (
                    <option key={r.area} value={r.area}>
                      {r.area}
                    </option>
                  ))}
                </select>
              </div>

              <button type="submit" className="calculate-btn" disabled={submitting}>
                {submitting ? (
                  <>
                    {t.calculatingBtn}
                    <span className="btn-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </>
                ) : (
                  t.calculateBtn
                )}
              </button>
            </form>

            {distanceText && (
              <section className="result-card">
                <div className="result-grid">
                  <div className="result-stat">
                    <span className="result-label">{t.distanceLabel}</span>
                    <span className="result-value">{distanceText}</span>
                    <span className="result-note">{t.straightLineNote}</span>
                  </div>
                  <div className="result-stat">
                    <span className="result-label">{t.refundLabel}</span>
                    {refundIls != null && refundIls === 0 ? (
                      <>
                        <span className="result-value result-value-none">{t.noRefund}</span>
                        <span className="result-note">{fill(t.noRefundNote, { m: MIN_REFUND_METERS })}</span>
                      </>
                    ) : refundIls != null ? (
                      <>
                        <span className="result-value result-value-refund">
                          {formatIls(shownRefund)}
                          <Confetti key={`${area}|${refundIls}`} burstKey={`${area}|${refundIls}`} />
                        </span>
                        <span className="result-note">
                          {shortAir ? `${t.paidByRoad} · ` : ''}
                          {refundRate.metersPerIls} m = ₪1 in {refundRate.area}
                        </span>
                      </>
                    ) : (
                      <span className="result-hint">{t.refundHint}</span>
                    )}
                  </div>
                </div>
                {shortAir && refundRate && (
                  <div className="short-choices" role="radiogroup" aria-label={t.shortChoiceTitle}>
                    <span className="short-choices-title">{fill(t.shortChoiceTitle, { m: MIN_REFUND_METERS })}</span>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={shortChoice === 'none'}
                      className={shortChoice === 'none' ? 'short-choice active' : 'short-choice'}
                      onClick={() => setShortChoice('none')}
                    >
                      <b>{t.shortChoiceNone}</b>
                      <span>{fill(t.shortChoiceNoneNote, { m: MIN_REFUND_METERS })}</span>
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={shortChoice === 'road'}
                      disabled={!roadOverMin}
                      className={shortChoice === 'road' ? 'short-choice active' : 'short-choice'}
                      onClick={() => setShortChoice('road')}
                    >
                      <b>{fill(t.shortChoiceRoad, { m: MIN_REFUND_METERS })}</b>
                      <span>
                        {roadOverMin
                          ? fill(t.shortChoiceRoadNote, {
                              d: formatDistance(roadMeters),
                              m: MIN_REFUND_METERS,
                              ils: formatIls(roadRefundIls),
                            })
                          : roadMeters != null
                            ? fill(t.shortChoiceRoadShort, { d: formatDistance(roadMeters), m: MIN_REFUND_METERS })
                            : road.status === 'loading'
                              ? t.roadLoading
                              : t.shortChoiceRoadUnavailable}
                      </span>
                    </button>
                  </div>
                )}
                <RoadSection
                  road={road}
                  refundRate={refundRate}
                  airMeters={distanceMeters}
                  viaCount={vias.length}
                  onSelect={(i) => setRoad((prev) => ({ ...prev, selected: i }))}
                  onRetry={() => setRoadAttempt((n) => n + 1)}
                  onResetRoute={() => setViaState({ pair: '', points: [] })}
                />
              </section>
            )}
          </div>

          <div className="calculator-map-col">
            <div
              className={`map-frame${pickSide ? ' picking' : ''}${fullscreen ? ' fullscreen' : ''}${measure ? ' measuring' : ''}`}
            >
              <div id="map" ref={mapContainerRef} />

              <div className="map-search">
                <SearchIcon />
                <input
                  type="search"
                  value={query}
                  placeholder={t.searchPlaceholder}
                  aria-label={t.searchPlaceholder}
                  autoComplete="off"
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchResults[0]) {
                      e.preventDefault();
                      chooseSearchResult(searchResults[0]);
                    }
                    if (e.key === 'Escape') setSearchOpen(false);
                  }}
                />
                {searchOpen && query.trim().length >= 2 && (
                  <ul className="map-search-results" role="listbox">
                    {searchResults.length ? (
                      searchResults.map((r, i) => (
                        <li key={`${r.name}-${r.lat}`} style={{ '--i': i }}>
                          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseSearchResult(r)}>
                            <span className="msr-name">
                              {r.name}
                              {r.ar && (
                                <small dir="rtl" lang="ar">
                                  {r.ar}
                                </small>
                              )}
                            </span>
                            {r.area ? (
                              <span className="msr-badge">{t.deliveryAreaBadge}</span>
                            ) : (
                              <span className="msr-kind">{t.placeKinds[r.tier] || ''}</span>
                            )}
                          </button>
                        </li>
                      ))
                    ) : (
                      <li className="msr-empty">{t.searchNoResults}</li>
                    )}
                  </ul>
                )}
              </div>

              <div className="map-tools">
                <button
                  type="button"
                  className="map-tool"
                  onClick={() => setFullscreen((f) => !f)}
                  aria-label={fullscreen ? t.exitFullscreen : t.fullscreen}
                  title={fullscreen ? t.exitFullscreen : t.fullscreen}
                >
                  {fullscreen ? <ShrinkIcon /> : <ExpandIcon />}
                </button>
                <button type="button" className="map-tool" onClick={fitCase} aria-label={t.fitRoute} title={t.fitRoute}>
                  <TargetIcon />
                </button>
              </div>

              {pickSide && (
                <div className="map-pick-banner" role="status">
                  <PinIcon /> {pickSide === 'a' ? t.pointALabel : t.pointBLabel}: {t.mapPickModeNote}
                </div>
              )}
              {!pickSide && !measure && road.status === 'ok' && (
                <div className="map-drag-hint" key={road.key}>
                  <DragIcon /> {t.dragRouteHint}
                </div>
              )}
              {!pickSide && !measure && mapReady && (!pointA.resolved || !pointB.resolved) && (
                <div className="map-drag-hint" key={pointA.resolved ? 'dbl-b' : 'dbl-a'}>
                  <PinIcon /> {pointA.resolved ? t.dblClickHintB : t.dblClickHintA}
                </div>
              )}

              {ctxMenu && (
                <div
                  className="map-ctx"
                  role="menu"
                  style={{
                    left: Math.max(6, Math.min(ctxMenu.x, ctxMenu.w - 236)),
                    top: ctxMenu.y + 110 > ctxMenu.h ? Math.max(6, ctxMenu.y - 104) : ctxMenu.y,
                  }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <button type="button" role="menuitem" className="map-ctx-item map-ctx-coords" onClick={() => copyCoords(ctxMenu)}>
                    <span>{formatCoordPair(ctxMenu)}</span>
                    <CopyIcon />
                  </button>
                  <div className="map-ctx-sep" />
                  {measure ? (
                    <button type="button" role="menuitem" className="map-ctx-item" onClick={() => { setCtxMenu(null); setMeasure(null); }}>
                      <RulerIcon /> {t.ctxClearMeasure}
                    </button>
                  ) : (
                    <button type="button" role="menuitem" className="map-ctx-item" onClick={() => startMeasure(ctxMenu)}>
                      <RulerIcon /> {t.ctxMeasure}
                    </button>
                  )}
                </div>
              )}

              {measure && (
                <div className="measure-card" role="status" aria-live="polite">
                  <div className="measure-card-head">
                    <strong>{t.measureTitle}</strong>
                    <button type="button" className="measure-close" aria-label={t.measureClose} title={t.measureClose} onClick={() => setMeasure(null)}>
                      <CloseIcon />
                    </button>
                  </div>
                  {measure.points.length < 2 ? (
                    <p className="measure-hint">{t.measureHint}</p>
                  ) : (
                    <p className="measure-total">
                      {t.measureTotal} <b>{formatMeasure(measureMeters).metric}</b>{' '}
                      <span>({formatMeasure(measureMeters).imperial})</span>
                    </p>
                  )}
                </div>
              )}

              {toast && (
                <div className="map-toast" key={toast.id} role="status">
                  {toast.text}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <span className="footer-credit">{t.footerCredit}</span>
        <span className="footer-dot" aria-hidden="true">
          ·
        </span>
        <span>{t.footerNote}</span>
      </footer>
    </>
  );
}

function CopyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8" y="8" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="2" />
      <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function RulerIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="8" width="19" height="8" rx="1.5" stroke="currentColor" strokeWidth="2" />
      <path d="M6.5 8v3.5M10 8v2.2M13.5 8v3.5M17 8v2.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="2.2" />
      <path d="M16 16l4.5 4.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function ExpandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ShrinkIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function TargetIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="7" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="2.5" fill="currentColor" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function DragIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// "Shortest road route" block under the air/refund stats. A mini road with
// the motorbike riding A → B sits on top; below it the road distance, drive
// time, how much longer than the straight line it is, off-road warnings, the
// drag-to-change tip (or "custom route · reset" once dragged) and, when OSRM
// found more than one, the route choices (for closed roads).
function RoadSection({ road, refundRate, airMeters, viaCount, onSelect, onRetry, onResetRoute }) {
  const route = road.status === 'ok' ? road.routes[road.selected] || road.routes[0] : null;
  const shownRoad = useCountUp(route ? route.distance : null, { duration: 900, decimals: 2 });

  return (
    <div className={`road-section road-${road.status}`} aria-live="polite">
      <div className="road-head">
        <span className="result-label">{t.roadLabel}</span>
      </div>

      <div className={route ? 'road-track riding' : 'road-track'} aria-hidden="true">
        <span className="road-track-lane" />
        <span className="road-flag road-flag-a">A</span>
        <span className="road-flag road-flag-b">B</span>
        <span className="road-track-rider" dangerouslySetInnerHTML={{ __html: RIDER_SVG }} />
      </div>

      {road.status === 'loading' && <p className="road-status road-status-loading">{t.roadLoading}</p>}

      {route && (
        <>
          <div className="road-stats">
            <span className="road-value">{formatDistance(shownRoad)}</span>
            <span className="road-chip">{fill(t.roadDrive, { time: formatDriveTime(route.duration) })}</span>
            {refundRate && (
              <span className="road-chip road-chip-money">
                {fill(t.roadPrice, { ils: formatIls(route.distance / refundRate.metersPerIls) })}
              </span>
            )}
            {airMeters > 1 && (
              <span className="road-chip road-chip-muted">
                {fill(t.roadDetour, { x: (route.distance / airMeters).toFixed(1) })}
              </span>
            )}
          </div>

          {[road.snapped[0], road.snapped[road.snapped.length - 1]].map((snap, i) =>
            snap && snap.offset >= OFF_ROAD_METERS ? (
              <p key={i} className="road-warning">
                {fill(i === 0 ? t.roadOffRoadA : t.roadOffRoadB, { m: roundedMeters(snap.offset) })}
              </p>
            ) : null
          )}

          {viaCount > 0 ? (
            <p className="road-custom">
              {fill(t.customRouteNote, { n: viaCount })}{' '}
              <button type="button" className="road-retry" onClick={onResetRoute}>
                {t.resetRoute}
              </button>
            </p>
          ) : (
            <p className="road-drag-tip">{t.dragRouteHint}</p>
          )}

          {road.routes.length > 1 && (
            <div className="road-options">
              <span className="road-options-hint">{t.roadAltHint}</span>
              <div className="road-option-list">
                {road.routes.map((r, i) => (
                  <button
                    type="button"
                    key={i}
                    className={i === road.selected ? 'road-option active' : 'road-option'}
                    onClick={() => onSelect(i)}
                  >
                    <b>{fill(t.roadRouteOption, { n: i + 1 })}</b>
                    <span>
                      {formatDistance(r.distance)} · {formatDriveTime(r.duration)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="road-source">{t.roadSourceNote}</p>
        </>
      )}

      {road.status === 'none' && <p className="road-status">{t.roadNone}</p>}
      {(road.status === 'error' || road.status === 'busy') && (
        <p className="road-status">
          {road.status === 'busy' ? t.roadBusy : t.roadError}{' '}
          <button type="button" className="road-retry" onClick={onRetry}>
            {t.roadRetry}
          </button>
        </p>
      )}
    </div>
  );
}

function PointField({ side, label, state, setState, pickActive, onTogglePick, onRelease }) {
  function update(patch) {
    setState((prev) => ({ ...prev, ...patch, error: '', status: '' }));
  }
  const canRelease = !!(state.resolved || state.link.trim() || state.coords.trim());
  const releaseBtn = canRelease && (
    <button type="button" className="release-btn" aria-label={t.releasePoint} title={t.releasePoint} onClick={onRelease}>
      <CloseIcon />
    </button>
  );

  return (
    <div className="point-field">
      <div className="point-field-head">
        <label>{label}</label>
        <div className="mode-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={state.mode === 'link'}
            className={state.mode === 'link' ? 'mode-tab active' : 'mode-tab'}
            onClick={() => update({ mode: 'link' })}
          >
            {t.tabLink}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={state.mode === 'manual'}
            className={state.mode === 'manual' ? 'mode-tab active' : 'mode-tab'}
            onClick={() => update({ mode: 'manual' })}
          >
            {t.tabManual}
          </button>
        </div>
      </div>

      {state.mode === 'link' ? (
        <div className="input-row">
          <input
            type="text"
            placeholder={t.linkPlaceholder}
            autoComplete="off"
            value={state.link}
            onChange={(e) => update({ link: e.target.value })}
          />
          <button
            type="button"
            className={pickActive ? 'pin-btn active' : 'pin-btn'}
            aria-label={t.setOnMap}
            title={t.setOnMap}
            onClick={onTogglePick}
          >
            <PinIcon />
          </button>
          {releaseBtn}
        </div>
      ) : (
        <div className="input-row">
          <input
            type="text"
            inputMode="text"
            autoComplete="off"
            placeholder={t.coordsPlaceholder}
            aria-label={t.coordinates}
            value={state.coords}
            onChange={(e) => update({ coords: e.target.value })}
          />
          <button
            type="button"
            className={pickActive ? 'pin-btn active' : 'pin-btn'}
            aria-label={t.setOnMap}
            title={t.setOnMap}
            onClick={onTogglePick}
          >
            <PinIcon />
          </button>
          {releaseBtn}
        </div>
      )}

      {pickActive && <p className="field-note">{t.mapPickModeNote}</p>}
      {!pickActive && state.status && <p className="field-note">{t[state.status]}</p>}
      {state.error && <p className="field-error">{state.error}</p>}
    </div>
  );
}
