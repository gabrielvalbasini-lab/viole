import { test } from 'node:test';
import assert from 'node:assert/strict';
import { favProblem, normFavs, nextFavName, dropFavsWith, favKey } from '../app/js/favs.js';
import { candidates, explain } from '../app/js/engine.js';
import { sampleItems } from '../app/js/catalog.js';
import { mulberry32 } from '../app/js/color.js';

const items = sampleItems();
const byId = new Map(items.map(i => [i.id, i]));
const get = ids => ids.map(x => byId.get(x));
const ctx = (o = {}) => ({ temp: 18, rain: false, occ: 'casual', score: {}, pair: {}, worn: {}, now: 0, rng: mulberry32(7), ...o });
// e1 camiseta blanca, e3 camisa azul, e7 vaqueros, e8 pantalón negro, e11 vestido rojo, e13 abrigo negro,
// e14 zapatillas blancas, e15 botas, e16 zapatos negros, e2 jersey beige, e9 falda verde
const fav = (id, ids, name = id) => ({ id, name, items: ids });

test('dice qué le falta a un favorito', () => {
  assert.equal(favProblem(get(['e1', 'e7', 'e14'])), null);
  assert.equal(favProblem(get(['e11', 'e15'])), null);
  assert.equal(favProblem(get(['e1', 'e14'])), 'Falta una parte de abajo.');
  assert.equal(favProblem(get(['e1', 'e7'])), 'Falta el calzado.');
  assert.equal(favProblem(get(['e11', 'e1', 'e14'])), 'Elige un vestido o una parte de arriba y otra de abajo, no las dos cosas.');
  assert.equal(favProblem(get(['e1', 'e3', 'e7', 'e14'])), 'Elige una sola prenda de cada tipo.');
  assert.equal(favProblem([]), 'Elige una parte de arriba y una de abajo, o un vestido.');
});

test('normaliza los favoritos guardados y quita los que ya no sirven', () => {
  const raw = [fav('a', ['e1', 'e7', 'e14']), fav('b', ['e7', 'e1', 'e14']), fav('c', ['e1', 'zz', 'e14']), { id: 'd' }, fav('e', ['e11', 'e15'], '')];
  assert.deepEqual(normFavs(raw, byId).map(f => [f.id, f.name]), [['a', 'a'], ['e', 'Favorito']]);
});

test('nombres por defecto y borrar prendas', () => {
  assert.equal(nextFavName([{ name: 'Favorito 2' }]), 'Favorito 3');
  const r = dropFavsWith([fav('a', ['e1', 'e7', 'e14']), fav('b', ['e11', 'e15'])], ['e7']);
  assert.deepEqual(r.favs.map(f => f.id), ['b']);
  assert.equal(r.removed, 1);
});

test('un favorito que encaja sale el primero y la explicación lo dice', () => {
  const f = fav('a', ['e3', 'e8', 'e16']); // camisa azul, pantalón negro, zapatos: sirven para trabajo
  const best = candidates(items, ctx({ temp: 22, occ: 'trabajo', favs: [f] })).list[0];
  assert.equal(best.key, favKey(f.items));
  assert.equal(best.fav, 'a');
  assert.match(explain(best), /^Es uno de tus favoritos/);
});

test('un favorito que no sirve para el plan no gana', () => {
  const f = fav('a', ['e11', 'e16']); // vestido rojo y zapatos: no son de deporte
  const best = candidates(items, ctx({ temp: 18, occ: 'deporte', favs: [f] })).list[0];
  assert.notEqual(best.key, favKey(f.items));
});

test('con calor no propone un favorito con abrigo', () => {
  const f = fav('a', ['e1', 'e7', 'e13', 'e14']);
  const best = candidates(items, ctx({ temp: 31, favs: [f] })).list[0];
  assert.notEqual(best.key, favKey(f.items));
});

test('con frío al favorito sin capas se le añaden jersey y abrigo', () => {
  const f = fav('a', ['e1', 'e7', 'e14']);
  const best = candidates(items, ctx({ temp: 4, favs: [f] })).list[0];
  assert.equal(best.fav, 'a');
  const cats = best.items.map(i => i.cat);
  assert.ok(cats.includes('mid') && cats.includes('coat'), cats.join());
  assert.ok(['e1', 'e7', 'e14'].every(x => best.items.some(i => i.id === x)));
  assert.match(explain(best), /^Es uno de tus favoritos con una capa más/);
});

test('un favorito con prendas puestas hace poco baja', () => {
  const f = fav('a', ['e3', 'e8', 'e16']);
  const now = 10 * 864e5, ayer = now - 864e5;
  const worn = { e3: ayer, e8: ayer, e16: ayer };
  const best = candidates(items, ctx({ temp: 22, occ: 'trabajo', favs: [f], worn, now })).list[0];
  assert.notEqual(best.key, favKey(f.items));
});

test('un favorito con una prenda que ya no existe se ignora', () => {
  const r = candidates(items, ctx({ favs: [fav('a', ['e1', 'borrada', 'e14'])] }));
  assert.ok(r.list.every(o => !o.fav));
});
