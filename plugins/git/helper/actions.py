"""Stages, unstages and commits."""
import git
from status import CONFLICT, STAGED, UNSTAGED, UNTRACKED, read_status

# Takes exact paths. To `git add` and `git reset`, a file that became a folder is also all that is in the folder.
UPDATE = ["update-index", "-z", "--replace"]
STAGE = [*UPDATE, "--add", "--remove", "--stdin"]
UNSTAGE = [*UPDATE, "--index-info"]
NO_MODE = b"000000"


def stage(root, chosen_id):
    # Staging a conflict marks it as resolved, so that is only done one file at a time.
    sides = [UNSTAGED, UNTRACKED, CONFLICT] if chosen_id else [UNSTAGED, UNTRACKED]
    changes = find_changes(root, sides, chosen_id)
    # A repository inside this one is listed with a slash at the end.
    git.run(STAGE, root, stdin=b"".join(path.rstrip(b"/") + b"\0" for change in changes for path in change.paths))


def unstage(root, chosen_id):
    changes = find_changes(root, [STAGED], chosen_id)
    added = [change for change in changes if change.origin or change.head.mode == NO_MODE]
    kept = [change for change in changes if change.letter != "C" and change.head.mode != NO_MODE]
    # What goes comes first: a file cannot come back while there is a folder of its name.
    lines = [b"0 %s\t%s\0" % (b"0" * len(change.head.hash), change.path) for change in added]
    lines += [b"%s %s\t%s\0" % (change.head.mode, change.head.hash, change.origin or change.path) for change in kept]
    git.run(UNSTAGE, root, stdin=b"".join(lines))


def find_changes(root, sides, chosen_id):
    return [change for change in read_status(root).changes if change.side in sides and chosen_id in (None, change.id)]


def commit(root, message):
    git.run_to_the_end(["commit", "--file=-"], root, message.encode("utf-8", "replace"))
