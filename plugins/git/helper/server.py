"""Answers the pane: JSON lines in, JSON lines out."""
import json
import os
from collections import Counter
from dataclasses import asdict

import actions
from diff import read_diff
from git import GitError
from status import CONFLICT, STAGED, UNSTAGED, UNTRACKED, find_root, read_commit, read_status

MAX_CHANGES = 1_000
ORDER = [CONFLICT, STAGED, UNSTAGED, UNTRACKED]


def serve(source, output):
    pane = Pane(output)
    for messages in read_batches(source):
        looks = [message for message in messages if message["do"] == "look"]
        for message in messages:
            if message["do"] != "look":
                pane.act(message)
        # Looks that came in during a slow command need one answer.
        if looks:
            forgotten = {kind for look in looks for kind in look["forget"]}
            pane.look({**looks[-1], "forget": forgotten})


def read_batches(source):
    rest = b""
    while True:
        data = os.read(source, 65536)
        if not data:
            return
        *lines, rest = (rest + data).split(b"\n")
        yield [json.loads(line) for line in lines if line.strip()]


class Pane:
    def __init__(self, output):
        self.output = output
        self.sent = {}

    def send(self, message):
        print(json.dumps(message), file=self.output, flush=True)

    def send_if_new(self, message):
        """All output is kept until the pane is closed, so nothing is said twice."""
        if self.sent.get(message["kind"]) != message:
            self.sent[message["kind"]] = message
            self.send(message)

    def act(self, message):
        action = message["do"]
        try:
            root = find_root(message["folder"] or "")
            if action == "stage":
                actions.stage(root, message["id"])
            elif action == "unstage":
                actions.unstage(root, message["id"])
            elif action == "commit":
                actions.commit(root, message["message"])
                self.send({"kind": "committed", "message": message["message"]})
        except (GitError, OSError) as error:
            self.send({"kind": "failed", "action": action, "error": str(error)})

    def look(self, message):
        for kind in message["forget"]:
            self.sent.pop(kind, None)
        folder = message["folder"] or ""
        if not os.path.isdir(folder):
            self.send_problem("missing")
            return
        try:
            root = find_root(folder)
            status = read_status(root)
            described = describe(root, status)
        except (GitError, OSError) as error:
            self.send_problem("not-repository" if "not a git repository" in str(error) else "error", str(error))
            return
        self.sent.pop("problem", None)
        self.send_if_new(described)
        self.send_diff(root, status, message.get("chosen"))

    def send_problem(self, problem, error=""):
        self.sent.pop("status", None)
        self.sent.pop("diff", None)
        self.send_if_new({"kind": "problem", "problem": problem, "error": error})

    def send_diff(self, root, status, chosen):
        change = follow_choice(listed(status), chosen)
        if not change:
            self.sent.pop("diff", None)
            return
        try:
            shown = read_diff(root, change)
        except (GitError, OSError) as error:
            shown = {"text": str(error), "isCut": False}
        self.send_if_new({"kind": "diff", "id": change.id, "side": change.side, **shown})


def listed(status):
    return sorted(status.changes, key=lambda change: change.side != CONFLICT)[:MAX_CHANGES]


def follow_choice(changes, chosen):
    """The same choice as `followChoice` makes in the page, so its diff is there without asking again."""
    same_file = [change for change in changes if chosen and change.id == chosen["id"]]
    same_side = [change for change in same_file if change.side == chosen["side"]]
    by_order = sorted(changes, key=lambda change: ORDER.index(change.side))
    return next(iter(same_side + same_file + by_order), None)


def describe(root, status):
    return {
        "kind": "status",
        "root": root,
        "branch": status.branch,
        "head": status.commit and asdict(read_commit(root, status.commit)),
        "counts": Counter(change.side for change in status.changes),
        "files": [describe_change(change) for change in listed(status)],
    }


def describe_change(change):
    return {
        "id": change.id,
        "side": change.side,
        "letter": change.letter,
        "name": change.path.decode("utf-8", "replace"),
        "origin": change.origin.decode("utf-8", "replace") if change.origin else None,
    }
