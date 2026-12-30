// Modular Procedural Environment Landmarks & Props (easily replaceable with custom FBX meshes later)
import { MeshBuilder } from './boatModel.js';
import { hash2 } from '../math.js';
import { distanceToTrack } from '../game/trackData.js';
import { WORLD_HALF_SIZE } from './terrain.js';
import { MILL, LANDMARKS } from './mill.js';

// Each prop uses the same 7-float vertex layout (pos[3], normal[3], matId[1]) as boatModel.js,
// so any mesh here can later be swapped directly with createModelMesh(gl, YOUR_FBX_ARRAY).

function createLighthouseMesh(gl) {
  const mb = new MeshBuilder();
  // Stone base plinth
  mb.addCylinder(0, 1.0, 0, 4.6, 5.2, 2.4, 10, 4);
  // Tapered tower alternating white (0) and crimson stripe (1) tiers
  mb.addCylinder(0, 5.2, 0, 3.2, 3.9, 6.2, 12, 0);
  mb.addCylinder(0, 10.8, 0, 2.6, 3.2, 5.2, 12, 1);
  mb.addCylinder(0, 15.8, 0, 2.1, 2.6, 5.0, 12, 0);
  // Balcony gallery & dark iron ring
  mb.addCylinder(0, 18.6, 0, 2.9, 2.4, 0.7, 12, 4);
  mb.addCylinder(0, 19.3, 0, 2.85, 2.85, 0.4, 12, 2);
  // Glowing lantern room (matId 5 = emissive beacon)
  mb.addCylinder(0, 20.6, 0, 1.65, 1.65, 2.4, 10, 5);
  // Conical roof cap + spire
  mb.addCylinder(0, 22.7, 0, 0.05, 2.1, 2.0, 10, 1);
  mb.addCylinder(0, 24.3, 0, 0.05, 0.14, 1.6, 6, 2);
  return mb.build(gl);
}

function createCabinMesh(gl) {
  const mb = new MeshBuilder();
  // Stone foundation
  mb.addBox(0, 0.4, 0, 6.8, 1.2, 5.4, 4);
  // Timber/plaster walls (matId 0)
  mb.addBox(0, 2.5, 0, 6.2, 3.2, 4.8, 0);
  // Pitched roof (two angled slabs in matId 1)
  mb.addBox(-1.75, 4.85, 0, 3.9, 0.35, 5.6, 1, 0);
  // Tilt roof slopes manually with gable triangles + angled planes
  const w = 3.55, d = 2.85, eaveY = 4.05, ridgeY = 6.25;
  mb.addQuad([-w, eaveY, d], [0, ridgeY, d], [0, ridgeY, -d], [-w, eaveY, -d], 1);
  mb.addQuad([0, ridgeY, d], [w, eaveY, d], [w, eaveY, -d], [0, ridgeY, -d], 1);
  // Gable walls
  mb.addTri([-3.1, eaveY, 2.4], [3.1, eaveY, 2.4], [0, ridgeY, 2.4], 0);
  mb.addTri([3.1, eaveY, -2.4], [-3.1, eaveY, -2.4], [0, ridgeY, -2.4], 0);
  // Stone chimney
  mb.addBox(1.6, 5.7, -1.1, 0.9, 2.2, 0.9, 4);
  // Warm lit windows & door
  mb.addBox(0, 2.1, 2.42, 1.1, 2.1, 0.14, 4);
  mb.addBox(-1.85, 2.6, 2.42, 1.1, 1.0, 0.14, 5);
  mb.addBox(1.85, 2.6, 2.42, 1.1, 1.0, 0.14, 5);
  mb.addBox(3.12, 2.6, 0.0, 0.14, 1.0, 1.2, 5);
  return mb.build(gl);
}

function createPierMesh(gl) {
  const mb = new MeshBuilder();
  // Long wooden dock extending along +Z from shoreline into the water
  // Main plank deck (y = 1.65)
  mb.addBox(0, 1.65, 6.0, 3.6, 0.28, 18.0, 0);
  // Cross-stringer beams
  for (let z = -2; z <= 14; z += 3.2) {
    mb.addBox(0, 1.35, z, 3.8, 0.28, 0.35, 4);
    // Twin pilings into the seabed
    mb.addCylinder(-1.55, 0.2, z, 0.22, 0.25, 4.2, 8, 4);
    mb.addCylinder( 1.55, 0.2, z, 0.22, 0.25, 4.2, 8, 4);
  }
  // Mooring bollards & lantern post at pier end
  mb.addCylinder(-1.4, 2.05, 14.2, 0.18, 0.22, 0.7, 8, 2);
  mb.addCylinder( 1.4, 2.05, 14.2, 0.18, 0.22, 0.7, 8, 2);
  mb.addCylinder( 1.45, 3.1, 13.6, 0.09, 0.12, 2.8, 8, 4);
  mb.addBox(1.45, 4.6, 13.6, 0.42, 0.48, 0.42, 5);
  return mb.build(gl);
}

