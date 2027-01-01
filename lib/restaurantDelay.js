// Restaurant preparation delays produce two separate amounts, and they are not
// the same span of time:
//
//   charge (billed to the restaurant) = left − ready
//   refund (paid to the courier)      = left − max(ready, arrived)
//
// Both clocks start at the ready time. A courier who arrives early is not paid
// for arriving early — only for the stretch the food was actually overdue — so
// ready 20:00 / arrived 19:57 / left 20:13 charges 13 and refunds 13, not 16.
// They diverge only when the courier arrives *after* the food was due, which
// shortens the refund while the charge still runs from the ready time.
//
// The two are judged *independently*. The restaurant is charged whenever its
// own span reaches DELAY_THRESHOLD_MINUTES — that lateness is the restaurant's
// doing whether or not a courier happened to be standing there for it, so
// neither the courier's wait nor the two checkboxes can excuse it. The
// courier's refund is the gated one: their own span has to reach the threshold,
// the restaurant has to actually have been late, and both checkboxes have to be
// ticked. So "restaurant ran long, courier turned up near the end" now bills
// the restaurant and pays the courier nothing.

export const DELAY_THRESHOLD_MINUTES = 13;

const MINUTES_PER_DAY = 1440;
const HALF_DAY = MINUTES_PER_DAY / 2;

/**
 * "19:29" → 1169 minutes past midnight. null when it isn't a valid time.
 *
 * The times get pasted in from other systems, so the separator is whatever
 * came along (`:`, `.`, `-`) and seconds are dropped if present. Bare digits
 * work too ("1929", "929"), which is what makes a numeric phone keypad usable
 * without a colon key.
 */
