import { test, expect } from '@playwright/test';

// Previsión falsa de Open Meteo: hoy en Madrid, sensación de 4 a 12 grados y lluvia por la tarde.
function forecast() {
  const now = new Date(Date.now() + 3600e3);
  const days = [0, 1].map(d => new Date(now.getTime() + d * 864e5).toISOString().slice(0, 10));
  const time = [], at = [], pp = [];
  for (const d of days) for (let h = 0; h < 24; h++) {
    time.push(`${d}T${String(h).padStart(2, '0')}:00`);
    at.push(Math.round(4 + (h / 24) * 12));
    pp.push(h === 18 ? 80 : 5);
  }
  return { utc_offset_seconds: 3600, hourly: { time, apparent_temperature: at, precipitation_probability: pp } };
}

async function mockWeather(page, state = { mode: 'ok' }) {
  const calls = [];
  await page.context().route('https://api.open-meteo.com/**', route => {
    calls.push(route.request().url());
    if (state.mode === 'offline') return route.abort();
    return route.fulfill({ json: forecast() });
  });
  return calls;
}

async function noHorizontalScroll(page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
}

test('al abrir: tiempo automático y un outfit explicado', async ({ page }) => {
  const calls = await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#weatherStatus')).toContainText('Según tu ubicación');
  await expect(page.locator('#tempDesc')).toContainText('lluvia');
  await expect(page.locator('#manualBox')).toBeHidden();
  const u = new URL(calls[0]);
  expect(u.searchParams.get('latitude')).toBe('40.42');
  expect(u.searchParams.get('longitude')).toBe('-3.70');
  // con frío lleva jersey y abrigo
  await expect(page.locator('#outfitCard .tile[data-cat="mid"]')).toHaveCount(1);
  await expect(page.locator('#outfitCard .tile[data-cat="coat"]')).toHaveCount(1);
  // el ajuste del tiempo está plegado y se abre desde la línea del tiempo
  await expect(page.locator('#weatherCard')).toBeHidden();
  await page.click('#wxLine');
  await expect(page.locator('#weatherCard')).toBeVisible();
  await expect(page.locator('#wRefresh')).toBeVisible();
  await page.click('#wxClose');
  await expect(page.locator('#weatherCard')).toBeHidden();
  await expect(page.locator('#why')).toHaveText(/^[A-ZÁÉÍÓÚ].*\.$/);
  // Icono del tiempo arriba: hoy llueve por la tarde. Al tocarlo se abre el tiempo.
  await expect(page.locator('#skyBtn')).toHaveAttribute('data-sky', 'rain');
  await expect(page.locator('#skyBtn')).toHaveAttribute('aria-label', /lluvia/);
  await page.click('#skyBtn');
  await expect(page.locator('#weatherCard')).toBeVisible();
  // La fecha cabe en una línea, también un miércoles de septiembre.
  const fits = () => page.locator('#today').evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().height < 40);
  expect(await fits()).toBe(true);
  await page.locator('#today').evaluate(e => { e.textContent = 'Miércoles, 30 de septiembre'; });
  await page.evaluate(() => dispatchEvent(new Event('resize')));
  expect(await fits()).toBe(true);
  await noHorizontalScroll(page);
});

test('sin permiso de ubicación aparece el ajuste manual', async ({ browser }) => {
  const ctx = await browser.newContext({ permissions: [] , viewport: { width: 375, height: 812 } });
  const page = await ctx.newPage();
  await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#manualBox')).toBeVisible();
  await expect(page.locator('#weatherStatus')).toContainText(/ubicación/);
  await page.locator('#temp').fill('30');
  await expect(page.locator('#tempVal')).toHaveText('30°');
  await expect(page.locator('#outfitCard .tile')).toHaveCount(3, { timeout: 5000 }); // con calor y sin lluvia, sin abrigo
  await ctx.close();
});

