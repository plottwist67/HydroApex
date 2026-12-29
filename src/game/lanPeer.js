// Замена PeerJS для игры по Wi-Fi: всё идёт через server.py, тот же набор методов
class Emitter {
  handlers = {};
  on(name, fn) { this.handlers[name] = fn; }
  emit(name, arg) { this.handlers[name]?.(arg); }
}

export class LanPeer extends Emitter {
  constructor(id) {
    super();
    this.id = id || `p${Math.random().toString(36).slice(2, 10)}`;
    this.conns = new Map();
    this.queue = [];
    this.events = new EventSource(`/lan/events?id=${encodeURIComponent(this.id)}`);
    this.events.onmessage = (e) => this.receive(JSON.parse(e.data));
    this.events.onerror = () => this.emit('error', { type: 'lan-server' });
  }

  link(other) {
    const conn = new Emitter();
    conn.peer = other;
    conn.open = true;
    conn.send = (data) => this.post(other, 'data', data);
    this.conns.set(other, conn);
    return conn;
  }

  connect(other) {
    const conn = this.link(other);
    conn.open = false;
    this.post(other, 'connect');
    return conn;
  }

  async post(to, type, data) {
    this.queue.push({ to, type, data });
    if (this.busy) return;
    this.busy = true;
    while (this.queue.length) {
      const msgs = this.queue.splice(0);
      try {
        await fetch('/lan/send', { method: 'POST', body: JSON.stringify({ from: this.id, msgs }) });
      } catch { /* обрыв заметит EventSource */ }
    }
    this.busy = false;
  }

  receive({ type, from, data }) {
    const conn = this.conns.get(from);
    if (type === 'open') this.emit('open', this.id);
    else if (type === 'missing') this.emit('error', { type: 'peer-unavailable' });
    else if (type === 'connect') {
      this.emit('connection', this.link(from));
      this.post(from, 'accept');
    } else if (type === 'accept' && conn) {
      conn.open = true;
      conn.emit('open');
    } else if (type === 'data') conn?.emit('data', data);
    else if (type === 'close') conn?.emit('close');
  }

  destroy() {
    this.destroyed = true;
    this.events.close();
  }
}
