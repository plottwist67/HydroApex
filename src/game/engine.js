// Main WebGL2 Rendering Pipeline & Game State Engine
import { mat4, vec3, clamp, lerp } from '../math.js';
import { initWebGL2, createFramebuffer, createShadowFramebuffer, deleteFramebuffer } from '../gl/context.js';
import { generateProceduralTextures } from '../gl/textures.js';
import { createSkyProgram, createSkyBaker } from '../shaders/atmosphere.js';
import { createTerrainProgram } from '../shaders/terrain.js';
import { createWaterProgram } from '../shaders/water.js';
import { createBoatProgram, createShadowDepthProgram } from '../shaders/boat.js';
import { createFoliageProgram, createFoliageShadowProgram } from '../shaders/foliage.js';
import { createGPUParticleSystem } from '../shaders/particles.js';
import { createPostProgram } from '../shaders/post.js';
import { createTerrainWorld, WORLD_HALF_SIZE } from '../world/terrain.js';
import { createFoliageWorld } from '../world/foliage.js';
import { createEnvProps } from '../world/envProps.js';
import { createWaterMesh } from '../world/waterMesh.js';
import { createSpeedboatMesh, createBuoyMesh, createModelMesh, createMonsterMesh } from '../world/boatModel.js';
import { createDemonMesh, createWingMesh, createDemonBoatMesh } from '../world/demonModel.js';
import { MINE } from '../world/userModels.js';
import { COIN, GATE, NITRO, SHIELD } from '../world/userModels.js';
import { WINDMILL } from '../world/windmillData.js';
import { MILL, LANDMARKS } from '../world/mill.js';
import { driveAI } from './ai.js';
import { getWaveUniformArray, evalGerstner } from './waves.js';
import { resolveBoatCollisions, createPickups, updatePickups } from './features.js';
import { BoatBody } from './boatPhysics.js';
import { RaceManager, TOTAL_LAPS, setLaps } from './track.js';
import { TRACK_SAMPLES } from './trackData.js';
import { BOAT_PAINTS, HORROR_BONUS } from './shop.js';
import { BOSS, createDemon, driveDemon, updateDemon } from './boss.js';
import { createBoatFx } from '../shaders/fx.js';
import { SoundEngine } from './audio.js';

export const TIME_PRESETS = {
  dawn: { elevationDeg: 3, azimuthDeg: 95, sunIntensity: 20, exposure: 1.25 },
  morning: { elevationDeg: 24, azimuthDeg: 115, sunIntensity: 22, exposure: 0.98 },
  noon: { elevationDeg: 54, azimuthDeg: 175, sunIntensity: 21, exposure: 0.92 },
  afternoon: { elevationDeg: 36, azimuthDeg: 205, sunIntensity: 22, exposure: 0.95 },
  sunset: { elevationDeg: 11.5, azimuthDeg: 218, sunIntensity: 24, exposure: 1.05 },
  dusk: { elevationDeg: 1.5, azimuthDeg: 250, sunIntensity: 22, exposure: 1.3 },
  night: { elevationDeg: 32, azimuthDeg: 140, sunIntensity: 1.6, exposure: 1.15 },
};

// общий множитель тяги соперников: 1.5 = на 50% сильнее исходного, 1 = исходные
const AI_BOOST = 1.5;
// на телефоне рулить пальцами труднее: у соперников (и босса) на 7% меньше тяги
const AI_NERF = matchMedia('(pointer: coarse)').matches ? 0.93 : 1;

export const DIFFICULTY = {
  easy: { power: 0.86, skill: 0.76, drain: 1, reward: 0.7 },
  normal: { power: 0.97, skill: 0.85, drain: 1, reward: 1 },
  hard: { power: 1.07, skill: 0.92, drain: 0.9, reward: 1.7 },
  expert: { power: 1.12, skill: 0.94, drain: 0.8, reward: 2.3 },
  insane: { power: 1.17, skill: 0.96, drain: 0.72, reward: 3 },
  nightmare: { power: 1.24, skill: 0.975, drain: 0.6, reward: 4.5 },
};

// без мин ехать легче (денег меньше), без щитов труднее (денег чуть больше)
const NO_MINES_REWARD = 0.7;
const NO_SHIELD_REWARD = 1.2;

export class GameEngine {
  constructor(canvas, minimapCanvas, shop, callbacks) {
    this.canvas = canvas;
    this.minimapCanvas = minimapCanvas;
    this.minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;
    this.shop = shop;
    this.cb = callbacks || {};
    this.sound = new SoundEngine();

    const { gl, caps } = initWebGL2(canvas);
    this.gl = gl;
    this.caps = caps;

    // Programs
    this.skyBaker = createSkyBaker(gl, caps.hasColorBufferFloat);
    this.skyDirty = true;
    this.skyProg = createSkyProgram(gl);
    this.terrainProg = createTerrainProgram(gl);
    this.waterProg = createWaterProgram(gl);
    this.boatProg = createBoatProgram(gl);
    this.shadowProg = createShadowDepthProgram(gl);
    this.foliageProg = createFoliageProgram(gl);
    this.foliageShadowProg = createFoliageShadowProgram(gl);
    this.postProg = createPostProgram(gl);
    this.boatFx = createBoatFx(gl);
    this.gpuParticles = createGPUParticleSystem(gl);

    // Assets & World
    this.textures = generateProceduralTextures(gl, caps);
    // PS1: крупные тексели без фильтрации
    for (const tex of Object.values(this.textures)) {
      if (!(tex instanceof WebGLTexture)) continue;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, 2);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }
    this.terrain = createTerrainWorld(gl);
    this.foliage = createFoliageWorld(gl, this.terrain);
    this.envProps = createEnvProps(gl, this.terrain);
    this.waterMesh = createWaterMesh(gl);
    this.boatMesh = createSpeedboatMesh(gl);
    this.buoyMesh = createBuoyMesh(gl);
    this.nitroMesh = createModelMesh(gl, NITRO);
    this.monsterMesh = createMonsterMesh(gl);
    this.demonMesh = createDemonMesh(gl);
    this.wings = [createWingMesh(gl, -1), createWingMesh(gl, 1)];
    this.demonBoatMesh = createDemonBoatMesh(gl);
    this.mineMesh = createModelMesh(gl, MINE);
    // щит целиком фиолетовый: бирюзовую часть модели красим акцентным цветом
    this.shieldMesh = createModelMesh(gl, SHIELD.map((v, i) => (i % 7 === 6 && v === 7 ? 1 : v)));
    const millMeshes = (list) => list.map((m) => ({ color: m.color, mesh: createModelMesh(gl, new Float32Array(m.data)) }));
    this.millTower = millMeshes(WINDMILL.tower);
    this.millBlades = millMeshes(WINDMILL.blades);
    this.coinMesh = createModelMesh(gl, COIN);
    this.gateMesh = createModelMesh(gl, GATE);
    this.emptyVAO = gl.createVertexArray();

