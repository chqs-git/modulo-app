import { createCommitDialog } from './commitDialog.js';
import { followChoice } from './files.js';
import { createView } from './view.js';

const LOOK_EVERY = 2000;
const EVERYTHING = ['status', 'diff', 'problem'];

export function openGit({ modulo, pane, stops }) {
  const { id, element, options, save } = pane;
  // Outlives the panel, which is ended when it closes.
  const draftKey = () => `git.draft:${folder}`;
  const readDraft = () => sessionStorage.getItem(draftKey()) ?? '';
  let folder = options.folder ?? null;
  let chosen = options.chosen ?? null;
  let isRunning = false;
  let isCommitting = false;

  const stage = (fileId) => act({ do: 'stage', id: fileId });
  const view = createView(element, {
    choose(file) {
      if (file.id === chosen?.id && file.side === chosen.side) return;
      choose({ id: file.id, side: file.side });
      look(['diff']);
    },
    stage,
    unstage: (fileId) => act({ do: 'unstage', id: fileId }),
    commit: () => dialog.open(),
    retry: () => run(),
  });
  const dialog = createCommitDialog(modulo.dialogs, {
    draft: readDraft(),
    write: (draft) => sessionStorage.setItem(draftKey(), draft),
    stageAll: () => stage(null),
    commit(message) {
      setCommitting(true);
      act({ do: 'commit', message });
    },
  });

  const helper = modulo.helpers.connect(id, {
    after: options.position,
    onMessage(message, position) {
      save({ position });
      receive[message.kind]?.(message);
    },
    onCaughtUp(wasRunning) {
      isRunning = wasRunning;
      run();
    },
    onExit() {
      isRunning = false;
      const error = isCommitting ? 'Git may still finish the commit. Check the current commit before you try again.' : '';
      setCommitting(false);
      dialog.showError(error);
      view.showProblem({ problem: 'stopped', error });
    },
  });

  const receive = {
    status(status) {
      const followed = followChoice(status.files, chosen);
      const hasMoved = followed?.id !== chosen?.id || followed?.side !== chosen?.side;
      if (hasMoved) choose(followed);
      view.showStatus(status, chosen);
      dialog.showStatus(status);
    },
    diff(diff) {
      if (diff.id === chosen?.id && diff.side === chosen.side) view.showDiff(diff);
    },
    problem: (problem) => view.showProblem(problem),
    failed({ action, error }) {
      if (action === 'commit') setCommitting(false);
      showError(`Could not ${action}: ${error}`);
    },
    committed({ message }) {
      setCommitting(false);
      dialog.finish(message);
    },
  };

  function choose(file) {
    chosen = file;
    save({ chosen });
    view.showChoice(chosen);
  }

  function setCommitting(value) {
    isCommitting = value;
    dialog.setCommitting(value);
  }

  // Under an open dialog the panel cannot be read.
  function showError(text) {
    view.showError(dialog.isOpen() ? '' : text);
    dialog.showError(text);
  }

  async function run() {
    if (!folder) {
      view.showProblem({ problem: 'no-folder', error: '' });
      return;
    }
    try {
      if (!isRunning) await helper.start();
      isRunning = true;
      await send({ do: 'look', chosen, forget: EVERYTHING });
    } catch ({ message }) {
      isRunning = false;
      view.showProblem({ problem: 'stopped', error: message });
    }
  }

  const send = (message) => helper.send({ folder, ...message });

  async function ask(message) {
    try {
      await send(message);
    } catch ({ message: reason }) {
      setCommitting(false);
      showError(reason);
    }
  }

  const look = (forget = []) => ask({ do: 'look', chosen, forget });

  function act(message) {
    showError('');
    ask(message);
    look();
  }

  const timer = setInterval(() => {
    if (folder && isRunning && !isCommitting && element.isConnected) look();
  }, LOOK_EVERY);
  const stop = () => clearInterval(timer);
  stops.add(stop);

  return {
    update(all) {
      if ((all.folder ?? null) === folder) return;
      folder = all.folder ?? null;
      choose(null);
      dialog.close();
      dialog.setDraft(readDraft());
      run();
    },
    close() {
      stop();
      stops.delete(stop);
      dialog.close();
    },
  };
}
