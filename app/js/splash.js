// Animación de entrada. La percha cuelga de una barra y se balancea, se da la vuelta hasta quedar como
// la V del logo mientras la barra desaparece y, tras una pausa, aparecen las letras "iole".
// Después el nombre viaja del centro a su sitio en la cabecera mientras aparece el resto de la pantalla.
// Tocar la pantalla la salta. El HTML la quita antes si ya se vio en esta sesión o si se pide reducir movimiento.
const sp = document.getElementById('splash');
if (sp) run();

function run() {
  const root = document.documentElement;
  root.classList.add('intro'); // la página espera escondida debajo (ver app.css)
  try { sessionStorage.setItem('viole-splash', '1'); } catch (e) { /* sin almacenamiento: se verá siempre */ }
  const g = sp.querySelector('.sp-hanger');
  const rod = sp.querySelector('.sp-rod');
  const mark = sp.querySelector('.sp-mark');
  const letters = sp.querySelector('.sp-letters');
  const T = { swing: 1100, flip: 850, pause: 380, letters: 950, hold: 650 };
  const ease = k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  const swing = t => 13 * Math.exp(-t / 500) * Math.cos((t / 1000) * 2 * Math.PI * 1.4);
  const timers = [];
  let done = false;

  // Mientras no hay letras, la percha va centrada en la pantalla.
  const r = mark.getBoundingClientRect();
  mark.style.transition = 'none';
  mark.style.transform = `translateX(${innerWidth / 2 - (r.left + r.width / 2)}px)`;

  const t0 = performance.now();
  const swingEnd = swing(T.swing);
  function frame(now) {
    if (done) return;
    const t = now - t0;
    let sw = 0, a = 180;
    if (t < T.swing) sw = swing(t);
    else if (t < T.swing + T.flip) {
      const k = ease((t - T.swing) / T.flip);
      sw = swingEnd * (1 - k);
      a = 180 + 180 * k;
    } else a = 360;
    // El balanceo gira alrededor del punto en que el gancho toca la barra; el giro, alrededor del centro.
    g.setAttribute('transform', `rotate(${sw.toFixed(2)} 284 140) rotate(${a.toFixed(2)} 256 276)`);
    if (t < T.swing + T.flip) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  at(T.swing, () => rod.classList.add('gone'));
  at(T.swing + T.flip + T.pause, () => {
    mark.style.transition = '';
    mark.style.transform = '';
    letters.classList.add('on');
  });
  at(T.swing + T.flip + T.pause + T.letters + T.hold, () => finish(true));
  sp.addEventListener('click', () => finish(false));
  timers.push(setTimeout(() => finish(false), 7000)); // por si algo falla, nunca se queda tapada

  // travel: el nombre vuela a la cabecera. Si se toca antes, solo se funde.
  function finish(travel) {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    const word = sp.querySelector('.sp-word');
    const h1 = document.querySelector('.masthead h1');
    if (travel && h1) {
      // Lleva la palabra de la animación justo encima del título de la página.
      const a = word.getBoundingClientRect();
      const b = h1.getBoundingClientRect();
      const k = b.width / a.width;
      word.style.transformOrigin = '0 0';
      word.style.transform = `translate(${b.left - a.left}px, ${b.top - a.top}px) scale(${k})`;
      sp.classList.add('travel');
      reveal(450); // el resto sale cuando el nombre ya casi ha llegado
      setTimeout(() => { root.classList.remove('intro-title'); sp.remove(); }, MOVE + 30);
    } else {
      sp.classList.add('out');
      reveal(0);
      root.classList.remove('intro-title');
      setTimeout(() => sp.remove(), 500);
    }
  }

  // Aparece el resto de la pantalla, cada parte un poco después de la anterior.
  function reveal(start) {
    const view = document.querySelector('.view:not([hidden])');
    const parts = [document.querySelector('.mh-date'), document.getElementById('themeBtn'),
      ...(view ? view.children : []), document.querySelector('.tabs')].filter(Boolean);
    parts.forEach((el, i) => { el.style.transitionDelay = `${start + Math.min(i, 6) * 70}ms`; });
    root.classList.add('intro-title');
    root.classList.replace('intro', 'reveal');
    setTimeout(() => {
      root.classList.remove('reveal');
      parts.forEach(el => { el.style.transitionDelay = ''; });
    }, start + 6 * 70 + 700);
  }
}

const MOVE = 750; // igual que la transición de .travel .sp-word en app.css
