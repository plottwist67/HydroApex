import { MILL, LANDMARKS } from './mill.js';
import { TREE, GRASS } from './userModels.js';
// Procedural Instanced Coastal Trees & Grass Clusters matching Boat's Sculpted Style
import { hash2, clamp } from '../math.js';
import { WORLD_HALF_SIZE } from './terrain.js';

function buildInstancedMesh(gl, geomVerts, instData, instanceCount) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, geomVerts, gl.STATIC_DRAW);
  const stride = 7 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 6 * 4);

  const instVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instVBO);
  gl.bufferData(gl.ARRAY_BUFFER, instData, gl.STATIC_DRAW);
  const iStride = 8 * 4;
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 4, gl.FLOAT, false, iStride, 0);
  gl.vertexAttribDivisor(3, 1);

  gl.enableVertexAttribArray(4);
  gl.vertexAttribPointer(4, 4, gl.FLOAT, false, iStride, 4 * 4);
  gl.vertexAttribDivisor(4, 1);

  gl.bindVertexArray(null);

  const vertCount = geomVerts.length / 7;
  return {
    vao,
    vertCount,
    instanceCount,
    draw() {
      if (instanceCount === 0) return;
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, vertCount, instanceCount);
      gl.bindVertexArray(null);
    },
  };
}

export function createFoliageWorld(gl, terrain) {
  const treeInstances = [];
  const grassInstances = [];

  // Scatter coastal trees on grassy slopes
  const treeStep = 13;
  for (let gz = -WORLD_HALF_SIZE + 40; gz <= WORLD_HALF_SIZE - 40; gz += treeStep) {
    for (let gx = -WORLD_HALF_SIZE + 40; gx <= WORLD_HALF_SIZE - 40; gx += treeStep) {
      const ix = Math.round(gx / treeStep);
      const iz = Math.round(gz / treeStep);
      const r1 = hash2(ix * 13 + 7, iz * 29 + 3);
      if (r1 > 0.55) continue; // cluster density

      const jx = gx + (hash2(ix + 101, iz) - 0.5) * treeStep * 0.85;
      const jz = gz + (hash2(ix, iz + 203) - 0.5) * treeStep * 0.85;
      const h = terrain.getHeightAt(jx, jz);
      if (
        h < 2.2 || h > 36.0 ||
        Math.hypot(jx - MILL.x, jz - MILL.z) < 20 ||
        Math.hypot(jx - LANDMARKS.cabin.x, jz - LANDMARKS.cabin.z) < 12 ||
        Math.hypot(jx - LANDMARKS.lighthouse.x, jz - LANDMARKS.lighthouse.z) < 14
      ) continue;

      const [, ny] = terrain.getNormalAt(jx, jz);
      if (ny < 0.77) continue;

      const yaw = hash2(ix + 31, iz + 59) * Math.PI * 2;
      const scale = 0.85 + hash2(ix + 71, iz + 83) * 0.75;
      const hue = hash2(ix + 19, iz + 47);

      treeInstances.push(jx, h - 0.15, jz, scale, yaw, hue, 0, 900.0);
    }
  }

  // Scatter dense realistic grass clusters across island hills
  const grassStep = matchMedia('(pointer: coarse)').matches ? 9 : 5;
  for (let gz = -660; gz <= 660; gz += grassStep) {
    for (let gx = -660; gx <= 660; gx += grassStep) {
      const ix = Math.round(gx / grassStep);
      const iz = Math.round(gz / grassStep);
      const r1 = hash2(ix * 17 + 5, iz * 31 + 11);
      if (r1 > 0.7) continue;

      const jx = gx + (hash2(ix + 307, iz) - 0.5) * grassStep * 0.9;
      const jz = gz + (hash2(ix, iz + 409) - 0.5) * grassStep * 0.9;
      const h = terrain.getHeightAt(jx, jz);
      if (h < 1.0 || h > 31.0 || Math.hypot(jx - MILL.x, jz - MILL.z) < 8) continue;

      const [, ny] = terrain.getNormalAt(jx, jz);
      if (ny < 0.74) continue;

      const yaw = hash2(ix + 11, iz + 23) * Math.PI * 2;
      const scale = 1.5 + hash2(ix + 43, iz + 61) * 1.1;
      const hue = hash2(ix + 89, iz + 97);

      grassInstances.push(jx, h - 0.05, jz, scale, yaw, hue, 0, 360.0);
    }
  }

  const trees = buildInstancedMesh(
    gl,
    TREE,
    new Float32Array(treeInstances),
    treeInstances.length / 8
  );
  const grass = buildInstancedMesh(
    gl,
    GRASS,
    new Float32Array(grassInstances),
    grassInstances.length / 8
  );

  return { trees, grass, lush: createLush(gl, terrain) };
}

