// What the mod reads from Herdr, settable per test. `calls` records what it asks Herdr to do.
export const state = {
  theme: { background: "#000", foreground: "#fff", muted: "#aaa", dim: "#777", chrome: "#111", border: "#222", hover: "#333", popover: "#111", accent: "#0af" },
  settings: { font_family: "JetBrains Mono" },
  props: null,
  placement: null,
  layout: null,
  layouts: ["main"],
  shared: {},
  calls: [],
  terminals: [],
  panes: [],
  window: { platform: "macos", visible: true },
  exec: async () => ({ code: 1, stdout: "", stderr: "not stubbed" }),
};
export const theme = () => state.theme;
export const settings = () => state.settings;
export const props = () => state.props;
export const placement = () => state.placement;
export const layout = () => state.layout;
export const layouts = () => state.layouts;
export const shared = (key) => state.shared[key];
export const setShared = (key, value) => ((state.shared[key] = value), null);
export const appHome = () => "/tmp/herdr-app";
export const home = () => "/Users/u";
export const readTextFile = async () => null;
export const writeTextFile = async () => null;
export const run = (name, args) => (state.calls.push([name, args]), null);
export const openOverlay = (spec) => (state.calls.push(["openOverlay", spec]), "overlay-1");
export const closeOverlay = (id) => (state.calls.push(["closeOverlay", id]), null);
export const terminals = () => state.terminals;
export const panes = () => state.panes;
export const window = () => state.window;
export const exec = (...args) => state.exec(...args);
export const checking = () => false;
