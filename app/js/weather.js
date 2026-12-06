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
    hourly: 'apparent_temperature,precipitation_probability',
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
  const temps = [], probs = [];
  h.time.forEach((t, i) => {
    if (t.slice(0, 10) !== date) return;
    const hour = +t.slice(11, 13);
    if (hour < FROM_HOUR || hour > TO_HOUR) return;
    const at = h.apparent_temperature && h.apparent_temperature[i];
    if (typeof at === 'number') temps.push(at);
    const pp = h.precipitation_probability && h.precipitation_probability[i];
    if (typeof pp === 'number') probs.push(pp);
  });
  if (!temps.length) return null;
  const mean = temps.reduce((a, b) => a + b, 0) / temps.length;
  const rainProb = probs.length ? Math.max(...probs) : 0;
  return {
    temp: Math.round(mean),
    tempMin: Math.round(Math.min(...temps)),
    rain: rainProb >= RAIN_PROB,
    rainProb,
    hours: temps.length,
    date,
  };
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
