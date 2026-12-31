# Writing a modulo plugin

For agents. This guide, `template/` and `api.d.ts`, all in this folder, are everything you need. `git/` is a
larger example: a tool with a dialog and a helper.
`api.d.ts` has the exact types, and wins when the two disagree.

modulo is a macOS app that shows terminals, web pages and other panes in spaces and tabs. A plugin is a
folder with a `plugin.json` and a JavaScript module. It runs inside the app's own page.

## Start

`<modulo-app>` is the repo this guide is in. Copy the template, rename it, and link it:

```sh
cp -R <modulo-app>/plugins/template ~/work/notes
mkdir -p ~/.modulo/plugins
ln -s ~/work/notes ~/.modulo/plugins/notes
```

1. Replace `template` with the new name everywhere: `name` in `plugin.json`, `TYPE` in `main.js`, and the
   class names in `main.css`. The link must have the same name as `name`.
2. The app finds the plugin within a second, and reloads it whenever one of its files changes, also one that
   the script imports. It never needs a restart. There is no build step.

## What it can and cannot do

It can:

- add kinds of pane, and draw anything in them with plain HTML, CSS and JavaScript
- add tools: an icon that opens a panel on the right, beside the panes
- add commands to the palette (Cmd+K)
- show a dialog, or a part of a pane large over the whole window
- open, update, focus and close panes, also web pages
- show HTML it does not trust in a sandboxed frame
- report a status, which drives the dots, notifications and the sidebar
- run a helper: a program with full access to files, network and other programs, which goes on when the app is closed

It cannot:

- `fetch`, or open a WebSocket. The page's security policy blocks every connection. Use a helper.
- load scripts, styles, images, fonts or frames of its own from the web, or from `data:` and `blob:` addresses. Ship
  them in the plugin's folder: `new URL('logo.png', import.meta.url).href`.
- read files or run programs from its script. Use a helper.
- import npm packages by name. Copy a browser build into the folder and import it by path: `./vendor/marked.js`.
- open an `html` pane with content. Only the command line can (`modulo pane open --html`). For a form, draw
  it in a pane type of your own, as the template does.
- set a keyboard shortcut for its commands.

Use only what `api.d.ts` describes. The app's other code, its elements and `window.__TAURI__` are within
reach, but change without notice.

## The manifest

`plugin.json`. Any other field is refused.

```json
{
  "name": "notes",
  "version": "0.1.0",
  "api": 1,
  "script": "main.js",
  "css": "main.css",
  "helper": "bin/helper"
}
```

