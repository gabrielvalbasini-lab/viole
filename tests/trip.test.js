import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planTrip, replanDay, packingList, tripProblem, normTrip, weatherMoved, MAX_TRIP_DAYS, fitCounts, stepCount, assignPlans, countPlans } from '../app/js/trip.js';
import {
  addDays, daysBetween, dateRange, yearsBack, summarizeDay, estimateDays, splitTripDates, archiveURL, tripForecastURL,
} from '../app/js/weather.js';
import { mulberry32 } from '../app/js/color.js';
import { applyFeedback } from '../app/js/engine.js';
import { sampleItems } from '../app/js/catalog.js';

const base = (o = {}) => ({ occ: 'casual', occName: 'Casual', favs: [], score: {}, pair: {}, rng: mulberry32(7), ...o });
const day = (date, temp, tempMin = temp, rain = false) => ({ date, temp, tempMin, rain, est: false });

test('fechas: sumar días, contar, rangos y años atrás', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(daysBetween('2026-12-30', '2027-01-02'), 3);
  assert.deepEqual(dateRange('2026-12-12', '2026-12-14'), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.equal(yearsBack('2028-02-29', 1), '2027-02-28');
  assert.equal(yearsBack('2028-02-29', 4), '2024-02-29');
});

test('direcciones de previsión por fechas y de años anteriores', () => {
  assert.match(tripForecastURL(37.987, -1.13, '2026-12-12', '2026-12-14'), /start_date=2026-12-12&end_date=2026-12-14/);
  const u = archiveURL(37.987, -1.13, '2025-12-12', '2025-12-14');
  assert.match(u, /^https:\/\/archive-api\.open-meteo\.com/);
  assert.match(u, /latitude=37\.99/);
});

test('las fechas hasta hoy + 15 tienen previsión; las demás se estiman', () => {
  const s = splitTripDates(dateRange('2026-12-20', '2026-12-23'), '2026-12-06');
  assert.deepEqual(s.forecast, ['2026-12-20', '2026-12-21']);
  assert.deepEqual(s.estimate, ['2026-12-22', '2026-12-23']);
});

function hourly(date, temps, extra = {}) {
  const time = [], at = [], pp = [], pr = [];
  for (let h = 0; h < 24; h++) {
    time.push(`${date}T${String(h).padStart(2, '0')}:00`);
    at.push(temps(h));
    pp.push(extra.prob ? extra.prob(h) : null);
    pr.push(extra.mm ? extra.mm(h) : null);
  }
  const hourly = { time, apparent_temperature: at };
  if (extra.prob) hourly.precipitation_probability = pp;
  if (extra.mm) hourly.precipitation = pr;
  if (extra.code) hourly.weather_code = time.map((_, h) => extra.code(h));
  if (extra.wind) hourly.wind_speed_10m = time.map((_, h) => extra.wind(h));
  return { hourly };
}

test('resumen de un día: media y mínima de 8 a 22, lluvia por probabilidad o por litros', () => {
  const f = summarizeDay(hourly('2026-12-12', h => (h < 8 ? 0 : 10 + (h % 2) * 2), { prob: h => (h === 15 ? 60 : 0) }), '2026-12-12');
  assert.deepEqual(f, { temp: 11, tempMin: 10, rain: true, sky: 'rain' });
  const a = summarizeDay(hourly('2025-12-12', () => 14, { mm: h => (h === 12 ? 0.4 : 0) }), '2025-12-12');
  assert.equal(a.rain, false);
  assert.equal(summarizeDay(hourly('2025-12-12', () => 14, { mm: h => (h === 12 ? 1.2 : 0) }), '2025-12-12').rain, true);
  assert.equal(summarizeDay(hourly('2025-12-12', () => 14), '2025-12-13'), null);
});

