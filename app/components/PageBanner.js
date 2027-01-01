import Image from 'next/image';
import Link from 'next/link';
import ThemeToggle from './ThemeToggle';
import { ScooterIcon } from './icons';

const TAU = Math.PI * 2;
const BASE_TILE_WIDTH = 1440;
// The band is drawn 2880 units wide but rendered at the viewport width with
// preserveAspectRatio="none", so x is squashed hard (~0.5x on a laptop) while y
// is near 1:1. Amplitudes therefore have to be generous relative to periods, or
// the waves flatten into straight lines.
const BAND_HEIGHT = 46;
// Each line is a base sine plus a third-period harmonic, so no single crest
// repeats obviously — a plain sine at one frequency reads as mechanical.
const HARMONIC_DIVISOR = 3;
const HARMONIC_RATIO = 0.34;

function waveAt(x, { period, amplitude, phase }) {
  const harmonic = period / HARMONIC_DIVISOR;
  const a = (TAU * (x + phase)) / period;
  const b = (TAU * (x + phase)) / harmonic;
  const scale = amplitude / (1 + HARMONIC_RATIO);
  const value = scale * (Math.sin(a) + HARMONIC_RATIO * Math.sin(b));
  const slope =
    scale * ((TAU / period) * Math.cos(a) + HARMONIC_RATIO * (TAU / harmonic) * Math.cos(b));
  return { value, slope };
}

// Builds ONE base tile of a ripple line. The curve is sampled and joined with
// Hermite-derived cubic beziers (control points placed along the analytic
// slope), which tracks the real sum-of-sines shape with few segments.
// `period` must divide BASE_TILE_WIDTH so the tile's two ends match in both
// value *and* slope — that's what lets the two <use> copies tile invisibly and
// the -1440 scroll loop seamlessly.
function buildRipplePath({ period, amplitude, phase, y }) {
  const step = period / (HARMONIC_DIVISOR * 8);
  const steps = Math.round(BASE_TILE_WIDTH / step);
  const at = (x) => waveAt(x, { period, amplitude, phase });
  const fmt = (n) => Number(n.toFixed(2));

  let prev = at(0);
  let d = `M0,${fmt(y + prev.value)}`;
  for (let i = 0; i < steps; i += 1) {
    const x0 = i * step;
    const x1 = x0 + step;
    const next = at(x1);
    const c1 = `${fmt(x0 + step / 3)},${fmt(y + prev.value + (prev.slope * step) / 3)}`;
    const c2 = `${fmt(x1 - step / 3)},${fmt(y + next.value - (next.slope * step) / 3)}`;
    d += ` C${c1} ${c2} ${fmt(x1)},${fmt(y + next.value)}`;
    prev = next;
  }
  return d;
}

// Layered back-to-front. Alternating `reverse` makes neighbouring lines drift
// against each other, so the band reads as interfering water rather than a
// conveyor belt. Every `period` divides BASE_TILE_WIDTH — keep it that way.
// Twinkling sparkles scattered over the banner: [left %, top %, size px, delay s].
const SPARKLES = [
  [8, 22, 10, 0],
  [27, 64, 7, 1.3],
  [46, 18, 9, 0.6],
  [63, 58, 6, 2.1],
  [78, 26, 11, 1.7],
  [91, 60, 8, 0.9],
];

const RIPPLES = [
  { id: 'd', period: 720, amplitude: 8, y: 32, opacity: 0.3, width: 1.1, duration: 34, sway: 9, reverse: true, phase: 240 },
  { id: 'e', period: 240, amplitude: 3.5, y: 38, opacity: 0.24, width: 1, duration: 12, sway: 6.5, reverse: false, phase: 30 },
  { id: 'c', period: 288, amplitude: 4.5, y: 26, opacity: 0.45, width: 1.2, duration: 15, sway: 7.5, reverse: false, phase: 60 },
  { id: 'b', period: 360, amplitude: 5.5, y: 20, opacity: 0.62, width: 1.4, duration: 26, sway: 8.5, reverse: true, phase: 120, glow: true },
  { id: 'a', period: 480, amplitude: 7, y: 14, opacity: 0.9, width: 1.6, duration: 19, sway: 5.5, reverse: false, phase: 0, glow: true },
];

