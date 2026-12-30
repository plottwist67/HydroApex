// Hydrodynamic Speedboat Physics with 4-Point Gerstner Wave Buoyancy & Terrain Collision
import { clamp, lerp } from '../math.js';
import { evalGerstner } from './waves.js';

const MAX_SPEED = 250 / 3.6; // км/ч → м/с

export class BoatBody {
  constructor({ name = 'Игрок', isPlayer = false, paint, x = 0, z = 0, yaw = 0 }) {
    this.name = name;
    this.isPlayer = isPlayer;
    this.paint = paint;

    this.pos = new Float32Array([x, 0.25, z]);
    this.vel = new Float32Array([0, 0, 0]);
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.angularVel = 0;

    this.throttle = 0;
    this.steer = 0;
    this.boost = 1.0; // [0..1]
    this.boosting = false;
    this.speed = 0; // forward speed m/s
    this.inWater = true;
    this.slamIntensity = 0;
    this.propAngle = 0;

    // Race state
    this.lap = 1;
    this.nextGate = 0;
    this.finished = false;
    this.finishTime = 0;
    this.totalProgress = 0;
    this.laneOffset = 0;
    this.spin = 0;
    this.shield = 0;
    this.rechargeDelay = 0;
  }

  reset(x, z, yaw) {
    this.pos[0] = x;
    this.pos[1] = 0.25;
    this.pos[2] = z;
    this.vel[0] = 0;
    this.vel[1] = 0;
    this.vel[2] = 0;
    this.yaw = yaw;
    this.pitch = 0;
    this.roll = 0;
    this.angularVel = 0;
    this.speed = 0;
    this.boost = 1.0;
    this.boosting = false;
    this.drained = false;
    this.slamIntensity = 0;
    this.lap = 1;
    this.nextGate = 0;
    this.finished = false;
    this.finishTime = 0;
    this.totalProgress = 0;
    this.spin = 0;
    this.shield = 0;
    this.rechargeDelay = 0;
    this.ghost = 0;
    this.resetDrive();
  }

  resetDrive() {
    this.driftDir = 0;     // -1 / 1 пока идёт дрифт
    this.driftCharge = 0;
    this.driftLevel = 0;   // 0..3, какой мини-турбо накоплен
    this.turbo = 0;        // сколько секунд ещё действует мини-турбо
    this.turboLevel = 0;
    this.draft = 0;        // секунды в струе соперника
  }

  update(dt, time, terrain, input) {
    const stepDt = Math.min(dt, 0.04);

    // Controls
    const targetThrottle = clamp(input.throttle ?? 0, -0.45, 1.0);
    const targetSteer = clamp(input.steer ?? 0, -1.0, 1.0);
    this.throttle = lerp(this.throttle, targetThrottle, clamp(stepDt * 7.5, 0, 1));
    // releasing or reversing the wheel answers faster than turning in
    const steerRate = Math.abs(targetSteer) < Math.abs(this.steer) || targetSteer * this.steer < 0 ? 18 : 12;
    this.steer = lerp(this.steer, targetSteer, clamp(stepDt * steerRate, 0, 1));

    // once drained, nitro stays off for a moment instead of flickering every few frames
    if (this.boost <= 0.05) this.drained = true;
    if (this.boost > 0.3 || !input.boost) this.drained = false;
    const wantBoost = !!input.boost && !this.drained && this.throttle > 0.2 && this.boost > 0.05;
    this.boosting = wantBoost;
    if (this.boosting) {
      this.boost = Math.max(0, this.boost - stepDt * 0.42 * (this.drain || 1)); // ~2.3 с ускорения
      this.rechargeDelay = 1.0;
    } else if (this.rechargeDelay > 0) {
      this.rechargeDelay -= stepDt;
    } else {
      this.boost = Math.min(1.0, this.boost + stepDt * 0.09); // ~11 с на полный заряд
    }
    this.shield = Math.max(0, this.shield - stepDt);
    this.ghost = Math.max(0, (this.ghost || 0) - stepDt);

    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);

