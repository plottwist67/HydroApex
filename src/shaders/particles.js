// GPU Particle System via WebGL2 Transform Feedback + Instanced Billboard Rendering
import { createProgram } from '../gl/context.js';
import { ATMOSPHERE_GLSL } from './atmosphere.js';

export const MAX_GPU_PARTICLES = 3072;

export function createGPUParticleSystem(gl) {
  // 1. Transform Feedback Update Program (no rasterization)
  const updateVS = /* glsl */ `#version 300 es
  precision highp float;

  layout(location = 0) in vec4 aPosLife;    // xyz = world pos, w = remaining life
  layout(location = 1) in vec4 aVelMaxLife; // xyz = vel, w = max life
  layout(location = 2) in vec4 aProps;      // x = size, y = seed, z = type (0=spray,1=wakeFoam), w = alphaScale

  out vec4 vPosLife;
  out vec4 vVelMaxLife;
  out vec4 vProps;

  uniform float uDt;
  uniform float uTime;
  uniform int uFrame;
  uniform int uSpawnStart;
  uniform int uSpawnCount;
  uniform int uActiveEmitters;
  uniform vec4 uEmitterPos[8];   // xyz = pos, w = rateWeight/spread
  uniform vec4 uEmitterVel[8];   // xyz = base velocity, w = speedJitter
  uniform vec4 uEmitterProps[8]; // x = size, y = life, z = type, w = intensity

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  vec3 hash31(float p) {
    vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xxy + p3.yzz) * p3.zyx);
  }

  // Approximate wave surface height on GPU for particle splash interaction
  float approxWaveY(vec2 xz, float t) {
    float w1 = sin(0.13 * (0.88 * xz.x + 0.47 * xz.y) - 0.87 * t) * 1.4;
    float w2 = sin(0.20 * (0.45 * xz.x + 0.89 * xz.y) - 1.15 * t) * 0.85;
    return w1 + w2;
  }

  void main() {
    vec4 posLife = aPosLife;
    vec4 velMax = aVelMaxLife;
    vec4 props = aProps;

    int id = gl_VertexID;
    bool inSpawnWindow = false;
    if (uSpawnCount > 0 && uActiveEmitters > 0) {
      int endIdx = uSpawnStart + uSpawnCount;
      if (endIdx <= ${MAX_GPU_PARTICLES}) {
        inSpawnWindow = (id >= uSpawnStart && id < endIdx);
      } else {
        inSpawnWindow = (id >= uSpawnStart || id < (endIdx - ${MAX_GPU_PARTICLES}));
      }
    }

    if (inSpawnWindow) {
      float seedBase = float(id) * 0.371 + float(uFrame) * 1.913;
      vec3 r = hash31(seedBase);
      int emIdx = clamp(int(floor(r.x * float(uActiveEmitters))), 0, max(uActiveEmitters - 1, 0));

      vec4 ePos = uEmitterPos[emIdx];
      vec4 eVel = uEmitterVel[emIdx];
      vec4 eProp = uEmitterProps[emIdx];

      vec3 jitter = (hash31(seedBase + 7.13) - 0.5) * 2.0;
      posLife.xyz = ePos.xyz + jitter * ePos.w;
      float life = eProp.y * (0.65 + 0.7 * r.y);
      posLife.w = life;

      velMax.xyz = eVel.xyz + jitter * eVel.w;
      velMax.w = life;

      props.x = eProp.x * (0.75 + 0.6 * r.z);
      props.y = r.x;
      props.z = eProp.z;
      props.w = eProp.w;
    } else if (posLife.w > 0.0) {
      float dt = min(uDt, 0.05);
      posLife.w -= dt;

      if (props.z < 0.5) {
        // Water spray droplets: gravity + air drag + surface splash bounce
        velMax.y -= 13.5 * dt;
        velMax.xyz *= exp(-1.15 * dt);
        posLife.xyz += velMax.xyz * dt;
        props.x += dt * 0.35; // mist expands

        float wy = approxWaveY(posLife.xz, uTime);
        if (posLife.y < wy) {
          posLife.y = wy + 0.05;
          velMax.y = abs(velMax.y) * 0.18;
          velMax.xz *= 0.5;
          props.z = 1.0; // turns into surface foam
          posLife.w = min(posLife.w, 0.55);
        }
      } else {
        // Wake foam / mist drifting on water surface
        velMax.xyz *= exp(-2.8 * dt);
        posLife.xyz += velMax.xyz * dt;
        float wy = approxWaveY(posLife.xz, uTime);
        posLife.y = mix(posLife.y, wy + 0.08, clamp(dt * 10.0, 0.0, 1.0));
        props.x += dt * 0.6;
      }
    }

    vPosLife = posLife;
    vVelMaxLife = velMax;
    vProps = props;
  }`;

  const updateFS = /* glsl */ `#version 300 es
  precision highp float;
  out vec4 dummy;
  void main() { dummy = vec4(0.0); }`;

  const updateProg = createProgram(
    gl,
    updateVS,
    updateFS,
    'gpuParticlesUpdate',
    ['vPosLife', 'vVelMaxLife', 'vProps']
  );

  // 2. Instanced Billboard Render Program
  const renderVS = /* glsl */ `#version 300 es
  precision highp float;

  layout(location = 0) in vec2 aQuadCorner; // (-1..1) quad vertex
  layout(location = 1) in vec4 aPosLife;
  layout(location = 2) in vec4 aVelMaxLife;
  layout(location = 3) in vec4 aProps;

  uniform mat4 uViewProj;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;

  out vec2 vUv;
  out float vAlpha;
  out float vType;
  out float vSeed;
  out vec3 vWorldPos;

  void main() {
    float life = aPosLife.w;
    if (life <= 0.0) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vAlpha = 0.0;
      vUv = vec2(0.0);
      vType = 0.0;
      vSeed = 0.0;
      vWorldPos = vec3(0.0);
      return;
    }

    float maxLife = max(aVelMaxLife.w, 0.01);
    float ageNorm = 1.0 - clamp(life / maxLife, 0.0, 1.0);
    float fadeIn = smoothstep(0.0, 0.12, ageNorm);
    float fadeOut = 1.0 - smoothstep(0.35, 1.0, ageNorm);
    vAlpha = fadeIn * fadeOut * aProps.w;
    // брызги прямо перед камерой почти прозрачны
    vAlpha *= smoothstep(5.0, 14.0, (uViewProj * vec4(aPosLife.xyz, 1.0)).w);
    vType = aProps.z;
    vSeed = aProps.y;

    float size = aProps.x * (0.65 + ageNorm * 0.85);
    vec3 worldPos = aPosLife.xyz + (uCamRight * aQuadCorner.x + uCamUp * aQuadCorner.y) * size;
    vWorldPos = worldPos;
    vUv = aQuadCorner * 0.5 + 0.5;
    gl_Position = uViewProj * vec4(worldPos, 1.0);
  }`;

  const renderFS = /* glsl */ `#version 300 es
  precision highp float;

  in vec2 vUv;
  in float vAlpha;
  in float vType;
  in float vSeed;
  in vec3 vWorldPos;

  uniform vec3 uCamPos;
  uniform vec3 uSunDir;
  uniform float uSunIntensity;
  uniform sampler2D uSkyLUT;
  uniform vec3 uTint;

  out vec4 fragColor;

  ${ATMOSPHERE_GLSL}

  void main() {
    if (vAlpha <= 0.005) discard;

    vec2 p = vUv * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (max(abs(p.x), abs(p.y)) > 0.7) discard;

    float soft = 0.7;
    float sparkle = 0.85 + 0.25 * sin(vSeed * 42.0 + p.x * 5.0);

    vec3 sunCol = getSunDirectColor(uSunDir) * uSunIntensity * 0.15;
    vec3 skyCol = sampleSkyLUT(uSkyLUT, vec3(0.0, 0.45, 0.0)) * 0.65;
    vec3 sprayColor = mix(vec3(0.75, 0.88, 0.94), vec3(1.0), 0.55) * (sunCol * 0.7 + skyCol * 0.75);

    sprayColor = applyAerialPerspective(sprayColor, uCamPos, vWorldPos, uSunDir, uSunIntensity, uSkyLUT);
    if (vType > 0.005 && vType < 0.5) sprayColor *= uTint;
    float alpha = clamp(soft * vAlpha * sparkle * mix(0.55, 0.35, vType), 0.0, 0.85);
    fragColor = vec4(sprayColor, alpha);
  }`;

  const renderProg = createProgram(gl, renderVS, renderFS, 'gpuParticlesRender');

  // Create ping-pong buffers & VAOs
  const initPosLife = new Float32Array(MAX_GPU_PARTICLES * 4); // life = 0 initially
  const initVelMax = new Float32Array(MAX_GPU_PARTICLES * 4);
  const initProps = new Float32Array(MAX_GPU_PARTICLES * 4);

  const quadData = new Float32Array([
    -1, -1,
     1, -1,
    -1,  1,
     1,  1,
  ]);
  const quadVBO = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
  gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);

  const buffers = [0, 1].map(() => {
    const posLifeVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posLifeVBO);
    gl.bufferData(gl.ARRAY_BUFFER, initPosLife, gl.DYNAMIC_COPY);

    const velMaxVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, velMaxVBO);
    gl.bufferData(gl.ARRAY_BUFFER, initVelMax, gl.DYNAMIC_COPY);

    const propsVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, propsVBO);
    gl.bufferData(gl.ARRAY_BUFFER, initProps, gl.DYNAMIC_COPY);

    // Update VAO (read attributes 0, 1, 2 per vertex)
    const updateVAO = gl.createVertexArray();
    gl.bindVertexArray(updateVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, posLifeVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, velMaxVBO);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, propsVBO);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);

    // Render VAO (quad corner at loc 0, instanced particle attributes at 1, 2, 3)
    const renderVAO = gl.createVertexArray();
    gl.bindVertexArray(renderVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVBO);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, posLifeVBO);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, velMaxVBO);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);

    gl.bindBuffer(gl.ARRAY_BUFFER, propsVBO);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(3, 1);

    // Transform Feedback object writing into these VBOs
    const tf = gl.createTransformFeedback();
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, tf);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, posLifeVBO);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 1, velMaxVBO);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 2, propsVBO);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);

    return { posLifeVBO, velMaxVBO, propsVBO, updateVAO, renderVAO, tf };
  });

  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);

  let readIdx = 0;
  let spawnCursor = 0;
  let frame = 0;
  let aliveTimer = 0;

  return {
    update(dt, time, emitters) {
      const writeIdx = 1 - readIdx;
      const src = buffers[readIdx];
      const dst = buffers[writeIdx];

      const activeCount = Math.min(emitters.length, 8);
      let totalSpawn = 0;
      for (let i = 0; i < activeCount; i++) {
        totalSpawn += (emitters[i].count | 0);
      }

      if (totalSpawn > 0) {
        aliveTimer = 2.0;
      } else {
        aliveTimer = Math.max(0, aliveTimer - dt);
        if (aliveTimer <= 0) return;
      }

      const posArr = new Float32Array(32);
      const velArr = new Float32Array(32);
      const propArr = new Float32Array(32);

      for (let i = 0; i < activeCount; i++) {
        const e = emitters[i];
        posArr[i * 4 + 0] = e.pos[0];
        posArr[i * 4 + 1] = e.pos[1];
        posArr[i * 4 + 2] = e.pos[2];
        posArr[i * 4 + 3] = e.posJitter ?? 0.35;

        velArr[i * 4 + 0] = e.vel[0];
        velArr[i * 4 + 1] = e.vel[1];
        velArr[i * 4 + 2] = e.vel[2];
        velArr[i * 4 + 3] = e.velJitter ?? 2.2;

        propArr[i * 4 + 0] = e.size ?? 0.65;
        propArr[i * 4 + 1] = e.life ?? 1.25;
        propArr[i * 4 + 2] = e.type ?? 0.0;
        propArr[i * 4 + 3] = e.intensity ?? 1.0;
      }
      totalSpawn = Math.min(totalSpawn, 160);

      gl.useProgram(updateProg.program);
      const u = updateProg.uniforms;
      gl.uniform1f(u.uDt, dt);
      gl.uniform1f(u.uTime, time);
      gl.uniform1i(u.uFrame, frame++);
      gl.uniform1i(u.uSpawnStart, spawnCursor);
      gl.uniform1i(u.uSpawnCount, totalSpawn);
      gl.uniform1i(u.uActiveEmitters, activeCount);
      if (activeCount > 0) {
        gl.uniform4fv(u.uEmitterPos, posArr);
        gl.uniform4fv(u.uEmitterVel, velArr);
        gl.uniform4fv(u.uEmitterProps, propArr);
      }

      spawnCursor = (spawnCursor + totalSpawn) % MAX_GPU_PARTICLES;

      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindVertexArray(src.updateVAO);
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, dst.tf);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, MAX_GPU_PARTICLES);
      gl.endTransformFeedback();
      gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
      gl.bindVertexArray(null);
      gl.disable(gl.RASTERIZER_DISCARD);

      readIdx = writeIdx;
    },

    render(viewProj, camPos, camRight, camUp, sunDir, sunIntensity, skyLUT) {
      if (aliveTimer <= 0) return;
      const buf = buffers[readIdx];
      gl.useProgram(renderProg.program);
      const u = renderProg.uniforms;
      gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
      gl.uniform3fv(u.uCamRight, camRight);
      gl.uniform3fv(u.uCamUp, camUp);
      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform3fv(u.uSunDir, sunDir);
      gl.uniform1f(u.uSunIntensity, sunIntensity);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, skyLUT);
      gl.uniform1i(u.uSkyLUT, 0);
      gl.uniform3fv(u.uTint, this.tint || [1, 1, 1]);

      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);

      gl.bindVertexArray(buf.renderVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, MAX_GPU_PARTICLES);
      gl.bindVertexArray(null);

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    },
  };
}
