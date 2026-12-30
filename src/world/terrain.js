// Procedural Archipelago & Coastal Canyon Terrain Generator + Mesh Builder
import { fbm2D, ridgedFbm2D, smoothstep, clamp, lerp } from '../math.js';
import { createTexture2D } from '../gl/context.js';
import { distanceToTrack } from '../game/trackData.js';
import { MILL, LANDMARKS } from './mill.js';

export const WORLD_HALF_SIZE = 780;
const GRID_RES = 160; // 160x160 grid => ~9.7m vertex spacing, ~51k triangles

export function evaluateTerrainHeight(x, z) {
  // Base archipelago elevation using ridged mountains + rolling fBm
  const ridge = ridgedFbm2D(x * 0.0032 + 12.4, z * 0.0032 - 8.7, 5);
  const hills = fbm2D(x * 0.0055 - 4.2, z * 0.0055 + 19.1, 4) * 0.5 + 0.5;
  const micro = fbm2D(x * 0.022, z * 0.022, 3);

  let h = ridge * 68.0 + hills * 24.0 + micro * 3.5 - 24.0;

  // Central dramatic volcanic island inside the race loop
  const rCenter = Math.hypot(x - 10, z + 10);
  const centerIsland = (1.0 - smoothstep(45.0, 175.0, rCenter)) * (42.0 + ridge * 46.0);
  h = Math.max(h, centerIsland - 10.0);

  // Outer coastal mountain ring framing the bay (keeps horizon visually rich)
  const rWorld = Math.hypot(x, z);
  const outerRing = smoothstep(460.0, 700.0, rWorld) * (28.0 + ridge * 58.0);
  h += outerRing * 0.72;

  // Carve smooth navigable sea channel & sandy beaches along the race track
  const { dist, sample } = distanceToTrack(x, z);
  const halfCh = sample.width;
  // Inner deep channel: dist < halfCh => depth ~ -11m; transitions up onto shoreline beyond halfCh
  const channelMask = 1.0 - smoothstep(halfCh * 0.72, halfCh * 1.48, dist);
  const seabed = -12.0 + micro * 1.4;
  h = lerp(h, seabed, channelMask);

  // Also keep dramatic rocky pillars/headlands just outside key bends
  if (dist > halfCh * 1.35 && dist < halfCh * 2.5 && rWorld < 680.0) {
    const cliffBoost = Math.sin((dist - halfCh * 1.35) / (halfCh * 1.15) * Math.PI);
    const localNoise = clamp(fbm2D(x * 0.009 + 31.0, z * 0.009 - 17.0, 3) * 0.5 + 0.5, 0.0, 1.0);
    if (localNoise > 0.42) {
      h += cliffBoost * (localNoise - 0.42) * 52.0;
    }
  }

  // Smooth flat hilltop plateaus under Windmill, Mill Cabin, and Lighthouse so nothing sits on a steep slope
  const flattenPad = (px, pz, targetY, innerR, outerR) => {
    const d = Math.hypot(x - px, z - pz);
    if (d < outerR) {
      const t = 1.0 - smoothstep(innerR, outerR, d);
      h = lerp(h, targetY, t);
    }
  };
  flattenPad(MILL.x, MILL.z, MILL.plateauY, 13.0, 32.0);
  flattenPad(LANDMARKS.cabin.x, LANDMARKS.cabin.z, LANDMARKS.cabin.plateauY, 8.5, 22.0);
  flattenPad(LANDMARKS.lighthouse.x, LANDMARKS.lighthouse.z, LANDMARKS.lighthouse.plateauY, 8.0, 22.0);

  return h;
}

