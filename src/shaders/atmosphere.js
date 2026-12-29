// Physical Rayleigh + Mie Atmospheric Scattering (Pre-baked Sky LUT + Fast Lookup)
import { createProgram, createTexture2D } from '../gl/context.js';

export const ATMOSPHERE_GLSL = /* glsl */ `
const float PI = 3.14159265359;
const vec3 BETA_R = vec3(5.8e-6, 13.5e-6, 33.1e-6);
const float BETA_M = 21e-6;
uniform float uPS1; // режим PS1: плоские грани и близкий туман

// нормаль одной грани вместо сглаженной
vec3 ps1Normal(vec3 smoothN, vec3 worldPos, vec3 camPos) {
  if (uPS1 < 0.5) return smoothN;
  vec3 f = normalize(cross(dFdx(worldPos), dFdy(worldPos)));
  return dot(f, camPos - worldPos) < 0.0 ? -f : f;
}

vec3 sampleSkyLUT(sampler2D skyLUT, vec3 dir) {
  vec3 d = normalize(dir);
  float u = atan(d.z, d.x) * 0.15915494309 + 0.5;
  float v = clamp((d.y + 0.08) / 1.08, 0.002, 0.998);
  return texture(skyLUT, vec2(u, v)).rgb;
}

vec3 getSunDirectColor(vec3 sunDir) {
  float airMass = 1.0 / max(sunDir.y + 0.09, 0.09);
  vec3 trans = exp(-(BETA_R * 7500.0 + BETA_M * 1800.0) * min(airMass, 9.0));
  return clamp(trans, vec3(0.08), vec3(1.0));
}

vec3 applyAerialPerspective(vec3 color, vec3 camPos, vec3 worldPos, vec3 sunDir, float sunIntensity, sampler2D skyLUT) {
  vec3 diff = worldPos - camPos;
  float dist = length(diff);
  vec3 rd = diff / max(dist, 1e-4);

  float avgH = max((camPos.y + worldPos.y) * 0.5, 0.0);
  float density = exp(-avgH * 0.0008);
  float fogAmount = 1.0 - exp(-dist * 0.00062 * density);
  fogAmount = clamp(fogAmount, 0.0, 0.97);

  vec3 inScatter = sampleSkyLUT(skyLUT, vec3(rd.x, max(rd.y, 0.02), rd.z));
  if (uPS1 > 0.5) {
    fogAmount = clamp((dist - 100.0) / 360.0, 0.0, 0.9);
    inScatter = sampleSkyLUT(skyLUT, vec3(rd.x, 0.06, rd.z));
  }
  return mix(color, inScatter, fogAmount);
}
`;

