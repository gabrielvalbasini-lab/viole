// Motor de sugerencias. Portado de scoreOutfit y candidates del prototipo, sin estado global:
// todo lo que necesita llega en ctx para poder probarlo.
//
// ctx = {
//   temp,        temperatura que decide el nivel de abrigo (media del día)
//   tempMin,     temperatura que decide la chaqueta (mínima del día); si falta, se usa temp
//   rain,        true si hay lluvia probable
//   occ,         id del plan elegido (casual, trabajo... o uno creado por la usuaria)
//   occName,     nombre del plan para la explicación; si falta, el de serie
//   score,       { idPrenda: puntos }      aprendido con Me gusta y No me gusta
//   pair,        { 'idA~idB': puntos }     aprendido por parejas de prendas
//   worn,        { idPrenda: marcaDeTiempo } última vez que se puso
//   now,         marca de tiempo actual
//   rng,         generador de números aleatorios entre 0 y 1
//   favs,        [{ id, name, items: [idPrenda] }] outfits favoritos (opcional)
//   bonus,       { idPrenda: puntos } ventaja extra por prenda (opcional; el viaje la usa para repetir lo que ya va en la maleta)
// }
import { COLORS, OCC } from './catalog.js';

export const SCORE_LIMIT = 4;
export const PAIR_LIMIT = 3;
export const REPEAT_DAYS = 4;
export const TRIES = 500;
// Ventaja de un favorito tal cual y de un favorito al que se le añade una capa por el tiempo.
export const FAV_BONUS = 3;
export const FAV_LAYER_BONUS = 2;
const MAX_LAYER_OPTIONS = 6;
// Cuánto suma cada capa al abrigo de la base.
export const MID_WEIGHT = 0.35;
export const COAT_WEIGHT = 0.45;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const pairKey = (a, b) => [a.id, b.id].sort().join('~');
const daysSince = (ts, now) => (ts ? (now - ts) / 864e5 : 99);

export const warmthNeed = t => 1 + (25 - t) / 8;

export function tempWord(t) {
  return t <= 4 ? 'Mucho frío' : t <= 10 ? 'Frío' : t <= 15 ? 'Fresquito' : t <= 20 ? 'Templado' : t <= 25 ? 'Agradable' : t <= 30 ? 'Calor' : 'Mucho calor';
}

// Colores no neutros de un conjunto. Las prendas estampadas cuentan como neutras.
export function chromaticColors(items) {
  const set = new Set();
  for (const i of items) {
    if (i.pattern) continue;
    for (const c of i.colors) if (COLORS[c] && !COLORS[c].neutral) set.add(c);
  }
  return [...set];
}

export function hueDistance(a, b) {
  const d = Math.abs(COLORS[a].hue - COLORS[b].hue);
  return Math.min(d, 360 - d);
}

// Dos colores combinan si están cerca en el círculo de matiz o casi opuestos.
export const colorsMatch = (a, b) => { const d = hueDistance(a, b); return d < 45 || d >= 150; };

