import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  scoreOutfit, candidates, pickNext, applyFeedback, markWorn, missingMessage, chromaticColors,
  colorsMatch, warmthNeed, explain, pairKey, SCORE_LIMIT, PAIR_LIMIT,
} from '../app/js/engine.js';
import { mulberry32 } from '../app/js/color.js';
import { sampleItems } from '../app/js/catalog.js';

const NOW = Date.UTC(2026, 11, 6, 9);
const ctx = (o = {}) => ({ temp: 18, rain: false, occ: 'casual', score: {}, pair: {}, worn: {}, now: NOW, rng: () => 0, ...o });
const it = (id, cat, colors, warm = 2, occ = ['casual'], extra = {}) => ({ id, name: id, cat, colors: [].concat(colors), warm, occ, pattern: false, ...extra });

const top = it('t', 'top', 'blanco');
const bot = it('b', 'bottom', 'negro');
const shoe = it('s', 'shoes', 'negro');
const coat = it('c', 'coat', 'gris', 3);
const s = (items, base, c, o) => scoreOutfit(items, base, c, ctx(o)).score;

test('nivel de abrigo necesario sigue la fórmula 1 + (25 - t) / 8', () => {
  assert.equal(warmthNeed(25), 1);
  assert.equal(warmthNeed(9), 3);
});

test('con frío, sin chaqueta puntúa peor que con chaqueta', () => {
  const o = { temp: 6 };
  assert.ok(s([top, bot, shoe, coat], [top, bot], coat, o) > s([top, bot, shoe], [top, bot], null, o));
});

test('con calor y sin lluvia, la chaqueta penaliza', () => {
  const o = { temp: 27 };
  const light = [it('t', 'top', 'blanco', 1), it('b', 'bottom', 'negro', 1)];
  assert.ok(s([...light, shoe], light, null, o) > s([...light, shoe, coat], light, coat, o));
});

test('la chaqueta se decide con la mínima si se conoce', () => {
  const base = [it('t', 'top', 'blanco', 1), it('b', 'bottom', 'negro', 1)];
  const lightCoat = it('c', 'coat', 'gris', 1);
  const o = { temp: 20, tempMin: 10 };
  assert.ok(s([...base, shoe, lightCoat], base, lightCoat, o) > s([...base, shoe], base, null, o));
});

test('con lluvia la chaqueta suma', () => {
  const a = scoreOutfit([top, bot, shoe, coat], [top, bot], coat, ctx({ temp: 16, rain: true }));
  const b = scoreOutfit([top, bot, shoe, coat], [top, bot], coat, ctx({ temp: 16, rain: false }));
  assert.ok(a.score > b.score);
  assert.ok(a.why.includes('lleva chaqueta por si llueve'));
});

test('el plan suma por prenda que sirve y resta por la que no', () => {
  const work = it('w', 'top', 'blanco', 2, ['trabajo']);
  assert.ok(s([top, bot, shoe], [top, bot], null) > s([work, bot, shoe], [work, bot], null));
  assert.equal(s([top, bot, shoe], [top, bot], null) - s([work, bot, shoe], [work, bot], null), 3);
});

test('colores: neutros siempre bien, máximo dos no neutros, choques penalizan', () => {
  const r = it('r', 'top', 'rojo'), g = it('g', 'bottom', 'verde'), o = it('o', 'bottom', 'naranja');
  const y = it('y', 'shoes', 'amarillo');
  assert.ok(colorsMatch('rojo', 'naranja'));
  assert.ok(colorsMatch('naranja', 'azul'));    // casi opuestos (173 grados)
  assert.ok(!colorsMatch('rojo', 'amarillo'));  // 52 grados
  assert.ok(s([r, o, shoe], [r, o], null) > s([r, it('y2', 'bottom', 'amarillo'), shoe], [r, it('y2', 'bottom', 'amarillo')], null));
  assert.ok(s([r, g, shoe], [r, g], null) > s([r, g, y], [r, g], null)); // tres colores no neutros
  const why = scoreOutfit([top, bot, shoe], [top, bot], null, ctx()).why;
  assert.ok(why.includes('va todo en colores neutros'));
});

