// Морда демона для скримеров: рога и красная шкура, как у босса, но в подробностях
const rand = (a, b) => a + Math.random() * (b - a);

export function paintDemonFace(size = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.scale(size / 1024, size / 1024);

  const path = (pts) => { // плавный замкнутый контур
    g.beginPath();
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    g.moveTo(...mid(pts[pts.length - 1], pts[0]));
    pts.forEach((p, i) => g.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % pts.length])));
    g.closePath();
  };
  const radial = (x, y, r, stops) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(([at, col]) => gr.addColorStop(at, col));
    return gr;
  };
  const blob = (x, y, rx, ry, fill, tilt = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, tilt, 0, 7); g.fill(); };
  const soft = (x, y, r, col) => blob(x, y, r, r, radial(x, y, r, [[0, col], [1, 'rgba(0,0,0,0)']]));
  const line = (pts, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); };

  // рога с кольцами
  for (const s of [-1, 1]) {
    const at = (t) => {
      const q = 1 - t, p = [[150, 330], [520, 250], [460, -30], [250, -10]];
      return [0, 1].map((a) => q * q * q * p[0][a] + 3 * q * q * t * p[1][a] + 3 * q * t * t * p[2][a] + t * t * t * p[3][a]);
    };
    for (let i = 0; i <= 60; i++) {
      const [x, y] = at(i / 60), r = 70 * (1 - i / 64);
      blob(512 + s * x, y, r, r, radial(512 + s * x - s * r * 0.3, y + r * 0.4, r * 1.3, [[0, i % 5 ? '#6b5648' : '#2a1c16'], [1, '#080403']]));
    }
  }

  // вытянутый худой череп с острым подбородком
  const skull = [[512, 120], [700, 170], [812, 330], [852, 470], [740, 610], [770, 770], [640, 900], [512, 1015], [384, 900], [254, 770], [284, 610], [172, 470], [212, 330], [324, 170]];
  path(skull);
  g.fillStyle = radial(512, 640, 520, [[0, '#c4361c'], [0.45, '#7d0f08'], [0.8, '#2c0302'], [1, '#050000']]);
  g.fill();
  g.save();
  g.clip();
  for (let i = 0; i < 2600; i++) { // поры и гниль
    blob(rand(170, 860), rand(120, 1010), rand(1, 9), rand(1, 6), Math.random() < 0.8 ? `rgba(10,0,0,${rand(0.08, 0.4)})` : `rgba(255,150,120,${rand(0.05, 0.18)})`, rand(0, 3));
  }
  // раскалённые трещины
  const crack = (x, y, a, w) => {
    if (w < 0.8) return;
    const nx = x + Math.cos(a) * rand(12, 30), ny = y + Math.sin(a) * rand(12, 30);
    line([[x, y], [nx, ny]], 'rgba(8,0,0,0.9)', w * 2.4);
    line([[x, y], [nx, ny]], `rgba(255,${rand(60, 140) | 0},0,0.75)`, w * 0.6);
    crack(nx, ny, a + rand(-0.7, 0.7), w * 0.83);
    if (Math.random() < 0.18) crack(nx, ny, a + rand(-1.5, 1.5), w * 0.6);
  };
  for (const [x, y, a] of [[512, 130, 1.6], [430, 160, 2.2], [600, 170, 0.9], [200, 440, 0.2], [830, 450, 2.9], [290, 760, -0.4], [740, 760, 3.5]]) crack(x, y, a, rand(4, 6));
  // впалые щёки и морщины на лбу
  for (const s of [-1, 1]) soft(512 + s * 250, 610, 130, 'rgba(0,0,0,0.85)');
  for (let i = 0; i < 6; i++) line([[380 + i * 8, 215 + i * 24], [450, 245 + i * 22], [512, 225 + i * 26], [574, 245 + i * 22], [644 - i * 8, 215 + i * 24]], 'rgba(5,0,0,0.6)', 7);
  g.restore();

  // глазницы, горящие глаза с вертикальным зрачком
  for (const s of [-1, 1]) {
    const x = 512 + s * 150, y = s < 0 ? 415 : 400;
    soft(x, y, 170, 'rgba(0,0,0,1)');
    blob(x, y, 118, 74, '#000', s * -0.38);
    soft(x, y + 6, 95, 'rgba(255,60,0,0.75)');
    blob(x, y + 6, 46, 33, radial(x, y + 6, 48, [[0, '#fffbe0'], [0.35, '#ffd000'], [0.75, '#e03000'], [1, '#500000']]), s * -0.38);
    for (let i = 0; i < 9; i++) { const a = rand(0, 6.28); line([[x + Math.cos(a) * 45, y + 6 + Math.sin(a) * 30], [x + Math.cos(a) * 18, y + 6 + Math.sin(a) * 12]], 'rgba(120,0,0,0.9)', 2.5); }
    blob(x, y + 6, 5, 30, '#000');
    blob(x + 14, y - 6, 6, 5, '#fff');
    // тяжёлая надбровная дуга
    path([[512 + s * 25, 392], [512 + s * 90, 340], [512 + s * 230, 270], [512 + s * 320, 290], [512 + s * 215, 325], [512 + s * 110, 385], [512 + s * 45, 430]]);
    g.fillStyle = '#190100'; g.fill();
    line([[512 + s * 30, 390], [512 + s * 120, 325], [512 + s * 270, 268]], 'rgba(220,70,30,0.6)', 5);
    for (let i = 0; i < 4; i++) { const dx = x + rand(-60, 60); line([[dx, y + 50], [dx + rand(-8, 8), y + rand(110, 190)], [dx + rand(-14, 14), y + rand(190, 290)]], 'rgba(20,0,0,0.85)', rand(4, 10)); }
    // ноздри-щели
    blob(512 + s * 27, 545, 11, 40, '#000', s * 0.45);
  }

  // пасть от уха до уха
  const top = (x) => 640 - Math.pow(Math.abs(x - 512) / 300, 2) * 115 + Math.sin(x / 23) * 6;
  const bottom = (x) => 955 - Math.pow(Math.abs(x - 512) / 300, 2) * 385;
  const xs = Array.from({ length: 31 }, (_, i) => 212 + i * 20);
  const mouth = () => {
    g.beginPath();
    xs.forEach((x, i) => (i ? g.lineTo(x, top(x)) : g.moveTo(x, top(x))));
    [...xs].reverse().forEach((x) => g.lineTo(x, Math.max(top(x), bottom(x))));
    g.closePath();
  };
  mouth();
  g.fillStyle = radial(512, 780, 300, [[0, '#3a0000'], [0.35, '#120000'], [1, '#000']]); g.fill();
  g.lineWidth = 34; g.strokeStyle = '#560505'; g.stroke();
  g.lineWidth = 8; g.strokeStyle = '#c0281c'; g.stroke();
  // два ряда игольчатых зубов
  const tooth = (x, y, len, w, dark) => {
    const gr = g.createLinearGradient(x, y, x, y + len);
    gr.addColorStop(0, dark ? '#3b2412' : '#7a4a20'); gr.addColorStop(0.4, dark ? '#8a7650' : '#e8d9a8'); gr.addColorStop(1, dark ? '#a8986c' : '#fffbe8');
    g.fillStyle = gr;
    g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w * 0.3, y + len * 0.6, x + rand(-10, 10), y + len); g.quadraticCurveTo(x + w * 0.6, y + len * 0.4, x + w, y); g.fill();
  };
  for (const dark of [true, false]) {
    for (let x = 245; x < 785; x += rand(17, 30)) {
      const gap = bottom(x) - top(x), k = dark ? 0.3 : 0.55;
      tooth(x, top(x) + (dark ? 26 : 0), gap * rand(k * 0.4, k), rand(8, 15), dark);
      tooth(x + 11, bottom(x) - (dark ? 26 : 0), -gap * rand(k * 0.35, k * 0.85), rand(7, 13), dark);
    }
  }
  // слюна и кровь
  for (let i = 0; i < 16; i++) {
    const x = rand(300, 720);
    line([[x, top(x) + 20], [x + rand(-16, 16), (top(x) + bottom(x)) / 2], [x + rand(-8, 8), bottom(x) - 10]], `rgba(230,200,190,${rand(0.15, 0.45)})`, rand(1, 4));
  }
  for (let i = 0; i < 22; i++) { const x = rand(280, 740), y = bottom(x); line([[x, y], [x + rand(-5, 5), y + rand(30, 130)]], 'rgba(110,0,0,0.95)', rand(3, 9)); }
  return c;
}
