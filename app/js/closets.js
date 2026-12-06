// Armarios: la ropa puede estar en más de un sitio (por ejemplo, Madrid y Murcia). Cada prenda guarda el id
// de su armario en loc; si no lo tiene o ese armario ya no existe, está en el primero.
// Funciones puras: devuelven copias y un texto de error para la usuaria si algo no se puede hacer.

export const MAX_CLOSETS = 4;
export const MAX_CLOSET_NAME = 20;
export const defaultClosets = () => [{ id: 'casa', name: 'Casa' }];

const clean = n => String(n ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_CLOSET_NAME);
const taken = (list, name, except) => list.some(c => c.id !== except && c.name.toLowerCase() === name.toLowerCase());

export function normClosets(raw) {
  const out = [];
  if (Array.isArray(raw)) {
    for (const c of raw) {
      if (!c || typeof c.id !== 'string' || !c.id || c.id.length > 40) continue;
      const name = clean(c.name);
      if (!name || out.some(x => x.id === c.id) || taken(out, name)) continue;
      const place = normPlace(c.place);
      out.push(place ? { id: c.id, name, place } : { id: c.id, name });
      if (out.length === MAX_CLOSETS) break;
    }
  }
  return out.length ? out : defaultClosets();
}

/** Armario de una prenda. */
export function locOf(item, closets) {
  return closets.some(c => c.id === item.loc) ? item.loc : closets[0].id;
}
/** Prendas de un armario. */
export function itemsIn(items, id, closets) {
  return items.filter(i => locOf(i, closets) === id);
}
/** Un armario que exista: el pedido si existe, si no el primero. */
export function validCloset(id, closets) {
  return closets.some(c => c.id === id) ? id : closets[0].id;
}

export function addCloset(closets, rawName, id) {
  const name = clean(rawName);
  if (!name) return { err: 'Escribe un nombre para el armario.' };
  if (closets.length >= MAX_CLOSETS) return { err: `Puedes tener hasta ${MAX_CLOSETS} armarios.` };
  if (taken(closets, name)) return { err: 'Ya hay un armario con ese nombre.' };
  return { closets: [...closets, { id, name }] };
}

export function renameCloset(closets, id, rawName) {
  const name = clean(rawName);
  if (!name) return { err: 'Escribe un nombre para el armario.' };
  if (taken(closets, name, id)) return { err: 'Ya hay un armario con ese nombre.' };
  return { closets: closets.map(c => (c.id === id ? { ...c, name } : c)) };
}

/** Quita un armario. Su ropa pasa al primer armario que queda. */
export function removeCloset(closets, items, id) {
  if (closets.length <= 1) return { err: 'Tiene que quedar al menos un armario.' };
  const rest = closets.filter(c => c.id !== id);
  const fallback = rest[0];
  const changed = items.filter(i => locOf(i, closets) === id).map(i => ({ ...i, loc: fallback.id }));
  return { closets: rest, changed, fallback };
}

/* ---------- dónde está cada armario ---------- */
// Cada armario puede tener una ciudad (opcional). Con ella, la app elige sola el armario donde estás
// y sabe si el destino de un viaje tiene ropa.
export const NEAR_KM = 40;

export function normPlace(p) {
  if (!p || typeof p.name !== 'string' || !p.name.trim() || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return null;
  if (Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return null;
  return { name: p.name.trim().slice(0, 60), lat: p.lat, lon: p.lon };
}

/** Distancia en km entre dos puntos (fórmula del semiverseno). */
export function distanceKm(a, b) {
  const r = x => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** El armario con ciudad más cercano a un punto, si está a menos de NEAR_KM; si no, null. */
export function nearestCloset(closets, pos, maxKm = NEAR_KM) {
  let best = null, bestKm = Infinity;
  for (const c of closets) {
    if (!c.place) continue;
    const km = distanceKm(c.place, pos);
    if (km < bestKm) { best = c; bestKm = km; }
  }
  return best && bestKm <= maxKm ? best.id : null;
}

export function setClosetPlace(closets, id, place) {
  const p = place ? normPlace(place) : null;
  return closets.map(c => {
    if (c.id !== id) return c;
    const { place: _, ...rest } = c;
    return p ? { ...rest, place: p } : rest;
  });
}
