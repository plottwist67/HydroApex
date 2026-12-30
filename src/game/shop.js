// Boat Livery Catalog, Coin Economy & LocalStorage Persistence

export const BOAT_PAINTS = [
  {
    id: 'pearl_white',
    name: 'Белая Жемчужина',
    desc: 'Классический гоночный гелькоут',
    price: 0,
    hull: [0.92, 0.94, 0.96],
    accent: [0.06, 0.34, 0.78],
    metallic: 0.15,
    clearcoat: 0.95,
    swatch: 'linear-gradient(135deg, #eef2f7 55%, #1258c7 55%)',
  },
  {
    id: 'crimson_carbon',
    name: 'Огненный Карбон',
    desc: 'Яркий кармин с чёрным акцентом',
    price: 120,
    hull: [0.82, 0.08, 0.10],
    accent: [0.09, 0.10, 0.12],
    metallic: 0.55,
    clearcoat: 1.0,
    swatch: 'linear-gradient(135deg, #d11419 55%, #181a1f 55%)',
  },
  {
    id: 'ocean_sapphire',
    name: 'Океанский Сапфир',
    desc: 'Глубокий синий металлик',
    price: 200,
    hull: [0.05, 0.22, 0.62],
    accent: [0.78, 0.84, 0.90],
    metallic: 0.78,
    clearcoat: 1.0,
    swatch: 'linear-gradient(135deg, #0d389e 55%, #c7d6e6 55%)',
  },
  {
    id: 'solar_storm',
    name: 'Солнечный Шторм',
    desc: 'Спортивный жёлтый болид',
    price: 300,
    hull: [0.95, 0.72, 0.04],
    accent: [0.10, 0.11, 0.14],
    metallic: 0.35,
    clearcoat: 0.95,
    swatch: 'linear-gradient(135deg, #f2b80a 55%, #1a1c24 55%)',
  },
  {
    id: 'emerald_squall',
    name: 'Изумрудный Шквал',
    desc: 'Морской изумруд и золото',
    price: 420,
    hull: [0.04, 0.45, 0.32],
    accent: [0.88, 0.70, 0.20],
    metallic: 0.72,
    clearcoat: 1.0,
    swatch: 'linear-gradient(135deg, #0a7352 55%, #e0b333 55%)',
  },
  {
    id: 'arctic_titanium',
    name: 'Арктический Титан',
    desc: 'Матовый титан с бирюзой',
    price: 550,
    hull: [0.46, 0.50, 0.56],
    accent: [0.05, 0.78, 0.88],
    metallic: 0.88,
    clearcoat: 0.75,
    swatch: 'linear-gradient(135deg, #75808f 55%, #0dc7e0 55%)',
  },
  {
    id: 'champ_gold',
    name: 'Золотой Триумф',
    desc: 'Чемпионское жидкое золото',
    price: 750,
    hull: [0.88, 0.64, 0.14],
    accent: [0.08, 0.08, 0.10],
    metallic: 0.92,
    clearcoat: 1.0,
    swatch: 'linear-gradient(135deg, #e0a324 55%, #14141a 55%)',
  },
  {
    id: 'ultraviolet',
    name: 'Ультрамарин Неон',
    desc: 'Перламутр с неоновым акцентом',
    price: 950,
    hull: [0.24, 0.10, 0.65],
    accent: [0.95, 0.22, 0.58],
    metallic: 0.84,
    clearcoat: 1.0,
    swatch: 'linear-gradient(135deg, #3d1aa6 55%, #f23894 55%)',
  },
  { id: 'lime', name: 'Кислотный Лайм', desc: 'Ядовито-зелёный, видно из космоса', price: 180, hull: [0.35, 0.85, 0.05], accent: [0.05, 0.06, 0.05], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #84e627 55%, #272b27 55%)' },
  { id: 'sunset_orange', name: 'Оранжевый Рассвет', desc: 'Цвет рассвета с белыми полосами', price: 220, hull: [0.95, 0.38, 0.02], accent: [0.95, 0.95, 0.9], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #f68b16 55%, #f6f6ee 55%)' },
  { id: 'pink', name: 'Розовая Комета', desc: 'Дерзкий розовый с перламутром', price: 260, hull: [0.95, 0.25, 0.55], accent: [0.95, 0.95, 0.98], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #f66baf 55%, #f6f6fb 55%)' },
  { id: 'black', name: 'Чёрная Ночь', desc: 'Чёрный корпус и красные клинки', price: 340, hull: [0.015, 0.015, 0.02], accent: [0.7, 0.02, 0.02], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #121216 55%, #cc1616 55%)' },
  { id: 'turquoise', name: 'Бирюзовая Лагуна', desc: 'Тёплое море и белый песок', price: 380, hull: [0.02, 0.65, 0.65], accent: [0.95, 0.9, 0.75], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #16c2c2 55%, #f6eed5 55%)' },
  { id: 'violet', name: 'Фиолетовый Туман', desc: 'Пурпурная дымка с ледяным отливом', price: 460, hull: [0.35, 0.08, 0.6], accent: [0.1, 0.8, 0.9], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #8434b9 55%, #3cddee 55%)' },
  { id: 'chocolate', name: 'Тёмный Шоколад', desc: 'Горький шоколад с карамелью', price: 500, hull: [0.18, 0.07, 0.03], accent: [0.85, 0.65, 0.35], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #57301c 55%, #e6c284 55%)' },
  { id: 'silver', name: 'Жидкое Серебро', desc: 'Зеркальный металл с графитом', price: 650, hull: [0.75, 0.77, 0.8], accent: [0.1, 0.12, 0.15], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #d5d8dd 55%, #3c434d 55%)' },
  { id: 'army', name: 'Болотный Камуфляж', desc: 'Незаметен среди камышей', price: 700, hull: [0.14, 0.18, 0.05], accent: [0.35, 0.28, 0.12], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #4a5727 55%, #847343 55%)' },
  { id: 'blood', name: 'Кровавый Рубин', desc: 'Густой рубин, будто ещё не высох', price: 1200, hull: [0.35, 0, 0.01], accent: [0.01, 0.01, 0.01], metallic: 0.6, clearcoat: 1.0, swatch: 'linear-gradient(135deg, #84000e 55%, #0e0e0e 55%)' },
];

// цены строго растут по порядку в магазине
const LADDER = [0, 400, 600, 800, 1000, 1300, 1600, 2000, 2400, 2800, 3300, 3800, 4400, 5000, 5700, 6500, 7500, 9000];
BOAT_PAINTS.sort((a, b) => a.price - b.price).forEach((p, i) => { p.price = LADDER[i]; });

// скины с узорами
BOAT_PAINTS.push(
  { id: 'tex_stripes', name: 'Гоночные Полосы', desc: 'Две широкие полосы вдоль корпуса', price: 5500, pattern: 1, hull: [0.8, 0.8, 0.82], accent: [0.6, 0.01, 0.01], metallic: 0.3, clearcoat: 1.0, swatch: 'linear-gradient(90deg,#eee 30%,#c11 30% 42%,#eee 42% 58%,#c11 58% 70%,#eee 70%)' },
  { id: 'tex_camo', name: 'Лесной Охотник', desc: 'Пятнистый армейский камуфляж', price: 6000, pattern: 2, hull: [0.12, 0.18, 0.05], accent: [0.3, 0.22, 0.09], metallic: 0.3, clearcoat: 1.0, swatch: 'radial-gradient(circle at 30% 40%,#8a7a45 25%,transparent 26%),radial-gradient(circle at 70% 60%,#263012 30%,#55662a 31%)' },
  { id: 'tex_flames', name: 'Адское Пламя', desc: 'Языки огня от самого носа', price: 6500, pattern: 3, hull: [0.012, 0.012, 0.012], accent: [0.9, 0.12, 0], metallic: 0.3, clearcoat: 1.0, swatch: 'linear-gradient(135deg,#111 40%,#e42 60%,#fc2)' },
  { id: 'tex_checker', name: 'Клетчатый Флаг', desc: 'Для тех, кто приезжает первым', price: 7000, pattern: 4, hull: [0.85, 0.85, 0.85], accent: [0.015, 0.015, 0.015], metallic: 0.3, clearcoat: 1.0, swatch: 'repeating-conic-gradient(#111 0 25%,#eee 0 50%) 0 0/20px 20px' },
  { id: 'tex_tiger', name: 'Тигр', desc: 'Рваные чёрные полосы на рыжем', price: 7500, pattern: 5, hull: [0.9, 0.35, 0.01], accent: [0.012, 0.008, 0.005], metallic: 0.3, clearcoat: 1.0, swatch: 'repeating-linear-gradient(115deg,#f81 0 9px,#111 9px 14px)' },
  { id: 'tex_carbon', name: 'Карбон', desc: 'Плетёное углеволокно', price: 8000, pattern: 6, hull: [0.02, 0.02, 0.024], accent: [0.14, 0.15, 0.17], metallic: 0.3, clearcoat: 1.0, swatch: 'repeating-conic-gradient(#222 0 25%,#555 0 50%) 0 0/8px 8px' },
  { id: 'tex_waves', name: 'Морская Волна', desc: 'Волнистые линии цвета прибоя', price: 8500, pattern: 10, hull: [0.01, 0.12, 0.45], accent: [0.6, 0.85, 0.9], metallic: 0.3, clearcoat: 1.0, swatch: 'repeating-radial-gradient(circle at 50% 120%,#14a 0 8px,#cef 8px 12px)' },
  { id: 'tex_scales', name: 'Чешуя Дракона', desc: 'Изумрудные чешуйки с золотым краем', price: 9500, pattern: 9, hull: [0.02, 0.3, 0.12], accent: [0.8, 0.55, 0.05], metallic: 0.3, clearcoat: 1.0, swatch: 'radial-gradient(circle,#175 55%,#da3 65%,#175 75%) 0 0/16px 16px' },
  { id: 'tex_pixel', name: 'Пиксельный Камуфляж', desc: 'Квадратный камуфляж в духе старых игр', price: 10000, pattern: 11, hull: [0.25, 0.3, 0.35], accent: [0.65, 0.68, 0.7], metallic: 0.3, clearcoat: 1.0, swatch: 'repeating-conic-gradient(#567 0 25%,#bcd 0 50%,#345 0 75%,#567 0) 0 0/18px 18px' },
  { id: 'tex_galaxy', name: 'Галактика', desc: 'Туманности и светящиеся звёзды', price: 11500, pattern: 7, hull: [0.012, 0.006, 0.07], accent: [0.35, 0.03, 0.45], metallic: 0.3, clearcoat: 1.0, swatch: 'radial-gradient(circle at 25% 30%,#fff 2%,transparent 3%),radial-gradient(circle at 70% 70%,#fff 2%,transparent 3%),linear-gradient(135deg,#103,#92b,#103)' },
  { id: 'tex_lava', name: 'Лавовый Разлом', desc: 'Корка с раскалёнными трещинами', price: 13000, pattern: 8, hull: [0.015, 0.008, 0.006], accent: [1, 0.18, 0], metallic: 0.3, clearcoat: 1.0, swatch: 'repeating-linear-gradient(60deg,#210 0 12px,#f60 12px 15px)' },
  { id: 'tex_holo', name: 'Голограмма', desc: 'Переливается всеми цветами радуги', price: 15000, pattern: 12, hull: [0.8, 0.8, 0.8], accent: [0.1, 0.1, 0.1], metallic: 0.3, clearcoat: 1.0, swatch: 'linear-gradient(135deg,#f66,#fd6,#6f9,#6cf,#c7f)' },
  { id: 'tex_pacman', name: 'PacMan', desc: 'Золотой глянец с огненными полумесяцами и звёздами', price: 10500, skinTex: 'pacman', skinScale: 0.28, hull: [0.98, 0.66, 0.02], accent: [0.95, 0.14, 0.02], metallic: 0.35, clearcoat: 1.0, swatch: "url('./assets/skins/pacman.png') center / cover no-repeat" },
  { id: 'tex_grainy_red', name: 'Зернистый красный', desc: 'Яркий светящийся рубин с угольной крошкой', price: 2900, skinTex: 'grainy_red', skinScale: 0.11, skinBoost: 1.0, hull: [1.0, 0.08, 0.06], accent: [0.06, 0.06, 0.06], metallic: 0.65, clearcoat: 1.0, swatch: "url('./assets/skins/grainy_red.png') center / cover no-repeat" },
);

// Сортируем весь каталог скинов строго по возрастанию цены
BOAT_PAINTS.sort((a, b) => a.price - b.price || (a.pattern || 0) - (b.pattern || 0));

export const HORROR_PRICE = 6666;
export const HORROR_BONUS = 2; // во сколько раз больше денег в хорроре

export const UPGRADES = [
  { id: 'engine', name: 'Форсированный мотор', desc: '+4% тяги за уровень', prices: [800, 1800, 3600] },
  { id: 'tank', name: 'Большой нитро-бак', desc: 'Нитро тратится на 15% медленнее за уровень', prices: [650, 1450, 2900] },
  { id: 'shield', name: 'Долгий щит', desc: '+2 секунды щита за уровень', prices: [500, 1200, 2300] },
  { id: 'magnet', name: 'Магнит монет', desc: 'Монеты подбираются издалека', prices: [900, 1900, 3900] },
];

export const EFFECTS = [
  { id: 'fire_orange', kind: 'nitro', name: 'Оранжевое пламя', desc: 'Классический огонь из сопла', price: 0, color: [2.2, 0.75, 0.05] },
  { id: 'fire_blue', kind: 'nitro', name: 'Синее пламя', desc: 'Холодное пламя, как у газовой горелки', price: 500, color: [0.1, 0.7, 2.4] },
  { id: 'fire_green', kind: 'nitro', name: 'Ядовитое пламя', desc: 'Кислотный хвост за кормой', price: 900, color: [0.3, 2.2, 0.1] },
  { id: 'fire_purple', kind: 'nitro', name: 'Пурпурное пламя', desc: 'Колдовское свечение на скорости', price: 1500, color: [1.5, 0.15, 2.2] },
  { id: 'dome_blue', kind: 'shield', name: 'Голубой щит', desc: 'Спокойный купол цвета льда', price: 0, color: [0.1, 1.2, 2.2] },
  { id: 'dome_gold', kind: 'shield', name: 'Золотой щит', desc: 'Защита с королевским блеском', price: 600, color: [2.2, 1.4, 0.1] },
  { id: 'dome_pink', kind: 'shield', name: 'Розовый щит', desc: 'Яркий пузырь, который не лопнет', price: 1000, color: [2.2, 0.2, 1.1] },
  { id: 'dome_red', kind: 'shield', name: 'Алый щит', desc: 'Грозный барьер цвета тревоги', price: 1600, color: [2.2, 0.08, 0.05] },
  { id: 'fire_white', kind: 'nitro', name: 'Белая плазма', desc: 'Ослепительный хвост кометы', price: 2500, color: [2.2, 2.2, 2.4] },
  { id: 'fire_pink', kind: 'nitro', name: 'Розовое пламя', desc: 'Неоновый выхлоп', price: 3000, color: [2.4, 0.2, 1.2] },
  { id: 'fire_void', kind: 'nitro', name: 'Тёмная материя', desc: 'Почти чёрный след с фиолетовой искрой', price: 4500, color: [0.12, 0.0, 0.3] },
  { id: 'fire_rainbow', kind: 'nitro', name: 'Радужное пламя', desc: 'Меняет цвет на ходу', price: 7000, color: [2.0, 0.6, 1.6], rainbow: true },
  { id: 'dome_green', kind: 'shield', name: 'Изумрудный щит', desc: 'Зелёный купол', price: 2000, color: [0.1, 2.2, 0.5] },
  { id: 'dome_white', kind: 'shield', name: 'Призрачный щит', desc: 'Бледное свечение', price: 2800, color: [1.6, 1.8, 2.0] },
  { id: 'dome_rainbow', kind: 'shield', name: 'Радужный щит', desc: 'Переливается всеми цветами', price: 6500, color: [2.0, 0.6, 1.6], rainbow: true },
  { id: 'spray_white', kind: 'spray', name: 'Обычные брызги', desc: 'Чистая вода', price: 0, color: [1, 1, 1] },
  { id: 'spray_cyan', kind: 'spray', name: 'Ледяные брызги', desc: 'Голубой след за кормой', price: 800, color: [0.35, 1.3, 1.8] },
  { id: 'spray_gold', kind: 'spray', name: 'Золотые брызги', desc: 'След чемпиона', price: 2500, color: [2.0, 1.4, 0.25] },
  { id: 'spray_pink', kind: 'spray', name: 'Розовые брызги', desc: 'Сахарная вата на воде', price: 1800, color: [1.9, 0.45, 1.2] },
  { id: 'spray_toxic', kind: 'spray', name: 'Кислотные брызги', desc: 'Светятся зелёным', price: 1800, color: [0.5, 2.0, 0.2] },
  { id: 'spray_blood', kind: 'spray', name: 'Багровые брызги', desc: 'Вода помнит всё', price: 3500, color: [1.4, 0.06, 0.04] },
  { id: 'spray_rainbow', kind: 'spray', name: 'Радужные брызги', desc: 'Цвет бежит по кругу', price: 8000, color: [2.0, 0.6, 1.6], rainbow: true },
];

const STORAGE_KEY = 'hydro_apex_save_v1';

export class ShopState {
  constructor() {
    this.coins = 150;
    this.ownedIds = new Set(['pearl_white']);
    this.selectedId = 'pearl_white';
    this.bestLap = null;
    this.racesWon = 0;
    this.horrorOwned = false;
    this.horrorOn = false;
    this.bossBeaten = false;
    this.levels = {};
    this.ownedFx = new Set(['fire_orange', 'dome_blue', 'spray_white']);
    this.fx = { nitro: 'fire_orange', shield: 'dome_blue', spray: 'spray_white' };
    this.preview = {}; // что примеряем в магазине (не сохраняется)
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (typeof data.coins === 'number' && data.coins >= 0) this.coins = Math.floor(data.coins);
      if (Array.isArray(data.ownedIds)) {
        this.ownedIds = new Set(['pearl_white', ...data.ownedIds]);
      }
      if (typeof data.selectedId === 'string' && this.ownedIds.has(data.selectedId)) {
        this.selectedId = data.selectedId;
      }
      if (typeof data.bestLap === 'number') this.bestLap = data.bestLap;
      if (typeof data.racesWon === 'number') this.racesWon = data.racesWon;
      this.horrorOwned = !!data.horrorOwned;
      this.horrorOn = !!data.horrorOn;
      this.bossBeaten = !!data.bossBeaten;
      Object.assign(this.levels, data.levels);
      for (const id of data.ownedFx || []) this.ownedFx.add(id);
      Object.assign(this.fx, data.fx);
    } catch {
      // ignore corrupted storage
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        coins: this.coins,
        ownedIds: Array.from(this.ownedIds),
        selectedId: this.selectedId,
        bestLap: this.bestLap,
        racesWon: this.racesWon,
        horrorOwned: this.horrorOwned,
        horrorOn: this.horrorOn,
        bossBeaten: this.bossBeaten,
        levels: this.levels,
        ownedFx: Array.from(this.ownedFx),
        fx: this.fx,
      }));
    } catch {
      // ignore storage quota errors
    }
  }

  getSelectedPaint() {
    return BOAT_PAINTS.find((p) => p.id === this.selectedId) || BOAT_PAINTS[0];
  }

  isOwned(id) {
    return this.ownedIds.has(id);
  }

  buyOrSelect(id) {
    const paint = BOAT_PAINTS.find((p) => p.id === id);
    if (!paint) return { ok: false, reason: 'not_found' };

    if (this.ownedIds.has(id)) {
      this.selectedId = id;
      this.save();
      return { ok: true, action: 'selected', paint };
    }

    if (this.coins < paint.price) {
      return { ok: false, reason: 'insufficient_coins', needed: paint.price - this.coins };
    }

    this.coins -= paint.price;
    this.ownedIds.add(id);
    this.selectedId = id;
    this.save();
    return { ok: true, action: 'purchased', paint };
  }

  buyOrToggleHorror() {
    if (!this.horrorOwned) {
      if (this.coins < HORROR_PRICE) return false;
      this.coins -= HORROR_PRICE;
      this.horrorOwned = true;
    }
    this.horrorOn = !this.horrorOn;
    this.save();
    return true;
  }

  level(id) {
    return this.levels[id] || 0;
  }

  buyUpgrade(id) {
    const up = UPGRADES.find((u) => u.id === id);
    const price = up.prices[this.level(id)];
    if (price === undefined) return { ok: false, max: true };
    if (this.coins < price) return { ok: false, needed: price - this.coins };
    this.coins -= price;
    this.levels[id] = this.level(id) + 1;
    this.save();
    return { ok: true };
  }

  buyOrSelectFx(id) {
    const fx = EFFECTS.find((e) => e.id === id);
    if (!this.ownedFx.has(id)) {
      if (this.coins < fx.price) return { ok: false, needed: fx.price - this.coins };
      this.coins -= fx.price;
      this.ownedFx.add(id);
    }
    this.fx[fx.kind] = id;
    this.save();
    return { ok: true };
  }

  fxColor(kind) {
    const fx = EFFECTS.find((e) => e.id === (this.preview[kind] || this.fx[kind])) || EFFECTS.find((e) => e.kind === kind);
    if (!fx.rainbow) return fx.color;
    const h = performance.now() / 400;
    return [0, 2.1, 4.2].map((o) => 1.2 + Math.cos(h + o));
  }

  awardRaceCoins(place, lapsCount, isNewBest = false, mult = 1) {
    const placeRewards = { 1: 300, 2: 200, 3: 130, 4: 80 };
    const base = Math.round((placeRewards[place] ?? 60) * mult);
    const lapBonus = lapsCount * 25 * (this.horrorOn ? HORROR_BONUS : 1);
    const recordBonus = isNewBest ? 50 : 0;
    const total = base + lapBonus + recordBonus;
    this.coins += total;
    if (place === 1) this.racesWon += 1;
    this.save();
    return { base, lapBonus, recordBonus, total };
  }
}
