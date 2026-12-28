# modulo-app

A desktop workspace of terminals and web panes for macOS, built with [Tauri](https://tauri.app) on
an unmodified herdr-core. Plugins add other kinds of pane;
[plugin-better-claude](https://github.com/chqs-git/plugin-better-claude) will add Claude chats.

Early days: today it opens an empty window.

## Run

You need macOS, the Xcode command line tools (`xcode-select --install`) and
[Rust](https://rustup.rs) 1.95 or newer.

```sh
cargo run
```

## Test

```sh
cargo test
```

CI runs the tests on every pull request and on `main`, along with `cargo fmt --check` and
`cargo clippy --all-targets -- -D warnings`.

## Layout

- `src-tauri/`: the app, in Rust.
- `ui/`: the page it shows, in plain HTML, CSS and JavaScript. There is no build step.
