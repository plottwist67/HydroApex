// Closed Catmull-Rom Race Circuit Spline around the Procedural Archipelago

export const TRACK_WAYPOINTS = [
  { x:    0, z: -340, width: 64 }, // Start/Finish Straight
  { x:  195, z: -320, width: 62 },
  { x:  355, z: -210, width: 58 }, // Sweep past eastern lighthouse cliffs
  { x:  405, z:  -20, width: 54 }, // Rocky narrows
  { x:  340, z:  185, width: 60 },
  { x:  185, z:  325, width: 64 }, // Southern lagoon bay
  { x:  -10, z:  285, width: 56 }, // Chicane around central volcanic island
  { x: -175, z:  345, width: 60 },
  { x: -345, z:  235, width: 58 }, // Western canyon channel
  { x: -395, z:   35, width: 54 },
  { x: -325, z: -175, width: 60 },
  { x: -180, z: -315, width: 64 }, // Final bend back to Start/Finish
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

// Pre-sample dense polyline along the closed track for fast distance-to-track queries
export const TRACK_SAMPLES = [];
const SAMPLES_PER_SEG = 24;
const N = TRACK_WAYPOINTS.length;

for (let i = 0; i < N; i++) {
  const p0 = TRACK_WAYPOINTS[(i - 1 + N) % N];
  const p1 = TRACK_WAYPOINTS[i];
  const p2 = TRACK_WAYPOINTS[(i + 1) % N];
  const p3 = TRACK_WAYPOINTS[(i + 2) % N];
  for (let s = 0; s < SAMPLES_PER_SEG; s++) {
    const t = s / SAMPLES_PER_SEG;
    TRACK_SAMPLES.push({
      x: catmullRom(p0.x, p1.x, p2.x, p3.x, t),
      z: catmullRom(p0.z, p1.z, p2.z, p3.z, t),
      width: catmullRom(p0.width, p1.width, p2.width, p3.width, t),
    });
  }
}

// Precompute tangents and cumulative arc-length
export let TOTAL_TRACK_LENGTH = 0;
for (let i = 0; i < TRACK_SAMPLES.length; i++) {
  const a = TRACK_SAMPLES[i];
  const b = TRACK_SAMPLES[(i + 1) % TRACK_SAMPLES.length];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const segLen = Math.hypot(dx, dz);
  a.tx = dx / segLen;
  a.tz = dz / segLen;
  a.s = TOTAL_TRACK_LENGTH;
  TOTAL_TRACK_LENGTH += segLen;
}

export function distanceToTrack(x, z) {
  let minD2 = Infinity;
  let bestIdx = 0;
  for (let i = 0; i < TRACK_SAMPLES.length; i++) {
    const p = TRACK_SAMPLES[i];
    const dx = x - p.x;
    const dz = z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < minD2) {
      minD2 = d2;
      bestIdx = i;
    }
  }
  return {
    dist: Math.sqrt(minD2),
    sample: TRACK_SAMPLES[bestIdx],
    index: bestIdx,
  };
}
