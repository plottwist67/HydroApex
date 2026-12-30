import { scheduleFinale } from './game/finale.js';
import { setupFps, setupTouch } from './game/mobile.js';
import { setupNet } from './game/net.js';
import { setupLanguage } from './i18n.js';
// UI Wiring & Entry Point
import { startHorror } from './game/horror.js';
import { ShopState, BOAT_PAINTS, HORROR_PRICE, HORROR_BONUS, UPGRADES, EFFECTS } from './game/shop.js';
import { GameEngine } from './game/engine.js';
import { BOSS, PHASES, FINAL_LINK, seals } from './game/boss.js';

function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('gl-canvas');
  const minimapCanvas = document.getElementById('minimap-canvas');

  const coinBalanceEl = document.getElementById('coin-balance');
  const statWinsEl = document.getElementById('stat-wins');
  const statBestLapEl = document.getElementById('stat-best-lap');
  const statPaintNameEl = document.getElementById('stat-paint-name');

  const menuScreen = document.getElementById('menu-screen');
  const shopScreen = document.getElementById('shop-screen');
  const raceHud = document.getElementById('race-hud');
  const pauseScreen = document.getElementById('pause-screen');
  const finishScreen = document.getElementById('finish-screen');
  const countdownOverlay = document.getElementById('countdown-overlay');
  const countdownText = document.getElementById('countdown-text');

  const shopGrid = document.getElementById('shop-grid');
  const shopFeedback = document.getElementById('shop-feedback');

  const hudPlace = document.getElementById('hud-place');
  const hudLap = document.getElementById('hud-lap');
  const hudGate = document.getElementById('hud-gate');
  const hudTime = document.getElementById('hud-time');
  const hudSpeed = document.getElementById('hud-speed');
  const hudBoostFill = document.getElementById('hud-boost-fill');

  const boostWrap = document.getElementById('boost-wrap');
  const boostLabel = document.getElementById('boost-label');
  const toast = document.getElementById('pickup-toast');
  let toastTimer;
  const PICKUP_TEXT = { nitro: '+50% НИТРО', coin: '+25 МОНЕТ', shield: 'ЩИТ НА 7 СЕКУНД', mine: 'МИНА!', blocked: 'ЩИТ СПАС' };

  const shop = new ShopState();
  let shopTab = 'paint';
  const VISUAL = { brightness: 100, contrast: 100, saturation: 100, vignette: 100, fov: 0, shake: 100, particles: 1, scanlines: true, lush: 0, cinema: false, fps: true };
  const preset = (name, height, shadows, bloom, vivid, retro = false, lush = 0, cinema = false, phenomenal = false) => ({ name, height, shadows, bloom, vivid, retro, lush, cinema, phenomenal, grass: true, scanlines: retro });
  const PRESETS = {
    retro: preset('retro', 240, 1024, false, false, true),
    low: { ...preset('low', 320, 1024, false, false), grass: false },
    medium: preset('medium', 540, 1024, false, true),
    high: preset('high', 720, 2048, true, true, false, 1, true),
    ultra: preset('ultra', 1080, 4096, true, true, false, 2, true),
    phenomenal: preset('phenomenal', 1440, 4096, true, true, false, 3, true, true),
  };
  const saveGraphics = () => {
    try { localStorage.setItem('hydro_apex_gfx', JSON.stringify(engine.gfx)); } catch { /* недоступно */ }
  };
  function applyGraphics(changes) {
    // пресет меняет только качество и не сбивает яркость, обзор и прочее
    const g = { ...VISUAL, ...engine.gfx, ...changes };
    engine.setGraphics(g);
    document.getElementById('gfx-preset').value = g.name;
    for (const k of ['shadows', 'lush', 'particles', 'brightness', 'contrast', 'saturation', 'vignette', 'fov', 'shake']) document.getElementById(`gfx-${k}`).value = g[k];
    for (const k of ['bloom', 'vivid', 'cinema', 'grass', 'retro', 'scanlines', 'fps']) document.getElementById(`gfx-${k}`).checked = g[k];
    document.body.classList.toggle('no-scanlines', !g.scanlines);
    document.body.classList.toggle('no-fps', !g.fps);
    saveGraphics();
  }
  let engine;

  function refreshTopStats() {
    coinBalanceEl.textContent = String(shop.coins);
    statWinsEl.textContent = String(shop.racesWon);
    statBestLapEl.textContent = shop.bestLap !== null ? formatTime(shop.bestLap) : '—';
    statPaintNameEl.textContent = shop.getSelectedPaint().name;
  }

  function say(text, ok = true) {
    shopFeedback.textContent = text;
    shopFeedback.style.color = ok ? '#34d399' : '#f87171';
  }

  function itemCard(title, desc, status, selected, onClick) {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `paint-card${selected ? ' selected' : ''}`;
    card.innerHTML = `<div class="paint-name">${title}</div><div class="paint-desc">${desc}</div><div class="paint-status">${status}</div>`;
    card.addEventListener('click', onClick);
    shopGrid.appendChild(card);
    return card;
  }

  // кнопка «Посмотреть»: примерить без покупки, повторное нажатие снимает
  function addPreview(card, kind, id) {
    const on = shop.preview[kind] === id;
    const btn = document.createElement('span');
    btn.className = `preview-btn${on ? ' on' : ''}`;
    btn.textContent = on ? 'Убрать примерку' : 'Посмотреть';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (on) delete shop.preview[kind];
      else shop.preview[kind] = id;
      renderShop();
    });
    card.appendChild(btn);
  }

  const priceHtml = (price) => `<span class="${shop.coins >= price ? 'status-price' : 'status-locked'}">● ${price} <span>монет</span></span>`;

  function afterPurchase(res) {
    if (res.ok) {
      engine.sound.playCoin();
      say('Готово!');
    } else if (res.max) {
      say('Максимальный уровень');
    } else {
      engine.sound.playTone(190, 0.15, 'sawtooth', 0.18);
      say(`Не хватает ${res.needed} монет!`, false);
    }
    refreshTopStats();
    renderShop();
    renderMatch();
  }

  function renderShop() {
    shopGrid.innerHTML = '';
    document.querySelectorAll('.shop-tabs button').forEach((b) => b.classList.toggle('primary', b.dataset.tab === shopTab));
    if (shopTab === 'upgrade') {
      for (const up of UPGRADES) {
        const lv = shop.level(up.id);
        const status = `<span>${'■'.repeat(lv)}${'□'.repeat(up.prices.length - lv)}</span>`
          + (lv < up.prices.length ? priceHtml(up.prices[lv]) : '<span class="status-selected">Максимум</span>');
        itemCard(up.name, up.desc, status, lv === up.prices.length, () => afterPurchase(shop.buyUpgrade(up.id)));
      }
      return;
    }
    if (shopTab === 'secret') {
      const owned = shop.horrorOwned;
      const card = itemCard('???', owned ? 'Режим хоррора и финальная битва' : 'Что-то ждёт под водой',
        owned ? `<span class="${shop.horrorOn ? 'status-selected">✓ Включено' : 'status-owned">Выключено'}</span>` : priceHtml(HORROR_PRICE),
        shop.horrorOn, () => {
          if (!shop.buyOrToggleHorror()) {
            say(`Не хватает ${HORROR_PRICE - shop.coins} монет!`, false);
            return;
          }
          engine.setHorror(shop.horrorOn);
          if (shop.horrorOn) { // в хорроре онлайна нет
            document.getElementById('net-leave').click();
            document.getElementById('net-panel').classList.add('hidden');
          }
          renderMatch();
          say(shop.horrorOn ? 'Он проснулся' : 'Обычный режим');
          refreshTopStats();
          renderShop();
        });
      card.classList.add('secret');
      if (owned) {
        const { have, need } = seals(shop);
        const info = document.createElement('div');
        info.className = 'seal-box';
        info.innerHTML = `<div>Печати силы</div><b>${'■'.repeat(have)}${'□'.repeat(need - have)}</b><div>${have < need ? 'Прокачай все улучшения, чтобы бросить вызов демону' : 'Все печати собраны'}</div>${shop.bossBeaten ? '<div>✓ Демон повержен</div>' : ''}`;
        shopGrid.appendChild(info);
      }
      return;
    }
    if (shopTab === 'fx') {
      for (const fx of EFFECTS) {
        const selected = shop.fx[fx.kind] === fx.id;
        const status = selected ? '<span class="status-selected">✓ Выбран</span>'
          : shop.ownedFx.has(fx.id) ? '<span class="status-owned">В гараже</span>' : priceHtml(fx.price);
        const css = fx.color.map((c) => Math.min(255, Math.round(c * 160))).join(',');
        const card = itemCard(fx.name, fx.desc, status, selected,
          () => {
            const res = shop.buyOrSelectFx(fx.id);
            if (res.ok) delete shop.preview[fx.kind];
            afterPurchase(res);
          });
        card.style.borderBottom = `8px solid rgb(${css})`;
        addPreview(card, fx.kind, fx.id);
      }
      return;
    }
    for (const paint of BOAT_PAINTS) {
      const owned = shop.isOwned(paint.id);
      const selected = shop.selectedId === paint.id;
      const canAfford = shop.coins >= paint.price;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `paint-card${selected ? ' selected' : ''}`;

      let statusHtml = '';
      if (selected) {
        statusHtml = '<span class="status-selected">✓ Выбран</span>';
      } else if (owned) {
        statusHtml = '<span class="status-owned">В гараже</span>';
      } else if (canAfford) {
        statusHtml = `<span class="status-price">● ${paint.price} монет</span>`;
      } else {
        statusHtml = `<span class="status-locked">● ${paint.price} монет</span>`;
      }

      const swatchStyle = paint.swatch.replace(/"/g, "'");
      card.innerHTML = `
        <div class="paint-top">
          <div class="paint-swatch${paint.skinBoost ? ' vivid-red' : ''}" style="background: ${swatchStyle}"></div>
          <div>
            <div class="paint-name">${paint.name}</div>
            <div class="paint-desc">${paint.desc}</div>
          </div>
        </div>
        <div class="paint-status">
          <span>${owned ? 'Доступно' : 'Покупка'}</span>
          ${statusHtml}
        </div>
      `;

      card.addEventListener('click', () => {
        const res = shop.buyOrSelect(paint.id);
        if (res.ok) delete shop.preview.paint;
        if (res.ok) {
          engine.refreshPlayerPaint();
          refreshTopStats();
          renderShop();
          if (res.action === 'purchased') {
            engine.sound.playCoin();
            shopFeedback.textContent = `Куплен и установлен цвет «${paint.name}»!`;
            shopFeedback.style.color = '#34d399';
          } else {
            engine.sound.playTone(620, 0.08, 'triangle', 0.15);
            shopFeedback.textContent = `Установлен цвет «${paint.name}»`;
            shopFeedback.style.color = '#38bdf8';
          }
        } else if (res.reason === 'insufficient_coins') {
          engine.sound.playTone(190, 0.15, 'sawtooth', 0.18);
          shopFeedback.textContent = `Не хватает ${res.needed} монет! Участвуйте в гонках, чтобы заработать.`;
          shopFeedback.style.color = '#f87171';
        }
      });

      addPreview(card, 'paint', paint.id);
      shopGrid.appendChild(card);
    }
  }

  // в хорроре гонка начинается только со всеми печатями
  function tryStart() {
    const { have, need } = seals(shop);
    if (shop.horrorOn && have < need) {
      engine.returnToMenu();
      engine.mode = 'SHOP';
      shopTab = 'upgrade';
      renderShop();
      updateVisibility('SHOP');
      say(`Демон не принимает вызов. Печати: ${have}/${need}`, false);
      return;
    }
    hideBoss();
    engine.startRace();
  }

  let bossTimer, titleTimer;
  const bossScreen = document.getElementById('boss-screen');
  const bossTitle = document.getElementById('boss-title');
  function hideBoss() {
    clearTimeout(bossTimer);
    bossScreen.classList.add('hidden');
    bossTitle.classList.remove('show');
  }
  function showTitle([big, small], ms) {
    bossTitle.innerHTML = `<b>${big}</b><span>${small}</span>`;
    bossTitle.classList.add('show');
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => bossTitle.classList.remove('show'), ms);
  }
  function showBossEnd(res) {
    bossTimer = setTimeout(() => {
      document.getElementById('boss-end-title').textContent = res.won ? 'ФИНАЛ' : 'ОН ЗАБРАЛ ТЕБЯ';
      document.getElementById('boss-end-text').textContent = res.won
        ? 'Демон ушёл под воду. Море снова тихое.' : 'Демон первым пересёк черту. Попробуй ещё раз.';
      document.getElementById('boss-end-coins').textContent = `+${res.coins} ●`;
      const link = document.getElementById('btn-boss-link');
      link.classList.toggle('hidden', !(res.won && FINAL_LINK));
      link.href = FINAL_LINK || '#';
      bossScreen.classList.toggle('won', res.won);
      bossScreen.classList.remove('hidden');
    }, res.won ? 5000 : 1500);
  }

  function updateVisibility(mode) {
    if (mode !== 'FINISHED') hideBoss();
    // всё от прошлой гонки (и от босса) убираем
    if (mode === 'MENU' || mode === 'COUNTDOWN') {
      document.getElementById('boss-hud').classList.add('hidden');
      document.getElementById('btn-respawn').classList.remove('alert');
      toast.classList.remove('show');
      clearTimeout(titleTimer);
    }
    if (mode === 'COUNTDOWN') {
      countdownText.textContent = '';
      if (engine.boss) showTitle(['ФИНАЛЬНАЯ БИТВА', PHASES[0][0]], 3000);
    }
    if (mode !== 'MENU' && mode !== 'PAUSED') document.getElementById('settings-panel').classList.add('hidden');
    menuScreen.classList.toggle('hidden', mode !== 'MENU');
    shopScreen.classList.toggle('hidden', mode !== 'SHOP');
    raceHud.classList.toggle('hidden', mode !== 'RACING' && mode !== 'COUNTDOWN');
    pauseScreen.classList.toggle('hidden', mode !== 'PAUSED');
    finishScreen.classList.toggle('hidden', mode !== 'FINISHED' || engine.boss);
    countdownOverlay.classList.toggle('hidden', mode !== 'COUNTDOWN');
    if (mode === 'MENU') {
      refreshTopStats();
    }
  }

  try {
    engine = new GameEngine(canvas, minimapCanvas, shop, {
      onModeChange: (mode) => {
        updateVisibility(mode);
        document.getElementById('sound-btn').textContent = `Звук: ${engine.sound.enabled ? 'Вкл' : 'Выкл'}`;
      },
      onAutoQualityDrop: () => applyGraphics(PRESETS.low),
      onContextLost: () => {
        const errEl = document.getElementById('error-banner');
        errEl.textContent = 'WebGL2-контекст был сброшен видеодрайвером. Обновите страницу или переключите графику на «Низкое».';
        errEl.classList.remove('hidden');
      },
      onCountdown: (val) => {
        if (val > 0) {
          countdownText.textContent = String(val);
        } else {
          countdownText.textContent = 'СТАРТ!';
        }
      },
      onBossPhase: (phase) => showTitle(PHASES[phase], 2200),
      onBossAttack: (kind) => {
        const text = { throw: 'МИНА ПО КУРСУ!', charge: 'УХОДИ! УДАРНАЯ ВОЛНА', hit: 'ТЕБЯ ЗАДЕЛО!' }[kind];
        if (!text) return;
        toast.textContent = text;
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 1100);
      },
      onHudUpdate: (hud) => {
        document.getElementById('btn-respawn').classList.toggle('alert', hud.missed);
        document.getElementById('boss-hud').classList.toggle('hidden', !hud.boss);
        if (hud.boss) {
          document.getElementById('boss-gap').textContent = hud.boss.gap > 0 ? `Демон впереди: ${hud.boss.gap} м` : `Ты впереди: ${-hud.boss.gap} м`;
          document.getElementById('boss-you').style.left = `${Math.min(1, hud.boss.you) * 100}%`;
          document.getElementById('boss-demon').style.left = `${Math.min(1, hud.boss.demon) * 100}%`;
        }
        hudPlace.innerHTML = `${hud.place}<small>/${hud.totalBoats}</small>`;
        hudLap.innerHTML = `${hud.lap}<small>/${hud.totalLaps}</small>`;
        hudGate.innerHTML = `${hud.nextGate + 1}<small>/${hud.totalGates}</small>`;
        hudTime.textContent = formatTime(hud.raceTime);
        hudSpeed.textContent = String(hud.speedKmh);
        hudBoostFill.style.width = `${Math.round(hud.boost * 100)}%`;
        const low = !hud.boosting && hud.boost < 0.3;
        const info = document.getElementById('drift-info');
        const level = hud.drift ? hud.drift.level : hud.turbo;
        info.className = hud.drift || hud.turbo ? `show l${level}` : hud.draft ? 'show draft' : '';
        info.firstChild.textContent = hud.drift ? 'ДРИФТ' : hud.turbo ? 'МИНИ-ТУРБО!' : hud.draft ? 'СЛИПСТРИМ' : '';
        info.lastChild.style.width = `${hud.drift ? hud.drift.charge * 100 : hud.turbo || hud.draft ? 100 : 0}%`;
        boostWrap.classList.toggle('active', hud.boosting);
        boostWrap.classList.toggle('low', low);
        boostLabel.textContent = (hud.boosting ? 'УСКОРЕНИЕ!' : low ? 'ЗАРЯЖАЕТСЯ…' : hud.boost >= 0.99 ? 'НИТРО ГОТОВО (SHIFT)' : 'НИТРО (SHIFT)')
          + (hud.shield > 0 ? ` · ЩИТ ${Math.ceil(hud.shield)}с` : '');
      },
      onPickup: (type) => {
        toast.textContent = type === 'coin' && engine.horror ? `+${25 * HORROR_BONUS} МОНЕТ`
          : type === 'shield' ? `ЩИТ НА ${engine.player.shieldTime} СЕКУНД` : PICKUP_TEXT[type];
        toast.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove('show'), 900);
        coinBalanceEl.textContent = String(shop.coins);
      },
      onRaceFinish: (res) => {
        refreshTopStats();
        if (res.boss) {
          showBossEnd(res);
          scheduleFinale(engine, res.won);
          return;
        }
        document.getElementById('finish-title').textContent = `${res.place} МЕСТО!`;
        document.getElementById('finish-subtitle').textContent = `Время гонки: ${formatTime(res.raceTime)}`;

        const standingsEl = document.getElementById('finish-standings');
        standingsEl.innerHTML = '';
        for (const row of res.standings) {
          const div = document.createElement('div');
          div.className = `standing-row${row.isPlayer ? ' player' : ''}`;
          div.innerHTML = `
            <div class="standing-left">
              <strong>#${row.place}</strong>
              <span class="mini-swatch" style="background:${String(row.color).replace(/"/g, "'")}"></span>
              <span>${row.name}</span>
            </div>
            <span>${row.isPlayer ? 'ВЫ' : 'ИИ'}</span>
          `;
          standingsEl.appendChild(div);
        }

        document.getElementById('rew-base').textContent = `+${res.reward.base}`;
        document.getElementById('rew-laps').textContent = `+${res.reward.lapBonus}`;
        const recRow = document.getElementById('rew-record-row');
        if (res.reward.recordBonus > 0) {
          recRow.classList.remove('hidden');
          document.getElementById('rew-record').textContent = `+${res.reward.recordBonus}`;
        } else {
          recRow.classList.add('hidden');
        }
        document.getElementById('rew-total').textContent = `+${res.reward.total} ●`;
      },
    });
  } catch (err) {
    const errEl = document.getElementById('error-banner');
    errEl.textContent = `Ошибка инициализации WebGL2:\n${err.message}`;
    errEl.classList.remove('hidden');
    console.error(err);
    return;
  }

  refreshTopStats();
  renderShop();
  updateVisibility('MENU');
  engine.start();
  setupNet(engine);
  setupFps();
  setupTouch(engine);

  // Button events
  document.getElementById('btn-race').addEventListener('click', () => {
    tryStart();
  });

  document.getElementById('btn-shop').addEventListener('click', () => {
    engine.mode = 'SHOP';
    renderShop();
    updateVisibility('SHOP');
  });

  document.getElementById('btn-shop-back').addEventListener('click', () => {
    engine.mode = 'MENU';
    updateVisibility('MENU');
  });

  document.getElementById('btn-shop-race').addEventListener('click', () => {
    tryStart();
  });

  document.getElementById('btn-boss-retry').addEventListener('click', tryStart);
  document.getElementById('btn-boss-menu').addEventListener('click', () => engine.returnToMenu());

  document.getElementById('btn-respawn').addEventListener('click', (e) => {
    engine.respawn();
    e.currentTarget.blur(); // иначе пробел (нитро) нажмёт кнопку ещё раз
  });

  // на телефоне click не приходит, пока другой палец держит руль, поэтому ловим само касание
  const pauseBtn = document.getElementById('btn-pause');
  let tappedAt = 0;
  const onPause = () => {
    // онлайн паузы нет: открываем меню комнаты с кнопкой выхода
    if (engine.net) document.getElementById('net-panel').classList.toggle('hidden');
    else engine.togglePause();
    pauseBtn.blur();
  };
  pauseBtn.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse') return;
    tappedAt = performance.now();
    onPause();
  });
  pauseBtn.addEventListener('click', () => {
    if (performance.now() - tappedAt > 700) onPause();
  });
  document.getElementById('btn-resume').addEventListener('click', () => {
    engine.togglePause();
  });
  document.getElementById('btn-restart').addEventListener('click', () => {
    tryStart();
  });
  document.getElementById('btn-pause-menu').addEventListener('click', () => {
    engine.returnToMenu();
  });

  document.getElementById('btn-finish-again').addEventListener('click', () => {
    tryStart();
  });
  document.getElementById('btn-finish-shop').addEventListener('click', () => {
    engine.returnToMenu();
    engine.mode = 'SHOP';
    renderShop();
    updateVisibility('SHOP');
  });
  document.getElementById('btn-finish-menu').addEventListener('click', () => {
    engine.returnToMenu();
  });

  document.getElementById('time-select').addEventListener('change', (e) => {
    engine.setTimePreset(e.target.value);
  });

  const soundBtn = document.getElementById('sound-btn');
  soundBtn.addEventListener('click', () => {
    const on = engine.sound.toggle();
    soundBtn.textContent = `Звук: ${on ? 'Вкл' : 'Выкл'}`;
  });

  for (const kind of ['music', 'sfx', 'scream']) {
    const slider = document.getElementById(`vol-${kind}`);
    slider.value = Math.round(engine.sound.volumes[kind] * 100);
    slider.addEventListener('input', () => engine.sound.setVolume(kind, slider.value / 100));
    slider.addEventListener('change', () => slider.blur());
  }

  const panel = document.getElementById('settings-panel');
  document.getElementById('quality-btn').addEventListener('click', () => {
    if (engine.mode === 'RACING') engine.togglePause();
    panel.classList.toggle('hidden');
  });
  document.getElementById('btn-settings-close').addEventListener('click', () => panel.classList.add('hidden'));
  const field = (k) => document.getElementById(`gfx-${k}`);
  field('preset').addEventListener('change', (e) => applyGraphics(PRESETS[e.target.value]));
  for (const k of ['shadows', 'lush', 'particles', 'bloom', 'vivid', 'cinema', 'grass', 'retro', 'scanlines', 'fps']) {
    field(k).addEventListener('change', () => applyGraphics({
      [k]: field(k).type === 'checkbox' ? field(k).checked : Number(field(k).value),
    }));
  }
  for (const k of ['brightness', 'contrast', 'saturation', 'vignette', 'fov', 'shake']) {
    field(k).addEventListener('input', () => { engine.gfx[k] = Number(field(k).value); saveGraphics(); });
  }
  document.getElementById('btn-gfx-reset').addEventListener('click', () => applyGraphics({ ...VISUAL, ...PRESETS.high }));
  panel.addEventListener('change', (e) => e.target.blur());
  document.querySelectorAll('.shop-tabs button').forEach((b) => b.addEventListener('click', () => {
    shopTab = b.dataset.tab;
    renderShop();
  }));
  let saved;
  try { saved = JSON.parse(localStorage.getItem('hydro_apex_gfx')); } catch { /* пусто */ }
  // сохранённые раньше настройки дополняем тем, что появилось в их пресете
  if (saved && saved.lush === undefined) saved = saved.name === 'retro' ? { ...saved, ...PRESETS.retro } : { ...PRESETS[saved.name], ...saved, lush: PRESETS[saved.name]?.lush || 0, cinema: !!PRESETS[saved.name]?.cinema, scanlines: saved.name === 'low' || saved.name === 'medium' ? saved.scanlines !== false : false };
  // на телефоне первый запуск сразу на низком
  applyGraphics(saved || (matchMedia('(pointer: coarse)').matches ? PRESETS.low : PRESETS.high));

  document.addEventListener('click', (e) => {
    if (e.target.closest('button')) engine.sound.playClick();
  });
  setupLanguage(document.getElementById('lang-btn'));
  document.getElementById('sound-btn').textContent = `Звук: ${engine.sound.enabled ? 'Вкл' : 'Выкл'}`;

  const OPTIONS = {
    difficulty: [['easy', 'Лёгкие'], ['normal', 'Обычные'], ['hard', 'Сложные'], ['expert', 'Эксперты'], ['insane', 'Безумные'], ['nightmare', 'Кошмарные']],
    rivals: [1, 3, 5, 7, 9, 11].map((n) => [n, String(n)]),
    laps: [[1, '1'], [2, '2'], [3, '3'], [5, '5']],
    bonuses: [[1, 'Вкл'], [0, 'Выкл']],
    mines: [[1, 'Вкл'], [0, 'Выкл']],
  };
  const LABELS = { difficulty: 'Соперники', rivals: 'Катеров', laps: 'Кругов', bonuses: 'Щиты', mines: 'Мины' };
  const match = { difficulty: 'normal', rivals: 3, laps: 2, bonuses: 1, mines: 1 };
  try { Object.assign(match, JSON.parse(localStorage.getItem('hydro_apex_match'))); } catch { /* пусто */ }
  const box = document.getElementById('match-setup');
  function renderMatch() {
    box.innerHTML = '';
    document.getElementById('btn-race').textContent = shop.horrorOn ? 'Финальная битва' : 'Выйти на старт';
    if (shop.horrorOn) {
      // в хорроре настраивать нечего: один соперник
      const { have, need } = seals(shop);
      box.innerHTML = `<div class="seal-box"><div>Соперник: Демон</div><div>Кругов: ${BOSS.laps}</div><div>Печати силы: ${have}/${need}</div></div>`;
      engine.setMatch(match);
      return;
    }
    for (const [key, list] of Object.entries(OPTIONS)) {
      const i = Math.max(0, list.findIndex(([v]) => v === match[key]));
      const row = document.createElement('div');
      row.className = 'match-row';
      row.innerHTML = `<span>${LABELS[key]}</span><button>◄</button><b>${list[i][1]}</b><button>►</button>`;
      row.querySelectorAll('button').forEach((btn, n) => btn.addEventListener('click', () => {
        match[key] = list[(i + (n ? 1 : list.length - 1)) % list.length][0];
        try { localStorage.setItem('hydro_apex_match', JSON.stringify(match)); } catch { /* недоступно */ }
        renderMatch();
      }));
      box.appendChild(row);
    }
    engine.setMatch(match);
    const reward = document.createElement('div');
    reward.className = 'match-reward';
    reward.textContent = `Награда ×${engine.rewardMult().toFixed(1)}`;
    box.appendChild(reward);
  }
  renderMatch();
  engine.setHorror(shop.horrorOn);
  startHorror(engine);

  // проверка скримера: открой игру с ?scare в конце адреса и кликни один раз
  if (new URLSearchParams(location.search).has('scare')) {
    window.addEventListener('click', () => {
      if (!engine.sound.enabled) engine.sound.toggle();
      if (!engine.sound.ctx) engine.sound.init();
      document.getElementById('sound-btn').textContent = 'Звук: Вкл';
      scheduleFinale(engine, false);
    }, { once: true });
  }

  // Keyboard Controls
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      if (engine.mode === 'RACING' || engine.mode === 'PAUSED') {
        engine.togglePause();
      }
      return;
    }
    if (e.code === 'KeyR' && !e.repeat) engine.respawn();
    engine.keys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    engine.keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    engine.keys.clear();
  });
});
