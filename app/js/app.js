import { CATS, SHORT, SHOW_ORDER, WARM, COLORS, SIL, sampleItems } from './catalog.js';
import { defaultPlans, normPlans, addPlan, renamePlan, removePlan } from './plans.js';
import { favKey, favProblem, normFavs, nextFavName, dropFavsWith, MAX_FAVS } from './favs.js';
import { db, askPersist } from './db.js';
import { processPhoto, loadBitmap, drawScaled, blobToDataURL, dataURLToBlob } from './image.js';
import { buildBackup, parseBackup, backupFileName } from './backup.js';
import { preselect } from './color.js';
import { getPosition, fetchForecast, searchCity, cacheUsable, hhmm, fetchTripWeather, localISO, addDays, splitTripDates } from './weather.js';
import { planTrip, replanDay, bestForDay, packingList, tripProblem, normTrip, weatherMoved, fitCounts, stepCount, assignPlans, countPlans, MAX_TRIP_DAYS } from './trip.js';
import { daysBetween } from './weather.js';
import { normClosets, addCloset, renameCloset, removeCloset, locOf, itemsIn, validCloset, defaultClosets, nearestCloset, setClosetPlace } from './closets.js';
import { candidates, pickNext, explain, applyFeedback, markWorn, tempWord } from './engine.js';
import { detectFromCanvas, pickColor } from './detect.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => 'u' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const MAX_COLORS = 3;

/* ---------- estado ---------- */
const S = {
  items: [],
  score: {}, pair: {}, worn: {},
  occ: 'casual',
  manualTemp: 15, manualRain: false,
  last: { cat: 'top', warm: 2, occ: ['casual'] },
  theme: null,
  seeded: false,
  weatherMode: 'auto',
  place: null,
  lastBackup: 0,
  plans: defaultPlans(),
  favs: [],
  trip: null,
  closets: defaultClosets(),
  here: 'casa',
  hereManualAt: 0,
};
const STATE_KEYS = ['score', 'pair', 'worn', 'occ', 'manualTemp', 'manualRain', 'last', 'theme', 'seeded', 'weatherMode', 'place', 'lastBackup', 'plans', 'favs', 'trip', 'closets', 'here', 'hereManualAt'];
const planEntries = () => S.plans.map(p => [p.id, p.name]);
const planName = id => (S.plans.find(p => p.id === id) || {}).name;
// Armarios: con uno solo no se ve nada de esto.
const multi = () => S.closets.length > 1;
const closetName = id => (S.closets.find(c => c.id === id) || S.closets[0]).name;
const closetEntries = () => S.closets.map(c => [c.id, c.name]);
const hereItems = () => itemsIn(S.items, S.here, S.closets);
let closetView = null; // armario que se ve en Mi armario

let saveT;
function saveState() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const o = {};
    STATE_KEYS.forEach(k => { o[k] = S[k]; });
    db.set('state', o).catch(() => toast('No se pudo guardar. Revisa el espacio libre del móvil.'));
  }, 150);
}

let toastT;
function toast(t) {
  const e = $('#toast');
  e.textContent = t;
  e.style.opacity = 1;
  clearTimeout(toastT);
  toastT = setTimeout(() => { e.style.opacity = 0; }, 2800);
}

/* ---------- utilidades de interfaz ---------- */
function mkChips(el, entries, isOn, pick) {
  el.innerHTML = entries.map(([v, l]) => `<button type="button" class="chip" aria-pressed="${isOn(v)}" data-v="${esc(v)}">${esc(l)}</button>`).join('');
  el.onclick = e => {
    const b = e.target.closest('.chip');
    if (!b) return;
    pick(b.dataset.v);
    mkChips(el, entries, isOn, pick);
  };
}

const urlCache = new Map();
function thumbURL(i) {
  if (!i.thumb) return null;
  const c = urlCache.get(i.id);
  if (c && c.blob === i.thumb) return c.url;
  if (c) URL.revokeObjectURL(c.url);
  const url = URL.createObjectURL(i.thumb);
  urlCache.set(i.id, { blob: i.thumb, url });
  return url;
}
function forgetURL(id) {
  const c = urlCache.get(id);
  if (c) { URL.revokeObjectURL(c.url); urlCache.delete(id); }
}

function art(i) {
  const u = thumbURL(i);
  if (u) return `<img src="${u}" alt="${esc(i.name)}" loading="lazy">`;
  const col = COLORS[i.colors[0]] || COLORS.gris;
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SIL[i.cat]}" fill="${col.hex}" stroke="rgba(0,0,0,.28)" stroke-width=".6" stroke-linejoin="round"/></svg>`;
}
// Ficha de prenda. En el outfit solo lleva el nombre; en el armario también el tipo. El color ya se ve en la foto.
function tile(i, attrs = '', compact = false) {
  const small = compact ? '' : `<small>${esc(SHORT[i.cat])}</small>`;
  return `<button type="button" class="tile" data-cat="${esc(i.cat)}" ${attrs}><span class="pic">${art(i)}</span><span class="cap">${small}<span class="nm">${esc(i.name)}</span></span></button>`;
}

/* ---------- fecha de la cabecera ---------- */
function renderDate() {
  const t = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  $('#today').textContent = t.charAt(0).toUpperCase() + t.slice(1);
  fitDate();
}
// La fecha va en una sola línea: si no cabe (por ejemplo, miércoles de septiembre o letra grande), se reduce.
function fitDate() {
  const el = $('#today');
  el.style.fontSize = '';
  if (el.scrollWidth > el.clientWidth + 1) {
    const px = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = Math.floor(px * (el.clientWidth / el.scrollWidth) * 10) / 10 + 'px';
  }
}
addEventListener('resize', fitDate);

/* ---------- barra compacta: aparece cuando el título grande sale de la pantalla ---------- */
if ('IntersectionObserver' in window) {
  new IntersectionObserver(([e]) => { $('#navbar').classList.toggle('on', !e.isIntersecting); }, { rootMargin: '-44px 0px 0px 0px' })
    .observe($('#masthead h1'));
}

/* ---------- tema ---------- */
function applyTheme() {
  if (S.theme) document.documentElement.dataset.theme = S.theme;
  else delete document.documentElement.dataset.theme;
}
// Automático sigue al móvil; Claro y Oscuro lo fijan.
function renderTheme() {
  mkChips($('#themeSeg'), [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Oscuro']], v => (S.theme || 'auto') === v, v => {
    S.theme = v === 'auto' ? null : v;
    applyTheme();
    saveState();
  });
}

/* ---------- vista Hoy ---------- */
// Tiempo que usa el motor. Lo rellena el módulo de tiempo; si no hay datos, se usa el modo manual.
const W = { mode: 'manual', temp: 15, tempMin: 15, rain: false };

function weatherCtx() {
  if (W.mode === 'auto') return { temp: W.temp, tempMin: W.tempMin, rain: W.rain };
  return { temp: S.manualTemp, tempMin: S.manualTemp, rain: S.manualRain };
}

let wxOpen = false;
// El ajuste del tiempo se queda plegado salvo que se abra a mano o haga falta poner la temperatura.
function needsManual() { return W.mode !== 'auto' && !(wBusy && S.weatherMode === 'auto'); }
function updateWxPanel() {
  const open = wxOpen || needsManual();
  $('#weatherCard').hidden = !open;
  $('#wxLine').setAttribute('aria-expanded', open);
}

