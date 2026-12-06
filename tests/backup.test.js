import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBackup, parseBackup, backupFileName } from '../app/js/backup.js';

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const item = (o = {}) => ({ id: 'a', name: 'Jersey', cat: 'top', colors: ['rojo'], pattern: false, warm: 3, occ: ['casual'], example: false, createdAt: 5, photo: PHOTO, thumb: PHOTO, ...o });

test('ida y vuelta conserva prendas, fotos y aprendizaje', () => {
  const state = { score: { a: 2 }, pair: { 'a~b': -1 }, worn: { a: 123 }, occ: 'trabajo', last: { cat: 'top', warm: 3, occ: ['casual'] }, theme: 'dark' };
  const json = JSON.stringify(buildBackup([item()], state, new Date('2026-12-06T10:00:00Z')));
  const r = parseBackup(json);
  assert.deepEqual(r.items, [item()]);
  assert.deepEqual(r.state, { score: { a: 2 }, pair: { 'a~b': -1 }, worn: { a: 123 }, occ: 'trabajo', last: { cat: 'top', warm: 3, occ: ['casual'] } });
  assert.equal(r.skipped, 0);
  assert.ok(!json.includes('theme'));
});

test('rechaza archivos que no son copias', () => {
  assert.throws(() => parseBackup('hola'), /no es una copia válida/);
  assert.throws(() => parseBackup('{"app":"otra","items":[]}'), /no es una copia de Qué me pongo/);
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
  assert.equal(r.state.occ, undefined);
});

test('nombre de archivo con la fecha', () => {
  assert.match(backupFileName(new Date(2026, 11, 6, 12)), /^que-me-pongo-2026-12-06\.json$/);
});
