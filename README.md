# modulo-app

A desktop workspace of terminals and web panes for macOS, built with [Tauri](https://tauri.app) on
an unmodified herdr-core. Plugins add other kinds of pane;
[plugin-better-claude](https://github.com/chqs-git/plugin-better-claude) will add Claude chats.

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
