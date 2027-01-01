// Road routing via the public OSRM demo server (OpenStreetMap road data) —
// free, no API key, CORS-enabled, so the browser calls it directly.
//
// Limits worth knowing:
//  - The demo server is fair-use (roughly 1 request/second, no SLA). Fine for
//    a support tool clicking one case at a time; self-host OSRM if traffic grows.
//  - OSM data has no live traffic or temporary closures. That's why we ask for
//    alternatives: when the shortest road is closed, the agent picks another.
//  - Points that aren't on a road get snapped to the nearest road; each
//    waypoint's `offset` (metres) says how far that snap was. `snapped` has
//    one entry per input point: A, then any vias, then B.
//
// This is *extra* information next to the straight-line distance. The refund
// is still calculated from the straight line (see CLAUDE.md).

const OSRM_URL = 'https://router.project-osrm.org/route/v1/driving';
const MAX_ALTERNATIVES = 3;

export class RoutingError extends Error {
  constructor(code) {
    super(code);
    this.code = code; // 'no-route' | 'busy' | 'error'
  }
}

// `vias` are the points the user dragged the route through, in order. OSRM
// only offers alternatives for a plain A→B request, so with vias there is
// exactly one route.
export async function fetchRoadRoutes(a, b, { signal, vias = [] } = {}) {
  const coords = [a, ...vias, b].map((p) => `${p.lng},${p.lat}`).join(';');
  const alternatives = vias.length ? 'false' : MAX_ALTERNATIVES;
  const url = `${OSRM_URL}/${coords}?overview=full&geometries=geojson&alternatives=${alternatives}`;

  const res = await fetch(url, { signal });
  if (res.status === 429) throw new RoutingError('busy');

  let data;
  try {
    data = await res.json();
  } catch {
    throw new RoutingError('error');
  }

  if (data.code === 'NoRoute' || data.code === 'NoSegment') throw new RoutingError('no-route');
  if (!res.ok || data.code !== 'Ok' || !data.routes?.length) throw new RoutingError('error');

  return {
    routes: data.routes.map((r) => ({
      distance: r.distance,
      duration: r.duration,
      path: r.geometry.coordinates.map(([lng, lat]) => ({ lat, lng })),
    })),
    snapped: data.waypoints.map((w) => ({
      lat: w.location[1],
      lng: w.location[0],
      offset: w.distance,
    })),
  };
}

export function formatDriveTime(seconds) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