test('estimación: media de los años anteriores y lluvia si llovió en la mitad o más', () => {
  const years = [
    hourly('2025-12-30', () => 12, { mm: () => 0.2 }),
    hourly('2024-12-30', () => 16, { mm: () => 0 }),
    null, // un año que no se pudo descargar no rompe nada
  ];
  const [d] = estimateDays(years, ['2026-12-30']);
  assert.deepEqual(d, { date: '2026-12-30', temp: 14, tempMin: 14, rain: true, sky: 'rain', est: true });
  assert.deepEqual(estimateDays([null], ['2026-12-30']), [null]);
});

test('cielo de cada día del viaje: con el código del tiempo y, si se estima, el más repetido', () => {
  const day = (date, code, extra = {}) => hourly(date, () => 5, { code: () => code, ...extra });
  assert.equal(summarizeDay(day('2026-12-12', 0), '2026-12-12').sky, 'sun');
  assert.equal(summarizeDay(day('2026-12-12', 3), '2026-12-12').sky, 'cloud');
  assert.equal(summarizeDay(day('2026-12-12', 73), '2026-12-12').sky, 'snow');
  assert.equal(summarizeDay(day('2026-12-12', 1, { wind: () => 40 }), '2026-12-12').sky, 'wind');
  assert.equal(summarizeDay(hourly('2026-12-12', () => 5), '2026-12-12').sky, null);
  const years = [day('2025-12-30', 3), day('2024-12-30', 0), day('2023-12-30', 3)];
  assert.equal(estimateDays(years, ['2026-12-30'])[0].sky, 'cloud');
  const rainy = [day('2025-12-30', 61, { mm: () => 1 }), day('2024-12-30', 0)];
  assert.equal(estimateDays(rainy, ['2026-12-30'])[0].sky, 'rain');
  assert.match(tripForecastURL(37.98, -1.13, '2026-12-20', '2026-12-21'), /weather_code%2Cwind_speed_10m/);
  assert.match(archiveURL(37.98, -1.13, '2025-12-20', '2025-12-21'), /weather_code%2Cwind_speed_10m/);
});

test('fechas del viaje: avisos', () => {
  const t = '2026-12-06';
  assert.equal(tripProblem('', '2026-12-08', t), 'Elige las fechas de ida y vuelta.');
  assert.equal(tripProblem('2026-12-10', '2026-12-08', t), 'La vuelta tiene que ser después de la ida.');
  assert.equal(tripProblem('2026-12-01', '2026-12-03', t), 'Ese viaje ya ha pasado.');
  assert.equal(tripProblem('2026-12-05', '2026-12-08', t), 'La ida no puede ser antes de hoy.');
  assert.equal(tripProblem('2026-12-10', addDays('2026-12-10', MAX_TRIP_DAYS), t), `Como mucho ${MAX_TRIP_DAYS} días.`);
  assert.equal(tripProblem('2028-01-10', '2028-01-12', t), 'Solo se pueden preparar viajes de este año.');
  assert.equal(tripProblem('2026-12-12', '2026-12-15', t), null);
});

test('un outfit por día que sigue el tiempo de cada día', () => {
  const all = sampleItems();
  const byId = new Map(all.map(i => [i.id, i]));
  const days = [day('2026-12-12', 26, 22), day('2026-12-13', 6, 3, true)];
  const r = planTrip(all, days, base());
  assert.equal(r.days.length, 2);
  const cats = d => d.items.map(id => byId.get(id).cat);
  assert.ok(!cats(r.days[0]).includes('coat'), 'con calor, sin abrigo');
  assert.ok(cats(r.days[1]).includes('coat'), 'con frío, abrigo');
  assert.equal(r.days[1].date, '2026-12-13');
});

