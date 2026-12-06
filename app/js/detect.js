// Enlace entre el lienzo del navegador y la detección de color pura de color.js.
import { detectColors, nameRgb } from './color.js';
import { drawScaled } from './image.js';

export const DETECT_SIDE = 64;

export function detectFromCanvas(canvas, opts = {}) {
  // Sin suavizado: al reducir, los estampados finos no se mezclan en un gris que no existe en la prenda.
  const small = drawScaled(canvas, DETECT_SIDE, opts.smooth ?? false);
  const { data } = small.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, small.width, small.height);
  return detectColors(data, small.width, small.height, opts);
}

// Color medio de un cuadradito alrededor del punto tocado.
export function pickColor(canvas, x, y, radius = 4) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const x0 = Math.max(0, Math.round(x) - radius), y0 = Math.max(0, Math.round(y) - radius);
  const w = Math.min(canvas.width - x0, radius * 2 + 1), h = Math.min(canvas.height - y0, radius * 2 + 1);
  const { data } = ctx.getImageData(x0, y0, w, h);
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i + 1]; b += data[i + 2]; n++; }
  r /= n; g /= n; b /= n;
  return { name: nameRgb(r, g, b), rgb: [r, g, b] };
}
