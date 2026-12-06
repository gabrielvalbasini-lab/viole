// Viajes: un outfit para cada día con el tiempo del destino y la lista de la maleta.
// Puro (sin navegador) para probarlo en Node. Usa el mismo motor que Hoy, con dos ajustes:
// las prendas que ya van en la maleta y se pueden repetir (abajo, calzado, jersey, abrigo) tienen ventaja,
// y las de arriba y los vestidos no se repiten en días seguidos.
import { candidates, pickNext } from './engine.js';
import { SHOW_ORDER } from './catalog.js';
import { addDays, daysBetween } from './weather.js';

export const MAX_TRIP_DAYS = 14;
export const MAX_AHEAD_DAYS = 365;
// Ventaja de volver a usar algo que ya va en la maleta, por tipo.
export const REUSE = { bottom: 2, shoes: 3, mid: 2, coat: 2.5 };
// Una parte de arriba o un vestido que ya sale otro día del viaje resta TOP_REPEAT por cada día, y más si ese
// día está cerca (NEAR[0] si es el día de al lado). Así no gana siempre lo que más gusta o el favorito.
export const TOP_REPEAT = 6;
export const NEAR = [8, 4, 2];

export function tripProblem(start, end, today) {
  if (!start || !end) return 'Elige las fechas de ida y vuelta.';
  if (end < start) return 'La vuelta tiene que ser después de la ida.';
  if (end < today) return 'Ese viaje ya ha pasado.';
  if (start < today) return 'La ida no puede ser antes de hoy.';
  if (daysBetween(start, end) + 1 > MAX_TRIP_DAYS) return `Como mucho ${MAX_TRIP_DAYS} días.`;
  if (daysBetween(today, start) > MAX_AHEAD_DAYS) return 'Solo se pueden preparar viajes de este año.';
  return null;
}

// Contexto del motor para el día i: lo que sale otros días resta (arriba y vestidos)
// o suma porque ya va en la maleta (lo demás). Lo que se puso en casa antes del viaje no cuenta.
function dayCtx(base, day, i, plan) {
  const bonus = {};
  plan.forEach((ids, j) => {
    if (j === i || !ids) return;
    for (const id of ids) {
      const it = base.byId.get(id);
      if (!it) continue;
      if (REUSE[it.cat]) { bonus[id] = REUSE[it.cat]; continue; }
      bonus[id] = (bonus[id] || 0) - TOP_REPEAT - (NEAR[Math.abs(j - i) - 1] || 0);
    }
  });
  return {
    temp: day.temp, tempMin: day.tempMin, rain: day.rain,
    occ: base.occ, occName: base.occName, favs: base.favs, score: base.score, pair: base.pair,
    worn: {}, bonus, now: 0, rng: base.rng,
  };
}

const keyOf = ids => ids.slice().sort().join('|');
// La mejor propuesta que no sea exactamente igual que la de otro día (si hay alguna así).
function bestNew(list, plan, i) {
  const used = new Set(plan.filter((ids, j) => ids && j !== i).map(keyOf));
  return list.find(o => !used.has(o.key)) || list[0];
}

/**
 * Prepara el viaje. days = [{ date, temp, tempMin, rain, est }], base = { occ, occName, favs, score, pair, rng }.
 * Devuelve { err } o { days: [{ ...día, items: [ids], why }] }.
 */
export function planTrip(all, days, base) {
  const b = { ...base, byId: new Map(all.map(i => [i.id, i])) };
  const plan = days.map(() => null);
  const why = days.map(() => []);
  for (let i = 0; i < days.length; i++) {
    const r = candidates(all, dayCtx(b, days[i], i, plan));
    if (r.err) return { err: r.err };
    const o = bestNew(r.list, plan, i);
    plan[i] = o.items.map(x => x.id);
    why[i] = o.why;
  }
  return { days: days.map((d, i) => ({ ...d, items: plan[i], why: why[i] })) };
}

/** La mejor propuesta para un día con lo que llevan los demás días (por ejemplo, si cambia el tiempo). */
export function bestForDay(all, trip, i, base) {
  const b = { ...base, byId: new Map(all.map(x => [x.id, x])) };
  const plan = trip.days.map(d => d.items);
  const r = candidates(all, dayCtx(b, trip.days[i], i, plan));
  if (r.err) return { err: r.err };
  const o = bestNew(r.list, plan, i);
  return { items: o.items.map(x => x.id), why: o.why };
}

/** Otra propuesta para un día, sin repetir las ya vistas (seen: Set de claves). */
export function replanDay(all, trip, i, base, seen) {
  const b = { ...base, byId: new Map(all.map(x => [x.id, x])) };
  const plan = trip.days.map(d => d.items);
  const r = candidates(all, dayCtx(b, trip.days[i], i, plan));
  if (r.err) return { err: r.err };
  seen.add(keyOf(plan[i]));
  plan.forEach((ids, j) => { if (j !== i && ids) seen.add(keyOf(ids)); });
  const o = pickNext(r.list, seen);
  return { items: o.items.map(x => x.id), why: o.why };
}

/** Lista de la maleta: cada prenda una vez, en el orden de siempre, con los días que se usa. */
export function packingList(days, all) {
  const byId = new Map(all.map(i => [i.id, i]));
  const n = new Map();
  for (const d of days) for (const id of d.items || []) if (byId.has(id)) n.set(id, (n.get(id) || 0) + 1);
  return [...n.entries()]
    .map(([id, times]) => ({ item: byId.get(id), times }))
    .sort((a, b) => SHOW_ORDER.indexOf(a.item.cat) - SHOW_ORDER.indexOf(b.item.cat) || b.times - a.times);
}

/** Si el tiempo de un día ha cambiado lo bastante como para cambiar su outfit. */
export function weatherMoved(a, b) {
  return Math.abs(a.temp - b.temp) >= 3 || Math.abs(a.tempMin - b.tempMin) >= 3 || a.rain !== b.rain;
}

/** Viaje guardado y válido, o null. Se borra solo un día después de la vuelta. */
export function normTrip(raw, today, ids) {
  if (!raw || typeof raw !== 'object') return null;
  const okDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const p = raw.place;
  if (!p || typeof p.name !== 'string' || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
  if (!okDate(raw.start) || !okDate(raw.end) || raw.end < raw.start) return null;
  if (today && addDays(raw.end, 1) < today) return null;
  const days = Array.isArray(raw.days) ? raw.days.filter(d => d && okDate(d.date) && Number.isFinite(d.temp) && Number.isFinite(d.tempMin)).map(d => ({
    date: d.date, temp: d.temp, tempMin: d.tempMin, rain: !!d.rain, est: !!d.est,
    items: Array.isArray(d.items) ? d.items.filter(id => typeof id === 'string' && (!ids || ids.has(id))) : [],
    why: Array.isArray(d.why) ? d.why.filter(w => typeof w === 'string').slice(0, 3) : [],
  })) : [];
  if (!days.length) return null;
  return {
    place: { name: p.name.slice(0, 60), detail: typeof p.detail === 'string' ? p.detail.slice(0, 80) : '', lat: p.lat, lon: p.lon },
    start: raw.start, end: raw.end,
    occ: typeof raw.occ === 'string' ? raw.occ : 'casual',
    days,
    packed: Array.isArray(raw.packed) ? raw.packed.filter(id => typeof id === 'string' && (!ids || ids.has(id))) : [],
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}
