// Race Checkpoints, Lap Logic, Standings & Competitive AI Boat Steering
import { TRACK_WAYPOINTS, TRACK_SAMPLES, TOTAL_TRACK_LENGTH, distanceToTrack } from './trackData.js';
import { clamp } from '../math.js';

export let TOTAL_LAPS = 2;
export const setLaps = (n) => { TOTAL_LAPS = n; };

export class RaceManager {
  constructor() {
    this.gates = [];
    const N = TRACK_WAYPOINTS.length;
    for (let i = 0; i < N; i++) {
      const curr = TRACK_WAYPOINTS[i];
      const next = TRACK_WAYPOINTS[(i + 1) % N];
      const dx = next.x - curr.x;
      const dz = next.z - curr.z;
      const len = Math.hypot(dx, dz);
      const tx = dx / len;
      const tz = dz / len;
      const rx = -tz;
      const rz = tx;
      const gateHalfWidth = 22.0;

      this.gates.push({
        index: i,
        x: curr.x,
        z: curr.z,
        tx,
        tz,
        rx,
        rz,
        leftPos: [curr.x + rx * gateHalfWidth, curr.z + rz * gateHalfWidth],
        rightPos: [curr.x - rx * gateHalfWidth, curr.z - rz * gateHalfWidth],
        yaw: Math.atan2(tx, tz),
        radius: 29.0,
      });
    }
  }

  getStartGrid(numBoats = 4) {
    const g0 = this.gates[0];
    const slots = [];
    for (let i = 0; i < numBoats; i++) {
      const cols = numBoats > 4 ? 3 : 2;
      const row = Math.floor(i / cols);
      const back = 14 + row * 11;
      const side = ((i % cols) - (cols - 1) / 2) * (cols === 3 ? 9 : 13);
      slots.push({
        x: g0.x - g0.tx * back + g0.rx * side,
        z: g0.z - g0.tz * back + g0.rz * side,
        yaw: g0.yaw,
      });
    }
    return slots;
  }

  updateRacers(racers, raceTime) {
    const numGates = this.gates.length;

    for (const boat of racers) {
      if (boat.finished && !boat.remote) continue;

      const gate = this.gates[boat.nextGate];
      const dx = boat.pos[0] - gate.x;
      const dz = boat.pos[2] - gate.z;
      const dist = Math.hypot(dx, dz);

      if (!boat.remote && !boat.finished && dist < gate.radius) {
        boat.nextGate = (boat.nextGate + 1) % numGates;
        if (boat.nextGate === 0) {
          if (boat.lap >= TOTAL_LAPS) {
            boat.finished = true;
            boat.finishTime = raceTime;
          } else {
            boat.lap += 1;
          }
        }
      }

      // Compute continuous race progress for live leaderboard
      if (boat.finished) {
        boat.totalProgress = TOTAL_LAPS * 10000 + (10000 - boat.finishTime);
      } else {
        const { sample } = distanceToTrack(boat.pos[0], boat.pos[2]);
        const gatesDone = boat.nextGate === 0 ? 0 : boat.nextGate;
        // Combine lap + gate index + closeness to next gate
        const nextG = this.gates[boat.nextGate];
        const distToNext = Math.hypot(boat.pos[0] - nextG.x, boat.pos[2] - nextG.z);
        boat.totalProgress = (boat.lap - 1) * 1000 + gatesDone * 60 + (120 - clamp(distToNext, 0, 120)) * 0.4 + sample.s * 0.0001;
      }
    }

    // Sort standings descending
    const sorted = [...racers].sort((a, b) => b.totalProgress - a.totalProgress);
    return sorted;
  }

  computeAIInput(boat, aiSkill = 0.9, time = 0) {
    const gate = this.gates[boat.nextGate];
    const nextGate = this.gates[(boat.nextGate + 1) % this.gates.length];

    // Look ahead toward target gate + slight blend to following gate
    const distGate = Math.hypot(gate.x - boat.pos[0], gate.z - boat.pos[2]);
    const blend = clamp(1.0 - distGate / 55.0, 0.0, 0.65);

    const lane = boat.laneOffset + Math.sin(time * 0.5 + boat.laneOffset) * 3.5;
    const tx = gate.x * (1 - blend) + nextGate.x * blend + gate.rx * lane;
    const tz = gate.z * (1 - blend) + nextGate.z * blend + gate.rz * lane;

    const desiredYaw = Math.atan2(tx - boat.pos[0], tz - boat.pos[2]);
    let diff = desiredYaw - boat.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    // Note: in BoatBody, steer > 0 turns right (yaw decreases), steer < 0 turns left (yaw increases)
    const steer = clamp(-diff * 1.65, -1.0, 1.0);
    const turnSlowdown = 1.0 - clamp(Math.abs(diff) * 0.45, 0.0, 0.35);
    const throttle = clamp(aiSkill * turnSlowdown, 0.45, 1.0);
    const boost = Math.abs(diff) < 0.16 && distGate > 65 && boat.boost > 0.6 && aiSkill > 0.85;

    return { throttle, steer, boost };
  }
}
