// Wrong-location delivery refund rates, per the ops-provided rate sheet
// ("Wrong location Refund Calculator - rates.pdf"). Each area has a
// meters-per-1-ILS rate: refund (ILS) = distanceMeters / metersPerIls.
// A lower number means a higher payout per meter off-target.
export const REFUND_RATES = [
  { area: 'Umm al-Fahem', metersPerIls: 250 },
  { area: 'Kfar Qaree - Arara', metersPerIls: 250 },
  { area: 'Baqa al-Gharbiyye', metersPerIls: 250 },
  { area: 'Sakhnin - Arraba - Deir Hanna', metersPerIls: 200 },
  { area: "Shefa-Amr - I'billin", metersPerIls: 250 },
  { area: 'Kfar Qasem', metersPerIls: 200 },
  { area: 'Jerusalem', metersPerIls: 250 },
  { area: 'Nazareth', metersPerIls: 170 },
  { area: 'Taybeh - Qalansawe', metersPerIls: 250 },
  { area: 'Tamra - Kabul', metersPerIls: 250 },
  { area: 'Judaydah Almaker - Yarka - Yassif', metersPerIls: 250 },
  { area: 'Karmiel - Shaghur', metersPerIls: 250 },
  { area: 'Rahat', metersPerIls: 250 },
  { area: 'Acre', metersPerIls: 250 },
  { area: 'Haifa', metersPerIls: 200 },
  { area: 'Afula', metersPerIls: 250 },
  { area: 'Tira', metersPerIls: 170 },
  { area: 'Reineh', metersPerIls: 250 },
];

// Wrong-location cases where the straight line between the app location and
// the real location is this close or closer pay nothing — unless the agent
// confirms there is no direct way and the real road route is longer than this,
// in which case the road distance is paid instead.
export const MIN_REFUND_METERS = 500;

export function calculateRefundIls(distanceMeters, area) {
  const rate = REFUND_RATES.find((r) => r.area === area);
  if (!rate || distanceMeters == null) return null;
  return distanceMeters / rate.metersPerIls;
}