export function scoreOutfit(items, base, coat, ctx) {
  const t = ctx.temp;
  const tc = ctx.tempMin ?? t;
  let s = 0;
  const why = [];

  // Abrigo. Capas: la parte de arriba o el vestido, encima un jersey o sudadera y encima una chaqueta o abrigo.
  const mid = items.find(i => i.cat === 'mid') || null;
  const need = warmthNeed(t);
  const bw = base.reduce((a, i) => a + i.warm, 0) / base.length;
  const w = bw + (mid ? mid.warm * MID_WEIGHT : 0) + (coat ? coat.warm * COAT_WEIGHT : 0);
  const diff = Math.abs(w - need);
  s -= diff * 2.2;
  if (diff <= 0.8) why.push(t < 14 ? `abriga para ${t}°` : t >= 24 ? `es fresco para ${t}°` : `va bien para ${t}°`);
  if (tc < 14 && !coat) s -= 3;
  if (tc < 14 && !mid) s -= 2.5;
  if (tc < 8 && coat && coat.warm < 3) s -= 2;
  if (tc >= 14 && tc < 20 && mid && coat) s -= 2;
  if (tc >= 14 && tc < 20 && !mid && !coat) s -= 1;
  if (mid && tc >= 20) s -= 3;
  if (coat && tc >= 22 && !ctx.rain) s -= 4;
  if (ctx.rain && coat) { s += 1; why.push('lleva chaqueta por si llueve'); }

  // Plan
  let mism = 0;
  for (const i of items) {
    if (i === coat) continue;
    // El jersey no suma por servir para el plan, para no ganar siempre a la chaqueta; sí resta si no sirve.
    if (i.occ.includes(ctx.occ)) s += i === mid ? 0 : 1; else { mism++; s -= 2; }
  }
  const occName = ctx.occName ?? OCC[ctx.occ];
  if (!mism && occName) why.push('sirve para ' + occName.toLowerCase());

  // Color
  const chrom = chromaticColors(items);
  if (!chrom.length) { s += 1; why.push('va todo en colores neutros'); }
  else {
    if (chrom.length > 2) s -= 4;
    let clash = false;
    for (let a = 0; a < chrom.length; a++) {
      for (let b = a + 1; b < chrom.length; b++) {
        const d = hueDistance(chrom[a], chrom[b]);
        if (d < 45) s += 0.6; else if (d >= 150) s += 0.3; else { s -= 2.5; clash = true; }
      }
    }
    if (chrom.length === 1) { s += 0.5; why.push('combina ' + chrom[0] + ' con neutros'); }
    else if (!clash && chrom.length === 2) why.push(`combina ${chrom[0]} y ${chrom[1]}` + (hueDistance(chrom[0], chrom[1]) < 45 ? ', tonos cercanos' : ', colores opuestos'));
  }
  const tb = items.filter(i => (i.cat === 'top' || i.cat === 'bottom') && !i.pattern);
  if (tb.length === 2 && tb.every(i => i.colors[0] === 'vaquero')) s -= 1.5;

  // Gustos y repeticiones
  for (const i of items) {
    s += (ctx.score[i.id] || 0) * 0.8;
    if (ctx.bonus) s += ctx.bonus[i.id] || 0;
    const d = daysSince(ctx.worn[i.id], ctx.now);
    if (d < REPEAT_DAYS) s -= (REPEAT_DAYS - d) * 1.2;
  }
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) s += (ctx.pair[pairKey(items[a], items[b])] || 0) * 1.5;

  s += ctx.rng() * 1.2;
  return { score: s, why: why.slice(0, 3) };
}

// Qué falta en el armario para poder proponer algo. Devuelve null si no falta nada.
export function missingMessage(items) {
  const has = c => items.some(i => i.cat === c);
  const set = has('top') && has('bottom');
  const need = [];
  if (!set && !has('dress')) {
    if (has('top')) need.push('una parte de abajo');
    else if (has('bottom')) need.push('una parte de arriba');
    else need.push('una parte de arriba y una de abajo, o un vestido');
  }
  if (!has('shoes')) need.push('algún calzado');
  if (!need.length) return null;
  return 'Para proponerte un outfit falta ' + need.join(' y ') + '.';
}

export function candidates(all, ctx, tries = TRIES) {
  const err = missingMessage(all);
  if (err) return { err };
  const by = c => all.filter(i => i.cat === c);
  const tops = by('top'), bots = by('bottom'), dr = by('dress'), mi = by('mid'), co = by('coat'), sh = by('shoes');
  const canSet = tops.length > 0 && bots.length > 0;
  const rnd = a => a[Math.floor(ctx.rng() * a.length)];
  const tc = ctx.tempMin ?? ctx.temp;
  const map = new Map();
  for (let n = 0; n < tries; n++) {
    const useDress = dr.length && (!canSet || ctx.rng() < 0.3);
    const base = useDress ? [rnd(dr)] : [rnd(tops), rnd(bots)];
    let mid = null;
    if (mi.length) {
      const p = tc < 14 ? 1 : tc < 20 ? 0.5 : 0;
      if (ctx.rng() < p) mid = rnd(mi);
    }
    let coat = null;
    if (co.length) {
      const p = tc < 14 ? 1 : tc < 19 ? 0.5 : (ctx.rain && tc < 24) ? 0.5 : 0;
      if (ctx.rng() < p) coat = rnd(co);
    }
    const items = [...base, mid, coat, rnd(sh)].filter(Boolean);
    const key = items.map(i => i.id).sort().join('|');
    if (map.has(key)) continue;
    const r = scoreOutfit(items, base, coat, ctx);
    map.set(key, { key, items, score: r.score, why: r.why });
  }
  addFavourites(map, ctx, { all, mi, co, tc });
  const list = [...map.values()].sort((a, b) => b.score - a.score);
  const notes = [];
  if (tc < 14 && (!co.length || !mi.length)) {
    const what = !co.length && !mi.length ? 'ningún abrigo ni jersey' : !co.length ? 'ningún abrigo' : 'ningún jersey ni sudadera';
    notes.push(`Hace frío y no tienes ${what} guardado.`);
  }
  return { list, notes };
}