export function createSkyBaker(gl, hasColorBufferFloat) {
  const width = 256;
  const height = 128;

  const vs = /* glsl */ `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 pos[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    gl_Position = vec4(pos[gl_VertexID], 0.0, 1.0);
    vUv = pos[gl_VertexID] * 0.5 + 0.5;
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  out vec4 fragColor;

  const float PI = 3.14159265359;
  const float R_EARTH = 6371000.0;
  const float R_ATMOS = 6471000.0;
  const vec3 BETA_R = vec3(5.8e-6, 13.5e-6, 33.1e-6);
  const float BETA_M = 21e-6;
  const float H_R = 8000.0;
  const float H_M = 1200.0;
  const float MIE_G = 0.78;

  vec2 raySphereIntersect(vec3 ro, vec3 rd, float rad) {
    float b = dot(ro, rd);
    float c = dot(ro, ro) - rad * rad;
    float d = b * b - c;
    if (d < 0.0) return vec2(1e5, -1e5);
    float sd = sqrt(d);
    return vec2(-b - sd, -b + sd);
  }

  void main() {
    float phi = (vUv.x - 0.5) * 2.0 * PI;
    float sinY = clamp(vUv.y * 1.08 - 0.08, -0.08, 0.999);
    float cosY = sqrt(max(1.0 - sinY * sinY, 0.0));
    vec3 rd = normalize(vec3(cos(phi) * cosY, max(sinY, -0.02), sin(phi) * cosY));

    vec3 ro = vec3(0.0, R_EARTH + 50.0, 0.0);
    vec2 hit = raySphereIntersect(ro, rd, R_ATMOS);
    float tMax = max(hit.y, 0.0);

    const int STEPS = 14;
    const int LIGHT_STEPS = 6;
    float stepLen = tMax / float(STEPS);

    float mu = dot(rd, uSunDir);
    float phaseR = 0.0596831 * (1.0 + mu * mu);
    float g2 = MIE_G * MIE_G;
    float phaseM = 0.1193662 * ((1.0 - g2) * (1.0 + mu * mu)) / ((2.0 + g2) * pow(max(1.0 + g2 - 2.0 * MIE_G * mu, 1e-4), 1.5));

    vec3 sumR = vec3(0.0);
    vec3 sumM = vec3(0.0);
    float optR = 0.0;
    float optM = 0.0;

    for (int i = 0; i < STEPS; i++) {
      float t = (float(i) + 0.5) * stepLen;
      vec3 p = ro + rd * t;
      float h = max(length(p) - R_EARTH, 0.0);

      float hr = exp(-h / H_R) * stepLen;
      float hm = exp(-h / H_M) * stepLen;
      optR += hr;
      optM += hm;

      vec2 sunHit = raySphereIntersect(p, uSunDir, R_ATMOS);
      float sunStep = sunHit.y / float(LIGHT_STEPS);
      float sunOptR = 0.0;
      float sunOptM = 0.0;
      for (int j = 0; j < LIGHT_STEPS; j++) {
        vec3 sp = p + uSunDir * ((float(j) + 0.5) * sunStep);
        float sh = max(length(sp) - R_EARTH, 0.0);
        sunOptR += exp(-sh / H_R) * sunStep;
        sunOptM += exp(-sh / H_M) * sunStep;
      }

      vec3 tau = BETA_R * (optR + sunOptR) + BETA_M * 1.1 * (optM + sunOptM);
      vec3 atten = exp(-tau);
      sumR += atten * hr;
      sumM += atten * hm;
    }

    vec3 sky = uSunIntensity * (sumR * BETA_R * phaseR + sumM * BETA_M * phaseM);

    // Procedural high-altitude clouds baked cleanly into the sky LUT
    if (rd.y > 0.015) {
      vec2 cloudUV = rd.xz / (rd.y + 0.14) * 0.45;
      float c1 = sin(cloudUV.x * 3.1 + sin(cloudUV.y * 2.3)) * 0.5 + 0.5;
      float c2 = sin(cloudUV.x * 7.4 - cloudUV.y * 5.2) * 0.5 + 0.5;
      float c3 = sin(cloudUV.x * 13.0 + cloudUV.y * 11.7) * 0.5 + 0.5;
      float cloud = smoothstep(0.56, 0.92, c1 * 0.55 + c2 * 0.3 + c3 * 0.15);
      cloud *= smoothstep(0.015, 0.18, rd.y);
      vec3 sunTint = mix(vec3(1.0, 0.55, 0.32), vec3(1.0, 0.97, 0.92), clamp(uSunDir.y * 3.0, 0.0, 1.0));
      float mu4 = max(mu, 0.0);
      mu4 = mu4 * mu4;
      mu4 = mu4 * mu4;
      vec3 cloudColor = mix(sky * 1.2 + vec3(0.06, 0.08, 0.12), sunTint * (1.2 + 1.5 * mu4), 0.65);
      sky = mix(sky, cloudColor, cloud * 0.38);
    }

    fragColor = vec4(max(sky, vec3(0.0)), 1.0);
  }`;

  const prog = createProgram(gl, vs, fs, 'skyBake');
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);

  const internalFormat = hasColorBufferFloat ? gl.RGBA16F : gl.RGBA8;
  const type = hasColorBufferFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const tex = createTexture2D(gl, width, height, {
    internalFormat,
    format: gl.RGBA,
    type,
    minFilter: gl.LINEAR,
    magFilter: gl.LINEAR,
    wrap: gl.CLAMP_TO_EDGE,
  });
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, null);

  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  return {
    tex,
    bake(sunDir, sunIntensity, emptyVAO) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(prog.program);
      gl.uniform3fv(prog.uniforms.uSunDir, sunDir);
      gl.uniform1f(prog.uniforms.uSunIntensity, sunIntensity);
      gl.bindVertexArray(emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
  };
}

export function createSkyProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;
  out vec2 vUv;
  void main() {
    vec2 pos[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
    gl_Position = vec4(pos[gl_VertexID], 0.99999, 1.0);
    vUv = pos[gl_VertexID];
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;
  in vec2 vUv;
  uniform mat4 uInvViewProj;
  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  uniform sampler2D uSkyLUT;
  out vec4 fragColor;

  ${ATMOSPHERE_GLSL}

  void main() {
    vec4 farPos = uInvViewProj * vec4(vUv, 1.0, 1.0);
    vec3 worldFar = farPos.xyz / farPos.w;
    vec3 rayDir = normalize(worldFar - uCamPos);
    vec3 col = sampleSkyLUT(uSkyLUT, rayDir);

    float mu = max(dot(rayDir, uSunDir), 0.0);
    float sunDisk = smoothstep(0.99945, 0.99985, mu);
    float mu2 = mu * mu;
    float mu8 = mu2 * mu2 * mu2 * mu2;
    float sunGlow = mu8 * mu8 * mu8 * 0.28;
    vec3 sunTrans = exp(-(BETA_R * 22000.0 + BETA_M * 4000.0) / max(uSunDir.y + 0.08, 0.08));
    col += uSunIntensity * sunTrans * (sunDisk * 18.0 + sunGlow);

    fragColor = vec4(col, 1.0);
  }`;

  return createProgram(gl, vs, fs, 'sky');
}
