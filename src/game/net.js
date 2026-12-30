// Мультиплеер по коду комнаты: WebRTC (PeerJS), хост пересылает данные остальным
import { BoatBody } from './boatPhysics.js';
import { BOAT_PAINTS } from './shop.js';
import { LanPeer } from './lanPeer.js';
import { RelayPeer } from './relayPeer.js';

const PREFIX = 'hydro-apex-';
const MAX = 4;
const clean = (s) => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, 14) || 'Игрок';
const num = (v) => (Number.isFinite(v) ? v : 0);

export function setupNet(engine) {
  const $ = (id) => document.getElementById(id);
  const panel = $('net-panel');
  let peer = null, host = false, myId = '', players = [], conns = [], sentAt = 0, race = 0, timer = 0;
  const boats = new Map();
  const status = (t) => { $('net-status').textContent = t; };
  const me = () => ({ name: clean($('net-name').value), paint: engine.shop.getSelectedPaint().id });

  // игра открыта через server.py: соединяемся через него, а не напрямую
  let lan = false;
  fetch('/lan/ping').then(async (r) => { lan = r.ok && (await r.text()) === 'lan'; }).catch(() => {});

  function render() {
    const inRoom = !!peer;
    $('net-join-box').hidden = inRoom;
    $('net-leave').hidden = !inRoom;
    $('net-start').hidden = !(inRoom && host);
    $('net-start').disabled = players.length < 2;
    $('net-list').textContent = players.map((p) => p.name).join('\n');
  }

  function leave(message = '') {
    clearTimeout(timer);
    const old = peer;
    peer = null;
    old?.destroy();
    conns = [];
    players = [];
    boats.clear();
    const wasRacing = engine.net && engine.mode !== 'MENU';
    engine.net = null;
    if (wasRacing) engine.returnToMenu();
    if (wasRacing && message) panel.classList.remove('hidden');
    status(message);
    render();
  }

  const broadcast = (msg, except) => conns.forEach((c) => c !== except && c.open && c.send(msg));
  const lobby = () => { broadcast({ t: 'lobby', players }); render(); };

  function drop(id) {
    const boat = boats.get(id);
    boats.delete(id);
    players = players.filter((p) => p.id !== id);
    if (!boat) return;
    engine.aiBoats = engine.aiBoats.filter((b) => b !== boat);
    engine.racers = engine.racers.filter((b) => b !== boat);
    engine.standings = engine.standings.filter((b) => b !== boat);
    if (boats.size || !engine.net || engine.mode === 'MENU') return;
    // соперников не осталось: гонку заканчиваем, с экрана финиша выходим в меню
    if (engine.mode === 'RACING' || engine.mode === 'PAUSED') engine.net.alone = true;
    else backToLobby();
  }

  function backToLobby() {
    engine.returnToMenu();
    status('Соперник вышел');
    panel.classList.remove('hidden');
  }

  function start(msg) {
    boats.clear();
    race = msg.race;
    players = msg.players;
    for (const p of players) {
      if (p.id === myId) continue;
      const paint = BOAT_PAINTS.find((x) => x.id === p.paint) || BOAT_PAINTS[0];
      const boat = new BoatBody({ name: clean(p.name), isPlayer: false, paint, x: 0, z: 0, yaw: 0 });
      boat.remote = p.id;
      boats.set(p.id, boat);
    }
    engine.net = {
      laps: msg.laps,
      slot: Math.max(0, players.findIndex((p) => p.id === myId)),
      order: players.map((p) => (p.id === myId ? engine.player : boats.get(p.id))),
      apply(boat, dt, time, terrain) {
        boat.update(dt, time, terrain, { throttle: 0, steer: 0, boost: false });
        const s = boat.target;
        if (!s) return;
        const k = Math.min(1, dt * 12);
        // предсказываем путь между пакетами
        s[0] += s[3] * dt;
        s[1] += s[4] * dt;
        const far = Math.hypot(s[0] - boat.pos[0], s[1] - boat.pos[2]) > 25;
        boat.pos[0] += (s[0] - boat.pos[0]) * (far ? 1 : k);
        boat.pos[2] += (s[1] - boat.pos[2]) * (far ? 1 : k);
        boat.yaw += Math.atan2(Math.sin(s[2] - boat.yaw), Math.cos(s[2] - boat.yaw)) * k;
        boat.vel[0] = s[3];
        boat.vel[2] = s[4];
        boat.speed = s[5];
        boat.boosting = !!s[6];
        [boat.nextGate, boat.lap] = [s[7], s[8]];
        boat.finished = !!s[9];
        boat.finishTime = s[10];
      },
      send(p) {
        const now = performance.now();
        if (now - sentAt < 66) return;
        sentAt = now;
        broadcast({ t: 's', id: myId, r: race, s: [p.pos[0], p.pos[2], p.yaw, p.vel[0], p.vel[2], p.speed, +p.boosting, p.nextGate, p.lap, +p.finished, p.finishTime] });
      },
    };
    if (msg.time) engine.timePreset = msg.time;
    engine.skyDirty = true;
    panel.classList.add('hidden');
    engine.netStarting = true;
    engine.startRace();
    engine.netStarting = false;
  }

  function onData(conn, msg) {
    if (msg?.t === 's') {
      const id = host ? conn.peer : msg.id;
      const boat = boats.get(id);
      if (boat && msg.r === race && Array.isArray(msg.s)) boat.target = msg.s.map(num);
      if (host) broadcast({ t: 's', id, r: msg.r, s: msg.s }, conn);
    } else if (msg?.t === 'exit') {
      if (host) broadcast(msg, conn);
      if (engine.net && engine.mode === 'FINISHED' && players.length <= 2) backToLobby();
    } else if (host && msg?.t === 'hello') {
      if (players.length >= MAX || (engine.net && engine.mode !== 'MENU')) {
        conn.send({ t: 'no' });
        return;
      }
      players = [...players.filter((p) => p.id !== conn.peer), { id: conn.peer, name: clean(msg.name), paint: msg.paint }];
      conns = [...conns.filter((c) => c !== conn), conn];
      lobby();
    } else if (!host && msg?.t === 'lobby') {
      clearTimeout(timer);
      players = msg.players.map((p) => ({ ...p, name: clean(p.name) }));
      status('Ждём, пока хост начнёт гонку');
      render();
    } else if (!host && msg?.t === 'go') start(msg);
    else if (!host && msg?.t === 'left') drop(msg.id);
    else if (!host && msg?.t === 'no') leave('Комната заполнена или гонка уже идёт');
  }

  function open(isHost, code) {
    const Transport = lan ? LanPeer : RelayPeer;
    if (!Transport) return status('Онлайн недоступен');
    host = isHost;
    status('Подключение…');
    peer = new Transport(isHost ? PREFIX + code : undefined);
    const self = peer;
    // не висим на «Подключении» вечно: говорим, на каком шаге всё встало
    timer = setTimeout(() => leave('Сервер комнат не отвечает. Проверьте интернет, отключите VPN и блокировщик.'), 20000);
    peer.on('error', (e) => {
      if (self !== peer) return;
      // обрыв связи с сервером не должен закрывать уже собранную комнату
      if (players.length && ['network', 'server-error', 'socket-error', 'socket-closed'].includes(e.type)) return;
      leave(e.type === 'peer-unavailable' ? 'Комната не найдена. Проверьте код и не сворачивайте игру у создателя.'
        : `Не удалось подключиться. Проверьте код и интернет. (${e.type})`);
    });
    // телефон мог усыпить вкладку: возвращаем комнату на сервер
    peer.on('disconnected', () => setTimeout(() => self === peer && !self.destroyed && self.disconnected && self.reconnect(), 1500));
    peer.on('open', (id) => {
      myId = id;
      if (isHost) {
        clearTimeout(timer);
        if (players.length) return; // повторное подключение: список игроков сохраняем
        players = [{ id, ...me() }];
        status(`Код комнаты: ${code}`);
        render();
        return;
      }
      if (conns.length) return;
      clearTimeout(timer);
      status('Комната ищется, соединяемся с создателем…');
      timer = setTimeout(() => leave('Комната не найдена. Проверьте код и не сворачивайте игру у создателя.'), 20000);
      const conn = peer.connect(PREFIX + code, { reliable: true });
      conns = [conn];
      conn.on('open', () => conn.send({ t: 'hello', ...me() }));
      conn.on('data', (m) => onData(conn, m));
      conn.on('close', () => self === peer && leave('Хост вышел из комнаты'));
    });
    if (isHost) {
      peer.on('connection', (conn) => {
        conn.on('data', (m) => onData(conn, m));
        conn.on('close', () => {
          if (self !== peer) return;
          conns = conns.filter((c) => c !== conn);
          drop(conn.peer);
          broadcast({ t: 'left', id: conn.peer });
          lobby();
        });
      });
    }
    render();
  }

  // ушёл с экрана финиша: сообщаем сопернику, чтобы он не остался там один
  for (const id of ['btn-finish-again', 'btn-finish-shop', 'btn-finish-menu']) {
    $(id).addEventListener('click', () => {
      if (engine.net && engine.mode === 'FINISHED') broadcast({ t: 'exit' });
    }, true);
  }
  // закрыл вкладку или свернул браузер насовсем
  window.addEventListener('pagehide', () => peer && leave());

  $('btn-online').addEventListener('click', () => panel.classList.toggle('hidden'));
  $('net-close').addEventListener('click', () => panel.classList.add('hidden'));
  $('net-create').addEventListener('click', () => open(true, String(Math.floor(100000 + Math.random() * 900000))));
  $('net-join').addEventListener('click', () => {
    const code = $('net-code').value.trim();
    if (code) open(false, code);
  });
  $('net-leave').addEventListener('click', () => leave());
  $('net-start').addEventListener('click', () => {
    if (players.length < 2) return;
    engine.rollTime();
    const msg = { t: 'go', race: race + 1, players, laps: engine.match.laps, time: engine.timePreset };
    broadcast(msg);
    start(msg);
  });
  panel.addEventListener('keydown', (e) => e.code !== 'Escape' && e.stopPropagation());
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && engine.net && engine.mode !== 'MENU') panel.classList.toggle('hidden');
  });
  render();
}
