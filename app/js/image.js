// Lectura y redimensionado de fotos en el navegador.

export const MAX_SIDE = 800;
export const THUMB_SIDE = 240;

export async function loadBitmap(blob) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch (e) { /* sigue con Image */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('imagen')); };
    im.src = url;
  });
}

export function drawScaled(src, maxSide, smooth = true) {
  const w = src.width, h = src.height;
  const r = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * r));
  c.height = Math.max(1, Math.round(h * r));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = smooth;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function canvasToBlob(c, quality = 0.85) {
  return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('blob'))), 'image/jpeg', quality));
}

// Devuelve la foto a 800 px, la miniatura y el lienzo grande para leer colores.
export async function processPhoto(file) {
  const bmp = await loadBitmap(file);
  const big = drawScaled(bmp, MAX_SIDE);
  const thumbC = drawScaled(big, THUMB_SIDE);
  if (bmp.close) bmp.close();
  const [photo, thumb] = await Promise.all([canvasToBlob(big, 0.85), canvasToBlob(thumbC, 0.8)]);
  return { photo, thumb, canvas: big };
}

export function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

export async function dataURLToBlob(url) {
  const res = await fetch(url);
  return res.blob();
}
