"""Shows what has changed in one file."""
import os
import stat

import git
from status import STAGED, UNTRACKED

MAX_BYTES = 200_000
MAX_LINES = 4_000
SUBMODULE = b"160000"
DIFF = ["--no-optional-locks", "diff", "--no-color", "--no-ext-diff", "--no-textconv",
        "--find-renames"]


def read_diff(root, change):
    if change.side == UNTRACKED:
        excerpt = read_new_file(os.path.join(os.fsencode(root), change.path))
    else:
        side = ["--cached"] if change.side == STAGED else []
        excerpt = git.read_start([*DIFF, *side, "--", *exactly(change)], root, MAX_BYTES)
    lines = excerpt.data.decode("utf-8", "replace").split("\n")
    return {
        "text": "\n".join(lines[:MAX_LINES]),
        "isCut": excerpt.is_cut or len(lines) > MAX_LINES,
    }


def exactly(change):
    paths = [b":(literal)" + path for path in change.paths]
    # A file that became a folder, or was one, has the name of all that is in the folder. Submodules have no such files.
    if change.letter in "AD" and SUBMODULE not in (change.head.mode, change.index_mode):
        paths.append(b":(exclude,literal)" + change.path + b"/")
    return paths


def read_new_file(path):
    mode = os.lstat(path).st_mode
    if stat.S_ISLNK(mode):
        return as_added(git.Excerpt(data=os.readlink(path), is_cut=False))
    if stat.S_ISDIR(mode):
        return note("A folder with a repository of its own")
    if not stat.S_ISREG(mode):
        return note("Not an ordinary file")
    with open(path, "rb") as file:
        data = file.read(MAX_BYTES + 1)
    if b"\0" in data:
        return note("New binary file")
    return as_added(git.Excerpt(data=data[:MAX_BYTES], is_cut=len(data) > MAX_BYTES))


def note(text):
    return git.Excerpt(data=text.encode(), is_cut=False)


def as_added(excerpt):
    if not excerpt.data:
        return note("Empty file")
    lines = excerpt.data.split(b"\n")
    is_ended = lines[-1] == b""
    if is_ended:
        lines.pop()
    text = b"@@ -0,0 +1,%d @@\n" % len(lines) + b"\n".join(b"+" + line for line in lines)
    if not is_ended and not excerpt.is_cut:
        text += b"\n\\ No newline at end of file"
    return git.Excerpt(data=text, is_cut=excerpt.is_cut)
