// Tiempo con Open Meteo (gratis y sin clave). Las funciones puras se prueban en Node.

export const FORECAST_API = 'https://api.open-meteo.com/v1/forecast';
export const GEOCODE_API = 'https://geocoding-api.open-meteo.com/v1/search';
export const FROM_HOUR = 8;
export const TO_HOUR = 22;
export const RAIN_PROB = 50;

export const round2 = x => Math.round(x * 100) / 100;

export function forecastURL(lat, lon) {
  const p = new URLSearchParams({
    latitude: round2(lat).toFixed(2),
    longitude: round2(lon).toFixed(2),
    hourly: 'apparent_temperature,precipitation_probability,weather_code,wind_speed_10m',
    timezone: 'auto',
    forecast_days: '2',
  });
  return `${FORECAST_API}?${p}`;
}

export function geocodeURL(name) {
  const p = new URLSearchParams({ name, count: '5', language: 'es', format: 'json' });
  return `${GEOCODE_API}?${p}`;
}

// Fecha de hoy (AAAA-MM-DD) en el lugar de la previsión, usando su desfase horario.
export function placeDate(now, offsetSeconds = 0) {
  return new Date(now + offsetSeconds * 1000).toISOString().slice(0, 10);
}

/**
 * Resume la previsión por horas de hoy entre las 8:00 y las 22:00.
 * Devuelve { temp, tempMin, rain, rainProb, hours, date } o null si no hay datos de ese tramo.
 */
export function summarize(json, now = Date.now()) {
  const h = json && json.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const date = placeDate(now, json.utc_offset_seconds || 0);
  const temps = [], probs = [], codes = [], winds = [];
  h.time.forEach((t, i) => {
    if (t.slice(0, 10) !== date) return;
    const hour = +t.slice(11, 13);
    if (hour < FROM_HOUR || hour > TO_HOUR) return;
    const at = h.apparent_temperature && h.apparent_temperature[i];
    if (typeof at === 'number') temps.push(at);
    const pp = h.precipitation_probability && h.precipitation_probability[i];
    if (typeof pp === 'number') probs.push(pp);
    const wc = h.weather_code && h.weather_code[i];
    if (typeof wc === 'number') codes.push(wc);
    const ws = h.wind_speed_10m && h.wind_speed_10m[i];
    if (typeof ws === 'number') winds.push(ws);
  });
  if (!temps.length) return null;
  const mean = temps.reduce((a, b) => a + b, 0) / temps.length;
  const rainProb = probs.length ? Math.max(...probs) : 0;
  const rain = rainProb >= RAIN_PROB;
  return {
    temp: Math.round(mean),
    tempMin: Math.round(Math.min(...temps)),
    rain,
    rainProb,
    sky: skyOf(codes, winds, rain),
    hours: temps.length,
    date,
  };
}

/*
 * Cómo está el cielo de 8:00 a 22:00, para el icono de arriba: storm, snow, rain, fog, wind, cloud o sun.
 * Gana lo más llamativo: una tormenta en alguna hora, nieve o lluvia en al menos 2 horas (o la lluvia probable
 * que ya usa el motor), niebla en al menos 3, viento de 35 km/h o más, nubes en la mitad de las horas o más.
 * Códigos WMO de Open Meteo: 0 y 1 despejado, 2 y 3 nubes, 45 y 48 niebla, 51 a 67 y 80 a 82 lluvia,
 * 71 a 77, 85 y 86 nieve, 95 a 99 tormenta.
 */
export const WIND_KMH = 35;
export function skyOf(codes = [], winds = [], rain = false) {
  const n = f => codes.filter(f).length;
  if (n(c => c >= 95)) return 'storm';
  if (n(c => (c >= 71 && c <= 77) || c === 85 || c === 86) >= 2) return 'snow';
  if (rain || n(c => (c >= 51 && c <= 67) || (c >= 80 && c <= 82)) >= 2) return 'rain';
  if (n(c => c === 45 || c === 48) >= 3) return 'fog';
  if (winds.length && Math.max(...winds) >= WIND_KMH) return 'wind';
  if (codes.length && n(c => c === 2 || c === 3) * 2 >= codes.length) return 'cloud';
  return 'sun';
}

// Una previsión guardada solo vale para el mismo día.
export function cacheUsable(cache, now = Date.now()) {
  return !!(cache && cache.summary && cache.summary.date === placeDate(now, cache.offset || 0));
}

export function hhmm(ts) {
  const d = new Date(ts);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

/* ---------- red y ubicación (solo navegador) ---------- */
export function getPosition(timeout = 12000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('sin geolocalización'));
    navigator.geolocation.getCurrentPosition(
      p => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      e => reject(e),
      { enableHighAccuracy: false, timeout, maximumAge: 30 * 60 * 1000 },
    );
  });
}

