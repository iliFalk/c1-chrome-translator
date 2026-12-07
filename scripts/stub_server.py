#!/usr/bin/env python3
"""Serve the extension folder and a stub of the chat-completions API.

Used by scripts/verify-extension.mjs: the page under test needs an origin to load
from, and the popup needs an endpoint that answers like a provider, so the whole
path (popup -> fetch -> parse -> layout) runs offline.

    python3 scripts/stub_server.py 8823
"""
import json
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8823

PAGE = """<!doctype html>
<html><head><meta charset="utf-8"><title>Page under test</title></head>
<body style="font: 16px/1.5 system-ui; padding: 24px">
<p id="line">Heute geschlossen und oeffnet morgen um acht.</p>
<script>
  // A selection, as a reader would make it before pressing the shortcut.
  const node = document.getElementById('line');
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
</script>
</body></html>
"""


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(REPO), **kwargs)

    def end_headers(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'authorization, content-type')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if self.path.startswith('/page'):
            body = PAGE.encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        if not self.path.endswith('/chat/completions'):
            self.send_error(404)
            return
        length = int(self.headers.get('content-length') or 0)
        raw = self.rfile.read(length) if length else b'{}'
        request = json.loads(raw or b'{}')
        model = request.get('model', 'unknown')
        # Echo the target language so the test can tell hops apart.
        system = ''
        for message in request.get('messages') or []:
            if message.get('role') == 'system':
                system = message.get('content', '')
        body = json.dumps({
            'model': model,
            'choices': [{
                'message': {
                    'role': 'assistant',
                    'content': 'Мастерская сегодня закрыта и откроется завтра в восемь. [' + system + ']'
                }
            }]
        }).encode('utf-8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == '__main__':
    print('serving %s on http://127.0.0.1:%d' % (REPO, PORT), flush=True)
    ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
