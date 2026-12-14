"""Opt-in Linux harness for Pi, OMP or OpenCode. Uses isolated homes and synthetic chat completions."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import time
import pexpect
import pyte

host = sys.argv[1]
if host not in ('pi', 'omp', 'opencode'):
    raise ValueError('Specify pi, omp or opencode')
source = Path(__file__).resolve().parents[1] / 'integrations' / 'secondary' / (host + '.js')


class Loopback(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        data = json.dumps(body)
        assert self.path == '/v1/chat/completions'
        if any(word in data for word in ['/tokko', 'Request-only', 'Unassigned', 'PEAK INPUT', 'Latest input']):
            self.server.leaked = True
        main = any(t.get('function', {}).get('name') == 'bash' for t in body.get('tools', []))
        self.server.calls.append(main)
        count = len(self.server.calls)
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()

        def emit(delta, finish=None, usage=None):
            obj = {'id': 'sample' + str(count), 'model': 'fixture', 'created': int(time.time()),
                   'object': 'chat.completion.chunk',
                   'choices': [{'index': 0, 'delta': delta, 'finish_reason': finish}]}
            if usage:
                obj.update(usage=usage)
            self.wfile.write(b'data: ' + json.dumps(obj).encode() + b'\n\n')
            self.wfile.flush()

        emit({'role': 'assistant'})
        if main and not (self.server.cwd / 'started').exists():
            args = {'command': 'echo start > started; sleep 5; echo complete > finished', 'description': 'Wait'}
            emit({'tool_calls': [{'index': 0, 'type': 'function', 'id': 'sample-call',
                                  'function': {'name': 'bash', 'arguments': json.dumps(args)}}]})
            finish = 'tool_calls'
        else:
            emit({'content': 'Synthetic done'})
            finish = 'stop'
        emit({}, finish, {'prompt_tokens': 100, 'completion_tokens': 25, 'total_tokens': 125})
        self.wfile.write(b'data: [DONE]\n\n')
        self.wfile.flush()


def setup(home, url):
    env = {'PATH': os.environ['PATH'], 'TERM': 'xterm-256color', 'HOME': str(home), 'LANG': 'C.UTF-8',
           'PI_OFFLINE': '1', 'OMP_SKIP_SETUP': '1', 'OPENCODE_DISABLE_AUTOUPDATE': '1',
           'OPENCODE_DISABLE_MODELS_FETCH': '1', 'OPENCODE_DISABLE_DEFAULT_PLUGINS': '1',
           'DO_NOT_TRACK': '1', 'OTEL_SDK_DISABLED': 'true'}
    args = ['--model', 'localtest/fixture']
    if host == 'opencode':
        settings = {
            'enabled_providers': ['localtest'], 'agent': {'title': {'disable': True}, 'summary': {'disable': True}},
            'provider': {'localtest': {'npm': '@ai-sdk/openai-compatible', 'name': 'Local',
                                       'options': {'baseURL': url, 'apiKey': 'synthetic'},
                                       'models': {'fixture': {'name': 'Fixture', 'limit': {
                                           'context': 128000, 'output': 4096}}}}}}
        (home / 'sample' / 'opencode.json').write_text(json.dumps(settings))
        conf = home / 'tui.json'
        conf.write_text(json.dumps({'plugin': [str(source)]}))
        env['OPENCODE_TUI_CONFIG'] = str(conf)
        args += ['--prompt']
    else:
        args += ['--offline', '--no-context-files', '--no-extensions', '--no-skills', '--tools', 'bash',
                 '-e', str(source)]
        d = home / ('.' + host) / 'agent'
        d.mkdir(parents=True)
        config = {'providers': {'localtest': {'baseUrl': url, 'api': 'openai-completions', 'apiKey': 'synthetic',
                    'models': [{'id': 'fixture', 'name': 'Fixture', 'input': ['text'],
                                'contextWindow': 128000, 'maxTokens': 4096}]}}}
        (d / ('models.json' if host == 'pi' else 'models.yml')).write_text(json.dumps(config))
        if host == 'pi':
            args += ['--no-mcp', '--no-approve']
        else:
            (d / 'config.yml').write_text('composer:\n  predictions: false\n')
            args += ['--no-lsp', '--no-title', '--no-rules', '--motion', 'none']
    return args + ['Do the sample'], env


def check(server, process):
    screen = pyte.Screen(110, 45)
    stream = pyte.Stream(screen)

    def pump(fn, seconds):
        start = time.monotonic()
        while time.monotonic() < start + seconds:
            try:
                stream.feed(process.read_nonblocking(100000, timeout=0.01))
            except pexpect.TIMEOUT:
                pass
            if fn and fn(' '.join(screen.display)):
                return round((time.monotonic() - start) * 1000)
        if fn:
            raise AssertionError('No expected screen update within time limit')

    def enter(text, condition):
        if host == 'opencode':
            for ch in text:
                process.send(ch)
                pump(None, .025)
            pump(None, .1)
        else:
            process.send(text)
        process.send('\r')
        return pump(condition, 1)

    pump(lambda _: (server.cwd / 'started').exists(), 25)
    calls = len(server.calls)
    first = enter('/tokko', lambda s: 'Request-only' in s)
    waiting = 'Waiting for usage' in ' '.join(screen.display)
    close = '' if host == 'opencode' else '/tokko close'
    hide = enter(close, lambda s: 'Request-only' not in s)
    detail = enter('/tokko-tasks' if host == 'opencode' else '/tokko tasks', lambda s: 'Baseline' in s)
    enter(close, lambda s: 'Request-only' not in s)
    assert len(server.calls) == calls and not (server.cwd / 'finished').exists()
    pump(lambda s: 'Synthetic done' in s, 10)
    assert (server.cwd / 'finished').read_text().strip() == 'complete'
    reopen = enter('/tokko', lambda s: '250 tokens' in s)
    pump(None, .5)
    assert not server.leaked and server.calls.count(True) == 2
    print(host, dict(first_ms=first, waiting=waiting, close_ms=hide, detail_ms=detail, reopen_ms=reopen,
                     calls_before=calls, calls_final=len(server.calls), leaked=server.leaked))


with tempfile.TemporaryDirectory() as tmp, ThreadingHTTPServer(('127.0.0.1', 0), Loopback) as server:
    server.cwd = Path(tmp) / 'sample'
    server.cwd.mkdir()
    server.calls, server.leaked = [], False
    threading.Thread(target=server.serve_forever, daemon=True).start()
    argv, env = setup(Path(tmp), 'http://127.0.0.1:' + str(server.server_port) + '/v1')
    proc = pexpect.spawn(host, argv, encoding='utf8', codec_errors='replace',
                         cwd=server.cwd, env=env, dimensions=(45, 110))
    proc.delaybeforesend = 0
    try:
        check(server, proc)
    finally:
        proc.terminate(force=True)
        server.shutdown()