async function getJSON(url, timeout = 10000) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeout);
  try {
    const res = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export async function fetchForecast(lat, lon) {
  const json = await getJSON(forecastURL(lat, lon));
  const summary = summarize(json);
  if (!summary) throw new Error('previsión vacía');
  return { summary, offset: json.utc_offset_seconds || 0, fetchedAt: Date.now() };
}

export async function searchCity(name) {
  const json = await getJSON(geocodeURL(name));
  return (json.results || []).map(r => ({
    name: r.name,
    detail: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

/* ---------- viajes: tiempo por días en otro sitio ---------- */
export const ARCHIVE_API = 'https://archive-api.open-meteo.com/v1/archive';
export const FORECAST_DAYS = 16; // la previsión llega hasta hoy + 15
export const ESTIMATE_YEARS = 3; // años anteriores que se miran para estimar fechas lejanas
export const RAIN_MM = 1; // en un año anterior, llovió si cayó al menos 1 mm de 8:00 a 22:00

// Fechas AAAA-MM-DD sin husos horarios: se calcula en UTC.
export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
}
export function dateRange(start, end) {
  const out = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}
// La misma fecha k años antes; el 29 de febrero pasa a 28 si ese año no lo tiene.
export function yearsBack(iso, k) {
  const y = +iso.slice(0, 4) - k;
  let md = iso.slice(5);
  if (md === '02-29' && !(y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0))) md = '02-28';
  return `${y}-${md}`;
}
// Fecha de hoy en el móvil.
export function localISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function tripForecastURL(lat, lon, start, end) {
  const p = new URLSearchParams({
    latitude: round2(lat).toFixed(2), longitude: round2(lon).toFixed(2),
    hourly: 'apparent_temperature,precipitation_probability,weather_code,wind_speed_10m', timezone: 'auto', start_date: start, end_date: end,
  });
  return `${FORECAST_API}?${p}`;
}
export function archiveURL(lat, lon, start, end) {
  const p = new URLSearchParams({
    latitude: round2(lat).toFixed(2), longitude: round2(lon).toFixed(2),
    hourly: 'apparent_temperature,precipitation,weather_code,wind_speed_10m', timezone: 'auto', start_date: start, end_date: end,
  });
  return `${ARCHIVE_API}?${p}`;
}

/**
 * Resumen de un día de una respuesta por horas (previsión o archivo), de 8:00 a 22:00.
 * Lluvia: probabilidad máxima del 50 % en la previsión; en el archivo, 1 mm o más en total.
 */
export function summarizeDay(json, date) {
  const h = json && json.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const temps = [], probs = [], codes = [], winds = [];
  let mm = 0, hasMM = false;
  h.time.forEach((t, i) => {
    if (t.slice(0, 10) !== date) return;
    const hour = +t.slice(11, 13);
    if (hour < FROM_HOUR || hour > TO_HOUR) return;
    const at = h.apparent_temperature && h.apparent_temperature[i];
    if (typeof at === 'number') temps.push(at);
    const pp = h.precipitation_probability && h.precipitation_probability[i];
    if (typeof pp === 'number') probs.push(pp);
    const pr = h.precipitation && h.precipitation[i];
    if (typeof pr === 'number') { mm += pr; hasMM = true; }
    const wc = h.weather_code && h.weather_code[i];
    if (typeof wc === 'number') codes.push(wc);
    const ws = h.wind_speed_10m && h.wind_speed_10m[i];
    if (typeof ws === 'number') winds.push(ws);
  });
  if (!temps.length) return null;
  const mean = temps.reduce((a, b) => a + b, 0) / temps.length;
  const rain = probs.length ? Math.max(...probs) >= RAIN_PROB : hasMM && mm >= RAIN_MM;
  const sky = codes.length ? skyOf(codes, winds, rain) : rain ? 'rain' : null;
  return { temp: Math.round(mean), tempMin: Math.round(Math.min(...temps)), rain, sky };
}

/**
 * Estima cada fecha con la misma fecha de varios años anteriores: media de temperatura y de mínima,
 * y lluvia si llovió en al menos la mitad de los años. years[k] es la respuesta del año k + 1 hacia atrás.
 */
export function estimateDays(years, dates) {
  return dates.map(date => {
    const s = years.map((json, k) => json && summarizeDay(json, yearsBack(date, k + 1))).filter(Boolean);
    if (!s.length) return null;
    const avg = f => Math.round(s.reduce((a, x) => a + x[f], 0) / s.length);
    const rain = s.filter(x => x.rain).length * 2 >= s.length;
    return { date, temp: avg('temp'), tempMin: avg('tempMin'), rain, sky: rain ? 'rain' : commonSky(s.filter(x => !x.rain)), est: true };
  });
}

// El cielo que más se repite entre los años sin lluvia; si empatan, gana el primero que apareció.
function commonSky(list) {
  const n = {};
  let best = null;
  for (const { sky } of list) {
    if (!sky || sky === 'rain' || sky === 'storm') continue;
    n[sky] = (n[sky] || 0) + 1;
    if (!best || n[sky] > n[best]) best = sky;
  }
  return best;
}

/** Qué fechas del viaje tienen previsión real y cuáles hay que estimar. */
export function splitTripDates(dates, today) {
  const last = addDays(today, FORECAST_DAYS - 1);
  return { forecast: dates.filter(d => d >= today && d <= last), estimate: dates.filter(d => d > last || d < today) };
}

/** Tiempo de cada día del viaje. Devuelve [{ date, temp, tempMin, rain, est }] o lanza un error si no hay nada. */
export async function fetchTripWeather(place, start, end, today = localISO()) {
  const dates = dateRange(start, end);
  const { forecast, estimate } = splitTripDates(dates, today);
  const byDate = new Map();
  if (forecast.length) {
    const json = await getJSON(tripForecastURL(place.lat, place.lon, forecast[0], forecast[forecast.length - 1]));
    for (const d of forecast) {
      const s = summarizeDay(json, d);
      if (s) byDate.set(d, { date: d, ...s, est: false });
    }
  }
  if (estimate.length) {
    const a = estimate[0], b = estimate[estimate.length - 1];
    const years = await Promise.all(Array.from({ length: ESTIMATE_YEARS }, (_, k) =>
      getJSON(archiveURL(place.lat, place.lon, yearsBack(a, k + 1), yearsBack(b, k + 1)), 15000).catch(() => null)));
    for (const s of estimateDays(years, estimate)) if (s) byDate.set(s.date, s);
  }
  const out = dates.map(d => byDate.get(d) || null);
  if (out.some(x => !x)) throw new Error('faltan días');
  return out;
}
