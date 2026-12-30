// Synthesized Web Audio Marine Engine, Water Splash & UI Audio

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.engineGain = null;
    this.osc1 = null;
    this.osc2 = null;
    this.filter = null;
    this.waterGain = null;
    // пул музыки для гонок: чтобы добавить трек, положи файл в assets и допиши имя
    this.tracks = ['race.mp3', 'music2.mp3', 'track3.mp3', 'emotion1.mp3', 'emotion2.mp3', 'emotion4.mp3'].map((f) => new URL(`../../assets/${f}`, import.meta.url).href);
    this.trackIndex = Math.floor(Math.random() * this.tracks.length);
    this.music = new Audio(this.tracks[this.trackIndex]);
    this.music.loop = true;
    this.music.preload = 'auto';
    this.volumes = { music: 0.6, sfx: 1.0, scream: 0.35 };
    try {
      Object.assign(this.volumes, JSON.parse(localStorage.getItem('hydro_apex_audio')));
    } catch { /* нет сохранённых настроек */ }
    this.music.volume = this.volumes.music;
    this.previewUntil = 0;

    // выбор «вкл/выкл» запоминается; пока выключено, не играет ничего
    let wanted = false;
    try { wanted = localStorage.getItem('hydro_apex_sound') === '1'; } catch { /* недоступно */ }
    if (wanted) {
      this.enabled = true;
      // браузер разрешает звук только после первого действия игрока
      // на телефонах pointerdown не всегда считается действием игрока, поэтому слушаем все жесты
      const unlock = () => {
        if (!this.enabled) return;
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'running') return;
        this.ctx.resume().then(() => {
          this.masterGain?.gain.setTargetAtTime(this.enabled ? 0.35 * this.volumes.sfx : 0, this.ctx.currentTime, 0.05);
        }).catch(() => {});
      };
      for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
        window.addEventListener(type, unlock, { capture: true });
      }
    }
  }

  setVolume(kind, value) {
    this.volumes[kind] = value;
    this.music.volume = this.volumes.music;
    if (this.masterGain && this.enabled) {
      this.masterGain.gain.setTargetAtTime(0.35 * this.volumes.sfx, this.ctx.currentTime, 0.05);
    }
    if (kind === 'music') this.previewUntil = performance.now() + 2000; // послушать громкость
    try {
      localStorage.setItem('hydro_apex_audio', JSON.stringify(this.volumes));
    } catch { /* хранилище недоступно */ }
  }

  // Вызывается из клика по кнопке старта: включает звук и разрешает автозапуск музыки
  prepareRace() {
    if (!this.enabled) return;
    // каждый новый старт берёт следующий трек из пула
    this.trackIndex = (this.trackIndex + 1) % this.tracks.length;
    this.music.src = this.tracks[this.trackIndex];
    this.music.muted = true;
    this.music.play()
      .then(() => { this.music.pause(); this.music.currentTime = 0; this.music.muted = false; })
      .catch(() => { this.music.muted = false; });
  }

  // Музыка следует за состоянием игры
  syncMusic(mode) {
    const m = this.music;
    if (m.muted) return;
    if (this.enabled && (mode === 'RACING' || performance.now() < this.previewUntil)) {
      if (m.paused) m.play().catch(() => {});
    } else {
      if (!m.paused) m.pause();
      if (mode !== 'RACING' && mode !== 'PAUSED' && m.currentTime > 0) m.currentTime = 0;
    }
  }

  toggle() {
    if (!this.ctx) {
      this.init();
    }
    this.enabled = !this.enabled;
    try { localStorage.setItem('hydro_apex_sound', this.enabled ? '1' : '0'); } catch { /* недоступно */ }
    if (!this.enabled) { this.music.pause(); this.click?.pause(); this.die?.pause(); }
    if (this.ctx && this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.35 * this.volumes.sfx : 0.0, this.ctx.currentTime, 0.05);
    }
    return this.enabled;
  }

  init() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0;
    this.masterGain.connect(this.ctx.destination);

    // Записанный звук мотора и лодки
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.masterGain);
    fetch(new URL('../../assets/boatengine.mp3', import.meta.url))
      .then((r) => r.arrayBuffer())
      .then((d) => this.ctx.decodeAudioData(d))
      .then((buffer) => {
        this.engine = this.ctx.createBufferSource();
        this.engine.buffer = buffer;
        this.engine.loop = true;
        this.engine.connect(this.engineGain);
        this.engine.start();
      })
      .catch((e) => console.warn('boatengine.mp3', e));
  }

  // приглушает музыку и мотор, чтобы крик был громче всего
  duck(ms) {
    this.music.volume = this.volumes.music * 0.1;
    if (this.masterGain) this.masterGain.gain.setTargetAtTime(this.enabled ? 0.04 : 0, this.ctx.currentTime, 0.02);
    clearTimeout(this.duckTimer);
    this.duckTimer = setTimeout(() => this.setVolume('sfx', this.volumes.sfx), ms);
  }

  playDemonDie() {
    if (!this.enabled) return;
    this.die ??= new Audio(new URL('../../assets/DemonDie.mp3', import.meta.url).href);
    this.die.volume = Math.min(1, this.volumes.sfx);
    this.die.currentTime = 0;
    this.die.play().catch(() => {});
    // музыка притихает, чтобы было слышно
    this.music.volume = this.volumes.music * 0.25;
    setTimeout(() => { this.music.volume = this.volumes.music; }, 4600);
  }

  playClick() {
    if (!this.enabled) return;
    this.click ||= new Audio(new URL('../../assets/buttonclick.mp3', import.meta.url).href);
    this.click.volume = this.volumes.sfx;
    this.click.currentTime = 0;
    this.click.play().catch(() => {});
  }

  updateBoat(speed, throttle, boosting, inRace) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const spd = Math.min(Math.abs(speed) / 45, 1.2);
    this.engine?.playbackRate.setTargetAtTime(inRace ? 0.8 + spd * 0.45 + Math.abs(throttle) * 0.1 + (boosting ? 0.2 : 0) : 0.75, t, 0.12);
    this.engineGain.gain.setTargetAtTime(inRace ? 0.9 + spd * 0.8 : 0.15, t, 0.1);
  }

  playTone(freq, dur = 0.12, type = 'sine', vol = 0.25) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur);
  }

  playCoin() {
    this.playTone(987.77, 0.09, 'triangle', 0.28);
    setTimeout(() => this.playTone(1318.51, 0.18, 'triangle', 0.28), 70);
  }

  // в записи все три отсчёта подряд, поэтому она запускается один раз на «3»
  playCountdown(go = false, n = 0) {
    if (go) return this.playTone(880, 0.35, 'sine', 0.3);
    if (n !== 3 || !this.enabled) return;
    this.countdown.volume = this.volumes.sfx;
    this.countdown.currentTime = 0;
    this.countdown.play().catch(() => {});
  }

  stopCountdown() {
    this.countdown.pause();
  }

  get countdown() {
    this.countdownAudio ||= new Audio(new URL('../../assets/countdown.mp3', import.meta.url).href);
    return this.countdownAudio;
  }
}