export default function PageBanner({ title, subtitle, variant = 'compact', backHref }) {
  return (
    <header className={`page-banner page-banner-${variant}`}>
      <div className="banner-blobs" aria-hidden="true">
        <span className="blob blob-yellow" />
        <span className="blob blob-red" />
        <span className="blob blob-mint" />
        <span className="blob blob-pink" />
        {SPARKLES.map(([left, top, size, delay]) => (
          <span
            key={`${left}-${top}`}
            className="sparkle"
            style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${delay}s` }}
          />
        ))}
      </div>

      <div className="banner-inner">
        <div className="banner-top-row">
          {backHref ? (
            <Link href={backHref} className="back-link">
              ← Home
            </Link>
          ) : (
            <span />
          )}
          <ThemeToggle />
        </div>
        <div className="brand">
          <span className="brand-mark">
            <Image src="/haat-logo.jpg" alt="" width={variant === 'hero' ? 64 : 44} height={variant === 'hero' ? 64 : 44} priority />
          </span>
          <div>
            {/* Words rise in one after another; aria-label keeps the heading
                readable as one phrase for screen readers. */}
            <h1 aria-label={title}>
              {title.split(' ').map((word, i) => (
                <span key={i} className="title-word" style={{ '--w': i }} aria-hidden="true">
                  {word}
                  {' '}
                </span>
              ))}
            </h1>
            {subtitle && <p className="subtitle">{subtitle}</p>}
          </div>
        </div>
      </div>

      {/* Animated ripple lines under the logo — thin strokes, never a big
          filled shape. Each path is one BASE_TILE_WIDTH tile drawn twice via
          <use>; since every period divides that width, the tile's ends match
          in value and slope, so scrolling by exactly one tile (in SVG user
          units, via CSS transform) loops seamlessly. Two nested groups per
          line: the outer sways vertically, the inner drifts horizontally. */}
      {/* A little delivery scooter rides along the waves. */}
      <div className="banner-scooter" aria-hidden="true">
        <span className="banner-scooter-rider">
          <ScooterIcon />
          <span className="scooter-puff" />
          <span className="scooter-puff scooter-puff-2" />
        </span>
      </div>

      <div className="banner-ripples" aria-hidden="true">
        <svg viewBox={`0 0 ${BASE_TILE_WIDTH * 2} ${BAND_HEIGHT}`} preserveAspectRatio="none">
          <defs>
            {/* Fixed in the line's own space and repeating every tile, so each
                wave brightens and dims along its length; layers drifting at
                different speeds make those bright patches slide past each
                other. First and last stop must match for `repeat` to be seamless. */}
            <linearGradient
              id="ripple-shimmer"
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2={BASE_TILE_WIDTH}
              y2="0"
              spreadMethod="repeat"
            >
              <stop offset="0%" stopColor="#fff" stopOpacity="0.45" />
              <stop offset="18%" stopColor="#fff" stopOpacity="1" />
              <stop offset="35%" stopColor="#fff" stopOpacity="0.6" />
              <stop offset="52%" stopColor="#fff" stopOpacity="0.95" />
              <stop offset="70%" stopColor="#fff" stopOpacity="0.5" />
              <stop offset="86%" stopColor="#fff" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#fff" stopOpacity="0.45" />
            </linearGradient>
            {RIPPLES.map((r) => (
              <path
                key={r.id}
                id={`ripple-path-${r.id}`}
                d={buildRipplePath({ period: r.period, amplitude: r.amplitude, phase: r.phase, y: r.y })}
              />
            ))}
          </defs>

          {RIPPLES.map((r) => (
            <g
              key={r.id}
              className="ripple-sway"
              style={{ animationDuration: `${r.sway}s`, animationDelay: `-${r.phase / 100}s` }}
            >
              <g
                className={r.reverse ? 'ripple-flow ripple-flow-reverse' : 'ripple-flow'}
                style={{ animationDuration: `${r.duration}s` }}
                fill="none"
                strokeLinecap="round"
              >
                {r.glow && (
                  <g stroke="#fff" strokeOpacity={r.opacity * 0.16} strokeWidth={r.width * 3.4}>
                    <use href={`#ripple-path-${r.id}`} />
                    <use href={`#ripple-path-${r.id}`} x={BASE_TILE_WIDTH} />
                  </g>
                )}
                <g stroke="url(#ripple-shimmer)" strokeOpacity={r.opacity} strokeWidth={r.width}>
                  <use href={`#ripple-path-${r.id}`} />
                  <use href={`#ripple-path-${r.id}`} x={BASE_TILE_WIDTH} />
                </g>
              </g>
            </g>
          ))}
        </svg>
      </div>
    </header>
  );
}
