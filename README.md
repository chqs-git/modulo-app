# modulo-app

A desktop workspace for macOS that keeps the terminals, web pages and forms of a project side by side in one
window. It is built with [Tauri](https://tauri.app) on an unmodified herdr-core, which keeps your terminals
running when the app is closed.

![modulo in two themes, Dark Paper on the left and Paper on the right: a chart with a question, a terminal below it, and the Git panel](.github/screenshots/themes.png)

Each project gets a space in the sidebar, with its own folder. A space holds tabs, and a tab is split into as
many panes as you like. Everything has a shortcut, and `Cmd+K` finds any command.

## Panes

- **Terminal**: a shell, or any program. It goes on running when you close the app.
- **Web page**: a site or your local server, with an address bar, next to the code it belongs to.
- **HTML page**: a page or form that a script or coding agent shows you. It is sandboxed, so it cannot reach
  the app or your files, and what you submit goes back to whoever asked.
- **Plugins**: more kinds of pane, and tools in a panel on the right, like the Git panel that comes with modulo.
  [plugin-better-claude](https://github.com/chqs-git/plugin-better-claude) will add Claude chats.
  [`plugins/GUIDE.md`](plugins/GUIDE.md) explains how to write one.

Scripts and agents can open and use panes too. This asks a question beside the terminal it runs in, and waits
for the answer:

```sh
id=$(modulo pane open --html form.html) && modulo pane wait "$id"
```

`modulo pane --help` lists the rest.

## Themes

The screenshot shows Dark Paper and Paper, the default. Tokyo Night and Olive come with it too. Pick one in
Appearance (`Shift+Cmd+A`), or change single colours, fonts and shortcuts in `~/.modulo/config.json`
(`Shift+Cmd+E`).

## Install

On a Mac with Apple silicon and macOS 14.4 or newer:

```sh
curl -fsSL https://raw.githubusercontent.com/chqs-git/modulo-app/main/install.sh | sh
```

It puts `modulo.app` in `~/Applications` and the `modulo` command in `~/.local/bin`, and installs herdr-core
when there is none. Run it again to update. Then open modulo from your apps, or run `modulo`.

The app is not signed with an Apple Developer account yet, so macOS may ask for permissions again after an
update.

## Build from source

This also works on Intel Macs. You need macOS 14.4 or newer, the Xcode command line tools (`xcode-select --install`),
[Rust](https://rustup.rs) 1.95 or newer, and herdr-core:

```sh
curl -fsSL https://releases.herdr.dev/core/install.sh | sh
```

Then:

```sh
cargo run
```

To build `target/release/bundle/macos/modulo.app`, with [Node.js](https://nodejs.org) installed:

```sh
npx @tauri-apps/cli@2.13.1 build
```

## Test

```sh
cargo test
```

The tests start the installed herdr-core in throwaway sessions, away from your own terminals.

CI runs the tests on every pull request and on `main`, along with `cargo fmt --check` and
`cargo clippy --all-targets -- -D warnings`.

## Layout

- `src-tauri/`: the app, in Rust. `src/herdr/` holds everything that talks to herdr-core.
- `ui/`: the page it shows, in plain HTML, CSS and JavaScript. There is no build step.

## Release

Set the version in `src-tauri/Cargo.toml`, run `cargo check` to update `Cargo.lock`, and merge that. Then push a
tag with the same version, like `v0.1.0`. The release workflow builds the app and publishes it on GitHub.

## Icon

`src-tauri/icons/icon.svg` is the source. After a change, make the other two from it:

```sh
npx @tauri-apps/cli@2.13.1 icon src-tauri/icons/icon.svg -o target/icons
cp target/icons/icon.icns target/icons/icon.png src-tauri/icons/
```