test('sin conexión usa la previsión guardada e indica la hora', async ({ page }) => {
  const state = { mode: 'ok' };
  await mockWeather(page, state);
  await page.goto('/');
  await expect(page.locator('#weatherStatus')).toContainText('Actualizado');
  state.mode = 'offline';
  await page.reload();
  await expect(page.locator('#weatherStatus')).toContainText(/Sin conexión\. Previsión guardada de las \d\d:\d\d\./);
  await expect(page.locator('#manualBox')).toBeHidden();
});

test('alta de varias fotos seguidas con color detectado y tomado de la foto', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await page.click('#tabCloset');
  await expect(page.locator('#closetTitle')).toHaveText('Prendas (16)');
  await page.setInputFiles('#fileGallery', ['e2e/fixtures/prenda-roja.png', 'e2e/fixtures/zapato-negro.png']);
  await expect(page.locator('#formProgress')).toHaveText('1 de 2');
  await expect(page.locator('#fSugg .pick[aria-pressed="true"]').first()).toHaveText('rojo');
  // Tocar el fondo toma su color y lo pone como principal.
  const box = await page.locator('#photoCanvas').boundingBox();
  await page.mouse.click(box.x + 8, box.y + 8);
  await expect(page.locator('#colorLbl')).toHaveText(/^Color: beige/);
  // Quitarlo otra vez tocando su muestra.
  await page.click('#fColor [data-c="beige"]');
  await expect(page.locator('#colorLbl')).toHaveText('Color: rojo');
  await page.click('#fCat .chip[data-v="top"]');
  await page.fill('#fName', 'Camiseta roja');
  await page.click('#fSave');
  await expect(page.locator('#formProgress')).toHaveText('2 de 2');
  // Recuerda el último tipo usado.
  await expect(page.locator('#fCat .chip[aria-pressed="true"]')).toHaveText('Parte de arriba');
  await expect(page.locator('#fSugg .pick').first()).toHaveText('negro');
  await page.click('#fCat .chip[data-v="shoes"]');
  await page.click('#fSave');
  await expect(page.locator('#itemForm')).toBeHidden();
  await expect(page.locator('#closetTitle')).toHaveText('Prendas (18)');
  await expect(page.locator('#grid img')).toHaveCount(2);
  await noHorizontalScroll(page);

  // Siguen ahí al recargar.
  await page.reload();
  await page.click('#tabCloset');
  await expect(page.locator('#closetTitle')).toHaveText('Prendas (18)');
});

test('editar una prenda: cambiar su foto y quitarla', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await page.click('#tabCloset');
  await page.click('#grid [aria-label="Editar Camiseta blanca"]');
  await expect(page.locator('#photoWrap')).toBeHidden();
  await expect(page.locator('#fPhotoPickLbl')).toHaveText('Elegir foto');
  await expect(page.locator('#fPhotoDel')).toBeHidden();
  await page.setInputFiles('#fPhotoPick', 'e2e/fixtures/prenda-roja.png');
  await expect(page.locator('#photoWrap')).toBeVisible();
  await expect(page.locator('#fPhotoPickLbl')).toHaveText('Cambiar foto');
  // Los colores que ya tenía se quedan; los de la foto salen como propuesta.
  await expect(page.locator('#colorLbl')).toHaveText('Color: blanco');
  await expect(page.locator('#fSugg')).toContainText('rojo');
  await page.click('#fSave');
  await expect(page.locator('#grid [aria-label="Editar Camiseta blanca"] img')).toHaveCount(1);
  await page.click('#grid [aria-label="Editar Camiseta blanca"]');
  await expect(page.locator('#photoWrap')).toBeVisible();
  await page.click('#fPhotoDel');
  await expect(page.locator('#photoWrap')).toBeHidden();
  await page.click('#fSave');
  await expect(page.locator('#grid [aria-label="Editar Camiseta blanca"] img')).toHaveCount(0);
});

