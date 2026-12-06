// Genera el SVG y los PNG de los iconos de Viole a partir de app/icons/mark.js, con Chromium de Playwright.
import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { markSVG } from '../app/icons/mark.js';

const BG = '#0E5A73';   // Petrol Blue
const FG = '#FAFAFC';   // Alabaster White
const svg = (size, maskable) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">` +
  `<rect width="512" height="512" ${maskable ? '' : 'rx="112"'} fill="${BG}"/>${markSVG(FG, { scale: maskable ? 0.64 : 0.84, dy: 2 })}</svg>`;

await writeFile('app/icons/icon.svg', svg(512, false));
const out = [['icon-192.png', 192, false], ['icon-512.png', 512, false], ['icon-maskable-512.png', 512, true], ['apple-touch-icon.png', 180, true]];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, mask] of out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0;background:transparent}</style>${svg(size, mask)}`);
  await page.screenshot({ path: `app/icons/${name}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}
await browser.close();
console.log('Iconos generados');
