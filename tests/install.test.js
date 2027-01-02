import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const INSTALLER = fileURLToPath(new URL('../install.sh', import.meta.url));
const ARCHIVE = 'modulo-macos-aarch64.tar.gz';

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  chmodSync(path, 0o755);
}

function computer(t, { machine = 'arm64', rosetta = false, macos = '15.6.1' } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'modulo-install-'));
  t.after(() => rmSync(root, { recursive: true }));
  const home = join(root, 'home');
  const releases = join(root, 'releases');
  write(join(root, 'tools/uname'), `#!/bin/sh\n[ "$1" = -s ] && echo Darwin || echo ${machine}\n`);
  write(join(root, 'tools/sysctl'), rosetta ? '#!/bin/sh\necho 1\n' : '#!/bin/sh\nexit 1\n');
  write(join(root, 'tools/sw_vers'), `#!/bin/sh\necho ${macos}\n`);
  write(join(root, 'tools/arch'), '#!/bin/sh\nexport RUN_AS=$1\nshift\nexec "$@"\n');
  write(join(root, 'tools/open'), '#!/bin/sh\necho "opened $1"\n');
  write(join(root, 'core.sh'), 'echo "core $RUN_AS" >"$HC_INSTALL_DIR/herdr-core"\n');
  mkdirSync(home);
  const env = {
    HOME: home,
    PATH: `${join(root, 'tools')}:/usr/bin:/bin`,
    SHELL: '/bin/zsh',
    MODULO_RELEASES_URL: `file://${releases}`,
    MODULO_CORE_INSTALLER_URL: `file://${join(root, 'core.sh')}`,
  };
  return {
    root,
    home,
    releases,
    publish(version) {
      write(join(releases, 'modulo.app/Contents/MacOS/modulo'), `#!/bin/sh\necho "${version} $*"\n`);
      execFileSync('tar', ['-czf', ARCHIVE, 'modulo.app'], { cwd: releases });
      const sum = execFileSync('shasum', ['-a', '256', ARCHIVE], { cwd: releases });
      writeFileSync(join(releases, `${ARCHIVE}.sha256`), sum);
    },
    install: (...steps) => spawnSync('sh', [INSTALLER, ...steps], { env, encoding: 'utf8' }),
    modulo: (...words) => execFileSync(join(home, '.local/bin/modulo'), words, { env, encoding: 'utf8' }).trim(),
  };
}

test('installs the app, the command and herdr-core, then updates the app', (t) => {
  const mac = computer(t);
  const core = join(mac.home, '.local/bin/herdr-core');
  mac.publish('one');

  const first = mac.install();

  assert.equal(first.status, 0, first.stderr);
  assert.equal(mac.modulo('pane', 'a b'), 'one pane a b');
  assert.equal(mac.modulo(), `opened ${join(mac.home, 'Applications/modulo.app')}`);
  assert.equal(readFileSync(core, 'utf8'), 'core -arm64\n');
  assert.match(first.stdout, /\.zshrc/);
  assert.equal(existsSync(join(mac.home, '.zshrc')), false);

  writeFileSync(core, 'mine');
  mac.publish('two');
  assert.equal(mac.install().status, 0);
  assert.equal(mac.modulo('pane'), 'two pane');
  assert.equal(readFileSync(core, 'utf8'), 'mine');
});

test('replaces a linked command without writing to what it links to', (t) => {
  const mac = computer(t);
  const build = join(mac.home, 'build/modulo');
  write(build, 'my build');
  mkdirSync(join(mac.home, '.local/bin'), { recursive: true });
  symlinkSync(build, join(mac.home, '.local/bin/modulo'));
  mac.publish('one');

  assert.equal(mac.install().status, 0);
  assert.equal(readFileSync(build, 'utf8'), 'my build');
  assert.equal(mac.modulo('pane'), 'one pane');
});

test('a damaged download leaves the installed app alone', (t) => {
  const mac = computer(t);
  mac.publish('one');
  mac.install();
  mac.publish('two');
  writeFileSync(join(mac.releases, `${ARCHIVE}.sha256`), 'abc\n');

  const refused = mac.install();

  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /checksum/);
  assert.equal(mac.modulo('pane'), 'one pane');
});

