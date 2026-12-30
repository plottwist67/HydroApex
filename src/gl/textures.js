// Procedural Seamless Tileable Textures for Triplanar Terrain & Ocean Foam
import { tileableNoise2D, clamp, lerp } from '../math.js';
import { createTexture2D } from './context.js';

function tileableFbm(u, v, basePeriod, octaves = 5) {
  let sum = 0;
  let amp = 0.5;
  let period = basePeriod;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * tileableNoise2D(u * period, v * period, period);
    norm += amp;
    period *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function tileableRidged(u, v, basePeriod, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let period = basePeriod;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = tileableNoise2D(u * period, v * period, period) * 2 - 1;
    const r = 1.0 - Math.abs(n);
    sum += amp * r * r;
    norm += amp;
    period *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function heightToNormalData(heights, size, strength) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const hL = heights[y * size + xm];
      const hR = heights[y * size + xp];
      const hD = heights[ym * size + x];
      const hU = heights[yp * size + x];

      let nx = (hL - hR) * strength;
      let ny = (hD - hU) * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;

      const idx = (y * size + x) * 4;
      data[idx] = clamp(Math.round((nx * 0.5 + 0.5) * 255), 0, 255);
      data[idx + 1] = clamp(Math.round((ny * 0.5 + 0.5) * 255), 0, 255);
      data[idx + 2] = clamp(Math.round((nz * 0.5 + 0.5) * 255), 0, 255);
      data[idx + 3] = 255;
    }
  }
  return data;
}

export function generateProceduralTextures(gl, caps) {
  const size = 256;
  const aniso = Math.min(8, caps.maxAniso || 1);

  // 1. Coastal Granite / Cliff Rock (Albedo + Normal)
  const rockAlbedo = new Uint8Array(size * size * 4);
  const rockHeights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const strata = tileableFbm(u * 0.7, v * 2.0, 6, 5);
      const crack = tileableRidged(u, v, 8, 4);
      const grain = tileableFbm(u, v, 32, 3);
      const h = clamp(strata * 0.45 + crack * 0.4 + grain * 0.15, 0, 1);
      rockHeights[y * size + x] = h;

      // Realistic basalt/granite stone tones with warm mineral flecks & dark crevices
      const base = lerp(42, 138, h);
      const warm = grain * 18;
      const idx = (y * size + x) * 4;
      rockAlbedo[idx] = clamp(Math.round(base + warm + 6), 0, 255);
      rockAlbedo[idx + 1] = clamp(Math.round(base + warm * 0.6), 0, 255);
      rockAlbedo[idx + 2] = clamp(Math.round(base - 4), 0, 255);
      rockAlbedo[idx + 3] = clamp(Math.round(lerp(220, 150, h)), 0, 255); // roughness in alpha
    }
  }
  const rockNormal = heightToNormalData(rockHeights, size, 4.5);

  // 2. Coastal Grass / Mediterranean Scrub (Albedo + Normal)
  const grassAlbedo = new Uint8Array(size * size * 4);
  const grassHeights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 6, 4);
      const blades = tileableFbm(u, v, 36, 3);
      const h = clamp(macro * 0.55 + blades * 0.45, 0, 1);
      grassHeights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      grassAlbedo[idx] = clamp(Math.round(lerp(44, 96, macro) + (blades - 0.5) * 24), 0, 255);
      grassAlbedo[idx + 1] = clamp(Math.round(lerp(78, 128, macro) + (blades - 0.5) * 32), 0, 255);
      grassAlbedo[idx + 2] = clamp(Math.round(lerp(28, 52, macro) + (blades - 0.5) * 14), 0, 255);
      grassAlbedo[idx + 3] = 235;
    }
  }
  const grassNormal = heightToNormalData(grassHeights, size, 2.4);

  // 3. Beach Sand (Albedo + Normal)
  const sandAlbedo = new Uint8Array(size * size * 4);
  const sandHeights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const ripple = Math.sin((u * 12 + tileableFbm(u, v, 4, 3) * 1.4) * Math.PI * 2) * 0.5 + 0.5;
      const grain = tileableFbm(u, v, 48, 2);
      const h = clamp(ripple * 0.65 + grain * 0.35, 0, 1);
      sandHeights[y * size + x] = h;

      const idx = (y * size + x) * 4;
      sandAlbedo[idx] = clamp(Math.round(lerp(182, 224, h)), 0, 255);
      sandAlbedo[idx + 1] = clamp(Math.round(lerp(164, 204, h)), 0, 255);
      sandAlbedo[idx + 2] = clamp(Math.round(lerp(126, 165, h)), 0, 255);
      sandAlbedo[idx + 3] = 215;
    }
  }
  const sandNormal = heightToNormalData(sandHeights, size, 1.8);

  // 4. Water Foam & Micro-cellular pattern (RGB: foam mask + caustics + detail)
  const foamData = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const web = tileableRidged(u, v, 10, 4);
      const fine = tileableFbm(u, v, 24, 3);
      const foam = clamp(Math.pow(web, 1.4) * 0.75 + fine * 0.35, 0, 1);
      const idx = (y * size + x) * 4;
      foamData[idx] = clamp(Math.round(foam * 255), 0, 255);
      foamData[idx + 1] = clamp(Math.round(fine * 255), 0, 255);
      foamData[idx + 2] = clamp(Math.round(web * 255), 0, 255);
      foamData[idx + 3] = 255;
    }
  }

  const makeTex = (data) => createTexture2D(gl, size, size, {
    data,
    minFilter: gl.LINEAR_MIPMAP_LINEAR,
    magFilter: gl.LINEAR,
    wrap: gl.REPEAT,
    mipmaps: true,
    anisotropy: aniso,
    extAniso: caps.extAniso,
  });

  const loadSkinTex = (url, fallbackRGBA, crisp = false) => {
    const tex = createTexture2D(gl, 1, 1, {
      data: new Uint8Array(fallbackRGBA),
      minFilter: crisp ? gl.NEAREST : gl.LINEAR_MIPMAP_LINEAR,
      magFilter: crisp ? gl.NEAREST : gl.LINEAR,
      wrap: gl.REPEAT,
      mipmaps: !crisp,
      anisotropy: aniso,
      extAniso: caps.extAniso,
    });
    if (typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
        if (crisp) {
          // Keep grainy noise texture ultra-crisp without mipmap averaging
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        } else {
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        }
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        if (caps.extAniso && aniso > 1) {
          gl.texParameterf(gl.TEXTURE_2D, caps.extAniso.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
        }
        gl.bindTexture(gl.TEXTURE_2D, null);
      };
      img.src = url;
    }
    return tex;
  };

  return {
    rockAlbedo: makeTex(rockAlbedo),
    rockNormal: makeTex(rockNormal),
    grassAlbedo: makeTex(grassAlbedo),
    grassNormal: makeTex(grassNormal),
    sandAlbedo: makeTex(sandAlbedo),
    sandNormal: makeTex(sandNormal),
    foam: makeTex(foamData),
    skins: {
      pacman: loadSkinTex('./assets/skins/pacman.png', [255, 168, 0, 255], false),
      grainy_red: loadSkinTex('./assets/skins/grainy_red.png', [210, 12, 12, 255], true),
    },
  };
}