export function createTerrainWorld(gl) {
  const N = GRID_RES + 1;
  const size = WORLD_HALF_SIZE * 2;
  const step = size / GRID_RES;

  const heights = new Float32Array(N * N);
  for (let gz = 0; gz < N; gz++) {
    const wz = -WORLD_HALF_SIZE + gz * step;
    for (let gx = 0; gx < N; gx++) {
      const wx = -WORLD_HALF_SIZE + gx * step;
      heights[gz * N + gx] = evaluateTerrainHeight(wx, wz);
    }
  }

  // Vertex buffer: pos(3), normal(3), ao(1) => 7 floats per vertex
  const vertices = new Float32Array(N * N * 7);
  for (let gz = 0; gz < N; gz++) {
    const wz = -WORLD_HALF_SIZE + gz * step;
    const gzm = Math.max(0, gz - 1);
    const gzp = Math.min(GRID_RES, gz + 1);
    for (let gx = 0; gx < N; gx++) {
      const wx = -WORLD_HALF_SIZE + gx * step;
      const gxm = Math.max(0, gx - 1);
      const gxp = Math.min(GRID_RES, gx + 1);

      const hC = heights[gz * N + gx];
      const hL = heights[gz * N + gxm];
      const hR = heights[gz * N + gxp];
      const hD = heights[gzm * N + gx];
      const hU = heights[gzp * N + gx];

      const nx = hL - hR;
      const ny = 2.0 * step;
      const nz = hD - hU;
      const invL = 1.0 / Math.hypot(nx, ny, nz);

      // Simple local cavity AO from neighboring height difference
      const avgNeighbor = (hL + hR + hD + hU) * 0.25;
      const cavity = clamp(1.0 - Math.max(0, avgNeighbor - hC) * 0.08, 0.45, 1.0);

      const vIdx = (gz * N + gx) * 7;
      vertices[vIdx + 0] = wx;
      vertices[vIdx + 1] = hC;
      vertices[vIdx + 2] = wz;
      vertices[vIdx + 3] = nx * invL;
      vertices[vIdx + 4] = ny * invL;
      vertices[vIdx + 5] = nz * invL;
      vertices[vIdx + 6] = cavity;
    }
  }

  const indexCount = GRID_RES * GRID_RES * 6;
  const indices = new Uint32Array(indexCount);
  let ptr = 0;
  for (let gz = 0; gz < GRID_RES; gz++) {
    for (let gx = 0; gx < GRID_RES; gx++) {
      const i00 = gz * N + gx;
      const i10 = i00 + 1;
      const i01 = i00 + N;
      const i11 = i01 + 1;

      indices[ptr++] = i00;
      indices[ptr++] = i01;
      indices[ptr++] = i10;

      indices[ptr++] = i10;
      indices[ptr++] = i01;
      indices[ptr++] = i11;
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);

  const stride = 7 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 6 * 4);

  const ebo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

  gl.bindVertexArray(null);

  // Heightmap R16F texture for water depth absorption & shoreline foam
  const heightMapTex = createTexture2D(gl, N, N, {
    internalFormat: gl.R16F,
    format: gl.RED,
    type: gl.FLOAT,
    data: heights,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrap: gl.CLAMP_TO_EDGE,
  });

  // Fast bilinear CPU height lookup
  function getHeightAt(x, z) {
    const fx = ((x + WORLD_HALF_SIZE) / size) * GRID_RES;
    const fz = ((z + WORLD_HALF_SIZE) / size) * GRID_RES;
    if (fx < 0 || fx >= GRID_RES || fz < 0 || fz >= GRID_RES) return -25.0;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const tx = fx - ix;
    const tz = fz - iz;
    const h00 = heights[iz * N + ix];
    const h10 = heights[iz * N + ix + 1];
    const h01 = heights[(iz + 1) * N + ix];
    const h11 = heights[(iz + 1) * N + ix + 1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  function getNormalAt(x, z) {
    const e = 2.0;
    const hL = getHeightAt(x - e, z);
    const hR = getHeightAt(x + e, z);
    const hD = getHeightAt(x, z - e);
    const hU = getHeightAt(x, z + e);
    const nx = hL - hR;
    const ny = 2 * e;
    const nz = hD - hU;
    const inv = 1.0 / Math.hypot(nx, ny, nz);
    return [nx * inv, ny * inv, nz * inv];
  }

  return {
    vao,
    indexCount,
    heightMapTex,
    getHeightAt,
    getNormalAt,
    draw() {
      gl.bindVertexArray(vao);
      gl.drawElements(gl.TRIANGLES, indexCount, gl.UNSIGNED_INT, 0);
      gl.bindVertexArray(null);
    },
  };
}