test('las prendas estampadas cuentan como neutras', () => {
  const p = it('p', 'top', ['rojo', 'amarillo', 'verde'], 2, ['casual'], { pattern: true });
  assert.deepEqual(chromaticColors([p, bot, shoe]), []);
  assert.deepEqual(chromaticColors([it('r', 'top', ['rojo', 'negro']), bot]), ['rojo']);
});

test('doble vaquero penaliza', () => {
  const vt = it('vt', 'top', 'vaquero'), vb = it('vb', 'bottom', 'vaquero');
  assert.ok(s([top, vb, shoe], [top, vb], null) > s([vt, vb, shoe], [vt, vb], null));
});

test('prendas usadas hace menos de 4 días penalizan, más antiguas no', () => {
  const recent = { [top.id]: NOW - 864e5 };
  const old = { [top.id]: NOW - 5 * 864e5 };
  const base = s([top, bot, shoe], [top, bot], null);
  assert.ok(s([top, bot, shoe], [top, bot], null, { worn: recent }) < base);
  assert.equal(s([top, bot, shoe], [top, bot], null, { worn: old }), base);
});

test('Me gusta y No me gusta ajustan prenda y pareja con límites', () => {
  const st = { score: {}, pair: {} };
  for (let i = 0; i < 10; i++) applyFeedback(st, [top, bot], 1);
  assert.equal(st.score.t, SCORE_LIMIT);
  assert.equal(st.pair[pairKey(top, bot)], PAIR_LIMIT);
  for (let i = 0; i < 20; i++) applyFeedback(st, [top, bot], -1);
  assert.equal(st.score.t, -SCORE_LIMIT);
  assert.equal(st.pair['b~t'], -PAIR_LIMIT);
  const liked = s([top, bot, shoe], [top, bot], null, { score: { t: 2 }, pair: { 'b~t': 1 } });
  assert.equal(liked - s([top, bot, shoe], [top, bot], null), 2 * 0.8 + 1.5);
});

test('markWorn guarda la fecha de cada prenda', () => {
  const st = { worn: {} };
  markWorn(st, [top, shoe], NOW);
  assert.deepEqual(st.worn, { t: NOW, s: NOW });
});

test('dice qué falta en vez de fallar', () => {
  assert.equal(missingMessage([]), 'Para proponerte un outfit falta una parte de arriba y una de abajo, o un vestido y algún calzado.');
  assert.equal(missingMessage([top, bot]), 'Para proponerte un outfit falta algún calzado.');
  assert.equal(missingMessage([top, shoe]), 'Para proponerte un outfit falta una parte de abajo.');
  assert.equal(missingMessage([it('d', 'dress', 'rojo'), shoe]), null);
  assert.deepEqual(candidates([top, bot], ctx()), { err: 'Para proponerte un outfit falta algún calzado.' });
});

test('candidates genera outfits válidos, ordenados y sin duplicados', () => {
  const items = sampleItems();
  for (const temp of [0, 12, 18, 30]) {
    const r = candidates(items, ctx({ temp, rng: mulberry32(temp + 1) }));
    assert.ok(r.list.length > 10);
    const keys = new Set(r.list.map(o => o.key));
    assert.equal(keys.size, r.list.length);
    for (let i = 1; i < r.list.length; i++) assert.ok(r.list[i - 1].score >= r.list[i].score);
    for (const o of r.list) {
      const cats = o.items.map(i => i.cat);
      assert.equal(cats.filter(c => c === 'shoes').length, 1);
      assert.ok(cats.includes('dress') !== (cats.includes('top') && cats.includes('bottom')));
      if (temp < 14) assert.ok(cats.includes('coat') && cats.includes('mid'), 'con frío siempre lleva jersey y abrigo');
      if (temp >= 20) assert.ok(!cats.includes('mid'), 'con calor no lleva jersey');
      assert.ok(cats.filter(c => c === 'mid').length <= 1);
      if (temp >= 24) assert.ok(!cats.includes('coat'), 'con calor sin lluvia no lleva abrigo');
    }
  }
});

test('con frío la mejor propuesta lleva prendas abrigadas y con calor ligeras', () => {
  const items = sampleItems();
  const cold = candidates(items, ctx({ temp: 2, rng: mulberry32(9) })).list[0];
  const hot = candidates(items, ctx({ temp: 31, rng: mulberry32(9) })).list[0];
  const avg = o => o.items.reduce((a, i) => a + i.warm, 0) / o.items.length;
  assert.ok(avg(cold) > avg(hot));
});