test('editar, borrar, quitar ejemplos y avisar de lo que falta', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await page.click('#tabCloset');
  await page.click('#grid [aria-label="Editar Camiseta blanca"]');
  await expect(page.locator('#formTitle')).toHaveText('Editar prenda');
  await page.fill('#fName', 'Camiseta favorita');
  await page.click('#fSave');
  await expect(page.locator('#grid')).toContainText('Camiseta favorita');
  await page.click('#grid [aria-label="Editar Camiseta favorita"]');
  await page.click('#fDelete');
  await expect(page.locator('#fDelete')).toHaveText('Toca otra vez para borrar');
  await page.click('#fDelete');
  await expect(page.locator('#closetTitle')).toHaveText('Prendas (15)');
  await page.click('#clearEx');
  await expect(page.locator('#closetTitle')).toHaveText('Prendas (0)');
  await page.click('#tabToday');
  await expect(page.locator('#outfitCard')).toContainText('Para proponerte un outfit falta una parte de arriba y una de abajo, o un vestido y algún calzado.');
});

test('me gusta, no me gusta, otra propuesta y me lo pongo hoy', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  await page.click('#bLike');
  await expect(page.locator('#bLike')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#bWear');
  await expect(page.locator('#bWear')).toHaveText('Anotado para hoy');
  const before = await page.locator('#outfitCard .tile').allTextContents();
  await page.click('#bNext');
  await expect.poll(() => page.locator('#outfitCard .tile').allTextContents()).not.toEqual(before);
  await page.click('#bDislike');
  await expect(page.locator('#toast')).toContainText('saldrá menos');
});

test('planes: renombrar, añadir y quitar', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await page.click('#occChips #editPlans');
  await expect(page.locator('#plansCard')).toBeVisible();
  await page.locator('#planList [data-id="trabajo"]').fill('Uni');
  await page.locator('#planList [data-id="trabajo"]').press('Enter');
  await page.locator('#planList [data-id="trabajo"]').blur();
  await expect(page.locator('#toast')).toContainText('Plan renombrado');
  await page.fill('#planInput', 'Fiesta');
  await page.click('#planForm button');
  await expect(page.locator('#planList .plan-row')).toHaveCount(5);
  await page.click('#planList [data-del="deporte"]');
  await page.click('#planList [data-del="deporte"]');
  await expect(page.locator('#toast')).toContainText(/Deporte quitado\. \d prendas? pasan? a Casual\./);
  await expect(page.locator('#planList .plan-row')).toHaveCount(4);
  await expect(page.locator('#tabSettings')).toHaveAttribute('aria-selected', 'true');
  // El formulario de prenda y la pestaña Hoy usan los nombres nuevos.
  await page.click('#tabCloset');
  await page.click('#grid [aria-label="Editar Camiseta blanca"]');
  await expect(page.locator('#fOcc .chip')).toHaveText(['Casual', 'Uni', 'Elegante', 'Fiesta']);
  await page.click('#fCancel');
  await page.click('#tabToday');
  await page.click('#occChips [data-v="trabajo"]');
  await expect(page.locator('#why')).toContainText('sirve para uni');
  await page.waitForTimeout(400); // el estado se guarda con un pequeño retraso
  await page.reload();
  await expect(page.locator('#occChips .chip[aria-pressed="true"]')).toHaveText('Uni');
});

