// Catálogo fijo: tipos, planes, niveles de abrigo y paleta de colores con nombre.

export const CATS = {
  top: 'Parte de arriba',
  bottom: 'Parte de abajo',
  dress: 'Vestido o mono',
  mid: 'Jersey o sudadera',
  coat: 'Abrigo o chaqueta',
  shoes: 'Calzado',
};

export const SHORT = { top: 'Arriba', bottom: 'Abajo', dress: 'Vestido', mid: 'Jersey', coat: 'Abrigo', shoes: 'Calzado' };

export const SHOW_ORDER = ['dress', 'top', 'mid', 'bottom', 'coat', 'shoes'];

export const OCC = { casual: 'Casual', trabajo: 'Trabajo', elegante: 'Elegante', deporte: 'Deporte' };

export const WARM = { 1: 'Ligera', 2: 'Media', 3: 'Abrigada' };

// hex: muestra que se pinta en la interfaz. hue: matiz usado para combinar colores no neutros.
export const COLORS = {
  'negro': { hex: '#1c1c1f', neutral: true },
  'blanco': { hex: '#f7f7f5', neutral: true },
  'gris': { hex: '#9a9ca5', neutral: true },
  'beige': { hex: '#d8c3a0', neutral: true },
  'azul marino': { hex: '#1f2a56', neutral: true },
  'vaquero': { hex: '#4f6f9c', neutral: true },
  'marrón': { hex: '#7a5236', neutral: true },
  'rojo': { hex: '#d6342c', hue: 0 },
  'naranja': { hex: '#f08a2c', hue: 28 },
  'amarillo': { hex: '#f2cc3a', hue: 52 },
  'verde': { hex: '#3f9a62', hue: 130 },
  'azul': { hex: '#2f6fe0', hue: 215 },
  'morado': { hex: '#7b4fc4', hue: 275 },
  'rosa': { hex: '#f19ab5', hue: 340 },
};

export const COLOR_NAMES = Object.keys(COLORS);

// Siluetas para las prendas sin foto (viewBox 0 0 24 24).
export const SIL = {
  top: 'M8 3 3 6l2 4 2-1v11h10V9l2 1 2-4-5-3c-.5 1.5-1.8 2.5-4 2.5S8.5 4.5 8 3z',
  bottom: 'M7 3h10l1 18h-4.5L12 9l-1.5 12H6z',
  dress: 'M9 2h6l1 6 3 13H5l3-13z',
  mid: 'M8 3 3 5.5 2 19h3.5L7 10v11h10V10l1.5 9H22l-1-13.5L16 3c-.6 1.4-2 2.2-4 2.2S8.6 4.4 8 3z',
  coat: 'M8 3 3 6l1 14h5V9l3 2 3-2v11h5l1-14-5-3-4 3z',
  shoes: 'M2 15c4 0 5-3 6-6l3 1c1 2 3 3 6 3 3 0 5 1 5 4v1H2z',
};

export function sampleItems() {
  const m = (id, name, cat, color, warm, occ) => ({
    id, name, cat, colors: [color], pattern: false, warm, occ, example: true, photo: null, thumb: null, createdAt: 0,
  });
  return [
    m('e1', 'Camiseta blanca', 'top', 'blanco', 1, ['casual', 'trabajo']),
    m('e2', 'Jersey de punto beige', 'mid', 'beige', 3, ['casual', 'trabajo']),
    m('e3', 'Camisa azul', 'top', 'azul', 2, ['trabajo', 'elegante', 'casual']),
    m('e4', 'Top rosa', 'top', 'rosa', 1, ['casual', 'elegante']),
    m('e5', 'Sudadera gris', 'mid', 'gris', 2, ['deporte', 'casual']),
    m('e6', 'Camiseta técnica', 'top', 'azul marino', 1, ['deporte']),
    m('e7', 'Vaqueros', 'bottom', 'vaquero', 2, ['casual', 'trabajo']),
    m('e8', 'Pantalón negro', 'bottom', 'negro', 2, ['trabajo', 'elegante', 'casual']),
    m('e9', 'Falda verde', 'bottom', 'verde', 1, ['casual', 'elegante']),
    m('e10', 'Mallas negras', 'bottom', 'negro', 2, ['deporte']),
    m('e11', 'Vestido rojo', 'dress', 'rojo', 1, ['elegante', 'casual']),
    m('e12', 'Chaqueta vaquera', 'coat', 'vaquero', 2, ['casual', 'trabajo']),
    m('e13', 'Abrigo negro', 'coat', 'negro', 3, ['trabajo', 'elegante', 'casual']),
    m('e14', 'Zapatillas blancas', 'shoes', 'blanco', 2, ['casual', 'deporte']),
    m('e15', 'Botas marrones', 'shoes', 'marrón', 2, ['trabajo', 'casual', 'elegante']),
    m('e16', 'Zapatos negros', 'shoes', 'negro', 2, ['trabajo', 'elegante']),
  ];
}
