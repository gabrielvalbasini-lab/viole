import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastURL, summarize, placeDate, cacheUsable, round2, geocodeURL, skyOf } from '../app/js/weather.js';

test('las coordenadas se redondean a 2 decimales antes de enviarse', () => {
  const u = new URL(forecastURL(40.416775, -3.703790));
  assert.equal(u.searchParams.get('latitude'), '40.42');
  assert.equal(u.searchParams.get('longitude'), '-3.70');
  assert.equal(u.searchParams.get('hourly'), 'apparent_temperature,precipitation_probability,weather_code,wind_speed_10m');
  assert.equal(u.searchParams.get('timezone'), 'auto');
  assert.ok(!u.search.includes('40.4167'));
  assert.equal(round2(1.005), 1);
});

test('geocodificación en español', () => {
  const u = new URL(geocodeURL('Málaga'));
  assert.equal(u.searchParams.get('name'), 'Málaga');
  assert.equal(u.searchParams.get('language'), 'es');
});

// Previsión falsa de dos días con temperatura = hora y lluvia configurable.
function fake({ date = '2026-12-06', next = '2026-12-07', prob = () => 10, offset = 3600 } = {}) {
  const time = [], at = [], pp = [];
  for (const d of [date, next]) {
    for (let h = 0; h < 24; h++) {
      time.push(`${d}T${String(h).padStart(2, '0')}:00`);
      at.push(d === date ? h : 100);
      pp.push(prob(h));
    }
  }
  return { utc_offset_seconds: offset, hourly: { time, apparent_temperature: at, precipitation_probability: pp } };
}
const NOW = Date.UTC(2026, 11, 6, 9, 30); // 10:30 en Madrid

test('usa solo de 8:00 a 22:00 de hoy: media y mínima', () => {
  const r = summarize(fake(), NOW);
  assert.equal(r.hours, 15);
  assert.equal(r.temp, 15);     // media de 8..22
  assert.equal(r.tempMin, 8);
  assert.equal(r.rain, false);
  assert.equal(r.date, '2026-12-06');
});

test('lluvia si la probabilidad máxima del tramo llega al 50 %', () => {
  assert.equal(summarize(fake({ prob: h => (h === 21 ? 50 : 0) }), NOW).rain, true);
  assert.equal(summarize(fake({ prob: h => (h === 21 ? 49 : 0) }), NOW).rain, false);
  assert.equal(summarize(fake({ prob: h => (h === 23 || h === 6 ? 90 : 0) }), NOW).rain, false); // fuera del tramo
});

test('el día se calcula con la hora del lugar', () => {
  // 23:30 UTC del día 5 ya es día 6 en Madrid (UTC+1).
  assert.equal(placeDate(Date.UTC(2026, 11, 5, 23, 30), 3600), '2026-12-06');
  assert.equal(placeDate(Date.UTC(2026, 11, 5, 23, 30), 0), '2026-12-05');
});

test('sin datos válidos devuelve null', () => {
  assert.equal(summarize(null), null);
  assert.equal(summarize({}), null);
  assert.equal(summarize(fake({ date: '2026-01-01', next: '2026-01-02' }), NOW), null);
});

test('la previsión guardada solo sirve el mismo día', () => {
  const cache = { summary: summarize(fake(), NOW), offset: 3600, fetchedAt: NOW };
  assert.equal(cacheUsable(cache, NOW + 3600e3), true);
  assert.equal(cacheUsable(cache, NOW + 24 * 3600e3), false);
  assert.equal(cacheUsable(null, NOW), false);
});

test('icono del cielo: gana lo más llamativo del día', () => {
  const all = c => Array(15).fill(c);
  assert.equal(skyOf(all(0), all(5)), 'sun');
  assert.equal(skyOf(all(1), all(5)), 'sun');
  assert.equal(skyOf([...all(3).slice(0, 8), ...all(0).slice(0, 7)], all(5)), 'cloud');
  assert.equal(skyOf([...all(3).slice(0, 5), ...all(0).slice(0, 10)], all(5)), 'sun');
  assert.equal(skyOf(all(0), [...all(10), 40]), 'wind');
  assert.equal(skyOf([45, 45, 45, ...all(0)], all(5)), 'fog');
  assert.equal(skyOf([61, 63, ...all(3)], all(5)), 'rain');
  assert.equal(skyOf(all(3), all(5), true), 'rain', 'la lluvia probable del motor también cuenta');
  assert.equal(skyOf([71, 73, 61, 61], all(5), true), 'snow');
  assert.equal(skyOf([95, 71, 73, 61], all(5), true), 'storm');
  assert.equal(skyOf([], []), 'sun');
});

test('el resumen trae el cielo', () => {
  const j = fake();
  j.hourly.weather_code = j.hourly.time.map(() => 3);
  assert.equal(summarize(j, NOW).sky, 'cloud');
});