test('favoritos: guardar desde Hoy, crear a mano, editar y borrar', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  await page.click('#bSave');
  await expect(page.locator('#bSave')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#toast')).toContainText('Guardado en favoritos');
  await page.click('#tabFavs');
  await expect(page.locator('#favList .fav-row')).toHaveCount(1);
  await expect(page.locator('#favList')).toContainText('Favorito 1');

  // Crear uno a mano: con solo arriba falta lo de abajo; vestido quita arriba y abajo.
  await page.click('#favNew');
  await page.fill('#favName', 'Cena con amigas');
  await page.click('#favPick [aria-label="Camisa azul"]');
  await expect(page.locator('#favStatus')).toHaveText('Falta una parte de abajo.');
  await page.click('#favPick [aria-label="Pantalón negro"]');
  await expect(page.locator('#favStatus')).toHaveText('Falta el calzado.');
  await page.click('#favPick [aria-label="Vestido rojo"]');
  await expect(page.locator('#favPick [aria-label="Camisa azul"]')).toHaveAttribute('aria-pressed', 'false');
  await page.click('#favPick [aria-label="Zapatos negros"]');
  await expect(page.locator('#favStatus')).toHaveText('Listo para guardar.');
  await page.click('#favSave');
  await expect(page.locator('#favList .fav-row')).toHaveCount(2);
  await expect(page.locator('#favList')).toContainText('Cena con amigas');

  // Editar el nombre y borrar.
  await page.click('#favList [aria-label="Editar favorito Cena con amigas"]');
  await page.fill('#favName', 'Cena');
  await page.click('#favSave');
  await expect(page.locator('#favList')).toContainText('Cena');
  await page.click('#favList [aria-label="Editar favorito Cena"]');
  await page.click('#favDelete');
  await page.click('#favDelete');
  await expect(page.locator('#favList .fav-row')).toHaveCount(1);

  // Siguen al recargar.
  await page.waitForTimeout(400);
  await page.reload();
  await page.click('#tabFavs');
  await expect(page.locator('#favList .fav-row')).toHaveCount(1);
});

test('copia de seguridad: guardar y recuperar', async ({ page, browser }, info) => {
  test.skip(info.project.name === 'iphone', 'WebKit de Playwright no entrega descargas de enlaces blob');
  await mockWeather(page);
  await page.goto('/');
  await page.click('#tabCloset');
  await page.setInputFiles('#fileGallery', ['e2e/fixtures/prenda-roja.png']);
  await page.click('#fSave');
  await expect(page.locator('#closetTitle')).toHaveText('Prendas (17)');
  await page.click('#tabSettings');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportBtn')]);
  expect(dl.suggestedFilename()).toMatch(/^viole-\d{4}-\d\d-\d\d\.json$/);
  const file = info.outputPath('copia.json');
  await dl.saveAs(file);

  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx.newPage();
  await mockWeather(p2);
  await p2.goto('/');
  await p2.click('#tabCloset');
  await p2.click('#clearEx');
  await p2.click('#tabSettings');
  await p2.setInputFiles('#importFile', file);
  await expect(p2.locator('#backupStatus')).toContainText('La copia tiene 17 prendas');
  await p2.click('#impYes');
  await p2.click('#tabCloset');
  await expect(p2.locator('#closetTitle')).toHaveText('Prendas (17)');
  await expect(p2.locator('#grid img')).toHaveCount(1);
  await ctx.close();
});

test('modo oscuro y pantalla de inicio sin errores', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await mockWeather(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe('rgb(20, 17, 24)');
  await page.click('#tabSettings');
  await expect(page.locator('#themeSeg .chip[aria-pressed="true"]')).toHaveText('Automático');
  await page.click('#themeSeg [data-v="light"]');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(244, 242, 247)');
  await page.click('#themeSeg [data-v="auto"]');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(20, 17, 24)');
  expect(errors).toEqual([]);
});

test.describe('service worker', () => {
  test.use({ serviceWorkers: 'allow' });
  test('se abre sin conexión gracias al service worker', async ({ page, context }, info) => {
  test.skip(info.project.name === 'iphone', 'Playwright no admite service workers en WebKit');
  await mockWeather(page);
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.locator('#why')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('h1')).toHaveAttribute('aria-label', 'Viole');
  await expect(page.locator('#outfitCard .tile').first()).toBeVisible();
  await context.setOffline(false);
  });
});

