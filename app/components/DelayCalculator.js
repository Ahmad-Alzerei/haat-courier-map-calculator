'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  DELAY_THRESHOLD_MINUTES,
  calculateRestaurantDelay,
  formatDuration,
  formatMinutesOfDay,
  normalizeTimeText,
  parseTimeToMinutes,
} from '../../lib/restaurantDelay';
import Confetti from './Confetti';
import { ClockIcon, ScooterIcon } from './icons';
import { useCountUp } from './useCountUp';

const DIAL_RADIUS = 78;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;
// One full sweep of the dial is an hour, so the ring doubles as a minute hand.
const DIAL_SPAN_MINUTES = 60;

const TIME_FIELDS = [
  { key: 'readyTime', label: 'Order ready time', hint: 'When the order was due to be ready.' },
  { key: 'arrivedTime', label: 'Courier arrived', hint: 'When the courier reached the restaurant.' },
  { key: 'leftTime', label: 'Courier left', hint: 'When the courier left with the order.' },
];

const TIME_FORMAT_ERROR = 'Use a 24-hour time like 19:29.';

const CONDITIONS = [
  { key: 'statusChanged', label: 'Courier changed the status to “Waiting in restaurant”' },
  { key: 'waitedWholeTime', label: 'Courier waited in the restaurant the whole time' },
];

