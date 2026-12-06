// Genera los PNG de los iconos a partir del dibujo SVG, con Chromium de Playwright.
import { chromium } from '@playwright/test';
const fg = 'M186 120 90 176l38 76 38-19v207h180V233l38 19 38-76-96-56c-10 28-34 48-76 48s-66-20-76-48z';
const svg = (size, maskable) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
<rect width="512" height="512" ${maskable ? '' : 'rx="112"'} fill="#3a3fe0"/>
<g transform="${maskable ? 'translate(77 77) scale(.7)' : ''}"><path fill="#fff" d="${fg}"/></g></svg>`;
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
