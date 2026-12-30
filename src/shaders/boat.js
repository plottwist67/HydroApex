// PBR Clearcoat Boat & Props Shader + Depth-Only Shadow Shader (Sky LUT + NaN-free)
import { createProgram } from '../gl/context.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';

export function createBoatProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPosition;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in float aMatId;

  uniform mat4 uModel;
  uniform mat4 uViewProj;
  uniform mat4 uLightSpaceMatrix;

  out vec3 vWorldPos;
  out vec3 vWorldNormal;
  out vec3 vLocalPos;
  out vec3 vLocalNormal;
  out float vMatId;
  out vec4 vLightSpacePos;

  uniform float uRetro;
  void main() {
    vec4 wp = uModel * vec4(aPosition, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(uModel) * aNormal);
    vLocalPos = aPosition;
    vLocalNormal = normalize(aNormal);
    vMatId = aMatId;
    vLightSpacePos = uLightSpaceMatrix * wp;
    gl_Position = uViewProj * wp;
    if (uRetro > 0.5 && gl_Position.w > 0.5) {
      vec2 grid = vec2(110.0, 80.0);
      gl_Position.xy = floor(gl_Position.xy / gl_Position.w * grid + 0.5) / grid * gl_Position.w;
    }
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  in vec3 vLocalPos;
  in vec3 vLocalNormal;
  in float vMatId;
  in vec4 vLightSpacePos;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  uniform vec3 uHullColor;
  uniform vec3 uAccentColor;
  uniform float uMetallic;
  uniform float uClearcoat;
  uniform float uClipY;
  uniform float uClipSign;
  uniform float uPattern;
  uniform float uHasSkinTex;
  uniform float uSkinScale;
  uniform float uSkinBoost;
  uniform float uPhenomenal;
  uniform sampler2D uShadowMap;
  uniform sampler2D uSkyLUT;
  uniform sampler2D uSkinTex;

  out vec4 fragColor;

  ${ATMOSPHERE_GLSL}

  float calcShadow(vec4 lightPos, vec3 N) {
    vec3 proj = lightPos.xyz / lightPos.w;
    proj = proj * 0.5 + 0.5;
    if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) return 1.0;
    float bias = max(0.002 * (1.0 - dot(N, uSunDir)), 0.0005);
    if (uPhenomenal > 0.5) {
      vec2 texel = 1.0 / vec2(textureSize(uShadowMap, 0));
      float s = 0.0;
      vec2 offs[5] = vec2[5](vec2(0.0), vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));
      for (int i = 0; i < 5; i++) {
        float pcf = texture(uShadowMap, proj.xy + offs[i] * texel).r;
        s += (proj.z - bias > pcf) ? 0.25 : 1.0;
      }
      return s * 0.2;
    }
    float pcf = texture(uShadowMap, proj.xy).r;
    return (proj.z - bias > pcf) ? 0.25 : 1.0;
  }

  vec3 sampleSkinTriplanar(vec3 p, vec3 n, float scale, float sharpAxis, out vec3 rawSrgb) {
    vec3 an = abs(n);
    if (sharpAxis > 0.5) {
      // Pick dominant axis so fine granular textures never blur across 3 blended planes
      vec2 uv = (an.y >= an.x && an.y >= an.z) ? p.xz : (an.x >= an.z ? p.zy : p.xy);
      rawSrgb = texture(uSkinTex, uv * scale).rgb;
    } else {
      vec3 w = an * an * an;
      w /= max(w.x + w.y + w.z, 1e-5);
      vec3 cx = texture(uSkinTex, p.zy * scale).rgb;
      vec3 cy = texture(uSkinTex, p.xz * scale).rgb;
      vec3 cz = texture(uSkinTex, p.xy * scale).rgb;
      rawSrgb = cx * w.x + cy * w.y + cz * w.z;
    }
    return pow(max(rawSrgb, vec3(1e-4)), vec3(2.2));
  }

  float h3(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
  float vn(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }

  // узор корпуса: цвет и свечение
  vec3 skin(vec3 p, out float glow) {
    vec3 a = uHullColor, b = uAccentColor;
    int k = int(uPattern + 0.5);
    glow = 0.0;
    float n = vn(p * 2.2), side = abs(p.x);
    if (k == 1) return mix(a, b, step(0.12, side) * step(side, 0.45));
    if (k == 2) return n > 0.58 ? b : (vn(p * 3.1 + 9.0) > 0.6 ? a * 0.35 : a);
    if (k == 3) return mix(a, mix(b, vec3(1.0, 0.8, 0.05), step(1.4, p.z + vn(p * 4.0))), step(0.2, p.z + vn(p * vec3(5.0, 5.0, 1.0)) * 1.6 - 1.0));
    if (k == 4) return mod(floor(p.x * 2.5) + floor(p.z * 2.5), 2.0) < 1.0 ? a : b;
    if (k == 5) return mix(a, b, step(0.62, sin(p.z * 8.0 + vn(p * 2.5) * 6.0 + side * 3.0)));
    if (k == 6) return mix(a, b, mod(floor(p.x * 9.0) + floor((p.z + p.y) * 9.0), 2.0) * 0.7);
    if (k == 7) {
      float star = step(0.94, h3(floor(p * 11.0)));
      glow = star * 1.5;
      return mix(mix(a, b, smoothstep(0.35, 0.75, vn(p * 1.4))), vec3(1.0), star);
    }
    if (k == 8) {
      float crack = 1.0 - smoothstep(0.02, 0.09, abs(n - 0.5));
      glow = crack * 1.2;
      return mix(a, b, crack);
    }
    if (k == 9) {
      vec2 q = vec2(p.x + p.y, p.z) * 4.0;
      q.x += 0.5 * mod(floor(q.y), 2.0);
      return mix(b, a, smoothstep(0.35, 0.65, length(fract(q) - vec2(0.5, 0.2))));
    }
    if (k == 10) return mix(a, b, step(0.3, sin(p.z * 5.0 + sin(p.x * 4.0) * 1.8)));
    if (k == 11) {
      float d = vn(floor(p * 5.0) * 0.6);
      return d > 0.6 ? b : (d < 0.38 ? a * 0.4 : a);
    }
    if (k == 12) return 0.5 + 0.45 * cos(6.283 * (p.z * 0.25 + p.x * 0.2 + vec3(0.0, 0.33, 0.67)));
    return a;
  }

  float D_GGX(float NdotH, float roughness) {
    float a = roughness * roughness;
    float a2 = a * a;
    float d = (NdotH * NdotH) * (a2 - 1.0) + 1.0;
    return a2 / (3.14159265 * d * d + 1e-5);
  }

  void main() {
    if (uClipSign > 0.5 && vWorldPos.y < uClipY) discard;

    vec3 N = ps1Normal(normalize(vWorldNormal), vWorldPos, uCamPos);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uSunDir);
    vec3 H = normalize(L + V);

    int mat = int(vMatId + 0.5);
    vec3 baseColor = uHullColor;
    float metallic = uMetallic;
    float roughness = 0.22;
    float clearcoat = uClearcoat;
    float emissive = 0.0;

    if (mat == 1) {
      baseColor = uAccentColor;
      metallic = 0.25;
      roughness = 0.28;
      clearcoat = 0.6;
    } else if (mat == 2) {
      baseColor = vec3(0.86, 0.89, 0.92);
      metallic = 0.95;
      roughness = 0.14;
      clearcoat = 0.0;
    } else if (mat == 3) {
      baseColor = vec3(0.02, 0.05, 0.09);
      metallic = 0.1;
      roughness = 0.05;
      clearcoat = 1.0;
    } else if (mat == 4) {
      baseColor = vec3(0.05, 0.055, 0.065);
      metallic = 0.05;
      roughness = 0.65;
      clearcoat = 0.0;
    } else if (mat == 7) {
      baseColor = vec3(0.068, 0.535, 0.616);
      metallic = 0.3;
      emissive = 0.25;
    } else if (mat == 6) {
      baseColor = vec3(1.0, 0.64, 0.003);
      metallic = 0.2;
      emissive = 0.4;
    } else if (mat == 5) {
      baseColor = uHullColor;
      metallic = 0.0;
      roughness = 0.3;
      emissive = 1.8;
    }

    if (mat == 0 && uHasSkinTex > 0.5) {
      vec3 rawSrgb;
      baseColor = sampleSkinTriplanar(vLocalPos, normalize(vLocalNormal), max(uSkinScale, 0.05), uSkinBoost, rawSrgb);
      if (uSkinBoost > 0.5) {
        // High-contrast crisp red-and-black grain from texture so every speckle stands out sharply
        float grain = smoothstep(0.24, 0.56, rawSrgb.r);
        vec3 blackGrain = vec3(0.012, 0.012, 0.016);
        vec3 vividRedGrain = vec3(1.55, 0.045, 0.025);
        baseColor = mix(blackGrain, vividRedGrain, grain);
        roughness = mix(0.42, 0.08, grain);
        emissive = grain * 0.42;
      }
    } else if (mat == 0 && uPattern > 0.5) {
      float glow;
      baseColor = skin(vLocalPos, glow);
      emissive = glow;
    }

    if (mat == 0 && metallic > 0.35) {
      float flake = fract(sin(dot(floor(vLocalPos * 140.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      roughness = clamp(roughness + (flake - 0.5) * 0.06, 0.08, 0.45);
    }

    if (uPhenomenal > 0.5 && mat == 0) {
      // Wet waterline sheen near the bottom of the hull
      float wetHull = 1.0 - smoothstep(-0.05, 0.42, vLocalPos.y);
      roughness = mix(roughness, 0.06, wetHull * 0.75);
      clearcoat = max(clearcoat, wetHull * 0.95);
    }

    float NdotV = clamp(dot(N, V), 0.001, 1.0);
    float NdotL = max(dot(N, L), 0.0);
    float NdotH = max(dot(N, H), 0.0);

    float omv = 1.0 - NdotV;
    float omv2 = omv * omv;
    float omv5 = omv2 * omv2 * omv;

    vec3 F0 = mix(vec3(0.04), baseColor, metallic);
    vec3 F = F0 + (1.0 - F0) * omv5;

    vec3 sunCol = getSunDirectColor(L) * uSunIntensity * 0.15;
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.01);
    vec3 envSky = sampleSkyLUT(uSkyLUT, R);
    vec3 ambSky = sampleSkyLUT(uSkyLUT, vec3(0.0, 0.45, 0.0)) * 0.5;
    vec3 ambWater = vec3(0.03, 0.12, 0.16) * clamp(L.y * 2.0 + 0.3, 0.15, 1.0);

    float shadow = uPS1 > 0.5 ? 1.0 : calcShadow(vLightSpacePos, N);

    vec3 kd = (1.0 - F) * (1.0 - metallic);
    vec3 diffuse = kd * baseColor * (NdotL * sunCol * shadow + mix(ambWater, ambSky, N.y * 0.5 + 0.5));

    float D = D_GGX(NdotH, roughness);
    vec3 specDirect = F * D * NdotL * sunCol * shadow * 0.35;
    vec3 specEnv = F * envSky * mix(0.25, 0.95, 1.0 - roughness);

    float F_coat = (0.04 + 0.96 * omv5) * clearcoat;
    float D_coat = D_GGX(NdotH, 0.06);
    vec3 coatSpec = vec3(D_coat * NdotL * 0.25 * shadow * sunCol + envSky) * F_coat;
    vec3 rimGlow = (mat == 0 && uSkinBoost > 0.5) ? vec3(1.0, 0.08, 0.05) * (omv2 * omv * 0.65) : vec3(0.0);

    vec3 color = diffuse + specDirect + specEnv + coatSpec + baseColor * emissive + rimGlow;
    color = applyAerialPerspective(color, uCamPos, vWorldPos, L, uSunIntensity, uSkyLUT);
    fragColor = vec4(color, 1.0);
  }`;

  return createProgram(gl, vs, fs, 'boat');
}

export function createShadowDepthProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;
  layout(location = 0) in vec3 aPosition;
  uniform mat4 uMVP;
  void main() {
    gl_Position = uMVP * vec4(aPosition, 1.0);
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;
  void main() {}`;

  return createProgram(gl, vs, fs, 'shadowDepth');
}
