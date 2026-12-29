// Финальная битва: один на один с катером демона
import { BoatBody } from './boatPhysics.js';
import { UPGRADES } from './shop.js';

// Сюда вставь адрес сайта с треком: на экране победы появится кнопка перехода
export const FINAL_LINK = '';

export const BOSS = {
  name: 'Демон',
  laps: 3,
  power: [1.15, 1.2, 1.25], // тяга по кругам: чем больше, тем труднее
  mineEvery: [6.5, 4.8, 3.4],      // раз в сколько секунд сбрасывает мину (0 = не сбрасывает)
  winCoins: 6000,
  loseCoins: 400,
};

export const PHASES = [
  ['ПОЖИРАТЕЛЬ ВОЛН', 'Он ждал тебя'],
  ['ОН В ЯРОСТИ', 'Берегись огненных мин'],
  ['ПОСЛЕДНИЙ КРУГ', 'Сейчас или никогда'],
];

export const seals = (shop) => UPGRADES.reduce(
  (s, u) => ({ have: s.have + shop.level(u.id), need: s.need + u.prices.length }), { have: 0, need: 0 });

export function createDemon() {
  const paint = { hull: [0.015, 0.0, 0.0], accent: [1.0, 0.02, 0.0], metallic: 0.85, clearcoat: 1.0, swatch: '#b00000' };
  const b = new BoatBody({ name: BOSS.name, isPlayer: false, paint });
  b.demon = true;
  b.scale = 1.35;
  return b;
}

export function driveDemon(race, b) {
  b.laneOffset = 0;
  const input = race.computeAIInput(b, 1.03, 0);
  input.boost = Math.abs(input.steer) < 0.35 && b.boost > 0.25;
  return input;
}

// Атаки по кругам: мины за кормой, бросок мины тебе под нос, ударная волна
const THROW_EVERY = [9, 6, 4];
export const WAVE = { charge: 1.2, radius: 20, every: [13, 9, 7] };

const fireMine = (x, z, extra) => ({ type: 'mine', once: true, life: 16, scale: 1.5, color: [0.3, 0.0, 0.0], timer: 0, respawn: Infinity, x, z, ...extra });

// gap > 0: демон впереди (в метрах). Возвращает круг и что демон сделал в этот кадр
export function updateDemon(b, player, gap, pickups, dt, terrain) {
  const phase = Math.min(BOSS.laps, Math.max(b.lap, player.lap)) - 1;
  const events = [];
  // чуть притормаживает, уйдя далеко вперёд, и злится, когда отстаёт
  const rubber = gap > 60 ? -0.09 : gap < -40 ? 0.05 : 0;
  b.power = BOSS.power[phase] + rubber;
  b.drain = 0.4;

  const every = BOSS.mineEvery[phase];
  b.mineTimer = (b.mineTimer ?? every) - dt;
  if (b.mineTimer <= 0 && gap > 8) {
    b.mineTimer = every;
    pickups.push(fireMine(b.pos[0] - Math.sin(b.yaw) * 7, b.pos[2] - Math.cos(b.yaw) * 7));
  }

  // обогнал демона: он швыряет мину с неба прямо тебе по курсу
  b.throwTimer = (b.throwTimer ?? 2) - dt;
  if (THROW_EVERY[phase] && b.throwTimer <= 0 && gap < -10 && player.speed > 10) {
    const ahead = Math.max(42, player.speed * 1.6), side = (Math.random() - 0.5) * 7;
    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    const x = player.pos[0] + fx * ahead + fz * side, z = player.pos[2] + fz * ahead - fx * side;
    if (terrain.getHeightAt(x, z) < -2) {
      b.throwTimer = THROW_EVERY[phase];
      pickups.push(fireMine(x, z, { fall: 28, life: 9 }));
      events.push('throw');
    }
  }

  // рядом с демоном: копит силу, потом бьёт волной. Спасают щит или расстояние
  const dx = player.pos[0] - b.pos[0], dz = player.pos[2] - b.pos[2], d = Math.hypot(dx, dz) || 1;
  b.waveCool = (b.waveCool ?? 3) - dt;
  b.waveOut = Math.max(0, (b.waveOut || 0) - dt);
  if (b.waveCharge > 0) {
    b.waveCharge -= dt;
    if (b.waveCharge <= 0) {
      b.waveCharge = 0;
      b.waveOut = 0.5;
      b.waveCool = WAVE.every[phase];
      events.push('wave');
      if (d < WAVE.radius && !(player.shield > 0) && !(player.ghost > 0)) {
        player.vel[0] = player.vel[0] * 0.5 + (dx / d) * 14;
        player.vel[2] = player.vel[2] * 0.5 + (dz / d) * 14;
        player.spin = (Math.random() < 0.5 ? -1 : 1) * 3.5;
        events.push('hit');
      }
    }
  } else if (WAVE.every[phase] && b.waveCool <= 0 && d < 16) {
    b.waveCharge = WAVE.charge;
    events.push('charge');
  }

  for (const it of pickups) {
    if (!it.once) continue;
    if (it.fall > 0) it.fall = Math.max(0, it.fall - dt * 30); // пока падает, не взрывается
    else if ((it.life -= dt) <= 0) it.timer = Infinity;
  }
  return { phase, events };
}