// Icono del tiempo arriba a la derecha. Con la temperatura puesta a mano solo se sabe si llueve.
const CLOUD_UP = 'M7 14h10a3.6 3.6 0 0 0 .5-7.2A5 5 0 0 0 7.6 6 3.8 3.8 0 0 0 7 14z';
const SKY = {
  sun: ['Sol', '<circle class="fill" cx="12" cy="12" r="4.3"/><path d="M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5"/>'],
  cloud: ['Nublado', '<path d="M7 18.5h10a4 4 0 0 0 .6-7.96A5.6 5.6 0 0 0 7.2 9.6a4.45 4.45 0 0 0-.2 8.9z"/>'],
  rain: ['Lluvia', `<path d="${CLOUD_UP}"/><path d="M8.5 17l-1 2.6M12.5 17l-1 2.6M16.5 17l-1 2.6"/>`],
  storm: ['Tormenta', `<path d="${CLOUD_UP}"/><path class="fill" d="M13.2 12.2 8.6 18.2h3.4l-1.3 4.6 5.2-6.6h-3.4l1.8-4z"/>`],
  snow: ['Nieve', '<path d="M12 3.5v17M4.6 7.75l14.8 8.5M4.6 16.25l14.8-8.5M10 5l2 1.6L14 5M10 19l2-1.6 2 1.6"/>'],
  fog: ['Niebla', '<path d="M4 8h12M6 12h14M4 16h14M8 20h8"/>'],
  wind: ['Viento', '<path d="M3 9h10.5a2.5 2.5 0 1 0-2.5-2.5M3 13h15a2.5 2.5 0 1 1-2.5 2.5M3 17h7"/>'],
};
function renderSky() {
  const k = W.mode === 'auto' ? W.sky : S.manualRain ? 'rain' : null;
  const b = $('#skyBtn');
  b.hidden = !SKY[k];
  if (!SKY[k]) return;
  if (b.dataset.sky !== k) b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SKY[k][1]}</svg>`;
  b.dataset.sky = k;
  b.setAttribute('aria-label', `Tiempo de hoy: ${SKY[k][0].toLowerCase()}. Abrir el tiempo`);
}
$('#skyBtn').onclick = () => {
  showTab('today');
  wxOpen = true;
  updateWxPanel();
  $('#weatherCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};

function renderWeather() {
  renderSky();
  const w = weatherCtx();
  $('#tempVal').textContent = w.temp + '°';
  let d = tempWord(w.temp);
  if (W.mode === 'auto' && w.tempMin !== w.temp) d += ', mínima ' + w.tempMin + '°';
  if (w.rain) d += ', lluvia';
  if (W.mode === 'auto' && S.place) d += ' · ' + S.place.name;
  $('#tempDesc').textContent = d;
  $('#manualBox').hidden = !needsManual();
  $('#temp').value = S.manualTemp;
  $('#rain').checked = S.manualRain;
  updateWxPanel();
}
$('#wxLine').onclick = () => {
  wxOpen = !(wxOpen || needsManual());
  updateWxPanel();
  if (wxOpen) $('#weatherCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
};
$('#wxClose').onclick = () => { wxOpen = false; cityOpen = false; renderWeatherBtns(); updateWxPanel(); };

let cur = null, err = null, notes = [], liked = false, wornToday = false;
const seen = new Set();

function next() {
  const ctx = { ...weatherCtx(), occ: S.occ, occName: planName(S.occ), favs: S.favs, score: S.score, pair: S.pair, worn: S.worn, now: Date.now(), rng: Math.random };
  const r = candidates(hereItems(), ctx);
  if (r.err) { err = multi() ? r.err.replace(/\.$/, ` en ${closetName(S.here)}.`) : r.err; cur = null; notes = []; return renderToday(); }
  err = null;
  notes = r.notes;
  cur = (!seen.size && tripToday()) || pickNext(r.list, seen);
  liked = false;
  wornToday = false;
  renderToday();
}

// Si hoy es un día del viaje, lo primero que sale es el outfit que se preparó para hoy.
function tripToday() {
  if (!S.trip) return null;
  const d = S.trip.days.find(x => x.date === localISO());
  if (!d || !d.items.length) return null;
  const items = d.items.map(id => S.items.find(i => i.id === id));
  if (items.some(i => !i)) return null;
  const key = d.items.slice().sort().join('|');
  seen.add(key);
  return { key, items, why: ['es lo que preparaste para el viaje a ' + S.trip.place.name] };
}

const ICON = {
  like: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z"/></svg>',
  dislike: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 11a7.5 7.5 0 0 1 13.2-4.3M19 3.5v4h-4M19.5 13a7.5 7.5 0 0 1-13.2 4.3M5 20.5v-4h4"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/></svg>',
};
const isFav = o => !!o && S.favs.some(f => favKey(f.items) === o.key);
let shownKey = null;

function renderToday() {
  renderWeather();
  const box = $('#outfitBody');
  if (err) {
    shownKey = null;
    box.innerHTML = `<p class="empty">${esc(err)}</p><button class="btn primary" type="button" id="goCloset">Ir a mi armario</button>`;
    $('#goCloset').onclick = () => showTab('closet');
    return;
  }
  if (!cur) { box.innerHTML = `<div class="outfit n3 skel" role="status" aria-label="Preparando tu outfit">${'<span class="ph"></span>'.repeat(3)}</div>`; return; }
  const items = [...cur.items].sort((a, b) => SHOW_ORDER.indexOf(a.cat) - SHOW_ORDER.indexOf(b.cat));
  const fresh = cur.key !== shownKey;
  shownKey = cur.key;
  const ex = cur.items.some(i => i.example);
  box.innerHTML = `
    <div class="outfit n${items.length}${fresh ? ' in' : ''}">${items.map(i => tile(i, `data-edit="${esc(i.id)}" aria-label="${esc(i.name)}"`, true)).join('')}</div>
    <p class="why" id="why">${esc(explain(cur))}</p>
    ${notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}
    ${ex ? '<p class="note">Incluye prendas de ejemplo. Añade las tuyas en Mi armario.</p>' : ''}
    <div class="acts">
      <button class="act" type="button" id="bLike" aria-pressed="${liked}">${ICON.like}<span>${liked ? 'Te gusta' : 'Me gusta'}</span></button>
      <button class="act" type="button" id="bDislike">${ICON.dislike}<span>No me gusta</span></button>
      <button class="act" type="button" id="bNext">${ICON.next}<span>Otra</span></button>
      <button class="act" type="button" id="bSave" aria-pressed="${isFav(cur)}">${ICON.save}<span>${isFav(cur) ? 'Guardado' : 'Guardar'}</span></button>
    </div>
    <button class="btn primary" type="button" id="bWear" aria-pressed="${wornToday}">${wornToday ? 'Anotado para hoy' : 'Me lo pongo hoy'}</button>`;
  $('#bNext').onclick = next;
  $('#bSave').onclick = () => {
    if (isFav(cur)) { toast('Ya está en tus favoritos.'); return; }
    if (S.favs.length >= MAX_FAVS) { toast(`Puedes guardar hasta ${MAX_FAVS} favoritos.`); return; }
    S.favs = [...S.favs, { id: uid(), name: nextFavName(S.favs), items: cur.items.map(i => i.id), createdAt: Date.now() }];
    applyFeedback(S, cur.items, 1);
    saveState();
    toast('Guardado en favoritos. Puedes ponerle nombre en Favoritos.');
    renderToday();
  };
  $('#bDislike').onclick = () => {
    applyFeedback(S, cur.items, -1);
    saveState();
    toast('Anotado. Esa combinación saldrá menos.');
    next();
  };
  $('#bLike').onclick = () => {
    if (liked) return;
    applyFeedback(S, cur.items, 1);
    liked = true;
    saveState();
    toast('Anotado. Saldrá más a menudo.');
    renderToday();
  };
  $('#bWear').onclick = () => {
    if (wornToday) return;
    markWorn(S, cur.items, Date.now());
    wornToday = true;
    saveState();
    toast('Anotado. Estas prendas no saldrán en unos días.');
    renderToday();
  };
}

$('#outfitCard').addEventListener('click', e => {
  const b = e.target.closest('[data-edit]');
  if (!b) return;
  const it = S.items.find(i => i.id === b.dataset.edit);
  if (it) { showTab('closet'); openEdit(it); }
});

function weatherChanged() { seen.clear(); next(); }

let tt;
$('#temp').oninput = e => {
  S.manualTemp = +e.target.value;
  saveState();
  renderWeather();
  clearTimeout(tt);
  tt = setTimeout(weatherChanged, 250);
};
$('#rain').onchange = e => { S.manualRain = e.target.checked; saveState(); weatherChanged(); };

/* ---------- tiempo automático ---------- */
// Resultado del buscador: la ciudad y debajo, aparte, la región y el país.
const cityButton = (c, i) => `<button class="btn small city" type="button" data-i="${i}"><span>${esc(c.name)}</span>${c.detail ? `<small>${esc(c.detail)}</small>` : ''}</button>`;

let wStatus = '';
let wBusy = false;
let cityOpen = false;

function applyForecast(f) {
  W.mode = 'auto';
  W.temp = f.summary.temp;
  W.tempMin = f.summary.tempMin;
  W.rain = f.summary.rain;
  W.sky = f.summary.sky || null; // las previsiones guardadas antes no lo traen
}

function renderWeatherBtns() {
  updateWxPanel();
  const b = [];
  if (S.weatherMode === 'auto') {
    b.push(['wRefresh', wBusy ? 'Actualizando' : 'Actualizar']);
    b.push(['wManual', 'Poner a mano']);
  } else {
    b.push(['wAuto', 'Usar la previsión']);
  }
  b.push(['wCity', cityOpen ? 'Cerrar búsqueda' : 'Buscar ciudad']);
  if (S.place) b.push(['wHere', 'Usar mi ubicación']);
  $('#weatherBtns').innerHTML = b.map(([id, l]) => `<button class="btn small" type="button" id="${id}" ${wBusy && id === 'wRefresh' ? 'disabled' : ''}>${esc(l)}</button>`).join('');
  $('#weatherStatus').textContent = wStatus;
  $('#cityBox').hidden = !cityOpen;
}

$('#weatherBtns').onclick = e => {
  const id = e.target.closest('button')?.id;
  if (id === 'wRefresh') refreshWeather();
  if (id === 'wManual') { S.weatherMode = 'manual'; saveState(); W.mode = 'manual'; wStatus = 'Temperatura puesta a mano.'; renderWeatherBtns(); weatherChanged(); }
  if (id === 'wAuto') { S.weatherMode = 'auto'; saveState(); refreshWeather(); }
  if (id === 'wCity') { cityOpen = !cityOpen; renderWeatherBtns(); if (cityOpen) $('#cityInput').focus(); }
  if (id === 'wHere') { S.place = null; S.weatherMode = 'auto'; saveState(); refreshWeather(); }
};

$('#cityForm').onsubmit = async e => {
  e.preventDefault();
  const q = $('#cityInput').value.trim();
  if (q.length < 2) return;
  const box = $('#cityResults');
  box.innerHTML = '<p class="note">Buscando.</p>';
  try {
    const list = await searchCity(q);
    box.innerHTML = list.length
      ? list.map((c, i) => cityButton(c, i)).join('')
      : '<p class="note">No se encontró esa ciudad.</p>';
    box.onclick = ev => {
      const b = ev.target.closest('[data-i]');
      if (!b) return;
      const c = list[+b.dataset.i];
      S.place = { name: c.name, lat: c.lat, lon: c.lon };
      S.weatherMode = 'auto';
      saveState();
      cityOpen = false;
      box.innerHTML = '';
      $('#cityInput').value = '';
      refreshWeather();
    };
  } catch (err) {
    box.innerHTML = '<p class="note">No se pudo buscar. Revisa la conexión.</p>';
  }
};

function placeLabel() { return S.place ? 'En ' + S.place.name : 'Según tu ubicación'; }

async function refreshWeather() {
  if (S.weatherMode !== 'auto') { W.mode = 'manual'; wStatus = 'Temperatura puesta a mano.'; renderWeatherBtns(); return; }
  wBusy = true;
  renderWeatherBtns();
  const cache = await db.get('weather').catch(() => null);
  const samePlace = c => c && ((S.place && c.place === S.place.name) || (!S.place && !c.place));
  try {
    let pos;
    if (S.place) pos = S.place;
    else {
      try { pos = await getPosition(); } catch (e) { throw Object.assign(new Error('ubicación'), { geo: true, code: e && e.code }); }
    }
    autoHere(pos);
    const f = await fetchForecast(pos.lat, pos.lon);
    f.place = S.place ? S.place.name : null;
    await db.set('weather', f).catch(() => {});
    applyForecast(f);
    wStatus = `${placeLabel()}. Sensación térmica media de 8:00 a 22:00. Actualizado a las ${hhmm(f.fetchedAt)}.`;
  } catch (e) {
    if (cacheUsable(cache) && samePlace(cache)) {
      applyForecast(cache);
      wStatus = `Sin conexión. Previsión guardada de las ${hhmm(cache.fetchedAt)}.`;
    } else {
      W.mode = 'manual';
      wStatus = e.geo
        ? (e.code === 1 ? 'Sin permiso de ubicación. Busca tu ciudad o ajusta la temperatura a mano.' : 'No se pudo saber tu ubicación. Busca tu ciudad o ajusta la temperatura a mano.')
        : 'No se pudo consultar el tiempo. Ajusta la temperatura a mano.';
    }
  }
  wBusy = false;
  renderWeatherBtns();
  weatherChanged();
}

// Al abrir: primero la previsión guardada de hoy, si la hay, y luego se actualiza.
async function loadCachedWeather() {
  if (S.weatherMode !== 'auto') { W.mode = 'manual'; wStatus = 'Temperatura puesta a mano.'; return; }
  const cache = await db.get('weather').catch(() => null);
  const same = cache && ((S.place && cache.place === S.place.name) || (!S.place && !cache.place));
  if (cacheUsable(cache) && same) {
    applyForecast(cache);
    wStatus = `Previsión de las ${hhmm(cache.fetchedAt)}. Actualizando.`;
  } else {
    wStatus = 'Consultando el tiempo.';
  }
}

function renderOcc() {
  const el = $('#occChips');
  el.innerHTML = S.plans.map(p => `<button type="button" class="chip" aria-pressed="${S.occ === p.id}" data-v="${esc(p.id)}">${esc(p.name)}</button>`).join('')
    + '<button type="button" class="chip ghost" id="editPlans">Editar</button>';
  el.onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'editPlans') { showTab('settings'); $('#plansCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    S.occ = b.dataset.v; saveState(); seen.clear(); renderOcc(); next();
  };
}

/* ---------- vista Armario ---------- */
let filter = 'all';
function renderCloset() {
  mkChips($('#filterChips'), [['all', 'Todo'], ...SHOW_ORDER.map(c => [c, SHORT[c]])], v => filter === v, v => { filter = v; renderCloset(); });
  closetView = validCloset(closetView || S.here, S.closets);
  $('#closetViewRow').hidden = !multi();
  if (multi()) mkChips($('#closetSeg'), closetEntries(), v => closetView === v, v => { closetView = v; renderCloset(); });
  const mine = multi() ? itemsIn(S.items, closetView, S.closets) : S.items;
  const list = mine
    .filter(i => filter === 'all' || i.cat === filter)
    .sort((a, b) => SHOW_ORDER.indexOf(a.cat) - SHOW_ORDER.indexOf(b.cat) || (b.createdAt || 0) - (a.createdAt || 0));
  $('#closetTitle').textContent = multi() ? `Prendas en ${closetName(closetView)} (${mine.length})` : 'Prendas (' + S.items.length + ')';
  $('#grid').innerHTML = list.length
    ? list.map(i => tile(i, `data-edit="${esc(i.id)}" aria-label="Editar ${esc(i.name)}"`)).join('')
    : '<p class="empty">No hay prendas de este tipo todavía.</p>';
  $('#exNotice').hidden = !S.items.some(i => i.example);
  renderPlans();
  renderClosets();
  renderFavs();
  $('#backupLast').textContent = S.lastBackup
    ? 'Última copia: ' + new Date(S.lastBackup).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) + '.'
    : 'Aún no has guardado ninguna copia.';
}
$('#grid').onclick = e => {
  const b = e.target.closest('[data-edit]');
  if (!b) return;
  const it = S.items.find(i => i.id === b.dataset.edit);
  if (it) openEdit(it);
};
$('#clearEx').onclick = async () => {
  const ex = S.items.filter(i => i.example);
  for (const i of ex) await db.deleteItem(i.id);
  S.items = S.items.filter(i => !i.example);
  S.favs = dropFavsWith(S.favs, ex.map(i => i.id)).favs;
  saveState();
  renderCloset();
  itemsChanged();
  toast('Prendas de ejemplo quitadas.');
};

/* ---------- favoritos ---------- */
let favDraft = null;       // { id, isNew, name, sel: { cat: idPrenda } }
let favDelPending = false;
const FAV_CATS = ['top', 'bottom', 'dress', 'mid', 'coat', 'shoes'];
const OPTIONAL = { mid: true, coat: true };

function mini(i) { return `<span class="mini" title="${esc(i.name)}">${art(i)}</span>`; }

function renderFavs() {
  const byId = new Map(S.items.map(i => [i.id, i]));
  const list = [...S.favs].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  $('#favList').innerHTML = list.length
    ? list.map(f => {
      const its = f.items.map(x => byId.get(x)).filter(Boolean).sort((a, b) => SHOW_ORDER.indexOf(a.cat) - SHOW_ORDER.indexOf(b.cat));
      return `<button type="button" class="fav-row" data-fav="${esc(f.id)}" aria-label="Editar favorito ${esc(f.name)}">
        <span class="fav-thumbs">${its.map(mini).join('')}</span>
        <span class="fav-name">${esc(f.name)}<small>${its.length} prendas</small></span>
        <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>
      </button>`;
    }).join('')
    : '<p class="empty">Aún no tienes favoritos. Guarda uno desde Hoy con el botón Guardar o créalo aquí.</p>';
  $('#favNew').hidden = !!favDraft;
}

function openFav(f) {
  const sel = {};
  if (f) for (const id of f.items) { const it = S.items.find(i => i.id === id); if (it) sel[it.cat] = id; }
  favDraft = { id: f ? f.id : uid(), isNew: !f, name: f ? f.name : '', sel };
  favDelPending = false;
  $('#favTitle').textContent = f ? 'Editar favorito' : 'Nuevo favorito';
  $('#favName').value = favDraft.name;
  $('#favDelete').hidden = !f;
  $('#favDelete').textContent = 'Borrar favorito';
  $('#favForm').hidden = false;
  renderFavPick();
  renderFavs();
  $('#favCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function closeFav() {
  favDraft = null;
  $('#favForm').hidden = true;
  renderFavs();
  $('#favCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function favSelected() { return Object.values(favDraft.sel).map(id => S.items.find(i => i.id === id)).filter(Boolean); }

function renderFavPick() {
  $('#favPick').innerHTML = FAV_CATS.map(c => {
    const its = S.items.filter(i => i.cat === c);
    if (!its.length) return '';
    return `<div><span class="lbl">${esc(CATS[c])}${OPTIONAL[c] ? ' (opcional)' : ''}</span><div class="plans pick-row">${its.map(i => `
      <button type="button" class="ptile" data-pick="${esc(i.id)}" data-cat="${esc(c)}" aria-pressed="${favDraft.sel[c] === i.id}" aria-label="${esc(i.name)}">
        <span class="pic">${art(i)}</span><span class="nm">${esc(i.name)}</span>
      </button>`).join('')}</div></div>`;
  }).join('');
  const p = favProblem(favSelected());
  $('#favStatus').textContent = p || 'Listo para guardar.';
}

$('#favPick').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]');
  if (!b) return;
  const { pick, cat } = b.dataset;
  const sel = favDraft.sel;
  if (sel[cat] === pick) delete sel[cat];
  else {
    sel[cat] = pick;
    if (cat === 'dress') { delete sel.top; delete sel.bottom; }
    if (cat === 'top' || cat === 'bottom') delete sel.dress;
  }
  renderFavPick();
});
$('#favNew').onclick = () => {
  if (S.favs.length >= MAX_FAVS) { toast(`Puedes guardar hasta ${MAX_FAVS} favoritos.`); return; }
  openFav(null);
};
$('#favList').addEventListener('click', e => {
  const b = e.target.closest('[data-fav]');
  if (!b) return;
  const f = S.favs.find(x => x.id === b.dataset.fav);
  if (f) openFav(f);
});
$('#favCancel').onclick = closeFav;
$('#favForm').onsubmit = e => {
  e.preventDefault();
  const its = favSelected();
  const p = favProblem(its);
  if (p) { toast(p); return; }
  const ids = its.map(i => i.id);
  const key = favKey(ids);
  if (S.favs.some(f => f.id !== favDraft.id && favKey(f.items) === key)) { toast('Ya tienes un favorito con estas prendas.'); return; }
  const others = S.favs.filter(f => f.id !== favDraft.id);
  const old = S.favs.find(f => f.id === favDraft.id);
  const fav = { id: favDraft.id, name: $('#favName').value.trim().slice(0, 40) || (old ? old.name : nextFavName(others)), items: ids, createdAt: old ? old.createdAt : Date.now() };
  S.favs = old ? S.favs.map(f => (f.id === fav.id ? fav : f)) : [...S.favs, fav];
  if (!old) applyFeedback(S, its, 1);
  saveState();
  toast(old ? 'Favorito guardado.' : 'Favorito creado. Saldrá en Hoy cuando encaje con el tiempo y el plan.');
  closeFav();
  itemsChanged();
};
$('#favDelete').onclick = () => {
  if (!favDelPending) { favDelPending = true; $('#favDelete').textContent = 'Toca otra vez para borrar'; return; }
  S.favs = S.favs.filter(f => f.id !== favDraft.id);
  saveState();
  toast('Favorito borrado.');
  closeFav();
  itemsChanged();
};

/* ---------- planes ---------- */
let planDel = null;
function renderPlans() {
  $('#planList').innerHTML = S.plans.map(p => `
    <div class="plan-row">
      <input class="field" type="text" maxlength="20" value="${esc(p.name)}" data-id="${esc(p.id)}" aria-label="Nombre del plan ${esc(p.name)}">
      <button class="btn small" type="button" data-del="${esc(p.id)}" ${S.plans.length < 2 ? 'disabled' : ''}>${planDel === p.id ? 'Toca otra vez' : 'Quitar'}</button>
    </div>`).join('');
}
/* ---------- armarios ---------- */
function renderHere() {
  $('#hereRow').hidden = !multi();
  if (multi()) mkChips($('#hereSeg'), closetEntries(), v => S.here === v, v => { S.here = v; S.hereManualAt = Date.now(); saveState(); seen.clear(); next(); });
}
// Con la ubicación del móvil (o la ciudad elegida para el tiempo) se elige solo el armario más cercano.
// Si se eligió a mano hace menos de 12 horas, se respeta.
const MANUAL_HOURS = 12;
function autoHere(pos) {
  if (!multi() || !pos) return;
  const near = nearestCloset(S.closets, pos);
  if (!near || near === S.here) return;
  if (S.hereManualAt && Date.now() - S.hereManualAt < MANUAL_HOURS * 36e5) return;
  S.here = near;
  saveState();
  renderHere();
  toast(`Estás en ${closetName(near)}: te propongo la ropa de allí.`);
}
let closetDel = null;
const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/></svg>';
let closetPlaceEdit = null; // armario al que se le está buscando ciudad
let closetResults = [];
function renderClosets() {
  $('#closetList').innerHTML = S.closets.map(c => `
    <div class="closet-row">
      <div class="plan-row">
        <input class="field" type="text" maxlength="20" value="${esc(c.name)}" data-cid="${esc(c.id)}" aria-label="Nombre del armario ${esc(c.name)}">
        <span class="note">${itemsIn(S.items, c.id, S.closets).length}</span>
        <button class="btn small" type="button" data-cdel="${esc(c.id)}" ${S.closets.length < 2 ? 'disabled' : ''}>${closetDel === c.id ? 'Toca otra vez' : 'Quitar'}</button>
      </div>
      <div class="cp-line">${PIN}<span>${c.place ? esc(c.place.name) : 'Sin ciudad'}</span>
        <button class="btn link" type="button" data-cplace="${esc(c.id)}" aria-label="${c.place ? 'Cambiar' : 'Poner'} la ciudad de ${esc(c.name)}">${closetPlaceEdit === c.id ? 'Cerrar' : c.place ? 'Cambiar' : 'Poner ciudad'}</button></div>
      ${closetPlaceEdit === c.id ? `<div class="cp-edit">
        <form class="search" data-cform="${esc(c.id)}">
          <input class="field" type="search" autocomplete="off" placeholder="Ciudad de este armario" aria-label="Ciudad del armario ${esc(c.name)}">
          <button class="btn small" type="submit">Buscar</button>
        </form>
        <div class="results">${closetResults.map((r, i) => cityButton(r, i)).join('')}</div>
        ${c.place ? `<button class="btn link" type="button" data-cnoplace="${esc(c.id)}">Quitar la ciudad</button>` : ''}
      </div>` : ''}
    </div>`).join('');
}
$('#closetList').addEventListener('submit', async e => {
  const f = e.target.closest('[data-cform]');
  if (!f) return;
  e.preventDefault();
  const q = f.querySelector('input').value.trim();
  if (q.length < 2) return;
  const box = f.nextElementSibling;
  box.innerHTML = '<p class="note">Buscando.</p>';
  try {
    closetResults = await searchCity(q);
    box.innerHTML = closetResults.length ? closetResults.map((r, i) => cityButton(r, i)).join('') : '<p class="note">No se encontró esa ciudad.</p>';
  } catch (err) {
    box.innerHTML = '<p class="note">No se pudo buscar. Revisa la conexión.</p>';
  }
});
function closetsChanged() {
  S.here = validCloset(S.here, S.closets);
  if (S.trip) {
    S.trip.from = validCloset(S.trip.from, S.closets);
    if (S.trip.there && !S.closets.some(c => c.id === S.trip.there)) S.trip.there = null;
  }
  saveState();
  renderHere();
  renderClosets();
  renderCloset();
  itemsChanged();
}
$('#closetList').addEventListener('change', e => {
  const id = e.target.dataset.cid;
  if (!id) return;
  const r = renameCloset(S.closets, id, e.target.value);
  if (r.err) { toast(r.err); renderClosets(); return; }
  S.closets = r.closets;
  closetsChanged();
  toast('Armario renombrado.');
});
$('#closetList').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.cid) e.target.blur(); });
$('#closetList').addEventListener('click', async e => {
  const open = e.target.closest('[data-cplace]');
  if (open) {
    closetPlaceEdit = closetPlaceEdit === open.dataset.cplace ? null : open.dataset.cplace;
    closetResults = [];
    renderClosets();
    if (closetPlaceEdit) $('#closetList [data-cform] input').focus();
    return;
  }
  const pick = e.target.closest('.cp-edit [data-i]');
  if (pick && closetPlaceEdit) {
    const r = closetResults[+pick.dataset.i];
    S.closets = setClosetPlace(S.closets, closetPlaceEdit, { name: r.name, lat: r.lat, lon: r.lon });
    closetPlaceEdit = null;
    closetResults = [];
    closetsChanged();
    toast(`Ciudad guardada. Cuando estés en ${r.name}, Hoy usará este armario.`);
    return;
  }
  const none = e.target.closest('[data-cnoplace]');
  if (none) {
    S.closets = setClosetPlace(S.closets, none.dataset.cnoplace, null);
    closetPlaceEdit = null;
    closetsChanged();
    return;
  }
  const b = e.target.closest('[data-cdel]');
  if (!b) return;
  const id = b.dataset.cdel;
  if (closetDel !== id) { closetDel = id; renderClosets(); return; }
  closetDel = null;
  const name = closetName(id);
  const r = removeCloset(S.closets, S.items, id);
  if (r.err) { toast(r.err); renderClosets(); return; }
  try { if (r.changed.length) await db.putItems(r.changed); } catch (err) { toast('No se pudo guardar. Revisa el espacio libre del móvil.'); return; }
  const byId = new Map(r.changed.map(i => [i.id, i]));
  S.items = S.items.map(i => byId.get(i.id) || i);
  S.closets = r.closets;
  closetsChanged();
  toast(r.changed.length ? `${name} quitado. Su ropa pasa a ${r.fallback.name}.` : `${name} quitado.`);
});
$('#closetForm').onsubmit = e => {
  e.preventDefault();
  const r = addCloset(S.closets, $('#closetInput').value, uid());
  if (r.err) { toast(r.err); return; }
  const first = S.closets.length === 1;
  S.closets = r.closets;
  $('#closetInput').value = '';
  closetsChanged();
  toast(first ? 'Armario añadido. Pon nombre al primero, por ejemplo Madrid, y elige en cada prenda dónde está.' : 'Armario añadido.');
};

// Si se quita un plan que usaba algún día del viaje, ese día pasa al primer plan.
function fixTripPlans() {
  if (!S.trip) return;
  const ok = id => S.plans.some(p => p.id === id);
  for (const d of S.trip.days) if (!ok(d.occ)) d.occ = S.plans[0].id;
  if (!ok(S.trip.occ)) S.trip.occ = S.plans[0].id;
}
function plansChanged() {
  if (!S.plans.some(p => p.id === S.occ)) S.occ = S.plans[0].id;
  S.last.occ = S.last.occ.filter(o => S.plans.some(p => p.id === o));
  if (!S.last.occ.length) S.last.occ = [S.plans[0].id];
  fixTripPlans();
  saveState();
  renderOcc();
  renderPlans();
  itemsChanged();
}
$('#planList').addEventListener('change', e => {
  const inp = e.target.closest('[data-id]');
  if (!inp) return;
  const r = renamePlan(S.plans, inp.dataset.id, inp.value);
  if (r.err) { toast(r.err); renderPlans(); return; }
  S.plans = r.plans;
  plansChanged();
  toast('Plan renombrado.');
});
$('#planList').addEventListener('click', async e => {
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const id = b.dataset.del;
  if (planDel !== id) { planDel = id; renderPlans(); return; }
  planDel = null;
  const name = planName(id);
  const r = removePlan(S.plans, S.items, id);
  if (r.err) { toast(r.err); renderPlans(); return; }
  try { if (r.changed.length) await db.putItems(r.changed); } catch (err) { toast('No se pudo guardar. Revisa el espacio libre del móvil.'); return; }
  const byId = new Map(r.changed.map(i => [i.id, i]));
  S.items = S.items.map(i => byId.get(i.id) || i);
  S.plans = r.plans;
  plansChanged();
  renderCloset();
  toast(r.moved ? `${name} quitado. ${r.moved === 1 ? 'Una prenda pasa' : r.moved + ' prendas pasan'} a ${r.fallback.name}.` : `${name} quitado.`);
});
$('#planForm').onsubmit = e => {
  e.preventDefault();
  const r = addPlan(S.plans, $('#planInput').value, uid());
  if (r.err) { toast(r.err); return; }
  S.plans = r.plans;
  $('#planInput').value = '';
  plansChanged();
  toast('Plan añadido. Márcalo en las prendas que sirvan para él.');
};

/* ---------- formulario de prenda ---------- */
let draft = null;      // prenda en edición
let queue = [];        // fotos pendientes de pasar por el formulario
let queueTotal = 0;
let queueDone = 0;
let pendingDelete = false;

function blankDraft() {
  return {
    id: uid(), isNew: true, name: '', cat: S.last.cat, colors: [], pattern: false,
    warm: S.last.warm, occ: [...S.last.occ], loc: validCloset(closetView || S.here, S.closets), photo: null, thumb: null, canvas: null, sugg: [], example: false,
  };
}

function showForm(on) {
  $('#itemForm').hidden = !on;
  $('#addStart').hidden = on;
  if (on) $('#addCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function toggleColor(name) {
  const at = draft.colors.indexOf(name);
  if (at >= 0) draft.colors.splice(at, 1);
  else {
    if (draft.colors.length >= MAX_COLORS) draft.colors.pop();
    draft.colors.push(name);
  }
}

function renderColors() {
  const sw = $('#fColor');
  sw.innerHTML = Object.entries(COLORS).map(([n, c]) => {
    const on = draft.colors.includes(n);
    return `<button type="button" class="sw" aria-label="${esc(n)}" title="${esc(n)}" aria-pressed="${on}" data-c="${esc(n)}" style="background:${c.hex}"></button>`;
  }).join('');
  sw.onclick = e => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    toggleColor(b.dataset.c);
    renderColors();
  };
  const sg = $('#fSugg');
  $('#suggBox').hidden = !draft.sugg.length;
  sg.innerHTML = draft.sugg.map(s => {
    const on = draft.colors.includes(s.name);
    return `<button type="button" class="pick" aria-pressed="${on}" data-c="${esc(s.name)}"><i style="background:${COLORS[s.name].hex}"></i>${esc(s.name)}</button>`;
  }).join('');
  sg.onclick = e => {
    const b = e.target.closest('[data-c]');
    if (!b) return;
    toggleColor(b.dataset.c);
    renderColors();
  };
  $('#colorLbl').textContent = draft.colors.length ? 'Color: ' + draft.colors.join(', ') : 'Color';
}

function renderForm() {
  $('#formTitle').textContent = draft.isNew ? 'Nueva prenda' : 'Editar prenda';
  $('#formProgress').textContent = queueTotal > 1 ? `${queueDone + 1} de ${queueTotal}` : '';
  mkChips($('#fCat'), Object.entries(CATS), v => draft.cat === v, v => { draft.cat = v; });
  mkChips($('#fWarm'), Object.entries(WARM), v => String(draft.warm) === v, v => { draft.warm = +v; });
  mkChips($('#fOcc'), planEntries(), v => draft.occ.includes(v), v => {
    draft.occ = draft.occ.includes(v) ? draft.occ.filter(x => x !== v) : [...draft.occ, v];
  });
  $('#fLocBox').hidden = !multi();
  mkChips($('#fLoc'), closetEntries(), v => draft.loc === v, v => { draft.loc = v; });
  $('#fPattern').checked = draft.pattern;
  $('#fName').value = draft.name;
  $('#fCancel').textContent = queue.length ? 'Saltar' : 'Cancelar';
  $('#fSave').textContent = queue.length ? 'Guardar y seguir' : 'Guardar';
  pendingDelete = false;
  $('#fDelete').hidden = draft.isNew;
  $('#fDelete').textContent = 'Borrar prenda';
  $('#pickMark').hidden = true;
  const hasPhoto = !!draft.canvas;
  $('#photoWrap').hidden = !hasPhoto;
  $('#photoHint').hidden = !hasPhoto;
  $('#fPhotoCamLbl').textContent = hasPhoto ? 'Otra foto' : 'Hacer foto';
  $('#fPhotoPickLbl').textContent = hasPhoto ? 'Cambiar foto' : 'Elegir foto';
  $('#fPhotoDel').hidden = !hasPhoto;
  if (hasPhoto) {
    const c = $('#photoCanvas');
    c.width = draft.canvas.width;
    c.height = draft.canvas.height;
    c.getContext('2d').drawImage(draft.canvas, 0, 0);
  }
  renderColors();
}

// Detección automática: propone hasta 3 colores y deja marcados los más probables.
function analyzeDraft(select = true) {
  try { draft.sugg = detectFromCanvas(draft.canvas); } catch (e) { draft.sugg = []; }
  if (select) draft.colors = preselect(draft.sugg);
}

// Tocar la foto toma el color de ese punto y lo pone como color principal.
$('#photoCanvas').addEventListener('click', e => {
  if (!draft || !draft.canvas) return;
  const c = e.currentTarget, r = c.getBoundingClientRect();
  const x = (e.clientX - r.left) * (c.width / r.width), y = (e.clientY - r.top) * (c.height / r.height);
  const { name } = pickColor(c, x, y);
  draft.colors = [name, ...draft.colors.filter(n => n !== name)].slice(0, MAX_COLORS);
  if (!draft.sugg.some(s => s.name === name)) draft.sugg = [{ name, share: 1 }, ...draft.sugg].slice(0, 4);
  const m = $('#pickMark');
  m.style.left = (e.clientX - r.left) + 'px';
  m.style.top = (e.clientY - r.top) + 'px';
  m.hidden = false;
  renderColors();
  toast('Color tomado: ' + name + '.');
});

async function startQueue(files) {
  queue = [...files].filter(f => f.type.startsWith('image/') || !f.type);
  queueTotal = queue.length;
  queueDone = 0;
  if (!queue.length) return;
  await nextInQueue();
}

async function nextInQueue() {
  const f = queue.shift();
  if (!f) { draft = null; queueTotal = 0; showForm(false); return; }
  draft = blankDraft();
  try {
    const r = await processPhoto(f);
    Object.assign(draft, { photo: r.photo, thumb: r.thumb, canvas: r.canvas });
    analyzeDraft();
  } catch (e) {
    toast('No se pudo leer esa foto. Prueba con otra.');
    queueDone++;
    return nextInQueue();
  }
  renderForm();
  showForm(true);
}

async function openEdit(it) {
  queue = []; queueTotal = 0; queueDone = 0;
  draft = { ...it, loc: locOf(it, S.closets), colors: [...it.colors], occ: [...it.occ], isNew: false, canvas: null, sugg: [] };
  if (it.photo) {
    try { draft.canvas = drawScaled(await loadBitmap(it.photo), 800); analyzeDraft(false); } catch (e) { draft.canvas = null; }
  }
  renderForm();
  showForm(true);
}

$('#fileCamera').onchange = e => { startQueue(e.target.files); e.target.value = ''; };
$('#fileGallery').onchange = e => { startQueue(e.target.files); e.target.value = ''; };

// Cambiar la foto de la prenda que se está editando. Los colores elegidos se quedan;
// solo se proponen de nuevo si la prenda no tenía ninguno.
async function replacePhoto(e) {
  const f = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!f || !draft) return;
  try {
    const r = await processPhoto(f);
    Object.assign(draft, { photo: r.photo, thumb: r.thumb, canvas: r.canvas });
    analyzeDraft(!draft.colors.length);
  } catch (err) {
    toast('No se pudo leer esa foto. Prueba con otra.');
    return;
  }
  renderForm();
  toast('Foto cambiada. Se guarda al pulsar Guardar.');
}
$('#fPhotoCam').onchange = replacePhoto;
$('#fPhotoPick').onchange = replacePhoto;
$('#fPhotoDel').onclick = () => {
  Object.assign(draft, { photo: null, thumb: null, canvas: null, sugg: [] });
  renderForm();
  toast('Foto quitada. Se guarda al pulsar Guardar.');
};
$('#addNoPhoto').onclick = () => {
  queue = []; queueTotal = 0; queueDone = 0;
  draft = blankDraft();
  renderForm();
  showForm(true);
};
$('#fPattern').onchange = e => { draft.pattern = e.target.checked; };
$('#fName').oninput = e => { draft.name = e.target.value; };

$('#fCancel').onclick = () => {
  queueDone++;
  if (queue.length) nextInQueue();
  else { draft = null; queueTotal = 0; showForm(false); }
};

$('#itemForm').onsubmit = async e => {
  e.preventDefault();
  if (!draft.occ.length) { toast('Elige para qué plan sirve la prenda.'); return; }
  if (!draft.colors.length && !draft.pattern) { toast('Elige al menos un color o marca estampado.'); return; }
  const nm = draft.name.trim() || (SHORT[draft.cat] + ' ' + (draft.pattern ? 'estampado' : draft.colors[0]));
  const item = {
    id: draft.id, name: nm, cat: draft.cat, colors: draft.colors.slice(0, MAX_COLORS), pattern: draft.pattern,
    warm: draft.warm, occ: draft.occ, loc: validCloset(draft.loc, S.closets), photo: draft.photo, thumb: draft.thumb, example: !!draft.example,
    createdAt: draft.createdAt || Date.now(),
  };
  try {
    await db.putItem(item);
  } catch (err) {
    toast('No se pudo guardar. Revisa el espacio libre del móvil.');
    return;
  }
  const at = S.items.findIndex(i => i.id === item.id);
  if (at >= 0) S.items[at] = item; else S.items.push(item);
  if (draft.isNew) {
    S.last = { cat: item.cat, warm: item.warm, occ: [...item.occ] };
    saveState();
  }
  toast(draft.isNew ? 'Prenda guardada.' : 'Cambios guardados.');
  queueDone++;
  renderCloset();
  itemsChanged();
  if (queue.length) nextInQueue();
  else { draft = null; queueTotal = 0; showForm(false); }
};

$('#fDelete').onclick = async () => {
  if (!pendingDelete) {
    pendingDelete = true;
    $('#fDelete').textContent = 'Toca otra vez para borrar';
    return;
  }
  await db.deleteItem(draft.id);
  forgetURL(draft.id);
  S.items = S.items.filter(i => i.id !== draft.id);
  const fr = dropFavsWith(S.favs, [draft.id]);
  S.favs = fr.favs;
  if (fr.removed) saveState();
  draft = null;
  showForm(false);
  renderCloset();
  itemsChanged();
  toast(fr.removed ? `Prenda borrada. ${fr.removed === 1 ? 'Se quitó un favorito que la llevaba.' : 'Se quitaron ' + fr.removed + ' favoritos que la llevaban.'}` : 'Prenda borrada.');
};

function itemsChanged() { seen.clear(); next(); }

/* ---------- copia de seguridad ---------- */
const bStatus = t => { $('#backupStatus').textContent = t; };

$('#exportBtn').onclick = async () => {
  bStatus('Preparando la copia.');
  try {
    const items = [];
    for (const i of S.items) {
      items.push({ ...i, photo: i.photo ? await blobToDataURL(i.photo) : null, thumb: i.thumb ? await blobToDataURL(i.thumb) : null });
    }
    const blob = new Blob([JSON.stringify(buildBackup(items, S))], { type: 'application/json' });
    const name = backupFileName();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    S.lastBackup = Date.now();
    saveState();
    renderCloset();
    bStatus(`Copia lista: ${name}, ${S.items.length} prendas, ${blob.size < 1048576 ? Math.max(1, Math.round(blob.size / 1024)) + ' KB' : (blob.size / 1048576).toFixed(1).replace('.', ',') + ' MB'}. Guárdala fuera del móvil, por ejemplo en tu nube o por correo.`);
  } catch (e) {
    bStatus('No se pudo preparar la copia.');
  }
};

$('#importFile').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let parsed;
  try {
    parsed = parseBackup(await f.text());
  } catch (err) {
    bStatus(err.message);
    return;
  }
  const box = $('#backupStatus');
  box.innerHTML = `La copia tiene ${parsed.items.length} prendas${parsed.skipped ? ` (${parsed.skipped} no se pueden leer)` : ''}. Sustituirá tu armario actual de ${S.items.length} prendas.
    <span class="btns" style="margin-top:10px"><button class="btn" type="button" id="impNo">Cancelar</button><button class="btn primary" type="button" id="impYes">Sustituir</button></span>`;
  $('#impNo').onclick = () => bStatus('');
  $('#impYes').onclick = async () => {
    bStatus('Recuperando.');
    try {
      const items = [];
      for (const i of parsed.items) {
        items.push({ ...i, photo: i.photo ? await dataURLToBlob(i.photo) : null, thumb: i.thumb ? await dataURLToBlob(i.thumb) : null });
      }
      await db.replaceItems(items);
      S.items.forEach(i => forgetURL(i.id));
      S.items = items;
      Object.assign(S, parsed.state);
      S.seeded = true;
      S.closets = normClosets(S.closets);
      S.here = validCloset(S.here, S.closets);
      saveState();
      renderHere();
      renderOcc();
      renderTripRow();
      renderCloset();
      itemsChanged();
      bStatus(`Armario recuperado: ${items.length} prendas.`);
    } catch (err) {
      bStatus('No se pudo recuperar la copia. Tu armario no ha cambiado.');
    }
  };
};

/* ---------- viaje ---------- */
// Una pantalla dentro de Hoy: destino, fechas y plan; después la maleta y un outfit por día.
const MONTH = { day: 'numeric', month: 'long', timeZone: 'UTC' };
const isoDate = iso => new Date(iso + 'T12:00:00Z');
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
function rangeLabel(a, b) {
  const da = isoDate(a), db2 = isoDate(b);
  if (a === b) return 'El ' + da.toLocaleDateString('es-ES', MONTH);
  if (a.slice(0, 7) === b.slice(0, 7)) return `Del ${da.getUTCDate()} al ${db2.toLocaleDateString('es-ES', MONTH)}`;
  return `Del ${da.toLocaleDateString('es-ES', MONTH)} al ${db2.toLocaleDateString('es-ES', MONTH)}`;
}
const dayLabel = iso => cap(isoDate(iso).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', timeZone: 'UTC' }));
// Ropa del viaje: la del armario de salida y, si hay, la que ya está en el destino.
function tripThere() { return S.trip && S.trip.there && multi() ? new Set(itemsIn(S.items, S.trip.there, S.closets).map(i => i.id)) : new Set(); }
function tripPool() {
  if (!multi() || !S.trip) return S.items;
  const from = validCloset(S.trip.from, S.closets), there = S.trip.there;
  return S.items.filter(i => { const l = locOf(i, S.closets); return l === from || l === there; });
}
const tripBase = () => ({ there: tripThere(), occ: S.trip.occ, names: Object.fromEntries(S.plans.map(p => [p.id, p.name])), favs: S.favs, score: S.score, pair: S.pair, rng: Math.random });
const daysWord = n => (n === 1 ? '1 día' : n + ' días');
const plansSummary = days => countPlans(days).map(x => `${planName(x.occ) || 'Casual'} ${daysWord(x.days)}`).join(', ');
// El plan con más días es el principal: recibe los días que se quitan a otros.
const mainPlan = counts => [...counts].sort((a, b) => b.days - a.days)[0]?.occ;
const byIdNow = () => new Map(S.items.map(i => [i.id, i]));

let tripDraft = null, tripBusy = false, tripDel = false, tripSeen = [];

function renderTripRow() {
  const t = S.trip;
  $('#tripRowTitle').textContent = t ? 'Viaje a ' + t.place.name : 'Preparar un viaje';
  $('#tripRowSub').textContent = t ? rangeLabel(t.start, t.end) : 'Ropa para cada día con el tiempo de allí';
}
$('#tripRow').onclick = () => openTrip();
$('#tripBack').onclick = () => showTab('today');

function openTrip() {
  showTab('trip');
  if (S.trip) { tripDraft = null; renderTripOut(); refreshTrip(); } else openTripForm();
}

function openTripForm() {
  const today = localISO();
  const t = S.trip;
  tripDraft = t
    ? { there: t.there || '', place: t.place, start: t.start < today ? today : t.start, end: t.end, counts: countPlans(t.days), main: mainPlan(countPlans(t.days)) || t.occ }
    : { there: '', place: null, start: addDays(today, 1), end: addDays(today, 3), counts: [], main: S.occ };
  tripDel = false;
  $('#tripTitle').textContent = t ? 'Cambiar viaje' : 'Preparar un viaje';
  $('#tripForm').hidden = false;
  $('#tripOut').hidden = true;
  $('#tripCity').value = tripDraft.place ? tripDraft.place.name : '';
  $('#tripCityResults').innerHTML = tripDraft.place ? placeChosen(tripDraft.place) : '';
  for (const id of ['#tripStart', '#tripEnd']) $(id).min = today;
  $('#tripStart').value = tripDraft.start;
  $('#tripEnd').value = tripDraft.end;
  $('#tripStatus').textContent = '';
  $('#tripCancel').hidden = !t;
  renderTripPlans();
  renderTripThere();
}
// Ropa en el destino: solo con más de un armario.
function renderTripThere() {
  const others = S.closets.filter(c => c.id !== S.here);
  $('#tripThereBox').hidden = !multi();
  if (multi()) mkChips($('#tripThere'), [['', 'No'], ...others.map(c => [c.id, 'Sí, en ' + c.name])], v => tripDraft.there === v, v => { tripDraft.there = v; });
}

// Días por plan: cada plan con su número de días; la suma es siempre la duración del viaje.
function tripLength() {
  const a = $('#tripStart').value, b = $('#tripEnd').value;
  if (!a || !b || b < a) return 0;
  return Math.min(daysBetween(a, b) + 1, MAX_TRIP_DAYS);
}
function renderTripPlans() {
  if (!tripDraft) return;
  const n = tripLength();
  if (!S.plans.some(p => p.id === tripDraft.main)) tripDraft.main = S.plans[0].id;
  tripDraft.counts = fitCounts(tripDraft.counts.filter(x => S.plans.some(p => p.id === x.occ)), n, tripDraft.main);
  const days = occ => (tripDraft.counts.find(x => x.occ === occ) || { days: 0 }).days;
  $('#tripPlans').innerHTML = `<div class="group plan-count">${S.plans.map(p => {
    const d = days(p.id);
    return `<div class="pc-row${d ? ' on' : ''}"><span class="pc-name">${esc(p.name)}</span>
      <button type="button" class="pc-btn" data-step="-1" data-occ="${esc(p.id)}" aria-label="Un día menos de ${esc(p.name)}" ${d ? '' : 'disabled'}>−</button>
      <span class="pc-n" aria-label="${esc(daysWord(d))} de ${esc(p.name)}">${d}</span>
      <button type="button" class="pc-btn" data-step="1" data-occ="${esc(p.id)}" aria-label="Un día más de ${esc(p.name)}" ${n && d < n ? '' : 'disabled'}>+</button></div>`;
  }).join('')}</div>
  <p class="note">${n ? `${daysWord(n)} en total. ` : ''}Toca + para darle días a otro plan. Después puedes cambiar el plan de cada día.</p>`;
}
$('#tripPlans').addEventListener('click', e => {
  const b = e.target.closest('[data-step]');
  if (!b || !tripDraft) return;
  tripDraft.counts = stepCount(tripDraft.counts, b.dataset.occ, +b.dataset.step, tripDraft.main);
  renderTripPlans();
});
for (const id of ['#tripStart', '#tripEnd']) $(id).addEventListener('change', renderTripPlans);
const placeChosen = p => `<p class="note">Destino: ${esc(p.name)}${p.detail ? ', ' + esc(p.detail) : ''}.</p>`;

async function tripSearch() {
  const q = $('#tripCity').value.trim();
  if (q.length < 2) return;
  const box = $('#tripCityResults');
  box.innerHTML = '<p class="note">Buscando.</p>';
  try {
    const list = await searchCity(q);
    box.innerHTML = list.length
      ? list.map((c, i) => cityButton(c, i)).join('')
      : '<p class="note">No se encontró esa ciudad.</p>';
    box.onclick = ev => {
      const b = ev.target.closest('[data-i]');
      if (!b) return;
      const c = list[+b.dataset.i];
      tripDraft.place = { name: c.name, detail: c.detail, lat: c.lat, lon: c.lon };
      $('#tripCity').value = c.name;
      box.innerHTML = placeChosen(tripDraft.place);
      // Si allí hay un armario con ciudad, se marca que hay ropa allí.
      if (multi()) {
        const near = nearestCloset(S.closets.filter(x => x.id !== S.here), c);
        tripDraft.there = near || '';
        renderTripThere();
        if (near) box.innerHTML += `<p class="note">Tienes ropa en ${esc(closetName(near))}: la tendré en cuenta.</p>`;
      }
    };
  } catch (e) {
    box.innerHTML = '<p class="note">No se pudo buscar. Revisa la conexión.</p>';
  }
}
$('#tripCityBtn').onclick = tripSearch;
$('#tripCity').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); tripSearch(); } });
$('#tripCity').addEventListener('input', () => {
  if (tripDraft && tripDraft.place && $('#tripCity').value.trim() !== tripDraft.place.name) {
    tripDraft.place = null;
    $('#tripCityResults').innerHTML = '';
  }
});
$('#tripCancel').onclick = () => { tripDraft = null; renderTripOut(); };

$('#tripForm').onsubmit = async e => {
  e.preventDefault();
  if (tripBusy || !tripDraft) return;
  const st = $('#tripStatus');
  tripDraft.start = $('#tripStart').value;
  tripDraft.end = $('#tripEnd').value;
  if (!tripDraft.place) { st.textContent = $('#tripCity').value.trim() ? 'Toca Buscar y elige el destino de la lista.' : 'Escribe el destino y toca Buscar.'; return; }
  const bad = tripProblem(tripDraft.start, tripDraft.end, localISO());
  if (bad) { st.textContent = bad; return; }
  tripBusy = true;
  $('#tripGo').disabled = true;
  st.textContent = `Mirando el tiempo en ${tripDraft.place.name}.`;
  try {
    const days = await fetchTripWeather(tripDraft.place, tripDraft.start, tripDraft.end);
    const old = S.trip;
    const counts = fitCounts(tripDraft.counts, days.length, tripDraft.main);
    const occs = assignPlans(days.length, counts);
    days.forEach((d, i) => { d.occ = occs[i] || tripDraft.main; });
    S.trip = { from: S.here, there: multi() && tripDraft.there ? tripDraft.there : null, place: tripDraft.place, start: tripDraft.start, end: tripDraft.end, occ: mainPlan(counts) || tripDraft.main, days: [], packed: [], updatedAt: Date.now() };
    const r = planTrip(tripPool(), days, tripBase());
    if (r.err) { S.trip = old; st.textContent = r.err; return; }
    S.trip.days = r.days;
    const used = new Set(r.days.flatMap(d => d.items));
    S.trip.packed = old ? old.packed.filter(id => used.has(id)) : [];
    tripSeen = r.days.map(() => new Set());
    tripDraft = null;
    saveState();
    renderTripOut();
    seen.clear(); next();
    window.scrollTo(0, 0);
  } catch (err) {
    st.textContent = 'No se pudo consultar el tiempo de allí. Revisa la conexión y vuelve a probar.';
  } finally {
    tripBusy = false;
    $('#tripGo').disabled = false;
  }
};

const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12.5l4 4 8-9"/></svg>';
function renderTripOut() {
  const t = S.trip;
  if (!t) return openTripForm();
  $('#tripForm').hidden = true;
  $('#tripOut').hidden = false;
  $('#tripTitle').textContent = 'Viaje a ' + t.place.name;
  $('#tripSub').textContent = `${rangeLabel(t.start, t.end)}. ${plansSummary(t.days)}.` + (t.there && multi() ? ` Usa también tu ropa de ${closetName(t.there)}.` : '');
  const est = t.days.some(d => d.est);
  $('#tripEst').hidden = !est;
  $('#tripEst').textContent = 'Aún falta para el viaje: los días marcados como aproximado usan el tiempo de esas fechas en los últimos años. Se actualizará con la previsión cuando falten menos de 16 días.';
  const all = packingList(t.days, S.items, tripThere());
  const list = all.filter(x => !x.there), already = all.filter(x => x.there);
  const packed = new Set(t.packed);
  const done = list.filter(x => packed.has(x.item.id)).length;
  $('#tripBag').innerHTML = `
    <div class="card-head"><h3>La maleta</h3><span class="progress" id="bagCount">${done} de ${list.length} metidas</span></div>
    <div class="bag">${list.map(({ item, times }) => `
      <label class="bag-row"><input class="vh" type="checkbox" data-pack="${esc(item.id)}" ${packed.has(item.id) ? 'checked' : ''}>
        ${mini(item)}<span class="nm">${esc(item.name)}<small>${times === 1 ? '1 día' : times + ' días'}</small></span><span class="check">${CHECK}</span></label>`).join('')}
    </div>
    ${already.length ? `<span class="lbl bag-there">Ya está en ${esc(closetName(t.there))}</span><div class="bag">${already.map(({ item, times }) => `
      <div class="bag-row there">${mini(item)}<span class="nm">${esc(item.name)}<small>${daysWord(times)}</small></span></div>`).join('')}</div>` : ''}`;
  const by = byIdNow();
  $('#tripDays').innerHTML = t.days.map((d, i) => {
    const items = d.items.map(id => by.get(id)).filter(Boolean).sort((a, b) => SHOW_ORDER.indexOf(a.cat) - SHOW_ORDER.indexOf(b.cat));
    const wx = `${d.temp}°${d.tempMin !== d.temp ? ', mínima ' + d.tempMin + '°' : ''}${d.rain ? ', lluvia' : ''}${d.est ? ', aproximado' : ''}`;
    const sk = SKY[d.sky] ? `<svg class="day-sky" data-sky="${d.sky}" viewBox="0 0 24 24" role="img" aria-label="${SKY[d.sky][0]}">${SKY[d.sky][1]}</svg>` : '';
    return `<div class="card day">
      <div class="card-head"><h3>${esc(dayLabel(d.date))}</h3><span class="day-wx">${sk}<span>${esc(wx)}</span></span></div>
      <label class="day-plan"><span>Plan</span><select data-plan-day="${i}" aria-label="Plan del ${esc(dayLabel(d.date).toLowerCase())}">${S.plans.map(p => `<option value="${esc(p.id)}" ${p.id === d.occ ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <div class="outfit n${items.length}">${items.map(it => tile(it, 'tabindex="-1"', true)).join('')}</div>
      <div class="day-foot"><p class="note">${esc(explain({ why: d.why || [] }))}</p><button class="btn small" type="button" data-other="${i}">Otra</button></div>
    </div>`;
  }).join('');
  $('#tripDelete').textContent = tripDel ? 'Toca otra vez para borrar' : 'Borrar viaje';
}

