"""Opt-in Linux PTY test. See docs/claude.md. No account or model needed."""
import json
import os
import shutil
import argparse
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory

import pexpect
import psutil
import pyte

MODEL = "claude-sonnet-4-6"  # Label for the loopback protocol fixture only.
COMMAND = "sleep 8"
ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("executable", nargs="?", default="claude")
parser.add_argument("--queue", action="store_true", help="also queue a second user message")
parser.add_argument("--control", action="store_true", help="send no slash commands")
options = parser.parse_args()
calls = []
queued = []
title_requests = []
streaming = threading.Event()
release = threading.Event()
tools = [
    ("TaskCreate", {"subject": "Verify local clock", "description": "Time the wait"}),
    ("TaskUpdate", {"taskId": "1", "status": "in_progress"}),
    ("TaskCreate", {"subject": "Fix clock alert", "description": "Handle missed alerts"}),
    ("TaskUpdate", {"taskId": "1", "addBlockedBy": ["2"]}),
    ("Bash", {"command": COMMAND, "description": "Wait for the local clock"}),
]


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b'{"data":[]}')

    def do_POST(self):
        assert self.path.split("?")[0] == "/v1/messages"
        payload = json.loads(self.rfile.read(int(self.headers["content-length"])))
        # Keep only checks and counts. Never save the generated prompt.
        assert payload["stream"] and payload["model"] == MODEL
        text = json.dumps([payload["system"], payload["messages"]]).lower()
        leaks = ["tokko", "16,625 tokens", "needs fix clock alert", "12,975", "latest input 5300"]
        queued.append("queued-job" in text)
        if "title" in str(payload["system"]).lower() and not payload.get("tools"):
            title_requests.append(len(calls) + 1)
        calls.append((len(payload["messages"]), any(s in text for s in leaks)))
        step = len(calls)
        usage = dict(input_tokens=1000 * step, cache_read_input_tokens=100,
                     cache_creation_input_tokens=200, output_tokens=25)
        message = dict(role="assistant", type="message", id=f"msg_fixture_{step}",
                       model=MODEL, usage=usage, content=[], stop_reason=None, stop_sequence=None)

        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()

        def emit(kind, **fields):
            data = json.dumps(dict(type=kind, **fields))
            self.wfile.write(f"event: {kind}\ndata: {data}\n\n".encode())
            self.wfile.flush()

        emit("message_start", message=message)
        index = 0
        if step >= 5:
            emit("content_block_start", index=index, content_block=dict(type="text", text=""))
            emit("content_block_delta", index=index,
                 delta=dict(type="text_delta", text="Checking." if step == 5 else "CLOCK_DONE"))
            if step == 5:
                streaming.set()
                release.wait(8)
            emit("content_block_stop", index=index)
            index += 1
        if step <= 5:
            name, args = tools[step - 1]
            emit("content_block_start", index=index, content_block=dict(
                type="tool_use", id=f"toolu_{step}", name=name, input={}))
            emit("content_block_delta", index=index,
                 delta=dict(type="input_json_delta", partial_json=json.dumps(args)))
            emit("content_block_stop", index=index)
        emit("message_delta", delta=dict(stop_reason="tool_use" if step <= 5 else "end_turn",
                                         stop_sequence=None), usage=usage)
        emit("message_stop")


