let usual = null;

// Read from the token file, so it stays the only list of tokens.
export function usualTokens() {
  if (usual) return usual;
  const rules = [...document.styleSheets].flatMap(({ cssRules }) => [...cssRules]);
  const { style } = rules.find(({ selectorText }) => selectorText?.startsWith(':root'));
  const names = [...style].filter((name) => name.startsWith('--'));
  usual = Object.fromEntries(names.map((name) => [name.slice(2), style.getPropertyValue(name).trim()]));
  return usual;
}

export const isFont = (value) => CSS.supports('font', value);

// For pages in frames, which the tokens do not reach.
export function currentLook() {
  const style = getComputedStyle(document.documentElement);
  const names = Object.keys(usualTokens()).map((name) => `--${name}`);
  return { tokens: Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)])), scheme: style.colorScheme };
}

export const currentTheme = () => document.documentElement.dataset.theme;

export function applyLook({ theme, tokens }) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  for (const name of Object.keys(usualTokens())) root.style.removeProperty(`--${name}`);
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--${name}`, value);
}
