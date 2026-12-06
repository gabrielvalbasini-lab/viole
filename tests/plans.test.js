import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlans, normPlans, addPlan, renamePlan, removePlan, MAX_PLANS } from '../app/js/plans.js';
import { scoreOutfit } from '../app/js/engine.js';

test('sin planes guardados usa los de siempre', () => {
  assert.deepEqual(normPlans(undefined).map(p => p.name), ['Casual', 'Trabajo', 'Elegante', 'Deporte']);
  assert.deepEqual(normPlans([{ id: 'a', name: '  Uni  ' }, { id: 'a', name: 'Otro' }, { id: 'b', name: 'uni' }, { name: 'sin id' }]), [{ id: 'a', name: 'Uni' }]);
});

test('añadir comprueba nombre, repetidos y máximo', () => {
  const p = defaultPlans();
  assert.equal(addPlan(p, '  ', 'x').err, 'Escribe un nombre para el plan.');
  assert.equal(addPlan(p, 'casual', 'x').err, 'Ya hay un plan con ese nombre.');
  assert.deepEqual(addPlan(p, 'Fiesta', 'x').plans.at(-1), { id: 'x', name: 'Fiesta' });
  let many = p;
  for (let i = many.length; i < MAX_PLANS; i++) many = addPlan(many, 'Plan ' + i, 'p' + i).plans;
  assert.match(addPlan(many, 'Otro', 'z').err, /hasta 8/);
});

test('renombrar Trabajo a Uni conserva el id', () => {
  const r = renamePlan(defaultPlans(), 'trabajo', 'Uni');
  assert.deepEqual(r.plans[1], { id: 'trabajo', name: 'Uni' });
  assert.equal(renamePlan(defaultPlans(), 'trabajo', 'Casual').err, 'Ya hay un plan con ese nombre.');
});

test('quitar un plan lo quita de las prendas y pasa al primero las que se quedan sin plan', () => {
  const items = [
    { id: 'a', occ: ['trabajo'] },
    { id: 'b', occ: ['trabajo', 'elegante'] },
    { id: 'c', occ: ['deporte'] },
  ];
  const r = removePlan(defaultPlans(), items, 'trabajo');
  assert.deepEqual(r.plans.map(p => p.id), ['casual', 'elegante', 'deporte']);
  assert.deepEqual(r.changed, [{ id: 'a', occ: ['casual'] }, { id: 'b', occ: ['elegante'] }]);
  assert.equal(r.moved, 1);
  assert.equal(removePlan([{ id: 'x', name: 'X' }], [], 'x').err, 'Tiene que quedar al menos un plan.');
});

test('la explicación usa el nombre propio del plan', () => {
  const it = (id, cat) => ({ id, cat, colors: ['negro'], warm: 2, occ: ['trabajo'], pattern: false });
  const items = [it('t', 'top'), it('b', 'bottom'), it('s', 'shoes')];
  const r = scoreOutfit(items, items.slice(0, 2), null, { temp: 18, rain: false, occ: 'trabajo', occName: 'Uni', score: {}, pair: {}, worn: {}, now: 0, rng: () => 0 });
  assert.ok(r.why.includes('sirve para uni'));
});