function createMillYardPropsMesh(gl) {
  const mb = new MeshBuilder();
  // Wooden barrels + crates + rustic fence segments placed around the windmill courtyard
  for (const [bx, bz] of [[5.8, 5.2], [7.1, 4.4], [-4.8, 5.6]]) {
    mb.addCylinder(bx, 0.65, bz, 0.52, 0.46, 1.3, 10, 0);
    mb.addCylinder(bx, 0.95, bz, 0.55, 0.55, 0.12, 10, 2);
    mb.addCylinder(bx, 0.35, bz, 0.54, 0.54, 0.12, 10, 2);
  }
  mb.addBox(-6.2, 0.55, 4.5, 1.15, 1.1, 1.15, 1);
  mb.addBox(-5.8, 1.5, 4.6, 0.8, 0.8, 0.8, 0, 0.35);
  // Perimeter fence posts + rails facing the cliff edge
  for (let i = -3; i <= 3; i++) {
    const fx = i * 3.0;
    const fz = -7.6;
    mb.addBox(fx, 0.65, fz, 0.24, 1.35, 0.24, 4);
    if (i < 3) {
      mb.addBox(fx + 1.5, 0.95, fz, 3.0, 0.14, 0.12, 0);
      mb.addBox(fx + 1.5, 0.45, fz, 3.0, 0.14, 0.12, 0);
    }
  }
  return mb.build(gl);
}

// Exact Basis mesh & "Form" BlendShape deltas extracted from assets/Stone.fbx
const STONE_FBX_BASIS = [
  [ 0.0,    -1.0,    -0.0],
  [ 0.7236, -0.4472,  0.5257],
  [-0.2764, -0.4472,  0.8506],
  [-0.8944, -0.4472, -0.0],
  [-0.2764, -0.4472, -0.8506],
  [ 0.7236, -0.4472, -0.5257],
  [ 0.2764,  0.4472,  0.8506],
  [-0.7236,  0.4472,  0.5257],
  [-0.7236,  0.4472, -0.5257],
  [ 0.2764,  0.4472, -0.8506],
  [ 0.8944,  0.4472, -0.0],
  [ 0.0,     1.0,    -0.0],
];

const STONE_FBX_FORM_DELTAS = [
  [-0.0126,  0.3832,  0.0545],
  [ 0.7860,  0.2017, -0.0346],
  [ 0.1079,  0.1947,  0.3357],
  [-0.8404,  0.0034,  0.4636],
  [-0.0542,  0.0016, -0.2230],
  [ 0.5329,  0.0243,  0.1245],
  [ 0.6082,  0.2328, -0.3905],
  [-0.6820,  0.6776,  0.0085],
  [-0.6461, -0.3469,  0.0597],
  [ 0.2017, -0.0442,  0.1861],
  [ 0.5361,  0.1860,  0.0065],
  [-0.3199,  0.0691,  0.2036],
];

const STONE_FBX_TRIS = [
  [0, 1, 2], [1, 0, 5], [0, 2, 3], [0, 3, 4], [0, 4, 5],
  [1, 5, 10], [2, 1, 6], [3, 2, 7], [4, 3, 8], [5, 4, 9],
  [1, 10, 6], [2, 6, 7], [3, 7, 8], [4, 8, 9], [5, 9, 10],
  [6, 10, 11], [7, 6, 11], [8, 7, 11], [9, 8, 11], [10, 9, 11],
];

// Generates vertex data (pos[3], normal[3], matId[1]) for a Stone.fbx morphed by Form in [0..1]
function createStoneVerts(form = 0) {
  const f = Math.max(0, Math.min(1, form));
  const verts = STONE_FBX_BASIS.map((b, i) => {
    const d = STONE_FBX_FORM_DELTAS[i];
    return [b[0] + d[0] * f, b[1] + d[1] * f + 0.55, b[2] + d[2] * f];
  });
  return { verts, tris: STONE_FBX_TRIS };
}

function createSeagullMesh(gl) {
  const mb = new MeshBuilder();
  // Sleek V-wing silhouette
  mb.addBox(0, 0, 0, 0.22, 0.18, 0.85, 0);
  mb.addTri([0, 0.05, 0.35], [-1.35, 0.35, -0.15], [0, 0.05, -0.25], 0);
  mb.addTri([0, 0.05, -0.25], [1.35, 0.35, -0.15], [0, 0.05, 0.35], 0);
  return mb.build(gl);
}

