# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm install     # install dependencies
npm run dev      # dev server at http://localhost:3000 (Turbopack)
npm run build     # production build
npm start          # run the production build
```

There is no test suite yet. `node --check <file>` can sanity-check a single JS file's
syntax when editing `lib/`.

Next.js writes an agent-rules block into this file's tail on `npm run dev` when the
installed Next.js version is newer than what an AI agent's training data likely covers —
read it if present; it points at `node_modules/next/dist/docs/` for the current APIs.

## What this project is

**HAAT Delivery Tools** — a small multi-tool app for HAAT Delivery, which operates in
"infrastructure-less" cities (areas across Israel, the Palestinian territories, and
Morocco lacking formal street addresses). UI is English-only for now. Created by Ahmad
Zerie. Three pages:

1. `/` — home chooser: two big cards linking to the two tools below.
2. `/distance-calculator` — get the straight-line distance between an "App Location"
   point and a "Real Location" point (each entered via a pasted map link — Google Maps,
   Apple Maps, Waze — or exact lat/lng typed in directly), then convert that distance
   into a **wrong-location delivery refund** in ₪ using a per-area rate picked from a
   dropdown. Distance uses the Haversine formula — no external routing API, no key,
   works offline. The point labels ("Location on the App" / "Real Location") reflect the
   tool's actual use case: a driver was sent to the app's pinned location but the
   customer's real location was elsewhere, and the ₪ gap between them is the refund.
3. `/restaurant-delay` — decide whether a courier is owed a refund because the restaurant
   was late preparing the order. Three times in (order ready / courier arrived / courier
   left) plus two checkboxes; out comes the delay in minutes and, when it qualifies, a
   ready-to-paste Arabic message for the ticket. See `lib/restaurantDelay.js` for the rule.
   The three times are plain **text** inputs, not `<input type="time">` — the user rejected
   the native picker ("i just want to paste the time not wasting time on searching on
   minutes and hours"), the same paste-one-value preference behind the single coordinate
   box (`lib/coords.js`). Don't reintroduce `type="time"`.

Two source files the user uploaded live at the repo root and were used to build features
(not referenced by the app at runtime): `haat.jpeg` (the logo, copied into
`public/haat-logo.jpg` and `app/icon.jpeg`) and `Wrong locationRefund Calculator - rates
.pdf` (the per-area refund rate sheet, transcribed into `lib/refundRates.js`).

Full spec, including exact URL patterns per provider and verified distance examples used
as test fixtures, lives in `map-distance-tool-spec.md` — note that the current parser
behavior (below) deliberately diverges from the spec's original directions-link handling,
and the spec predates the refund-calculator feature and English-only UI decision.

## Architecture

Next.js App Router. **Why there's a server route at all:** shortened Google Maps links
(`maps.app.goo.gl/...`, `goo.gl/maps/...`) carry no coordinates in the URL — they only
appear after following the HTTP redirect, and browsers can't read the final URL of a
cross-origin redirect. `app/api/parse/route.js` is a Route Handler exposing
`GET /api/parse?url=<link>` that resolves the redirect server-side (`lib/shortlink.js`,
via Node's global `fetch`) when needed, then parses coordinates (`lib/linkParser.js`) and
returns `{ provider, point, kind, resolvedUrl }`.

- `lib/linkParser.js` — pure, synchronous per-provider parsing (Google/Apple/Waze), no
  network calls. Always returns **one** `{lat, lng}` point per link, never two. A Google
  "directions" link (`/maps/dir/{lat1},{lng1}/{lat2},{lng2}`) returns only the
  *destination* (second coordinate) with `kind: 'directions'` — the first coordinate is
  usually the sender's live GPS position at the moment they tapped "directions to here"
  in the Google Maps app, not a point worth keeping. Other Google link shapes tried in
  order: `!3d{lat}!4d{lng}` (precise pin, from "share place" long URLs), `@{lat},{lng},{zoom}z`
  (map-center), then `?q=lat,lng`. Throws `ParseError` (→ HTTP 422) when nothing matches,
  distinguished from network/unexpected failures (→ HTTP 502) in the route handler.
- `lib/shortlink.js` — detects `goo.gl`/`maps.app.goo.gl`/`app.goo.gl` hosts and resolves
  them via `fetch(url, { redirect: 'follow' })`.
- `lib/haversine.js` — straight-line distance in meters; verified against the spec's
  worked examples (771.06 m and 549.82 m) and imported directly by the client component
  (no round trip needed once both points are resolved).
- `lib/coords.js` — `parseCoordPair` / `isValidCoordPair` / `formatCoordPair` for the
  manual-entry input, which is **one** paste-a-pair textbox ("32.869915, 35.294326"), not
  separate lat and lng number fields — the user asked for this explicitly so a copied pair
  goes in with one paste. The parser tolerates a comma, semicolon, or plain-space
  separator plus surrounding brackets and stray `°`, since pasted text arrives messy; it
  rejects anything that isn't exactly two numbers. `formatCoordPair` is the canonical
  `"lat, lng"` text written back into the box by map clicks/drags.
- `lib/refundRates.js` — the per-area meters-per-₪1 rate table transcribed from the
  uploaded rates PDF, plus `calculateRefundIls(distanceMeters, area)` (= distance ÷ rate).
  A *lower* meters-per-₪1 number means a higher payout per meter off-target.
- `lib/i18n.js` — flat `TRANSLATIONS` dict per language (`en`/`ar`/`he`), each with a
  `dir` field, consumed via `getTranslations(lang)`. Only `en` is wired up in the UI right
  now (`Calculator.js` calls `getTranslations('en')` once, module-level, no language
  switcher) — the `ar`/`he` entries are kept up to date and complete so a language
  switcher can be reintroduced later without re-translating; the user explicitly asked to
  drop it from the UI ("make the language just in english") after RTL layout mirroring
  had already been verified to work correctly, so treat this as "shelved," not "removed."
- `app/components/PageBanner.js` — the animated hero/compact banner every page uses
  (gradient shift, floating decorative blobs, bobbing logo, a wavy SVG "drip" bottom
  edge, optional `backHref` back-link). This is the "ice cream vibe" the user asked for —
  keep new pages consistent by reusing this rather than hand-rolling another header.
- `app/components/icons.js` — shared inline SVG icon components (`PinIcon`, `RouteIcon`,
  `ClockIcon`, `ScooterIcon`, `ArrowIcon`, `SunIcon`, `MoonIcon`). Prefer adding to this
  file over hand-writing a one-off `<svg>` inline in a page/component.
- `app/components/Calculator.js` (`'use client'`) — all interactive state and the Leaflet
  map for the distance/refund tool, rendered by `app/distance-calculator/page.js`. Each
  point (A/B) is independent, symmetric state: `{ mode: 'link'|'manual', link, coords,
  resolved, status, error }` — `coords` is the raw text of the single paste-a-pair box.
  `mode` toggles which input is shown; `resolved` is the canonical `{lat,lng}` for that
  side once known, set either by resolving a link through `/api/parse`, by parsing
  `coords` (`lib/coords.js`), or by clicking/dragging on the map (which also switches that
  side into `manual` mode and rewrites `coords` — map interaction and manual entry share
  the same state slot). Leaflet itself is loaded via a dynamic `import('leaflet')` inside
  a `useEffect` (never at module top level) so it never touches `window` during SSR; the
  map/markers/polyline are managed imperatively through refs (`leafletMapRef`,
  `markersRef`, `polylineRef`), not `react-leaflet`. Pins are letter-badged teardrops
  (`pinHtml()` → `.gm-pin` in `globals.css`, anchored at the tip, 34×44) that drop in with
  a bounce and emit a pulsing ring; the A→B polyline carries `className: 'route-line'`,
  whose CSS `stroke-dashoffset` animation makes the dashes march from the app location
  towards the real one. The midpoint driver badge (`DRIVER_ICON_SVG`, a plain SVG
  *string*, since divIcon html is raw markup) is wrapped in `.driver-marker-wrap`: Leaflet
  owns that wrapper's `transform` for positioning, so the centring translate and the
  entrance animation live on the inner `.driver-marker`. The refund amount and the
  selected `area` are separate state — `refundIls` is a `useMemo` derived from
  `distanceMeters` and `area`, so it updates live with no extra button.
- On desktop (`min-width: 1024px`, see `.calculator-layout` in `globals.css`) the
  controls and map switch from stacked to a 400px-sidebar + sticky-map two-column layout;
  below that they stay stacked. This is the "laptop" half of "responsive on mobile and
  laptop" — don't remove the grid without re-checking narrow viewports still stack.
- **Basemaps.** Street (OpenFreeMap `liberty`) and Clean (`positron`, or `dark` in dark
  mode) are **vector** maps from OpenFreeMap: free, no key, commercial use allowed, built
  from OpenStreetMap. Satellite is Esri `World_Imagery`.
  - **Why vector OSM:** the user saw "lines not in the roads". The route comes from
    OSRM, which uses OSM data. Esri's street tiles use different road data, so OSM-only
    roads looked like the route was crossing fields. Basemap and router must share OSM
    data. Don't put a non-OSM street basemap back as the default.
  - The vector maps render through MapLibre inside Leaflet
    (`@maplibre/maplibre-gl-leaflet` → `L.maplibreGL`). `maplibre-gl` is pinned to
    6.14.0.
  - MapLibre looks for its worker file next to its own module, and the bundler moves
    that. So `public/maplibre-gl-worker.mjs` is a copy that the `postinstall` script
    refreshes, and the code calls `setWorkerUrl('/maplibre-gl-worker.mjs')`. Without
    that, the map is blank ("Worker failed to load").
  - `tuneVectorStyle` forces road, POI and water labels to English
    (`name:en` → `name:latin`) and hides the style's own place labels, since
    `mapPlaces.js` draws ours. It re-runs on every `style.load`.
  - Dark mode keeps Liberty on Street and CSS-filters only that basemap
    (`#map.basemap-street` → `.leaflet-tile-pane`). OpenFreeMap's `dark` style was too
    faint to read streets on, so it is used only for Clean. `basemap-<key>` classes on
    `#map` track the active base layer.
  - **No WebGL2** (`supportsWebGL2()`) falls back to OSM's own raster tiles plus
    satellite. Without the fallback, the whole map crashed on such devices.
  - Basemap history: OSM raster (local-script labels), Esri Light Gray ("boring"), Esri
    Topo, Esri Street ("Google-like"), then OpenFreeMap. CARTO tiles do answer without a
    key, but CARTO's terms need a license for commercial use.
  - Real Google tiles need a Maps JavaScript API key: tried on 2026-11-03 and shelved
    because the user had no key. Never scrape `mt*.google.com` tiles.
