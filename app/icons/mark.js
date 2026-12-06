// Logo de Viole: una percha de alambre del revés que forma una V. Una sola línea redondeada:
// los dos hombros hacen la V, una barra fina arriba y el gancho cuelga del vértice.
// Coordenadas en un lienzo de 512 x 512.
export const STROKES = [
  { d: 'M108 120L256 352L404 120', w: 34 },                                   // la V
  { d: 'M108 120C190 142 322 142 404 120', w: 12 },                           // barra
  { d: 'M256 352V384C256 426 222 446 196 432C178 422 176 400 192 392', w: 22 }, // gancho
];
export const MARK_BOX = { x: 91, y: 103, w: 330, h: 352 };
export const MARK_VIEWBOX = '80 92 352 372';

const paths = c => STROKES.map(s => `<path d="${s.d}" stroke-width="${s.w}"/>`).join('');

export function markSVG(fg, { scale = 1, dx = 0, dy = 0 } = {}) {
  const t = `translate(${256 + dx} ${256 + dy}) scale(${scale}) translate(${-(MARK_BOX.x + MARK_BOX.w / 2)} ${-(MARK_BOX.y + MARK_BOX.h / 2)})`;
  return `<g transform="${t}" fill="none" stroke="${fg}" stroke-linecap="round" stroke-linejoin="round">${paths(fg)}</g>`;
}

export function inlineSVG() {
  return `<svg viewBox="${MARK_VIEWBOX}" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${paths()}</svg>`;
}