// Los favoritos entran como propuestas con ventaja, pero puntuados con las mismas reglas de tiempo, plan,
// colores y repeticiones. Si al favorito le falta jersey o chaqueta y el día lo pide, se prueban también
// versiones con una capa de su armario.
function addFavourites(map, ctx, { all, mi, co, tc }) {
  if (!ctx.favs || !ctx.favs.length) return;
  const byId = new Map(all.map(i => [i.id, i]));
  for (const f of ctx.favs) {
    const its = f.items.map(id => byId.get(id));
    if (!its.length || its.some(x => !x)) continue;
    const dress = its.filter(i => i.cat === 'dress');
    const base = dress.length ? dress : its.filter(i => i.cat === 'top' || i.cat === 'bottom');
    const shoe = its.find(i => i.cat === 'shoes');
    if (!shoe || !base.length) continue;
    const fMid = its.find(i => i.cat === 'mid') || null;
    const fCoat = its.find(i => i.cat === 'coat') || null;
    const mids = fMid ? [fMid] : tc < 20 ? [null, ...mi.slice(0, MAX_LAYER_OPTIONS)] : [null];
    const coats = fCoat ? [fCoat] : (tc < 19 || (ctx.rain && tc < 24)) ? [null, ...co.slice(0, MAX_LAYER_OPTIONS)] : [null];
    for (const m of mids) {
      for (const c of coats) {
        const items = [...base, m, c, shoe].filter(Boolean);
        const key = items.map(i => i.id).sort().join('|');
        const added = (m && !fMid) || (c && !fCoat);
        const r = scoreOutfit(items, base, c, ctx);
        const score = r.score + (added ? FAV_LAYER_BONUS : FAV_BONUS);
        const why = [added ? 'es uno de tus favoritos con una capa más' : 'es uno de tus favoritos', ...r.why].slice(0, 3);
        const prev = map.get(key);
        if (!prev || !prev.fav || prev.score < score) map.set(key, { key, items, score, why, fav: f.id });
      }
    }
  }
}

// La mejor propuesta que no se haya visto todavía. Si ya se vieron todas, vuelve a empezar.
export function pickNext(list, seen) {
  let pick = list.find(o => !seen.has(o.key));
  if (!pick) { seen.clear(); pick = list[0]; }
  if (pick) seen.add(pick.key);
  return pick || null;
}

export function explain(o) {
  if (!o || !o.why.length) return 'Es lo que mejor encaja con tu armario hoy.';
  const w = o.why;
  const t = w.length === 1 ? w[0] : w.slice(0, -1).join(', ') + ' y ' + w[w.length - 1];
  return t.charAt(0).toUpperCase() + t.slice(1) + '.';
}

// Me gusta (+1) o No me gusta (-1): ajusta la puntuación de cada prenda y de cada pareja, con límites.
export function applyFeedback(state, items, delta) {
  for (const i of items) state.score[i.id] = clamp((state.score[i.id] || 0) + delta, -SCORE_LIMIT, SCORE_LIMIT);
  for (let a = 0; a < items.length; a++) {
    for (let b = a + 1; b < items.length; b++) {
      const k = pairKey(items[a], items[b]);
      state.pair[k] = clamp((state.pair[k] || 0) + delta, -PAIR_LIMIT, PAIR_LIMIT);
    }
  }
}

export function markWorn(state, items, now) {
  for (const i of items) state.worn[i.id] = now;
}
