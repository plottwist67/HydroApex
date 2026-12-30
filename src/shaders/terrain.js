// Procedural Terrain Shader with Triplanar Albedo + Normal Mapping, Shadows & Sky LUT
import { createProgram } from '../gl/context.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';

export function createTerrainProgram(gl) {
  const vs = /* glsl */ `#version 300 es
  precision highp float;

  layout(location = 0) in vec3 aPosition;
  layout(location = 1) in vec3 aNormal;
  layout(location = 2) in float aAO;

  uniform mat4 uViewProj;
  uniform mat4 uLightSpaceMatrix;

  out vec3 vWorldPos;
  out vec3 vWorldNormal;
  out float vAO;
  out vec4 vLightSpacePos;

  uniform float uRetro;
  void main() {
    vWorldPos = aPosition;
    vWorldNormal = normalize(aNormal);
    vAO = aAO;
    vLightSpacePos = uLightSpaceMatrix * vec4(aPosition, 1.0);
    gl_Position = uViewProj * vec4(aPosition, 1.0);
    if (uRetro > 0.5 && gl_Position.w > 0.5) {
      vec2 grid = vec2(110.0, 80.0);
      gl_Position.xy = floor(gl_Position.xy / gl_Position.w * grid + 0.5) / grid * gl_Position.w;
    }
  }`;

  const fs = /* glsl */ `#version 300 es
  precision highp float;

  in vec3 vWorldPos;
  in vec3 vWorldNormal;
  in float vAO;
  in vec4 vLightSpacePos;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  uniform float uTime;
  uniform float uClipY;
  uniform float uClipSign; // 0 = no clip, +1 = keep y >= uClipY
  uniform float uPhenomenal;

  uniform sampler2D uRockAlbedo;
  uniform sampler2D uRockNormal;
  uniform sampler2D uGrassAlbedo;
  uniform sampler2D uGrassNormal;
  uniform sampler2D uSandAlbedo;
  uniform sampler2D uSandNormal;
  uniform sampler2D uShadowMap;
  uniform sampler2D uSkyLUT;

  out vec4 fragColor;

  ${ATMOSPHERE_GLSL}

  vec3 getTriplanarWeights(vec3 n) {
    vec3 w = abs(n);
    w = w * w * w;
    w = w * w; // ^6 without pow(0.0) NaN risk
    return w / max(w.x + w.y + w.z, 1e-5);
  }

  vec4 sampleTriplanar(sampler2D tex, vec3 pos, vec3 w, float scale) {
    vec4 cx = texture(tex, pos.zy * scale);
    vec4 cy = texture(tex, pos.xz * scale);
    vec4 cz = texture(tex, pos.xy * scale);
    return cx * w.x + cy * w.y + cz * w.z;
  }

  vec3 sampleTriplanarNormal(sampler2D normTex, vec3 pos, vec3 geomN, vec3 w, float scale, float strength) {
    vec3 tnx = texture(normTex, pos.zy * scale).xyz * 2.0 - 1.0;
    vec3 tny = texture(normTex, pos.xz * scale).xyz * 2.0 - 1.0;
    vec3 tnz = texture(normTex, pos.xy * scale).xyz * 2.0 - 1.0;

    tnx.xy *= strength;
    tny.xy *= strength;
    tnz.xy *= strength;

    vec3 nx = vec3(0.0, tnx.y, tnx.x);
    vec3 ny = vec3(tny.x, 0.0, tny.y);
    vec3 nz = vec3(tnz.x, tnz.y, 0.0);

    return normalize(geomN + nx * w.x + ny * w.y + nz * w.z);
  }

  float calcShadow(vec4 lightPos, vec3 N) {
    vec3 proj = lightPos.xyz / lightPos.w;
    proj = proj * 0.5 + 0.5;
    if (proj.z > 1.0 || proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0) {
      return 1.0;
    }
    float bias = max(0.0022 * (1.0 - dot(N, uSunDir)), 0.0006);
    vec2 texelSize = 1.0 / vec2(textureSize(uShadowMap, 0));
    float shadow = 0.0;
    if (uPhenomenal > 0.5) {
      // 9-tap soft PCF shadows
      for (int x = -1; x <= 1; x++) {
        for (int y = -1; y <= 1; y++) {
          float pcfDepth = texture(uShadowMap, proj.xy + vec2(float(x), float(y)) * texelSize * 1.25).r;
          shadow += (proj.z - bias > pcfDepth) ? 0.0 : 1.0;
        }
      }
      return shadow / 9.0;
    }
    // Fast 5-tap rotated PCF
    vec2 offs[5] = vec2[5](vec2(0.0), vec2(-1.0, -1.0), vec2(1.0, -1.0), vec2(-1.0, 1.0), vec2(1.0, 1.0));
    for (int i = 0; i < 5; i++) {
      float pcfDepth = texture(uShadowMap, proj.xy + offs[i] * texelSize).r;
      shadow += (proj.z - bias > pcfDepth) ? 0.0 : 1.0;
    }
    return shadow * 0.2;
  }

  void main() {
    if (uClipSign > 0.5 && vWorldPos.y < uClipY) {
      discard;
    }

    vec3 geomN = normalize(vWorldNormal);
    vec3 w = getTriplanarWeights(geomN);

    float h = vWorldPos.y;
    float slope = 1.0 - clamp(geomN.y, 0.0, 1.0);

    float sandMask = (1.0 - smoothstep(2.0, 6.5, h)) * (1.0 - smoothstep(0.18, 0.45, slope));
    float grassMask = smoothstep(2.2, 6.0, h) * (1.0 - smoothstep(26.0, 44.0, h)) * (1.0 - smoothstep(0.24, 0.52, slope));
    float rockMask = clamp(1.0 - sandMask - grassMask, 0.0, 1.0);
    float totalM = max(sandMask + grassMask + rockMask, 1e-4);
    sandMask /= totalM;
    grassMask /= totalM;
    rockMask /= totalM;

    vec3 albedo = vec3(0.0);
    vec3 N = vec3(0.0);

    if (sandMask > 0.01) {
      vec4 sandA = sampleTriplanar(uSandAlbedo, vWorldPos, w, 0.11);
      vec3 sandN = sampleTriplanarNormal(uSandNormal, vWorldPos, geomN, w, 0.11, 0.4);
      albedo += sandA.rgb * sandMask;
      N += sandN * sandMask;
    }
    if (grassMask > 0.01) {
      vec4 grassA = sampleTriplanar(uGrassAlbedo, vWorldPos, w, 0.085);
      vec3 grassN = sampleTriplanarNormal(uGrassNormal, vWorldPos, geomN, w, 0.085, 0.55);
      albedo += grassA.rgb * grassMask;
      N += grassN * grassMask;
    }
    if (rockMask > 0.01) {
      vec4 rockA = mix(
        sampleTriplanar(uRockAlbedo, vWorldPos, w, 0.055),
        sampleTriplanar(uRockAlbedo, vWorldPos + vec3(17.3, 4.1, 9.2), w, 0.016),
        0.35
      );
      vec3 rockN = sampleTriplanarNormal(uRockNormal, vWorldPos, geomN, w, 0.055, 0.85);
      albedo += rockA.rgb * rockMask;
      N += rockN * rockMask;
    }

    albedo = pow(max(albedo, vec3(1e-4)), vec3(2.2));
    N = normalize(N + vec3(0.0, 1e-4, 0.0));

    float wetness = 1.0 - smoothstep(-0.3, 1.85, h);
    albedo *= mix(1.0, 0.52, wetness);

    if (h < 0.0) {
      float subDepth = clamp(-h * 0.14, 0.0, 1.0);
      albedo = mix(albedo, vec3(0.015, 0.065, 0.085), subDepth);
      if (uPhenomenal > 0.5 && h > -6.5) {
        // Animated underwater caustics on shallow seabed
        vec2 cuv = vWorldPos.xz * 0.22;
        float c1 = sin(cuv.x * 2.1 + uTime * 1.9 + sin(cuv.y * 1.7 - uTime * 1.4));
        float c2 = sin(cuv.y * 2.4 - uTime * 1.6 + sin(cuv.x * 2.0 + uTime * 1.2));
        float caustics = smoothstep(0.55, 0.98, abs(c1 * c2)) * (1.0 - smoothstep(0.0, 6.5, -h));
        albedo += vec3(0.06, 0.14, 0.13) * caustics;
      }
    }

    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 sunCol = getSunDirectColor(uSunDir) * uSunIntensity * 0.14;
    vec3 skyAmb = sampleSkyLUT(uSkyLUT, vec3(0.0, 0.45, 0.0)) * 0.55;
    vec3 groundAmb = vec3(0.08, 0.09, 0.07) * clamp(uSunDir.y * 2.0 + 0.3, 0.1, 1.0);

    float shadow = uPS1 > 0.5 ? 1.0 : calcShadow(vLightSpacePos, geomN);
    N = ps1Normal(N, vWorldPos, uCamPos);
    float NdotL = max(dot(N, uSunDir), 0.0);

    vec3 H = normalize(uSunDir + V);
    float NdotH = max(dot(N, H), 0.0);
    float specPow = mix(18.0, 96.0, wetness);
    float spec = pow(max(NdotH, 1e-5), specPow) * mix(0.04, 0.38, wetness);

    vec3 ambient = albedo * mix(groundAmb, skyAmb, N.y * 0.5 + 0.5) * vAO;
    vec3 direct = (albedo * NdotL + vec3(spec) * NdotL) * sunCol * shadow;
    vec3 color = ambient + direct;

    color = applyAerialPerspective(color, uCamPos, vWorldPos, uSunDir, uSunIntensity, uSkyLUT);
    fragColor = vec4(color, 1.0);
  }`;

  return createProgram(gl, vs, fs, 'terrain');
}
