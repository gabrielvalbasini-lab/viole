import { CATS, SHORT, SHOW_ORDER, WARM, COLORS, SIL, sampleItems } from './catalog.js';
import { defaultPlans, normPlans, addPlan, renamePlan, removePlan } from './plans.js';
import { favKey, favProblem, normFavs, nextFavName, dropFavsWith, MAX_FAVS } from './favs.js';
import { db, askPersist } from './db.js';
import { processPhoto, loadBitmap, drawScaled, blobToDataURL, dataURLToBlob } from './image.js';
import { buildBackup, parseBackup, backupFileName } from './backup.js';
import { preselect } from './color.js';
import { getPosition, fetchForecast, searchCity, cacheUsable, hhmm, fetchTripWeather, localISO, addDays, splitTripDates } from './weather.js';
import { planTrip, replanDay, bestForDay, packingList, tripProblem, normTrip, weatherMoved } from './trip.js';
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
};
const STATE_KEYS = ['score', 'pair', 'worn', 'occ', 'manualTemp', 'manualRain', 'last', 'theme', 'seeded', 'weatherMode', 'place', 'lastBackup', 'plans', 'favs', 'trip'];
const planEntries = () => S.plans.map(p => [p.id, p.name]);
const planName = id => (S.plans.find(p => p.id === id) || {}).name;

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
}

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

