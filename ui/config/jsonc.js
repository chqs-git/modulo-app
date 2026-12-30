const STRING = '"(?:\\\\.|[^"\\\\\\n])*"';
const COMMENTS = new RegExp(`${STRING}|//[^\\n]*|/\\*[\\s\\S]*?\\*/`, 'g');
const LAST_COMMAS = new RegExp(`${STRING}|,(?=\\s*[}\\]])`, 'g');
const TOKENS = new RegExp(`${STRING}|[{}[\\]:,]|[^\\s{}[\\]:,"]+`, 'g');

// Blanks, not nothing, so every place in the result is the same place in the file.
const blank = (part) => (part.startsWith('"') ? part : part.replace(/[^\n]/g, ' '));

// JSON with comments, and with a comma after the last item, which commenting lines in and out leaves behind.
export const toJson = (text) => text.replace(COMMENTS, blank).replace(LAST_COMMAS, blank);

function valueOf(tokens, name) {
  let depth = 0;
  let found = null;
  let isInside = false;
  tokens.forEach(({ 0: token, index }, at) => {
    if ('}]'.includes(token)) depth -= 1;
    if (depth === 1 && tokens[at - 1]?.[0] === ':' && tokens[at - 2][0] === JSON.stringify(name)) {
      found = { start: index };
      isInside = true;
    }
    if ('{['.includes(token)) depth += 1;
    if (isInside && depth === 1) {
      found.end = index + token.length;
      isInside = false;
    }
  });
  return found;
}

// The same for one value of an object inside it.
export function setInside(text, outer, name, value) {
  const found = valueOf([...toJson(text).matchAll(TOKENS)], outer);
  if (!found) return setValue(text, outer, { [name]: value });
  return text.slice(0, found.start) + setValue(text.slice(found.start, found.end), name, value) + text.slice(found.end);
}

// Changes one value of the outer object and leaves the rest of the text as it is. The text must be readable.
export function setValue(text, name, value) {
  const json = toJson(text);
  const found = valueOf([...json.matchAll(TOKENS)], name);
  if (found) return text.slice(0, found.start) + JSON.stringify(value) + text.slice(found.end);
  const inside = json.indexOf('{') + 1;
  return `${text.slice(0, inside)}\n  ${JSON.stringify(name)}: ${JSON.stringify(value)},${text.slice(inside)}`;
}
