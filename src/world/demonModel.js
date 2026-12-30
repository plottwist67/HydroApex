// Демон финальной битвы: тело, крылья (машут отдельно) и украшения его катера
import { MeshBuilder } from './boatModel.js';

// материалы: 0 кожа, 1 раскалённый красный, 4 чёрная кость, 6 огненные глаза
function tube(mb, a, b, r0, r1, mat = 0, sides = 6) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...d) || 1;
  const n = d.map((c) => c / len);
  const up = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  let u = cross(n, up);
  const ul = Math.hypot(...u);
  u = u.map((c) => c / ul);
  const v = cross(n, u);
  const ring = (p, r, i) => {
    const t = (i / sides) * Math.PI * 2;
    return p.map((c, k) => c + (u[k] * Math.cos(t) + v[k] * Math.sin(t)) * r);
  };
  for (let i = 0; i < sides; i++) mb.addQuad(ring(a, r0, i), ring(a, r0, i + 1), ring(b, r1, i + 1), ring(b, r1, i), mat);
}

// цепочка звеньев, сужающаяся к концу: рога, хвост, пальцы
function chain(mb, pts, r0, r1, mat) {
  const n = pts.length - 1;
  for (let i = 0; i < n; i++) tube(mb, pts[i], pts[i + 1], r0 + (r1 - r0) * (i / n), r0 + (r1 - r0) * ((i + 1) / n), mat);
}

export const createDemonMesh = (gl) => buildDemon().build(gl);

export function buildDemon() {
  const mb = new MeshBuilder();
  tube(mb, [0, 2.0, -0.2], [0, 3.1, -0.1], 0.75, 0.6, 0, 8);     // таз
  tube(mb, [0, 3.1, -0.1], [0, 4.9, 0.45], 0.6, 1.35, 0, 8);     // грудь
  tube(mb, [0, 4.9, 0.45], [0, 5.5, 0.55], 1.35, 0.4, 0, 8);     // плечи
  for (let i = 0; i < 3; i++) {                                  // раскалённые трещины на груди
    const y = 3.6 + i * 0.45;
    for (const s of [-1, 1]) tube(mb, [0, y, 0.75 + i * 0.22], [s * (0.55 + i * 0.18), y + 0.25, 0.65 + i * 0.2], 0.09, 0.02, 1, 4);
  }
  tube(mb, [0, 5.4, 0.6], [0, 6.0, 0.9], 0.4, 0.62);             // шея и череп
  tube(mb, [0, 6.0, 0.9], [0, 6.75, 0.85], 0.62, 0.4);
  tube(mb, [0, 6.2, 1.2], [0, 5.75, 1.85], 0.42, 0.2, 0, 5);     // морда
  for (const s of [-1, 1]) {
    mb.addBox(s * 0.27, 6.38, 1.46, 0.25, 0.13, 0.14, 6);        // глаза
    tube(mb, [s * 0.14, 5.75, 1.82], [s * 0.16, 5.38, 1.86], 0.07, 0.0, 4, 4); // клыки
    chain(mb, [[s * 0.4, 6.6, 0.85], [s * 1.25, 7.15, 0.65], [s * 1.75, 7.95, 0.75], [s * 1.6, 8.8, 1.25], [s * 1.15, 9.25, 1.8]], 0.34, 0.01, 4);
    // руки вытянуты вперёд, к штурвалу
    tube(mb, [s * 1.15, 5.0, 0.45], [s * 1.95, 3.95, 0.55], 0.45, 0.28);
    tube(mb, [s * 1.95, 3.95, 0.55], [s * 0.95, 3.25, 2.1], 0.33, 0.2);
    for (let k = -1; k <= 1; k++) chain(mb, [[s * 0.95, 3.25, 2.1], [s * 0.85 + k * 0.22, 3.05, 2.5], [s * 0.82 + k * 0.28, 2.65, 2.55]], 0.11, 0.0, 4);
    chain(mb, [[s * 1.25, 5.25, 0.35], [s * 1.95, 5.95, 0.05], [s * 2.1, 6.6, -0.1]], 0.22, 0.0, 4); // наплечные шипы
    // ноги с обратным коленом
    tube(mb, [s * 0.5, 2.3, -0.2], [s * 1.0, 1.25, 0.75], 0.48, 0.3);
    tube(mb, [s * 1.0, 1.25, 0.75], [s * 0.95, 0.45, -0.25], 0.3, 0.18);
    tube(mb, [s * 0.95, 0.45, -0.25], [s * 0.95, -0.1, 0.35], 0.18, 0.28, 4);
  }
  tube(mb, [-1.0, 3.2, 2.15], [1.0, 3.2, 2.15], 0.11, 0.11, 4);  // штурвал-кость
  for (let i = 0; i < 4; i++) {                                  // гребень на спине
    const y = 3.2 + i * 0.6;
    tube(mb, [0, y, -0.5 - i * 0.02], [0, y + 0.55, -1.35 - i * 0.05], 0.2, 0.0, 1, 4);
  }
  chain(mb, [[0, 2.2, -0.6], [0, 1.2, -1.7], [0.35, 1.0, -2.8], [0.9, 1.6, -3.6], [1.0, 2.7, -3.8]], 0.3, 0.09, 0);
  tube(mb, [1.0, 2.7, -3.8], [1.0, 3.05, -3.8], 0.08, 0.4, 1, 4); // наконечник хвоста
  tube(mb, [1.0, 3.05, -3.8], [1.0, 3.75, -3.85], 0.4, 0.0, 1, 4);
  return mb;
}

