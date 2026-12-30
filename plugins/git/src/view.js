import { parseDiff } from './diffLines.js';
import { createFileList } from './fileList.js';
import { make } from './make.js';

const PROBLEMS = {
  'no-folder': 'This space has no folder on this machine.',
  missing: 'This folder does not exist any more.',
  'not-repository': 'This folder is not in a git repository.',
  error: 'Git could not read this repository.',
  stopped: 'The helper of this panel has stopped.',
};

const skeleton = () => make('div', { className: 'git-skeleton', role: 'status', ariaLabel: 'Loading' },
  ...Array.from({ length: 8 }, () => make('div', { className: 'git-bone' })));

export function createView(element, on) {
  const branch = make('span', { className: 'git-branch' });
  const commit = make('button', { className: 'git-button', type: 'button', textContent: 'Commit…', onclick: on.commit });
  const problem = make('p', { className: 'git-problem', role: 'status' });
  const retry = make('button', { className: 'git-button', type: 'button', textContent: 'Try again', onclick: on.retry });
  const files = createFileList(on);
  const error = make('p', { className: 'git-error', role: 'alert' });
  const diff = make('div', { className: 'git-diff', role: 'region', ariaLabel: 'Diff', tabIndex: 0, hidden: true });
  const problemBox = make('div', { className: 'git-problem-box', hidden: true }, problem, retry);
  const repository = make('div', { className: 'git-repository', hidden: true },
    make('div', { className: 'git-bar' }, branch, commit), files.element, error, diff);
  const loading = skeleton();
  element.append(make('div', { className: 'git-panel' }, loading, problemBox, repository));

  let shownChoice = null;

  function showBox(box) {
    loading.hidden = true;
    problemBox.hidden = box !== problemBox;
    repository.hidden = box !== repository;
  }

  return {
    showStatus(status, chosen) {
      showBox(repository);
      branch.textContent = status.branch;
      branch.title = status.root;
      files.show(status, chosen);
    },
    showChoice(chosen) {
      files.mark(chosen);
      diff.hidden = !chosen;
      // The diff of the file before stays until the next one is there.
      diff.ariaBusy = 'true';
    },
    showDiff({ id, side, text, isCut }) {
      const { scrollTop, scrollLeft } = diff;
      const isSame = shownChoice?.id === id && shownChoice.side === side;
      const lines = parseDiff(text).map(({ kind, text: line }) =>
        make('div', { className: `git-line git-line-${kind}`, textContent: line || ' ' }));
      if (isCut) lines.push(make('div', { className: 'git-line git-line-note', textContent: 'Too long to show in full.' }));
      diff.replaceChildren(...lines);
      diff.ariaBusy = 'false';
      diff.hidden = false;
      diff.scrollTop = isSame ? scrollTop : 0;
      diff.scrollLeft = isSame ? scrollLeft : 0;
      shownChoice = { id, side };
    },
    showProblem({ problem: name, error: details }) {
      showBox(problemBox);
      problem.textContent = [PROBLEMS[name], name === 'not-repository' ? '' : details].filter(Boolean).join('\n');
      retry.hidden = name !== 'stopped';
    },
    showError(text) {
      error.textContent = text;
    },
  };
}
