#!/usr/bin/env python3
"""Supabase REST(PostgREST) 흉내 서버: rooms/seats/actions 만. 테스트 전용."""
import json, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

PK = {'rooms': ['code'], 'seats': ['room', 'seat'], 'actions': ['room', 'idx'], 'chat': ['id']}
DB = {'rooms': [], 'seats': [], 'actions': [], 'chat': []}
CHAT_ID = [0]
LOCK = threading.Lock()
LAT = float(sys.argv[2]) if len(sys.argv) > 2 else 0.0

def match(row, params):
    for k, vals in params.items():
        if k in ('select', 'order', 'limit'):
            continue
        for v in vals:
            op, _, val = v.partition('.')
            x = row.get(k)
            if op == 'eq':
                if str(x) != val: return False
            elif op == 'gte':
                if not (x >= float(val)): return False
            elif op == 'gt':
                if not (x > float(val)): return False
    return True

class H(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
    def _send(self, code, body=None):
        import time
        if LAT: time.sleep(LAT)
        self.send_response(code); self._cors()
        if body is not None:
            b = json.dumps(body).encode()
            self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
        else:
            self.send_header('Content-Length', '0'); self.end_headers()
    def do_OPTIONS(self): self._send(204)
    def _tbl(self):
        u = urlparse(self.path); t = u.path.rsplit('/', 1)[-1]
        return t, parse_qs(u.query)
    def do_GET(self):
        t, p = self._tbl()
        if self.headers.get('apikey') is None: return self._send(401, {'message': 'no key'})
        with LOCK:
            rows = [r for r in DB[t] if match(r, p)]
            for o in p.get('order', []):
                col, _, d = o.partition('.'); rows.sort(key=lambda r: r.get(col), reverse=(d == 'desc'))
            if 'limit' in p: rows = rows[:int(p['limit'][0])]
            self._send(200, rows)
    def do_POST(self):
        t, p = self._tbl()
        if self.headers.get('apikey') is None: return self._send(401, {'message': 'no key'})
        n = int(self.headers.get('Content-Length', 0)); row = json.loads(self.rfile.read(n))
        with LOCK:
            for r in DB[t]:
                if all(r.get(k) == row.get(k) for k in PK[t]): return self._send(409, {'code': '23505', 'message': 'duplicate key'})
            if t == 'seats' and not any(r['code'] == row['room'] for r in DB['rooms']): return self._send(409, {'code': '23503'})
            if t == 'chat': CHAT_ID[0] += 1; row['id'] = CHAT_ID[0]
            DB[t].append(row)
        if t == 'chat' and 'return=representation' in (self.headers.get('Prefer') or ''): return self._send(201, [row])
        self._send(201)
    def do_PATCH(self):
        t, p = self._tbl()
        n = int(self.headers.get('Content-Length', 0)); patch = json.loads(self.rfile.read(n))
        with LOCK:
            for r in DB[t]:
                if match(r, p): r.update(patch)
        self._send(204)
    def do_DELETE(self):
        t, p = self._tbl()
        with LOCK:
            DB[t] = [r for r in DB[t] if not match(r, p)]
            if t == 'rooms':
                codes = {r['code'] for r in DB['rooms']}
                DB['seats'] = [r for r in DB['seats'] if r['room'] in codes]; DB['actions'] = [r for r in DB['actions'] if r['room'] in codes]; DB['chat'] = [r for r in DB['chat'] if r['room'] in codes]
        self._send(204)

if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8790
    ThreadingHTTPServer(('127.0.0.1', port), H).serve_forever()