    // Sample Gerstner wave height at 4 hull points (bow, stern, port, starboard)
    const bowSample = evalGerstner(this.pos[0] + fx * 2.8, this.pos[2] + fz * 2.8, time);
    const sternSample = evalGerstner(this.pos[0] - fx * 2.6, this.pos[2] - fz * 2.6, time);
    const portSample = evalGerstner(this.pos[0] + rx * 1.1, this.pos[2] + rz * 1.1, time);
    const stbdSample = evalGerstner(this.pos[0] - rx * 1.1, this.pos[2] - rz * 1.1, time);

    const avgWaveY = (bowSample.height + sternSample.height + portSample.height + stbdSample.height) * 0.25;
    const submergence = avgWaveY - this.pos[1];
    const wasInWater = this.inWater;
    this.inWater = submergence > -0.55;

    // Detect wave slam impact for GPU splash burst
    this.slamIntensity = Math.max(0, this.slamIntensity - stepDt * 3.5);
    if (!wasInWater && this.inWater && this.vel[1] < -2.0) {
      this.slamIntensity = clamp(-this.vel[1] * 0.22, 0.2, 1.5);
    }

    // Дрифт: занос начинается с поворотом на скорости, отпустил — мини-турбо
    const along = this.vel[0] * fx + this.vel[2] * fz;
    this.turbo = Math.max(0, (this.turbo || 0) - stepDt);
    if (Math.abs(this.spin) > 1) { this.driftDir = 0; this.driftCharge = 0; this.driftLevel = 0; } // удар сбивает занос
    if (!this.driftDir && input.drift && Math.abs(targetSteer) > 0.15 && along > 8 && this.inWater) {
      this.driftDir = Math.sign(targetSteer);
      this.driftCharge = 0;
    }
    if (this.driftDir) {
      if (input.drift && along > 6) {
        this.driftCharge += stepDt * (0.85 + 0.45 * Math.max(0, targetSteer * this.driftDir));
        const level = this.driftCharge > 1.6 ? 3 : this.driftCharge > 0.9 ? 2 : this.driftCharge > 0.35 ? 1 : 0;
        if (level) this.boost = Math.min(1, this.boost + stepDt * 0.08); // дрифт заряжает нитро
        this.driftLevel = level;
      } else {
        if (this.driftLevel) {
          this.turboLevel = this.driftLevel;
          this.turbo = [1.0, 1.7, 2.6][this.driftLevel - 1];
          this.boost = Math.min(1, this.boost + 0.1 * this.driftLevel);
          // рывок вперёд в момент отпускания
          const kick = [3, 5, 8][this.driftLevel - 1];
          this.vel[0] += fx * kick;
          this.vel[2] += fz * kick;
        }
        this.driftDir = 0;
        this.driftCharge = 0;
        this.driftLevel = 0;
      }
    }

    // hold drift while airborne, land straight: mini-turbo
    if (this.isPlayer) {
      if (!this.inWater) {
        this.airTime = (this.airTime || 0) + stepDt;
        if (input.drift) this.trick = true;
      } else {
        if (this.trick && this.airTime > 0.18 && Math.abs(this.spin) < 1) {
          this.turboLevel = 2;
          this.turbo = 0.6;
          this.boost = Math.min(1, this.boost + 0.06);
        }
        this.trick = false;
        this.airTime = 0;
      }
    }

    // Forward & lateral velocity components
    const fwdSpeed = this.vel[0] * fx + this.vel[2] * fz;
    const latSpeed = this.vel[0] * rx + this.vel[2] * rz;
    this.speed = fwdSpeed;

    // Propulsion (only effective when propeller is near/in water)
    const propSubmerged = sternSample.height - (this.pos[1] - 0.35) > -0.85;
    const maxThrust = (this.boosting ? 46.0 : 31.5) + (this.turbo > 0 ? 13 : 0) + (this.draft > 1 ? 3 : 0);
    const thrust = propSubmerged ? this.throttle * maxThrust * (this.power || 1) * (this.nerf || 1) : this.throttle * 4.0;

    // Hydrodynamic drag (quadratic + planing lift reduction)
    const waterDrag = this.inWater ? 0.0115 : 0.0025;
    const linearDrag = this.inWater ? 0.24 : 0.05;
    const dragForce = fwdSpeed * Math.abs(fwdSpeed) * waterDrag + fwdSpeed * linearDrag;

