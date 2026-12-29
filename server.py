"""Сервер для игры по Wi-Fi: раздаёт игру и пересылает данные между игроками."""
import json, os, queue, socket, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = 8000
clients, links, lock = {}, set(), threading.Lock()


def push(to, msg):
    q = clients.get(to)
    if q:
        q.put(msg)
    return bool(q)


class Handler(SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.mjs': 'text/javascript'}

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def reply(self, code, body=b''):
        self.send_response(code)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == '/lan/ping':
            return self.reply(200, b'lan')
        if url.path != '/lan/events':
            return super().do_GET()
        me = parse_qs(url.query).get('id', [''])[0]
        with lock:
            if not me or me in clients:
                return self.reply(409)
            q = clients[me] = queue.Queue()
        self.close_connection = True
        try:
            self.send_response(200)
            self.send_header('Content-Type', 'text/event-stream')
            self.send_header('Connection', 'close')
            self.end_headers()
            q.put({'type': 'open'})
            while True:
                try:
                    line = 'data: ' + json.dumps(q.get(timeout=1)) + '\n\n'
                except queue.Empty:
                    line = ': ping\n\n'
                self.wfile.write(line.encode())
                self.wfile.flush()
        except OSError:
            pass
        finally:
            with lock:
                clients.pop(me, None)
                for pair in [p for p in links if me in p]:
                    links.discard(pair)
                    for other in pair - {me}:
                        push(other, {'type': 'close', 'from': me})

    def do_POST(self):
        size = int(self.headers.get('Content-Length', 0))
        if self.path != '/lan/send' or size > 100_000:
            self.close_connection = True
            return self.reply(404)
        body = json.loads(self.rfile.read(size))
        me = body['from']
        with lock:
            for m in body['msgs']:
                sent = push(m['to'], {'type': m['type'], 'from': me, 'data': m.get('data')})
                if sent and m['type'] == 'connect':
                    links.add(frozenset((me, m['to'])))
                elif not sent and m['type'] == 'connect':
                    push(me, {'type': 'missing'})
        self.reply(200)


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('10.255.255.255', 1))
        return s.getsockname()[0]
    except OSError:
        return '127.0.0.1'
    finally:
        s.close()


if __name__ == '__main__':
    server = ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    server.daemon_threads = True
    print(f'\n  На этом компьютере:  http://localhost:{PORT}')
    print(f'  На других (та же Wi-Fi):  http://{lan_ip()}:{PORT}')
    print('\n  Не закрывайте это окно, пока играете.\n')
    server.serve_forever()
