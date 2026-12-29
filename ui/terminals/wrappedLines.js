const LINK_START = /^https?:\/\//i;
const BOX_DRAWING = /[\u2500-\u259f]/;

function continues(before, line, cols) {
  const last = before?.getCell(cols - 1)?.getChars().trim();
  const text = line.translateToString(true);
  return Boolean(last) && !LINK_START.test(text) && !BOX_DRAWING.test(last + text.slice(0, 1));
}

// herdr-core repaints a wrapped line as separate lines, so a full line counts as going on below.
export function joiningFullLines(term) {
  const getLine = (y) => {
    const buffer = term.buffer.active;
    const line = buffer.getLine(y);
    if (!line || line.isWrapped) return line;
    return {
      isWrapped: continues(buffer.getLine(y - 1), line, term.cols),
      length: line.length,
      getCell: (x, cell) => line.getCell(x, cell),
      translateToString: (trimRight) => line.translateToString(trimRight),
    };
  };
  return {
    buffer: { active: { getLine, getNullCell: () => term.buffer.active.getNullCell() } },
    registerLinkProvider: (provider) => term.registerLinkProvider(provider),
  };
}
