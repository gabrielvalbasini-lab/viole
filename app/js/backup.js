// Copia de seguridad: el armario completo, fotos incluidas, en un único archivo JSON.
// Las fotos viajan como data URL. Estas funciones no tocan el navegador y se prueban en Node.
import { CATS, OCC, COLORS } from './catalog.js';

export const BACKUP_APP = 'quemepongo';
export const BACKUP_VERSION = 1;
const STATE_FIELDS = ['score', 'pair', 'worn', 'occ', 'last'];

export function buildBackup(items, state, now = new Date()) {
  const st = {};
  STATE_FIELDS.forEach(k => { if (state[k] !== undefined) st[k] = state[k]; });
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: now.toISOString(),
    items: items.map(i => ({
      id: i.id, name: i.name, cat: i.cat, colors: i.colors, pattern: !!i.pattern, warm: i.warm, occ: i.occ,
      example: !!i.example, createdAt: i.createdAt || 0, photo: i.photo || null, thumb: i.thumb || null,
    })),
    state: st,
  };
}

export function backupFileName(now = new Date()) {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return `que-me-pongo-${d}.json`;
}

const isDataImage = v => typeof v === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(v);
const numMap = (o, lim) => {
  const out = {};
  if (o && typeof o === 'object') {
    for (const [k, v] of Object.entries(o)) if (typeof v === 'number' && isFinite(v)) out[String(k)] = lim ? Math.max(-lim, Math.min(lim, v)) : v;
  }
  return out;
};

/**
 * Comprueba y limpia una copia. Devuelve { items, state, skipped } o lanza un Error con un texto para la usuaria.
 * Las fotos se devuelven todavía como data URL.
 */
export function parseBackup(text) {
  let data;
  try { data = typeof text === 'string' ? JSON.parse(text) : text; } catch (e) { throw new Error('El archivo no es una copia válida.'); }
  if (!data || data.app !== BACKUP_APP || !Array.isArray(data.items)) throw new Error('El archivo no es una copia de Qué me pongo.');
  if (data.version > BACKUP_VERSION) throw new Error('La copia es de una versión más nueva de la app. Actualiza la app y vuelve a probar.');
  const items = [];
  let skipped = 0;
  const ids = new Set();
  for (const r of data.items) {
    if (!r || !CATS[r.cat]) { skipped++; continue; }
    const colors = (Array.isArray(r.colors) ? r.colors : r.color ? [r.color] : []).filter(c => COLORS[c]).slice(0, 3);
    const occ = (Array.isArray(r.occ) ? r.occ : []).filter(o => OCC[o]);
    if ((!colors.length && !r.pattern) || !occ.length) { skipped++; continue; }
    let id = typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : null;
    if (!id || ids.has(id)) id = 'i' + items.length + '_' + Math.random().toString(36).slice(2, 7);
    ids.add(id);
    items.push({
      id,
      name: String(r.name || '').slice(0, 40) || CATS[r.cat],
      cat: r.cat,
      colors,
      pattern: !!r.pattern,
      warm: [1, 2, 3].includes(r.warm) ? r.warm : 2,
      occ,
      example: !!r.example,
      createdAt: typeof r.createdAt === 'number' ? r.createdAt : 0,
      photo: isDataImage(r.photo) ? r.photo : null,
      thumb: isDataImage(r.thumb) ? r.thumb : isDataImage(r.photo) ? r.photo : null,
    });
  }
  const s = data.state || {};
  const state = {
    score: numMap(s.score, 4),
    pair: numMap(s.pair, 3),
    worn: numMap(s.worn),
  };
  if (OCC[s.occ]) state.occ = s.occ;
  if (s.last && CATS[s.last.cat]) state.last = { cat: s.last.cat, warm: [1, 2, 3].includes(s.last.warm) ? s.last.warm : 2, occ: (s.last.occ || []).filter(o => OCC[o]) };
  if (state.last && !state.last.occ.length) state.last.occ = ['casual'];
  return { items, state, skipped };
}
