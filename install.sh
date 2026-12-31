#!/bin/sh
# Installs modulo, or updates it:
#   curl -fsSL https://raw.githubusercontent.com/chqs-git/modulo-app/main/install.sh | sh
set -eu

releases=${MODULO_RELEASES_URL:-https://github.com/chqs-git/modulo-app/releases/latest/download}
core_installer=${MODULO_CORE_INSTALLER_URL:-https://releases.herdr.dev/core/install.sh}
source_guide=https://github.com/chqs-git/modulo-app#build-from-source
archive=modulo-macos-aarch64.tar.gz
bin=$HOME/.local/bin
app=$HOME/Applications/modulo.app
staging=$HOME/Applications/.modulo-update

say() { printf '%s\n' "$*"; }
fail() { say "modulo: $*" >&2; exit 1; }

check_machine() {
  [ "$(uname -s)" = Darwin ] || fail "this installer is for macOS"
  # Under Rosetta, uname says x86_64 on Apple silicon too.
  [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ] ||
    fail "there is no build for Intel Macs. Build it from source: $source_guide"
  version=$(sw_vers -productVersion).0
  major=${version%%.*}
  minor=${version#*.}
  minor=${minor%%.*}
  [ "$major" -gt 14 ] || { [ "$major" -eq 14 ] && [ "$minor" -ge 4 ]; } ||
    fail "it needs macOS 14.4 or newer, and this is macOS ${version%.0}"
}

download_app() {
  say "Downloading modulo..."
  curl -fsSL "$releases/$archive" -o "$tmp/$archive" || fail "could not download $releases/$archive"
  curl -fsSL "$releases/$archive.sha256" -o "$tmp/$archive.sha256" || fail "could not download the checksum"
  want=$(cut -d' ' -f1 <"$tmp/$archive.sha256")
  have=$(shasum -a 256 "$tmp/$archive" | cut -d' ' -f1)
  [ -n "$want" ] && [ "$want" = "$have" ] || fail "the download does not match its checksum. Try again"
  tar -xzf "$tmp/$archive" -C "$tmp"
  [ -x "$tmp/modulo.app/Contents/MacOS/modulo" ] || fail "the download has no modulo.app"
}

# Both swaps are renames on one volume, so an interrupted update cannot lose the former app.
install_app() {
  restore_app
  mkdir -p "$staging"
  mv "$tmp/modulo.app" "$staging/modulo.app" || fail "could not write to $staging"
  if [ -e "$app" ]; then mv "$app" "$staging/former.app"; fi
  mv "$staging/modulo.app" "$app" || fail "could not write $app"
  rm -rf "$staging"
}

restore_app() {
  if [ ! -e "$app" ] && [ -e "$staging/former.app" ]; then
    mv "$staging/former.app" "$app" || fail "could not put the former app back. It is in $staging"
  fi
  rm -rf "$staging"
}

clean_up() {
  rm -rf "$tmp"
  restore_app
}

# A script, since modulo does not find its shipped plugins when it is started through a link.
install_command() {
  mkdir -p "$bin"
  cat >"$tmp/modulo" <<'SCRIPT'
#!/bin/sh
app=$HOME/Applications/modulo.app
[ $# -gt 0 ] || exec open "$app"
exec "$app/Contents/MacOS/modulo" "$@"
SCRIPT
  chmod 755 "$tmp/modulo"
  mv -f "$tmp/modulo" "$bin/modulo"
}

install_core() {
  if command -v herdr-core >/dev/null 2>&1; then return; fi
  # modulo looks in these two as well.
  if [ -e "$bin/herdr-core" ] || [ -e /opt/homebrew/bin/herdr-core ]; then return; fi
  say "Installing herdr-core..."
  # From a Rosetta terminal, the core installer would pick the Intel build.
  curl -fsSL "$core_installer" -o "$tmp/core.sh" && HC_INSTALL_DIR=$bin arch -arm64 sh "$tmp/core.sh" ||
    fail "modulo is installed, but herdr-core is not. Install it with: curl -fsSL $core_installer | sh"
}

explain_path() {
  case ":$PATH:" in *":$bin:"*) return ;; esac
  case "${SHELL:-}" in
    */fish) line='fish_add_path ~/.local/bin' ;;
    */bash) line="echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.bash_profile" ;;
    *) line="echo 'export PATH=\"\$HOME/.local/bin:\$PATH\"' >> ~/.zshrc" ;;
  esac
  say "To use modulo from a terminal, run this and open a new one:"
  say "  $line"
}

main() {
  check_machine
  tmp=$(mktemp -d)
  trap clean_up EXIT
  trap 'exit 130' HUP INT TERM
  download_app
  install_app
  install_command
  install_core
  say "modulo is installed. Open it from your apps, or run: modulo"
  say "If it was open during an update, quit it and open it again."
  explain_path
}

# Last, so that a download cut off halfway runs nothing.
main
