export const { invoke, Channel } = window.__TAURI__.core;
export const { homeDir } = window.__TAURI__.path;

// Only what happens to this page, not to the web panes above it.
export const listen = (name, act) => window.__TAURI__.event.listen(name, act, { target: { kind: 'WebviewWindow', label: 'main' } });

export const herdr = (method, params = {}) => invoke('herdr_call', { method, params });
