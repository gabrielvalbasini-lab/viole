// Color con código propio: conversión a Lab, distancia CIEDE2000, nombre de color y
// detección de los colores de una prenda a partir de los píxeles de una foto pequeña.
// No depende del navegador: se prueba en Node.

/* ---------- conversión ---------- */
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const f = t => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

export function rgbToLab(r, g, b) {
  const R = lin(r), G = lin(g), B = lin(b);
  const X = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const Y = (0.2126729 * R + 0.7151522 * G + 0.0721750 * B);
  const Z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883;
  const fx = f(X), fy = f(Y), fz = f(Z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export const hexToLab = hex => rgbToLab(...hexToRgb(hex));

/* ---------- distancia CIEDE2000 ---------- */
const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;

export function deltaE(l1, l2) {
  const [L1, a1, b1] = l1, [L2, a2, b2] = l2;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2);
  const Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h = (b, a) => { if (a === 0 && b === 0) return 0; const x = deg(Math.atan2(b, a)); return x >= 0 ? x : x + 360; };
  const h1p = h(b1, a1p), h2p = h(b2, a2p);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) {
    dhp = h2p - h1p;
    if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));
  const Lpm = (L1 + L2) / 2, Cpm = (C1p + C2p) / 2;
  let hpm = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hpm = (h1p + h2p) / 2;
    else hpm = h1p + h2p < 360 ? (h1p + h2p + 360) / 2 : (h1p + h2p - 360) / 2;
  }
  const T = 1 - 0.17 * Math.cos(rad(hpm - 30)) + 0.24 * Math.cos(rad(2 * hpm)) + 0.32 * Math.cos(rad(3 * hpm + 6)) - 0.20 * Math.cos(rad(4 * hpm - 63));
  const dTheta = 30 * Math.exp(-(((hpm - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cpm ** 7 / (Cpm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lpm - 50) ** 2) / Math.sqrt(20 + (Lpm - 50) ** 2);
  const Sc = 1 + 0.045 * Cpm, Sh = 1 + 0.015 * Cpm * T;
  const Rt = -Math.sin(rad(2 * dTheta)) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

/* ---------- nombres ---------- */
// Varias referencias por nombre: un color con nombre abarca muchos tonos reales.
export const REFERENCES = {
  'negro': ['#000000', '#141414', '#1f1f1f', '#262322', '#1c1d22'],
  'blanco': ['#ffffff', '#f4f4f2', '#ebeae6', '#f3efe6', '#e6e8eb'],
  'gris': ['#3f3f42', '#58585b', '#707070', '#8c8c8f', '#a5a5a8', '#bdbdbf', '#cfd0d2', '#6e7075', '#7b7d84'],
  'beige': ['#d8c3a0', '#e6d6bc', '#c9b28c', '#bca78c', '#efe4d0', '#c19a6b', '#d2b48c', '#b8a48a'],
  'azul marino': ['#1f2a56', '#14213d', '#1b1f3b', '#22304f', '#2c3550', '#000080', '#192038', '#233a6a'],
  'vaquero': ['#4f6f9c', '#5b7fa8', '#3b5a80', '#6f8fb5', '#2f4566', '#8aa4c4', '#41577a', '#6c84a6'],
  'marrón': ['#7a5236', '#5c3d2e', '#8b5a2b', '#4a3426', '#a0522d', '#6b4f3a', '#3d2b22', '#94643f'],
  'rojo': ['#d6342c', '#b22222', '#e0403a', '#c41e3a', '#8b1a1a', '#7a1f2b', '#a3242c', '#5e1a22', '#ff2a2a'],
  'naranja': ['#f08a2c', '#ff7f00', '#fb9a1e', '#e2722b', '#ff7f50', '#f4a460', '#e8743b', '#c8551e'],
  'amarillo': ['#f2cc3a', '#ffd700', '#e6c229', '#f5e17a', '#d4a017', '#fff35c', '#c9a227'],
  'verde': ['#3f9a62', '#228b22', '#556b2f', '#2e5e3e', '#8fbc8f', '#98d7a5', '#6b8e23', '#4b5320', '#1f4d37', '#7fb08a', '#a3c585'],
  'azul': ['#2f6fe0', '#1e90ff', '#87ceeb', '#4169e1', '#a7c7e7', '#0047ab', '#5b9bd5', '#bcd4ee', '#1c4fa0'],
  'morado': ['#7b4fc4', '#800080', '#9370db', '#b19cd9', '#4b2a5e', '#c8a2c8', '#5d3a8e', '#6a2c70'],
  'rosa': ['#f19ab5', '#ffc0cb', '#ff69b4', '#e75480', '#c71585', '#f4c2c2', '#d8a7b1', '#e8a0a8', '#f7d3dc'],
};

const REF_LAB = Object.entries(REFERENCES).flatMap(([name, list]) => list.map(h => ({ name, lab: hexToLab(h) })));

export function nameLab(lab) {
  let best = null, bd = Infinity;
  for (const r of REF_LAB) {
    const d = deltaE(lab, r.lab);
    if (d < bd) { bd = d; best = r.name; }
  }
  return { name: best, dist: bd };
}

export const nameRgb = (r, g, b) => nameLab(rgbToLab(r, g, b)).name;
export const nameHex = hex => nameRgb(...hexToRgb(hex));

/* ---------- k medias ponderadas ---------- */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const d2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

// points: [[L,a,b]], weights: [w]. Devuelve centros, asignación y peso de cada grupo.
export function kmeans(points, weights, k, rng = mulberry32(7), iters = 20) {
  const n = points.length;
  k = Math.min(k, n);
  if (!k) return { centers: [], assign: [], mass: [], inertia: 0 };
  // Semillas por k medias++ ponderado.
  const centers = [];
  let tot = 0;
  for (let i = 0; i < n; i++) tot += weights[i];
  let r = rng() * tot, idx = 0;
  for (; idx < n - 1 && r > weights[idx]; idx++) r -= weights[idx];
  centers.push(points[idx].slice());
  const dist = new Float64Array(n).fill(Infinity);
  while (centers.length < k) {
    const c = centers[centers.length - 1];
    let s = 0;
    for (let i = 0; i < n; i++) { dist[i] = Math.min(dist[i], d2(points[i], c)); s += dist[i] * weights[i]; }
    if (s === 0) break;
    r = rng() * s; idx = 0;
    for (; idx < n - 1 && r > dist[idx] * weights[idx]; idx++) r -= dist[idx] * weights[idx];
    centers.push(points[idx].slice());
  }
  const assign = new Int32Array(n);
  let inertia = 0;
  for (let it = 0; it < iters; it++) {
    let moved = false;
    inertia = 0;
    for (let i = 0; i < n; i++) {
      let b = 0, bd = Infinity;
      for (let j = 0; j < centers.length; j++) { const d = d2(points[i], centers[j]); if (d < bd) { bd = d; b = j; } }
      if (assign[i] !== b) { assign[i] = b; moved = true; }
      inertia += bd * weights[i];
    }
    const sum = centers.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const s = sum[assign[i]], w = weights[i], p = points[i];
      s[0] += p[0] * w; s[1] += p[1] * w; s[2] += p[2] * w; s[3] += w;
    }
    sum.forEach((s, j) => { if (s[3] > 0) centers[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    if (!moved && it > 0) break;
  }
  const mass = centers.map(() => 0);
  for (let i = 0; i < n; i++) mass[assign[i]] += weights[i];
  return { centers, assign: Array.from(assign), mass, inertia };
}

/* ---------- detección en una foto ---------- */
const isSkin = ([L, a, b]) => {
  const h = deg(Math.atan2(b, a));
  return L > 35 && L < 88 && a > 7 && a < 30 && b > 10 && b < 38 && h > 35 && h < 72;
};

function nearest(p, centers) {
  let b = 0, bd = Infinity;
  centers.forEach((c, j) => { const d = d2(p, c); if (d < bd) { bd = d; b = j; } });
  return b;
}

/**
 * Colores probables de la prenda.
 * data: RGBA (Uint8ClampedArray o array) de una imagen pequeña de w x h (unos 64 px de lado).
 * Devuelve hasta 3 { name, share, lab } ordenados de más a menos probable.
 */
export function detectColors(data, w, h, opts = {}) {
  const k = opts.k || 4;
  const border = Math.max(2, Math.round(Math.min(w, h) * 0.06));
  const cx = (w - 1) / 2, cy = (h - 1) / 2;
  const inner = [], innerW = [], core = [], edge = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (data[o + 3] !== undefined && data[o + 3] < 128) continue; // píxel transparente
      const lab = rgbToLab(data[o], data[o + 1], data[o + 2]);
      const onEdge = x < border || y < border || x >= w - border || y >= h - border;
      if (onEdge) { edge.push(lab); continue; }
      const nx = (x - cx) / (w / 2), ny = (y - cy) / (h / 2);
      // Zona central: se recorta un 15 % por cada lado en horizontal y un 8 % en vertical.
      if (Math.abs(nx) > 0.7 || Math.abs(ny) > 0.84) continue;
      const wgt = Math.exp(-(nx * nx + ny * ny) / (2 * 0.42 * 0.42));
      inner.push(lab); innerW.push(wgt);
      if (Math.abs(nx) < 0.3 && Math.abs(ny) < 0.3) core.push(inner.length - 1);
    }
  }
  if (!inner.length) return [];

  // Varias semillas y se queda con la mejor agrupación.
  let km = null;
  for (let s = 1; s <= 3; s++) {
    const r = kmeans(inner, innerW, k, mulberry32(s * 101));
    if (!km || r.inertia < km.inertia) km = r;
  }
  const { centers, assign, mass } = km;
  const totalMass = mass.reduce((a, b) => a + b, 0);

  // Fondo: los colores dominantes del borde de la foto.
  const bgCenters = [];
  if (edge.length) {
    const bk = kmeans(edge, edge.map(() => 1), 2, mulberry32(5));
    bk.mass.forEach((m, j) => { if (m / edge.length >= 0.25) bgCenters.push(bk.centers[j]); });
  }
  const edgeShare = centers.map(() => 0);
  edge.forEach(p => { edgeShare[nearest(p, centers)] += 1 / edge.length; });
  const coreShare = centers.map(() => 0);
  core.forEach(i => { coreShare[assign[i]] += 1 / core.length; });

  let groups = centers.map((c, j) => {
    const bgDist = bgCenters.length ? Math.min(...bgCenters.map(b => deltaE(c, b))) : Infinity;
    const background = bgDist < 14 && edgeShare[j] >= 0.2 && coreShare[j] < 0.5;
    let score = mass[j] / totalMass;
    if (isSkin(c)) score *= 0.55;
    return { lab: c, score, background, coreShare: coreShare[j] };
  });
  let kept = groups.filter(g => !g.background && g.score > 0);
  if (!kept.length) kept = [groups.reduce((a, b) => (b.coreShare > a.coreShare ? b : a))];

  const byName = new Map();
  for (const g of kept) {
    // Las fotos con poca luz apagan los colores: se realza un 30 % la saturación antes de nombrar.
    // Valor elegido con la mitad de las fotos de test-photos y comprobado con la otra mitad.
    // Los grises casi puros no se tocan: realzar su poca saturación solo amplifica ruido.
    const boost = Math.hypot(g.lab[1], g.lab[2]) >= 6 ? (opts.chromaBoost ?? 1.3) : 1;
    const { name } = nameLab([g.lab[0], g.lab[1] * boost, g.lab[2] * boost]);
    const e = byName.get(name);
    if (e) { e.score += g.score; if (g.score > e.best) { e.best = g.score; e.lab = g.lab; } }
    else byName.set(name, { name, score: g.score, best: g.score, lab: g.lab });
  }
  const sum = [...byName.values()].reduce((a, b) => a + b.score, 0) || 1;
  return [...byName.values()]
    .map(e => ({ name: e.name, share: e.score / sum, lab: e.lab }))
    .sort((a, b) => b.share - a.share)
    .filter((e, i) => i === 0 || e.share >= 0.06)
    .slice(0, 3);
}

// Qué sugerencias se dejan marcadas: la principal siempre, y las demás si ocupan bastante.
export function preselect(sugg) {
  return sugg.filter((s, i) => i === 0 || s.share >= 0.3).map(s => s.name);
}