test('repite abajo y calzado para llevar menos, y no repite arriba en días seguidos', () => {
  const all = sampleItems();
  const byId = new Map(all.map(i => [i.id, i]));
  const days = dateRange('2026-12-12', '2026-12-15').map(d => day(d, 17, 15));
  const r = planTrip(all, days, base());
  const of = cat => r.days.map(d => d.items.find(id => ['top', 'dress'].includes(cat) ? ['top', 'dress'].includes(byId.get(id).cat) : byId.get(id).cat === cat));
  const tops = of('top');
  for (let i = 1; i < tops.length; i++) assert.notEqual(tops[i], tops[i - 1]);
  const shoes = new Set(of('shoes'));
  assert.ok(shoes.size <= 2, 'como mucho dos calzados en cuatro días');
  const list = packingList(r.days, all);
  const pieces = new Set(r.days.flatMap(d => d.items));
  assert.equal(list.length, pieces.size);
  assert.ok(list.length < r.days.reduce((a, d) => a + d.items.length, 0), 'la maleta lleva menos prendas que la suma de los días');
});

test('otra propuesta para un día cambia ese día', () => {
  const all = sampleItems();
  const days = dateRange('2026-12-12', '2026-12-13').map(d => day(d, 17, 15));
  const trip = planTrip(all, days, base());
  const seen = new Set();
  const o = replanDay(all, trip, 1, base(), seen);
  assert.notDeepEqual(o.items.slice().sort(), trip.days[1].items.slice().sort());
});

test('sin ropa suficiente avisa', () => {
  const r = planTrip([], [day('2026-12-12', 15)], base());
  assert.match(r.err, /falta/);
});

test('el tiempo cambia de verdad con 3 grados o con lluvia', () => {
  assert.equal(weatherMoved(day('x', 15, 12), day('x', 16, 13)), false);
  assert.equal(weatherMoved(day('x', 15, 12), day('x', 18, 12)), true);
  assert.equal(weatherMoved(day('x', 15, 12), day('x', 15, 12, true)), true);
});

test('viaje guardado: limpia lo que no vale y se olvida pasado un día de la vuelta', () => {
  const raw = {
    place: { name: 'Murcia', detail: 'Región de Murcia, España', lat: 37.98, lon: -1.13 },
    start: '2026-12-12', end: '2026-12-13', occ: 'casual', updatedAt: 5,
    days: [{ date: '2026-12-12', temp: 17, tempMin: 12, rain: 0, items: ['e1', 'zz', 3] }, { date: 'mal' }],
    packed: ['e1', 'zz'],
  };
  const ids = new Set(['e1']);
  const t = normTrip(raw, '2026-12-06', ids);
  assert.deepEqual(t.days, [{ date: '2026-12-12', occ: 'casual', temp: 17, tempMin: 12, rain: false, est: false, sky: null, items: ['e1'], why: [] }]);
  assert.deepEqual(t.packed, ['e1']);
  assert.ok(normTrip(raw, '2026-12-14', ids));
  assert.equal(normTrip(raw, '2026-12-15', ids), null);
  assert.equal(normTrip({ ...raw, place: null }, '2026-12-06'), null);
  assert.equal(normTrip(null), null);
});

test('aunque haya un favorito que gusta mucho, no sale lo mismo todos los días', () => {
  const all = sampleItems();
  const byId = new Map(all.map(i => [i.id, i]));
  const top = all.find(i => i.cat === 'top'), bot = all.find(i => i.cat === 'bottom'), sh = all.find(i => i.cat === 'shoes');
  const st = { score: {}, pair: {} };
  applyFeedback(st, [top, bot, sh], 1);
  applyFeedback(st, [top, bot, sh], 1);
  const favs = [{ id: 'f', name: 'F', items: [top.id, bot.id, sh.id] }];
  const days = dateRange('2026-12-12', '2026-12-16').map(d => day(d, 16, 12));
  for (let seed = 1; seed <= 20; seed++) {
    const r = planTrip(all, days, base({ favs, score: st.score, pair: st.pair, rng: mulberry32(seed) }));
    const keys = r.days.map(d => d.items.slice().sort().join('|'));
    assert.equal(new Set(keys).size, keys.length, 'ningún día igual que otro');
    const tops = r.days.map(d => d.items.find(id => ['top', 'dress'].includes(byId.get(id).cat)));
    for (let i = 1; i < tops.length; i++) assert.notEqual(tops[i], tops[i - 1], 'la misma parte de arriba dos días seguidos');
    assert.ok(tops.filter(t => t === top.id).length <= 2, 'el favorito como mucho dos veces en cinco días');
  }
});