export default function DelayCalculator() {
  const [times, setTimes] = useState({ readyTime: '', arrivedTime: '', leftTime: '' });
  const [conditions, setConditions] = useState({ statusChanged: false, waitedWholeTime: false });
  const result = useMemo(
    () => calculateRestaurantDelay({ ...times, ...conditions }),
    [times, conditions],
  );

  function reset() {
    setTimes({ readyTime: '', arrivedTime: '', leftTime: '' });
    setConditions({ statusChanged: false, waitedWholeTime: false });
  }

  const hasAnyInput =
    Object.values(times).some(Boolean) || Object.values(conditions).some(Boolean);

  return (
    <main className="container">
      <div className="delay-layout">
        <div className="card delay-form">
          <div className="delay-times">
            {TIME_FIELDS.map((field, index) => {
              const value = times[field.key];
              const filled = value.trim() !== '';
              const invalid = filled && parseTimeToMinutes(value) == null;
              const valid = filled && !invalid;
              return (
                <div
                  className="time-field"
                  key={field.key}
                  style={{ animationDelay: `${index * 70}ms` }}
                >
                  <label htmlFor={field.key}>{field.label}</label>
                  <div
                    className={`time-input-wrap${invalid ? ' invalid' : ''}${valid ? ' valid' : ''}`}
                  >
                    <ClockIcon width={18} height={18} aria-hidden="true" />
                    <input
                      id={field.key}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="19:29"
                      maxLength={8}
                      value={value}
                      onChange={(e) =>
                        setTimes((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      // Tidy "1929" or "19.29" into "19:29" once they're done with
                      // the field — reformatting mid-keystroke fights the typist.
                      onBlur={() =>
                        setTimes((prev) => ({
                          ...prev,
                          [field.key]: normalizeTimeText(prev[field.key]),
                        }))
                      }
                    />
                    {/* Pops in once the field holds a usable time. */}
                    {valid && (
                      <span className="time-ok" aria-hidden="true">
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none">
                          <path d="M5 12.5 10 17.5 19 7" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </span>
                    )}
                  </div>
                  {invalid ? (
                    <span className="field-error">{TIME_FORMAT_ERROR}</span>
                  ) : (
                    <span className="time-hint">{field.hint}</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="delay-conditions">
            {CONDITIONS.map((condition) => (
              <label
                key={condition.key}
                className={conditions[condition.key] ? 'check-card checked' : 'check-card'}
              >
                <input
                  type="checkbox"
                  checked={conditions[condition.key]}
                  onChange={(e) =>
                    setConditions((prev) => ({ ...prev, [condition.key]: e.target.checked }))
                  }
                />
                <span className="check-box" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <path
                      d="M5 12.5 10 17.5 19 7"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span className="check-label">{condition.label}</span>
              </label>
            ))}
            <p className="delay-conditions-note">
              Both must be true for the courier to be compensated.
            </p>
          </div>

          {/* Always on screen, just greyed out when there's nothing to clear —
              a button that only appears once you've typed is easy to miss. */}
          <button
            type="button"
            className="reset-btn"
            onClick={reset}
            disabled={!hasAnyInput}
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
              <path
                d="M4 7h16M9.5 7V5.5h5V7M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Clear all
          </button>
        </div>

        <div className="delay-result-col">
          {result ? (
            <DelayResult result={result} />
          ) : (
            <EmptyDial />
          )}
        </div>
      </div>
    </main>
  );
}

const CHARGE_BLOCKED_REASON = `The restaurant was under ${DELAY_THRESHOLD_MINUTES} minutes late, so there's nothing to bill it for.`;

const REFUND_BLOCKED_REASONS = {
  courierShort: `Less than ${DELAY_THRESHOLD_MINUTES} minutes of the wait fell after the order was due — the restaurant is still charged, but that stretch is what the courier is paid for.`,
  restaurantShort: `The restaurant was under ${DELAY_THRESHOLD_MINUTES} minutes late, so there's no delay to refund.`,
  conditions: 'The wait qualifies, but the two checkboxes above must be ticked.',
};

function EmptyDial() {
  return (
    <section className="result-card result-card-delay delay-empty">
      <div className="dial-pair">
        <Dial minutes={0} state="under" caption="Restaurant delay" span="ready → left" />
        <Dial minutes={0} state="under" caption="Refundable wait" span="ready → left" />
      </div>
      <p className="result-hint">Enter the three times to see the delay.</p>
    </section>
  );
}

// A ready-to-paste Arabic message. The words drift in one after another, the
// ₪ amount (the word after "بقيمة") is highlighted, and copying swaps the
// button's icon for a tick with a small burst.
function CopyMessage({ text, tone }) {
  const [copied, setCopied] = useState(0);
  // Any change to the text invalidates a "Copied" still on screen.
  useEffect(() => setCopied(0), [text]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(Date.now());
    } catch {
      setCopied(0);
    }
  }

  let wordIndex = 0;
  const paragraphs = text.split('\n\n').map((para, p) => {
    const words = para.split(' ');
    return (
      <span className="msg-para" key={p}>
        {words.map((word, i) => {
          const isAmount = i > 0 && words[i - 1] === 'بقيمة';
          const idx = wordIndex++;
          return (
            <span key={i}>
              <span
                className={isAmount ? 'msg-word msg-amount' : 'msg-word'}
                style={{ '--w': idx }}
              >
                {word}
              </span>{' '}
            </span>
          );
        })}
      </span>
    );
  });

  return (
    <div className={`copy-message copy-message-${tone}`}>
      {/* Re-keyed on the text so a new figure replays the reveal. */}
      <p className="copy-message-text" dir="rtl" lang="ar" key={text}>
        {paragraphs}
      </p>
      <span className="copy-btn-wrap">
        <button type="button" className={copied ? 'copy-btn copied' : 'copy-btn'} onClick={copy}>
          <span className="copy-btn-icon" key={copied ? 'done' : 'copy'} aria-hidden="true">
            {copied ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                <path d="M5 12.5 10 17.5 19 7" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none">
                <rect x="8" y="8" width="12" height="12" rx="2.5" stroke="currentColor" strokeWidth="2" />
                <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" strokeWidth="2" />
              </svg>
            )}
          </span>
          {copied ? 'Copied' : 'Copy message'}
        </button>
        {copied ? (
          <span className="copy-burst" key={copied} aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} style={{ '--a': `${i * 45}deg` }} />
            ))}
          </span>
        ) : null}
      </span>
    </div>
  );
}

// ₪ figure that rolls up to its value and pops whenever it changes.
function Amount({ value }) {
  const shown = useCountUp(value, { duration: 800 });
  return (
    <span className="outcome-value outcome-amount" key={value}>
      ₪{shown}
    </span>
  );
}

function DelayResult({ result }) {
  const {
    restaurantDelayMinutes,
    courierWaitMinutes,
    refundSpanMinutes,
    restaurantMeetsThreshold,
    courierMeetsThreshold,
    arrivedBeforeReadyMinutes,
    readyAt,
    arrivedAt,
    leftAt,
    refundStartsAt,
    chargeEligible,
    refundEligible,
    refundBlockedReason,
    chargeMessage,
    refundMessage,
    chargeIls,
    refundIls,
  } = result;
  const burst = chargeEligible || refundEligible ? `${chargeIls}|${refundIls}` : '';

  return (
    <section className="result-card result-card-delay">
      <Confetti key={burst} burstKey={burst} />
      <div className="dial-pair">
        <Dial
          minutes={restaurantDelayMinutes}
          state={restaurantMeetsThreshold ? 'charge' : 'under'}
          caption="Restaurant delay"
          span={`${formatMinutesOfDay(readyAt)} → ${formatMinutesOfDay(leftAt)}`}
        />
        <Dial
          minutes={refundSpanMinutes}
          state={courierMeetsThreshold ? 'refund' : 'under'}
          glow={refundEligible}
          caption="Refundable wait"
          span={`${formatMinutesOfDay(refundStartsAt)} → ${formatMinutesOfDay(leftAt)}`}
        />
      </div>

      <DelayTimeline result={result} />

      {/* The exact thing that reads as a bug otherwise: the courier stood there
          longer than the refund says, because the early stretch isn't paid. */}
      {arrivedBeforeReadyMinutes > 0 && (
        <p className="delay-window">
          Courier arrived {formatDuration(arrivedBeforeReadyMinutes)} before the order was due.
          They were there {formatDuration(courierWaitMinutes)} in total, but the refund clock
          only starts at {formatMinutesOfDay(readyAt)}.
        </p>
      )}

      {/* The two amounts are judged separately, so each block stands or falls on
          its own — a late restaurant is billed even when the courier is owed
          nothing. */}
      <div className="outcome-list">
        <div className={chargeEligible ? 'outcome outcome-charge' : 'outcome outcome-blocked'}>
          <span className="outcome-label">Charge · restaurant</span>
          {chargeEligible ? (
            <>
              <Amount value={chargeIls} />
              <span className="outcome-note">
                {formatDuration(restaurantDelayMinutes)} late from {formatMinutesOfDay(readyAt)} to
                pickup · ₪1 per minute.
              </span>
              <CopyMessage text={chargeMessage} tone="charge" />
            </>
          ) : (
            <>
              <span className="outcome-value">No charge</span>
              <span className="outcome-note">{CHARGE_BLOCKED_REASON}</span>
            </>
          )}
        </div>

        <div className={refundEligible ? 'outcome outcome-refund' : 'outcome outcome-blocked'}>
          <span className="outcome-label">Refund · courier</span>
          {refundEligible ? (
            <>
              <Amount value={refundIls} />
              <span className="outcome-note">
                {formatDuration(refundSpanMinutes)} counted from {formatMinutesOfDay(refundStartsAt)}{' '}
                to {formatMinutesOfDay(leftAt)} · ₪1 per minute.
              </span>
              <CopyMessage text={refundMessage} tone="refund" />
            </>
          ) : (
            <>
              <span className="outcome-value">No refund</span>
              <span className="outcome-note">{REFUND_BLOCKED_REASONS[refundBlockedReason]}</span>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

// The three times on one track: the restaurant's delay (amber) from ready to
// left, the courier's paid wait (green) and their whole wait (dashed), a red
// tick at ready + 13 min, and the scooter riding from arrival to departure.
// Hover or focus a marker for its time.
function DelayTimeline({ result }) {
  const { readyAt, arrivedAt, leftAt, refundStartsAt, refundSpanMinutes } = result;
  const thresholdAt = readyAt + DELAY_THRESHOLD_MINUTES;
  const start = Math.min(readyAt, arrivedAt);
  const end = Math.max(leftAt, thresholdAt);
  const pad = Math.max(2, (end - start) * 0.06);
  const lo = start - pad;
  const span = end + pad - lo;
  const pct = (m) => `${((m - lo) / span) * 100}%`;
  const width = (a, b) => `${(Math.max(0, b - a) / span) * 100}%`;
  const crossed = leftAt >= thresholdAt;

  const markers = [
    { key: 'ready', at: readyAt, label: 'Ready', row: 'top' },
    { key: 'arrived', at: arrivedAt, label: 'Arrived', row: 'bottom' },
    { key: 'left', at: leftAt, label: 'Left', row: 'top' },
  ];

  return (
    <div className="timeline" key={`${readyAt}|${arrivedAt}|${leftAt}`}>
      <div className="timeline-track">
        <span className="tl-bar tl-wait" style={{ left: pct(arrivedAt), width: width(arrivedAt, leftAt) }} />
        <span className="tl-bar tl-delay" style={{ left: pct(readyAt), width: width(readyAt, leftAt) }} />
        {refundSpanMinutes > 0 && (
          <span className="tl-bar tl-refund" style={{ left: pct(refundStartsAt), width: width(refundStartsAt, leftAt) }} />
        )}
        <span className={crossed ? 'tl-threshold crossed' : 'tl-threshold'} style={{ left: pct(thresholdAt) }}>
          <b>{DELAY_THRESHOLD_MINUTES}′</b>
        </span>
        {markers.map((m, i) => (
          <span
            key={m.key}
            className={`tl-marker tl-${m.key} tl-row-${m.row}`}
            style={{ left: pct(m.at), '--i': i }}
            tabIndex={0}
          >
            <i />
            <span className="tl-label">
              {m.label} <b>{formatMinutesOfDay(m.at)}</b>
            </span>
          </span>
        ))}
        <span
          className="tl-rider"
          style={{ '--from': pct(arrivedAt), '--to': pct(leftAt) }}
          aria-hidden="true"
        >
          <ScooterIcon width={22} height={22} />
        </span>
      </div>
      <div className="timeline-legend">
        <span><i className="lg-delay" /> Restaurant delay</span>
        <span><i className="lg-refund" /> Paid wait</span>
        <span><i className="lg-wait" /> Courier at restaurant</span>
      </div>
    </div>
  );
}

function Dial({ minutes, state, caption, span, glow = false }) {
  const animated = useCountUp(minutes);
  const fraction = Math.min(minutes / DIAL_SPAN_MINUTES, 1);
  const thresholdAngle = (DELAY_THRESHOLD_MINUTES / DIAL_SPAN_MINUTES) * 360;
  // Two dials share a page, so the gradient id has to differ per instance or
  // the second one silently paints with the first one's stops.
  const gradientId = `dial-sweep-${state}`;

  return (
    <div className="dial-cell">
      <div className={`dial dial-${state}${glow ? ' dial-glowing' : ''}`}>
      <svg viewBox="0 0 200 200" role="img" aria-label={`${caption}: ${minutes} minutes`}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" className="dial-stop-1" />
            <stop offset="100%" className="dial-stop-2" />
          </linearGradient>
        </defs>

        <g className="dial-ticks">
          {Array.from({ length: DIAL_SPAN_MINUTES }, (_, i) => (
            <line
              key={i}
              x1="100"
              y1="14"
              x2="100"
              y2={i % 5 === 0 ? 23 : 19}
              className={i % 5 === 0 ? 'dial-tick dial-tick-major' : 'dial-tick'}
              transform={`rotate(${(i / DIAL_SPAN_MINUTES) * 360} 100 100)`}
            />
          ))}
        </g>

        <circle className="dial-track" cx="100" cy="100" r={DIAL_RADIUS} />
        <circle
          className="dial-sweep"
          cx="100"
          cy="100"
          r={DIAL_RADIUS}
          stroke={`url(#${gradientId})`}
          strokeDasharray={DIAL_CIRCUMFERENCE}
          strokeDashoffset={DIAL_CIRCUMFERENCE * (1 - fraction)}
        />

        {/* Where the 13-minute rule kicks in, so the sweep can be read against it. */}
        <line
          className="dial-threshold"
          x1="100"
          y1="34"
          x2="100"
          y2="52"
          transform={`rotate(${thresholdAngle} 100 100)`}
        />

        {/* A knob riding the ring rather than a hand from the centre — a hand
            would run straight through the big minute figure. */}
        <g className="dial-knob-group" style={{ transform: `rotate(${fraction * 360}deg)` }}>
          <circle className="dial-knob" cx="100" cy={100 - DIAL_RADIUS} r="9" />
        </g>
      </svg>

      {state !== 'under' && <span className="dial-ping" aria-hidden="true" />}
      <div className="dial-center">
        <span className="dial-minutes">{animated}</span>
        <span className="dial-unit">min</span>
      </div>
      </div>
      <span className="dial-caption">{caption}</span>
      <span className="dial-span">{span}</span>
    </div>
  );
}
