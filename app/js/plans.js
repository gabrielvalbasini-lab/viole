// Planes editables (Casual, Trabajo...). Las prendas guardan el id del plan, así que renombrar no las toca.
// Funciones puras: devuelven copias y un texto de error para la usuaria si algo no se puede hacer.
import { OCC } from './catalog.js';

export const MAX_PLANS = 8;
export const MAX_PLAN_NAME = 20;
export const defaultPlans = () => Object.entries(OCC).map(([id, name]) => ({ id, name }));

const clean = n => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_PLAN_NAME);
const taken = (plans, name, except) => plans.some(p => p.id !== except && p.name.toLowerCase() === name.toLowerCase());

// Lista válida a partir de lo guardado; si no hay nada usable, los planes de siempre.
export function normPlans(raw) {
  const out = [];
  if (Array.isArray(raw)) {
    for (const p of raw) {
      if (!p || typeof p.id !== 'string' || !p.id || p.id.length > 40) continue;
      const name = clean(p.name);
      if (!name || out.some(q => q.id === p.id) || taken(out, name)) continue;
      out.push({ id: p.id, name });
      if (out.length === MAX_PLANS) break;
    }
  }
  return out.length ? out : defaultPlans();
}

export function addPlan(plans, rawName, id) {
  const name = clean(rawName);
  if (!name) return { err: 'Escribe un nombre para el plan.' };
  if (plans.length >= MAX_PLANS) return { err: `Puedes tener hasta ${MAX_PLANS} planes.` };
  if (taken(plans, name)) return { err: 'Ya hay un plan con ese nombre.' };
  return { plans: [...plans, { id, name }] };
}

export function renamePlan(plans, id, rawName) {
  const name = clean(rawName);
  if (!name) return { err: 'Escribe un nombre para el plan.' };
  if (taken(plans, name, id)) return { err: 'Ya hay un plan con ese nombre.' };
  return { plans: plans.map(p => (p.id === id ? { ...p, name } : p)) };
}

// Quita un plan. Las prendas que solo servían para él pasan al primer plan que queda.
export function removePlan(plans, items, id) {
  if (plans.length <= 1) return { err: 'Tiene que quedar al menos un plan.' };
  const rest = plans.filter(p => p.id !== id);
  const fallback = rest[0];
  const changed = [];
  let moved = 0;
  for (const i of items) {
    if (!i.occ.includes(id)) continue;
    let occ = i.occ.filter(o => o !== id);
    if (!occ.length) { occ = [fallback.id]; moved++; }
    changed.push({ ...i, occ });
  }
  return { plans: rest, changed, moved, fallback };
}
