// Outfits favoritos: conjuntos completos que la usuaria guarda desde Hoy o crea a mano.
// Se guardan como listas de ids de prenda. Funciones puras, probadas en Node.

export const MAX_FAVS = 60;
export const MAX_FAV_NAME = 40;

export const favKey = ids => [...ids].sort().join('|');

// Qué le falta a un conjunto para ser un outfit. Devuelve null si está completo.
export function favProblem(items) {
  const n = c => items.filter(i => i.cat === c).length;
  if (['top', 'bottom', 'dress', 'mid', 'coat', 'shoes'].some(c => n(c) > 1)) return 'Elige una sola prenda de cada tipo.';
  const set = n('top') === 1 && n('bottom') === 1;
  if (n('dress') && (n('top') || n('bottom'))) return 'Elige un vestido o una parte de arriba y otra de abajo, no las dos cosas.';
  if (!set && !n('dress')) {
    if (n('top')) return 'Falta una parte de abajo.';
    if (n('bottom')) return 'Falta una parte de arriba.';
    return 'Elige una parte de arriba y una de abajo, o un vestido.';
  }
  if (!n('shoes')) return 'Falta el calzado.';
  return null;
}

// Lista válida a partir de lo guardado: solo favoritos completos con prendas que existen.
export function normFavs(raw, byId) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  const keys = new Set();
  for (const f of raw) {
    if (!f || typeof f.id !== 'string' || !f.id || !Array.isArray(f.items)) continue;
    const ids = [...new Set(f.items.filter(x => typeof x === 'string' && byId.has(x)))];
    if (favProblem(ids.map(x => byId.get(x)))) continue;
    const key = favKey(ids);
    if (keys.has(key) || out.some(g => g.id === f.id)) continue;
    keys.add(key);
    out.push({ id: f.id.slice(0, 40), name: String(f.name || '').trim().slice(0, MAX_FAV_NAME) || 'Favorito', items: ids, createdAt: typeof f.createdAt === 'number' ? f.createdAt : 0 });
    if (out.length === MAX_FAVS) break;
  }
  return out;
}

// Nombre por defecto: Favorito 1, Favorito 2... sin repetir.
export function nextFavName(favs) {
  let n = favs.length + 1;
  while (favs.some(f => f.name === 'Favorito ' + n)) n++;
  return 'Favorito ' + n;
}

// Quita los favoritos que llevan alguna de estas prendas. Devuelve la lista nueva y cuántos se quitaron.
export function dropFavsWith(favs, ids) {
  const gone = new Set(ids);
  const keep = favs.filter(f => !f.items.some(x => gone.has(x)));
  return { favs: keep, removed: favs.length - keep.length };
}