    // Framebuffers
    this.shadowFBO = createShadowFramebuffer(gl, 1024);
    this.hdrFBO = null;
    this.reflFBO = null;
    this.qualityScale = 1.0;
    this.contextLost = false;
    this.slowFrames = 0;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.cb.onContextLost?.();
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.skyDirty = true;
    });

    // Wave uniforms
    this.waveUniforms = getWaveUniformArray();

    // Race & Boats
    this.raceManager = new RaceManager();
    const grid = this.raceManager.getStartGrid(4);
    this.player = new BoatBody({
      name: 'Вы',
      isPlayer: true,
      paint: this.shop.getSelectedPaint(),
      x: grid[0].x,
      z: grid[0].z,
      yaw: grid[0].yaw,
    });

    const aiNames = ['Шторм-1', 'Вектор-X', 'Тайфун', 'Акула', 'Молот', 'Призрак', 'Барракуда', 'Комета', 'Гарпун', 'Шквал', 'Кракен'];
    const styles = ['racer', 'rammer', 'blocker', 'collector', 'careful', 'drifter'];
    this.aiBoats = aiNames.map((name, i) => {
      const b = new BoatBody({ name, isPlayer: false, paint: BOAT_PAINTS[1 + (i * 5) % 17], x: grid[0].x, z: grid[0].z, yaw: grid[0].yaw });
      b.style = styles[i % styles.length];
      b.baseLane = ((i % 5) - 2) * 5.5;
      b.laneOffset = b.baseLane;
      return b;
    });

    this.racers = [this.player, ...this.aiBoats];

    this.pickups = createPickups();
    this.demon = createDemon();
    this.shake = 0;

    // State
    this.mode = 'MENU'; // MENU | COUNTDOWN | RACING | PAUSED | FINISHED
    this.randomTime = true;
    this.timePreset = 'sunset';
    this.rollTime();
    this.time = 0;
    this.raceTime = 0;
    this.goAt = this.endAt = 0;
    this.countdownTimer = 0;
    this.lastCountdownInt = 4;
    this.standings = [...this.racers];

    // Input
    this.keys = new Set();
    this.touchInput = { throttle: 0, steer: 0, boost: false };

    // Camera matrices & smoothed chase state
    this.camPos = vec3.create(0, 4, -360);
    this.camTarget = vec3.create(0, 1, -340);
    this.camFollowPos = vec3.create(grid[0].x, 0.3, grid[0].z);
    this.camRight = vec3.create(1, 0, 0);
    this.camUp = vec3.create(0, 1, 0);
    this.camYawSmooth = this.player.yaw;
    this.camWaveSmoothY = 0;
    this.fov = 60 * Math.PI / 180;

    this.viewMat = mat4.create();
    this.projMat = mat4.create();
    this.viewProjMat = mat4.create();
    this.invViewProjMat = mat4.create();
    this.reflViewMat = mat4.create();
    this.reflViewProjMat = mat4.create();
    this.reflInvViewProjMat = mat4.create();
    this.lightViewMat = mat4.create();
    this.lightProjMat = mat4.create();
    this.lightSpaceMat = mat4.create();
    this.modelMat = mat4.create();
    this.mvpMat = mat4.create();

    this.resize();
    this.running = false;
    this.lastFrameTs = 0;
  }

  setDifficulty(key) {
    this.difficulty = DIFFICULTY[key] ? key : 'normal';
    const d = DIFFICULTY[this.difficulty];
    this.aiBoats.forEach((b, i) => { b.power = b.basePower = d.power * AI_BOOST; b.drain = d.drain; b.aiSkill = d.skill + (i % 4) * 0.02; });
  }

  setMatch(m) {
    this.match = { ...m };
    this.allAi ||= this.aiBoats;
    this.aiBoats = this.allAi.slice(0, m.rivals);
    this.racers = [this.player, ...this.aiBoats];
    this.standings = [...this.racers];
    setLaps(m.laps);
    this.setDifficulty(m.difficulty);
    this.pickups = this.makePickups();
  }

  makePickups() {
    const m = this.match || { bonuses: 1, mines: 1 };
    // переключатель убирает только щиты; нитро и монеты на карте всегда
    return createPickups().filter((p) => (p.type === 'mine' ? m.mines : p.type === 'shield' ? m.bonuses : true));
  }

  rewardMult() {
    const m = this.match;
    return DIFFICULTY[m.difficulty].reward * (m.laps / 2) * (0.5 + m.rivals / 6) * (this.horror ? HORROR_BONUS : 1)
      * (m.mines ? 1 : NO_MINES_REWARD) * (m.bonuses ? 1 : NO_SHIELD_REWARD);
  }

  setHorror(on) {
    this.monster = null;
    this.horror = on;
    this.skyDirty = true;
    this.canvas.style.imageRendering = on || this.gfx?.retro ? 'pixelated' : 'auto';
    this.resize(true);
  }

  rollTime() {
    const keys = Object.keys(TIME_PRESETS).filter((k) => k !== this.timePreset);
    this.timePreset = keys[Math.floor(Math.random() * keys.length)];
    this.skyDirty = true;
  }

  setGraphics(g) {
    const gl = this.gl;
    this.gfx = g;
    for (const tex of Object.values(this.textures)) {
      if (!(tex instanceof WebGLTexture)) continue;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, g.retro ? 2 : 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, g.retro ? gl.NEAREST_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, g.retro ? gl.NEAREST : gl.LINEAR);
    }
    for (const p of [this.terrainProg, this.boatProg, this.foliageProg, this.waterProg]) {
      gl.useProgram(p.program);
      gl.uniform1f(gl.getUniformLocation(p.program, 'uRetro'), g.retro ? 1 : 0);
      gl.uniform1f(gl.getUniformLocation(p.program, 'uPS1'), g.retro ? 1 : 0);
    }
    gl.deleteTexture(this.shadowFBO.depthTex);
    gl.deleteFramebuffer(this.shadowFBO.fbo);
    this.shadowFBO = createShadowFramebuffer(gl, Math.min(g.shadows, gl.getParameter(gl.MAX_TEXTURE_SIZE)));
    this.canvas.style.imageRendering = g.retro ? 'pixelated' : 'auto';
    this.resize(true);
  }

  setTimePreset(presetKey) {
    this.randomTime = presetKey === 'random';
    if (this.randomTime) this.rollTime();
    if (TIME_PRESETS[presetKey]) {
      this.timePreset = presetKey;
      this.skyDirty = true;
    }
  }

  applyUpgrades() {
    const p = this.player, lv = (id) => (this.net ? 3 : this.shop.level(id)); // онлайн все на максимуме
    p.power = 1 + 0.04 * lv('engine');
    p.drain = 1 - 0.15 * lv('tank');
    p.shieldTime = 7 + 2 * lv('shield');
    p.magnet = 3 * lv('magnet');
  }

  refreshPlayerPaint() {
    this.player.paint = this.shop.getSelectedPaint();
  }

  resize(force = false) {
    // PS1: рендерим ~240 строк и растягиваем без сглаживания
    const h = this.horror ? 240 : this.gfx?.height || 260;
    const w = Math.max(160, Math.round(h * this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)));

    if (!force && this.canvas.width === w && this.canvas.height === h && this.hdrFBO) return;
    this.canvas.width = w;
    this.canvas.height = h;

    const gl = this.gl;
    deleteFramebuffer(gl, this.hdrFBO);
    deleteFramebuffer(gl, this.reflFBO);
    this.hdrFBO = createFramebuffer(gl, w, h, {
      hdr: true,
      hasColorBufferFloat: this.caps.hasColorBufferFloat,
    });
    const reflScale = this.gfx?.phenomenal ? 0.75 : 0.5;
    this.reflFBO = createFramebuffer(gl, Math.max(160, Math.floor(w * reflScale)), Math.max(120, Math.floor(h * reflScale)), {
      hdr: true,
      hasColorBufferFloat: this.caps.hasColorBufferFloat,
    });
  }

  startRace() {
    this.sound.countdown.load(); // заранее, чтобы отсчёт не запаздывал
    // в комнате гонку запускает только хост
    if (this.net && !this.netStarting) return this.returnToMenu();
    this.sound.prepareRace();
    this.applyUpgrades();
    this.boatFx.reset();
    if (this.randomTime) this.rollTime();
    // в хорроре на старте только игрок и демон
    this.boss = !!this.horror && !this.net;
    this.skyDirty = true;
    this.aiBoats = this.net ? this.net.order.filter((b) => b !== this.player)
      : this.boss ? [this.demon] : this.allAi.slice(0, this.match.rivals);
    this.racers = [this.player, ...this.aiBoats];
    setLaps(this.net ? this.net.laps : this.boss ? BOSS.laps : this.match.laps);
    this.bossWon = false;
    this.demon.sink = 0;
    this.demon.mineTimer = this.demon.throwTimer = this.demon.waveCool = undefined;
    this.demon.waveCharge = this.demon.waveOut = 0;
    this.bossPhase = -1;
    const grid = this.raceManager.getStartGrid(this.racers.length);
    this.player.paint = this.shop.getSelectedPaint();
    const order = this.net ? this.net.order : [this.player, ...this.aiBoats];
    order.forEach((b, i) => b.reset(grid[i].x, grid[i].z, grid[i].yaw));
    const g0 = this.raceManager.gates[0];
    for (const b of this.aiBoats) {
      b.startLane = (b.pos[0] - g0.x) * g0.rx + (b.pos[2] - g0.z) * g0.rz;
      b.launch = 0;
    }
    this.gap = 0;
    this.respawnCd = 0;
    this.camYawSmooth = grid[0].yaw;
    vec3.copy(this.camFollowPos, this.player.pos);
    this.camWaveSmoothY = 0;
    this.pickups = this.boss ? createPickups().filter((p) => p.type !== 'coin') : this.makePickups();
    // онлайн: мины и щиты не синхронизируются, поэтому их нет
    if (this.net) this.pickups = this.pickups.filter((p) => p.type === 'nitro' || p.type === 'coin');
    this.shake = 0;
    this.monster = null;
    this.raceTime = 0;
    this.countdownTimer = this.boss ? 6.2 : 3.2; // перед боссом камера показывает демона
    this.lastCountdownInt = 4;
    this.standings = [...this.racers];
    this.mode = 'COUNTDOWN';
    this.cb.onModeChange?.(this.mode);
    this.emitHud(); // чтобы на отсчёте не висели данные прошлой гонки
  }

  // вернуть игрока к последним пройденным воротам носом к следующим
  respawn() {
    if (this.mode !== 'RACING' || this.respawnCd > 0) return;
    const p = this.player, gates = this.raceManager.gates, n = gates.length;
    const last = gates[(p.nextGate + n - 1) % n], next = gates[p.nextGate];
    p.yaw = Math.atan2(next.x - last.x, next.z - last.z);
    p.pos.set([last.x, 0.25, last.z]);
    p.vel.fill(0);
    p.speed = p.spin = p.angularVel = p.throttle = p.steer = p.pitch = p.roll = 0;
    p.ghost = 2.5;
    p.resetDrive();
    this.respawnCd = 3;
    this.camYawSmooth = p.yaw;
    vec3.copy(this.camFollowPos, p.pos);
    this.sound.playTone(520, 0.2, 'triangle', 0.25);
  }

  // игрок проскочил ворота мимо или уехал далеко от них
  missedGate() {
    const p = this.player, gates = this.raceManager.gates, n = gates.length;
    const g = gates[p.nextGate], last = gates[(p.nextGate + n - 1) % n];
    const dx = p.pos[0] - g.x, dz = p.pos[2] - g.z;
    return dx * g.tx + dz * g.tz > 35 || Math.hypot(dx, dz) > Math.hypot(g.x - last.x, g.z - last.z) + 60;
  }

  // онлайн: гонка кончается, когда ты финишировал или все остальные уже на финише
  raceOver() {
    if (!this.net) {
      const bots = this.racers.filter((b) => b !== this.player);
      return this.player.finished || (!this.boss && bots.length > 0 && bots.every((b) => b.finished));
    }
    if (this.net.alone) return true; // соперники вышли посреди гонки
    const others = this.racers.filter((b) => b !== this.player);
    const over = this.player.finished || (others.length > 0 && others.every((b) => b.finished));
    if (!over) return false;
    // секунда на то, чтобы дошли чужие результаты при почти одновременном финише
    this.endAt ||= performance.now() + 1000;
    return performance.now() >= this.endAt;
  }

  emitHud() {
    this.cb.onHudUpdate?.({
      speedKmh: Math.round(Math.max(0, this.player.speed) * 3.6),
      boost: this.player.boost,
      boosting: this.player.boosting,
      shield: this.player.shield,
      drift: this.player.driftDir ? { level: this.player.driftLevel, charge: Math.min(1, this.player.driftCharge / 1.8) } : null,
      turbo: this.player.turbo > 0 ? this.player.turboLevel : 0,
      draft: this.player.draft > 1,
      lap: this.player.lap,
      totalLaps: TOTAL_LAPS,
      place: Math.max(0, this.standings.indexOf(this.player)) + 1,
      totalBoats: this.racers.length,
      raceTime: this.raceTime,
      nextGate: this.player.nextGate,
      totalGates: this.raceManager.gates.length,
      missed: this.mode === 'RACING' && this.missedGate(),
      boss: this.boss ? {
        gap: Math.round(this.gap || 0),
        you: this.progressMeters(this.player) / this.raceLength(),
        demon: this.progressMeters(this.demon) / this.raceLength(),
      } : null,
    });
    this.drawMinimap();
  }

  returnToMenu() {
    this.sound.stopCountdown();
    this.boss = false;
    this.skyDirty = true;
    this.bossWon = false;
    this.boatFx.reset();
    const grid = this.raceManager.getStartGrid(4);
    this.player.paint = this.shop.getSelectedPaint();
    this.player.reset(grid[0].x, grid[0].z, grid[0].yaw);
    this.mode = 'MENU';
    this.cb.onModeChange?.(this.mode);
  }

  togglePause() {
    if (this.net) return; // онлайн нельзя остановить
    if (this.mode === 'RACING') {
      this.mode = 'PAUSED';
      this.cb.onModeChange?.(this.mode);
    } else if (this.mode === 'PAUSED') {
      this.mode = 'RACING';
      this.cb.onModeChange?.(this.mode);
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastFrameTs = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const rawDt = (now - this.lastFrameTs) / 1000;
      const dt = Math.min(rawDt, 0.05);
      this.lastFrameTs = now;
      if (!this.contextLost) {
        if (rawDt > 0.065 && this.gfx?.height > 260) {
          this.slowFrames++;
          if (this.slowFrames > 20) {
            this.cb.onAutoQualityDrop?.();
            this.slowFrames = 0;
          }
        } else {
          this.slowFrames = Math.max(0, this.slowFrames - 1);
        }
        this.step(dt);
        this.render();
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  getPlayerInput() {
    const t = this.touchInput;
    let throttle = t.auto ? (t.brake ? -0.5 : 1) : t.throttle;
    let steer = this.touchInput.steer;
    let boost = this.touchInput.boost;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 0.5;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer += 1;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) boost = true;

    return {
      throttle: clamp(throttle, -0.5, 1.0),
      steer: clamp(steer, -1.0, 1.0),
      boost,
      drift: this.keys.has('Space') || !!t.drift,
    };
  }

  step(dt) {
    this.resize();
    this.sound.syncMusic(this.mode);
    if (this.mode === 'PAUSED') {
      this.sound.updateBoat(0, 0, false, false);
      return;
    }

    this.time += dt;

    if (this.mode === 'MENU' || this.mode === 'SHOP') {
      // Gentle idle bobbing in the bay
      this.player.update(dt, this.time, this.terrain, { throttle: 0, steer: 0, boost: false });
      this.sound.updateBoat(0, 0, false, false);
      if (this.mode === 'SHOP') this.updatePreview(dt);
      else {
        this.updatePreview(dt);
        this.gpuParticles.update(dt, this.time, []);
      }
      this.updateCamera(dt);
      return;
    }
    this.updatePreview(dt);

    if (this.mode === 'COUNTDOWN') {
      this.countdownTimer -= dt;
      const ceilVal = Math.ceil(this.countdownTimer);
      if (ceilVal !== this.lastCountdownInt && ceilVal >= 1 && ceilVal <= 3) {
        this.lastCountdownInt = ceilVal;
        this.sound.playCountdown(false, ceilVal);
        this.cb.onCountdown?.(ceilVal);
      }
      for (const boat of this.racers) {
        if (boat.remote) this.net?.apply(boat, dt, this.time, this.terrain);
        else boat.update(dt, this.time, this.terrain, { throttle: 0, steer: 0, boost: false });
      }
      this.net?.send(this.player);
      resolveBoatCollisions(this.racers);
      if (this.countdownTimer <= 0) {
        this.mode = 'RACING';
        this.sound.playCountdown(true);
        this.cb.onCountdown?.(0);
        this.cb.onModeChange?.(this.mode);
      }
      this.gpuParticles.update(dt, this.time, []);
      this.updateCamera(dt);
      return;
    }

    // RACING or FINISHED
    if (this.mode === 'RACING') {
      // онлайн время считается по часам, иначе на слабом устройстве оно идёт медленнее
      if (this.net) {
        this.goAt ||= performance.now();
        this.raceTime = (performance.now() - this.goAt) / 1000;
      } else this.raceTime += dt;
      this.respawnCd = Math.max(0, this.respawnCd - dt);
    }

    const playerInput = this.mode === 'RACING'
      ? this.getPlayerInput()
      : this.raceManager.computeAIInput(this.player, 0.82, this.time);

    this.player.update(dt, this.time, this.terrain, playerInput);

    this.updateDraft(dt);
    for (const ai of this.aiBoats) {
      if (ai.remote) { this.net?.apply(ai, dt, this.time, this.terrain); continue; }
      ai.launch = Math.min(1, Math.max(0, (this.raceTime - 2) / 6));
      const aiInput = ai.demon ? driveDemon(this.raceManager, ai) : driveAI(this.raceManager, ai, this.player, this.pickups, this.time);
      // отставшие от игрока соперники поднажимают, чтобы гонка не разваливалась
      if (!ai.demon) {
        const behind = (this.player.pos[0] - ai.pos[0]) * Math.sin(ai.yaw) + (this.player.pos[2] - ai.pos[2]) * Math.cos(ai.yaw) > 25;
        ai.power = (ai.basePower || 1) + (behind && this.standings.indexOf(ai) > this.standings.indexOf(this.player) ? 0.14 : 0);
      }
      ai.nerf = AI_NERF;
      ai.update(dt, this.time, this.terrain, aiInput);
    }

    if (this.boss && this.mode === 'RACING') {
      this.gap = this.progressMeters(this.demon) - this.progressMeters(this.player);
      const { phase, events } = updateDemon(this.demon, this.player, this.gap, this.pickups, dt, this.terrain);
      for (const e of events) {
        if (e === 'throw') this.sound.playTone(320, 0.5, 'sawtooth', 0.25);
        if (e === 'charge') this.sound.playTone(70, 1.1, 'square', 0.3);
        if (e === 'wave') { this.sound.playTone(38, 0.6, 'sawtooth', 0.6); this.shake = Math.max(this.shake, 0.35); }
        if (e === 'hit') this.shake = 0.8;
        this.cb.onBossAttack?.(e);
      }
      if (phase !== this.bossPhase) {
        this.bossPhase = phase;
        this.shake = 0.5;
        this.sound.playTone(48, 1.2, 'sawtooth', 0.6);
        this.cb.onBossPhase?.(phase);
      }
    }
    if (this.bossWon) this.demon.sink = Math.min(12, this.demon.sink + dt * 2.2);

    const hit = resolveBoatCollisions(this.racers);
    // в куче одного прохода мало: раздвигаем ещё раз
    resolveBoatCollisions(this.racers);
    if (hit > 3) {
      if (this.shake < 0.1) this.sound.playTone(80, 0.2, 'square', 0.25);
      this.shake = Math.min(0.5, hit * 0.03);
    }
    for (const event of updatePickups(this.pickups, this.net ? [this.player] : this.racers, dt)) {
      if (event === 'coin') {
        this.shop.coins += this.horror ? 25 * HORROR_BONUS : 25;
        this.shop.save();
        this.sound.playCoin();
      } else if (event === 'mine') {
        this.shake = 0.6;
        this.sound.playTone(60, 0.45, 'sawtooth', 0.35);
      } else {
        this.sound.playTone(660, 0.18, 'triangle', 0.25);
      }
      this.cb.onPickup?.(event);
    }

    this.standings = this.raceManager.updateRacers(this.racers, this.raceTime);
    this.net?.send(this.player);

    // Финал битвы с боссом: кто первым пересёк черту
    if (this.boss && this.mode === 'RACING' && (this.player.finished || this.demon.finished)) {
      const won = this.player.finished && (!this.demon.finished || this.player.finishTime <= this.demon.finishTime);
      this.mode = 'FINISHED';
      this.bossWon = won;
      const coins = won ? BOSS.winCoins : BOSS.loseCoins;
      this.shop.coins += coins;
      if (won) this.shop.bossBeaten = true;
      this.shop.save();
      this.shake = 0.9;
      if (won) this.sound.playDemonDie();
      else this.sound.playTone(40, 1.6, 'sawtooth', 0.5);
      this.cb.onRaceFinish?.({ boss: true, won, coins, raceTime: this.raceTime });
      this.cb.onModeChange?.(this.mode);
    }

    // Check if player crossed finish line
    if (this.mode === 'RACING' && this.raceOver()) {
      this.mode = 'FINISHED';
      const place = this.standings.indexOf(this.player) + 1;
      const time = this.player.finished ? this.player.finishTime : this.raceTime;
      const avgLap = time / TOTAL_LAPS;
      const isNewBest = this.player.finished && (this.shop.bestLap === null || avgLap < this.shop.bestLap);
      if (isNewBest) {
        this.shop.bestLap = avgLap;
      }
      const reward = this.shop.awardRaceCoins(place, TOTAL_LAPS, isNewBest, this.net ? (this.match?.bonuses === 0 ? NO_SHIELD_REWARD : 1) : this.rewardMult());
      this.sound.playCoin();
      this.cb.onRaceFinish?.({
        place,
        raceTime: time,
        reward,
        standings: this.standings.map((b, idx) => ({
          place: idx + 1,
          name: b.name,
          isPlayer: b.isPlayer,
          color: b.paint.swatch,
        })),
      });
      this.cb.onModeChange?.(this.mode);
    }

    // Collect GPU particle emitters from all racing boats
    const emitters = [];
    for (const boat of this.racers) {
      const list = boat.getParticleEmitters();
      if (boat.isPlayer) for (const e of list) e.type = 0.01; // метка для цвета брызг игрока
      for (const e of list) {
        if (emitters.length < 8) emitters.push(e);
      }
    }
    const amount = this.gfx?.particles ?? 1;
    for (const e of emitters) e.count = Math.round(e.count * amount);
    this.gpuParticles.update(dt, this.time, emitters);
    this.gpuParticles.tint = this.shop.fxColor('spray');
    this.boatFx.update(dt, this.racers, amount);

    this.sound.updateBoat(this.player.speed, playerInput.throttle, this.player.boosting, this.mode === 'RACING');
    this.updateCamera(dt);

    if (this.mode === 'RACING') this.emitHud();
  }

  // слипстрим: держишься в струе за соперником — получаешь прибавку тяги и нитро
  updateDraft(dt) {
    for (const b of this.racers) {
      const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
      const inside = b.speed > 18 && this.racers.some((o) => {
        if (o === b || o.ghost > 0) return false;
        const dx = o.pos[0] - b.pos[0], dz = o.pos[2] - b.pos[2];
        const ahead = dx * fx + dz * fz;
        return ahead > 6 && ahead < 32 && Math.abs(dx * fz - dz * fx) < 2.5 + ahead * 0.08;
      });
      b.draft = inside ? Math.min(2, (b.draft || 0) + dt) : Math.max(0, (b.draft || 0) - dt * 2);
      if (b.draft > 1) b.boost = Math.min(1, b.boost + dt * 0.08);
    }
  }

  // пройденный путь в метрах по воротам трассы
  progressMeters(boat) {
    const gates = this.raceManager.gates, n = gates.length;
    const len = (i) => Math.hypot(gates[i].x - gates[(i + n - 1) % n].x, gates[i].z - gates[(i + n - 1) % n].z);
    const lapLen = gates.reduce((s, _, i) => s + len(i), 0);
    let done = (boat.lap - 1) * lapLen;
    // ворота 0 замыкают круг
    const next = boat.nextGate || n;
    for (let i = 1; i < next; i++) done += len(i);
    const g = gates[boat.nextGate];
    return Math.max(0, done + len(boat.nextGate) - Math.hypot(boat.pos[0] - g.x, boat.pos[2] - g.z));
  }

  raceLength() {
    const g = this.raceManager.gates;
    return TOTAL_LAPS * g.reduce((s, a, i) => s + Math.hypot(a.x - g[(i + 1) % g.length].x, a.z - g[(i + 1) % g.length].z), 0);
  }

  // мельница на высоком ровном плато у старта, лопасти крутятся по ключам из FBX
  drawWindmill(bu) {
    const gl = this.gl;
    const { keys, duration, hub } = WINDMILL;
    const f = ((this.time % duration) / duration) * (keys.length - 1);
    const i = Math.floor(f);
    const angle = (keys[i] + (keys[Math.min(i + 1, keys.length - 1)] - keys[i]) * (f - i)) * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const base = mat4.create(), local = mat4.create(), blades = mat4.create();
    mat4.fromTRS(base, [MILL.x, this.terrain.getHeightAt(MILL.x, MILL.z) - 0.15, MILL.z], MILL.yaw, 0, 0, 1);
    local.set([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, hub[0], hub[1], hub[2], 1]);
    mat4.multiply(blades, base, local);
    gl.uniform1f(bu.uMetallic, 0.05);
    gl.uniform1f(bu.uClearcoat, 0.15);
    gl.disable(gl.CULL_FACE);
    for (const [model, parts] of [[base, this.millTower], [blades, this.millBlades]]) {
      gl.uniformMatrix4fv(bu.uModel, false, model);
      for (const p of parts) {
        gl.uniform3fv(bu.uHullColor, p.color);
        p.mesh.draw();
      }
    }
    gl.enable(gl.CULL_FACE);
  }

  // Процедурные объекты окружения (маяк, домик мельника, причал, камни, чайки — легко заменяются на свои модели)
  drawEnvProps(bu) {
    const gl = this.gl;
    const { lighthouse, cabin, pier, millYard, rockBatches, seagull, birds } = this.envProps;

    // 1. Двор мельницы (бочки, ящики, забор на плато)
    mat4.fromTRS(this.modelMat, [MILL.x, this.terrain.getHeightAt(MILL.x, MILL.z) - 0.1, MILL.z], MILL.yaw, 0, 0, 1);
    gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
    gl.uniform3fv(bu.uHullColor, [0.36, 0.22, 0.11]);
    gl.uniform3fv(bu.uAccentColor, [0.52, 0.34, 0.16]);
    gl.uniform1f(bu.uMetallic, 0.05);
    gl.uniform1f(bu.uClearcoat, 0.1);
    millYard.draw();

    // 2. Домик мельника рядом с мельницей
    const cab = LANDMARKS.cabin;
    mat4.fromTRS(this.modelMat, [cab.x, this.terrain.getHeightAt(cab.x, cab.z) - 0.15, cab.z], cab.yaw, 0, 0, 1);
    gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
    gl.uniform3fv(bu.uHullColor, [0.82, 0.77, 0.68]);
    gl.uniform3fv(bu.uAccentColor, [0.54, 0.18, 0.10]);
    gl.uniform1f(bu.uMetallic, 0.02);
    gl.uniform1f(bu.uClearcoat, 0.08);
    cabin.draw();

    // 3. Береговой маяк на западном утёсе
    const lh = LANDMARKS.lighthouse;
    mat4.fromTRS(this.modelMat, [lh.x, this.terrain.getHeightAt(lh.x, lh.z) - 0.2, lh.z], lh.yaw, 0, 0, 1);
    gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
    gl.uniform3fv(bu.uHullColor, [0.92, 0.91, 0.88]);
    gl.uniform3fv(bu.uAccentColor, [0.76, 0.11, 0.09]);
    gl.uniform1f(bu.uMetallic, 0.05);
    gl.uniform1f(bu.uClearcoat, 0.2);
    lighthouse.draw();

    // 4. Деревянный причал в бухте у старта
    const pr = LANDMARKS.pier;
    mat4.fromTRS(this.modelMat, [pr.x, -0.2, pr.z], pr.yaw, 0, 0, 1);
    gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
    gl.uniform3fv(bu.uHullColor, [0.34, 0.21, 0.11]);
    gl.uniform3fv(bu.uAccentColor, [0.22, 0.14, 0.08]);
    gl.uniform1f(bu.uMetallic, 0.02);
    gl.uniform1f(bu.uClearcoat, 0.12);
    pier.draw();

    // 5. Кластеры камней Stone.fbx вдоль берегов и скал (3 статических батча)
    mat4.identity(this.modelMat);
    gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
    gl.uniform1f(bu.uMetallic, 0.04);
    gl.uniform1f(bu.uClearcoat, 0.14);
    for (const batch of rockBatches) {
      gl.uniform3fv(bu.uHullColor, batch.color);
      batch.mesh.draw();
    }

    // 6. Парящие чайки над бухтой и островом
    gl.disable(gl.CULL_FACE);
    gl.uniform3fv(bu.uHullColor, [0.94, 0.94, 0.96]);
    gl.uniform1f(bu.uClearcoat, 0.1);
    for (const b of birds) {
      const ang = this.time * b.speed + b.phase;
      const bx = b.cx + Math.cos(ang) * b.radius;
      const bz = b.cz + Math.sin(ang) * b.radius;
      const by = b.y + Math.sin(this.time * 2.4 + b.phase) * 1.4;
      const yaw = b.speed > 0 ? -ang : -ang + Math.PI;
      const bank = b.speed > 0 ? -0.22 : 0.22;
      mat4.fromTRS(this.modelMat, [bx, by, bz], yaw, 0, bank, b.scale);
      gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
      seagull.draw();
    }
    gl.enable(gl.CULL_FACE);
  }

  // предпросмотр в магазине: показываем скин и эффекты, не покупая их
  updatePreview(dt) {
    const p = this.player;
    const pre = this.shop.preview;
    if (this.mode !== 'SHOP') {
      if (!this.previewing) return;
      this.previewing = false;
      this.shop.preview = {};
      p.paint = this.shop.getSelectedPaint();
      p.shield = 0;
      p.boosting = false;
      this.boatFx.reset();
      return;
    }
    this.previewing = true;
    p.paint = BOAT_PAINTS.find((x) => x.id === pre.paint) || this.shop.getSelectedPaint();
    p.shield = pre.shield ? 5 : 0;
    p.boosting = !!pre.nitro;
    const amount = this.gfx?.particles ?? 1;
    this.boatFx.update(dt, [p], amount);
    let emitters = [];
    if (pre.spray) {
      // катер стоит, поэтому брызги считаем как на ходу
      const { speed, inWater } = p;
      p.speed = 30;
      p.inWater = true;
      emitters = p.getParticleEmitters();
      p.speed = speed;
      p.inWater = inWater;
      for (const e of emitters) { e.type = 0.01; e.count = Math.round(e.count * amount); }
      this.gpuParticles.tint = this.shop.fxColor('spray');
    }
    this.gpuParticles.update(dt, this.time, emitters);
  }

  updateCamera(dt) {
    if (this.mode === 'MENU' || this.mode === 'SHOP' || this.mode === 'FINISHED') {
      const orbitAngle = this.time * 0.28 + (this.mode === 'SHOP' ? 0.5 : 0.0);
      const radius = this.mode === 'SHOP' ? 11.2 : 13.5;
      const target = this.bossWon && this.mode === 'FINISHED' ? this.demon.pos : this.player.pos;
      this.camFollowPos[0] = target[0];
      this.camFollowPos[1] = lerp(this.camFollowPos[1], target[1], 1 - Math.exp(-5.0 * dt));
      this.camFollowPos[2] = target[2];

      vec3.set(this.camTarget, this.camFollowPos[0], this.camFollowPos[1] + 0.7, this.camFollowPos[2]);
      vec3.set(
        this.camPos,
        this.camFollowPos[0] + Math.sin(orbitAngle) * radius,
        this.camFollowPos[1] + (this.mode === 'SHOP' ? 3.1 : 3.8),
        this.camFollowPos[2] + Math.cos(orbitAngle) * radius
      );
      this.fov = lerp(this.fov, 54 * Math.PI / 180, clamp(dt * 4, 0, 1));
    } else {
      // Smoothly damped chase camera: eliminates high-frequency wave jitter at 150+ km/h
      // в заносе камера смотрит чуть по ходу движения, и лодка встаёт боком
      let yawDiff = this.player.yaw + (this.player.driftDir || 0) * 0.22 - this.camYawSmooth;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.camYawSmooth += yawDiff * (1 - Math.exp(-5.5 * dt));

      // XZ is locked to the hull: any lag here scales with speed and frame time and reads as shake
      this.camFollowPos[0] = this.player.pos[0];
      this.camFollowPos[2] = this.player.pos[2];
      this.camFollowPos[1] = lerp(this.camFollowPos[1], this.player.pos[1], 1 - Math.exp(-1.6 * dt));

      const speedNorm = clamp(Math.abs(this.player.speed) / 42, 0, 1);
      this.camBoost = lerp(this.camBoost || 0, this.player.boosting || this.player.turbo > 0 ? 1 : 0, 1 - Math.exp(-2.5 * dt));
      const distBack = lerp(12.2, 13.6, speedNorm) + this.camBoost * 0.8;
      const heightUp = lerp(4.1, 4.7, speedNorm);

      const fx = Math.sin(this.camYawSmooth);
      const fz = Math.cos(this.camYawSmooth);

      vec3.set(this.camPos, this.camFollowPos[0] - fx * distBack, this.camFollowPos[1] + heightUp, this.camFollowPos[2] - fz * distBack);
      vec3.set(this.camTarget, this.camFollowPos[0] + fx * 7.5, this.camFollowPos[1] + 1.35, this.camFollowPos[2] + fz * 7.5);

      const targetFov = (lerp(58, 63, speedNorm) + this.camBoost * 4) * Math.PI / 180;
      this.fov = lerp(this.fov, targetFov, 1 - Math.exp(-5.0 * dt));
    }

    // вступление: облёт демона перед стартом
    if (this.boss && this.mode === 'COUNTDOWN' && this.countdownTimer > 3.2) {
      const d = this.demon, k = (this.countdownTimer - 3.2) / 3;
      const a = d.yaw + 0.5 - k * 1.6;
      vec3.set(this.camTarget, d.pos[0], d.pos[1] + 3, d.pos[2]);
      vec3.set(this.camPos, d.pos[0] + Math.sin(a) * (9 + k * 5), d.pos[1] + 2.5 + k * 3, d.pos[2] + Math.cos(a) * (9 + k * 5));
    }

    // тряска при ударах
    this.shake = Math.max(0, (this.shake || 0) - dt * 1.5);
    if (this.shake > 0 && this.mode === 'RACING') {
      const power = this.shake * (this.gfx?.shake ?? 100) / 100;
      this.camPos[0] += (Math.random() - 0.5) * power;
      this.camPos[1] += (Math.random() - 0.5) * power;
    }

    // Compute camera basis vectors for GPU particle billboarding
    const fwd = vec3.create();
    vec3.sub(fwd, this.camTarget, this.camPos);
    vec3.normalize(fwd, fwd);
    const worldUp = vec3.create(0, 1, 0);
    vec3.cross(this.camRight, fwd, worldUp);
    vec3.normalize(this.camRight, this.camRight);
    vec3.cross(this.camUp, this.camRight, fwd);
    vec3.normalize(this.camUp, this.camUp);
  }

  getSunVector() {
    const preset = this.boss ? { elevationDeg: 32, azimuthDeg: 140, sunIntensity: 2.6, exposure: 1.5 } // босс только ночью
      : this.horror ? { elevationDeg: 9, azimuthDeg: 250, sunIntensity: 9, exposure: 1.3 }
      : TIME_PRESETS[this.timePreset] || TIME_PRESETS.sunset;
    const el = preset.elevationDeg * Math.PI / 180;
    const az = preset.azimuthDeg * Math.PI / 180;
    return {
      dir: new Float32Array([
        Math.cos(el) * Math.sin(az),
        Math.sin(el),
        Math.cos(el) * Math.cos(az),
      ]),
      intensity: preset.sunIntensity,
      exposure: preset.exposure,
    };
  }

  render() {
    const gl = this.gl;
    const unbindTextures = () => {
      for (let i = 0; i < 8; i++) {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
    };

    const { dir: sunDir, intensity: sunIntensity, exposure } = this.getSunVector();
    if (this.skyDirty) {
      unbindTextures();
      this.skyBaker.bake(sunDir, sunIntensity, this.emptyVAO);
      this.skyDirty = false;
    }
    const aspect = this.canvas.width / this.canvas.height;

    // Matrices
    mat4.perspective(this.projMat, this.fov + (this.gfx?.fov || 0) * Math.PI / 180, aspect, 0.5, 2200.0);
    mat4.lookAt(this.viewMat, this.camPos, this.camTarget, [0, 1, 0]);
    mat4.multiply(this.viewProjMat, this.projMat, this.viewMat);
    invertMat4(this.invViewProjMat, this.viewProjMat);

    // Shadow map matrix centered near player boat
    const shadowCenter = [this.player.pos[0], 0, this.player.pos[2]];
    const sunEye = [
      shadowCenter[0] + sunDir[0] * 220,
      shadowCenter[1] + sunDir[1] * 220,
      shadowCenter[2] + sunDir[2] * 220,
    ];
    mat4.lookAt(this.lightViewMat, sunEye, shadowCenter, [0, 1, 0]);
    mat4.ortho(this.lightProjMat, -135, 135, -135, 135, 20, 480);
    mat4.multiply(this.lightSpaceMat, this.lightProjMat, this.lightViewMat);

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    // --- PASS 1: Directional Shadow Map ---
    unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFBO.fbo);
    gl.viewport(0, 0, this.shadowFBO.size, this.shadowFBO.size);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProg.program);

    const cheap = this.gfx?.retro || this.gfx?.name === 'low';
    this.frameNo = (this.frameNo || 0) + 1;
    if (!cheap) {
    // Terrain into shadow map
    gl.uniformMatrix4fv(this.shadowProg.uniforms.uMVP, false, this.lightSpaceMat);
    this.terrain.draw();

    // Boats & landmarks into shadow map
    for (const boat of this.racers) {
      this.boatMatrix(boat);
      mat4.multiply(this.mvpMat, this.lightSpaceMat, this.modelMat);
      gl.uniformMatrix4fv(this.shadowProg.uniforms.uMVP, false, this.mvpMat);
      this.boatMesh.draw();
    }
    const drawShadowProp = (mesh, x, y, z, yaw) => {
      mat4.fromTRS(this.modelMat, [x, y, z], yaw, 0, 0, 1);
      mat4.multiply(this.mvpMat, this.lightSpaceMat, this.modelMat);
      gl.uniformMatrix4fv(this.shadowProg.uniforms.uMVP, false, this.mvpMat);
      mesh.draw();
    };
    drawShadowProp(this.envProps.cabin, LANDMARKS.cabin.x, this.terrain.getHeightAt(LANDMARKS.cabin.x, LANDMARKS.cabin.z) - 0.15, LANDMARKS.cabin.z, LANDMARKS.cabin.yaw);
    drawShadowProp(this.envProps.lighthouse, LANDMARKS.lighthouse.x, this.terrain.getHeightAt(LANDMARKS.lighthouse.x, LANDMARKS.lighthouse.z) - 0.2, LANDMARKS.lighthouse.z, LANDMARKS.lighthouse.yaw);
    drawShadowProp(this.envProps.pier, LANDMARKS.pier.x, -0.2, LANDMARKS.pier.z, LANDMARKS.pier.yaw);
    for (const p of this.millTower) {
      drawShadowProp(p.mesh, MILL.x, this.terrain.getHeightAt(MILL.x, MILL.z) - 0.15, MILL.z, MILL.yaw);
    }

    // Trees into shadow map
    gl.useProgram(this.foliageShadowProg.program);
    gl.uniformMatrix4fv(this.foliageShadowProg.uniforms.uLightSpaceMatrix, false, this.lightSpaceMat);
    this.foliage.trees.draw();
    }

    // --- PASS 2: Planar Water Reflection Pass (mirrored camera across Y=0) ---
    unbindTextures();
    const reflEye = [this.camPos[0], -this.camPos[1], this.camPos[2]];
    const reflTarget = [this.camTarget[0], -this.camTarget[1], this.camTarget[2]];
    mat4.lookAt(this.reflViewMat, reflEye, reflTarget, [0, 1, 0]);
    mat4.multiply(this.reflViewProjMat, this.projMat, this.reflViewMat);
    invertMat4(this.reflInvViewProjMat, this.reflViewProjMat);

    if (!cheap || this.frameNo % 2 === 0 || this.freshRefl !== this.reflFBO) {
    this.freshRefl = this.reflFBO;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.reflFBO.fbo);
    gl.viewport(0, 0, this.reflFBO.width, this.reflFBO.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.drawSceneOpaque(this.reflViewProjMat, reflEye, sunDir, sunIntensity, -0.35, 1.0);
    this.drawSky(this.reflInvViewProjMat, reflEye, sunDir, sunIntensity);
    }

    // --- PASS 3: Main HDR Scene Pass ---
    unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.hdrFBO.fbo);
    gl.viewport(0, 0, this.hdrFBO.width, this.hdrFBO.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    this.drawSceneOpaque(this.viewProjMat, this.camPos, sunDir, sunIntensity, 0.0, 0.0);
    this.drawWater(sunDir, sunIntensity);
    this.drawSky(this.invViewProjMat, this.camPos, sunDir, sunIntensity);
    this.gpuParticles.render(this.viewProjMat, this.camPos, this.camRight, this.camUp, sunDir, sunIntensity, this.skyBaker.tex);
    if (this.mode !== 'MENU') {
      const shopView = this.mode === 'SHOP';
      this.boatFx.render(this.viewProjMat, this.hdrFBO.height * this.projMat[5] * 0.5, this.time, shopView ? [this.player] : this.racers, this.shop, shopView ? [] : this.pickups);
    }

    // --- PASS 4: ACES Filmic Tone Mapping & Bloom Post-Process ---
    unbindTextures();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.postProg.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.hdrFBO.colorTex);
    gl.uniform1i(this.postProg.uniforms.uSceneTex, 0);
    gl.uniform1f(this.postProg.uniforms.uExposure, exposure);
    gl.uniform1f(gl.getUniformLocation(this.postProg.program, 'u_horror'), this.horror ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.postProg.program, 'u_time'), this.time % 100);
    for (const k of ['brightness', 'contrast', 'saturation', 'vignette']) {
      gl.uniform1f(gl.getUniformLocation(this.postProg.program, 'u_' + k), (this.gfx?.[k] ?? 100) / 100);
    }
    for (const k of ['retro', 'bloom', 'vivid']) {
      gl.uniform1f(gl.getUniformLocation(this.postProg.program, 'u_' + k), this.gfx?.[k] ? 1 : 0);
    }
    const cinema = this.gfx?.cinema && !this.horror && !this.gfx?.retro;
    gl.uniform1f(gl.getUniformLocation(this.postProg.program, 'u_cinema'), cinema ? 1 : 0);
    gl.uniform1f(gl.getUniformLocation(this.postProg.program, 'u_phenomenal'), this.gfx?.phenomenal && !this.horror && !this.gfx?.retro ? 1 : 0);
    gl.uniform3fv(gl.getUniformLocation(this.postProg.program, 'u_sun'), cinema ? this.sunOnScreen(sunDir) : [0, 0, 0]);
    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  // где на экране солнце и насколько оно в кадре (для лучей)
  sunOnScreen(d) {
    const m = this.viewProjMat;
    const x = m[0] * d[0] + m[4] * d[1] + m[8] * d[2];
    const y = m[1] * d[0] + m[5] * d[1] + m[9] * d[2];
    const w = m[3] * d[0] + m[7] * d[1] + m[11] * d[2];
    if (w <= 0.05) return [0, 0, 0];
    const u = x / w * 0.5 + 0.5, v = y / w * 0.5 + 0.5;
    const off = Math.max(0, Math.abs(u - 0.5) - 0.5, Math.abs(v - 0.5) - 0.5);
    return [u, v, Math.max(0, 1 - off * 2.5) * Math.min(1, w * 3)];
  }

  boatMatrix(boat) {
    const [x, y, z] = boat.pos;
    mat4.fromTRS(this.modelMat, [x, y + 0.65 - (boat.sink || 0), z], boat.yaw, boat.pitch, boat.roll, boat.scale || 1);
  }

  drawSky(invViewProj, camPos, sunDir, sunIntensity) {
    const gl = this.gl;
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(this.skyProg.program);
    const u = this.skyProg.uniforms;
    gl.uniformMatrix4fv(u.uInvViewProj, false, invViewProj);
    gl.uniform3fv(u.uCamPos, camPos);
    gl.uniform3fv(u.uSunDir, sunDir);
    gl.uniform1f(u.uSunIntensity, sunIntensity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.skyBaker.tex);
    gl.uniform1i(u.uSkyLUT, 0);

    gl.bindVertexArray(this.emptyVAO);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);

    gl.enable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
  }

  drawSceneOpaque(viewProj, camPos, sunDir, sunIntensity, clipY, clipSign) {
    const gl = this.gl;

    // 1. Procedural Terrain with Triplanar Textures
    gl.useProgram(this.terrainProg.program);
    const tu = this.terrainProg.uniforms;
    gl.uniformMatrix4fv(tu.uViewProj, false, viewProj);
    gl.uniformMatrix4fv(tu.uLightSpaceMatrix, false, this.lightSpaceMat);
    const phenom = this.gfx?.phenomenal && !this.horror && !this.gfx?.retro ? 1.0 : 0.0;
    gl.uniform3fv(tu.uCamPos, camPos);
    gl.uniform3fv(tu.uSunDir, sunDir);
    gl.uniform1f(tu.uSunIntensity, sunIntensity);
    gl.uniform1f(tu.uTime, this.time);
    gl.uniform1f(tu.uClipY, clipY);
    gl.uniform1f(tu.uClipSign, clipSign);
    gl.uniform1f(tu.uPhenomenal, phenom);

    const texBindings = [
      ['uRockAlbedo', this.textures.rockAlbedo],
      ['uRockNormal', this.textures.rockNormal],
      ['uGrassAlbedo', this.textures.grassAlbedo],
      ['uGrassNormal', this.textures.grassNormal],
      ['uSandAlbedo', this.textures.sandAlbedo],
      ['uSandNormal', this.textures.sandNormal],
      ['uShadowMap', this.shadowFBO.depthTex],
      ['uSkyLUT', this.skyBaker.tex],
    ];
    for (let i = 0; i < texBindings.length; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, texBindings[i][1]);
      gl.uniform1i(tu[texBindings[i][0]], i);
    }
    this.terrain.draw();

    // 1b. Instanced Trees & Realistic Wind-Swaying Grass
    gl.useProgram(this.foliageProg.program);
    const fu = this.foliageProg.uniforms;
    gl.uniformMatrix4fv(fu.uViewProj, false, viewProj);
    gl.uniformMatrix4fv(fu.uLightSpaceMatrix, false, this.lightSpaceMat);
    gl.uniform3fv(fu.uCamPos, camPos);
    gl.uniform1f(fu.uTime, this.time);
    gl.uniform3fv(fu.uSunDir, sunDir);
    gl.uniform1f(fu.uSunIntensity, sunIntensity);
    gl.uniform1f(fu.uClipY, clipY);
    gl.uniform1f(fu.uClipSign, clipSign);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowFBO.depthTex);
    gl.uniform1i(fu.uShadowMap, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.skyBaker.tex);
    gl.uniform1i(fu.uSkyLUT, 1);

    if (clipSign < 0.5 || !(this.gfx?.retro || this.gfx?.name === 'low')) this.foliage.trees.draw();
    if (clipSign < 0.5 && this.gfx?.grass !== false) {
      // Grass rendered double-sided only in main camera pass
      gl.disable(gl.CULL_FACE);
      this.foliage.grass.draw();
      if (this.gfx?.lush && !this.horror) {
        this.foliage.lush.draw(this.gfx.lush, camPos, this.camTarget[0] - camPos[0], this.camTarget[2] - camPos[2]);
      }
      gl.enable(gl.CULL_FACE);
    }

    // 2. Boats & Checkpoint Gate Buoys
    gl.useProgram(this.boatProg.program);
    const bu = this.boatProg.uniforms;
    gl.uniformMatrix4fv(bu.uViewProj, false, viewProj);
    gl.uniformMatrix4fv(bu.uLightSpaceMatrix, false, this.lightSpaceMat);
    gl.uniform3fv(bu.uCamPos, camPos);
    gl.uniform3fv(bu.uSunDir, sunDir);
    gl.uniform1f(bu.uSunIntensity, sunIntensity);
    gl.uniform1f(bu.uClipY, clipY);
    gl.uniform1f(bu.uClipSign, clipSign);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowFBO.depthTex);
    gl.uniform1i(bu.uShadowMap, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.skyBaker.tex);
    gl.uniform1i(bu.uSkyLUT, 1);
    gl.uniform1f(bu.uPhenomenal, phenom);

    const boatsToDraw = (this.mode === 'MENU' || this.mode === 'SHOP') ? [this.player] : this.racers;
    gl.disable(gl.CULL_FACE);
    for (const boat of boatsToDraw) {
      this.boatMatrix(boat);
      gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
      gl.uniform3fv(bu.uHullColor, boat.paint.hull);
      gl.uniform3fv(bu.uAccentColor, boat.paint.accent);
      gl.uniform1f(bu.uMetallic, boat.paint.metallic);
      gl.uniform1f(bu.uClearcoat, boat.paint.clearcoat);
      gl.uniform1f(bu.uPattern, boat.paint.pattern || 0);
      const skinTex = boat.paint.skinTex ? this.textures.skins?.[boat.paint.skinTex] : null;
      if (skinTex) {
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, skinTex);
        gl.uniform1i(bu.uSkinTex, 2);
        gl.uniform1f(bu.uHasSkinTex, 1.0);
        gl.uniform1f(bu.uSkinScale, boat.paint.skinScale || 0.45);
        gl.uniform1f(bu.uSkinBoost, boat.paint.skinBoost || 0.0);
      } else {
        gl.uniform1f(bu.uHasSkinTex, 0.0);
        gl.uniform1f(bu.uSkinBoost, 0.0);
      }
      this.boatMesh.draw();
    }
    gl.uniform1f(bu.uHasSkinTex, 0.0);
    gl.uniform1f(bu.uSkinBoost, 0.0);
    gl.uniform1f(bu.uPattern, 0);
    // катер демона: украшения, всадник и машущие крылья
    if (this.boss && this.mode !== 'MENU' && this.mode !== 'SHOP') {
      const d = this.demon;
      gl.uniform3fv(bu.uHullColor, [0.16, 0.003, 0.003]);
      gl.uniform3fv(bu.uAccentColor, [1.0, 0.04, 0.0]);
      gl.uniform1f(bu.uMetallic, 0.15);
      gl.uniform1f(bu.uClearcoat, 0.4);
      this.boatMatrix(d);
      gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
      this.demonBoatMesh.draw();
      const body = mat4.create(), wing = mat4.create(), local = mat4.create();
      mat4.fromTRS(body, [d.pos[0], d.pos[1] + 1.1 - d.sink, d.pos[2]], d.yaw, d.pitch, d.roll, 0.72);
      gl.uniformMatrix4fv(bu.uModel, false, body);
      this.demonMesh.draw();
      // чем злее демон, тем быстрее машет
      const flap = 0.1 + Math.sin(this.time * (3 + Math.max(0, this.bossPhase) * 2)) * 0.32;
      [-1, 1].forEach((side, i) => {
        const c = Math.cos(flap * side), sn = Math.sin(flap * side);
        local.set([c, sn, 0, 0, -sn, c, 0, 0, 0, 0, 1, 0, side * 0.6, 4.8, -0.35, 1]);
        mat4.multiply(wing, body, local);
        gl.uniformMatrix4fv(bu.uModel, false, wing);
        this.wings[i].draw();
      });
    }
    gl.enable(gl.CULL_FACE);

    // Бонусы и мины
    if (this.mode !== 'MENU' && this.mode !== 'SHOP') {
      for (const it of this.pickups) {
        if (it.timer > 0) continue;
        const mine = it.type === 'mine';
        const model = mine ? this.mineMesh : it.type === 'nitro' ? this.nitroMesh : it.type === 'coin' ? this.coinMesh : it.type === 'shield' ? this.shieldMesh : null;
        const y = evalGerstner(it.x, it.z, this.time).height + (mine ? 0.55 + Math.sin(this.time * 2 + it.x) * 0.2 : model ? 1.7 + Math.sin(this.time * 3) * 0.25 : 0.5) + (it.fall || 0);
        mat4.fromTRS(this.modelMat, [it.x, y, it.z], mine ? this.time * 0.6 + it.x : this.time * 2.5, mine ? Math.sin(this.time + it.z) * 0.15 : 0, 0, mine || !model ? it.scale : 1);
        gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
        gl.uniform3fv(bu.uHullColor, it.type === 'nitro' ? [0.456, 0.248, 0.0] : it.type === 'coin' ? [0.986, 0.791, 0.045] : it.type === 'shield' ? [0.22, 0.02, 0.85] : mine ? [0.014, 0.014, 0.018] : it.color);
        gl.uniform3fv(bu.uAccentColor, mine ? [0.9, 0.05, 0.02] : it.type === 'coin' ? [0.649, 0.432, 0.0] : it.type === 'shield' ? [0.5, 0.12, 1.0] : it.color);
        gl.uniform1f(bu.uMetallic, 0.5);
        gl.uniform1f(bu.uClearcoat, 0.8);
        gl.disable(gl.CULL_FACE);
        (model || this.buoyMesh).draw();
        gl.enable(gl.CULL_FACE);
      }
    }

    this.drawWindmill(bu);
    this.drawEnvProps(bu);

    const mon = this.horror && this.monster;
    if (mon) {
      const rise = Math.min(1, (this.time - mon.born) / 1.2);
      const water = evalGerstner(mon.x, mon.z, this.time).height;
      const yaw = Math.atan2(this.player.pos[0] - mon.x, this.player.pos[2] - mon.z);
      const twitch = Math.random() < 0.05 ? 0.18 : Math.sin(this.time * 1.3) * 0.04;
      mat4.fromTRS(this.modelMat, [mon.x, water - 9 * (1 - rise), mon.z], yaw, 0, twitch, 1);
      gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
      gl.uniform3fv(bu.uHullColor, [0.55, 0.5, 0.42]);
      gl.uniform3fv(bu.uAccentColor, [0.3, 0.0, 0.0]);
      gl.uniform1f(bu.uMetallic, 0.05);
      gl.uniform1f(bu.uClearcoat, 0.3);
      gl.disable(gl.CULL_FACE);
      this.monsterMesh.draw();
      gl.enable(gl.CULL_FACE);
    }

    // Ворота: одна цельная модель
    if (this.mode !== 'MENU' && this.mode !== 'SHOP') {
      gl.disable(gl.CULL_FACE);
      this.raceManager.gates.forEach((g, i) => {
        const target = i === this.player.nextGate;
        mat4.fromTRS(this.modelMat, [g.x, -1.2, g.z], g.yaw, 0, 0, 1);
        gl.uniformMatrix4fv(bu.uModel, false, this.modelMat);
        gl.uniform3fv(bu.uHullColor, target ? [0.05, 0.8, 0.3] : [0.8, 0.399, 0.0]);
        gl.uniform3fv(bu.uAccentColor, target ? [0.01, 0.2, 0.07] : [0.288, 0.024, 0.0]);
        gl.uniform1f(bu.uMetallic, 0.2);
        gl.uniform1f(bu.uClearcoat, 0.6);
        this.gateMesh.draw();
      });
      gl.enable(gl.CULL_FACE);
    }
  }

  drawWater(sunDir, sunIntensity) {
    const gl = this.gl;
    gl.useProgram(this.waterProg.program);
    const wu = this.waterProg.uniforms;

    gl.uniformMatrix4fv(wu.uViewProj, false, this.viewProjMat);
    gl.uniformMatrix4fv(wu.uLightSpaceMatrix, false, this.lightSpaceMat);
    gl.uniform3fv(wu.uCamPos, this.camPos);
    gl.uniform3fv(wu.uSunDir, sunDir);
    gl.uniform1f(wu.uSunIntensity, sunIntensity);
    gl.uniform1f(wu.uTime, this.time);
    gl.uniform2f(wu.uResolution, this.hdrFBO.width, this.hdrFBO.height);
    gl.uniform1f(wu.uWorldHalfSize, WORLD_HALF_SIZE);
    gl.uniform4fv(wu.uWaves, this.waveUniforms);
    gl.uniform1f(wu.uPhenomenal, this.gfx?.phenomenal && !this.horror && !this.gfx?.retro ? 1.0 : 0.0);

    // Upload stern wake trails for up to 4 active moving boats
    const wakeArr = new Float32Array(48);
    const boats = (this.mode === 'MENU' || this.mode === 'SHOP') ? [this.player] : this.racers;
    for (let i = 0; i < Math.min(boats.length, 12); i++) {
      const b = boats[i];
      if (Math.abs(b.speed) > 2.5) {
        wakeArr[i * 4 + 0] = b.pos[0];
        wakeArr[i * 4 + 1] = b.pos[2];
        wakeArr[i * 4 + 2] = Math.sin(b.yaw);
        wakeArr[i * 4 + 3] = Math.cos(b.yaw);
      }
    }
    gl.uniform4fv(wu.uWakeTrails, wakeArr);

    const hulls = new Float32Array(192);
    boats.slice(0, 12).forEach((b, i) => {
      this.boatMatrix(b);
      invertMat4(hulls.subarray(i * 16, i * 16 + 16), this.modelMat);
    });
    gl.uniformMatrix4fv(gl.getUniformLocation(this.waterProg.program, 'uHullInv[0]'), false, hulls);
    gl.uniform1i(gl.getUniformLocation(this.waterProg.program, 'uHullCount'), Math.min(boats.length, 12));

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.reflFBO.colorTex);
    gl.uniform1i(wu.uReflectionTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.textures.foam);
    gl.uniform1i(wu.uFoamTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.terrain.heightMapTex);
    gl.uniform1i(wu.uHeightMap, 2);

    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowFBO.depthTex);
    gl.uniform1i(wu.uShadowMap, 3);

    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.skyBaker.tex);
    gl.uniform1i(wu.uSkyLUT, 4);

    this.waterMesh.draw();
  }

  drawMinimap() {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const scale = w / 1050;
    const toMap = (wx, wz) => [w * 0.5 + wx * scale, h * 0.5 + wz * scale];

    // Draw track spline
    ctx.beginPath();
    for (let i = 0; i < TRACK_SAMPLES.length; i++) {
      const [mx, my] = toMap(TRACK_SAMPLES[i].x, TRACK_SAMPLES[i].z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Next target gate highlight
    const g = this.raceManager.gates[this.player.nextGate];
    if (g) {
      const [gx, gy] = toMap(g.x, g.z);
      ctx.beginPath();
      ctx.arc(gx, gy, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#34d399';
      ctx.fill();
    }

    // AI boats
    for (const it of this.pickups) {
      if (!it.once || it.timer > 0) continue;
      const [mx, my] = toMap(it.x, it.z);
      ctx.fillStyle = '#ffcc00';
      ctx.fillRect(mx - 2, my - 2, 4, 4);
    }
    for (const ai of this.aiBoats) {
      const [ax, ay] = toMap(ai.pos[0], ai.pos[2]);
      ctx.beginPath();
      ctx.arc(ax, ay, ai.demon ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fillStyle = ai.demon ? '#ff1500' : '#f97316';
      ctx.fill();
    }

    // Player boat arrow
    const [px, py] = toMap(this.player.pos[0], this.player.pos[2]);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-this.player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.lineTo(-4.5, -5);
    ctx.lineTo(4.5, -5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }
}

// Fast 4x4 matrix inversion for sky dome ray unprojection
function invertMat4(out, a) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;

  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return out;
  det = 1.0 / det;

  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}
