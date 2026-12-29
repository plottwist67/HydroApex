// Столкновения лодок и бонусы на трассе
import { clamp } from '../math.js';
import { TRACK_SAMPLES } from './trackData.js';

const HULL = [-3, -1, 1, 3]; // корпус = круги вдоль оси, по длине модели (8.4 м)
const RADIUS = 1.3;

// Импульсные столкновения; возвращает силу удара по игроку
export function resolveBoatCollisions(boats) {
  let playerHit = 0;
  for (let i = 0; i < boats.length; i++) {
    for (let j = i + 1; j < boats.length; j++) {
      const a = boats[i], b = boats[j];
      if (a.ghost > 0 || b.ghost > 0) continue; // после респавна лодка на миг бесплотна
      let best = null;
      const sa = a.scale || 1, sb = b.scale || 1;
      for (const ha of HULL) for (const hb of HULL) {
        const oa = ha * sa, ob = hb * sb;
        const dx = b.pos[0] + Math.sin(b.yaw) * ob - a.pos[0] - Math.sin(a.yaw) * oa;
        const dz = b.pos[2] + Math.cos(b.yaw) * ob - a.pos[2] - Math.cos(a.yaw) * oa;
        const d = Math.hypot(dx, dz);
        const pen = RADIUS * (sa + sb) - d;
        if (d > 0.01 && pen > 0 && (!best || pen > best.pen)) best = { pen, nx: dx / d, nz: dz / d, oa, ob };
      }
      if (!best) continue;
      const { pen, nx, nz, oa, ob } = best;
      a.pos[0] -= nx * pen * 0.5; a.pos[2] -= nz * pen * 0.5;
      b.pos[0] += nx * pen * 0.5; b.pos[2] += nz * pen * 0.5;

      const vn = (b.vel[0] - a.vel[0]) * nx + (b.vel[2] - a.vel[2]) * nz;
      if (vn >= 0) continue;
      const imp = -(1 + 0.6) * vn * 0.5 + 0.8; // массы равны
      for (const [boat, other, sign, off] of [[a, b, -1, oa], [b, a, 1, ob]]) {
        if (boat.shield > 0) continue;
        const k = other.shield > 0 ? 2 : 1;
        const jx = nx * imp * sign * k, jz = nz * imp * sign * k;
        boat.vel[0] += jx;
        boat.vel[2] += jz;
        // удар в нос или корму раскручивает лодку
        const side = jx * Math.cos(boat.yaw) - jz * Math.sin(boat.yaw);
        boat.spin = clamp(boat.spin + off * side * 0.06, -2.5, 2.5);
      }
      if (a.isPlayer || b.isPlayer) playerHit = Math.max(playerHit, -vn);
    }
  }
  return playerHit;
}

const TYPES = {
  nitro: { count: 7, respawn: 9, scale: 1.0, color: [1.0, 0.8, 0.0] },
  coin: { count: 14, respawn: 15, scale: 0.34, color: [1.0, 0.75, 0.05] },
  shield: { count: 3, respawn: 14, scale: 0.55, color: [0.65, 0.25, 1.0] },
  mine: { count: 8, respawn: 8, scale: 0.7, color: [0.12, 0.02, 0.02] },
};

export function createPickups() {
  const list = [];
  const n = TRACK_SAMPLES.length;
  Object.entries(TYPES).forEach(([type, cfg], t) => {
    for (let i = 0; i < cfg.count; i++) {
      // равномерно по кругу, не у самого старта
      const idx = Math.floor(n * (0.07 + 0.88 * (i + 0.2 + t * 0.21) / cfg.count)) % n;
      const p = TRACK_SAMPLES[idx], q = TRACK_SAMPLES[(idx + 1) % n];
      const len = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const lane = (((i * 5 + t * 3) % 7) - 3) * 3;
      list.push({ type, ...cfg, x: p.x - (q.z - p.z) / len * lane, z: p.z + (q.x - p.x) / len * lane, timer: 0 });
    }
  });
  return list;
}

// Возвращает типы предметов, которые задел игрок
export function updatePickups(list, boats, dt) {
  const events = [];
  for (const it of list) {
    it.timer = Math.max(0, it.timer - dt);
    if (it.timer > 0) continue;
    for (const boat of boats) {
      if (boat.demon || it.fall > 0 || (it.type === 'coin' && !boat.isPlayer)) continue;
      if (Math.hypot(boat.pos[0] - it.x, boat.pos[2] - it.z) > 3.8 + (it.type === 'coin' ? boat.magnet || 0 : 0)) continue;
      let event = it.type;
      if (it.type === 'nitro') boat.boost = Math.min(1, boat.boost + 0.5);
      if (it.type === 'shield') boat.shield = boat.shieldTime || 7;
      if (it.type === 'mine') {
        if (boat.shield > 0) {
          boat.shield = 0;
          event = 'blocked';
        } else {
          boat.vel[0] *= 0.3;
          boat.vel[2] *= 0.3;
          boat.vel[1] = 4.8;
          boat.spin = Math.random() < 0.5 ? -4 : 4;
        }
      }
      it.timer = it.respawn;
      if (boat.isPlayer) events.push(event);
      break;
    }
  }
  return events;
}
