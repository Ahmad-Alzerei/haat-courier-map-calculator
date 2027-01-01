// Place labels for the Leaflet map: every city, town, village and hamlet in
// Israel/Palestine (public/places.json, from OpenStreetMap), plus the HAAT
// service towns (lib/serviceAreas.js) drawn as highlighted badges.
//
// The basemap's own labels are small and mostly Hebrew; these are English,
// and they thin out by zoom so the map stays readable:
//   service towns  always    · cities  z ≥ 7  · towns  z ≥ 9
//   villages       z ≥ 11    · hamlets z ≥ 13
// Within that, a greedy screen-space collision pass drops any label that would
// overlap a higher-priority one. Labels live in their own pane (above roads,
// below pins and pills).

const MIN_ZOOM_BY_TIER = [7, 9, 11, 13];
const MAX_LABELS = 320;
const CHAR_PX = [7.4, 6.8, 6.2, 5.8]; // rough width per character, per tier
const SERVICE_CHAR_PX = 7.6;

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function createPlacesLayer(L, map, { places, serviceTowns, onPlaceClick, onServiceClick }) {
  map.createPane('places');
  map.getPane('places').style.zIndex = 450;

  const serviceOsmNames = new Set(serviceTowns.map((t) => t.osm));
  // Service towns first (highest priority), then by tier — the collision pass
  // keeps whichever comes first.
  const entries = [
    ...serviceTowns.map((t) => ({
      key: `s:${t.area}:${t.name}`,
      service: true,
      town: t,
      lat: t.lat,
      lng: t.lng,
    })),
    ...places
      .filter((p) => !(serviceOsmNames.has(p.n) && p.t <= 2))
      .map((p) => ({ key: `p:${p.n}:${p.lat}`, service: false, place: p, lat: p.lat, lng: p.lng })),
  ];

  const live = new Map(); // key -> marker
  let selectedArea = '';

  function makeMarker(entry, compact) {
    let html;
    if (entry.service) {
      const { town } = entry;
      const active = town.area === selectedArea ? ' active' : '';
      // Zoomed out, a crowded service town shrinks to just its red dot so
      // every delivery area stays visible without badges piling up.
      html = compact
        ? `<span class="place-label place-service place-service-dot${active}" title="${escapeHtml(town.name)}"><i></i></span>`
        : `<span class="place-label place-service${active}" data-area="${escapeHtml(town.area)}"><i></i><b>${escapeHtml(
            town.name
          )}</b><small>${escapeHtml(town.ar)}</small></span>`;
    } else {
      html = `<span class="place-label place-tier-${entry.place.t}">${escapeHtml(entry.place.n)}</span>`;
    }
    const marker = L.marker([entry.lat, entry.lng], {
      pane: 'places',
      icon: L.divIcon({ className: 'place-label-wrap', html, iconSize: null }),
      // Full service badges above their crowded neighbours' dots, and both
      // above plain place names.
      zIndexOffset: entry.service ? (compact ? 500 : entry.town.area === selectedArea ? 1500 : 1000) : 0,
      keyboard: false,
      riseOnHover: true,
    });
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      if (entry.service) onServiceClick?.(entry.town);
      else onPlaceClick?.(entry.place);
    });
    return marker;
  }

  function refresh() {
    const zoom = map.getZoom();
    const bounds = map.getBounds().pad(0.15);
    const taken = [];
    const wanted = new Set();

    // The selected area's towns go first and always get their full name.
    const ordered = selectedArea
      ? [...entries.filter((e) => e.service && e.town.area === selectedArea), ...entries.filter((e) => !(e.service && e.town.area === selectedArea))]
      : entries;

    for (const entry of ordered) {
      if (wanted.size >= MAX_LABELS) break;
      if (!entry.service && zoom < MIN_ZOOM_BY_TIER[entry.place.t]) continue;
      if (!bounds.contains([entry.lat, entry.lng])) continue;

      const pt = map.latLngToContainerPoint([entry.lat, entry.lng]);
      const name = entry.service ? entry.town.name : entry.place.n;
      const w = name.length * (entry.service ? SERVICE_CHAR_PX : CHAR_PX[entry.place.t]) + (entry.service ? 34 : 14);
      const h = entry.service ? 34 : 18;
      const box = { x1: pt.x - w / 2, x2: pt.x + w / 2, y1: pt.y - h / 2, y2: pt.y + h / 2 };
      const overlaps = taken.some((b) => box.x1 < b.x2 && box.x2 > b.x1 && box.y1 < b.y2 && box.y2 > b.y1);
      let compact = false;
      const isSelected = entry.service && entry.town.area === selectedArea;
      if (overlaps && isSelected) {
        taken.push(box);
      } else if (overlaps) {
        // Service towns never vanish: a crowded one becomes a dot. Everything
        // else yields to labels already placed.
        if (!entry.service) continue;
        compact = true;
      } else {
        taken.push(box);
      }
      const liveKey = compact ? `${entry.key}#dot` : entry.key;
      wanted.add(liveKey);

      if (!live.has(liveKey)) {
        const marker = makeMarker(entry, compact).addTo(map);
        live.set(liveKey, marker);
      }
    }

    for (const [key, marker] of live) {
      if (!wanted.has(key)) {
        map.removeLayer(marker);
        live.delete(key);
      }
    }
  }

  // Lets CSS calm the area highlight down once zoomed in on a case.
  function tagZoom() {
    map.getContainer().dataset.zoom = map.getZoom() >= 14 ? 'high' : 'low';
  }

  map.on('zoomend moveend', refresh);
  map.on('zoomend', tagZoom);
  tagZoom();
  refresh();

  return {
    refresh,
    // Re-render the service badges so the selected area's towns glow.
    setSelectedArea(area) {
      selectedArea = area;
      for (const [key, marker] of live) {
        if (key.startsWith('s:')) {
          map.removeLayer(marker);
          live.delete(key);
        }
      }
      refresh();
    },
  };
}

// Ranked search over places + service towns for the map's search box.
// Matches English, Arabic, Hebrew and alternate spellings; prefix matches and
// service towns rank first.
export function searchPlaces(query, places, serviceTowns, limit = 8) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const results = [];

  for (const t of serviceTowns) {
    const hay = `${t.name} ${t.ar} ${t.osm}`.toLowerCase();
    const idx = hay.indexOf(q);
    if (idx >= 0) results.push({ name: t.name, ar: t.ar, lat: t.lat, lng: t.lng, area: t.area, score: idx === 0 ? 0 : 1 });
  }
  const serviceNames = new Set(serviceTowns.map((t) => t.osm));
  for (const p of places) {
    if (serviceNames.has(p.n)) continue;
    const name = p.n.toLowerCase();
    let score;
    if (name.startsWith(q)) score = 2;
    else if (name.includes(q)) score = 4;
    else if ((p.ar && p.ar.includes(query.trim())) || (p.s && p.s.toLowerCase().includes(q))) score = 5;
    else continue;
    results.push({ name: p.n, ar: p.ar, lat: p.lat, lng: p.lng, tier: p.t, score: score + p.t * 0.1 });
  }

  results.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name));
  return results.slice(0, limit);
}
