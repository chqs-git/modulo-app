"""Runs git without a shell."""
import os
import re
import subprocess
import tempfile
from dataclasses import dataclass

GIT = "/usr/bin/git"
# Hooks and filters are often installed here, and the app's PATH may lack them.
EXTRA_PATH = "/opt/homebrew/bin:/usr/local/bin"
ESCAPES = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]")
MAX_ERROR = 10_000


class GitError(Exception):
    pass


@dataclass(frozen=True)
class Excerpt:
    data: bytes
    is_cut: bool


def environment(**extra):
    path = os.environ.get("PATH", "/usr/bin:/bin")
    return {**os.environ, "PATH": f"{path}:{EXTRA_PATH}", "GIT_TERMINAL_PROMPT": "0", **extra}


def readable(output):
    return ESCAPES.sub("", output.decode("utf-8", "replace")).strip()[-MAX_ERROR:]


def check(code, output):
    if code:
        raise GitError(readable(output) or f"git ended with code {code}")


def run(args, folder, stdin=b"", **extra):
    done = subprocess.run([GIT, *args], cwd=folder, input=stdin, capture_output=True, env=environment(**extra))
    check(done.returncode, done.stdout + done.stderr)
    return done.stdout


def run_to_the_end(args, folder, stdin):
    """Goes on when the helper is ended. Files, since a pipe to it would break and fail a hook that writes."""
    with tempfile.TemporaryFile() as given, tempfile.TemporaryFile() as output:
        given.write(stdin)
        given.seek(0)
        done = subprocess.run([GIT, *args], cwd=folder, stdin=given, stdout=output, stderr=output, env=environment(),
                              start_new_session=True)
        output.seek(0)
        check(done.returncode, output.read())


def read_start(args, folder, limit):
    """Gives at most `limit` bytes, and stops git when it has more."""
    with tempfile.TemporaryFile() as errors:
        command = [GIT, *args]
        with subprocess.Popen(command, cwd=folder, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                              stderr=errors, env=environment()) as process:
            data = process.stdout.read(limit + 1)
            is_cut = len(data) > limit
            if is_cut:
                process.kill()
        if process.returncode and not is_cut:
            errors.seek(0)
            check(process.returncode, errors.read())
    return Excerpt(data=data[:limit], is_cut=is_cut)
