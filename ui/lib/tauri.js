export const { invoke, Channel } = window.__TAURI__.core;
export const { homeDir } = window.__TAURI__.path;

export const herdr = (method, params = {}) => invoke('herdr_call', { method, params });
