class FakeElement {
  constructor(tag) {
    Object.assign(this, { tag, children: [], value: '', scrollTop: 0, scrollLeft: 0, isConnected: true, text: '' });
  }
  set textContent(text) { this.children = []; this.text = text; }
  get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  contains(other) { return this === other || this.children.some((child) => child.contains(other)); }
  focus() { document.activeElement = this; }
  requestSubmit() { this.onsubmit({ preventDefault() {} }); }
  all() { return this.children.flatMap((child) => [child, ...child.all()]); }
}

export function installPage() {
  const page = new EventTarget();
  globalThis.addEventListener = page.addEventListener.bind(page);
  globalThis.release = () => page.dispatchEvent(new Event('pointerup'));
  const stored = new Map();
  globalThis.sessionStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  globalThis.document = { activeElement: null, createElement: (tag) => new FakeElement(tag) };
  return document.createElement('div');
}
