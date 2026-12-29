// Shared Gerstner Wave Spectrum (identical on CPU physics and GPU WebGL2 shaders)

const RAW_WAVES = [
  // { dirX, dirZ, steepness, wavelength, speedScale }
  { dx: 0.88, dz: 0.47, steepness: 0.14, wavelength: 42.0, speedScale: 1.0 },
  { dx: 0.45, dz: 0.89, steepness: 0.12, wavelength: 26.0, speedScale: 1.05 },
  { dx: -0.62, dz: 0.78, steepness: 0.11, wavelength: 17.5, speedScale: 1.1 },
  { dx: 0.94, dz: -0.34, steepness: 0.09, wavelength: 11.5, speedScale: 1.15 },
  { dx: -0.30, dz: -0.95, steepness: 0.08, wavelength: 7.4, speedScale: 1.2 },
  { dx: 0.72, dz: 0.69, steepness: 0.07, wavelength: 4.5, speedScale: 1.25 },
];

export const GERSTNER_WAVES = RAW_WAVES.map((w) => {
  const len = Math.hypot(w.dx, w.dz);
  const dx = w.dx / len;
  const dz = w.dz / len;
  const k = (2.0 * Math.PI) / w.wavelength;
  const speed = Math.sqrt(9.81 / k) * w.speedScale;
  const amp = w.steepness / k;
  return { dx, dz, steepness: w.steepness, wavelength: w.wavelength, k, speed, amp };
});

// Upload waves as vec4[6]: (dx, dz, steepness, wavelength)
export function getWaveUniformArray() {
  const arr = new Float32Array(GERSTNER_WAVES.length * 4);
  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    arr[i * 4 + 0] = w.dx;
    arr[i * 4 + 1] = w.dz;
    arr[i * 4 + 2] = w.steepness;
    arr[i * 4 + 3] = w.wavelength;
  }
  return arr;
}

/**
 * Evaluate exact Gerstner wave displacement & surface normal at world (x, z) and time t.
 * Uses 2 Newton-like horizontal correction steps so (x, z) maps accurately to displaced surface height.
 */
export function evalGerstner(x, z, time, out = { height: 0, nx: 0, ny: 1, nz: 0, crest: 0 }) {
  // Approximate pre-displacement horizontal coordinate to compensate lateral Gerstner shift
  let px = x;
  let pz = z;
  for (let iter = 0; iter < 2; iter++) {
    let dispX = 0;
    let dispZ = 0;
    for (let i = 0; i < GERSTNER_WAVES.length; i++) {
      const w = GERSTNER_WAVES[i];
      const phase = w.k * (w.dx * px + w.dz * pz - w.speed * time);
      const c = Math.cos(phase);
      dispX += w.dx * (w.amp * c);
      dispZ += w.dz * (w.amp * c);
    }
    px = x - dispX;
    pz = z - dispZ;
  }

  let height = 0;
  let tx = 1, ty = 0, tz = 0;
  let bx = 0, by = 0, bz = 1;
  let crest = 0;

  for (let i = 0; i < GERSTNER_WAVES.length; i++) {
    const w = GERSTNER_WAVES[i];
    const phase = w.k * (w.dx * px + w.dz * pz - w.speed * time);
    const c = Math.cos(phase);
    const s = Math.sin(phase);
    const wa = w.k * w.amp; // == w.steepness

    height += w.amp * s;
    crest += Math.max(0, s) * w.steepness;

    tx -= w.dx * w.dx * wa * s;
    ty += w.dx * wa * c;
    tz -= w.dx * w.dz * wa * s;

    bx -= w.dx * w.dz * wa * s;
    by += w.dz * wa * c;
    bz -= w.dz * w.dz * wa * s;
  }

  // Normal = cross(binormal, tangent)
  let nx = by * tz - bz * ty;
  let ny = bz * tx - bx * tz;
  let nz = bx * ty - by * tx;
  const inv = 1.0 / Math.hypot(nx, ny, nz);
  out.height = height;
  out.nx = nx * inv;
  out.ny = ny * inv;
  out.nz = nz * inv;
  out.crest = crest;
  return out;
}