function renderWeather() {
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
  const r = candidates(S.items, ctx);
  if (r.err) { err = r.err; cur = null; notes = []; return renderToday(); }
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
let wStatus = '';
let wBusy = false;
let cityOpen = false;

function applyForecast(f) {
  W.mode = 'auto';
  W.temp = f.summary.temp;
  W.tempMin = f.summary.tempMin;
  W.rain = f.summary.rain;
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
      ? list.map((c, i) => `<button class="btn small" type="button" data-i="${i}">${esc(c.name)}${c.detail ? ' <span class="note">' + esc(c.detail) + '</span>' : ''}</button>`).join('')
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
  const list = S.items
    .filter(i => filter === 'all' || i.cat === filter)
    .sort((a, b) => SHOW_ORDER.indexOf(a.cat) - SHOW_ORDER.indexOf(b.cat) || (b.createdAt || 0) - (a.createdAt || 0));
  $('#closetTitle').textContent = 'Prendas (' + S.items.length + ')';
  $('#grid').innerHTML = list.length
    ? list.map(i => tile(i, `data-edit="${esc(i.id)}" aria-label="Editar ${esc(i.name)}"`)).join('')
    : '<p class="empty">No hay prendas de este tipo todavía.</p>';
  $('#exNotice').hidden = !S.items.some(i => i.example);
  renderPlans();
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
function plansChanged() {
  if (!S.plans.some(p => p.id === S.occ)) S.occ = S.plans[0].id;
  S.last.occ = S.last.occ.filter(o => S.plans.some(p => p.id === o));
  if (!S.last.occ.length) S.last.occ = [S.plans[0].id];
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
    warm: S.last.warm, occ: [...S.last.occ], photo: null, thumb: null, canvas: null, sugg: [], example: false,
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
  draft = { ...it, colors: [...it.colors], occ: [...it.occ], isNew: false, canvas: null, sugg: [] };
  if (it.photo) {
    try { draft.canvas = drawScaled(await loadBitmap(it.photo), 800); analyzeDraft(false); } catch (e) { draft.canvas = null; }
  }
  renderForm();
  showForm(true);
}

$('#fileCamera').onchange = e => { startQueue(e.target.files); e.target.value = ''; };
$('#fileGallery').onchange = e => { startQueue(e.target.files); e.target.value = ''; };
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
    warm: draft.warm, occ: draft.occ, photo: draft.photo, thumb: draft.thumb, example: !!draft.example,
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
      saveState();
      renderOcc();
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
const tripBase = () => ({ occ: S.trip.occ, occName: planName(S.trip.occ), favs: S.favs, score: S.score, pair: S.pair, rng: Math.random });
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
    ? { place: t.place, start: t.start < today ? today : t.start, end: t.end, occ: t.occ }
    : { place: null, start: addDays(today, 1), end: addDays(today, 3), occ: S.occ };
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
  mkChips($('#tripOcc'), planEntries(), v => tripDraft.occ === v, v => { tripDraft.occ = v; });
}
const placeChosen = p => `<p class="note">Destino: ${esc(p.name)}${p.detail ? ', ' + esc(p.detail) : ''}.</p>`;

async function tripSearch() {
  const q = $('#tripCity').value.trim();
  if (q.length < 2) return;
  const box = $('#tripCityResults');
  box.innerHTML = '<p class="note">Buscando.</p>';
  try {
    const list = await searchCity(q);
    box.innerHTML = list.length
      ? list.map((c, i) => `<button class="btn small" type="button" data-i="${i}">${esc(c.name)}${c.detail ? ' <span class="note">' + esc(c.detail) + '</span>' : ''}</button>`).join('')
      : '<p class="note">No se encontró esa ciudad.</p>';
    box.onclick = ev => {
      const b = ev.target.closest('[data-i]');
      if (!b) return;
      const c = list[+b.dataset.i];
      tripDraft.place = { name: c.name, detail: c.detail, lat: c.lat, lon: c.lon };
      $('#tripCity').value = c.name;
      box.innerHTML = placeChosen(tripDraft.place);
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
    S.trip = { place: tripDraft.place, start: tripDraft.start, end: tripDraft.end, occ: tripDraft.occ, days: [], packed: [], updatedAt: Date.now() };
    const r = planTrip(S.items, days, tripBase());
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
  $('#tripSub').textContent = `${rangeLabel(t.start, t.end)}. Plan: ${planName(t.occ) || 'Casual'}.`;
  const est = t.days.some(d => d.est);
  $('#tripEst').hidden = !est;
  $('#tripEst').textContent = 'Aún falta para el viaje: los días marcados como aproximado usan el tiempo de esas fechas en los últimos años. Se actualizará con la previsión cuando falten menos de 16 días.';
  const list = packingList(t.days, S.items);
  const packed = new Set(t.packed);
  const done = list.filter(x => packed.has(x.item.id)).length;
  $('#tripBag').innerHTML = `
    <div class="card-head"><h3>La maleta</h3><span class="progress" id="bagCount">${done} de ${list.length} metidas</span></div>
    <div class="bag">${list.map(({ item, times }) => `
      <label class="bag-row"><input class="vh" type="checkbox" data-pack="${esc(item.id)}" ${packed.has(item.id) ? 'checked' : ''}>
        ${mini(item)}<span class="nm">${esc(item.name)}<small>${times === 1 ? '1 día' : times + ' días'}</small></span><span class="check">${CHECK}</span></label>`).join('')}
    </div>`;
  const by = byIdNow();
  $('#tripDays').innerHTML = t.days.map((d, i) => {
    const items = d.items.map(id => by.get(id)).filter(Boolean).sort((a, b) => SHOW_ORDER.indexOf(a.cat) - SHOW_ORDER.indexOf(b.cat));
    const wx = `${d.temp}°${d.tempMin !== d.temp ? ', mínima ' + d.tempMin + '°' : ''}${d.rain ? ', lluvia' : ''}${d.est ? ', aproximado' : ''}`;
    return `<div class="card day">
      <div class="card-head"><h3>${esc(dayLabel(d.date))}</h3><span class="day-wx">${esc(wx)}</span></div>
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
$('#tripDays').addEventListener('click', e => {
  const b = e.target.closest('[data-other]');
  if (!b || !S.trip) return;
  const i = +b.dataset.other;
  tripSeen[i] = tripSeen[i] || new Set();
  const r = replanDay(S.items, S.trip, i, tripBase(), tripSeen[i]);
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
      t.days[i] = { ...d, temp: n.temp, tempMin: n.tempMin, rain: n.rain, est: n.est };
      if (moved) {
        const r = bestForDay(S.items, t, i, tripBase());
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
    if (!S.plans.some(p => p.id === S.occ)) S.occ = S.plans[0].id;
    S.items = await db.allItems();
    // Antes el jersey y la sudadera de ejemplo eran partes de arriba.
    const moved = S.items.filter(i => i.example && (i.id === 'e2' || i.id === 'e5') && i.cat === 'top');
    if (moved.length) { moved.forEach(i => { i.cat = 'mid'; }); await db.putItems(moved); }
    S.favs = normFavs(S.favs, new Map(S.items.map(i => [i.id, i])));
    S.trip = normTrip(S.trip, localISO(), new Set(S.items.map(i => i.id)));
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