$('#tripBag').addEventListener('change', e => {
  const id = e.target.dataset.pack;
  if (!id || !S.trip) return;
  const set = new Set(S.trip.packed);
  if (e.target.checked) set.add(id); else set.delete(id);
  S.trip.packed = [...set];
  saveState();
  const n = $('#tripBag').querySelectorAll('input:checked').length;
  $('#bagCount').textContent = `${n} de ${$('#tripBag').querySelectorAll('input').length} metidas`;
});
// Cambiar el plan de un día: se busca otro outfit para ese día.
$('#tripDays').addEventListener('change', e => {
  const sel = e.target.closest('[data-plan-day]');
  if (!sel || !S.trip) return;
  const i = +sel.dataset.planDay;
  S.trip.days[i] = { ...S.trip.days[i], occ: sel.value };
  const r = bestForDay(tripPool(), S.trip, i, tripBase());
  if (r.err) { toast(r.err); return; }
  S.trip.days[i].items = r.items;
  S.trip.days[i].why = r.why;
  tripSeen[i] = new Set();
  const used = new Set(S.trip.days.flatMap(d => d.items));
  S.trip.packed = S.trip.packed.filter(id => used.has(id));
  saveState();
  renderTripOut();
  if (S.trip.days[i].date === localISO()) { seen.clear(); next(); }
});
$('#tripDays').addEventListener('click', e => {
  const b = e.target.closest('[data-other]');
  if (!b || !S.trip) return;
  const i = +b.dataset.other;
  tripSeen[i] = tripSeen[i] || new Set();
  const r = replanDay(tripPool(), S.trip, i, tripBase(), tripSeen[i]);
  if (r.err) { toast(r.err); return; }
  S.trip.days[i] = { ...S.trip.days[i], items: r.items, why: r.why };
  const used = new Set(S.trip.days.flatMap(d => d.items));
  S.trip.packed = S.trip.packed.filter(id => used.has(id));
  saveState();
  renderTripOut();
  if (S.trip.days[i].date === localISO()) { seen.clear(); next(); }
});
$('#tripEdit').onclick = () => { openTripForm(); window.scrollTo(0, 0); };
$('#tripDelete').onclick = () => {
  if (!tripDel) { tripDel = true; renderTripOut(); return; }
  tripDel = false;
  S.trip = null;
  saveState();
  toast('Viaje borrado.');
  seen.clear(); next();
  showTab('today');
};

