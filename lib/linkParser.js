// Parses a map-provider URL (Google Maps, Apple Maps, Waze) into a single
// {lat, lng} point. Expects shortlinks to already be resolved to their
// long-form URL (see lib/shortlink.js) — this module does no network calls.
//
// A Google "directions" link (/maps/dir/{lat1},{lng1}/{lat2},{lng2}) embeds
// two coordinates, but the first is usually the sender's live GPS position at
// the moment they shared the link (an artifact of tapping "directions to
// here" in the Google Maps app), not a point anyone cares about later. Only
// the destination (second coordinate) is returned.

export class ParseError extends Error {}

export function parseMapLink(rawUrl) {
  const u = new URL(rawUrl);
  const host = u.hostname.replace(/^www\./, '').toLowerCase();

  if (host.includes('google.') || host === 'goo.gl' || host === 'maps.app.goo.gl') {
    return parseGoogle(u, rawUrl);
  }
  if (host.includes('apple.com')) {
    return parseApple(u);
  }
  if (host.includes('waze.com')) {
    return parseWaze(u);
  }

  throw new ParseError(`Unrecognized map link domain: "${host}". Supported: Google Maps, Apple Maps, Waze.`);
}

function parseGoogle(u, rawUrl) {
  // Directions link: /maps/dir/{lat1},{lng1}/{lat2},{lng2} — use the destination only.
  const dirMatch = u.pathname.match(/\/maps\/dir\/([^/]+)\/([^/]+)/);
  if (dirMatch) {
    const destination = parseLatLngPair(decodeURIComponent(dirMatch[2]));
    if (destination) return { provider: 'google', point: destination, kind: 'directions' };
  }

  // Precise pin location embedded in place links as !3d{lat}!4d{lng}.
  const pinMatch = rawUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (pinMatch) {
    return { provider: 'google', point: { lat: Number(pinMatch[1]), lng: Number(pinMatch[2]) } };
  }

  // Map-center coordinates: @{lat},{lng},{zoom}z
  const atMatch = rawUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) {
    return { provider: 'google', point: { lat: Number(atMatch[1]), lng: Number(atMatch[2]) } };
  }

  // ?q=lat,lng
  const q = u.searchParams.get('q');
  if (q) {
    const p = parseLatLngPair(q);
    if (p) return { provider: 'google', point: p };
  }

  throw new ParseError('Could not find coordinates in this Google Maps link.');
}

function parseApple(u) {
  const coord = u.searchParams.get('coordinate') || u.searchParams.get('ll');
  if (coord) {
    const p = parseLatLngPair(coord);
    if (p) return { provider: 'apple', point: p };
  }
  throw new ParseError('Could not find coordinates in this Apple Maps link.');
}

function parseWaze(u) {
  const to = u.searchParams.get('to'); // e.g. "ll.32.5185374,35.1552102"
  if (to && to.startsWith('ll.')) {
    const p = parseLatLngPair(to.slice(3));
    if (p) return { provider: 'waze', point: p };
  }
  const ll = u.searchParams.get('ll');
  if (ll) {
    const p = parseLatLngPair(ll);
    if (p) return { provider: 'waze', point: p };
  }
  throw new ParseError('Could not find coordinates in this Waze link.');
}

function parseLatLngPair(str) {
  const m = str.trim().match(/^(-?\d+\.?\d*),\s*(-?\d+\.?\d*)$/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}
