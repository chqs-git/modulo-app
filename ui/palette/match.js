// Entries that hold every typed word, those with the words earliest first.
export function findEntries(entries, typed) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return entries
    .map((entry) => {
      const text = `${entry.label} ${entry.detail ?? ''} ${entry.keywords ?? ''}`.toLowerCase();
      return { entry, at: words.map((word) => text.indexOf(word)) };
    })
    .filter(({ at }) => !at.includes(-1))
    .map(({ entry, at }) => ({ entry, distance: at.reduce((sum, index) => sum + index, 0) }))
    .sort((a, b) => a.distance - b.distance)
    .map(({ entry }) => entry);
}
