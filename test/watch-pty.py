"""POSIX smoke test using a private pseudo-terminal and the synthetic fixture."""
import fcntl
import os
from pathlib import Path
import pty
import select
import signal
import struct
import subprocess
import termios
import time

ROOT = Path(__file__).resolve().parents[1]
master, slave = pty.openpty()


def resize(rows, columns):
    dimensions = struct.pack("HHHH", rows, columns, 0, 0)
    fcntl.ioctl(slave, termios.TIOCSWINSZ, dimensions)


def read_until(token, limit=5):
    data = b""
    deadline = time.monotonic() + limit
    while token not in data and time.monotonic() < deadline:
        if select.select([master], [], [], 0.1)[0]:
            data += os.read(master, 8192)
    assert token in data, f"Missing terminal response for {token!r}"
    return data


resize(16, 68)
state = termios.tcgetattr(slave)
process = subprocess.Popen(
    ["node", "bin/tokko.js", "watch", "--file", "fixtures/settings.jsonl"],
    cwd=ROOT, stdin=slave, stdout=slave, stderr=slave,
    env=dict(os.environ, TERM="xterm", NO_COLOR="1")
)
try:
    opening = read_until(b"q quit")
    assert b"\x1b[?1049h" in opening and b"\x1b[?25l" in opening and b"60,000" in opening
    os.write(master, b"t")
    assert b"Original plan" in read_until(b"q quit")
    resize(8, 34)
    process.send_signal(signal.SIGWINCH)
    frame = read_until(b"q quit")
    assert b"\x1b[2J" in frame
    os.write(master, b"j")
    read_until(b"q quit")
    os.write(master, b"\x03")
    end = read_until(b"\x1b[?1049l")
    assert b"\x1b[?25h" in end
    assert process.wait(timeout=3) == 0
    assert state == termios.tcgetattr(slave)
    print("Passed watch, task view, resize, scroll, Ctrl+C and terminal restoration.")
finally:
    if process.poll() is None:
        process.terminate()
    os.close(slave)
    os.close(master)
