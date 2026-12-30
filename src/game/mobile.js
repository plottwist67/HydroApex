// Счётчик FPS и управление пальцами
export function setupFps() {
  const el = document.createElement('div');
  el.id = 'fps';
  document.body.appendChild(el);
  let frames = 0, from = performance.now();
  requestAnimationFrame(function tick(now) {
    requestAnimationFrame(tick);
    frames++;
    if (now - from < 500) return;
    el.textContent = `${Math.round(frames * 1000 / (now - from))} FPS`;
    frames = 0;
    from = now;
  });
}

export function setupTouch(engine) {
  if (!matchMedia('(pointer: coarse)').matches) return;
  document.body.classList.add('touch');
  const hud = document.getElementById('race-hud');
  const input = engine.touchInput;
  input.auto = true; // газ держится сам, пальцы заняты только рулём и кнопками
  hud.insertAdjacentHTML('beforeend', `
    <div id="steer-pad"><i></i></div>
    <div id="touch-buttons">
      <button data-k="drift">ДРИФТ</button><button data-k="boost">НИТРО</button><button data-k="brake">ТОРМОЗ</button>
    </div>
    <div id="rotate-hint">Поверните телефон горизонтально</div>`);

  const pad = document.getElementById('steer-pad'), knob = pad.firstElementChild;
  const release = [];
  const hold = (el, down, move, up) => {
    let id = null;
    const end = (e) => { if (id === null || (e && e.pointerId !== id)) return; id = null; up(); };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      el.setPointerCapture(id);
      down(e);
    });
    el.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    release.push(() => end());
  };
  const steer = (e) => {
    const r = pad.getBoundingClientRect();
    input.steer = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width * 0.32)));
    knob.style.transform = `translateX(${input.steer * r.width * 0.32}px)`;
  };
  hold(pad, steer, steer, () => { input.steer = 0; knob.style.transform = ''; });
  for (const b of hud.querySelectorAll('#touch-buttons button')) {
    const k = b.dataset.k;
    hold(b, () => { input[k] = true; b.classList.add('on'); }, () => {}, () => { input[k] = false; b.classList.remove('on'); });
  }
  addEventListener('blur', () => release.forEach((f) => f()));
  document.addEventListener('visibilitychange', () => release.forEach((f) => f()));
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // полный экран и альбомная ориентация, где браузер это разрешает
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#btn-race, #net-start') || document.fullscreenElement) return;
    document.documentElement.requestFullscreen?.().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  });
}
