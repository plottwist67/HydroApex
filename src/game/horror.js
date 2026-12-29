// Хоррор-режим в духе PS1: кровавый дождь, шёпот, силуэт и скримеры
import { toEn } from '../i18n.js';

const LINES = ['ОНО ЗА ТОБОЙ', 'НЕ ОГЛЯДЫВАЙСЯ', 'ТЫ УЖЕ ЗДЕСЬ БЫЛ', 'ПОМОГИ НАМ'];
const BOSS_LINES = ['Я ПРЯМО ЗА СПИНОЙ', 'ТЫ НЕ УЙДЁШЬ', 'СБАВЬ ХОД'];
const SCARE_RADIUS = 6; // метров: на каком расстоянии срабатывает скример (было 16)
const rand = (a, b) => a + Math.random() * (b - a);

export function startHorror(engine) {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 180;
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:pixelated;z-index:55';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const scream = new Audio(new URL('../../assets/scream.wav', import.meta.url).href);
  scream.preload = 'auto';
  let drone;
  const weird = new Audio(new URL('../../assets/weirdsound.mp3', import.meta.url).href);
  let nextWeird = 0; // когда в меню снова раздастся странный звук (0 = ещё не назначено)
  const drops = Array.from({ length: 45 }, () => ({ x: rand(0, 340), y: rand(0, 180), v: rand(120, 260) }));
  let drips = [], last = performance.now(), nextEvent = 0, face = 0, line = '', lineT = 0, wasOn = false;
  let pulse = 0, bolt = 5, flash = 0, nextFace = 0;

  const rect = (color, x, y, w, h) => { ctx.fillStyle = color; ctx.fillRect(x | 0, y | 0, w, h); };

  // лицо рисуется один раз, на скримере только летит в камеру
  const head = document.createElement('canvas');
  head.width = head.height = 200;
  const h = head.getContext('2d');
  const oval = (x, y, rx, ry, inner, outer) => {
    const g = h.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
    g.addColorStop(0.35, inner);
    g.addColorStop(1, outer);
    h.fillStyle = g;
    h.beginPath();
    h.ellipse(x, y, rx, ry, 0, 0, 7);
    h.fill();
  };
  const crack = (x, y, color, steps) => {
    h.strokeStyle = color;
    h.lineWidth = 1;
    h.beginPath();
    h.moveTo(x, y);
    for (let i = 0; i < steps; i++) h.lineTo((x += rand(-6, 6)), (y += rand(-2, 7)));
    h.stroke();
  };
  oval(100, 100, 68, 98, '#cfc8b4', '#1c1410');
  for (let i = 0; i < 40; i++) crack(rand(45, 155), rand(10, 130), 'rgba(70,10,25,0.6)', 7);
  for (const x of [68, 134]) {
    oval(x, 72, 25, x < 100 ? 22 : 28, '#000', 'rgba(60,0,0,0)');
    oval(x, 72, 16, x < 100 ? 14 : 19, '#000', '#000');
    oval(x + 2, 74, 3, 3, '#fff', '#a00');
    for (let i = 0; i < 4; i++) crack(x + rand(-9, 9), 86, '#5a0000', 9);
  }
  oval(100, 150, 34, 48, '#000', '#2a0000');
  h.fillStyle = '#c9bd8c';
  for (let x = 72; x < 128; x += 7) {
    for (const [y, dir] of [[115, 1], [190, -1]]) {
      h.beginPath();
      h.moveTo(x, y);
      h.lineTo(x + 6, y);
      h.lineTo(x + rand(1, 5), y + dir * rand(8, 22));
      h.fill();
    }
  }
  const SCREAM = 1.4;

  function jumpscare(now) {
    if (engine.mode !== 'RACING') return; // в меню не пугаем
    face = SCREAM;
    engine.shake = 0.9;
    if (engine.sound.enabled) {
      engine.sound.duck(SCREAM * 1000 + 600);
      scream.volume = Math.min(1, engine.sound.volumes.scream);
      scream.currentTime = 0;
      scream.play().catch(() => {});
    }
  }

  function drawFace() {
    const t = SCREAM - face;
    const size = 120 + Math.min(1, t * 6) * 110 + t * 60;
    rect('#000', 0, 0, 320, 180);
    ctx.drawImage(head, 160 - size / 2 + rand(-7, 7), 96 - size / 2 + rand(-7, 7), size, size * rand(0.97, 1.08));
    for (let i = 0; i < 9; i++) {
      const y = rand(0, 180) | 0;
      ctx.drawImage(canvas, 0, y, 320, 4, rand(-18, 18), y, 320, 4);
    }
  }

  function tick(now) {
    requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    const on = engine.horror && engine.mode !== 'PAUSED';
    ctx.clearRect(0, 0, 320, 180);
    document.body.classList.toggle('horror', !!engine.horror);
    if (engine.mode !== 'RACING') {
      if (face > 0) { face = 0; scream.pause(); }
    }
    // в меню хоррора иногда врубается странный звук
    const inMenu = engine.horror && engine.sound.enabled && (engine.mode === 'MENU' || engine.mode === 'SHOP');
    if (!inMenu) {
      if (!weird.paused) weird.pause();
      nextWeird = 0;
    } else if (!nextWeird) {
      nextWeird = now + rand(4000, 9000);
    } else if (now > nextWeird) {
      nextWeird = now + rand(14000, 32000);
      weird.volume = Math.min(1, engine.sound.volumes.scream * 2.2);
      weird.currentTime = 0;
      weird.play().catch(() => {});
    }
    // музыка ниже и «плывёт», плюс расстроенный гул
    const { music, ctx: ac, masterGain } = engine.sound;
    music.preservesPitch = music.webkitPreservesPitch = !engine.horror;
    music.playbackRate = engine.horror ? 0.66 + Math.sin(now / 1700) * 0.04 : 1;
    if (ac && !drone && engine.horror) {
      drone = ac.createGain();
      const low = ac.createBiquadFilter();
      low.frequency.value = 260;
      for (const freq of [55, 58.3, 82.4]) {
        const osc = ac.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = freq;
        osc.connect(low);
        osc.start();
      }
      low.connect(drone).connect(masterGain);
    }
    if (drone) drone.gain.value = engine.horror ? 0.16 : 0;
    if (!on) {
      if (wasOn) { scream.pause(); face = 0; engine.monster = null; }
      wasOn = false;
      return;
    }
    if (!engine.sound.enabled && !scream.paused) scream.pause();
    if (!wasOn) { nextEvent = now + 4000; wasOn = true; }

    drops.forEach((d, i) => {
      const near = i % 4 === 0;
      d.y += d.v * dt * (near ? 1.9 : 1);
      if (d.y > 180) { d.y = -14; d.x = rand(0, 340); }
      d.x -= d.v * dt * 0.1;
      rect(near ? 'rgba(170,0,0,0.45)' : 'rgba(110,0,0,0.3)', d.x, d.y, 1, near ? 12 : 4);
    });
    // потёки крови сверху экрана
    if (drips.length < 9 && Math.random() < dt) drips.push({ x: rand(0, 320), len: 2, max: rand(6, 24), w: rand(1, 4), t: 9 });
    drips = drips.filter((d) => (d.t -= dt) > 0);
    for (const d of drips) {
      d.len = Math.min(d.max, d.len + dt * 9);
      const color = `rgba(105,0,0,${Math.min(1, d.t / 3)})`;
      rect(color, d.x - d.w, 0, d.w * 3, 3);
      rect(color, d.x, 0, d.w, d.len);
      rect(color, d.x - 1, d.len - 2, d.w + 2, 4);
    }

    const p = engine.player;
    const mon = engine.monster;
    if (mon && (Math.hypot(p.pos[0] - mon.x, p.pos[2] - mon.z) < SCARE_RADIUS || engine.time - mon.born > 8)) {
      const close = engine.time - mon.born <= 8;
      engine.monster = null;
      if (close) jumpscare(now);
    }
    if (now > nextEvent) {
      nextEvent = now + (engine.boss ? rand(16000, 24000) : rand(7000, 12000));
      const menu = engine.mode === 'MENU' || engine.mode === 'SHOP';
      const dist = menu ? 24 : rand(55, 80);
      const yaw = menu ? Math.atan2(p.pos[0] - engine.camPos[0], p.pos[2] - engine.camPos[2]) : p.yaw + rand(-0.15, 0.15);
      engine.monster = { x: p.pos[0] + Math.sin(yaw) * dist, z: p.pos[2] + Math.cos(yaw) * dist, born: engine.time };
      if (Math.random() < 0.6) { line = LINES[Math.floor(rand(0, LINES.length))]; lineT = 2.2; }
      engine.sound.playTone(52, 0.25, 'sine', 0.8);
      setTimeout(() => engine.sound.playTone(46, 0.3, 'sine', 0.7), 280);
    }
    if (engine.boss && engine.mode === 'RACING') {
      const d = engine.demon.pos, gx = d[0] - p.pos[0], gz = d[2] - p.pos[2];
      const near = Math.max(0, 1 - Math.hypot(gx, gz) / 90);
      const behind = gx * Math.sin(p.yaw) + gz * Math.cos(p.yaw) < 0;
      if ((pulse -= dt) <= 0) {
        pulse = 1.1 - near * 0.75;
        engine.sound.playTone(55, 0.12, 'sine', 0.35 + near * 0.6);
        setTimeout(() => engine.sound.playTone(44, 0.14, 'sine', 0.3 + near * 0.5), 140);
      }
      const edge = ctx.createRadialGradient(160, 90, 80, 160, 90, 190);
      edge.addColorStop(0, 'rgba(120,0,0,0)');
      edge.addColorStop(1, `rgba(150,0,0,${near * (0.35 + 0.35 * Math.max(0, pulse))})`);
      rect(edge, 0, 0, 320, 180);
      if (near > 0.55 && behind && lineT <= 0 && Math.random() < dt * 0.6) {
        line = BOSS_LINES[Math.floor(rand(0, BOSS_LINES.length))];
        lineT = 1.6;
      }
      if ((bolt -= dt) <= 0) {
        bolt = rand(6, 14);
        flash = 0.25;
        engine.sound.playTone(34, 0.9, 'sawtooth', 0.6);
      }
      if (flash > 0) { flash -= dt; rect(`rgba(255,230,230,${Math.max(0, flash)})`, 0, 0, 320, 180); }
      // впервые подошёл вплотную: лицо в камеру, не чаще раза в 25 с
      if (Math.hypot(gx, gz) < 9 && now > nextFace) { nextFace = now + 25000; jumpscare(now); face = 0.7; }
    }
    if (lineT > 0) {
      lineT -= dt;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#c00';
      ctx.fillText(document.documentElement.lang === 'en' ? toEn(line) : line, 160 + rand(-1, 1), 48);
    }

    if (face > 0) { face -= dt; drawFace(); }
  }
  requestAnimationFrame(tick);
}
