// Mide la detección automática de color con las fotos de test-photos/.
// Uso: npm run eval:colors   (opcional: --detalle para ver cada foto)
// El color correcto sale de test-photos/etiquetas.json o, si no está ahí, del nombre del archivo
// (por ejemplo "rojo_3.jpg" o "azul marino 2.png"; varios colores con "+": "negro+blanco.jpg").
import { chromium } from '@playwright/test';
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, extname, basename } from 'node:path';
import { COLOR_NAMES } from '../app/js/catalog.js';

const DIR = 'test-photos';
const PORT = 5199;
const detail = process.argv.includes('--detalle');
// --mitad=impares o --mitad=pares mide solo esa mitad; --opts='{"chromaBoost":1.3}' prueba ajustes.
const half = (process.argv.find(a => a.startsWith('--mitad=')) || '').split('=')[1];
const optsArg = process.argv.find(a => a.startsWith('--opts='));
const detectOpts = optsArg ? JSON.parse(optsArg.slice(7)) : {};
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const byNorm = new Map(COLOR_NAMES.map(n => [norm(n), n]));

function labelsFromName(file) {
  const stem = basename(file, extname(file)).replace(/[-_ ]*\d+$/, '');
  return stem.split('+').map(p => byNorm.get(norm(p.replace(/[_-]/g, ' ')))).filter(Boolean);
}

const exts = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const files = existsSync(DIR) ? (await readdir(DIR)).filter(f => exts.has(extname(f).toLowerCase())).sort() : [];
let labels = {};
if (existsSync(join(DIR, 'etiquetas.json'))) labels = JSON.parse(await readFile(join(DIR, 'etiquetas.json'), 'utf8'));

const cases = files.map(f => {
  const raw = labels[f] ? [].concat(labels[f]) : labelsFromName(f);
  return { file: f, want: raw.map(x => byNorm.get(norm(x))).filter(Boolean) };
});
const skipped = cases.filter(c => !c.want.length);
const num = f => parseInt((f.match(/(\d+)\D*$/) || [0, 0])[1], 10);
const usable = cases.filter(c => c.want.length && (!half || (half === 'impares') === (num(c.file) % 2 === 1)));
if (!usable.length) {
  console.log(`No hay fotos etiquetadas en ${DIR}/ (${files.length} imágenes encontradas, ${skipped.length} sin etiqueta).`);
  console.log('Pon el color en el nombre del archivo (rojo_1.jpg) o en test-photos/etiquetas.json.');
  process.exit(0);
}

const server = spawn(process.execPath, ['scripts/serve.mjs', String(PORT)], { stdio: 'ignore' });
await new Promise(r => setTimeout(r, 400));
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${PORT}/manifest.webmanifest`);

let strict = 0, top1 = 0, top3 = 0, pre = 0;
const confusion = {};
for (const c of usable) {
  const buf = await readFile(join(DIR, c.file));
  const mime = extname(c.file).toLowerCase() === '.png' ? 'image/png' : extname(c.file).toLowerCase() === '.webp' ? 'image/webp' : 'image/jpeg';
  const got = await page.evaluate(async ({ b64, mime, detectOpts }) => {
    const { drawScaled, loadBitmap } = await import('/js/image.js');
    const { detectFromCanvas } = await import('/js/detect.js');
    const { preselect } = await import('/js/color.js');
    const blob = await (await fetch(`data:${mime};base64,${b64}`)).blob();
    const canvas = drawScaled(await loadBitmap(blob), 800);
    const s = detectFromCanvas(canvas, detectOpts);
    return { sugg: s.map(x => ({ name: x.name, share: Math.round(x.share * 100) })), pre: preselect(s) };
  }, { b64: buf.toString('base64'), mime, detectOpts });
  const names = got.sugg.map(s => s.name);
  const okStrict = names[0] === c.want[0];
  const ok1 = c.want.includes(names[0]);
  const ok3 = names.some(n => c.want.includes(n));
  const okPre = got.pre.some(n => c.want.includes(n));
  strict += okStrict; top1 += ok1; top3 += ok3; pre += okPre;
  if (!ok1) { const k = `${c.want[0]} -> ${names[0] || 'nada'}`; confusion[k] = (confusion[k] || 0) + 1; }
  if (detail || !ok1) console.log(`${ok1 ? 'OK ' : ok3 ? '~  ' : 'X  '} ${c.file}  esperado: ${c.want.join('+')}  detectado: ${got.sugg.map(s => `${s.name} ${s.share}%`).join(', ')}`);
}
await browser.close();
server.kill();

const n = usable.length;
const pct = x => `${x}/${n} (${Math.round((x / n) * 100)} %)`;
console.log('\nResultado con fotos reales');
console.log(`  Fotos evaluadas:                      ${n}${skipped.length ? `  (sin etiqueta y no evaluadas: ${skipped.length})` : ''}`);
console.log(`  Color principal igual a la etiqueta principal: ${pct(strict)}`);
console.log(`  Color principal aceptable (etiqueta con dudas): ${pct(top1)}`);
console.log(`  Acierto entre las 3 muestras:         ${pct(top3)}`);
console.log(`  Algún color correcto ya preseleccionado: ${pct(pre)}`);
if (Object.keys(confusion).length) {
  console.log('  Fallos más comunes (esperado -> detectado):');
  Object.entries(confusion).sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, v]) => console.log(`    ${k}: ${v}`));
}
