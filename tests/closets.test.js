import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normClosets, addCloset, renameCloset, removeCloset, locOf, itemsIn, validCloset, MAX_CLOSETS } from '../app/js/closets.js';

const it = (id, loc) => ({ id, loc });

test('de serie hay un armario y la ropa sin armario está en el primero', () => {
  const c = normClosets(undefined);
  assert.deepEqual(c, [{ id: 'casa', name: 'Casa' }]);
  assert.equal(locOf(it('a'), c), 'casa');
  assert.equal(locOf(it('a', 'borrado'), c), 'casa');
  assert.equal(validCloset('nada', c), 'casa');
});

test('añadir, renombrar y no repetir nombres', () => {
  let c = normClosets(null);
  c = renameCloset(c, 'casa', '  Madrid ').closets;
  assert.equal(c[0].name, 'Madrid');
  const r = addCloset(c, 'Murcia', 'm');
  c = r.closets;
  assert.deepEqual(c.map(x => x.name), ['Madrid', 'Murcia']);
  assert.equal(addCloset(c, 'murcia', 'x').err, 'Ya hay un armario con ese nombre.');
  assert.equal(addCloset(c, '  ', 'x').err, 'Escribe un nombre para el armario.');
  for (let k = c.length; k < MAX_CLOSETS; k++) c = addCloset(c, 'A' + k, 'a' + k).closets;
  assert.match(addCloset(c, 'Otro', 'o').err, /hasta/);
});

test('cada armario tiene su ropa y al quitar uno la ropa pasa al primero', () => {
  const c = [{ id: 'casa', name: 'Madrid' }, { id: 'm', name: 'Murcia' }];
  const items = [it('a'), it('b', 'm'), it('c', 'casa')];
  assert.deepEqual(itemsIn(items, 'm', c).map(i => i.id), ['b']);
  assert.deepEqual(itemsIn(items, 'casa', c).map(i => i.id), ['a', 'c']);
  const r = removeCloset(c, items, 'm');
  assert.deepEqual(r.closets, [{ id: 'casa', name: 'Madrid' }]);
  assert.deepEqual(r.changed, [{ id: 'b', loc: 'casa' }]);
  assert.equal(removeCloset(r.closets, items, 'casa').err, 'Tiene que quedar al menos un armario.');
});

test('lo guardado se limpia', () => {
  assert.deepEqual(normClosets([{ id: 'a', name: 'Madrid' }, { id: 'a', name: 'Otra' }, { id: 'b', name: 'madrid' }, { id: '', name: 'x' }, { id: 'c', name: 'Murcia' }]),
    [{ id: 'a', name: 'Madrid' }, { id: 'c', name: 'Murcia' }]);
});

import { distanceKm, nearestCloset, setClosetPlace, normPlace } from '../app/js/closets.js';
const MAD = { name: 'Madrid', lat: 40.4168, lon: -3.7038 };
const MUR = { name: 'Murcia', lat: 37.9922, lon: -1.1307 };

test('distancia entre ciudades', () => {
  const km = distanceKm(MAD, MUR);
  assert.ok(km > 340 && km < 360, `Madrid y Murcia están a unos 350 km, no ${km}`);
  assert.equal(Math.round(distanceKm(MAD, MAD)), 0);
});

test('el armario más cercano, solo si está cerca', () => {
  let c = [{ id: 'casa', name: 'Madrid' }, { id: 'm', name: 'Murcia' }];
  assert.equal(nearestCloset(c, MUR), null, 'sin ciudades no se sabe');
  c = setClosetPlace(c, 'casa', MAD);
  c = setClosetPlace(c, 'm', MUR);
  assert.equal(nearestCloset(c, { lat: 37.98, lon: -1.13 }), 'm');
  assert.equal(nearestCloset(c, { lat: 40.45, lon: -3.69 }), 'casa');
  assert.equal(nearestCloset(c, { lat: 41.39, lon: 2.17 }), null, 'en Barcelona no hay armario');
  assert.deepEqual(setClosetPlace(c, 'm', null)[1], { id: 'm', name: 'Murcia' });
  assert.deepEqual(normClosets(c)[1].place, MUR);
  assert.equal(normPlace({ name: 'x', lat: 200, lon: 0 }), null);
});
