// A tiny stand-in for gpui-kit: every style call is recorded and chains; children are kept.
export class View {}

const attached = new WeakSet();

function checkUnused(element) {
  if (attached.has(element)) throw Error(element.kind + " was already added to a parent");
}

export function el(kind = "div") {
  const node = { kind, styles: [], kids: [] };
  function append(child) {
    if (child && typeof child === "object") {
      checkUnused(child);
      attached.add(child);
    }
    node.kids.push(child);
    return proxy;
  }
  const proxy = new Proxy(node, {
    get(target, key) {
      if (key in target) return target[key];
      checkUnused(proxy);
      if (key === "child") return append;
      if (key === "children") return (cs) => (cs.forEach(append), proxy);
      if (key === "when") return (cond, fn) => (cond ? fn(proxy) : proxy);
      return (...args) => (target.styles.push([key, ...args]), proxy);
    },
  });
  return proxy;
}

export const div = () => el("div");

// All the text inside a rendered tree, in order.
export function textOf(node) {
  if (node == null) return "";
  if (typeof node !== "object") return String(node);
  return node.kids.map(textOf).join(" ");
}
export const svg = (path) => el(`svg:${path}`);
export const image = (path) => el(`image:${path}`);
// Paths and painted backgrounds: chainable stand-ins (window.paint_path is absent in tests).
const chain = () => new Proxy({}, { get: () => () => chain() });
export const PathBuilder = { fill: chain, stroke: chain };
export const Background = { solid: chain, stop: chain, linear_gradient: chain, pattern_slash: chain, checkerboard: chain };