test.describe('animación de entrada', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('la percha se da la vuelta, salen las letras y desaparece; solo una vez por sesión', async ({ page }) => {
    await mockWeather(page);
    await page.goto('/');
    await expect(page.locator('#splash .sp-hanger')).toBeVisible();
    await expect(page.locator('#splash .sp-rod')).not.toHaveClass(/gone/);
    await expect(page.locator('#splash .sp-letters')).toHaveClass(/on/, { timeout: 4000 });
    await expect(page.locator('#splash.travel')).toHaveCount(1, { timeout: 4000 });
    await expect(page.locator('#splash')).toHaveCount(0, { timeout: 2000 });
    await expect(page.locator('html')).not.toHaveClass(/intro|reveal/, { timeout: 2000 });
    await expect(page.locator('.masthead h1')).toBeVisible();
    await expect(page.locator('nav.tabs')).toHaveCSS('opacity', '1');
    await page.reload();
    await expect(page.locator('#splash')).toHaveCount(0);
  });
  test('tocar la pantalla la salta', async ({ page }) => {
    await mockWeather(page);
    await page.goto('/');
    await page.click('#splash');
    await expect(page.locator('#splash')).toHaveCount(0, { timeout: 1500 });
    await expect(page.locator('.masthead h1')).toBeVisible();
    await expect(page.locator('nav.tabs')).toHaveCSS('opacity', '1', { timeout: 2000 });
    await expect(page.locator('#why')).toBeVisible();
  });
});

test('con reducir movimiento no hay animación de entrada', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#splash')).toHaveCount(0);
});

test('manifest e iconos para instalarla', async ({ request }) => {
  const m = await (await request.get('/manifest.webmanifest')).json();
  expect(m.display).toBe('standalone');
  expect(m.lang).toBe('es');
  for (const i of m.icons) expect((await request.get('/' + i.src)).status()).toBe(200);
  expect((await request.get('/icons/apple-touch-icon.png')).status()).toBe(200);
});

test.describe('guía de instalación', () => {
  test('marca el móvil que se usa, dice qué navegador usar y deja cambiar', async ({ page }, info) => {
    await page.goto('/instalar/');
    const ios = info.project.name === 'iphone';
    const mine = ios ? '#ios' : '#android', other = ios ? '#android' : '#ios';
    await expect(page.locator(mine)).toBeVisible();
    await expect(page.locator(other)).toBeHidden();
    await expect(page.locator(ios ? '#pickIos' : '#pickAndroid')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(mine + ' h2')).toHaveText(ios ? 'iPhone: instálala con Safari' : 'Android: instálala con Chrome');
    await page.click(ios ? '#pickAndroid' : '#pickIos');
    await expect(page.locator(other)).toBeVisible();
    await expect(page.locator(mine)).toBeHidden();
    await expect(page.locator('#openChrome')).toHaveAttribute('href', /package=com\.android\.chrome/);
    await expect(page.getByRole('link', { name: 'Probarla sin instalar' })).toHaveAttribute('href', '../');
  });
});

// Viaje: buscador de ciudades, previsión por fechas y años anteriores falsos.
function hourlyRange(start, end, temp, extra = {}) {
  const time = [], at = [], pp = [], pr = [];
  for (let d = new Date(start + 'T00:00:00Z'), i = 0; d.toISOString().slice(0, 10) <= end; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const day = d.toISOString().slice(0, 10);
    for (let h = 0; h < 24; h++) {
      time.push(`${day}T${String(h).padStart(2, '0')}:00`);
      at.push(typeof temp === 'function' ? temp(i) : temp);
      pp.push(extra.rainDay === i ? 80 : 0);
      pr.push(0);
    }
  }
  const weather_code = pp.map(p => (p ? 61 : 0));
  return { utc_offset_seconds: 3600, hourly: { time, apparent_temperature: at, precipitation_probability: pp, precipitation: pr, weather_code } };
}
async function mockTrip(page) {
  const calls = { forecast: 0, archive: 0 };
  await page.route('https://geocoding-api.open-meteo.com/**', r => r.fulfill({ json: { results: [{ name: 'Murcia', admin1: 'Región de Murcia', country: 'España', latitude: 37.98, longitude: -1.13 }] } }));
  await page.route('https://api.open-meteo.com/**', r => {
    const u = new URL(r.request().url());
    if (!u.searchParams.get('start_date')) return r.fulfill({ json: forecast() });
    calls.forecast++;
    return r.fulfill({ json: hourlyRange(u.searchParams.get('start_date'), u.searchParams.get('end_date'), i => (i === 0 ? 26 : 7), { rainDay: 1 }) });
  });
  await page.route('https://archive-api.open-meteo.com/**', r => {
    const u = new URL(r.request().url());
    calls.archive++;
    return r.fulfill({ json: hourlyRange(u.searchParams.get('start_date'), u.searchParams.get('end_date'), 15) });
  });
  return calls;
}
const inDays = (page, n) => page.evaluate(n => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, n);

