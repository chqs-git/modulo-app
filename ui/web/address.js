const HAS_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;
const ON_A_LOCAL_SERVER = /^(localhost|\d+(\.\d+){3}|\[[\da-f:]+\])(?=[:/]|$)/i;

// A browser would read `3.14` as the address 3.0.0.14.
const IS_A_NUMBER = /^\d+(\.\d+){0,2}(?=[:/?#]|$)/;
const LOOKS_LIKE_A_SITE = /^(localhost|\[[\da-f:]+\]|[^\s/?#@]+\.[^\s/?#@.]+|[^\s/?#@:]+:\d+)(:\d+)?([/?#]\S*)?$/i;

export const isWebAddress = (url) => URL.canParse(url) && ['http:', 'https:'].includes(new URL(url).protocol);

const searchFor = (words) => `https://www.google.com/search?q=${encodeURIComponent(words)}`;

// Anything that does not look like an address is searched for.
export function readAddress(typed) {
  const text = typed.trim();
  if (!text) return null;
  if (HAS_SCHEME.test(text)) return isWebAddress(text) ? new URL(text).href : null;
  const url = `${ON_A_LOCAL_SERVER.test(text) ? 'http' : 'https'}://${text}`;
  return LOOKS_LIKE_A_SITE.test(text) && !IS_A_NUMBER.test(text) && isWebAddress(url) ? new URL(url).href : searchFor(text);
}

export const siteOf = (url) => (isWebAddress(url) ? new URL(url).host : '');
