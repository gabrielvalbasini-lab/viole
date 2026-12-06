// Logo de Viole: una percha del revés que forma una V, con trazo grueso y trazo fino
// como una letra gótica de pluma ancha. Coordenadas en un lienzo de 512 x 512.
export const MARK_PATHS = [
  // barra de la percha, perfil fino
  'M150 126C220 140 292 140 368 124L370 132C294 150 220 150 148 134Z',
  // trazo grueso con corte en bisel
  'M112 128L176 104L274 368L250 398Z',
  // espolón en la entrada del trazo grueso
  'M112 128L86 108L130 118Z',
  // trazo fino
  'M382 112L398 118L266 384L254 376Z',
  // rombo de remate
  'M390 82L410 104L390 126L370 104Z',
  // rombo en el vértice
  'M256 368L276 392L256 416L236 392Z',
  // rombo al final del gancho
  'M194 412L208 428L194 444L180 428Z',
];
// gancho (se dibuja como trazo)
export const HOOK = 'M256 412L256 424C256 458 230 474 206 466C186 460 180 440 194 428';
export const MARK_BOX = { x: 86, y: 82, w: 324, h: 392 };

export function markSVG(fg, { scale = 1, dx = 0, dy = 0 } = {}) {
  const t = `translate(${256 + dx} ${256 + dy}) scale(${scale}) translate(${-(MARK_BOX.x + MARK_BOX.w / 2)} ${-(MARK_BOX.y + MARK_BOX.h / 2)})`;
  return `<g transform="${t}"><g fill="${fg}">${MARK_PATHS.map(d => `<path d="${d}"/>`).join('')}</g><path d="${HOOK}" fill="none" stroke="${fg}" stroke-width="14" stroke-linecap="round"/></g>`;
}