async function planTripTo(page, start, end) {
  await page.click('#tripRow');
  await expect(page.locator('#tripTitle')).toHaveText('Preparar un viaje');
  await page.click('#tripGo');
  await expect(page.locator('#tripStatus')).toHaveText('Escribe el destino y toca Buscar.');
  await page.fill('#tripCity', 'Murcia');
  await page.click('#tripCityBtn');
  // La ciudad y la región van en líneas distintas, sin pegarse.
  const first = page.locator('#tripCityResults [data-i="0"]');
  await expect(first.locator('span')).toHaveText('Murcia');
  await expect(first.locator('small')).toHaveText('Región de Murcia, España');
  const [a, b] = await Promise.all([first.locator('span').boundingBox(), first.locator('small').boundingBox()]);
  expect(b.y).toBeGreaterThanOrEqual(a.y + a.height - 1);
  await first.click();
  await expect(page.locator('#tripCityResults')).toContainText('Destino: Murcia, Región de Murcia, España.');
  await page.fill('#tripStart', start);
  await page.fill('#tripEnd', end);
  await page.click('#tripGo');
}

test('viaje: un outfit por día con el tiempo de allí, maleta y otra propuesta', async ({ page }) => {
  await mockWeather(page);
  const calls = await mockTrip(page);
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  const start = await inDays(page, 2), end = await inDays(page, 3);
  await planTripTo(page, start, end);
  await expect(page.locator('#tripTitle')).toHaveText('Viaje a Murcia');
  expect(calls.forecast).toBe(1);
  expect(calls.archive).toBe(0);
  await expect(page.locator('#tripEst')).toBeHidden();
  const days = page.locator('#tripDays .day');
  await expect(days).toHaveCount(2);
  await expect(days.nth(0).locator('.day-wx')).toHaveText('26°');
  await expect(days.nth(1).locator('.day-wx')).toHaveText('7°, lluvia');
  await expect(days.nth(0).locator('.day-sky')).toHaveAttribute('aria-label', 'Sol');
  await expect(days.nth(1).locator('.day-sky')).toHaveAttribute('aria-label', 'Lluvia');
  await expect(days.nth(0).locator('.tile[data-cat="coat"]')).toHaveCount(0);
  await expect(days.nth(1).locator('.tile[data-cat="coat"]')).toHaveCount(1);
  const n = await page.locator('#tripBag .bag-row').count();
  expect(n).toBeGreaterThan(3);
  await expect(page.locator('#bagCount')).toHaveText(`0 de ${n} metidas`);
  await page.locator('#tripBag .bag-row').first().click();
  await expect(page.locator('#bagCount')).toHaveText(`1 de ${n} metidas`);
  const before = await days.nth(1).locator('.tile').allTextContents();
  await days.nth(1).locator('[data-other]').click();
  await expect.poll(() => days.nth(1).locator('.tile').allTextContents()).not.toEqual(before);
  await noHorizontalScroll(page);

  // Queda guardado y se ve en Hoy.
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#tripRowTitle')).toHaveText('Viaje a Murcia');
  await page.click('#tripRow');
  await expect(page.locator('#tripBag input:checked')).toHaveCount(1);
  await page.click('#tripBack');
  await expect(page.locator('#viewToday')).toBeVisible();
  await page.click('#tripRow');
  await page.click('#tripDelete');
  await expect(page.locator('#tripDelete')).toHaveText('Toca otra vez para borrar');
  await page.click('#tripDelete');
  await expect(page.locator('#tripRowTitle')).toHaveText('Preparar un viaje');
});

