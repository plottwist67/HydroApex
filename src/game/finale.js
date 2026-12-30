import { paintDemonFace } from './demonFace.js';
import { getDemonHead } from './demon3d.js';
// Финальный скример после победы над боссом: тишина, ожидание, и только потом удар
const rand = (a, b) => a + Math.random() * (b - a);
let running = false;

// крик из assets/scream.wav на полной громкости (ползунок на нуле отключает)
let screamBuffer = null;
async function loadScream(ctx) {
  if (screamBuffer || !ctx?.decodeAudioData) return;
  try {
    const data = await (await fetch(new URL('../../assets/scream.wav', import.meta.url))).arrayBuffer();
    screamBuffer = await ctx.decodeAudioData(data);
  } catch (err) { console.warn(err); }
}

let winBuffer = null;
async function loadWin(ctx) {
  if (winBuffer || !ctx?.decodeAudioData) return;
  try {
    const data = await (await fetch(new URL('../../assets/winscare.wav', import.meta.url))).arrayBuffer();
    winBuffer = await ctx.decodeAudioData(data);
  } catch (err) { console.warn(err); }
}

function winTrack(sound) {
  const ctx = sound.ctx;
  if (!sound.enabled || !sound.volumes.scream) return;
  if (!ctx || !winBuffer) {
    const a = new Audio(new URL('../../assets/winscare.wav', import.meta.url).href);
    a.play().catch(() => {});
    return () => a.pause();
  }
  ctx.resume();
  const src = ctx.createBufferSource();
  src.buffer = winBuffer;
  src.connect(ctx.destination); // мимо общей приглушки
  src.start();
  return () => src.stop();
}

function shriek(sound, rate = 1) {
  if (!sound.enabled || !sound.volumes.scream) return;
  const ctx = sound.ctx;
  if (ctx && screamBuffer) {
    ctx.resume();
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = screamBuffer;
    gain.gain.value = 0.85;
    src.playbackRate.value = rate;
    src.connect(gain); gain.connect(ctx.destination); // мимо общей приглушки
    src.start();
    return () => src.stop();
  } else {
    const a = new Audio(new URL('../../assets/scream.wav', import.meta.url).href);
    a.volume = 0.7;
    a.play().catch(() => {});
    return () => a.pause();
  }
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));

function tear(g, canvas, w, h, power) {
  for (let i = 0; i < 9; i++) {
    const y = rand(0, h) | 0;
    g.drawImage(canvas, 0, y, w, 9, rand(-power, power), y, w, 9);
  }
}

function drawHead(g, w, h, pose) {
  const head = getDemonHead();
  if (head) g.drawImage(head.render(w / h, pose), 0, 0, w, h);
  else {
    const size = Math.min(w, h) * Math.min(2.4, 4 / pose.dist);
    g.drawImage(paintDemonFace(), (w - size) / 2, h / 2 - size * 0.56, size, size);
  }
}

// поражение: один бросок без подготовки, обрыв в темноту
function lose(g, canvas, w, h, u) {
  g.fillStyle = u < 0.05 ? '#fff' : '#000';
  g.fillRect(0, 0, w, h);
  if (u < 0.05 || u > 1.25) return;
  const fly = clamp01((u - 0.05) / 0.11);
  drawHead(g, w, h, {
    dist: 15 - fly * 13.4 - (u - 0.16) * 0.25, jaw: 0.25 + fly * 0.75 + Math.sin(u * 70) * 0.09,
    yaw: Math.sin(u * 41) * 0.2, pitch: Math.sin(u * 53) * 0.1, roll: Math.sin(u * 37) * 0.18,
    x: rand(-0.09, 0.09), y: rand(-0.09, 0.09),
  });
  if ((u * 14 | 0) % 3 === 0) { g.fillStyle = 'rgba(255,0,0,0.25)'; g.fillRect(0, 0, w, h); }
  tear(g, canvas, w, h, 90);
}

