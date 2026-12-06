import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, parseBackup, backupFileName } from '../app/js/backup.js';
import { defaultPlans } from '../app/js/plans.js';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const item = (o = {}) => ({ id: 'a', name: 'Jersey', cat: 'top', colors: ['rojo'], pattern: false, warm: 3, occ: ['casual'], example: false, createdAt: 5, photo: PHOTO, thumb: PHOTO, ...o });

test('ida y vuelta conserva prendas, fotos y aprendizaje', () => {
  const state = { score: { a: 2 }, pair: { 'a~b': -1 }, worn: { a: 123 }, occ: 'trabajo', last: { cat: 'top', warm: 3, occ: ['casual'] }, theme: 'dark' };
  const json = JSON.stringify(buildBackup([item()], state, new Date('2026-12-06T10:00:00Z')));
  const r = parseBackup(json);
  assert.deepEqual(r.items, [item()]);
  assert.deepEqual(r.state, { score: { a: 2 }, pair: { 'a~b': -1 }, worn: { a: 123 }, plans: defaultPlans(), favs: [], trip: null, closets: [{ id: 'casa', name: 'Casa' }], here: 'casa', occ: 'trabajo', last: { cat: 'top', warm: 3, occ: ['casual'] } });
  assert.equal(r.skipped, 0);
  assert.ok(!json.includes('theme'));
});

test('rechaza archivos que no son copias', () => {
  assert.throws(() => parseBackup('hola'), /no es una copia válida/);
  assert.throws(() => parseBackup('{"app":"otra","items":[]}'), /no es una copia de Viole/);
  assert.throws(() => parseBackup('{"app":"quemepongo","version":99,"items":[]}'), /versión más nueva/);
});

test('limpia datos raros y salta prendas inservibles', () => {
  const raw = {
    app: 'quemepongo', version: 1,
    items: [
      item({ id: 'x', colors: ['rojo', 'fucsia', 'negro', 'gris', 'azul'], warm: 9, photo: 'javascript:alert(1)', thumb: null }),
      item({ id: 'x', name: 'Duplicada' }),
      { id: 'y', cat: 'sombrero', colors: ['rojo'], occ: ['casual'] },
      { id: 'z', cat: 'top', colors: [], occ: ['casual'] },
      { id: 'p', cat: 'top', colors: [], pattern: true, occ: ['casual', 'fiesta'] },
      { id: 'old', cat: 'shoes', color: 'negro', occ: ['trabajo'], warm: 2 },
    ],
    state: { score: { x: 99, y: 'mucho' }, occ: 'fiesta' },
  };
  const r = parseBackup(raw);
  assert.equal(r.items.length, 4);
  assert.equal(r.skipped, 2);
  const [x, dup, p, old] = r.items;
  assert.deepEqual(x.colors, ['rojo', 'negro', 'gris']);
  assert.equal(x.warm, 2);
  assert.equal(x.photo, null);
  assert.notEqual(dup.id, 'x');
  assert.deepEqual(p.occ, ['casual']);
  assert.deepEqual(old.colors, ['negro']);
  assert.deepEqual(r.state.score, { x: 4 });
  assert.equal(r.state.occ, 'casual'); // plan desconocido: el primero
});

test('nombre de archivo con la fecha', () => {
  assert.match(backupFileName(new Date(2026, 11, 6, 12)), /^viole-2026-12-06\.json$/);
});

test('la copia guarda los planes propios y las prendas que los usan', () => {
  const plans = [{ id: 'casual', name: 'Casual' }, { id: 'p1', name: 'Uni' }];
  const state = { score: {}, pair: {}, worn: {}, occ: 'p1', last: { cat: 'top', warm: 2, occ: ['p1'] }, plans };
  const r = parseBackup(JSON.stringify(buildBackup([item({ occ: ['p1', 'trabajo'] })], state)));
  assert.deepEqual(r.state.plans, plans);
  assert.equal(r.state.occ, 'p1');
  assert.deepEqual(r.items[0].occ, ['p1']);
  assert.deepEqual(r.state.last.occ, ['p1']);
});

test('la copia guarda los favoritos y quita los que tienen prendas que faltan', () => {
  const items = [item({ id: 't', cat: 'top' }), item({ id: 'b', cat: 'bottom' }), item({ id: 's', cat: 'shoes' })];
  const favs = [{ id: 'f1', name: 'Cena', items: ['t', 'b', 's'], createdAt: 3 }, { id: 'f2', name: 'Rota', items: ['t', 'x', 's'] }];
  const r = parseBackup(JSON.stringify(buildBackup(items, { score: {}, pair: {}, worn: {}, favs })));
  assert.deepEqual(r.state.favs, [{ id: 'f1', name: 'Cena', items: ['t', 'b', 's'], createdAt: 3 }]);
});