test('viaje lejano: estima el tiempo con años anteriores y lo avisa', async ({ page }) => {
  await mockWeather(page);
  const calls = await mockTrip(page);
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  await planTripTo(page, await inDays(page, 40), await inDays(page, 42));
  await expect(page.locator('#tripTitle')).toHaveText('Viaje a Murcia');
  expect(calls.archive).toBe(3);
  await expect(page.locator('#tripEst')).toBeVisible();
  await expect(page.locator('#tripDays .day')).toHaveCount(3);
  await expect(page.locator('#tripDays .day-wx').first()).toHaveText('15°, aproximado');
});

test('viaje: avisa de fechas que no valen', async ({ page }) => {
  await mockWeather(page);
  await mockTrip(page);
  await page.goto('/');
  await planTripTo(page, await inDays(page, 5), await inDays(page, 3));
  await expect(page.locator('#tripStatus')).toHaveText('La vuelta tiene que ser después de la ida.');
});

test('viaje que empieza hoy: Hoy propone primero lo preparado', async ({ page }) => {
  await mockWeather(page);
  await mockTrip(page);
  await page.goto('/');
  await planTripTo(page, await inDays(page, 0), await inDays(page, 1));
  await expect(page.locator('#tripTitle')).toHaveText('Viaje a Murcia');
  const planned = await page.locator('#tripDays .day').first().locator('.tile .nm').allTextContents();
  await page.click('#tripBack');
  await expect(page.locator('#why')).toContainText('preparaste para el viaje a Murcia');
  expect((await page.locator('#outfitCard .tile .nm').allTextContents()).sort()).toEqual(planned.sort());
});

test('armarios: Madrid y Murcia, cada uno con su ropa', async ({ page }) => {
  await mockWeather(page);
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  await expect(page.locator('#hereRow')).toBeHidden();
  await page.click('#tabSettings');
  await page.locator('#closetList [data-cid="casa"]').fill('Madrid');
  await page.locator('#closetList [data-cid="casa"]').press('Enter');
  await page.fill('#closetInput', 'Murcia');
  await page.click('#closetForm button');
  await expect(page.locator('#closetList .plan-row')).toHaveCount(2);

  // Llevar tres prendas a Murcia.
  await page.click('#tabCloset');
  await expect(page.locator('#closetTitle')).toHaveText('Prendas en Madrid (16)');
  for (const name of ['Camiseta blanca', 'Vaqueros', 'Zapatillas blancas']) {
    await page.click(`#grid [aria-label="Editar ${name}"]`);
    await page.locator('#fLoc .chip', { hasText: 'Murcia' }).click();
    await page.click('#fSave');
    await expect(page.locator('#itemForm')).toBeHidden();
  }
  await expect(page.locator('#closetTitle')).toHaveText('Prendas en Madrid (13)');
  await page.locator('#closetSeg .chip', { hasText: 'Murcia' }).click();
  await expect(page.locator('#closetTitle')).toHaveText('Prendas en Murcia (3)');

  // En Hoy, estando en Murcia solo sale la ropa de Murcia.
  await page.click('#tabToday');
  await expect(page.locator('#hereRow')).toBeVisible();
  await page.locator('#hereSeg .chip', { hasText: 'Murcia' }).click();
  await expect.poll(async () => (await page.locator('#outfitCard .tile .nm').allTextContents()).sort())
    .toEqual(['Camiseta blanca', 'Vaqueros', 'Zapatillas blancas']);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#hereSeg .chip[aria-pressed="true"]')).toHaveText('Murcia');
});

