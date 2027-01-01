// The towns that make up each delivery area in the refund dropdown
// (`lib/refundRates.js`), with coordinates from OpenStreetMap. The map uses
// this to label every service town clearly, highlight the selected area, and
// let a click on a town pick its area.
//
// `area` must match a REFUND_RATES entry exactly. `osm` is the town's name in
// public/places.json (OSM spelling), so the generic village label for that
// town is replaced by the highlighted one rather than drawn twice.
export const SERVICE_AREAS = [
  { area: 'Umm al-Fahem', towns: [{ name: 'Umm al-Fahem', osm: 'Umm al-Fahm', ar: 'أم الفحم', lat: 32.51584, lng: 35.15249 }] },
  {
    area: 'Kfar Qaree - Arara',
    towns: [
      { name: 'Kfar Qaree', osm: 'Kfar Kara', ar: 'كفر قرع', lat: 32.50299, lng: 35.0505 },
      { name: 'Arara', osm: "Ar'ara", ar: 'عرعرة', lat: 32.49655, lng: 35.09556 },
    ],
  },
  {
    area: 'Baqa al-Gharbiyye',
    towns: [{ name: 'Baqa al-Gharbiyye', osm: 'Baqa al Gharbiyya', ar: 'باقة الغربية', lat: 32.41971, lng: 35.04283 }],
  },
  {
    area: 'Sakhnin - Arraba - Deir Hanna',
    towns: [
      { name: 'Sakhnin', osm: 'Sakhnin', ar: 'سخنين', lat: 32.86381, lng: 35.30232 },
      { name: 'Arraba', osm: 'Arraba', ar: 'عرابة', lat: 32.84863, lng: 35.33583 },
      { name: 'Deir Hanna', osm: 'Deir Hanna', ar: 'دير حنا', lat: 32.8625, lng: 35.36666 },
    ],
  },
  {
    area: "Shefa-Amr - I'billin",
    towns: [
      { name: 'Shefa-Amr', osm: 'Shefaram', ar: 'شفا عمرو', lat: 32.80458, lng: 35.17239 },
      { name: "I'billin", osm: 'Ibilin', ar: 'إعبلين', lat: 32.82186, lng: 35.19216 },
    ],
  },
  { area: 'Kfar Qasem', towns: [{ name: 'Kfar Qasem', osm: 'Kfar Kasim', ar: 'كفر قاسم', lat: 32.1152, lng: 34.97526 }] },
  { area: 'Jerusalem', towns: [{ name: 'Jerusalem', osm: 'Jerusalem', ar: 'القدس', lat: 31.77885, lng: 35.22579 }] },
  { area: 'Nazareth', towns: [{ name: 'Nazareth', osm: 'Nazareth', ar: 'الناصرة', lat: 32.70663, lng: 35.30485 }] },
  {
    area: 'Taybeh - Qalansawe',
    towns: [
      { name: 'Taybeh', osm: 'Taibe', ar: 'الطيبة', lat: 32.26712, lng: 35.0089 },
      { name: 'Qalansawe', osm: 'Kalanswa', ar: 'قلنسوة', lat: 32.28486, lng: 34.98017 },
    ],
  },
  {
    area: 'Tamra - Kabul',
    towns: [
      { name: 'Tamra', osm: 'Tamra', ar: 'طمرة', lat: 32.85349, lng: 35.19787 },
      { name: 'Kabul', osm: 'Kabul', ar: 'كابول', lat: 32.8677, lng: 35.21006 },
    ],
  },
  {
    area: 'Judaydah Almaker - Yarka - Yassif',
    towns: [
      { name: 'Judaydah-Makr', osm: 'Jadeida-Makr', ar: 'جديدة-المكر', lat: 32.92953, lng: 35.14673 },
      { name: 'Yarka', osm: 'Yarka', ar: 'يركا', lat: 32.95489, lng: 35.20879 },
      { name: 'Kafr Yasif', osm: 'Kafr Yasif', ar: 'كفر ياسيف', lat: 32.95331, lng: 35.1657 },
    ],
  },
  {
    area: 'Karmiel - Shaghur',
    towns: [
      { name: 'Karmiel', osm: 'Karmiel', ar: 'كرميئيل', lat: 32.91591, lng: 35.29343 },
      { name: 'Majd al-Krum', osm: 'Majd al Kurum', ar: 'مجد الكروم', lat: 32.92258, lng: 35.25795 },
      { name: 'Deir al-Asad', osm: 'Deir al Asad', ar: 'دير الأسد', lat: 32.93477, lng: 35.26683 },
      { name: "Bi'ina", osm: "Bi'ina", ar: 'البعنة', lat: 32.92806, lng: 35.27217 },
    ],
  },
  { area: 'Rahat', towns: [{ name: 'Rahat', osm: 'Rahat', ar: 'رهط', lat: 31.39336, lng: 34.75468 }] },
  { area: 'Acre', towns: [{ name: 'Acre', osm: 'Acre', ar: 'عكا', lat: 32.92817, lng: 35.07564 }] },
  { area: 'Haifa', towns: [{ name: 'Haifa', osm: 'Haifa', ar: 'حيفا', lat: 32.81912, lng: 34.99839 }] },
  { area: 'Afula', towns: [{ name: 'Afula', osm: 'Afula', ar: 'العفولة', lat: 32.60756, lng: 35.28909 }] },
  { area: 'Tira', towns: [{ name: 'Tira', osm: 'Tira', ar: 'الطيرة', lat: 32.23469, lng: 34.95446 }] },
  { area: 'Reineh', towns: [{ name: 'Reineh', osm: 'Reineh', ar: 'الرينة', lat: 32.72361, lng: 35.31249 }] },
];

// Flat list of every service town, each tagged with its area.
export const SERVICE_TOWNS = SERVICE_AREAS.flatMap(({ area, towns }) => towns.map((town) => ({ ...town, area })));