- **Road routing** (`lib/routing.js`, added 2026-11-03 at the user's request: "some
  closed road or there is no roads … print the line in air and give me the shortest
  way in the road"). The browser calls the public OSRM demo server directly (CORS-open,
  no key, fair-use about 1 request/second, OpenStreetMap data, **no live closures**).
  - It asks for `alternatives=3` and **re-sorts by distance**, since OSRM returns
    fastest-first and the user wants the shortest. Alternatives give the "road closed"
    escape hatch: grey lines that can be clicked on the map, plus `.road-option` chips.
  - Waypoint snap distance ≥ `OFF_ROAD_METERS` draws a dotted connector and shows a
    "N m from the nearest road" warning. `NoRoute` → `road.status 'none'`, and the
    straight line still shows.
  - The fetch is debounced 350 ms and aborted when the points change. Results carry
    `key: pairKey(a, b)`, so a route for the previous points is never drawn.
  - **The refund uses the straight-line distance**, except for the 500 m rule's "no
    direct way" choice (see Key decisions). Otherwise road distance and its "Road price"
    chip are extra info.
  - The selected route is drawn Google-style (blue `#4285f4` on a `#1a56c4` casing).
    Both lines get `pathLength=1` from JS, so the CSS `road-draw` animation draws them
    in from A to B. "Air" and "Road" pills (`pillHtml`) label the two lines; the Road
    pill sits at the route vertex furthest from the air line's midpoint.
  - The **delivery motorbike** (`RIDER_SVG`) is the user's favourite detail ("i love the
    little motorcycle"), but it lives **only on the page**: it rides the mini A→B road in
    the result card's `RoadSection`. It used to ride the route on the map too, and the
    user asked for it to be taken off the map ("remove the driver animation from the
    map … i want it in the same page"). The no-road scooter badge on the map went with it.
    Don't put either back on the map.
  - **Dragging the route** (Google-Maps-style), as the user asked: "change it manually by
    drag the line to change it in the roads".
    - A fat invisible `.road-grab` polyline sits over the blue line. On hover, a ghost
      dot follows the cursor. Pressing and dragging adds a stop and disables map
      dragging.
    - It **re-routes live while you drag** (user: "make the interactivity to be more
      real"). `startLiveRouting` throttles OSRM to one request per `LIVE_ROUTE_MS`
      (450 ms) and aborts stale ones. It draws the real road route as `.road-live`,
      dims the old route (`.road-dimmed`) and shows the live distance and time under
      the handle (`.via-live-label`). The dashed straight preview legs show only until
      the first live result.
    - On release, `commitStops` stores the last live result directly, so the line
      doesn't blink. The fetch effect skips refetching a route that is already in
      `roadRef`, unless it's a retry.
    - Dragging an existing stop re-routes live the same way.
    - A plain click or tap adds a stop handle in place, which is how touch users get in.
      Stop handles can be dragged to move them and clicked to remove them.
    - Stops live in `viaState` tagged with the A/B `pair`, so moving A or B drops them.
      `insertVia` orders them by where they sit along the current route.
    - OSRM gives no alternatives once there are stops.
    - While a new route loads, the previous one stays drawn dimmed (`road.stale`,
      `.road-pending`) instead of blinking out.
    - The map only re-fits for a new A/B pair (`lastFitPairRef`), never after a drag or
      an alternative pick. `.road-draw-in` plays only for a route not drawn before.
    - Pick mode wins over route editing: clicking the route while placing a pin places
      the pin.
- **Google-Maps-style map interactions** (added 2026-11-04 at the user's request):
  - **Right-click** (long-press on touch) opens `.map-ctx` with two items: the
    coordinates (click copies `formatCoordPair` text and shows a `.map-toast`), and
    "Measure distance" (it reads "Clear measurement" while measuring).
  - **Measure distance** is separate from the A/B case and the refund. Its `measure`
    state is drawn in `measureGroupRef`: a black line, white dots and a running
    label. Clicking the map adds a dot, dragging moves one, clicking a dot removes
    it, and clicking the line inserts one. The bottom `.measure-card` shows the
    total in metric and imperial. While measuring, `#map.measuring` turns off
    pointer events on place labels, the route grab line and via handles.
  - **Double-click** drops A, then B. With both set, it starts a new case (new A,
    B cleared). `doubleClickZoom` is off for this. `quietFrameRef` stops the map
    re-framing on a double-click or a release.
  - **Release** (×) button per point (`releasePoint`) clears that point.
  - The distance page widens its container (`.container:has(> .calculator-layout)`)
    and the map is taller. A `ResizeObserver` calls `invalidateSize`.
- **Place labels + delivery areas** (user: "the cities in drop list to be clear in the
  map and all the cities around them also the villages").
  - `public/places.json` holds about 2.9k OSM `place=city|town|village|hamlet` points for
    Israel/Palestine. It was built once from Overpass (nodes plus way/relation centres,
    deduped), with fields `n` (English, falling back to Arabic), `ar`, `s` (other
    spellings, Hebrew included, for search), `t` (tier 0–3), `lat`, `lng`. It's fetched
    at runtime, not bundled.
  - `lib/serviceAreas.js` maps every `REFUND_RATES` area to its member towns. `osm` is
    the town's spelling in places.json, so its plain label is suppressed rather than
    doubled. Several OSM spellings differ from the dropdown (Kfar Kara, Ibilin,
    Kalanswa, Taibe, Shefaram), so match on `osm`, not `name`.
  - `app/components/mapPlaces.js` renders labels in their own pane, thinned by zoom
    (cities ≥7, towns ≥9, villages ≥11, hamlets ≥13) with greedy screen-space collision.
    Service towns never disappear: a crowded one becomes a red dot (`place-service-dot`).
    In dark mode and satellite view, plain labels flip to light text.
  - **Selecting an area only lights up its town names.** Its badges turn into the red
    `.place-service.active` style, always show in full (never squeezed into a dot) and
    sit on top. Nothing else changes: no circles, no outlines, no dimming. The whole map
    stays bright. Both richer highlights were tried and rejected: glowing circles ("i
    dont want tie circles") and real municipal outlines with the rest of the map dimmed
    ("i dont the high light just the name of the cities i want the map to be in light
    not just the selected area"). Don't reintroduce either. The map flies to the area's
    towns if no case is loaded. Clicking a service town picks
    its area. Clicking any label opens a place card with "Set as App / Real location".
  - The map search box ranks service towns first and searches English, Arabic and
    Hebrew names.
  - The map also has a full-screen toggle (Esc exits, `invalidateSize` afterwards) and a
    "zoom to the case" button, and it opens on the service towns' bounds, not the whole
    country.
- **Light/dark theme**: `app/components/ThemeToggle.js` (`'use client'`) toggles
  `data-theme="light"|"dark"` on `<html>` and persists it to `localStorage`
  (`haat-theme`). `app/layout.js` runs a `next/script` `beforeInteractive` init script
  (`THEME_INIT_SCRIPT`) that applies the stored value — or `prefers-color-scheme` if
  nothing's stored — *before* React hydrates, so there's no flash of the wrong theme;
  `<html suppressHydrationWarning>` is required alongside it, since that script
  deliberately makes the server- and client-rendered `<html>` attributes differ (this is
  the standard, expected tradeoff for this technique — don't "fix" the mismatch by
  removing `suppressHydrationWarning`).
- **Color system**: every colorful surface is a CSS custom property on `:root` (light)
  overridden under `:root[data-theme='dark']` in `globals.css` — never a literal hex in a
  component or a one-off rule. This isn't just `--bg`/`--card-bg`/`--text` swapping; dark
  mode has its **own gradient set** so it reads as a deliberately-designed dark purple
  theme, not the light theme with the lights turned off:
  - `--banner-gradient` — the animated `PageBanner` background. Light: red → orange →
    yellow → red. Dark: violet → fuchsia → gold → violet (`#6d28d9, #c026d3, #f5a623`).
    A muted/brownish magenta was tried first for the dark version and rejected — next to
    gold it blended into dull orange, defeating the point; the anchor colors need to be
    *vivid* for the purple identity to actually read against gold.
  - `--accent-distance-1/2` and `--accent-delay-1/2` — the two-stop gradients behind each
    tool's icon, its card's top accent bar, and (for distance) `.result-value` /
    `.choice-cta` text and the map's driver badge. Light stays brand red/yellow-amber;
    dark shifts to pink→violet (distance) and gold→burnt-orange (delay).
  - `--btn-gradient-2` — the second stop of `.calculate-btn` (first stop is always
    `--haat-red`). Light: `--haat-red-dark`. Dark: violet (`#6d28d9`) — ties the primary
    CTA into the dark palette instead of leaving it a flat red-on-red gradient.
  - When adding a new colorful element, extend one of these variable pairs (or add a new
    themed pair) rather than reaching for a literal color. Two spots
    (`.mode-tab.active` background, `.driver-distance` background) originally hardcoded
    `var(--text)` as a *background*, which broke in dark mode once `--text` flipped from
    near-black to near-white — they're now `var(--haat-red)` and the theme-stable
    `var(--pill-bg)` respectively. `--haat-red` itself, and the focus-ring/hover uses of
    it (inputs, `.pin-btn`, `.mode-tab`), deliberately stay constant across themes as the
    fixed brand-identity color — only the big gradient surfaces above are theme-aware.
- The ripple lines under the logo (`.banner-ripples` in `PageBanner.js`) are **thin
  stroked wave lines**, not a filled shape — a bold single filled "drip" wave was tried
  first and the user called it ugly. Five lines are layered back-to-front, and the whole
  thing is generated, never hand-authored SVG path data:
  - Each line is a **sum of two sines** (base `period` plus a `period/3` harmonic at
    `HARMONIC_RATIO`), so no crest visibly repeats — a single-frequency sine reads as
    mechanical. `buildRipplePath()` samples that function and joins the samples with
    Hermite-derived cubic beziers (control points placed along the *analytic* slope), so
    the curve is smooth with few segments.
  - Every `period` must evenly divide `BASE_TILE_WIDTH` (1440). That makes one tile's two
    ends match in both value **and** slope, which is what lets each path be drawn once in
    `<defs>` and repeated with two `<use>` copies, and lets the `-1440px` scroll loop
    seamlessly. `1440px` there means 1440 SVG *user units*, not real CSS pixels — that's
    how CSS transforms on SVG geometry elements work. Break the divisor rule and the loop
    visibly jumps.
  - Three motions compose: an outer `<g>` sways vertically (`ripple-sway`), an inner `<g>`
    drifts horizontally (`ripple-flow`), and alternating lines set `reverse` so neighbours
    drift *against* each other — that counter-drift is what makes the band read as
    interfering water rather than a conveyor belt.
  - Strokes are painted with the `#ripple-shimmer` gradient rather than flat white:
    `gradientUnits="userSpaceOnUse"` + `spreadMethod="repeat"` over exactly one tile, so
    each wave brightens and dims along its length and the bright patches slide past each
    other as layers drift at different speeds. Its first and last stop must stay equal or
    `repeat` seams. The two front lines also get a `glow` pass — the same path stroked
    much thicker at very low opacity underneath.
  - The band renders with `preserveAspectRatio="none"`, so x is squashed to roughly half
    on a laptop while y stays near 1:1. Amplitudes have to be generous relative to periods
    or the waves flatten to near-straight lines; an earlier pass with amplitudes around 3
    looked flat for exactly this reason. Verify a change by rendering, not by reading the
    numbers.

- **Motion layer** (user asked for "a lot of animation in the page", 2026-11-03). It's
  layered on top of the layout, not woven into it:
  - `app/components/MotionLayer.js` (mounted once in `layout.js`) uses document-level
    delegated pointer listeners. Cards (`.card`, `.choice-card`, `.result-card`) get
    `--mx/--my` for a cursor spotlight (`::after`), `.choice-card` gets `--rx/--ry` for a
    3D tilt, and buttons/cards listed in `RIPPLE_SELECTOR` get a `.click-ripple` span.
    New clickable things join the ripple by being added to that selector, and need
    `position: relative; overflow: hidden`.
  - `layout.js` renders `.ambient`, which holds the drifting background orbs and dot grid.
    Their colors are themed tokens (`--orb-*`, `--grid-dot`, `--spotlight`, `--ripple`).
  - `ThemeToggle` switches theme inside `document.startViewTransition` with a circular
    clip-path reveal from the button. It falls back to an instant switch when the API
    isn't supported or reduced motion is on.
  - `PageBanner` splits the title into `.title-word` spans (staggered rise) and adds
    `.sparkle`s and a scooter riding the ripple band (`.banner-scooter`).
  - `useCountUp` (`app/components/useCountUp.js`) is shared by the delay dials and the
    distance/refund figures (`decimals: 2`). The distance tool fires a `Confetti` burst,
    re-keyed on `area|distance`, whenever a refund is shown.
  - Page-entrance animations use `animation-fill-mode: backwards`, **never `both`**. A
    held final keyframe pins `transform` and silently kills the hover lift/tilt on the
    same element.
  - Everything is listed in the big `prefers-reduced-motion` block at the end of
    `globals.css`. Add new animations to it.

## Key decisions worth preserving

- The **refund** distance is straight-line (Haversine) by default. The UI says so
  (`straightLineNote`). Don't silently swap the refund basis. The one exception is the
  **500 m rule** (`MIN_REFUND_METERS` in `lib/refundRates.js`, added 2026-11-05 at the
  user's request):
  - A straight line of **≤ 500 m** pays no refund by default. The result card then
    shows two choices (`.short-choices`): "No refund for the courier" (the default)
    and "No direct way — real road over 500 m".
  - The second choice is enabled only when the selected OSRM road route is over 500 m.
    Picking it pays the **full road distance** ÷ the area rate. The choice is tied to
    the A/B `pair`, so it resets for a new case.
  - Over 500 m, the refund is the straight-line price, as before.
  - In every case, `RoadSection` shows a "Road price ₪X" chip (road distance ÷ rate).
- A directions link's origin point is discarded (see `lib/linkParser.js` above) — this
  is a deliberate behavior change from the original spec (which described extracting
  *both* points from one directions link) made because real users share directions links
  where the first point is transient current-location noise, not a point of interest.
- Branding: HAAT red/yellow accents (`--haat-red` / `--haat-yellow` in
  `app/globals.css`) on a warm neutral base, mobile-first, large tap targets. The header
  logo (`app/icon.jpeg`, `public/haat-logo.jpg`) is the user's actual uploaded brand
  asset — don't regenerate or redraw it as an SVG/icon-font substitute.
- Refund amounts use `--money-green` (deliberately distinct from `--haat-red`, used for
  distance) so the two stats in the result card stay visually separable at a glance.
- Point A/B are labeled "Location on the App" / "Real Location", not generic "Point
  A/B" — this names the actual scenario (a driver was sent to where the app said the
  customer was; the refund is for the gap to where they actually are). Keep this framing
  if the distance-calculator UI copy changes.
- Design direction is explicitly "ice cream vibe": animated gradient banners, floating
  pastel blob decorations (`--mint`, `--pink`, layered with the core HAAT red/yellow),
  bouncy hover/press transforms on cards and buttons, a wavy banner bottom edge. This is
  concentrated in `PageBanner` and the choice/result/placeholder cards — keep the rest of
  the UI (form inputs, data displays) legible and restrained rather than applying the
  same treatment everywhere.
- **The restaurant-delay rule** (`lib/restaurantDelay.js`), dictated by the user — treat
  these as fixed business rules, not tunable defaults:
  - There are **two different amounts over two different spans**, and conflating them is
    the easy mistake here:
    - **charge**, billed to the restaurant = `leftTime − readyTime`
    - **refund**, paid to the courier = `leftTime − max(readyTime, arrivedTime)`
    Both clocks start at the ready time. A courier who shows up early is not paid for
    showing up early — only for the stretch the food was actually overdue. The user
    dictated this with a worked case: ready 20:00, arrived 19:57, left 20:13 refunds
    **13, not 16**, "coz he got refund just if there is an 13 min delay from the ready
    time even if the courier get early to the restaurant". The two amounts therefore
    diverge only when the courier arrives *after* the food was due, which shortens the
    refund while the charge still runs from the ready time.
  - `DELAY_THRESHOLD_MINUTES` is 13, inclusive: 13 qualifies, 12 doesn't. The two amounts
    are judged **independently**, and one can be owed without the other:
    - **charge**: the restaurant's own span reaching 13 is the entire test. The checkboxes
      and the courier's wait don't enter into it — the lateness is the restaurant's doing
      whether or not a courier stood there for it. The user asked for exactly this: "if
      the restaurant really make a delay 13 and above the restaurant in this case should
      also be charged even if the courier does not waited 13 min."
    - **refund**: needs its own span (`left − max(ready, arrived)`) ≥ 13 and both
      checkboxes ticked. A short restaurant delay blocks it automatically, since that
      span can never exceed the restaurant's own.
    So "restaurant ran long, courier turned up near the end" bills the restaurant and pays
    the courier nothing. An earlier version gated *both* amounts on both spans plus the
    checkboxes ("no charge and no refund, never one without the other") — that's gone;
    don't reinstate it.
  - The refund anchor has flip-flopped once, so note the current state: it is
    `max(readyTime, arrivedTime)`. A middle version paid the courier from their arrival
    time, so the early-arrival stretch counted (making the 19:29/19:28/20:08 example
    refund 40 while charging 39); the user rejected that on 2026-09-11 and the early
    stretch is unpaid again, so that same example now charges **and** refunds 39. Because
    the refund span can never exceed the charge span, `refundMinutes <= chargeMinutes`
    always holds — if you see a refund larger than its charge, the anchor has regressed.
  - The two checkboxes: the courier changed their status to "waiting in restaurant", *and*
    they stayed the whole time. They gate the refund only. When either amount is blocked
    the UI names why (`chargeBlockedReason` / `refundBlockedReason`) rather than just
    saying "no refund".
  - **Two ready-to-paste Arabic messages** (`buildChargeMessage` /
    `buildRefundMessage`). Their wording came from the user on 2026-11-04 and was
    lightly polished. They replaced the old one-line `تاخير في تحضير الطلبية (N)`.
    - The **blank holds the ₪ amount**: ₪1 per minute (`ILS_PER_MINUTE`). The
      charge is `chargeIls` = the restaurant's delay, and the refund is `refundIls`
      = the courier's paid wait.
    - **"13 دقيقة" stays fixed** in both texts (it is `DELAY_THRESHOLD_MINUTES`).
      It never shows the actual delay. The user was explicit: "keep the 13 minute
      dont change it".
    - Nothing is typed in by hand. A manual ₪ input box was tried and rejected
      ("i dont want to add any thing manually").
    - The charge message shows whenever the charge qualifies. The refund message
      shows only when the refund qualifies. Don't reword either without asking.
  - The ₪1/minute rate is the only payout rule. Don't derive anything else from
    `lib/refundRates.js`.
  - All three inputs are bare clock times with no date, so the module resolves arrival to
    the reading nearest the ready time and anchors departure to arrival. That's what keeps
    a shift crossing midnight from coming out negative, and keeps "left before the food
    was even due" at 0 rather than 23 hours. There are worked cases for both in the commit
    that added the file — re-check them if you touch the wrap-around logic.
- **Delay-page interactions** (user: "make it more interactive add a lot of animation",
  2026-11-04):
  - `DelayTimeline` shows ready / arrived / left on one track, with a red tick
    at ready+13 and the scooter riding from arrival to departure.
  - The ₪ amounts count up (`Amount`).
  - Message words drift in, and the ₪ word (the one after "بقيمة") is
    highlighted.
  - Copying swaps the icon for a tick and fires sparks (`.copy-burst` sits in
    `.copy-btn-wrap`, because the button clips its ripple).
  - Time fields get a corner tick when valid and shake when invalid.
  - A dial pings when it qualifies, and a shared `Confetti`
    (`app/components/Confetti.js`) fires on a new result.
- `app/components/DelayCalculator.js` (`'use client'`) — the whole tool. It recomputes
  live in a `useMemo` with no Calculate button (unlike the distance tool, which needs one
  because it hits `/api/parse`); everything here is local arithmetic, so a button would
  only add a step. There are **two** dials, one per amount (amber = charge, green =
  refund), each showing its own span and going grey when its own span is under 13 — the
  red tick at 13 minutes makes "did this one qualify" readable at a glance. Each dial is
  one SVG revolution per 60 minutes, drawn with a `stroke-dasharray`/`stroke-dashoffset`
  sweep and a knob riding the ring; the knob replaced a centre-anchored clock hand, which
  ran straight through the big minute figure. Two gotchas, both already hit once: the
  gradient needs a **per-dial id** or the second dial silently paints with the first
  one's stops, and `.dial-sweep` must not set `stroke` in CSS, because a CSS stroke
  overrides the presentation attribute each dial uses to name its own gradient.
  `parseTimeToMinutes` is deliberately forgiving about what gets pasted in — `:`, `.` or
  `-` separators, optional seconds, and bare digits (`1929`, `929`), the last of which is
  what makes a numeric phone keypad usable without a colon key. `normalizeTimeText` tidies
  the field to `HH:MM` on **blur** only; reformatting mid-keystroke fights the typist.
  Watch the grid columns here: both `.delay-layout` and `.delay-times` need
  `minmax(0, 1fr)` rather than a bare `1fr`, because a text input contributes a
  ~20-character min-width floor that a bare `fr` refuses to shrink past — that shipped a
  111px horizontal overflow the moment these became text fields.
- Not yet built (spec's stretch goals): batch mode (many link pairs at once),
  delivery-radius flagging.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