test('viaje con varios planes y ropa que ya está en el destino', async ({ page }) => {
  await mockWeather(page);
  await mockTrip(page);
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  await page.click('#tabSettings');
  await page.fill('#closetInput', 'Murcia');
  await page.click('#closetForm button');
  await page.click('#tabToday');
  await page.click('#tripRow');
  await page.fill('#tripCity', 'Murcia');
  await page.click('#tripCityBtn');
  await page.click('#tripCityResults [data-i="0"]');
  await page.fill('#tripStart', await inDays(page, 2));
  await page.fill('#tripEnd', await inDays(page, 4));
  await page.locator('#tripStart').dispatchEvent('change');
  await expect(page.locator('#tripPlans .pc-row.on')).toHaveCount(1);
  await page.click('#tripPlans [aria-label="Un día más de Elegante"]');
  await expect(page.locator('#tripPlans [aria-label="1 día de Elegante"]')).toHaveText('1');
  await expect(page.locator('#tripPlans [aria-label="2 días de Casual"]')).toHaveText('2');
  await expect(page.locator('#tripThere .chip')).toHaveText(['No', 'Sí, en Murcia']);
  await page.locator('#tripThere .chip', { hasText: 'Sí, en Murcia' }).click();
  await page.click('#tripGo');
  await expect(page.locator('#tripSub')).toContainText('Casual 2 días, Elegante 1 día.');
  await expect(page.locator('#tripSub')).toContainText('Usa también tu ropa de Murcia.');
  const selects = page.locator('#tripDays select');
  await expect(selects).toHaveCount(3);
  expect(await selects.evaluateAll(s => s.map(x => x.value))).toEqual(['casual', 'elegante', 'casual']);
  await selects.nth(2).selectOption('deporte');
  await expect(page.locator('#tripSub')).toContainText('Casual 1 día, Elegante 1 día, Deporte 1 día.');
});

test('armarios con ciudad: Hoy elige solo dónde estás y el viaje sabe que allí hay ropa', async ({ page, context }) => {
  await mockWeather(page);
  await mockTrip(page);
  // El buscador devuelve Madrid o Murcia según lo que se escriba.
  await page.route('https://geocoding-api.open-meteo.com/**', r => {
    const madrid = new URL(r.request().url()).searchParams.get('name').startsWith('Mad');
    return r.fulfill({ json: { results: [madrid
      ? { name: 'Madrid', admin1: 'Comunidad de Madrid', country: 'España', latitude: 40.4168, longitude: -3.7038 }
      : { name: 'Murcia', admin1: 'Región de Murcia', country: 'España', latitude: 37.98, longitude: -1.13 }] } });
  });
  // El móvil está en Murcia. Mientras los armarios no tienen ciudad, no cambia nada.
  await context.setGeolocation({ latitude: 37.99, longitude: -1.13 });
  await page.goto('/');
  await expect(page.locator('#why')).toBeVisible();
  await page.click('#tabSettings');
  await page.locator('#closetList [data-cid="casa"]').fill('Madrid');
  await page.locator('#closetList [data-cid="casa"]').press('Enter');
  await page.fill('#closetInput', 'Murcia');
  await page.click('#closetForm button');
  for (const [name, q] of [['Madrid', 'Madrid'], ['Murcia', 'Murcia']]) {
    await page.click(`#closetList [aria-label="Poner la ciudad de ${name}"]`);
    await page.fill('#closetList [data-cform] input', q);
    await page.click('#closetList [data-cform] button');
    await page.click('#closetList .cp-edit [data-i="0"]');
  }
  await expect(page.locator('#closetList .cp-line span')).toHaveText(['Madrid', 'Murcia']);

  await expect(page.locator('#hereSeg .chip[aria-pressed="true"]')).toHaveText('Madrid');
  // Con ciudades, al abrir, Hoy pasa solo al armario de Murcia.
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#hereSeg .chip[aria-pressed="true"]')).toHaveText('Murcia');
  await expect(page.locator('#toast')).toContainText('Estás en Murcia');

  // Elegido a mano se respeta aunque el móvil siga en Murcia.
  await page.locator('#hereSeg .chip', { hasText: 'Madrid' }).click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('#hereSeg .chip[aria-pressed="true"]')).toHaveText('Madrid');

  // Un viaje a Murcia desde Madrid marca que allí hay ropa.
  await page.click('#tripRow');
  await page.fill('#tripCity', 'Murcia');
  await page.click('#tripCityBtn');
  await page.click('#tripCityResults [data-i="0"]');
  await expect(page.locator('#tripThere .chip[aria-pressed="true"]')).toHaveText('Sí, en Murcia');
  await expect(page.locator('#tripCityResults')).toContainText('Tienes ropa en Murcia');
});