export function parseTimeToMinutes(text) {
  if (typeof text !== 'string') return null;
  const cleaned = text.trim();

  let hourText;
  let minuteText;
  const separated = /^(\d{1,2})\s*[:.\-]\s*(\d{2})(?:\s*[:.]\s*\d{2})?$/.exec(cleaned);
  if (separated) {
    [, hourText, minuteText] = separated;
  } else {
    const bare = /^(\d{3,4})$/.exec(cleaned);
    if (!bare) return null;
    hourText = bare[1].slice(0, -2);
    minuteText = bare[1].slice(-2);
  }

  const hours = Number(hourText);
  const minutes = Number(minuteText);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** Tidies whatever was pasted into canonical "HH:MM", or returns it untouched. */
export function normalizeTimeText(text) {
  const minutes = parseTimeToMinutes(text);
  return minutes == null ? text : formatMinutesOfDay(minutes);
}

/** 1169 → "19:29", wrapping past-midnight values back into a single day. */
export function formatMinutesOfDay(total) {
  const wrapped = ((Math.round(total) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const hours = Math.floor(wrapped / 60);
  const minutes = wrapped % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** 39 → "39 min"; 65 → "1 h 05 min". */
export function formatDuration(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${String(rest).padStart(2, '0')} min` : `${hours} h`;
}

// Every delayed minute is worth ₪1: the charge in ₪ equals the restaurant's
// delay in minutes, and the courier's refund equals their paid wait. That's
// the amount that goes into the blank in each message (user, 2026-11-04).
export const ILS_PER_MINUTE = 1;

/**
 * Message to the restaurant about the charge. Wording from the user
 * (2026-11-04), lightly polished. The blank holds the ₪ charge. The
 * "13 دقيقة" is the rule's threshold and stays fixed. The user asked for it
 * not to change with the actual delay.
 */
export function buildChargeMessage(amountIls) {
  return (
    `نودّ إعلامكم بأنه تم فرض غرامة بقيمة ${amountIls} شيقل، وذلك بسبب تأخر تحضير الطلبية لمدة ${DELAY_THRESHOLD_MINUTES} دقيقة عن الوقت المحدد.\n\n` +
    'نرجو منكم الالتزام بتحضير الطلبات ضمن الوقت المحدد، لما لذلك من أثر مباشر على جودة الخدمة ورضا العملاء.'
  );
}

/**
 * Message for the courier's compensation. Wording from the user (2026-11-04),
 * lightly polished. The blank holds the ₪ refund. Both "13 دقيقة" are the
 * fixed threshold, as in the charge message.
 */
export function buildRefundMessage(amountIls) {
  return `تعويض بقيمة ${amountIls} شيقل للمرسل، عوضًا عن تأخر المحل في تحضير الطلبية لمدة تُقدَّر بـ ${DELAY_THRESHOLD_MINUTES} دقيقة، والانتظار داخل المحل لمدة تزيد عن ${DELAY_THRESHOLD_MINUTES} دقيقة.`;
}

/**
 * @returns null until all three times are valid, otherwise the full breakdown.
 */
export function calculateRestaurantDelay({
  readyTime,
  arrivedTime,
  leftTime,
  statusChanged,
  waitedWholeTime,
}) {
  const ready = parseTimeToMinutes(readyTime);
  const arrived = parseTimeToMinutes(arrivedTime);
  const left = parseTimeToMinutes(leftTime);
  if (ready == null || arrived == null || left == null) return null;

  // The three inputs are clock times with no date, so a shift running across
  // midnight (ready 23:50, left 00:20) would otherwise come out negative.
  // Resolve arrival to whichever reading sits closest to the ready time...
  let arrivedAt = arrived;
  if (arrivedAt - ready > HALF_DAY) arrivedAt -= MINUTES_PER_DAY;
  if (arrivedAt - ready < -HALF_DAY) arrivedAt += MINUTES_PER_DAY;

  // ...then anchor departure to arrival, since the courier always leaves after
  // arriving. Anchoring it to the *ready* time instead would turn "left before
  // the food was even due" into a 23-hour wait.
  let leftAt = left;
  while (leftAt < arrivedAt) leftAt += MINUTES_PER_DAY;

  // How late the restaurant was: everything past the ready time. Clamped at 0
  // for a courier who collected before the order was even due.
  const restaurantDelayMinutes = Math.max(0, leftAt - ready);
  // Total time the courier stood at the restaurant. Shown, never paid — it's
  // what `refundSpanMinutes` gets measured against.
  const courierWaitMinutes = leftAt - arrivedAt;
  // What the courier is actually paid for: the wait that the restaurant's
  // lateness caused. The clock starts at the ready time, so a courier who
  // turned up early is not paid for showing up early — only for the stretch
  // the food was overdue. Ready 20:00 / arrived 19:57 / left 20:13 pays 13,
  // not 16.
  const refundStart = Math.max(ready, arrivedAt);
  const refundSpanMinutes = Math.max(0, leftAt - refundStart);

  const restaurantMeetsThreshold = restaurantDelayMinutes >= DELAY_THRESHOLD_MINUTES;
  const courierMeetsThreshold = refundSpanMinutes >= DELAY_THRESHOLD_MINUTES;
  const conditionsMet = Boolean(statusChanged) && Boolean(waitedWholeTime);

  // The restaurant's own lateness is the whole test for the charge.
  const chargeEligible = restaurantMeetsThreshold;
  // The refund needs its own span to reach the threshold, plus both checkboxes.
  // `refundSpanMinutes` can never exceed `restaurantDelayMinutes`, so a short
  // restaurant delay blocks the refund automatically.
  const refundEligible = courierMeetsThreshold && conditionsMet;

  const chargeBlockedReason = chargeEligible ? null : 'restaurantShort';

  let refundBlockedReason = null;
  if (!refundEligible) {
    if (!restaurantMeetsThreshold) refundBlockedReason = 'restaurantShort';
    else if (!courierMeetsThreshold) refundBlockedReason = 'courierShort';
    else refundBlockedReason = 'conditions';
  }

  return {
    restaurantDelayMinutes,
    courierWaitMinutes,
    refundSpanMinutes,
    arrivedBeforeReadyMinutes: Math.max(0, ready - arrivedAt),
    readyAt: ready,
    arrivedAt,
    leftAt,
    // Where the refund clock starts — the ready time for an early arrival,
    // the arrival time for a late one.
    refundStartsAt: refundStart,
    restaurantMeetsThreshold,
    courierMeetsThreshold,
    conditionsMet,
    chargeEligible,
    refundEligible,
    // Zero unless that side qualifies — never quote an amount that isn't owed.
    chargeMinutes: chargeEligible ? restaurantDelayMinutes : 0,
    refundMinutes: refundEligible ? refundSpanMinutes : 0,
    chargeBlockedReason,
    refundBlockedReason,
    // Ready-to-paste Arabic messages, one per amount, only when it's owed.
    chargeIls: chargeEligible ? restaurantDelayMinutes * ILS_PER_MINUTE : 0,
    refundIls: refundEligible ? refundSpanMinutes * ILS_PER_MINUTE : 0,
    chargeMessage: chargeEligible ? buildChargeMessage(restaurantDelayMinutes * ILS_PER_MINUTE) : null,
    refundMessage: refundEligible ? buildRefundMessage(refundSpanMinutes * ILS_PER_MINUTE) : null,
  };
}