// победа: ложная радость, глаза в темноте, тишина, удар снизу вверх ногами и пасть
const BURST = 2.9;
const EYES = [[0, 0, 0], [-0.3, -0.2, 0.6], [0.31, -0.16, 0.9], [-0.24, 0.24, 1.2], [0.27, 0.25, 1.5]];
function win(g, canvas, w, h, u) {
  g.fillStyle = '#000';
  g.fillRect(0, 0, w, h);
  if (u < BURST - 0.6) {
    // вокруг одна за другой проступают морды, видны почти одни глаза
    for (const [x, y, at] of EYES) {
      if (u < at) continue;
      const size = x || y ? 0.42 : 0.6 + (u - at) * 0.12;
      g.save();
      g.globalAlpha = clamp01((u - at) * 1.6) * 0.8;
      g.translate(w * (0.5 + x), h * (0.5 + y));
      g.scale(size, size);
      g.translate(-w / 2, -h / 2);
      g.filter = 'brightness(0.55) contrast(2.2)';
      drawHead(g, w, h, { dist: 6, jaw: 0.05, yaw: -x, pitch: 0, roll: 0, x: 0, y: 0 });
      g.restore();
    }
  } else if (u >= BURST) {
    const { t, lag, rise } = glitch(u - BURST);
    if (t === null) return; // обрыв в черноту
    const fly = clamp01(t / 0.13) ** 2;
    drawHead(g, w, h, {
      dist: 16 - fly * 14 - rise * 0.75, jaw: 0.3 + fly * 0.6 + rise * 0.25 + Math.sin(t * 60) * 0.08,
      yaw: Math.sin(t * 31) * (0.12 + rise * 0.3), pitch: Math.sin(t * 43) * 0.08,
      roll: Math.sin(t * 27) * (0.1 + rise * 0.35),
      x: rand(-0.04, 0.04) * (1 + rise * 4), y: rand(-0.04, 0.04) * (1 + rise * 4),
    });
    if (lag !== null) {
      // «зависшая» картинка: полосы стоят на месте, пока кусок повторяется
      for (let i = 0; i < 14; i++) {
        const y = ((i * 67 + lag * 131) % 100) / 100 * h;
        g.drawImage(canvas, 0, y, w, h / 18, ((i * 29 + lag * 53) % 21 - 10) * w / 110, y, w, h / 18);
      }
      const mode = lag % 7;
      if (mode === 3) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } // провал в тишину
      if (mode === 1 || mode === 5) {
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = mode === 1 ? '#f00' : '#711';
        g.fillRect(0, 0, w, h);
        g.globalCompositeOperation = 'source-over';
      }
      if (mode === 6) g.drawImage(canvas, -w * 0.45, -h * 0.4, w * 1.9, h * 1.9); // рывком в глаза
    } else tear(g, canvas, w, h, 40 + rise * 160);
    if (rise > 0.55 && (u * 30 | 0) % 2) {
      g.globalCompositeOperation = 'difference';
      g.fillStyle = '#fff';
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'source-over';
    }
  }
}

// после влёта: долгое рваное заедание, потом всё быстрее и выше
const HIT = 0.6, RISE = 0.9;
const LOOPS = [[0.16, 3], [0.11, 3], [0.07, 5], [0.14, 2], [0.045, 8], [0.09, 3], [0.03, 12], [0.018, 14]];
function glitch(x) {
  if (x < HIT) return { t: x, lag: null, rise: 0 };
  let from = HIT, n = 0;
  for (const [len, times] of LOOPS) {
    if (x < from + len * times) return { t: HIT + ((x - from) % len), lag: n + Math.floor((x - from) / len), rise: 0 };
    from += len * times;
    n += times;
  }
  const k = (x - from) / RISE;
  return k < 1 ? { t: HIT + k * k * 2, lag: null, rise: k } : { t: null };
}

export function scheduleFinale(engine, won = true) {
  if (running) return;
  running = true;
  (won ? loadWin : loadScream)(engine.sound.ctx);
  getDemonHead(); // готовим модель заранее, чтобы удар был без задержки
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:150;pointer-events:none';
  document.body.appendChild(canvas);
  const g = canvas.getContext('2d');
  // момент каждый раз разный, чтобы его нельзя было угадать
  const wait = won ? rand(4, 7) : rand(2, 4);
  const start = performance.now();
  let stop, screamed = false;
  const end = () => { stop?.(); canvas.remove(); running = false; };

  function frame(now) {
    if (engine.mode === 'RACING' || engine.mode === 'COUNTDOWN') return end(); // начал новую гонку
    const u = (now - start) / 1000 - wait;
    if (u < 0) return requestAnimationFrame(frame);
    if (u > (won ? BURST + 4.5 : 1.6)) return end();
    canvas.style.pointerEvents = 'auto';
    if (won && !stop && u < 0.5) stop = winTrack(engine.sound);
    if (!screamed && u >= (won ? BURST : 0.05)) {
      screamed = true;
      if (!won) stop = shriek(engine.sound, 1.2);
      navigator.vibrate?.([600, 50, 500]);
    }
    const w = (canvas.width = window.innerWidth), h = (canvas.height = window.innerHeight);
    g.imageSmoothingEnabled = false;
    (won ? win : lose)(g, canvas, w, h, u);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
