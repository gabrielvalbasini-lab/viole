import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rgbToLab, deltaE, nameHex, nameRgb, kmeans, mulberry32, detectColors, preselect, REFERENCES } from '../app/js/color.js';
import { COLORS } from '../app/js/catalog.js';

const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} no está cerca de ${b}`);

test('rgbToLab da valores de referencia', () => {
  const w = rgbToLab(255, 255, 255);
  near(w[0], 100, 0.01); near(w[1], 0, 0.01); near(w[2], 0, 0.01);
  const r = rgbToLab(255, 0, 0);
  near(r[0], 53.24, 0.05); near(r[1], 80.09, 0.1); near(r[2], 67.2, 0.1);
});

test('deltaE CIEDE2000 coincide con los datos de Sharma', () => {
  near(deltaE([50, 2.6772, -79.7751], [50, 0, -82.7485]), 2.0425, 0.0001);
  near(deltaE([50, -1.3802, -84.2814], [50, 0, -82.7485]), 1.0000, 0.0001);
  near(deltaE([50, 2.5, 0], [73, 25, -18]), 27.1492, 0.0001);
  assert.equal(deltaE([40, 10, 10], [40, 10, 10]), 0);
});

test('cada muestra de la paleta se nombra a sí misma', () => {
  for (const [name, c] of Object.entries(COLORS)) assert.equal(nameHex(c.hex), name, `${c.hex}`);
});

test('todas las referencias pertenecen a la paleta', () => {
  for (const n of Object.keys(REFERENCES)) assert.ok(COLORS[n], n);
  assert.deepEqual(Object.keys(REFERENCES).sort(), Object.keys(COLORS).sort());
});

test('nombres de colores habituales en ropa', () => {
  const cases = {
    '#000000': 'negro', '#ffffff': 'blanco', '#808080': 'gris', '#c0c0c0': 'gris',
    '#800000': 'rojo', '#ff0000': 'rojo', '#ffa500': 'naranja', '#ffff00': 'amarillo',
    '#008000': 'verde', '#808000': 'verde', '#0000ff': 'azul', '#87cefa': 'azul',
    '#000080': 'azul marino', '#191970': 'azul marino', '#800080': 'morado', '#e6e6fa': 'blanco',
    '#ffc0cb': 'rosa', '#ff1493': 'rosa', '#a52a2a': 'rojo', '#8b4513': 'marrón',
    '#f5f5dc': 'beige', '#d2b48c': 'beige', '#5f7fa8': 'vaquero',
  };
  const bad = Object.entries(cases).filter(([hex, want]) => nameHex(hex) !== want).map(([hex, want]) => `${hex}: ${nameHex(hex)} en vez de ${want}`);
  assert.deepEqual(bad, []);
});

test('kmeans separa dos grupos claros', () => {
  const pts = [], w = [];
  for (let i = 0; i < 50; i++) { pts.push([20 + Math.random(), 0, 0]); w.push(1); }
  for (let i = 0; i < 30; i++) { pts.push([80 + Math.random(), 0, 0]); w.push(1); }
  const r = kmeans(pts, w, 2, mulberry32(3));
  const ms = [...r.mass].sort((a, b) => a - b);
  assert.deepEqual(ms, [30, 50]);
});

// Foto sintética: fondo de un color y una prenda rectangular de otro, con algo de ruido.
function synth({ w = 64, h = 64, bg, fg, box = [0.25, 0.15, 0.75, 0.9], noise = 12, extra }) {
  const rnd = mulberry32(42);
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inBox = x >= box[0] * w && x < box[2] * w && y >= box[1] * h && y < box[3] * h;
    let c = inBox ? fg : bg;
    if (extra && extra(x / w, y / h)) c = extra(x / w, y / h);
    const o = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) d[o + k] = c[k] + (rnd() - 0.5) * noise;
    d[o + 3] = 255;
  }
  return { d, w, h };
}

test('prenda roja sobre fondo blanco: rojo primero y sin blanco', () => {
  const { d, w, h } = synth({ bg: [240, 240, 238], fg: [200, 40, 40] });
  const r = detectColors(d, w, h);
  assert.equal(r[0].name, 'rojo');
  assert.ok(!r.some(x => x.name === 'blanco'), JSON.stringify(r.map(x => x.name)));
});

test('prenda blanca sobre suelo de madera: blanco primero', () => {
  const { d, w, h } = synth({ bg: [150, 105, 70], fg: [245, 245, 242] });
  const r = detectColors(d, w, h);
  assert.equal(r[0].name, 'blanco');
  assert.ok(!r.some(x => x.name === 'marrón'));
});

test('prenda que llena toda la foto no se descarta como fondo', () => {
  const { d, w, h } = synth({ bg: [35, 45, 85], fg: [35, 45, 85], box: [0, 0, 1, 1] });
  const r = detectColors(d, w, h);
  assert.equal(r[0].name, 'azul marino');
});

test('prenda de dos colores devuelve ambos', () => {
  const { d, w, h } = synth({
    bg: [235, 235, 235], fg: [30, 30, 30],
    extra: (x, y) => (x > 0.25 && x < 0.75 && y > 0.15 && y < 0.5 ? [230, 200, 40] : null),
  });
  const names = detectColors(d, w, h).map(x => x.name);
  assert.ok(names.includes('negro') && names.includes('amarillo'), names.join(','));
});

test('preselect deja marcada la principal y las que ocupan bastante', () => {
  assert.deepEqual(preselect([{ name: 'rojo', share: 0.6 }, { name: 'negro', share: 0.32 }, { name: 'gris', share: 0.08 }]), ['rojo', 'negro']);
  assert.deepEqual(preselect([{ name: 'rojo', share: 0.9 }, { name: 'negro', share: 0.1 }]), ['rojo']);
  assert.deepEqual(preselect([]), []);
});

test('nameRgb acepta valores decimales', () => {
  assert.equal(nameRgb(10.4, 10.2, 12.9), 'negro');
});

test('una prenda negra con un poco de azul sigue siendo negra', () => {
  const { d, w, h } = synth({ bg: [241, 241, 239], fg: [47, 47, 51], noise: 6 });
  assert.equal(detectColors(d, w, h)[0].name, 'negro');
});

test('el realce de saturación recupera colores apagados', () => {
  // vaquero lavado con poca luz: sin realce se nombra gris
  const { d, w, h } = synth({ bg: [235, 230, 222], fg: [128, 140, 155], noise: 6 });
  assert.equal(detectColors(d, w, h, { chromaBoost: 1 })[0].name, 'gris');
  assert.equal(detectColors(d, w, h)[0].name, 'vaquero');
});