def run(folder, server):
    project = folder / "project"
    project.mkdir()
    cfg = folder / "home" / ".claude"
    cfg.mkdir(parents=True)
    (cfg / ".claude.json").write_text(json.dumps(dict(
        hasCompletedOnboarding=True, theme="dark",
        projects={str(project): dict(hasTrustDialogAccepted=True)})))
    (cfg / "settings.json").write_text(json.dumps(dict(
        autoMemoryEnabled=False, promptSuggestionEnabled=False, spinnerTipsEnabled=False)))
    # --plugin-dir generates type files. Keep them off the source checkout.
    package = folder / "package"
    for name in ("bin", "src", "integrations"):
        shutil.copytree(ROOT / name, package / name)
    shutil.copy(ROOT / "package.json", package)
    env = dict(PATH=os.environ["PATH"], HOME=str(cfg.parent), CLAUDE_CONFIG_DIR=str(cfg),
               ANTHROPIC_AUTH_TOKEN="local-fixture-only", TERM="xterm-256color", LANG="C.UTF-8",
               ANTHROPIC_BASE_URL=f"http://127.0.0.1:{server.server_port}",
               ENABLE_TOOL_SEARCH="false", CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="1",
               DISABLE_AUTOUPDATER="1", DISABLE_TELEMETRY="1", DISABLE_ERROR_REPORTING="1")
    args = ["--plugin-dir", str(package / "integrations/claude"), "--allowedTools",
            f"Bash({COMMAND})", "--model", MODEL]
    screen = pyte.Screen(120, 54)
    stream = pyte.Stream(screen)
    p = pexpect.spawn(options.executable, args, cwd=str(project),
                      env=env, dimensions=(54, 120), encoding="utf8", codec_errors="replace")
    p.delaybeforesend = 0

    def send(line):
        p.send(line)
        time.sleep(.12)
        p.send("\r")
        return time.perf_counter()

    def wait_for(check, timeout=4):
        end = time.perf_counter() + timeout
        while time.perf_counter() < end:
            try:
                stream.feed(p.read_nonblocking(1000000, timeout=.025))
            except pexpect.TIMEOUT:
                pass
            if check("\n".join(screen.display)):
                return
        raise TimeoutError("Expected terminal state did not appear")

    def measure(query, marker):
        start = send(query)
        wait_for(lambda s: marker in s)
        print(query, marker, round(1000 * (time.perf_counter() - start)), "ms", flush=True)

    try:
        wait_for(lambda s: "Claude Code v" in s and "❯" in s, 12)
        time.sleep(1)
        send("local-job")
        wait_for(lambda s: streaming.is_set(), 10)
        if not options.control:
            measure("/tokko", "11,300 tokens")
        assert len(calls) == 5
        if not options.control:
            send("/tokko close")
            wait_for(lambda s: "11,300 tokens" not in s)
        release.set()

        def sleepers():
            for child in psutil.Process(p.pid).children(recursive=True):
                try:
                    if child.name() == "sleep" and child.cmdline() == COMMAND.split():
                        return [child]
                except psutil.NoSuchProcess:
                    continue  # A transient helper finished while listing descendants.
            return []

        wait_for(lambda s: COMMAND in s and sleepers())
        timer, = sleepers()
        start = time.perf_counter()
        if options.queue:
            send("queued-job")
            time.sleep(.25)
        if not options.control:
            measure("/tokko", "16,625 tokens")
        assert timer.is_running() and len(calls) == 5
        transcript, = (cfg / "projects").glob("*/*.jsonl")
        def rows():
            return [json.loads(line) for line in transcript.read_text().splitlines() if line]

        if not options.control:
            row = [r for r in rows() if r["type"] == "assistant"][-1]
            age = time.time() - datetime.fromisoformat(row["timestamp"]).timestamp()
            print("Last usage age at inspection", round(age * 1000), "ms")
            send("/tokko close")
            wait_for(lambda s: "16,625 tokens" not in s and "/tokko close" not in s)
            measure("/tokko tasks", "Needs Fix clock alert")
            assert timer.is_running() and len(calls) == 5
        wait_for(lambda s: "CLOCK_DONE" in s, 12)
        print("Tool detected to completion", round(time.perf_counter() - start, 2), "s")
        if not options.control:
            measure("/tokko", "22,950 tokens")
        if options.queue:
            wait_for(lambda s: len(calls) == 7)
        send("/exit")
        p.expect(pexpect.EOF, timeout=6)
        expected = [(n, False) for n in range(1, 12, 2)]
        if options.queue:
            # The host consumes a queued follow-up in the original turn and
            # separately starts a title request. Verify this against --control.
            assert queued == [False] * 5 + [True, True] and title_requests == [7]
            expected.append((1, False))
        assert calls == expected, calls
        records = rows()
        assert len([r for r in records if r["type"] == "user"
                    and isinstance(r["message"]["content"], str)]) == 1
        assert all("/tokko" not in str(r.get("message")) for r in records)
        assert any(r.get("toolUseResult", {}).get("interrupted") is False for r in records)
        print("PASS", len(calls), "requests, 0 report markers in model input, queued follow-up", options.queue)
    finally:
        release.set()
        p.close(force=True)


if __name__ == "__main__":
    with TemporaryDirectory() as tmp, ThreadingHTTPServer(("127.0.0.1", 0), Fixture) as srv:
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        try:
            run(Path(tmp), srv)
        finally:
            srv.shutdown()