export function createEnvProps(gl, terrain) {
  const lighthouse = createLighthouseMesh(gl);
  const cabin = createCabinMesh(gl);
  const pier = createPierMesh(gl);
  const millYard = createMillYardPropsMesh(gl);
  // 8 Stone.fbx Shape Key templates (Form = 0.0 .. 1.0)
  const stoneForms = [0.0, 0.14, 0.28, 0.42, 0.57, 0.71, 0.86, 1.0].map((form) => createStoneVerts(form));
  const seagull = createSeagullMesh(gl);

  // Build 3 static color-toned rock batches (beach sandstone, coastal granite, dark basalt)
  // so 1,200+ sculpted stones render in just 3 draw calls total!
  const batchBuilders = [new MeshBuilder(), new MeshBuilder(), new MeshBuilder()];
  const batchColors = [
    [0.44, 0.40, 0.34], // Warm coastal sandstone near waterline
    [0.34, 0.33, 0.31], // Classic grey granite
    [0.24, 0.24, 0.26], // Dark basalt on higher cliffs
  ];

  const step = 18;
  let rockCount = 0;
  for (let gz = -WORLD_HALF_SIZE + 60; gz <= WORLD_HALF_SIZE - 60; gz += step) {
    for (let gx = -WORLD_HALF_SIZE + 60; gx <= WORLD_HALF_SIZE - 60; gx += step) {
      const ix = Math.round(gx / step);
      const iz = Math.round(gz / step);
      const rDensity = hash2(ix * 23 + 9, iz * 41 + 17);
      if (rDensity > 0.42) continue;

      const cx = gx + (hash2(ix + 701, iz) - 0.5) * step * 0.85;
      const cz = gz + (hash2(ix, iz + 809) - 0.5) * step * 0.85;
      const { dist, sample } = distanceToTrack(cx, cz);
      if (dist < sample.width * 1.24) continue; // never block race channel

      const ch = terrain.getHeightAt(cx, cz);
      if (ch < -1.0 || ch > 26.0) continue;
      if (Math.hypot(cx - MILL.x, cz - MILL.z) < 20) continue;
      if (Math.hypot(cx - LANDMARKS.cabin.x, cz - LANDMARKS.cabin.z) < 12) continue;
      if (Math.hypot(cx - LANDMARKS.lighthouse.x, cz - LANDMARKS.lighthouse.z) < 12) continue;
      if (Math.hypot(cx - LANDMARKS.pier.x, cz - LANDMARKS.pier.z) < 16) continue;

      const clusterCount = rDensity < 0.14 ? 3 : rDensity < 0.28 ? 2 : 1;
      for (let k = 0; k < clusterCount; k++) {
        const ang = hash2(ix * 7 + k, iz * 13 + k) * Math.PI * 2;
        const rad = k === 0 ? 0 : (1.0 + hash2(ix + k * 19, iz + k * 31) * 2.1);
        const rx = cx + Math.cos(ang) * rad;
        const rz = cz + Math.sin(ang) * rad;
        const h = terrain.getHeightAt(rx, rz);
        if (h < -1.1 || h > 28.0) continue;

        const scale = k === 0
          ? 0.52 + hash2(ix + 53, iz + 67) * 0.88  // main stone: 0.52 .. 1.40
          : 0.28 + hash2(ix + 59 + k, iz + 73 + k) * 0.48; // pebbles: 0.28 .. 0.76
        const yaw = hash2(ix + 13 + k * 5, iz + 29 + k * 7) * Math.PI * 2;
        const pitch = (hash2(ix + 41 + k, iz + 43) - 0.5) * 0.35;
        const roll = (hash2(ix + 47 + k, iz + 51) - 0.5) * 0.35;
        const formIdx = Math.floor(hash2(ix + 97 + k * 11, iz + 113 + k * 17) * stoneForms.length) % stoneForms.length;
        const batchIdx = h < 1.8 ? 0 : h < 8.5 ? 1 : 2;

        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        const xf = ([vx, vy, vz]) => {
          const x1 = vx * cr - vy * sr;
          const y1 = vx * sr + vy * cr;
          const y2 = y1 * cp - vz * sp;
          const z2 = y1 * sp + vz * cp;
          return [
            rx + (x1 * cy + z2 * sy) * scale,
            h - 0.16 * scale + y2 * scale,
            rz + (-x1 * sy + z2 * cy) * scale,
          ];
        };

        const { verts, tris } = stoneForms[formIdx];
        const xformed = verts.map(xf);
        const mb = batchBuilders[batchIdx];
        for (const [a, b, c] of tris) {
          mb.addTri(xformed[a], xformed[b], xformed[c], 0);
        }
        rockCount++;
      }
    }
  }

  const rockBatches = batchBuilders.map((mb, i) => ({
    color: batchColors[i],
    mesh: mb.build(gl),
  }));

  // Circling seabirds over the central island & harbor
  const birds = [];
  for (let i = 0; i < 14; i++) {
    birds.push({
      cx: (i < 7 ? MILL.x : 15) + (hash2(i, 3) - 0.5) * 90,
      cz: (i < 7 ? MILL.z : -30) + (hash2(i, 7) - 0.5) * 90,
      y: 64 + hash2(i, 11) * 26,
      radius: 26 + hash2(i, 19) * 38,
      speed: (0.28 + hash2(i, 23) * 0.22) * (i % 2 === 0 ? 1 : -1),
      phase: hash2(i, 31) * Math.PI * 2,
      scale: 0.75 + hash2(i, 37) * 0.45,
    });
  }

  return {
    lighthouse,
    cabin,
    pier,
    millYard,
    rockBatches,
    rockCount,
    seagull,
    birds,
  };
}
