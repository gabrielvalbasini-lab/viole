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
// Ropa que ya está en el destino (otro armario): no ocupa maleta, así que tiene un poco de ventaja.
export const THERE_BONUS = 1.5;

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
  if (base.there) for (const id of base.there) bonus[id] = (bonus[id] || 0) + THERE_BONUS;
  const occ = day.occ || base.occ;
  return {
    temp: day.temp, tempMin: day.tempMin, rain: day.rain,
    occ, occName: (base.names && base.names[occ]) ?? base.occName, favs: base.favs, score: base.score, pair: base.pair,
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
 * Prepara el viaje. days = [{ date, temp, tempMin, rain, est, occ }], base = { occ, names, favs, score, pair, rng }.
 * Cada día usa su plan (occ); si no tiene, el de base. names: { idPlan: nombre } para la explicación.
 * all es la ropa que se puede usar: la que se lleva y, si hay, la que ya está allí (base.there: Set de ids).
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

/**
 * Lista de la maleta: cada prenda una vez, en el orden de siempre, con los días que se usa.
 * Las que ya están en el destino (there) van marcadas y no hay que meterlas.
 */
export function packingList(days, all, there = new Set()) {
  const byId = new Map(all.map(i => [i.id, i]));
  const n = new Map();
  for (const d of days) for (const id of d.items || []) if (byId.has(id)) n.set(id, (n.get(id) || 0) + 1);
  return [...n.entries()]
    .map(([id, times]) => ({ item: byId.get(id), times, there: there.has(id) }))
    .sort((a, b) => SHOW_ORDER.indexOf(a.item.cat) - SHOW_ORDER.indexOf(b.item.cat) || b.times - a.times);
}

/* ---------- varios planes en un viaje ---------- */
// counts = [{ occ, days }]. La suma siempre es el número de días del viaje.

/** Ajusta los días por plan a n días en total: lo que sobra o falta se quita o se pone en el plan principal. */
export function fitCounts(counts, n, main) {
  const c = counts.map(x => ({ ...x, days: Math.max(0, x.days | 0) })).filter(x => x.days > 0 || x.occ === main);
  if (!c.some(x => x.occ === main)) c.unshift({ occ: main, days: 0 });
  let sum = c.reduce((a, x) => a + x.days, 0);
  const m = c.find(x => x.occ === main);
  if (sum < n) { m.days += n - sum; sum = n; }
  // Sobran días: se quitan primero de los otros planes, del último al primero, y al final del principal.
  for (let k = c.length - 1; sum > n && k >= 0; k--) {
    if (c[k] === m) continue;
    const take = Math.min(c[k].days, sum - n);
    c[k].days -= take; sum -= take;
  }
  if (sum > n) m.days -= sum - n;
  return c.filter(x => x.days > 0);
}

/** Un día más para un plan (se quita del plan con más días) o uno menos (se da al plan principal). */
export function stepCount(counts, occ, delta, main) {
  const c = counts.map(x => ({ ...x }));
  let me = c.find(x => x.occ === occ);
  if (!me) { me = { occ, days: 0 }; c.push(me); }
  if (delta > 0) {
    const from = c.filter(x => x !== me && x.days > 0).sort((a, b) => b.days - a.days)[0];
    if (!from) return counts;
    from.days--; me.days++;
  } else {
    if (me.days <= 0) return counts;
    let to = c.find(x => x.occ === main && x !== me) || c.filter(x => x !== me).sort((a, b) => b.days - a.days)[0];
    if (!to && occ !== main) { to = { occ: main, days: 0 }; c.push(to); }
    if (!to) return counts; // es el único plan: no se puede quitar
    me.days--; to.days++;
  }
  return c.filter(x => x.days > 0);
}

/**
 * Reparte los planes entre los días: los planes con pocos días se colocan repartidos por el viaje
 * (por ejemplo, Elegante a mitad) y el resto de días se queda para el plan con más días.
 */
export function assignPlans(n, counts) {
  const out = Array(n).fill(null);
  const order = [...counts].sort((a, b) => a.days - b.days);
  const main = order[order.length - 1];
  for (const { occ, days } of order.slice(0, -1)) {
    for (let k = 0; k < days; k++) {
      const target = Math.floor(((k + 0.5) * n) / days);
      let best = -1;
      for (let d = 0; d < n; d++) if (out[d] === null && (best < 0 || Math.abs(d - target) < Math.abs(best - target))) best = d;
      if (best >= 0) out[best] = occ;
    }
  }
  return out.map(x => x ?? (main ? main.occ : null));
}

/** Días por plan a partir de los días, en el orden en que aparecen. */
export function countPlans(days) {
  const m = new Map();
  for (const d of days) if (d.occ) m.set(d.occ, (m.get(d.occ) || 0) + 1);
  return [...m.entries()].map(([occ, n]) => ({ occ, days: n }));
}

/** Si el tiempo de un día ha cambiado lo bastante como para cambiar su outfit. */
export function weatherMoved(a, b) {
  return Math.abs(a.temp - b.temp) >= 3 || Math.abs(a.tempMin - b.tempMin) >= 3 || a.rain !== b.rain;
}

/** Viaje guardado y válido, o null. Se borra solo un día después de la vuelta. */
const SKIES = ['sun', 'cloud', 'rain', 'storm', 'snow', 'fog', 'wind'];
export function normTrip(raw, today, ids) {
  if (!raw || typeof raw !== 'object') return null;
  const okDate = d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d);
  const p = raw.place;
  if (!p || typeof p.name !== 'string' || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
  if (!okDate(raw.start) || !okDate(raw.end) || raw.end < raw.start) return null;
  if (today && addDays(raw.end, 1) < today) return null;
  const occ = typeof raw.occ === 'string' ? raw.occ : 'casual';
  const days = Array.isArray(raw.days) ? raw.days.filter(d => d && okDate(d.date) && Number.isFinite(d.temp) && Number.isFinite(d.tempMin)).map(d => ({
    date: d.date, occ: typeof d.occ === 'string' ? d.occ : occ, temp: d.temp, tempMin: d.tempMin, rain: !!d.rain, est: !!d.est,
    sky: SKIES.includes(d.sky) ? d.sky : null,
    items: Array.isArray(d.items) ? d.items.filter(id => typeof id === 'string' && (!ids || ids.has(id))) : [],
    why: Array.isArray(d.why) ? d.why.filter(w => typeof w === 'string').slice(0, 3) : [],
  })) : [];
  if (!days.length) return null;
  return {
    from: typeof raw.from === 'string' ? raw.from : null,
    there: typeof raw.there === 'string' ? raw.there : null,
    place: { name: p.name.slice(0, 60), detail: typeof p.detail === 'string' ? p.detail.slice(0, 80) : '', lat: p.lat, lon: p.lon },
    start: raw.start, end: raw.end,
    occ,
    days,
    packed: Array.isArray(raw.packed) ? raw.packed.filter(id => typeof id === 'string' && (!ids || ids.has(id))) : [],
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0,
  };
}
