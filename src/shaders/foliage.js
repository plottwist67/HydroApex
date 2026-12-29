// Instanced Stylized-Realistic Trees & Wind-Swaying Grass Shader (matching FBX boat style)
import { createProgram } from '../gl/context.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';

export function createFoliageProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;

  // Per-vertex geometry
  layout(location = 0) in vec3 aPosition;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in float aKind; // 0 = bark/trunk, 1 = canopy/foliage, 2 = grass blade

  // Per-instance transform & tint
  layout(location = 3) in vec4 aInstPosScale; // xyz = world pos, w = scale
  layout(location = 4) in vec4 aInstRotTint;  // x = yaw, y = hueShift, z = tilt, w = maxDist

  uniform mat4 uViewProj;
  uniform mat4 uLightSpaceMatrix;
  uniform vec3 uCamPos;
  uniform float uTime;

  out vec3 vWorldPos;
  out vec3 vWorldNormal;
  out float vKind;
  out float vHeightFactor;
  out float vHueShift;
  out vec4 vLightSpacePos;

  uniform float uRetro;
  void main() {
    vec3 instPos = aInstPosScale.xyz;
    float maxDist = aInstRotTint.w;
    float camDist = length(instPos - uCamPos);
    if (camDist > maxDist) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vWorldPos = instPos;
      vWorldNormal = vec3(0.0, 1.0, 0.0);
      vKind = aKind;
      vHeightFactor = 0.0;
      vHueShift = 0.0;
      vLightSpacePos = vec4(0.0);
      return;
    }

    float fadeScale = 1.0 - smoothstep(maxDist * 0.68, maxDist, camDist);
    float s = aInstPosScale.w * fadeScale;

    float cy = cos(aInstRotTint.x);
    float sy = sin(aInstRotTint.x);

    vec3 localP = aPosition * s;
    // Rotate around Y
    vec3 p = vec3(localP.x * cy - localP.z * sy, localP.y, localP.x * sy + localP.z * cy);
    vec3 n = vec3(aNormal.x * cy - aNormal.z * sy, aNormal.y, aNormal.x * sy + aNormal.z * cy);

    // Wind sway on grass tips & tree canopies
    float hNorm = clamp(aPosition.y * 0.9, 0.0, 1.0);
    if (aKind > 0.5) {
      float windFreq = aKind > 1.5 ? 2.5 : 1.3;
      float gust = sin(uTime * windFreq + instPos.x * 0.14 + instPos.z * 0.11)
                 + 0.45 * sin(uTime * windFreq * 1.9 + instPos.x * 0.31 - instPos.z * 0.24);
      float swayAmp = (aKind > 1.5 ? 0.24 : 0.10) * s * hNorm * hNorm;
      p.x += gust * swayAmp;
      p.z += gust * swayAmp * 0.6;
    }

    vec3 wp = instPos + p;
    vWorldPos = wp;
    vWorldNormal = normalize(n);
    vKind = aKind;
    vHeightFactor = clamp(aPosition.y, 0.0, 1.0);
    vHueShift = aInstRotTint.y;
    vLightSpacePos = uLightSpaceMatrix * vec4(wp, 1.0);

    gl_Position = uViewProj * vec4(wp, 1.0);
    if (uRetro > 0.5 && gl_Position.w > 0.5) {
      vec2 grid = vec2(110.0, 80.0);
      gl_Position.xy = floor(gl_Position.xy / gl_Position.w * grid + 0.5) / grid * gl_Position.w;
    }
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  in float vKind;
  in float vHeightFactor;
  in float vHueShift;
  in vec4 vLightSpacePos;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  uniform float uClipY;
  uniform float uClipSign;
  uniform sampler2D uShadowMap;
  uniform sampler2D uSkyLUT;

  out vec4 fragColor;

  ${ATMOSPHERE_GLSL}

  float calcShadow(vec4 lightPos, vec3 N) {
    vec3 proj = lightPos.xyz / lightPos.w;
    proj = proj * 0.5 + 0.5;
    if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) return 1.0;
    float bias = max(0.0025 * (1.0 - dot(N, uSunDir)), 0.0007);
    float pcf = texture(uShadowMap, proj.xy).r;
    return (proj.z - bias > pcf) ? 0.35 : 1.0;
  }

  void main() {
    if (uClipSign > 0.5 && vWorldPos.y < uClipY) discard;

    vec3 N = ps1Normal(normalize(vWorldNormal), vWorldPos, uCamPos);
    if (!gl_FrontFacing && vKind < 1.5) N = -N;
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 L = normalize(uSunDir);

    vec3 albedo;
    float translucency = 0.0;
    float ao = 1.0;

    if (vKind < 0.5) {
      // Sculpted cedar/pine trunk bark
      albedo = mix(vec3(0.11, 0.065, 0.040), vec3(0.18, 0.11, 0.065), vHueShift);
      ao = 0.65 + 0.35 * vHeightFactor;
    } else if (vKind < 1.5) {
      // Stylized-realistic coastal pine/cypress foliage
      vec3 deepPine = vec3(0.032, 0.088, 0.038);
      vec3 warmOlive = vec3(0.078, 0.155, 0.048);
      vec3 emerald = vec3(0.038, 0.125, 0.055);
      albedo = mix(deepPine, mix(warmOlive, emerald, vHueShift), 0.35 + 0.65 * vHeightFactor);
      translucency = 0.38;
      ao = 0.55 + 0.45 * vHeightFactor;
    } else if (vKind > 2.5) {
      // цветы: белые, жёлтые и розовые
      albedo = vHueShift < 0.34 ? vec3(0.75, 0.75, 0.68) : vHueShift < 0.67 ? vec3(0.9, 0.55, 0.03) : vec3(0.75, 0.12, 0.32);
      translucency = 0.5;
    } else {
      // Realistic meadow grass cluster (dark moss base -> sunlit fresh blade tips)
      vec3 rootCol = vec3(0.030, 0.065, 0.022);
      vec3 tipCol = mix(vec3(0.095, 0.185, 0.042), vec3(0.145, 0.205, 0.052), vHueShift);
      albedo = mix(rootCol, tipCol, vHeightFactor);
      translucency = 0.55 * vHeightFactor;
      ao = 0.45 + 0.55 * vHeightFactor;
    }

    vec3 sunCol = getSunDirectColor(L) * uSunIntensity * 0.14;
    vec3 skyAmb = sampleSkyLUT(uSkyLUT, vec3(0.0, 0.45, 0.0)) * 0.58;
    vec3 groundAmb = vec3(0.04, 0.055, 0.03) * clamp(L.y * 2.0 + 0.3, 0.15, 1.0);

    float shadow = uPS1 > 0.5 ? 1.0 : calcShadow(vLightSpacePos, N);
    float NdotL = max(dot(N, L), 0.0);

    // Subsurface foliage glow when sun shines through leaves/grass blades
    float backLit = max(dot(V, -L), 0.0);
    float sss = backLit * backLit * translucency;

    vec3 ambient = albedo * mix(groundAmb, skyAmb, N.y * 0.5 + 0.5) * ao;
    vec3 direct = albedo * (NdotL + sss) * sunCol * shadow;

    // Subtle specular sheen on waxy pine needles / blades
    vec3 H = normalize(L + V);
    float specDot = max(dot(N, H), 0.0);
    float spec = specDot * specDot * specDot * specDot * 0.06 * shadow * NdotL;
    vec3 color = ambient + direct + sunCol * spec;

    color = applyAerialPerspective(color, uCamPos, vWorldPos, L, uSunIntensity, uSkyLUT);
    fragColor = vec4(color, 1.0);
  }`;

  return createProgram(gl, vs, fs, 'foliage');
}

export function createFoliageShadowProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPosition;
  layout(location = 3) in vec4 aInstPosScale;
  layout(location = 4) in vec4 aInstRotTint;

  uniform mat4 uLightSpaceMatrix;

  void main() {
    float s = aInstPosScale.w;
    float cy = cos(aInstRotTint.x);
    float sy = sin(aInstRotTint.x);
    vec3 lp = aPosition * s;
    vec3 p = vec3(lp.x * cy - lp.z * sy, lp.y, lp.x * sy + lp.z * cy);
    gl_Position = uLightSpaceMatrix * vec4(aInstPosScale.xyz + p, 1.0);
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;
  void main() {}`;

  return createProgram(gl, vs, fs, 'foliageShadow');
}
