// Realistic Ocean Shader: 6-Octave Gerstner Waves + Schlick Fresnel + Planar Reflection + Sky LUT
import { createProgram } from '../gl/context.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';

export function createWaterProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;

  layout(location = 0) in vec2 aGridPos;

  uniform mat4 uViewProj;
  uniform mat4 uLightSpaceMatrix;
  uniform vec3 uCamPos;
  uniform float uTime;
  uniform vec4 uWaves[6];

  out vec3 vWorldPos;
  out vec3 vNormal;
  out float vCrest;
  out vec4 vLightSpacePos;

  uniform float uRetro;
  void main() {
    vec2 snapCam = floor(uCamPos.xz * 0.5) * 2.0;
    vec2 xz = snapCam + aGridPos;

    float camDist = length(xz - uCamPos.xz);
    float distAtten = 1.0 - smoothstep(180.0, 900.0, camDist);

    vec3 disp = vec3(xz.x, 0.0, xz.y);
    vec3 tangent = vec3(1.0, 0.0, 0.0);
    vec3 binormal = vec3(0.0, 0.0, 1.0);
    float crest = 0.0;

    float speedScales[6] = float[6](1.0, 1.05, 1.1, 1.15, 1.2, 1.25);

    for (int i = 0; i < 6; i++) {
      vec2 d = uWaves[i].xy;
      float steep = uWaves[i].z * distAtten;
      float wl = uWaves[i].w;
      float k = 6.28318530718 / wl;
      float spd = sqrt(9.81 / k) * speedScales[i];
      float a = steep / k;
      float phase = k * (dot(d, xz) - spd * uTime);

      float cosP = cos(phase);
      float sinP = sin(phase);

      disp.x += d.x * (a * cosP);
      disp.y += a * sinP;
      disp.z += d.y * (a * cosP);

      crest += max(0.0, sinP) * steep;

      tangent += vec3(
        -d.x * d.x * steep * sinP,
         d.x * steep * cosP,
        -d.x * d.y * steep * sinP
      );
      binormal += vec3(
        -d.x * d.y * steep * sinP,
         d.y * steep * cosP,
        -d.y * d.y * steep * sinP
      );
    }

    vec3 N = normalize(cross(binormal, tangent));
    vWorldPos = disp;
    vNormal = N;
    vCrest = crest;
    vLightSpacePos = uLightSpaceMatrix * vec4(disp, 1.0);

    gl_Position = uViewProj * vec4(disp, 1.0);
    if (uRetro > 0.5 && gl_Position.w > 0.5) {
      vec2 grid = vec2(110.0, 80.0);
      gl_Position.xy = floor(gl_Position.xy / gl_Position.w * grid + 0.5) / grid * gl_Position.w;
    }
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vNormal;
  in float vCrest;
  in vec4 vLightSpacePos;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  uniform float uTime;
  uniform vec2 uResolution;
  uniform float uWorldHalfSize;
  uniform vec4 uWakeTrails[12];
  uniform mat4 uHullInv[12];
  uniform int uHullCount;
  uniform float uPhenomenal;

  // true, если точка воды оказалась внутри корпуса лодки
  bool insideHull(vec3 wp) {
    for (int i = 0; i < 12; i++) {
      if (i >= uHullCount) break;
      vec3 p = (uHullInv[i] * vec4(wp, 1.0)).xyz;
      float z = p.z;
      if (z < -4.5 || z > 4.0) continue;
      float hw = z < -3.0 ? mix(0.3, 0.95, (z + 4.5) / 1.5)
               : z < 0.0 ? 1.0
               : z < 2.5 ? mix(1.0, 0.6, z / 2.5)
               : mix(0.6, 0.08, (z - 2.5) / 1.5);
      float bottom = -0.22 + max(z - 1.5, 0.0) * 0.3;
      if (abs(p.x) < hw * 0.86 && p.y > bottom && p.y < 1.8) return true;
    }
    return false;
  }

  uniform sampler2D uReflectionTex;
  uniform sampler2D uFoamTex;
  uniform sampler2D uHeightMap;
  uniform sampler2D uShadowMap;
  uniform sampler2D uSkyLUT;

  out vec4 fragColor;

  ${ATMOSPHERE_GLSL}

  // Fast texture-backed + analytic capillary ripple normal perturbation
  vec3 rippleNormal(vec2 pos, float t, float distFade) {
    if (distFade <= 0.01) return vec3(0.0, 1.0, 0.0);
    vec2 uv1 = pos * 0.065 + vec2(t * 0.042, -t * 0.031);
    vec2 uv2 = pos * 0.145 + vec2(-t * 0.055, t * 0.048);
    float s1 = texture(uFoamTex, uv1).g;
    float s2 = texture(uFoamTex, uv2).g;
    float sx = texture(uFoamTex, uv1 + vec2(0.015, 0.0)).g;
    float sz = texture(uFoamTex, uv2 + vec2(0.0, 0.015)).g;
    float nx = (s1 - sx) * 8.0;
    float nz = (s2 - sz) * 8.0;
    if (uPhenomenal > 0.5) {
      // Extra high-frequency capillary ripple layers for crisp sun-path shimmer
      vec2 uv3 = pos * 0.34 + vec2(t * 0.09, t * 0.07);
      vec2 uv4 = pos * 0.62 - vec2(t * 0.11, -t * 0.08);
      float s3 = texture(uFoamTex, uv3).g;
      float s3x = texture(uFoamTex, uv3 + vec2(0.02, 0.0)).g;
      float s4 = texture(uFoamTex, uv4).g;
      float s4z = texture(uFoamTex, uv4 + vec2(0.0, 0.02)).g;
      nx += (s3 - s3x) * 5.5;
      nz += (s4 - s4z) * 5.5;
    }
    float strength = 0.42 * distFade;
    return vec3(nx * strength, 1.0, nz * strength);
  }

  float calcShadow(vec4 lightPos) {
    vec3 proj = lightPos.xyz / lightPos.w;
    proj = proj * 0.5 + 0.5;
    if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) return 1.0;
    float pcf = texture(uShadowMap, proj.xy).r;
    return (proj.z - 0.0025 > pcf) ? 0.35 : 1.0;
  }

  void main() {
    if (insideHull(vWorldPos)) discard;
    vec3 toCam = uCamPos - vWorldPos;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 1e-4);

    float detailFade = 1.0 - smoothstep(45.0, 260.0, dist);
    vec3 microN = rippleNormal(vWorldPos.xz, uTime, detailFade);
    vec3 N = ps1Normal(normalize(vec3(vNormal.x + microN.x * 0.35, vNormal.y, vNormal.z + microN.z * 0.35)), vWorldPos, uCamPos);
    if (dot(N, V) < 0.0) {
      N = normalize(N - V * dot(N, V) * 1.01);
    }

    vec2 hmUV = vWorldPos.xz / (uWorldHalfSize * 2.0) + 0.5;
    float terrainH = -30.0;
    if (hmUV.x > 0.01 && hmUV.x < 0.99 && hmUV.y > 0.01 && hmUV.y < 0.99) {
      terrainH = texture(uHeightMap, hmUV).r;
    }
    float waterDepth = max(vWorldPos.y - terrainH, 0.0);

    // NaN-free Schlick's Fresnel Approximation for air->water (F0 = 0.0204)
    float NdotV = clamp(dot(N, V), 0.0, 1.0);
    float omv = 1.0 - NdotV;
    float omv2 = omv * omv;
    float omv5 = omv2 * omv2 * omv;
    float F0 = 0.0204;
    float fresnel = clamp((F0 + (1.0 - F0) * omv5) * 1.05, 0.02, 0.98);

    // Reflection: Planar Reflection FBO + Rayleigh/Mie Sky LUT
    vec3 R = reflect(-V, N);
    R.y = max(R.y, 0.015);
    vec3 skyReflect = sampleSkyLUT(uSkyLUT, R);

    vec2 screenUV = gl_FragCoord.xy / uResolution;
    vec2 reflUV = vec2(screenUV.x, 1.0 - screenUV.y) + N.xz * vec2(0.055, 0.09) * (1.0 - smoothstep(80.0, 450.0, dist));
    vec2 clampedUV = clamp(reflUV, vec2(0.002), vec2(0.998));
    vec3 planarReflect = texture(uReflectionTex, clampedUV).rgb;
    float edgeFade = smoothstep(0.0, 0.08, reflUV.x) * smoothstep(1.0, 0.92, reflUV.x) *
                     smoothstep(0.0, 0.08, reflUV.y) * smoothstep(1.0, 0.92, reflUV.y);
    vec3 reflectionColor = mix(skyReflect, planarReflect, edgeFade * 0.88);

    // Water depth absorption & crest subsurface scattering
    vec3 sunCol = getSunDirectColor(uSunDir) * uSunIntensity * 0.14;
    vec3 deepWater = vec3(0.008, 0.045, 0.085) * (0.3 + 0.7 * max(uSunDir.y, 0.15));
    vec3 shallowWater = vec3(0.04, 0.28, 0.30);
    float shallowFactor = exp(-waterDepth * 0.22);
    vec3 refracted = mix(deepWater, shallowWater, shallowFactor);

    if (uPhenomenal > 0.5 && waterDepth < 6.5) {
      // Shimmering seabed caustics visible through shallow turquoise water
      vec2 cuv = vWorldPos.xz * 0.22 + N.xz * 0.35;
      float c1 = sin(cuv.x * 2.1 + uTime * 1.9 + sin(cuv.y * 1.7 - uTime * 1.4));
      float c2 = sin(cuv.y * 2.4 - uTime * 1.6 + sin(cuv.x * 2.0 + uTime * 1.2));
      float caustics = smoothstep(0.5, 0.98, abs(c1 * c2)) * (1.0 - smoothstep(0.0, 6.5, waterDepth));
      refracted += vec3(0.04, 0.16, 0.15) * caustics * sunCol;
    }

    float sssDot = max(dot(V, normalize(-uSunDir + N * 0.5)), 0.0);
    float sss = sssDot * sssDot * sssDot * (0.35 + vCrest * 1.4);
    refracted += vec3(0.03, 0.24, 0.22) * sss * sunCol * 0.55;

    float shadow = uPS1 > 0.5 ? 1.0 : calcShadow(vLightSpacePos);
    refracted *= mix(0.6, 1.0, shadow);

    vec3 waterCol = mix(refracted, reflectionColor, fresnel);

    // GGX Sun Specular Glints
    vec3 H = normalize(uSunDir + V);
    float NdotH = max(dot(N, H), 0.0);
    float NdotL = max(dot(N, uSunDir), 0.0);
    float roughness = mix(0.035, 0.16, smoothstep(50.0, 400.0, dist));
    float a2 = roughness * roughness;
    float denom = (NdotH * NdotH * (a2 - 1.0) + 1.0);
    float D = a2 / (3.14159265 * denom * denom + 1e-5);
    float spec = D * fresnel * NdotL * 0.32 * shadow;
    waterCol += sunCol * spec * 0.45;

    // Whitecap crest foam + shoreline foam + boat V-wake foam
    vec2 foamUV1 = vWorldPos.xz * 0.16 + vec2(uTime * 0.03, uTime * 0.02);
    vec2 foamUV2 = vWorldPos.xz * 0.37 - vec2(uTime * 0.04, -uTime * 0.03);
    float foamPattern = texture(uFoamTex, foamUV1).r * 0.6 + texture(uFoamTex, foamUV2).r * 0.4;

    float crestFoam = smoothstep(0.18, 0.46, vCrest) * smoothstep(0.30, 0.72, foamPattern);
    float shoreFoam = (1.0 - smoothstep(0.15, 2.2, waterDepth)) *
                      smoothstep(0.22, 0.75, foamPattern + 0.25 * sin(waterDepth * 6.0 - uTime * 3.2));

    float wakeFoam = 0.0;
    for (int i = 0; i < 12; i++) {
      vec4 tr = uWakeTrails[i];
      if (tr.z * tr.z + tr.w * tr.w > 0.01) {
        vec2 rel = vWorldPos.xz - tr.xy;
        vec2 fwd = normalize(tr.zw);
        vec2 right = vec2(-fwd.y, fwd.x);
        float along = dot(rel, -fwd);
        float side = abs(dot(rel, right));
        if (along > 0.5 && along < 36.0) {
          float spread = 1.1 + along * 0.24;
          float dBand = (side - spread * 0.55) / (0.85 + along * 0.06);
          float band = exp(-(dBand * dBand));
          float dCtr = side / (0.9 + along * 0.05);
          float centerTrail = exp(-(dCtr * dCtr)) * 0.85;
          float fade = (1.0 - smoothstep(4.0, 36.0, along)) * smoothstep(0.5, 2.5, along);
          wakeFoam = max(wakeFoam, (band + centerTrail) * fade * smoothstep(0.2, 0.75, foamPattern));
        }
      }
    }

    float totalFoam = clamp(crestFoam * 0.75 + shoreFoam * 0.85 + wakeFoam * 0.95, 0.0, 1.0);
    vec3 foamLit = (sunCol * max(N.y, 0.3) * shadow + sampleSkyLUT(uSkyLUT, vec3(0.0, 0.5, 0.0)) * 0.45) * 0.85;
    waterCol = mix(waterCol, foamLit, totalFoam);

    waterCol = applyAerialPerspective(waterCol, uCamPos, vWorldPos, uSunDir, uSunIntensity, uSkyLUT);
    fragColor = vec4(waterCol, 1.0);
  }`;

  return createProgram(gl, vs, fs, 'water');
}
