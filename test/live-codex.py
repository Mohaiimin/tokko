"""Opt-in Linux integration test. Uses a real Codex process and a scripted loopback provider.

Requires Python 3.10+, pexpect, node and the tested Codex CLI. No account or API key.
Only the test's own child terminals receive ordinary line input. Never target an
existing session. All fixture projects, Codex homes and rollouts are temporary.
"""
from contextlib import ExitStack
import json
import os
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic as now, sleep
import pexpect

CLI = str(Path(__file__).resolve().parents[1] / 'bin' / 'tokko.js')
PROMPT = 'Run the short timer test for case '
FOLLOWUP = 'Confirm the timer result.'
SECONDS = 4
PRIVATE = ('/tokko', '/close', 'TOKKO  codex', 'Latest input', 'PEAK INPUT',
           'Working · queued', 'Request-only', 'Task attribution is estimated.')


class Provider(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        assert self.path == '/v1/responses'
        req = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        payload = json.dumps(req, ensure_ascii=False)
        if any(s in payload for s in PRIVATE):
            self.server.leak = True
        auxiliary = not req.get('tools')
        if auxiliary:
            self.server.aux += 1
            name, n, unit = 'Title', self.server.aux, 1
        else:
            name = 'B' if PROMPT + 'B' in payload else 'A'
            case = self.server.cases[name]
            n, unit = len(case['starts']) + 1, case['unit']
            case['starts'].append(now())
            if n == 3:
                case['ok'] = any('timer-ok' in str(i.get('output', '')) for i in req['input'])
            if n == 4:
                case['queued'] = FOLLOWUP in str(req['input'][-1])
        uid = f'{name}_{n}'
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.end_headers()

        def emit(kind, **fields):
            event = json.dumps(dict(type=kind, **fields))
            self.wfile.write(f'event: {kind}\ndata: {event}\n\n'.encode())
            self.wfile.flush()

        def message(text):
            return dict(type='message', role='assistant', id='msg_' + uid,
                        content=[dict(type='output_text', text=text)])

        response = dict(id='resp_' + uid)
        emit('response.created', response=response)
        if not auxiliary and n in (1, 2):
            title = 'TOKKO [>] Prepare timer'
            if n == 2:
                title = 'TOKKO [x] Prepare timer\nTOKKO [>] Check timer'
                emit('response.output_item.added', item=message(''))
                for piece in (title[:13], title[13:]):
                    emit('response.output_text.delta', delta=piece)
                    sleep(.5)
            emit('response.output_item.done', item=message(title))
            cmd = "printf 'prepared'" if n == 1 else (
                f"printf started > start-{name} && sleep {SECONDS} && "
                f"printf finished > finish-{name} && printf timer-ok")
            item = dict(type='function_call', call_id='call_' + uid, name='exec_command',
                        arguments=json.dumps(dict(cmd=cmd, yield_time_ms=10000)))
        else:
            item = message('Timer exercise' if auxiliary else 'Timer finished.' if n == 3 else 'Confirmed.')
        emit('response.output_item.done', item=item)
        response['usage'] = dict(input_tokens=unit * n, input_tokens_details=dict(cached_tokens=240 * n),
                                 output_tokens=30 * n, output_tokens_details=dict(reasoning_tokens=5 * n),
                                 total_tokens=(unit + 30) * n)
        if not auxiliary:
            case['samples'].append(now())
        emit('response.completed', response=response)


def until(condition, seconds=12):
    deadline = now() + seconds
    while now() < deadline:
        if condition():
            return
        sleep(.005)
    raise AssertionError('Timed out waiting for synthetic client activity')


def line(child, text, slow=False):
    if slow:
        for c in text:
            child.send(c)
            sleep(.04)
    else:
        child.send(text)
    t = now()
    child.send('\r')
    return t


def panel(child, case, expected, queue=0, view='', complete=False):
    t = line(child, '/tokko' + view)
    child.expect_exact('TOKKO  codex')
    visible = now()
    child.expect_exact(('Idle' if complete else 'Working') + f' · queued {queue}')
    assert f'{expected:,} tokens' in child.before, 'Snapshot total differs from this thread'
    if view == ' tasks':
        assert 'PEAK INPUT' in child.before
        assert child.before.count('Check timer') >= 1
    print(f'  {view.strip() or "compact"} {expected:,} tokens, first text {(visible-t)*1000:.1f} ms, '
          f'full panel {(now()-t)*1000:.1f} ms, sample age '
          f'{(visible-case["samples"][0 if expected == case["unit"]+30 else -1])*1000:.1f} ms')
    line(child, '/close')
    child.expect_exact('\x1b[?1049l')
    child.expect_exact('ready ›' if complete else 'working ›')


def exercise(stack, stock):
    root = Path(stack.enter_context(TemporaryDirectory()))
    home, project = root / 'home', root / 'demo'
    home.mkdir()
    project.mkdir()
    server = stack.enter_context(ThreadingHTTPServer(('127.0.0.1', 0), Provider))
    server.cases = {k: dict(unit=v, starts=[], samples=[]) for k, v in [('A', 1200), ('B', 2100)]}
    server.aux, server.leak = 0, False
    Thread(target=server.serve_forever, daemon=True).start()
    stack.callback(server.shutdown)
    env = {k: v for k, v in os.environ.items() if k in ('PATH', 'NO_PROXY', 'HTTP_PROXY', 'HTTPS_PROXY')}
    env.update(HOME=str(root), CODEX_HOME=str(home), SHELL='/bin/bash', LANG='C.UTF-8',
               TERM='xterm-256color', NO_COLOR='1', CODEX_NO_UPDATE='1')
    (home / 'config.toml').write_text(f'''model_provider = "local_test"
model = "gpt-5.4"
approval_policy = "never"
sandbox_mode = "workspace-write"
check_for_update_on_startup = false
[model_providers.local_test]
name = "Synthetic"
base_url = "http://127.0.0.1:{server.server_port}/v1"
wire_api = "responses"
requires_openai_auth = false
[projects.{json.dumps(str(project))}]
trust_level = "trusted"
[features]
daemon_auto_start = false
[analytics]
enabled = false
[feedback]
enabled = false
''')
    print('Stock CLI' if stock else 'Two custom clients, one project and one Codex home')
    clients = {}
    for key in ('A',) if stock else ('A', 'B'):
        cmd = (['codex', '--no-daemon', '--no-alt-screen', PROMPT + key] if stock
               else ['node', CLI, 'codex'])
        child = pexpect.spawn(cmd[0], cmd[1:], cwd=project, env=env, encoding='utf-8',
                              dimensions=(50, 135), timeout=12)
        stack.callback(child.close)
        child.delaybeforesend = 0
        clients[key] = child
        if not stock:
            child.expect_exact('ready ›')
    a = clients['A']
    if not stock:
        for key, child in clients.items():
            line(child, PROMPT + key)
        case = server.cases['A']
        until(lambda: len(case['starts']) == 2)
        a.expect_exact('… TOKKO [x] Pre')
        assert len(case['samples']) == 1, 'Output preview delayed until completion'
        print('During streamed text')
        panel(a, case, 1230)
        assert len(case['samples']) == 1
    until(lambda: all((project / ('start-' + k)).exists() for k in clients))
    print('During shell execution')
    if stock:
        t = line(a, '/status', slow=True)
        a.expect_exact('Token usage:')
        print(f'  /status rendered after {(now()-t)*1000:.1f} ms')
        t = line(a, '/tokko', slow=True)
        a.expect_exact('list of supported commands')
        print(f'  /tokko rejected after {(now()-t)*1000:.1f} ms')
    else:
        line(a, FOLLOWUP)
        a.expect_exact('Queued locally · 1')
        for key, child in clients.items():
            case = server.cases[key]
            for view in ('', ' tasks', ''):
                panel(child, case, case['unit'] + 30, int(key == 'A'), view)
                assert not (project / ('finish-' + key)).exists()
    for key in clients:
        assert len(server.cases[key]['starts']) == 2
        assert not (project / ('finish-' + key)).exists()
    for key, child in clients.items():
        case = server.cases[key]
        until(lambda: (project / ('finish-' + key)).exists())
        child.expect_exact('Timer finished.')
        queued = int(not stock and key == 'A')
        if not stock:
            if queued:
                child.expect_exact('Confirmed.')
                assert case['queued']
            child.expect_exact('Turn completed')
            child.expect_exact('ready ›')
            panel(child, case, (case['unit'] + 30) * (10 if queued else 6), complete=True)
        assert case['ok'] and len(case['starts']) == 3 + queued
        duration = case['starts'][2] - case['samples'][1]
        assert SECONDS - .2 < duration < SECONDS + 3
        print(f'  {key} tool round trip {duration:.3f} s, 3 original requests, {queued} follow-up')
        line(child, '/exit', slow=stock)
        child.expect(pexpect.EOF)
        child.close()
        assert child.exitstatus == 0
    assert not server.leak
    print('  No report signatures in any request. Auxiliary requests:', server.aux)
    rollouts = list((home / 'sessions').rglob('rollout-*.jsonl'))
    assert len(rollouts) == len(clients)
    for path in rollouts:
        rows = [json.loads(s) for s in path.read_text().splitlines()]
        events = [r['payload'] for r in rows if r['type'] == 'event_msg']
        turns = [e['turn_id'] for e in events if e['type'] == 'task_started']
        ends = [e['turn_id'] for e in events if e['type'] == 'task_complete']
        records = [r['payload'] for r in rows if r['type'] == 'token_usage_record']
        assert turns == ends and len(turns) == len(records) - 2
        assert all(r['turn_id'] == turns[0] for r in records[:3])
        assert not any(e['type'] == 'turn_aborted' for e in events)
        raw = subprocess.check_output(['node', CLI, '--file', str(path), '--json'], env=env, cwd=project)
        report = json.loads(raw)
        assert report['total'] == sum(r['usage']['total_tokens'] for r in records)
        assert report['count'] == 2, 'Unexpected task creation or duplicate query'
        print(f'  Rollout reconciled {report["total"]:,} tokens, {len(turns)} turn(s), 2 named tasks')


if __name__ == '__main__':
    for mode in (True, False):
        with ExitStack() as cleanup:
            try:
                exercise(cleanup, mode)
            except (pexpect.TIMEOUT, pexpect.EOF):
                raise SystemExit('Expected terminal text unavailable. Check the client version and sandbox.') from None
