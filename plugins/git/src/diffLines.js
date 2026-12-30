// A diff of a conflict has a column of signs for each side, and an @ more in its hunk header.
const HUNK = /^(@{2,}) -/;
const WHOLE_FILE = /^@@ (-0,0 |-\S+ \+0,0 )/;
// The list already says all of this.
const HEADER = /^(diff --|index |--- |\+\+\+ |(new|deleted) file mode|(dis)?similarity index|(rename|copy) (from|to) )/;

export function parseDiff(text) {
  let columns = 0;
  const lines = [];
  for (const line of text.replace(/\n$/, '').split('\n')) {
    // A file that became a link has two diffs. Inside a hunk every line starts with a sign.
    if (line.startsWith('diff --')) columns = 0;
    const hunk = HUNK.exec(line);
    if (hunk) columns = hunk[1].length - 1;
    const isShown = columns ? !WHOLE_FILE.test(line) : line && !HEADER.test(line);
    if (isShown) lines.push({ kind: hunk ? 'hunk' : kindOf(line, columns), text: line });
  }
  return lines.length ? lines : [{ kind: 'note', text: 'No lines changed.' }];
}

function kindOf(line, columns) {
  if (!columns || line.startsWith('\\')) return 'note';
  const signs = line.slice(0, columns);
  if (signs.includes('+')) return 'added';
  return signs.includes('-') ? 'removed' : 'same';
}
