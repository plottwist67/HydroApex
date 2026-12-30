// HDR Tone Mapping (ACES Filmic) & Vignette / Sun Glare Post-Processing Shader
import { createProgram } from '../gl/context.js';

export function createPostProgram(gl) {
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

  uniform sampler2D uSceneTex;
  uniform float uExposure;
  uniform float u_retro, u_bloom, u_vivid, u_horror, u_time;
  uniform float u_brightness, u_contrast, u_saturation, u_vignette, u_cinema, u_phenomenal;
  uniform vec3 u_sun; // солнце на экране: x, y, видимость

  out vec4 fragColor;

  vec3 acesFilmic(vec3 x) {
    float a = 2.51;
    float b = 0.03;
    float c = 2.43;
    float d = 0.59;
    float e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec2 uv = vUv;
    if (u_horror > 0.5) {
      float band = floor(vUv.y * 24.0);
      float n = fract(sin(band * 91.7 + floor(u_time * 9.0) * 17.3) * 43758.5);
      if (n > 0.985 && fract(u_time * 0.31) > 0.9) uv.x += (n - 0.982) * 3.0;
    }
    vec3 hdr = texture(uSceneTex, uv).rgb;
    if (u_horror > 0.5) hdr.r = texture(uSceneTex, uv + vec2(0.0008, 0.0)).r;

    if (u_bloom > 0.5) {
      vec3 glow = vec3(0.0);
      vec2 px1 = 1.0 / vec2(textureSize(uSceneTex, 0));
      int taps = u_phenomenal > 0.5 ? 24 : 16;
      for (int i = 0; i < 24; i++) {
        if (i >= taps) break;
        float a = float(i) * 2.39996, r = (u_phenomenal > 0.5 ? 2.5 : 2.0) + float(i) * (u_phenomenal > 0.5 ? 1.35 : 1.0);
        glow += max(texture(uSceneTex, vUv + vec2(cos(a), sin(a)) * r * px1).rgb - 1.0 / uExposure, 0.0);
      }
      hdr += glow / float(taps) * (u_phenomenal > 0.5 ? 0.32 : 0.25);
    }

    if (u_cinema > 0.5) {
      // сглаживание лесенок по краям
      vec2 px = 1.0 / vec2(textureSize(uSceneTex, 0));
      vec3 a = texture(uSceneTex, uv + px * vec2(-0.6, -0.6)).rgb, b = texture(uSceneTex, uv + px * vec2(0.6, -0.6)).rgb;
      vec3 c = texture(uSceneTex, uv + px * vec2(-0.6, 0.6)).rgb, e = texture(uSceneTex, uv + px * vec2(0.6, 0.6)).rgb;
      vec3 lum = vec3(0.299, 0.587, 0.114);
      float l0 = dot(a, lum), l1 = dot(b, lum), l2 = dot(c, lum), l3 = dot(e, lum);
      float edge = (max(max(l0, l1), max(l2, l3)) - min(min(l0, l1), min(l2, l3))) / (max(max(l0, l1), max(l2, l3)) + 0.05);
      hdr = mix(hdr, (a + b + c + e) * 0.25, smoothstep(0.15, 0.5, edge) * 0.85);
      // лучи от солнца
      if (u_sun.z > 0.01) {
        int raySteps = u_phenomenal > 0.5 ? 48 : 32;
        vec2 step_ = (u_sun.xy - vUv) / float(raySteps + 8);
        float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5);
        vec3 rays = vec3(0.0);
        for (int i = 0; i < 48; i++) {
          if (i >= raySteps) break;
          vec2 p = vUv + step_ * (float(i) + jitter);
          vec3 s = texture(uSceneTex, p).rgb * uExposure;
          float near = 1.0 - smoothstep(0.0, 0.52, length((p - u_sun.xy) * vec2(1.6, 1.0)));
          rays += max(s - 0.72, 0.0) * near * (1.0 - float(i) / float(raySteps));
        }
        hdr += min(rays / (u_phenomenal > 0.5 ? 14.0 : 12.0), vec3(u_phenomenal > 0.5 ? 0.28 : 0.2)) * u_sun.z / uExposure;
      }
    }

    float lit = dot(hdr, vec3(0.299, 0.587, 0.114)) * uExposure;
    if (lit > 0.7) hdr *= (0.7 + (lit - 0.7) * 0.3) / lit;

    // Subtle high-speed spray edge tint
    vec2 centered = vUv - 0.5;
    float r2 = dot(centered, centered);
    float vig = 1.0 - r2 * 0.28 * u_vignette;

    vec3 mapped = acesFilmic(hdr * uExposure) * vig;
    // Gamma correction (NaN-free)
    vec3 srgb = pow(max(mapped, vec3(1e-5)), vec3(1.0 / 2.2));
    // PS1: упорядоченный дизеринг 4x4 и 32 уровня на канал
    const float bayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    ivec2 px = ivec2(gl_FragCoord.xy) % 4;
    float d = (bayer[px.x + px.y * 4] + 0.5) / 16.0;
    if (u_cinema > 0.5) {
      // прохладные тени, тёплые света, чуть больше объёма
      float l = dot(srgb, vec3(0.299, 0.587, 0.114));
      srgb *= mix(vec3(0.93, 0.99, 1.09), vec3(1.07, 1.01, 0.93), smoothstep(0.15, 0.8, l));
      srgb = clamp(srgb, 0.0, 1.0);
      srgb = mix(srgb, srgb * srgb * (3.0 - 2.0 * srgb), 0.3);
    }
    if (u_vivid > 0.5) srgb = clamp(mix(vec3(dot(srgb, vec3(0.299, 0.587, 0.114))), srgb, 1.25), 0.0, 1.0);
    srgb = mix(vec3(dot(srgb, vec3(0.299, 0.587, 0.114))), srgb, u_saturation);
    srgb = clamp((srgb - 0.5) * u_contrast + 0.5, 0.0, 1.0) * u_brightness;
    srgb = clamp(srgb, 0.0, 1.0);
    if (u_horror > 0.5) {
      float g = dot(srgb, vec3(0.299, 0.587, 0.114));
      float noise = fract(sin(dot(gl_FragCoord.xy + u_time * 61.0, vec2(12.99, 78.23))) * 43758.5);
      vec3 grade = mix(vec3(0.13, 0.05, 0.05), vec3(0.82, 0.8, 0.72), smoothstep(0.0, 0.9, g));
      grade = mix(grade, srgb * vec3(1.08, 0.9, 0.85), 0.6);
      grade = mix(grade, vec3(srgb.r, 0.0, 0.0), clamp((srgb.r - srgb.g) * 2.0, 0.0, 1.0));
      srgb = grade * (1.0 - smoothstep(0.15, 0.55, r2) * 0.3) + (noise - 0.5) * 0.02;
      srgb *= 0.97 + 0.03 * sin(u_time * 7.0) * sin(u_time * 2.3);
      srgb = clamp(srgb, 0.0, 1.0);
    }
    fragColor = vec4(u_retro + u_horror > 0.5 ? floor(srgb * (u_horror > 0.5 ? 31.0 : 24.0) + d) / (u_horror > 0.5 ? 31.0 : 24.0) : srgb, 1.0);
  }`;

  return createProgram(gl, vs, fs, 'post');
}