- `name`: lowercase letters, digits and dashes, starting with a letter. The same as the folder in `~/.modulo/plugins`.
- `version`: any text. It is written to the log at every start.
- `api`: the number `1`. See [Versions](#versions).
- `script`: a module that exports `activate`.
- `css`, `helper`: optional. Leave them out when there is no such file.

Paths are relative to the folder, like `src/main.js`, without `./`, `..` or spaces.

## The script

```js
export function activate(modulo) {
  const timer = setInterval(() => modulo.refresh(), 60_000);
  return () => clearInterval(timer);
}
```

`activate` gets the API, called `modulo` below, and may be async. What it returns is called when the
plugin is reloaded or turned off: stop timers and remove listeners on `window` or `document` there. Pane
types, commands, CSS and helper connections are removed for you.

A timer made in `open` has to stop in two places, since a reload does not call the view's `close()`:

```js
const stops = new Set(); // in activate, which returns () => stops.forEach((stop) => stop())

const timer = setInterval(look, 2000); // in open
const stop = () => clearInterval(timer);
stops.add(stop);
return { close() { stop(); stops.delete(stop); } };
```

`modulo.version` is the version of the API, `1`.

## Panes

### `modulo.panes.register(type)`

```js
modulo.panes.register({
  type: 'notes',
  title: ({ options }) => options.name ?? 'Notes',
  icon: () => 'pencil',
  status: ({ id }) => (busy.has(id) ? { state: 'working' } : null),
  split: { label: 'Notes', icon: 'pencil', options: () => ({ folder: modulo.currentFolder() }) },
  open: openNotes,
});
```

- `type`: unique in the app. Use the plugin's name, or start with it. `terminal`, `web` and `html` are taken.
- `title`, `icon` and `status` get the pane's `id` and saved `options`. They are called on every redraw,
  also for panes that are not open yet, so they must be quick, must return at once, and must not assume
  that an option is there.
- `icon`: a name from the list in [Icons](#icons).
- `split`: offers the type when the user splits a pane. `label` is needed. Its `options()` gives what the new pane starts with.
- `open`: draws the pane. See below.

### `open(pane)`

```js
function openNotes({ id, element, options, save }) {
  const text = document.createElement('textarea');
  text.value = options.text ?? '';
  text.oninput = () => save({ text: text.value });
  element.append(text);
  return {
    update: (all) => { text.value = all.text ?? ''; },
    focus: () => text.focus(),
    drop: (paths) => { text.value += paths.join('\n'); save({ text: text.value }); },
    restyle: () => {},
    close: () => {},
  };
}
```

Called the first time the pane is shown, and again after a reload or a restart. It must return at once,
not a promise.

- `element`: an empty box that fills the pane. It does not scroll by itself: give what you put in it
  `height: 100%; overflow: auto`. `element.isConnected` is false while its tab is out of sight: skip regular work then.
- `options`: what was last saved. This is how a pane comes back after a restart.
- `save(options)`: keeps these options, and leaves the others as they are. Only the top level is merged, so
  save a nested object whole. They are written to disk as JSON: keep them small, and never save a password.
  It also redraws, so a `title` that uses them follows. Saving at every key is fine for short text. It
  returns a promise that never rejects: the app tells the user when it fails.
- The view it returns, all optional:
  - `update(options)`: the options were changed from outside. Gets all that are saved, not only the changed ones. Not called for your own `save`.
  - `focus()`: the pane was given the keyboard, when it is opened or chosen, or by a click on a part that does not
    take the keyboard itself. On macOS that includes buttons. Focus your field here. If the field only appears later, focus it then,
    unless the keyboard has moved on.
  - `drop(paths)`: files were dropped on the pane. The browser's own `drop` event never comes.
  - `restyle()`: the theme changed. Only for what CSS does not reach, like a canvas.
  - `close()`: the pane is gone for good. Not called when the app quits or the plugin is reloaded.

### Opening and changing panes

```js
const id = await modulo.panes.open({ type: 'notes', options: { name: 'Ideas' }, place: 'down' });
await modulo.panes.open({ type: 'web', options: { url: 'https://example.com' }, place: 'tab' });
await modulo.panes.update(id, { name: 'Plans' });
modulo.panes.focus(id);
await modulo.panes.close(id);
```

`place` is `right` when left out, or `left`, `up`, `down` or `tab`. `open` gives `null` when it could not,
and the app has then told the user why.

### Status

`status` returns `null`, or:

```js
({ state: 'blocked', since: Date.now(), message: 'Pick a branch' });
```

`state` is `idle`, `working`, `blocked`, `done` or `error`. A change to `blocked`, `done` or `error`, or from
`working` to `idle`, is news and notifies the user. `since` is when the state last changed: remember it, do not
work it out in `status`. Panes with a status are listed under Agents in the sidebar.

### `modulo.refresh()`

Call it when a `title`, `icon` or `status` has changed for any reason but `save`:

```js
busy.add(id);
modulo.refresh();
```

## Tools

A pane is for work that has a place among the user's terminals. A tool is something to have at hand beside them:
a git client, a database browser, notes. Its icon is at the top right. A click opens its panel, another click closes it.

### `modulo.tools.register(tool)`

```js
modulo.tools.register({
  type: 'notes',
  title: 'Notes',
  icon: 'pencil',
  scope: 'global',
  keep: true,
  options: ({ folder }) => ({ folder }),
  open: openNotes,
});
```

- `type`: unique among the tools. `title` is text here, not a function.
- `scope`: `space` when left out, and every space has its own. With `global` there is one for the whole app, which stays
  open when the user goes to another space.
- `keep`: whether closing only hides it. Without it, closing ends the tool: its view, its options and its helper. The next
  click starts a new one.

  | | `scope: 'space'` | `scope: 'global'` |
  |---|---|---|
  | without `keep` | shows the state of the space, like git | a look at something shared, like a cluster |
  | `keep: true` | notes of a project | a database client, a scratchpad |

- `options({ folder })`: what a new one starts with. `folder` is the folder of the space, or `null` when there is none or it is
  on another machine.
- `open(pane)`: the same as for a [pane](#openpane), with the same `save` and view. A tool that is open or hidden comes back
  after a restart. While it is hidden, `element.isConnected` is false. `helpers`, `panes.update` and `panes.close` take its `id`.
- When the user turns the plugin off, a tool that is not kept is ended. One that is kept keeps its options, and its helper is stopped.
- `modulo pane update` and `modulo pane close` take a tool's `id` too, with `tool:notes` as its type. `modulo pane open` in its
  helper opens a new tab in its space.
- It gets a palette command by itself, `<type>.toggle`. The panel is narrow, 280 pixels at least, and the user can widen it.

## `modulo.dialogs.open(dialog)`

For a question or a form that needs the user's attention:

```js
const dialog = modulo.dialogs.open({ title: 'Rename', element: form, onClose: () => { isAsking = false; } });
dialog.close();
```

`element` is put under the title, and grows up to 70% of the window. Escape and a click outside close it too, so keep what was
typed. There is one dialog at a time: opening another closes it. Do not make your own with `<dialog>` or `position: fixed`:
web pages are drawn over everything that the app does not know of.

## `modulo.overlays.open(overlay)`

Shows a part of a pane large, over the whole window, until the user presses Escape or clicks outside:

```js
if (modulo.overlays) {
  const overlay = modulo.overlays.open({ element: drawing, onClose: () => button.focus() });
  overlay.close();
}
```

`element` must be an HTML element in the page, but not in a dialog. It stays where it is: a frame in it goes on, and it is
back in its place when it closes. It gets the keyboard, and what had it before gets it back. Nothing behind it can be
reached. Style how it looks when large with `:popover-open`. There is one at a time, it closes an open dialog, and a
command of the app closes it.

## Commands

```js
modulo.commands.register({
  id: 'notes.new',
  title: 'New note',
  keywords: 'write text',
  run: () => modulo.panes.open({ type: 'notes' }),
});
```

`id` is unique in the app: start it with the plugin's name. `keywords` are more words to find it by.
`run` may return a promise. When it throws or rejects, the plugin is turned off.

## `modulo.frames.open(frame)`

For HTML that the plugin did not write itself, such as a model's reply:

```js
const frame = modulo.frames.open({
  html: '<form><input name="branch"><button name="act" value="merge">Merge</button></form>',
  title: 'Merge a branch',
  onSubmit: (values) => save({ chosen: values }), // { branch: 'main', act: 'merge' }
});
element.append(frame.element);
```

- The page has the app's look, its variables and styled forms. It may run its own scripts and load things over
  `https:`, but reaches neither the app nor the user's files. Links do not open.
- `frame.element` is as tall as its page, up to `max-height`, which is the window's height unless your CSS sets another.
- `onSubmit(values)`: a form was submitted. A name used more than once has a list. They are always text, but do not trust them:
  any script in the page can send them, with names of its own or without the ones you expect. This is all that comes out of a frame.
- The page starts over often: when its element is moved, when its tab is shown again, when the user resizes, splits,
  moves or closes a pane in the same tab, and when the tab is renamed. What was typed in its forms comes back, but
  nothing its scripts did, so do not show a page that would be missed, like a half-finished game. Values are not saved for you: a restart starts with the `html` alone.
- `frame.close()`: takes it away. Call it in the view's `close()`, or it stays in memory until the plugin ends.
- To show other HTML, close it and open another. A page with a password field is not shown.

## `modulo.currentFolder()`

```js
const folder = modulo.currentFolder();
```

Where the user is working: the folder of the focused terminal, or else of the space. `null` when there is
none or it is on another machine, so always handle that.

## Helpers

A helper is one program per pane. It reads messages from stdin and writes them to stdout, each as one line
of JSON. It keeps running when the app is closed, and ends with its pane.

`plugin.json` has `"helper": "bin/helper"`, and `bin/helper` is executable (`chmod +x bin/helper`):

```python
#!/usr/bin/env python3
import json, os, sys

for line in sys.stdin:
    asked = json.loads(line)
    print(json.dumps({"files": sorted(os.listdir(asked["folder"]))}), flush=True)
```

In `open`:

```js
const helper = modulo.helpers.connect(id, {
  after: options.position ?? 0,
  onMessage(message, position) {
    list.textContent = message.files.join('\n');
    save({ position });
  },
  onCaughtUp(isRunning) { start(isRunning).catch(showProblem); },
  onExit() { list.textContent = 'The helper ended'; },
});
async function start(isRunning) {
  if (!isRunning) await helper.start({ args: [], folder: '/tmp' });
  await helper.send({ folder: '/tmp' });
}
const showProblem = ({ message }) => { list.textContent = message; };
```

- `connect` only listens. First it replays all the helper wrote since the pane was opened, then it calls
  `onCaughtUp(isRunning)` once. Call `start` there when it is not running.
- `after`: continue after the `position` of a message, instead of from the beginning, so that nothing is handled twice.
  Positions only grow, also when the helper is stopped and started. Leave it out, and do not save `position`, when the pane is
  drawn from the whole replay. With it, ask the helper again for what the pane must show, or `save` that too.
- All it writes is kept on disk until the pane is closed, and `stop` and `start` do not clear it. A helper that watches
  something must write only when it has changed.
- `helper.start({ args, folder })`: does nothing when it is running. It runs in `folder`, or the home folder.
- `helper.send(message)`: anything JSON can hold, also a megabyte of it. Rejects when the helper is not running.
- `helper.stop()`: ends it. `onExit` is called when it ends for any reason but a closed pane.
- `helper.disconnect()`: stops listening and leaves it running. Rarely needed.
- `start`, `send` and `stop` can reject, for example when the program is missing. Handle it, or the plugin may be turned off.
- Flush stdout after every line. Print nothing else there: a line that is not JSON goes to the plugin's log.
- What it writes to stderr: `hc read modulo-helper-<pane id>`.
- A changed helper is not restarted by a reload. Call `stop` and `start`, or close the pane and open another. After an
  update of your plugin, the new script can meet the old helper: when their messages change, let the helper tell its version.
- Its `PATH` can be shorter than in the user's shell. Do not count on programs from Homebrew being found by name.

## Look

The CSS is shared with the whole app, so start every selector with a class of your own, like `.notes-list`.
Never style bare tags, `body` or the app's classes.

Use the app's variables instead of colours, fonts and sizes of your own, and the pane follows the theme:

- text: `--text`, `--text-secondary`, `--text-faint`, `--accent`, `--good`, `--bad`, `--info`
- backgrounds: `--stage` (a pane), `--sidebar`, `--row-hover`, `--row-selected`
- lines: `--divider`, `--line` (a width), `--radius`
- fonts, for `font:`: `--font-shell` (the usual), `--font-small`, `--font-large`, `--font-code`
- space: `--space-xs`, `--space-s`, `--space-m`, `--space-l`

The app removes the look of `button`, and gives `button` and `input` the app's font. `select`, `textarea`,
headings and lists look as they do in any browser, so give a `select` and a `textarea` `font: inherit; color: inherit`,
and fields a border and background, as the template does. The focus outline is there already. Text cannot be
selected: add `-webkit-user-select: text` to what the user may want to copy.

### Icons

`folder`, `house`, `terminal`, `code`, `globe`, `box`, `book`, `message-square`, `star`, `heart`, `zap`,
`flask-conical`, `git-branch`, `bug`, `database`, `server`, `cloud`, `cpu`, `monitor`, `smartphone`, `wrench`,
`hammer`, `settings`, `key`, `lock`, `shield`, `rocket`, `package`, `layers`, `puzzle`, `pencil`, `palette`,
`image`, `camera`, `music`, `gamepad-2`, `mail`, `calendar`, `clock`, `search`, `chart-line`, `wallet`,
`shopping-cart`, `briefcase`, `graduation-cap`, `coffee`, `leaf`, `bot`. Any other name shows
a robot, or a puzzle piece in `split`.

## Test

Do all of these before you say that it works.

1. **Without the app.** The template's `tests/` gives `activate` a fake `modulo`. Extend them, and run
   `node --test` in the plugin's folder.
2. **It loads.** The app must be running. If it is not, ask the user to open it, or run `cargo run` in
   `<modulo-app>`. Save a file, wait two seconds, and read the end of `~/.modulo/logs/<name>.log`:

   ```
   2026-01-31T10:00:00.000Z started 0.1.0
   ```

   Times are in UTC. Anything else after your last change is an error, with its trace. No new line at all means
   that the app is not running, that the plugin is turned off in Plugins (Cmd+K), or that the link is wrong.
3. **It opens.** `open` only runs once the pane is on screen, so focus it, then read the log again:

   ```sh
   id=$(modulo pane open --type notes --options '{"name":"Ideas"}' --place tab)
   modulo pane focus "$id"
   modulo pane update "$id" --type notes --options '{"name":"Plans"}'
   ```

   `modulo` is the app's program. When it is not on the `PATH`, it is `~/.local/bin/modulo`, or
   `<modulo-app>/target/debug/modulo` when built from source.
   `modulo pane --help` lists the rest. Without `pane`, it starts another copy of the app, even with `--help`.
   Close only panes you opened, with `modulo pane close "$id"`.
4. **It reacts.** You cannot click in a plugin's pane from the command line. Instead, add a few lines to `open`
   for a moment that fill in the form, call `form.requestSubmit()` and `throw new Error(JSON.stringify(result))`,
   which ends up in the log. Take them out again, and check that the log ends in `started`.
5. **It comes back.** Save any file of the plugin: a reload calls `open` again with the saved options, just like
   a restart does. Ask the user before you restart the app itself.
6. **It looks right.** You cannot see the pane. Leave one open, say so, and ask the user to run the command from
   the palette and try it.

When a plugin throws, the app turns it off, shows the error in its panes, and tries again at the next change
of its files. The rest of the app goes on.

## Publish

`modulo plugin install <owner/repo>` installs the latest GitHub release of a public repo, and `modulo plugin update`
gets the next one. A release needs two files:

- `plugin.tar.gz`: the plugin's files, with `plugin.json` at the top and not in a folder. A helper must be built and
  executable, for both Apple silicon and Intel. The `version` in `plugin.json` can only have plain ASCII characters.
- `plugin.tar.gz.sha256`: its checksum. A download that does not match is refused.

```sh
COPYFILE_DISABLE=1 tar -czf plugin.tar.gz plugin.json main.js main.css bin
shasum -a 256 plugin.tar.gz > plugin.tar.gz.sha256
gh release create v0.1.0 plugin.tar.gz plugin.tar.gz.sha256
```

An update counts as working once `activate` has returned. When it throws before that, the old version comes back. An
update replaces the whole folder, so a helper must keep its data somewhere else.

## Common mistakes

- **A form without `event.preventDefault()`** in `onsubmit`. It loads another page over the whole app.
- **A link to a web page**, which does the same. Use a button that calls `panes.open({ type: 'web', … })`.
- **Data in `innerHTML`.** A plugin's page can run programs, so text from a file, a helper or the user can too.
  Use `innerHTML` only for fixed markup, `textContent` for text, and `modulo.frames` for HTML from elsewhere.
- **An error nobody catches**, also in a timer, a listener or a promise. It turns the whole plugin off. Catch
  what can be expected, and show it in the pane.
- **State kept only in variables.** A reload or a restart loses it. `save` it, or let a helper keep it.
- **One variable for all panes.** The user can open several of a type. Keep state inside `open`, or by pane `id`.
- **`alert`, `confirm` and `prompt`.** They hold up the whole app. Ask in the pane.
- **Moving the focus unasked.** Only focus a field in `focus()`, in a dialog you just opened, or after a click.
- **`node_modules`, `target` and `__pycache__` are not watched.** A change there does not reload the plugin.

## Versions

Version 1 is frozen. What is in it keeps its name and its meaning, and a later modulo goes on running plugins made for it.

- It can grow: new calls, new optional fields, new icons. The number stays `1`. An older modulo lacks them, so check
  before you use one: `if (modulo.something)`. Ignore fields and values you do not know.
- A change that would break a plugin becomes version 2, and modulo then runs plugins for either.
- A plugin for a version that modulo does not have is refused, with a message that says which one to update.
- Version 0 was the same API before the freeze. Its plugins still run.

## Changing the API

For work on `modulo-app` itself: a pull request that changes the API in `ui/plugins/` or `api.d.ts` also
updates this guide and the template. `tests/pluginDocs.test.js` fails when a name is missing here, when something of
version 1 is gone, or when a plugin in this folder no longer starts. `tests/pluginImports.test.js` fails when one imports
anything but its own files and `api.d.ts`.
