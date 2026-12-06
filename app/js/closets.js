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
      out.push({ id: c.id, name });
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
