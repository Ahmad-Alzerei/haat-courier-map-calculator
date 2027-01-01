// Parsing for the manual "paste a coordinate pair" input — the shape people
// get from Google Maps' "copy coordinates" and from chat messages:
// "32.869915, 35.294326". Also tolerates a space/semicolon separator,
// surrounding brackets, and stray degree signs, since pasted text rarely
// arrives clean.

const NUMBER_RE = /^[+-]?\d+(?:\.\d+)?$/;

/**
 * @param {string} text
 * @returns {{lat: number, lng: number} | null} null when the text isn't two numbers.
 */
export function parseCoordPair(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.trim().replace(/[()[\]°]/g, ' ');
  const parts = cleaned.split(/\s*[,;]\s*|\s+/).filter(Boolean);
  if (parts.length !== 2) return null;
  if (!parts.every((part) => NUMBER_RE.test(part))) return null;
  const [lat, lng] = parts.map(Number);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}

/** Latitude -90..90, longitude -180..180. */
export function isValidCoordPair(point) {
  if (!point) return false;
  const { lat, lng } = point;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/** The canonical text form written back into the input (map clicks, drags). */
export function formatCoordPair({ lat, lng }) {
  return `${lat}, ${lng}`;
}
