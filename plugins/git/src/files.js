export const SECTIONS = [
  { side: 'conflict', title: 'Conflicts', action: 'stage', actionLabel: 'Mark resolved' },
  { side: 'staged', title: 'Staged', action: 'unstage', actionLabel: 'Unstage', allLabel: 'Unstage all' },
  { side: 'unstaged', title: 'Unstaged', action: 'stage', actionLabel: 'Stage', allLabel: 'Stage all' },
  { side: 'untracked', title: 'Untracked', action: 'stage', actionLabel: 'Stage', allLabel: 'Stage all' },
];

const CHANGES = {
  M: 'modified', A: 'added', D: 'deleted', R: 'renamed', C: 'copied', T: 'type changed', U: 'in conflict', '?': 'new',
};

export const describeChange = ({ letter }) => CHANGES[letter] ?? 'changed';

// A line break in a name would look like two files.
export const visibleName = (name) =>
  name.replace(/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/g, (character) => {
    const code = character.codePointAt(0).toString(16).padStart(4, '0');
    return { '\n': '\\n', '\t': '\\t', '\r': '\\r' }[character] ?? `\\u${code}`;
  });

// Without the file that was chosen it is the first in the list, so there is always a diff to see.
// `follow_choice` in the helper does the same.
export function followChoice(files, chosen) {
  const sameFile = files.filter((file) => file.id === chosen?.id);
  const found = sameFile.find((file) => file.side === chosen.side) ?? sameFile[0]
    ?? SECTIONS.map(({ side }) => files.find((file) => file.side === side)).find(Boolean);
  return found ? { id: found.id, side: found.side } : null;
}
