import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const HELPER = fileURLToPath(new URL('../bin/helper', import.meta.url));

const env = {
  PATH: process.env.PATH,
  HOME: '/nonexistent',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Ada', GIT_AUTHOR_EMAIL: 'ada@example.com',
  GIT_COMMITTER_NAME: 'Ada', GIT_COMMITTER_EMAIL: 'ada@example.com',
};

export function makeFolder(t) {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'git-pane-')));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}

export function makeRepository(t) {
  const folder = makeFolder(t);
  const git = (...args) => execFileSync('/usr/bin/git', args, { cwd: folder, env, encoding: 'utf8', stdio: 'pipe' });
  git('init', '-q', '-b', 'main');
  return { folder, git, write: (name, text) => writeFileSync(join(folder, name), text) };
}

export function startHelper(t, folder) {
  const helper = spawn(HELPER, { env, detached: true, stdio: ['pipe', 'pipe', 'inherit'] });
  t.after(() => helper.kill());
  const messages = [];
  const waiting = [];
  createInterface({ input: helper.stdout }).on('line', (line) => {
    messages.push(JSON.parse(line));
    waiting.splice(0).forEach((wake) => wake());
  });
  const send = (...asked) => helper.stdin.write(asked.map((message) => `${JSON.stringify({ folder, ...message })}\n`).join(''));

  async function next(kind, isWanted = () => true) {
    for (;;) {
      const index = messages.findIndex((message) => message.kind === kind && isWanted(message));
      if (index >= 0) return messages.splice(index, 1)[0];
      await new Promise((resolve) => { waiting.push(resolve); });
    }
  }
  return {
    send,
    // As a closed terminal does: to all that it runs.
    end: () => process.kill(-helper.pid, 'SIGHUP'),
    next,
    unread: messages,
    look(chosen = null) {
      send({ do: 'look', chosen, forget: ['status', 'diff', 'problem'] });
      return next('status');
    },
    async diff(id, side) {
      send({ do: 'look', chosen: { id, side }, forget: ['diff'] });
      return next('diff', (diff) => diff.id === id && diff.side === side);
    },
  };
}
