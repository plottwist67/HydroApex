// User's FBX Speedboat Mesh & Checkpoint Buoy/Gate Mesh Builders
import { FBX_BOAT_VERT_COUNT, FBX_BOAT_POSITIONS, FBX_BOAT_NORMALS, FBX_BOAT_MATS } from './boatFbxData.js';

export class MeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.matIds = [];
  }

  addTri(a, b, c, matId) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-7) {
      nx /= len; ny /= len; nz /= len;
    } else {
      nx = 0; ny = 1; nz = 0;
    }
    this.positions.push(...a, ...b, ...c);
    this.normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.matIds.push(matId, matId, matId);
  }

  addQuad(a, b, c, d, matId) {
    // Expects CCW order a->b->c->d
    this.addTri(a, b, c, matId);
    this.addTri(a, c, d, matId);
  }

  addBox(cx, cy, cz, sx, sy, sz, matId, tiltX = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const ct = Math.cos(tiltX), st = Math.sin(tiltX);
    const xf = (x, y, z) => [
      cx + x,
      cy + y * ct - z * st,
      cz + y * st + z * ct,
    ];
    const p000 = xf(-hx, -hy, -hz);
    const p100 = xf( hx, -hy, -hz);
    const p110 = xf( hx,  hy, -hz);
    const p010 = xf(-hx,  hy, -hz);
    const p001 = xf(-hx, -hy,  hz);
    const p101 = xf( hx, -hy,  hz);
    const p111 = xf( hx,  hy,  hz);
    const p011 = xf(-hx,  hy,  hz);

    this.addQuad(p001, p101, p111, p011, matId); // +Z
    this.addQuad(p100, p000, p010, p110, matId); // -Z
    this.addQuad(p101, p100, p110, p111, matId); // +X
    this.addQuad(p000, p001, p011, p010, matId); // -X
    this.addQuad(p011, p111, p110, p010, matId); // +Y
    this.addQuad(p000, p100, p101, p001, matId); // -Y
  }

  addCylinder(cx, cy, cz, rTop, rBot, height, segs, matId, axis = 'y') {
    const h2 = height * 0.5;
    const pt = (r, y, ang) => {
      const ca = Math.cos(ang) * r;
      const sa = Math.sin(ang) * r;
      if (axis === 'y') return [cx + ca, cy + y, cz + sa];
      if (axis === 'z') return [cx + ca, cy + sa, cz + y];
      return [cx + y, cy + ca, cz + sa];
    };
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const b0 = pt(rBot, -h2, a0);
      const b1 = pt(rBot, -h2, a1);
      const t0 = pt(rTop, h2, a0);
      const t1 = pt(rTop, h2, a1);
      this.addQuad(b0, t0, t1, b1, matId);
      if (rTop > 1e-4) this.addTri([cx + (axis==='x'?h2:0), cy + (axis==='y'?h2:0), cz + (axis==='z'?h2:0)], t1, t0, matId);
      if (rBot > 1e-4) this.addTri([cx - (axis==='x'?h2:0), cy - (axis==='y'?h2:0), cz - (axis==='z'?h2:0)], b0, b1, matId);
    }
  }

  build(gl) {
    const vertCount = this.positions.length / 3;
    const data = new Float32Array(vertCount * 7);
    for (let i = 0; i < vertCount; i++) {
      data[i * 7 + 0] = this.positions[i * 3 + 0];
      data[i * 7 + 1] = this.positions[i * 3 + 1];
      data[i * 7 + 2] = this.positions[i * 3 + 2];
      data[i * 7 + 3] = this.normals[i * 3 + 0];
      data[i * 7 + 4] = this.normals[i * 3 + 1];
      data[i * 7 + 5] = this.normals[i * 3 + 2];
      data[i * 7 + 6] = this.matIds[i];
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    const stride = 7 * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 6 * 4);

    gl.bindVertexArray(null);
    return {
      vao,
      vertCount,
      draw() {
        gl.bindVertexArray(vao);
        gl.drawArrays(gl.TRIANGLES, 0, vertCount);
        gl.bindVertexArray(null);
      },
    };
  }
}

// Forward direction of boat is +Z (bow at +Z, stern at -Z), built from assets/boat.fbx
export function createSpeedboatMesh(gl) {
  const vertCount = FBX_BOAT_VERT_COUNT;
  const data = new Float32Array(vertCount * 7);
  for (let i = 0; i < vertCount; i++) {
    data[i * 7 + 0] = FBX_BOAT_POSITIONS[i * 3 + 0];
    data[i * 7 + 1] = FBX_BOAT_POSITIONS[i * 3 + 1];
    data[i * 7 + 2] = FBX_BOAT_POSITIONS[i * 3 + 2];
    data[i * 7 + 3] = FBX_BOAT_NORMALS[i * 3 + 0];
    data[i * 7 + 4] = FBX_BOAT_NORMALS[i * 3 + 1];
    data[i * 7 + 5] = FBX_BOAT_NORMALS[i * 3 + 2];
    data[i * 7 + 6] = FBX_BOAT_MATS[i];
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

  const stride = 7 * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 6 * 4);

  gl.bindVertexArray(null);
  return {
    vao,
    vertCount,
    draw() {
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, vertCount);
      gl.bindVertexArray(null);
    },
  };
}