// Al abrir el viaje: si hay días con estimación que ya tienen previsión, o la previsión tiene más de 3 horas,
// se vuelve a mirar el tiempo. Los días cuyo tiempo cambia bastante reciben un outfit nuevo.
async function refreshTrip() {
  const t = S.trip;
  if (!t || tripBusy || !navigator.onLine) return;
  const today = localISO();
  const { forecast } = splitTripDates(t.days.map(d => d.date), today);
  const fc = new Set(forecast);
  const stale = t.days.some(d => fc.has(d.date) && d.est) || (forecast.length && Date.now() - t.updatedAt > 3 * 36e5);
  if (!stale) return;
  tripBusy = true;
  try {
    const start = t.start < today ? today : t.start;
    const fresh = await fetchTripWeather(t.place, start, t.end, today);
    if (S.trip !== t) return;
    const byDate = new Map(fresh.map(d => [d.date, d]));
    let changed = 0;
    t.days.forEach((d, i) => {
      const n = byDate.get(d.date);
      if (!n) return;
      const moved = weatherMoved(d, n);
      t.days[i] = { ...d, temp: n.temp, tempMin: n.tempMin, rain: n.rain, sky: n.sky, est: n.est };
      if (moved) {
        const r = bestForDay(tripPool(), t, i, tripBase());
        if (!r.err) { t.days[i].items = r.items; t.days[i].why = r.why; changed++; }
      }
    });
    t.updatedAt = Date.now();
    if (changed) {
      const used = new Set(t.days.flatMap(d => d.items));
      t.packed = t.packed.filter(id => used.has(id));
      toast(changed === 1 ? 'El tiempo ha cambiado: he cambiado el outfit de 1 día.' : `El tiempo ha cambiado: he cambiado el outfit de ${changed} días.`);
    }
    saveState();
    if (!$('#viewTrip').hidden && !tripDraft) renderTripOut();
  } catch (e) { /* sin conexión: se queda lo que había */ } finally { tripBusy = false; }
}

