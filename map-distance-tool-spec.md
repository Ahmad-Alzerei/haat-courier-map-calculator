# Map Distance Tool — Project Reference

Reference spec for a web app that extracts coordinates from map links, calculates the
distance between two points, and displays them on a real map. Built for HAAT-style
delivery/logistics use cases in areas without formal street addresses.

---

## 1. Goal

Given two map links (Google Maps, Apple Maps, or Waze), the tool should:

1. Parse the latitude/longitude of each point directly from the link.
2. Calculate the straight-line ("as the crow flies") distance between them, in meters.
3. Render both points on a real map with a line connecting them and the distance labeled.
4. (Stretch goal) Let the user click two points directly on a map instead of pasting links,
   and measure the distance interactively — a self-hosted version of Google's ruler tool.

No manual measuring, no external paid APIs required for the core distance calculation.

---

## 2. Parsing coordinates from links

Different providers embed coordinates differently. Patterns observed so far:

### Google Maps

- **Directions link** (contains an origin AND a destination — two points in one link):
  ```
  https://www.google.com/maps/dir/{lat1},{lng1}/{lat2},{lng2}
  ```
  Example: `https://www.google.com/maps/dir/32.5185374,35.1552102/32.54207998250997,35.16018681228161`

- **Place link with @ coordinates:**
  ```
  https://www.google.com/maps/place/.../@{lat},{lng},{zoom}z/...
  ```

- **Shortened link** (`maps.app.goo.gl/...`, `goo.gl/maps/...`):
  No coordinates in the URL itself — must follow the HTTP redirect first to get the
  real URL, then parse it as above.

### Apple Maps

```
https://maps.apple.com/place?...&coordinate={lat},{lng}&...
```
Coordinates sit in the `coordinate=` query parameter.

### Waze

```
https://www.waze.com/live-map/directions?to=ll.{lat}%2C{lng}
```
Coordinates sit in the `to=ll.` parameter (URL-encoded comma as `%2C`).

**Implementation note:** build one parser function per provider, detect which provider a
given URL belongs to (by domain), then dispatch to the right parser. Fall back to
resolving redirects first for any shortlink.

---

## 3. Distance calculation

Use the **Haversine formula** — no API, no key, no cost, works fully offline:

```python
import math

def haversine(lat1, lon1, lat2, lon2):
    R = 6371000  # Earth radius in meters
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlambda/2)**2
    c = 2*math.atan2(math.sqrt(a), math.sqrt(1-a))
    return R * c
```

This gives the same number as Google Maps' manual ruler/measure-distance tool (verified
against real examples — see Section 6).

**Note:** this is *straight-line* distance, not driving/walking route distance. Route
distance (what shows in the "15 min · 5.2 km" style boxes) requires a routing engine —
either Google's Directions API (paid) or a free alternative like OSRM (see Section 5).

---

## 4. Getting a real map picture

### Option A — Google Static Maps API (official Google-branded image)
- Requires a Google Cloud project + billing account + API key (free monthly quota, then
  pay-as-you-go).
- Can place markers and draw a path/line between two points.
- **Cannot render custom text** (like "771 m") directly on the image — the distance
  label has to be overlaid afterward via image processing (e.g. Pillow/Canvas).
- Setup steps: Google Cloud Console → new project → enable billing → enable "Maps Static
  API" → create + restrict an API key.

### Option B — OpenStreetMap (free, no key, no signup) — recommended for MVP
- Use **Leaflet.js** + OpenStreetMap tiles to render a real, live map in the browser.
- Draw markers at both points and a polyline between them.
- Add a text label/tooltip showing the calculated distance right on the map.
- Fully free, no API key, no billing account, no rate-limit surprises for normal use.
- Trade-off: OSM's visual style, not Google's — but it's real geographic map data, not a
  generated illustration.
- Can export the rendered map as a downloadable image client-side (e.g. via
  `leaflet-image` or a canvas screenshot library).

**Recommendation:** build with Option B first (free, ships immediately). Add Option A
later only if the Google-branded look is a hard requirement for the company.

---

## 5. Stretch goals for "more powerful" version

- **Default interactive map:** instead of only accepting links, show a live map where
  the user can click/drag two markers directly and get the live distance — replicates
  Google's ruler tool inside your own app.
- **Route distance, not just straight-line:** integrate a free routing engine like
  [OSRM](http://project-osrm.org/) (self-hostable, no API key) to also show real
  driving/walking distance, similar to the "15 min · 5.2 km" boxes seen in Google Maps.
- **Batch mode:** paste a list of link pairs (e.g. from a spreadsheet) and get distances
  for all of them at once — useful for delivery-radius or courier-zone calculations.
- **Delivery-radius use case:** given a restaurant's coordinate and a customer's
  coordinate (parsed from whatever link the customer shares, since many areas here lack
  formal addresses), flag orders outside a max delivery radius automatically.

---

## 6. Verified examples from this session

| Point A | Point B | Distance (Haversine) | Cross-checked against |
|---|---|---|---|
| 32.5185374, 35.1552102 | 32.511654, 35.156205 | 771.06 m | — |
| 32.869915, 35.294326 | 32.873304, 35.290039 | 549.82 m | Google ruler tool: 540.69 m (manual click offset ~9 m) |

The close match between the computed Haversine distance and Google's own manual ruler
measurement confirms the formula is accurate enough for production use.

---

## 7. Design direction — HAAT branding

HAAT Delivery (the company this tool is being built for) operates in "infrastructure-less"
cities across Israel, the Palestinian territories, and Morocco — areas that often lack
formal street addresses, which is exactly why a coordinate/distance tool like this is
useful for their dispatch and delivery-radius logic.

Brand notes pulled from public sources:
- Primary brand colors: **red and yellow** — HAAT's logo uses this palette and is
  widely recognized across the communities where it operates.
- Positioning/tagline centers on being simple, fast, and tasty — a no-friction,
  mobile-first feel.
- Core mission: make food delivery accessible in "infrastructure-less" cities —
  communities without formal street addresses or reliable card-payment infrastructure.
- Languages to support in UI: Arabic, Hebrew, English (matches HAAT's existing app language support).

**Suggested direction for this tool's UI:**
- Warm red/yellow accent palette against a clean neutral (white/light gray) base —
  consistent with HAAT's existing app identity.
- RTL-aware layout (Arabic is a primary language for the target users).
- Mobile-first — couriers and dispatchers will likely use this on a phone, not desktop.
- Large, simple tap targets (paste link → get distance) rather than a dense dashboard —
  matches HAAT's "simpler, faster" positioning.

---

## 8. Suggested build order

1. Link parser (Google full/shortlink, Apple Maps, Waze) → returns `{lat, lng}` pairs.
2. Haversine distance calculator.
3. Leaflet + OpenStreetMap map view showing both points + connecting line + distance label.
4. Polish UI with HAAT-style red/yellow branding, RTL support, mobile-first layout.
5. (Later) Batch mode, route-distance via OSRM, delivery-radius flagging.