test('sends Intel Macs to the build from source', (t) => {
  const mac = computer(t, { machine: 'x86_64' });
  mac.publish('one');

  const refused = mac.install();

  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /build-from-source/);
  assert.equal(existsSync(join(mac.home, 'Applications')), false);
});

test('installs the Apple silicon core from a Rosetta terminal', (t) => {
  const mac = computer(t, { machine: 'x86_64', rosetta: true });
  mac.publish('one');

  assert.equal(mac.install().status, 0);
  assert.equal(readFileSync(join(mac.home, '.local/bin/herdr-core'), 'utf8'), 'core -arm64\n');
});

test('needs macOS 14.4', (t) => {
  for (const [macos, status] of [['12.7.6', 1], ['14.0', 1], ['14.3.1', 1], ['14.4', 0], ['14.10', 0], ['26.0', 0]]) {
    const mac = computer(t, { macos });
    mac.publish('one');
    assert.equal(mac.install().status, status, macos);
  }
});

for (const signal of ['', 'kill -INT $PPID; ']) {
  test(`an update that ${signal ? 'is interrupted' : 'fails'} during the swap puts the former app back`, (t) => {
    const mac = computer(t);
    mac.publish('one');
    mac.install();
    mac.publish('two');
    write(join(mac.root, 'tools/mv'), `#!/bin/sh
case "$1" in */.modulo-update/modulo.app) ${signal}exit 1 ;; esac
exec /bin/mv "$@"
`);

    assert.notEqual(mac.install().status, 0);
    assert.equal(mac.modulo('pane'), 'one pane');
    assert.equal(existsSync(join(mac.home, 'Applications/.modulo-update')), false);
  });
}

test('an update killed during the swap is recovered by the next run', (t) => {
  const mac = computer(t);
  mac.publish('one');
  mac.install();
  const applications = join(mac.home, 'Applications');
  mkdirSync(join(applications, '.modulo-update'));
  renameSync(join(applications, 'modulo.app'), join(applications, '.modulo-update/former.app'));
  writeFileSync(join(mac.releases, `${ARCHIVE}.sha256`), 'abc\n');

  assert.equal(mac.install().status, 1);
  assert.equal(mac.modulo('pane'), 'one pane');
});

test('a staged update leaves the app alone until the swap', (t) => {
  const mac = computer(t);
  mac.publish('one');
  mac.install();
  mac.publish('two');

  assert.equal(mac.install('--stage').status, 0);
  assert.equal(mac.modulo('pane'), 'one pane');

  write(join(mac.root, 'tools/mv'), `#!/bin/sh
case "$1" in */.modulo-update/modulo.app) exit 1 ;; esac
exec /bin/mv "$@"
`);
  assert.equal(mac.install('--swap').status, 1);
  assert.equal(mac.modulo('pane'), 'one pane');
  rmSync(join(mac.root, 'tools/mv'));

  for (const swap of ['first', 'nothing staged']) {
    assert.equal(mac.install('--swap').status, 0, swap);
    assert.equal(mac.modulo('pane'), 'two pane');
  }
});

test('refuses to run beside another installer, but not after a killed one', (t) => {
  const mac = computer(t);
  const applications = join(mac.home, 'Applications');
  const lock = join(applications, '.modulo-update.lock');
  mac.publish('one');
  mkdirSync(join(applications, '.modulo-update'), { recursive: true });
  const other = spawn('/bin/sh', ['-c', 'read line; exit']);
  t.after(() => other.kill());
  symlinkSync(String(other.pid), lock);

  const refused = mac.install();
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /another update is running/);
  assert.equal(existsSync(join(applications, '.modulo-update')), true);
  assert.equal(readlinkSync(lock), String(other.pid));

  rmSync(lock);
  // This test's own process stands for a program that got the id of a killed installer.
  symlinkSync(String(process.pid), lock);
  assert.equal(mac.install().status, 0);
  assert.throws(() => readlinkSync(lock));
});