    // Lateral keel resistance (high grip at low/med speed, controlled tail slide at high speed)
    let latGrip = this.inWater ? lerp(6.2, 4.6, clamp(Math.abs(fwdSpeed) / 45, 0, 1)) : 0.35;
    const fast = this.isPlayer ? clamp((Math.abs(fwdSpeed) - 18) / 22, 0, 1) : 0;
    latGrip *= 1 - fast * 0.35; // на скорости корму заносит
    if (this.driftDir && this.inWater) latGrip = 4.5; // корму сносит наружу

    const braking = targetThrottle < 0 && fwdSpeed > 2 ? 14 : 0;
    const netFwd = thrust - dragForce - braking + (this.driftDir ? 4 + Math.abs(latSpeed) * 1.8 : 0);
    const netLat = -latSpeed * latGrip;

    this.vel[0] += (fx * netFwd + rx * netLat) * stepDt;
    this.vel[2] += (fz * netFwd + rz * netLat) * stepDt;

    // Vertical buoyancy + gravity + planing lift (critically damped so hull tracks waves smoothly)
    const gravity = -17.5;
    let vertAcc = gravity;
    if (submergence > -0.35) {
      const spring = clamp(submergence + 0.35, 0, 2.2) * 26.0;
      const damp = -this.vel[1] * 8.2;
      const planingLift = clamp(fwdSpeed / 40.0, 0, 1) * 3.8;
      vertAcc += spring + damp + planingLift;
    }
    this.vel[1] += vertAcc * stepDt;
    if (this.vel[1] > 4.8) this.vel[1] = 4.8;

    // Steering torque (turns in opposite sign when reversing)
    const speedFactor = clamp(Math.abs(fwdSpeed) / 6.0, 0.35, 1.0);
    const dirSign = fwdSpeed >= -1.0 ? 1 : -1;
    // в заносе лодка крутится круче, руль подправляет радиус
    const turn = this.driftDir ? this.driftDir * 0.6 + this.steer * 0.45 : this.steer;
    const heavy = this.driftDir ? 1.15 : 1 - fast * 0.3; // крутой поворот на скорости берётся дрифтом
    const targetAngVel = -turn * heavy * 1.8 * speedFactor * dirSign * (this.inWater ? 1.0 : 0.3);
    this.angularVel = lerp(this.angularVel, targetAngVel, clamp(stepDt * 11.0, 0, 1));
    // потолок скорости: цепочки дрифтов не должны разгонять без предела
    const flat = Math.hypot(this.vel[0], this.vel[2]);
    if (flat > MAX_SPEED) {
      this.vel[0] *= MAX_SPEED / flat;
      this.vel[2] *= MAX_SPEED / flat;
    }
    this.yaw += (this.angularVel + this.spin) * stepDt;
    this.spin *= Math.exp(-3.0 * stepDt);

    // Integrate position
    this.pos[0] += this.vel[0] * stepDt;
    this.pos[1] += this.vel[1] * stepDt;
    this.pos[2] += this.vel[2] * stepDt;

    // Prevent sinking too deep below wave
    if (this.pos[1] < avgWaveY - 1.3) {
      this.pos[1] = avgWaveY - 1.3;
      if (this.vel[1] < 0) this.vel[1] *= 0.2;
    }

    // Terrain island / shoreline collision
    const groundY = terrain.getHeightAt(this.pos[0], this.pos[2]);
    if (groundY > -0.95) {
      const [gnx, , gnz] = terrain.getNormalAt(this.pos[0], this.pos[2]);
      const pushLen = Math.hypot(gnx, gnz);
      if (pushLen > 1e-4) {
        const px = gnx / pushLen;
        const pz = gnz / pushLen;
        const pen = clamp((groundY + 0.95) * 0.45, 0.05, 1.5);
        this.pos[0] += px * pen;
        this.pos[2] += pz * pen;

        const vn = this.vel[0] * px + this.vel[2] * pz;
        if (vn < 0) {
          this.vel[0] -= px * vn * 1.45;
          this.vel[2] -= pz * vn * 1.45;
          this.vel[0] *= 0.82;
          this.vel[2] *= 0.82;
        }
      }
    }