// Густой подшёрсток для высоких настроек: лёгкие клочки (десяток треугольников) и цветы.
// Карта поделена на плитки, рисуются только те, что рядом с камерой и не за спиной.
const TILE = 80;
const LEVELS = { 1: { step: 2.6, range: 140 }, 2: { step: 1.5, range: 210 }, 3: { step: 1.15, range: 260 } };

function clumpGeometry(flower) {
  const out = [];
  const tri = (a, b, c, kind) => { for (const p of [a, b, c]) out.push(p[0], p[1], p[2], 0, 0.93, 0.37, kind); };
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4, r = 0.06 + (i % 5) * 0.13;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = 0.38 + ((i * 7) % 5) * 0.085, w = 0.045;
    const lean = 0.12 + (i % 3) * 0.05;
    const dx = Math.sin(a) * w, dz = -Math.cos(a) * w;
    tri([x - dx, 0, z - dz], [x + dx, 0, z + dz], [x + Math.cos(a) * lean, h, z + Math.sin(a) * lean], 2);
  }
  if (flower) {
    for (const [x, z, h] of [[0.12, 0.05, 0.72], [-0.2, -0.14, 0.6], [0.02, 0.24, 0.66]]) {
      tri([x - 0.015, 0, z], [x + 0.015, 0, z], [x, h, z], 2);
      const s = 0.075;
      tri([x - s, h, z], [x, h + 0.02, z + s], [x + s, h, z], 3);
      tri([x - s, h, z], [x + s, h, z], [x, h + 0.02, z - s], 3);
    }
  }
  return new Float32Array(out);
}

function createLush(gl, terrain) {
  const cache = {};

  function build(level) {
    const { step, range } = LEVELS[level];
    const tiles = new Map();
    for (let gz = -660; gz <= 660; gz += step) {
      for (let gx = -660; gx <= 660; gx += step) {
        const ix = Math.round(gx / step), iz = Math.round(gz / step);
        const x = gx + (hash2(ix + 501, iz) - 0.5) * step;
        const z = gz + (hash2(ix, iz + 613) - 0.5) * step;
        const h = terrain.getHeightAt(x, z);
        if (h < 1.9 || h > 48.0) continue; // пляж оставляем чистым
        if (terrain.getNormalAt(x, z)[1] < 0.5) continue; // на склонах тоже растёт
        const key = `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
        let t = tiles.get(key);
        if (!t) tiles.set(key, (t = { x: (Math.floor(x / TILE) + 0.5) * TILE, z: (Math.floor(z / TILE) + 0.5) * TILE, plain: [], flower: [] }));
        // цветы растут полянами
        const meadow = hash2(Math.floor(x / 14) + 7, Math.floor(z / 14) + 3) > 0.68;
        const list = meadow && hash2(ix + 17, iz + 5) > 0.72 ? t.flower : t.plain;
        list.push(x, h - 0.04, z, 1.1 + hash2(ix + 43, iz + 61), hash2(ix + 11, iz + 23) * 6.283, hash2(ix + 89, iz + 97), 0, range);
      }
    }
    const geom = [clumpGeometry(false), clumpGeometry(true)];
    return Array.from(tiles.values(), (t) => ({
      x: t.x,
      z: t.z,
      meshes: [t.plain, t.flower].map((list, i) => buildInstancedMesh(gl, geom[i], new Float32Array(list), list.length / 8)),
    }));
  }

  return {
    draw(level, camPos, dirX, dirZ) {
      const { range } = LEVELS[level];
      cache[level] ??= build(level);
      for (const t of cache[level]) {
        const dx = t.x - camPos[0], dz = t.z - camPos[2], d = Math.hypot(dx, dz);
        if (d > range + TILE * 0.71) continue;
        if (d > TILE && (dx * dirX + dz * dirZ) / d < 0) continue;
        for (const m of t.meshes) m.draw();
      }
    },
  };
}