test('el plan deporte propone ropa de deporte', () => {
  const best = candidates(sampleItems(), ctx({ occ: 'deporte', temp: 18, rng: mulberry32(4) })).list[0];
  assert.ok(best.items.filter(i => i.cat !== 'coat').every(i => i.occ.includes('deporte')), best.key);
});

test('avisa si hace frío y no hay abrigos ni jerseys', () => {
  const jersey = it('j', 'mid', 'gris', 3);
  assert.deepEqual(candidates([top, bot, shoe], ctx({ temp: 5 })).notes, ['Hace frío y no tienes ningún abrigo ni jersey guardado.']);
  assert.deepEqual(candidates([top, bot, shoe, jersey], ctx({ temp: 5 })).notes, ['Hace frío y no tienes ningún abrigo guardado.']);
  assert.deepEqual(candidates([top, bot, shoe, coat], ctx({ temp: 5 })).notes, ['Hace frío y no tienes ningún jersey ni sudadera guardado.']);
  assert.deepEqual(candidates([top, bot, shoe, coat, jersey], ctx({ temp: 18 })).notes, []);
});

test('capas: con frío jersey y abrigo, templado una sola capa, con calor ninguna', () => {
  const jersey = it('j', 'mid', 'gris', 3);
  const tee = it('t', 'top', 'blanco', 1);
  const jeans = it('b', 'bottom', 'vaquero', 2);
  const all = [tee, jeans, shoe, jersey, coat];
  const best = temp => candidates(all, ctx({ temp, rng: mulberry32(3) })).list[0].items.map(i => i.cat);
  for (const temp of [2, 8, 12]) {
    const cats = best(temp);
    assert.ok(cats.includes('mid') && cats.includes('coat'), `${temp}°: ${cats}`);
  }
  const sweat = it('j2', 'mid', 'gris', 2);
  for (const temp of [15, 18]) {
    const base = [tee, jeans];
    const one = s([...base, sweat, shoe], base, null, { temp });
    assert.ok(one > s([...base, shoe], base, null, { temp }), `${temp}°: una capa mejor que ninguna`);
    assert.ok(one > s([...base, sweat, shoe, coat], base, coat, { temp }), `${temp}°: una capa mejor que dos`);
  }
  for (const temp of [24, 30]) {
    const cats = best(temp);
    assert.ok(!cats.includes('mid') && !cats.includes('coat'), `${temp}°: ${cats}`);
  }
});

test('por debajo de 8 grados prefiere abrigo a chaqueta ligera', () => {
  const jersey = it('j', 'mid', 'gris', 3);
  const denim = it('cv', 'coat', 'vaquero', 2);
  const o = { temp: 6 };
  assert.ok(s([top, bot, jersey, shoe, coat], [top, bot], coat, o) > s([top, bot, jersey, shoe, denim], [top, bot], denim, o));
});

test('con frío solo abrigo puntúa peor que jersey y abrigo', () => {
  const jersey = it('j', 'mid', 'gris', 3);
  const o = { temp: 10 };
  assert.ok(s([top, bot, jersey, shoe, coat], [top, bot], coat, o) > s([top, bot, shoe, coat], [top, bot], coat, o));
});

test('pickNext no repite propuestas hasta agotarlas', () => {
  const list = [{ key: 'a' }, { key: 'b' }];
  const seen = new Set();
  assert.equal(pickNext(list, seen).key, 'a');
  assert.equal(pickNext(list, seen).key, 'b');
  assert.equal(pickNext(list, seen).key, 'a');
  assert.equal(pickNext([], new Set()), null);
});

test('explain resume en una línea', () => {
  assert.equal(explain({ why: ['va bien para 18°', 'combina rojo con neutros'] }), 'Va bien para 18° y combina rojo con neutros.');
  assert.equal(explain({ why: ['abriga para 9°', 'sirve para trabajo', 'va todo en colores neutros'] }), 'Abriga para 9°, sirve para trabajo y va todo en colores neutros.');
  assert.equal(explain({ why: ['sirve para casual', 'combina naranja y azul, colores opuestos'] }), 'Sirve para casual y combina naranja y azul, colores opuestos.');
  assert.ok(!explain({ why: [] }).includes('\n'));
});