// одно крыло от плеча; side = 1 или -1
export function createWingMesh(gl, side) {
  const mb = new MeshBuilder();
  const P = (x, y, z) => [x * side, y, z];
  const root = P(0, 0, 0), elbow = P(2.1, 1.9, -0.5), tip = P(5.4, 2.3, -1.1);
  const fingers = [tip, P(4.9, 0.1, -1.3), P(3.5, -0.8, -1.1), P(1.9, -1.2, -0.7), P(0.2, -1.6, -0.3)];
  tube(mb, root, elbow, 0.28, 0.2, 4);
  tube(mb, elbow, tip, 0.2, 0.03, 4);
  for (const f of fingers.slice(1, 4)) tube(mb, elbow, f, 0.13, 0.02, 4, 4);
  for (let i = 0; i < fingers.length - 1; i++) {
    const a = fingers[i], b = fingers[i + 1];
    const dip = [(a[0] + b[0]) / 2 * 0.86 + elbow[0] * 0.14, (a[1] + b[1]) / 2 * 0.7 + elbow[1] * 0.3, (a[2] + b[2]) / 2];
    mb.addTri(elbow, a, dip, 0); // перепонка с фестонами
    mb.addTri(elbow, dip, b, 0);
  }
  mb.addTri(root, elbow, fingers[4], 0);
  chain(mb, [elbow, P(2.0, 2.7, -0.4), P(2.25, 3.2, -0.2)], 0.14, 0.0, 1);
  return mb.build(gl);
}

// рога на носу, шипы по бортам и жаровни на корме, в координатах катера (нос в +Z)
export function createDemonBoatMesh(gl) {
  const mb = new MeshBuilder();
  for (const s of [-1, 1]) {
    chain(mb, [[s * 0.25, 0.35, 3.6], [s * 0.9, 0.75, 4.4], [s * 1.25, 1.5, 4.9], [s * 0.95, 2.3, 5.1]], 0.24, 0.0, 4);
    for (let i = 0; i < 5; i++) {
      const z = 1.9 - i * 1.15;
      tube(mb, [s * 0.95, 0.25, z], [s * 1.75, 0.8, z - 0.45], 0.17, 0.0, i % 2 ? 1 : 4, 4);
    }
    tube(mb, [s * 0.75, 0.3, -3.5], [s * 0.85, 1.3, -3.6], 0.12, 0.3, 4);
    tube(mb, [s * 0.85, 1.3, -3.6], [s * 0.85, 2.0, -3.75], 0.25, 0.0, 6, 5);
  }
  mb.addBox(0, 0.75, 3.55, 0.6, 0.55, 0.55, 2);             // череп на носу
  for (const s of [-1, 1]) mb.addBox(s * 0.16, 0.83, 3.86, 0.17, 0.17, 0.08, 6);
  return mb.build(gl);
}
