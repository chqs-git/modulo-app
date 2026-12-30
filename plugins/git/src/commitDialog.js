import { describeChange, visibleName } from './files.js';
import { make } from './make.js';

const MAX_LISTED = 200;

const step = (className, title, ...content) => make('section', { className: `git-step ${className}` },
  make('h3', { className: 'git-heading', textContent: title }), ...content);

function stagedRow(file) {
  return make('li', { className: 'git-staged' },
    make('span', { className: 'git-name', textContent: visibleName(file.name) }),
    make('span', { className: 'git-change', textContent: describeChange(file) }));
}

export function createCommitDialog(dialogs, { draft, write, stageAll, commit }) {
  let status = null;
  let shown = null;
  let isCommitting = false;

  const last = make('p', { className: 'git-last' });
  const staged = make('ul', { className: 'git-list git-staged-list', ariaLabel: 'Staged files' });
  const nothing = make('p', { className: 'git-hint' });
  const all = make('button', { className: 'git-button', type: 'button', textContent: 'Stage all', onclick: stageAll });
  const message = make('textarea', {
    className: 'git-message',
    rows: 4,
    value: draft,
    placeholder: 'Message',
    ariaLabel: 'Commit message',
    oninput() {
      write(message.value);
      draw();
    },
    onkeydown(event) {
      if (event.key === 'Enter' && event.metaKey) form.requestSubmit();
    },
  });
  const error = make('p', { className: 'git-error', role: 'alert' });
  const submit = make('button', { className: 'git-button' });
  const form = make('form', {
    className: 'git-commit',
    onsubmit(event) {
      event.preventDefault();
      if (submit.disabled) return;
      commit(message.value);
    },
  },
  step('git-step-now', 'Current commit', last),
  step('git-step-new', 'New commit', staged, nothing, all, message),
  error,
  make('div', { className: 'git-actions' },
    make('button', { className: 'git-button', type: 'button', textContent: 'Cancel', onclick: () => close() }), submit));

  function draw() {
    message.readOnly = isCommitting;
    submit.disabled = isCommitting || !message.value.trim();
    if (!status) return;
    const { head, branch, files, counts } = status;
    const count = counts.staged ?? 0;
    last.textContent = head ? `${branch}  ${head.hash}  ${head.subject}` : `${branch}  No commits yet`;
    const listed = files.filter(({ side }) => side === 'staged').slice(0, MAX_LISTED);
    staged.replaceChildren(...listed.map(stagedRow));
    nothing.textContent = count ? `${count - listed.length} more` : 'Nothing is staged.';
    nothing.hidden = count > 0 && count === listed.length;
    all.hidden = !(counts.unstaged || counts.untracked);
    const amount = count === 1 ? '1 file' : `${count} files`;
    submit.textContent = isCommitting ? 'Committing…' : `Commit ${amount}`;
  }

  const close = () => shown?.close();

  return {
    isOpen: () => shown !== null,
    close,
    open() {
      error.textContent = '';
      draw();
      shown = dialogs.open({ title: 'Commit', element: form, onClose: () => { shown = null; } });
      message.focus();
    },
    showStatus(next) {
      status = next;
      draw();
    },
    setDraft(text) {
      message.value = text;
      draw();
    },
    showError(text) {
      error.textContent = text;
    },
    setCommitting(value) {
      isCommitting = value;
      draw();
    },
    finish(committed) {
      if (message.value === committed) {
        message.value = '';
        write('');
      }
      close();
      draw();
    },
  };
}
