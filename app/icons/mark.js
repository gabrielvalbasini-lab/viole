// Logo de Viole: una percha del revés que forma una V de serifa clásica: trazo grueso a la izquierda,
// trazo fino a la derecha, remates rectos arriba y el gancho abajo acabado en gota.
// Coordenadas en un lienzo de 512 x 512.
export const MARK_PATHS = [
  // barra de la percha
  'M156 124C222 142 292 142 362 122L366 138C294 160 222 160 152 140Z',
  // trazo grueso
  'M118 112L196 112L280 360L262 404Z',
  // trazo fino
  'M376 112L402 112L276 392L258 384Z',
  // remate izquierdo
  'M90 100H222V116H90Z',
  // remate derecho
  'M348 100H430V114H348Z',
];
// gancho (se dibuja como trazo) y gota final
export const HOOK = 'M266 392L266 418C266 456 238 474 212 466C192 460 184 444 188 430';
export const BALL = { cx: 196, cy: 428, r: 17 };
export const MARK_BOX = { x: 90, y: 100, w: 340, h: 376 };

export function markSVG(fg, { scale = 1, dx = 0, dy = 0 } = {}) {
  const t = `translate(${256 + dx} ${256 + dy}) scale(${scale}) translate(${-(MARK_BOX.x + MARK_BOX.w / 2)} ${-(MARK_BOX.y + MARK_BOX.h / 2)})`;
  return `<g transform="${t}"><g fill="${fg}">${MARK_PATHS.map(d => `<path d="${d}"/>`).join('')}<circle cx="${BALL.cx}" cy="${BALL.cy}" r="${BALL.r}"/></g>` +
    `<path d="${HOOK}" fill="none" stroke="${fg}" stroke-width="20" stroke-linecap="round"/></g>`;
}