// Floating Race Buoy Gate Mesh (paired pylon buoys)
export function createBuoyMesh(gl) {
  const mb = new MeshBuilder();
  // Floating base ring
  mb.addCylinder(0, 0.2, 0, 1.45, 1.65, 0.7, 16, 4);
  // High-visibility painted tower
  mb.addCylinder(0, 2.3, 0, 0.55, 0.85, 3.6, 14, 0);
  // Reflective stripe
  mb.addCylinder(0, 2.8, 0, 0.66, 0.72, 0.8, 14, 1);
  // Glowing beacon cap on top
  mb.addCylinder(0, 4.45, 0, 0.58, 0.58, 0.75, 14, 5);
  return mb.build(gl);
}

// Баллон нитро с вентилем и молнией сверху
export function createNitroMesh(gl) {
  const mb = new MeshBuilder();
  mb.addCylinder(0, 0, 0, 0.75, 0.75, 1.8, 10, 1);       // баллон
  mb.addCylinder(0, 1.1, 0, 0.3, 0.75, 0.4, 10, 1);      // плечики
  mb.addCylinder(0, -1.0, 0, 0.75, 0.55, 0.2, 10, 4);    // дно
  mb.addCylinder(0, 0.2, 0, 0.79, 0.79, 0.45, 10, 5);    // жёлтая полоса
  mb.addCylinder(0, 1.5, 0, 0.18, 0.18, 0.4, 8, 2);      // горлышко
  mb.addBox(0, 1.75, 0, 0.8, 0.16, 0.16, 2);             // вентиль
  const bolt = [[0.1, 1], [-0.6, -0.1], [-0.05, -0.1], [-0.25, -1], [0.6, 0.2], [0.05, 0.2]];
  const at = (i, z) => [bolt[i][0], bolt[i][1] + 3.0, z];
  for (const [a, b, c] of [[0, 1, 2], [0, 2, 5], [2, 3, 4], [2, 4, 5]]) {
    mb.addTri(at(a, 0.18), at(b, 0.18), at(c, 0.18), 5);
    mb.addTri(at(c, -0.18), at(b, -0.18), at(a, -0.18), 5);
  }
  for (let i = 0; i < 6; i++) {
    const j = (i + 1) % 6;
    mb.addQuad(at(i, 0.18), at(i, -0.18), at(j, -0.18), at(j, 0.18), 5);
  }
  return mb.build(gl);
}

export function createModelMesh(gl, data) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  [[3, 0], [3, 12], [1, 24]].forEach(([size, offset], i) => {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, size, gl.FLOAT, false, 28, offset);
  });
  gl.bindVertexArray(null);
  return { draw() { gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, data.length / 7); gl.bindVertexArray(null); } };
}

// Утопленник: худое тело, длинные руки, свёрнутая набок голова
export function createMonsterMesh(gl) {
  const mb = new MeshBuilder();
  const limb = (a, b, r0, r1, mat = 0) => {
    const ring = (p, r) => [0, 1, 2, 3, 4, 5].map((i) => [p[0] + Math.cos(i * 1.047) * r, p[1], p[2] + Math.sin(i * 1.047) * r]);
    const A = ring(a, r0), B = ring(b, r1);
    for (let i = 0; i < 6; i++) mb.addQuad(A[i], B[i], B[(i + 1) % 6], A[(i + 1) % 6], mat);
  };
  limb([0, -1, 0], [0, 2.6, -0.2], 0.55, 0.45);
  limb([0, 2.6, -0.2], [0, 5.2, 0.3], 0.45, 1.0);
  limb([0, 5.2, 0.3], [0.1, 6.0, 0.6], 1.0, 0.25);
  limb([0.1, 6.0, 0.6], [0.6, 6.7, 0.9], 0.25, 0.75);
  limb([0.6, 6.7, 0.9], [0.9, 7.9, 0.8], 0.75, 0.2);
  for (const s of [-1, 1]) {
    limb([s * 0.9, 5.3, 0.3], [s * 2.0, 3.0, 0.5], 0.28, 0.17);
    limb([s * 2.0, 3.0, 0.5], [s * 1.7, 0.2, 1.6], 0.17, 0.11);
    for (let k = -1; k <= 1; k++) limb([s * 1.7, 0.2, 1.6], [s * 1.7 + k * 0.45, -1.0, 2.1], 0.09, 0.01, 1);
    mb.addBox(0.65 + s * 0.3, 7.05, 1.62, 0.3, 0.2, 0.1, 4);
    mb.addBox(0.65 + s * 0.3, 7.05, 1.7, 0.09, 0.09, 0.05, 6);
  }
  mb.addBox(0.6, 6.45, 1.55, 0.45, 0.7, 0.15, 4);
  return mb.build(gl);
}