test('varios planes: ajustar días, pasar días de un plan a otro y repartirlos', () => {
  let c = fitCounts([], 4, 'casual');
  assert.deepEqual(c, [{ occ: 'casual', days: 4 }]);
  c = stepCount(c, 'elegante', 1, 'casual');
  assert.deepEqual(c, [{ occ: 'casual', days: 3 }, { occ: 'elegante', days: 1 }]);
  c = stepCount(c, 'deporte', 1, 'casual');
  assert.deepEqual(c, [{ occ: 'casual', days: 2 }, { occ: 'elegante', days: 1 }, { occ: 'deporte', days: 1 }]);
  assert.deepEqual(stepCount(c, 'deporte', -1, 'casual'), [{ occ: 'casual', days: 3 }, { occ: 'elegante', days: 1 }]);
  // el único plan no se puede quedar sin días
  assert.deepEqual(stepCount([{ occ: 'casual', days: 2 }], 'casual', -1, 'casual'), [{ occ: 'casual', days: 2 }]);
  // si el viaje se acorta, se quitan primero de los otros planes
  assert.deepEqual(fitCounts(c, 2, 'casual'), [{ occ: 'casual', days: 2 }]);
  assert.deepEqual(fitCounts(c, 3, 'casual'), [{ occ: 'casual', days: 2 }, { occ: 'elegante', days: 1 }]);
  assert.deepEqual(fitCounts(c, 6, 'casual'), [{ occ: 'casual', days: 4 }, { occ: 'elegante', days: 1 }, { occ: 'deporte', days: 1 }]);
  const a = assignPlans(5, [{ occ: 'casual', days: 3 }, { occ: 'elegante', days: 1 }, { occ: 'deporte', days: 1 }]);
  assert.equal(a.length, 5);
  assert.deepEqual(countPlans(a.map(occ => ({ occ }))).sort((x, y) => x.occ.localeCompare(y.occ)),
    [{ occ: 'casual', days: 3 }, { occ: 'deporte', days: 1 }, { occ: 'elegante', days: 1 }]);
  assert.ok(a.indexOf('elegante') > 0 && a.indexOf('elegante') < 4, 'el plan de un día no cae en la ida ni en la vuelta');
});

test('cada día usa su plan', () => {
  const all = sampleItems();
  const byId = new Map(all.map(i => [i.id, i]));
  const days = [{ ...day('2026-12-12', 18, 14), occ: 'deporte' }, { ...day('2026-12-13', 18, 14), occ: 'elegante' }];
  const r = planTrip(all, days, base({ names: { deporte: 'Deporte', elegante: 'Elegante' } }));
  const fits = (d, occ) => d.items.map(id => byId.get(id)).filter(i => i.cat !== 'coat').filter(i => i.occ.includes(occ)).length;
  assert.ok(fits(r.days[0], 'deporte') >= 2, 'el día de deporte lleva ropa de deporte');
  assert.ok(fits(r.days[1], 'elegante') >= 2, 'el día elegante lleva ropa elegante');
  assert.equal(r.days[0].occ, 'deporte');
});

test('con ropa en el destino, la usa y no la mete en la maleta', () => {
  const all = sampleItems();
  const shoesThere = all.filter(i => i.cat === 'shoes').slice(0, 1).map(i => i.id);
  const bottomsThere = all.filter(i => i.cat === 'bottom').slice(0, 1).map(i => i.id);
  const there = new Set([...shoesThere, ...bottomsThere]);
  const days = dateRange('2026-12-12', '2026-12-14').map(d => day(d, 17, 15));
  let uses = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const r = planTrip(all, days, base({ there, rng: mulberry32(seed) }));
    const list = packingList(r.days, all, there);
    for (const x of list) assert.equal(x.there, there.has(x.item.id));
    uses += list.filter(x => x.there).length;
  }
  assert.ok(uses >= 10, 'casi siempre usa algo de lo que ya está allí');
});
