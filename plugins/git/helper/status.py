"""Reads what has changed in a repository."""
from dataclasses import dataclass
from functools import lru_cache
from typing import List, Optional
from urllib.parse import quote_from_bytes

import git

NO_COMMIT = "(initial)"
STAGED, UNSTAGED, UNTRACKED, CONFLICT = "staged", "unstaged", "untracked", "conflict"
STATUS = ["--no-optional-locks", "status", "--porcelain=v2", "-z", "--branch", "--untracked-files=all"]
FIELDS_BEFORE_PATH = {b"1": 8, b"2": 9, b"u": 10}


@dataclass(frozen=True)
class Blob:
    mode: bytes
    hash: bytes


@dataclass(frozen=True)
class Change:
    side: str
    letter: str
    path: bytes
    origin: Optional[bytes] = None
    # What the last commit has at `origin`, or else at `path`.
    head: Optional[Blob] = None
    index_mode: bytes = b""

    @property
    def id(self):
        """The path in ASCII, because JSON cannot hold a name that is not UTF-8."""
        return quote_from_bytes(self.path)

    @property
    def paths(self):
        """What has to be staged or unstaged together."""
        return [self.path, self.origin] if self.letter == "R" else [self.path]


@dataclass(frozen=True)
class Status:
    branch: str
    commit: Optional[str]
    changes: List[Change]


def find_root(folder):
    output = git.run(["rev-parse", "--show-toplevel"], folder, LC_ALL="C")
    return output.decode("utf-8", "surrogateescape").removesuffix("\n")


@dataclass(frozen=True)
class Commit:
    hash: str
    subject: str


@lru_cache(maxsize=1)
def read_commit(root, commit):
    shown = git.run(["log", "-1", "--no-show-signature", "--no-color", "--format=%h %s", commit], root)
    short, _, subject = shown.decode("utf-8", "replace").strip().partition(" ")
    return Commit(hash=short, subject=subject)


def read_status(root):
    return parse_status(git.run(STATUS, root))


def parse_status(output):
    fields = iter(output.split(b"\0"))
    branch, commit = "", ""
    changes = []
    for field in fields:
        kind, _, rest = field.partition(b" ")
        if kind == b"#":
            name, _, value = rest.decode("utf-8", "replace").partition(" ")
            branch = value if name == "branch.head" else branch
            commit = value if name == "branch.oid" else commit
        elif kind == b"?":
            changes.append(Change(side=UNTRACKED, letter="?", path=rest))
        elif kind in FIELDS_BEFORE_PATH:
            parts = field.split(b" ", FIELDS_BEFORE_PATH[kind])
            head = None if kind == b"u" else Blob(mode=parts[3], hash=parts[6])
            origin = next(fields) if kind == b"2" else None
            changes.extend(tracked_changes(kind, rest[:2].decode("ascii"), parts[-1], origin, head, parts[4]))
    if branch == "(detached)":
        branch = f"detached at {commit[:8]}"
    return Status(branch=branch, commit=None if commit == NO_COMMIT else commit, changes=changes)


def tracked_changes(kind, letters, path, origin, head, index_mode):
    if kind == b"u":
        return [Change(side=CONFLICT, letter="U", path=path)]
    return [
        Change(side=side, letter=letter, path=path, origin=origin if letter in "RC" else None, head=head,
               index_mode=index_mode)
        for side, letter in zip((STAGED, UNSTAGED), letters)
        if letter != "."
    ]
