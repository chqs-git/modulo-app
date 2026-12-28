# modulo-app

A Tauri desktop app: Rust in `src-tauri/`, a plain HTML, CSS and JavaScript page in `ui/`. `README.md`
says how to run and test it.

## Code rules

### Comments

Readable code, not narrated code. Reach for a better name or a smaller function before a comment.

A comment block is never more than two lines. Most are one line, and most code has none. Comment only
what the code cannot say: a why, a gotcha, a constraint from outside the file. Never restate the line
below, write a design essay or defend a choice. A chattier style elsewhere in the file is not
permission to write more.

### Named fields

Structs always have named fields. No tuple structs, no `.0`/`.1` access, and no tuples hidden inside a
field: `Option<(PaneId, Rect)>` becomes a small named struct.

### Tauri commands

Commands that spawn or kill processes must be `async`. Sync commands run on the main thread and stall
the page.
