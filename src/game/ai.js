// Характеры соперников поверх базового следования по воротам
import { clamp } from '../math.js';

// угол до точки относительно носа лодки и расстояние
function aim(boat, x, z) {
  const dx = x - boat.pos[0], dz = z - boat.pos[2];
  const a = Math.atan2(dx, dz) - boat.yaw;
  return { angle: Math.atan2(Math.sin(a), Math.cos(a)), dist: Math.hypot(dx, dz) };
}

export function driveAI(race, boat, player, pickups, time) {
  const gate = race.gates[boat.nextGate];
  const toPlayer = aim(boat, player.pos[0], player.pos[2]);

  boat.laneOffset = boat.baseLane;
  if (boat.style === 'racer') boat.laneOffset *= 0.3;
  if (boat.style === 'drifter') boat.laneOffset += Math.sin(time * 1.3 + boat.baseLane) * 9;
  // блокировщик, уйдя вперёд, встаёт на линию игрока
  if (boat.style === 'blocker' && toPlayer.dist < 35 && Math.abs(toPlayer.angle) > 2) {
    boat.laneOffset = clamp((player.pos[0] - gate.x) * gate.rx + (player.pos[2] - gate.z) * gate.rz, -14, 14);
  }

  // со старта идём прямо по своему ряду и расходимся по линиям постепенно
  if (boat.launch < 1) boat.laneOffset = boat.startLane + (boat.laneOffset - boat.startLane) * boat.launch;

  const input = race.computeAIInput(boat, boat.aiSkill, time);
  const steerTo = (angle) => { input.steer = clamp(-angle * 1.65, -1, 1); };

  if (boat.style === 'racer' && Math.abs(input.steer) < 0.3 && boat.boost > 0.3) input.boost = true;
  if (boat.style === 'rammer' && toPlayer.dist < 24 && Math.abs(toPlayer.angle) < 1.2) {
    steerTo(toPlayer.angle);
    input.boost = boat.boost > 0.2;
  }

  for (const it of pickups) {
    if (it.timer > 0) continue;
    const p = aim(boat, it.x, it.z);
    if (boat.style === 'collector' && it.type === 'nitro' && boat.boost < 0.8 && p.dist < 50 && Math.abs(p.angle) < 0.7) {
      steerTo(p.angle);
    }
    const sight = boat.style === 'careful' ? 30 : boat.style === 'rammer' ? 0 : 15;
    if (it.type === 'mine' && boat.shield <= 0 && p.dist < sight && Math.abs(p.angle) < 0.3) {
      input.steer = p.angle > 0 ? 0.8 : -0.8;
    }
  }
  return input;
}
