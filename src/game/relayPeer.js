// Интернет-игра через публичный MQTT-брокер: всё идёт по обычному wss, поэтому NAT не мешает
const BROKERS = globalThis.RELAY_URLS || ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const enc = new TextEncoder(), dec = new TextDecoder();
const str = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };

function packet(head, body) {
  const len = [];
  let n = body.length;
  do { len.push((n % 128) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return new Uint8Array([head, ...len, ...body]);
}

class Emitter {
  handlers = {};
  on(name, fn) { this.handlers[name] = fn; }
  emit(name, arg) { this.handlers[name]?.(arg); }
}

export class RelayPeer extends Emitter {
  constructor(id) {
    super();
    this.id = id || `hydro-apex-p${Math.random().toString(36).slice(2, 10)}`;
    this.conns = new Map();
    this.broker = 0;
    this.open();
    this.beat = setInterval(() => this.heartbeat(), 3000);
  }

  open() {
    const ws = (this.ws = new WebSocket(BROKERS[this.broker], 'mqtt'));
    let buf = [];
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 30, ...str(`ha${Math.random().toString(36).slice(2, 12)}`)]));
    ws.onmessage = (e) => {
      for (const byte of new Uint8Array(e.data)) buf.push(byte);
      for (;;) {
        let len = 0, mul = 1, i = 1;
        do {
          if (i >= buf.length) return;
          len += (buf[i] & 127) * mul;
          mul *= 128;
        } while (buf[i++] & 128);
        if (buf.length < i + len) return;
        const type = buf[0] >> 4, body = buf.slice(i, i + len);
        buf = buf.slice(i + len);
        if (type === 2) ws.send(packet(0x82, [0, 1, ...str(`hydroapex/v1/${this.id}`), 0]));
        else if (type === 9) this.ready();
        else if (type === 3) {
          try { this.receive(JSON.parse(dec.decode(new Uint8Array(body.slice(2 + body[0] * 256 + body[1]))))); } catch { /* чужой мусор */ }
        }
      }
    };
    ws.onclose = () => {
      if (this.destroyed || ws !== this.ws) return;
      this.live = false;
      if (!this.wasLive && this.broker + 1 < BROKERS.length) { this.broker++; this.open(); }
      else if (this.wasLive) setTimeout(() => !this.destroyed && this.open(), 1500);
      else this.emit('error', { type: 'network' });
    };
  }

  ready() {
    this.live = this.wasLive = true;
    if (this.target) this.knock();
    else this.emit('open', this.id);
  }

  post(to, type, data) {
    if (!this.live) return;
    this.ws.send(packet(0x30, [...str(`hydroapex/v1/${to}`), ...enc.encode(JSON.stringify({ from: this.id, type, data }))]));
  }

  link(other) {
    const conn = new Emitter();
    conn.peer = other;
    conn.seen = Date.now();
    conn.send = (data) => this.post(other, 'data', data);
    this.conns.set(other, conn);
    return conn;
  }

  connect(other) {
    this.target = other;
    const conn = this.link(other);
    this.knock();
    return conn;
  }

  // хост мог оказаться на запасном брокере: нет ответа за 3 с, идём на следующий
  knock() {
    clearTimeout(this.retry);
    this.post(this.target, 'connect');
    this.retry = setTimeout(() => {
      if (this.broker + 1 >= BROKERS.length) return this.emit('error', { type: 'peer-unavailable' });
      this.broker++;
      this.wasLive = this.live = false;
      const old = this.ws;
      this.open();
      old.close();
    }, 3000);
  }

  receive({ type, from, data }) {
    let conn = this.conns.get(from);
    if (conn) conn.seen = Date.now();
    if (type === 'connect' && !this.target) {
      if (!conn) { conn = this.link(from); conn.open = true; this.emit('connection', conn); }
      this.post(from, 'accept');
    } else if (type === 'accept' && conn && !conn.open) {
      clearTimeout(this.retry);
      conn.open = true;
      conn.emit('open');
    } else if (type === 'data') conn?.emit('data', data);
    else if (type === 'close') this.drop(from);
  }

  drop(id) {
    const conn = this.conns.get(id);
    this.conns.delete(id);
    conn?.emit('close');
  }

  heartbeat() {
    if (this.live) this.ws.send(new Uint8Array([0xc0, 0]));
    for (const [id, c] of this.conns) {
      if (!c.open) continue;
      this.post(id, 'ping');
      if (Date.now() - c.seen > 15000) this.drop(id);
    }
  }

  destroy() {
    for (const id of this.conns.keys()) this.post(id, 'close');
    this.destroyed = true;
    clearInterval(this.beat);
    clearTimeout(this.retry);
    this.ws.close();
  }
}
