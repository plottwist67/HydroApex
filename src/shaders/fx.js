// Частицы катера: пламя нитро, купол щита и вспышки при его появлении и пропаже
import { createProgram } from '../gl/context.js';

const MAX = 4000;
const STRIDE = 8; // x, y, z, r, g, b, a, size

export function createBoatFx(gl) {
  const prog = createProgram(gl, `#version 300 es
  layout(location = 0) in vec3 aPos;
  layout(location = 1) in vec4 aColor;
  layout(location = 2) in float aSize;
  uniform mat4 uViewProj;
  uniform float uScale;
  out vec4 vColor;
  void main() {
    gl_Position = uViewProj * vec4(aPos, 1.0);
    gl_PointSize = clamp(aSize * uScale / gl_Position.w, 1.0, max(2.0, uScale * 0.028));
    vColor = aColor;
  }`, `#version 300 es
  precision mediump float;
  in vec4 vColor;
  out vec4 fragColor;
  void main() { fragColor = vColor; }`, 'boatFx');

  const data = new Float32Array(MAX * STRIDE);
  const vbo = gl.createBuffer();
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  [[0, 3, 0], [1, 4, 3], [2, 1, 7]].forEach(([loc, size, off]) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off * 4);
  });
  gl.bindVertexArray(null);

  let parts = [];
  let hadShield = new WeakMap();
  const rnd = (a) => (Math.random() - 0.5) * a;

  function burst(boat, amount) {
    for (let i = 0; i < 60 * amount; i++) {
      const a = Math.random() * 6.283, v = 7 + Math.random() * 8;
      parts.push({ kind: 'shield', boat, x: boat.pos[0], y: boat.pos[1] + 1.4, z: boat.pos[2],
        vx: Math.sin(a) * v + boat.vel[0], vy: rnd(10), vz: Math.cos(a) * v + boat.vel[2], t: 0.6, max: 0.6 });
    }
  }

  return {
    reset() {
      parts = [];
      hadShield = new WeakMap();
    },

    update(dt, boats, amount) {
      for (const p of parts) {
        p.t -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
      }
      parts = parts.filter((p) => p.t > 0);
      for (const boat of boats) {
        const shielded = boat.shield > 0;
        if (shielded !== !!hadShield.get(boat)) burst(boat, amount);
        hadShield.set(boat, shielded);
        // за демоном всегда тянется огонь и чёрный дым
        if (boat.demon) {
          const bx = Math.sin(boat.yaw), bz = Math.cos(boat.yaw);
          for (let i = Math.floor(90 * dt * amount + Math.random()); i > 0 && parts.length < MAX - 800; i--) {
            const smoke = Math.random() < 0.4;
            parts.push({ kind: smoke ? 'smoke' : 'demon', boat, x: boat.pos[0] - bx * 4 + rnd(3), y: boat.pos[1] + 1 + rnd(1) - (boat.sink || 0),
              z: boat.pos[2] - bz * 4 + rnd(3), vx: boat.vel[0] * 0.85 + rnd(3), vy: 3 + Math.random() * 4, vz: boat.vel[2] * 0.85 + rnd(3), t: 0.6, max: 0.6 });
          }
        }
        if (boat.driftDir || boat.turbo > 0) {
          const bx = Math.sin(boat.yaw), bz = Math.cos(boat.yaw);
          const level = boat.driftDir ? boat.driftLevel : boat.turboLevel;
          const col = [[1.6, 1.8, 2.0], [0.1, 0.9, 2.5], [2.5, 0.9, 0.05], [1.9, 0.15, 2.5]][level];
          for (let i = Math.floor(110 * dt * amount + Math.random()); i > 0 && parts.length < MAX - 800; i--) {
            const s = Math.random() < 0.5 ? -1 : 1;
            parts.push({ kind: 'spark', col, boat, x: boat.pos[0] - bx * 3.4 + bz * s * 1.2, y: boat.pos[1] + 0.7, z: boat.pos[2] - bz * 3.4 - bx * s * 1.2,
              vx: boat.vel[0] * 0.8 + bz * s * 5 + rnd(4), vy: 2 + Math.random() * 6, vz: boat.vel[2] * 0.8 - bx * s * 5 + rnd(4), t: 0.3, max: 0.3 });
          }
        }
        if (!boat.boosting) continue;
        const fx = Math.sin(boat.yaw), fz = Math.cos(boat.yaw);
        const count = Math.floor(150 * dt * amount + Math.random());
        for (let i = 0; i < count && parts.length < MAX - 800; i++) {
          parts.push({ kind: 'nitro', boat, x: boat.pos[0] - fx * 4 + rnd(1.2), y: boat.pos[1] + 0.9 + rnd(0.5), z: boat.pos[2] - fz * 4 + rnd(1.2),
            vx: boat.vel[0] * 0.9 - fx * 7 + rnd(4), vy: 1 + rnd(3), vz: boat.vel[2] * 0.9 - fz * 7 + rnd(4), t: 0.28, max: 0.28 });
        }
      }
    },

    render(viewProj, scale, time, boats, shop, pickups = []) {
      let n = 0;
      const put = (x, y, z, c, a, size) => {
        if (n >= MAX) return;
        data.set([x, y, z, c[0], c[1], c[2], a, size], n++ * STRIDE);
      };
      // у соперников эффекты стандартных цветов, у игрока купленные
      const color = (boat, kind) => (boat.isPlayer ? shop.fxColor(kind) : kind === 'nitro' ? [2.2, 0.75, 0.05] : [0.1, 1.2, 2.2]);

      for (const p of parts) {
        const k = p.t / p.max;
        const c = p.col ? p.col : p.kind === 'demon' ? [2.4, 0.08, 0.0] : p.kind === 'smoke' ? [0.02, 0.0, 0.0] : color(p.boat, p.kind);
        // у сопла пламя почти белое, дальше окрашивается
        put(p.x, p.y, p.z, p.kind === 'nitro' && k > 0.8 ? [2.5, 2.3, 1.6] : c, Math.min(1, k * 1.6), 0.1 + k * 0.22);
      }

      // мины демона: высокий столб огня и круг на воде (у летящей мины круг мигает)
      for (const it of pickups) {
        if (!it.once || it.timer > 0) continue;
        const falling = it.fall > 0;
        {
          for (let i = 0; i < 30; i++) {
            const k = (time * 1.4 + i / 30) % 1;
            put(it.x + Math.sin(i * 2.4) * 0.7, 1.5 + k * 10, it.z + Math.cos(i * 2.4) * 0.7, [2.8, 0.12 * (1 - k), 0.0], 1 - k * 0.7, 0.9 - k * 0.5);
          }
        }
        if (falling && Math.floor(time * 10) % 2) continue;
        for (let i = 0; i < 24; i++) {
          const a = i / 24 * 6.283 + time;
          put(it.x + Math.sin(a) * 3.8, 0.9, it.z + Math.cos(a) * 3.8, [2.8, 0.03, 0.0], 1, 0.5);
        }
      }

      // ударная волна демона: сначала стягивается кольцо, потом расходится
      for (const boat of boats) {
        if (!boat.demon || !(boat.waveCharge > 0 || boat.waveOut > 0)) continue;
        const charging = boat.waveCharge > 0;
        const radius = charging ? 3 + 17 * (boat.waveCharge / 1.2) : 20 * (1 - boat.waveOut / 0.5) + 3;
        for (let i = 0; i < 90; i++) {
          const a = i / 90 * 6.283;
          for (const h of charging ? [1] : [0.8, 1.8]) {
            put(boat.pos[0] + Math.sin(a) * radius, boat.pos[1] + h, boat.pos[2] + Math.cos(a) * radius,
              charging ? [2.6, 0.6, 0.0] : [2.8, 0.05, 0.4], 1, charging ? 0.45 : 0.9);
          }
        }
      }

      for (const boat of boats) {
        if (!(boat.shield > 0)) continue;
        if (boat.shield < 2 && Math.floor(time * 8) % 2) continue; // мигает перед концом
        const c = color(boat, 'shield');
        const fx = Math.sin(boat.yaw), fz = Math.cos(boat.yaw);
        const add = (side, up, fwd, a, size) => put(
          boat.pos[0] + fx * fwd + fz * side, boat.pos[1] + 1 + up, boat.pos[2] + fz * fwd - fx * side, c, a, size);
        for (let ring = 0; ring < 4; ring++) {
          const tilt = ring * Math.PI / 4 + time * 1.3;
          for (let i = 0; i < 36; i++) {
            const a = i / 36 * 6.283 + time * 2;
            add(Math.cos(a) * Math.cos(tilt) * 3, Math.abs(Math.cos(a) * Math.sin(tilt)) * 3, Math.sin(a) * 5.2, 0.75, 0.2);
          }
        }
        for (let i = 0; i < 60; i++) {
          const a = i / 60 * 6.283 - time * 2.5;
          add(Math.cos(a) * 3.2, -0.5, Math.sin(a) * 5.4, 0.95, 0.3); // кольцо у воды
        }
      }
      if (!n) return;

      gl.useProgram(prog.program);
      gl.uniformMatrix4fv(prog.uniforms.uViewProj, false, viewProj);
      gl.uniform1f(prog.uniforms.uScale, scale);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * STRIDE);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, n);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    },
  };
}
