// Logo de Viole: una percha de alambre grueso del revés que forma una V. Trazos redondeados:
// los dos hombros hacen la V, una barra arriba y el gancho en J cuelga del vértice.
// El grosor iguala el peso de las letras de "iole" en la cabecera.
// Coordenadas en un lienzo de 512 x 512.
export const STROKES = [
  { d: 'M108 120L256 352L404 120', w: 60 },                 // la V
  { d: 'M108 120C190 142 322 142 404 120', w: 26 },         // barra
  { d: 'M256 350V392C256 428 230 446 202 434', w: 40 },     // gancho
];
export const MARK_BOX = { x: 78, y: 90, w: 356, h: 372 };
export const MARK_VIEWBOX = '72 84 368 384';

const paths = c => STROKES.map(s => `<path d="${s.d}" stroke-width="${s.w}"/>`).join('');

export function markSVG(fg, { scale = 1, dx = 0, dy = 0 } = {}) {
  const t = `translate(${256 + dx} ${256 + dy}) scale(${scale}) translate(${-(MARK_BOX.x + MARK_BOX.w / 2)} ${-(MARK_BOX.y + MARK_BOX.h / 2)})`;
  return `<g transform="${t}" fill="none" stroke="${fg}" stroke-linecap="round" stroke-linejoin="round">${paths(fg)}</g>`;
}

export function inlineSVG() {
  return `<svg viewBox="${MARK_VIEWBOX}" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${paths()}</svg>`;
}