/* ---------- pestañas ---------- */
const TABS = { today: ['#tabToday', '#viewToday'], closet: ['#tabCloset', '#viewCloset'], favs: ['#tabFavs', '#viewFavs'], settings: ['#tabSettings', '#viewSettings'] };
// 'trip' es una pantalla dentro de Hoy: la pestaña Hoy sigue marcada.
function showTab(w) {
  for (const [k, [tab, view]] of Object.entries(TABS)) {
    $(view).hidden = k !== w;
    $(tab).setAttribute('aria-selected', k === w || (w === 'trip' && k === 'today'));
  }
  $('#viewTrip').hidden = w !== 'trip';
  if (w === 'today') renderTripRow();
  if (w === 'closet') closetView = S.here;
  if (w === 'closet' || w === 'favs' || w === 'settings') renderCloset();
  if (w === 'settings') renderTheme();
  window.scrollTo(0, 0);
}
for (const k of Object.keys(TABS)) $(TABS[k][0]).onclick = () => showTab(k);

/* ---------- arranque ---------- */
async function boot() {
  try {
    const st = await db.get('state');
    if (st) STATE_KEYS.forEach(k => { if (st[k] !== undefined) S[k] = st[k]; });
    S.plans = normPlans(S.plans);
    S.closets = normClosets(S.closets);
    S.here = validCloset(S.here, S.closets);
    if (!S.plans.some(p => p.id === S.occ)) S.occ = S.plans[0].id;
    S.items = await db.allItems();
    // Antes el jersey y la sudadera de ejemplo eran partes de arriba.
    const moved = S.items.filter(i => i.example && (i.id === 'e2' || i.id === 'e5') && i.cat === 'top');
    if (moved.length) { moved.forEach(i => { i.cat = 'mid'; }); await db.putItems(moved); }
    S.favs = normFavs(S.favs, new Map(S.items.map(i => [i.id, i])));
    S.trip = normTrip(S.trip, localISO(), new Set(S.items.map(i => i.id)));
    fixTripPlans();
    if (!S.seeded) {
      const ex = sampleItems();
      await db.putItems(ex);
      S.items = ex;
      S.seeded = true;
      saveState();
    }
  } catch (e) {
    toast('Este navegador no deja guardar datos. Prueba fuera del modo privado.');
    S.items = sampleItems();
  }
  applyTheme();
  renderDate();
  askPersist();
  renderHere();
  renderOcc();
  renderTripRow();
  await loadCachedWeather();
  renderWeatherBtns();
  next();
  refreshWeather();
}

boot();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}