    // Pitch & Roll alignment to wave slope + planing trim + turn banking
    const wavePitch = Math.atan2(sternSample.height - bowSample.height, 5.4);
    const planingTrim = -clamp(fwdSpeed / 48.0, 0, 1) * 0.085 - (this.boosting ? 0.04 : 0);
    const targetPitch = this.inWater
      ? wavePitch + planingTrim
      : clamp(-this.vel[1] * 0.025, -0.35, 0.35);

    const waveRoll = Math.atan2(stbdSample.height - portSample.height, 2.2);
    const turnBank = -this.steer * clamp(fwdSpeed / 30.0, 0, 1) * (this.driftDir ? 0.45 : 0.32);
    const targetRoll = waveRoll * 0.75 + turnBank;

    this.pitch = lerp(this.pitch, targetPitch, clamp(stepDt * 5.8, 0, 1));
    this.roll = lerp(this.roll, targetRoll, clamp(stepDt * 6.2, 0, 1));
    this.propAngle += (4.0 + Math.abs(fwdSpeed) * 1.8) * stepDt;
  }

  // Returns GPU particle emitter specs for bow spray & stern rooster tail
  getParticleEmitters() {
    const absSpeed = Math.max(0, this.speed);
    if (absSpeed < 4.5 && this.slamIntensity < 0.15) return [];

    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    const emitters = [];

    // 1. Stern rooster tail / jet spray
    const sternX = this.pos[0] - fx * 4.1;
    const sternY = this.pos[1] + 0.12;
    const sternZ = this.pos[2] - fz * 4.1;
    const tailPower = clamp(absSpeed / 38.0, 0.15, 1.3) * (this.boosting ? 1.45 : 1.0);
    if (this.inWater && absSpeed > 5.0) {
      emitters.push({
        pos: [sternX, sternY, sternZ],
        posJitter: 0.42,
        vel: [-fx * (4.5 + absSpeed * 0.25), 1.4 + tailPower * 1.6, -fz * (4.5 + absSpeed * 0.25)],
        velJitter: 2.2 * tailPower,
        size: 0.28 + tailPower * 0.14,
        life: 0.45 + tailPower * 0.15,
        type: 0.0,
        intensity: 0.45,
        count: Math.round(1 + tailPower * 3),
      });
    }

    // 2. Port & Starboard bow wave spray (boosted when carving turns or wave slamming)
    if (this.inWater && (absSpeed > 13.0 || this.slamIntensity > 0.2)) {
      const sidePower = clamp((absSpeed - 10.0) / 28.0, 0.1, 1.0) + this.slamIntensity * 0.85;
      const turnL = this.steer < -0.15 ? 1.4 : 0.8;
      const turnR = this.steer > 0.15 ? 1.4 : 0.8;

      emitters.push({
        pos: [this.pos[0] + fx * 1.4 + rx * 1.15, this.pos[1] + 0.1, this.pos[2] + fz * 1.4 + rz * 1.15],
        posJitter: 0.3,
        vel: [rx * (3.5 + sidePower * 2.8) + this.vel[0] * 0.25, 1.3 + sidePower * 1.2, rz * (3.5 + sidePower * 2.8) + this.vel[2] * 0.25],
        velJitter: 1.8,
        size: 0.25 + sidePower * 0.12,
        life: 0.42,
        type: 0.0,
        intensity: clamp(0.38 * turnL, 0.2, 0.9),
        count: Math.round(1 + sidePower * 1.5 * turnL),
      });
      emitters.push({
        pos: [this.pos[0] + fx * 1.4 - rx * 1.15, this.pos[1] + 0.1, this.pos[2] + fz * 1.4 - rz * 1.15],
        posJitter: 0.3,
        vel: [-rx * (3.5 + sidePower * 2.8) + this.vel[0] * 0.25, 1.3 + sidePower * 1.2, -rz * (3.5 + sidePower * 2.8) + this.vel[2] * 0.25],
        velJitter: 1.8,
        size: 0.25 + sidePower * 0.12,
        life: 0.42,
        type: 0.0,
        intensity: clamp(0.38 * turnR, 0.2, 0.9),
        count: Math.round(1 + sidePower * 1.5 * turnR),
      });
    }

    return emitters;
  }
}
