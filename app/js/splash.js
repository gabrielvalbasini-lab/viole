// Animación de entrada. La percha cuelga de una barra y se balancea, se da la vuelta hasta quedar como
// la V del logo mientras la barra desaparece y, tras una pausa, aparecen las letras "iole".
// Tocar la pantalla la salta. El HTML la quita antes si ya se vio en esta sesión o si se pide reducir movimiento.
const sp = document.getElementById('splash');
if (sp) run();

function run() {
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
  at(T.swing + T.flip + T.pause + T.letters + T.hold, finish);
  sp.addEventListener('click', finish);

  function finish() {
    if (done) return;
    done = true;
    timers.forEach(clearTimeout);
    sp.classList.add('out');
    setTimeout(() => sp.remove(), 500);
  }
}
