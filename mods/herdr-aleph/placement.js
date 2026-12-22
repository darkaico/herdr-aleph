// Where Aleph shows: pure edits of a layout tree (layouts/<name>.json). Every
// function returns a new tree and never changes the one it was given, so the
// "Show in…" menu can add or remove Aleph without anyone writing JSON.

export const MOD = "herdr-aleph";

export const SPOTS = [
  { id: "left", label: "Left sidebar" },
  { id: "right", label: "Right sidebar" },
  { id: "status", label: "Status bar" },
  { id: "tabs", label: "Tab bar" },
  { id: "float", label: "Floating drawer" },
];

// Sizes at zoom 1.
export const SIZES = { left: 300, right: 260, status: 360, tabs: 340, floatPeek: 64 };

const blockIdOf = (spot) => `aleph-${spot}`;
const wrapIdOf = (spot) => `aleph-wrap-${spot}`;
const WRAPS = new Set(["status", "tabs"].map(wrapIdOf));

// The right sidebar is a column shared by every panel on that side (other mods
// use the same id), so Aleph joins it rather than owning it.
const RIGHT_SIDEBAR = "sidebar-right";

const copy = (v) => JSON.parse(JSON.stringify(v));
const modOf = (n) => (n?.content && typeof n.content === "object" ? n.content.mod : undefined);
const isAleph = (n) => modOf(n) === MOD && n.content?.props?.view === undefined;
const spotOf = (n) => n?.content?.props?.spot ?? null;
const hasTabs = (n) => Boolean(n?.content?.tab) || (n?.children ?? []).some(hasTabs);

function* walk(node, parent = null) {
  if (!node || typeof node !== "object") return;
  yield { node, parent };
  for (const child of node.children ?? []) yield* walk(child, node);
}

export function find(root, test) {
  for (const hit of walk(root)) if (test(hit.node)) return hit;
  return null;
}

const parentOf = (root, node) => find(root, (n) => (n.children ?? []).includes(node))?.node ?? null;

/** The spots Aleph is in now, as a Set of spot ids. */
export function spotsIn(root) {
  const out = new Set();
  for (const { node } of walk(root)) if (isAleph(node) && spotOf(node)) out.add(spotOf(node));
  for (const f of root?.floating ?? []) if (isAleph(f)) out.add("float");
  return out;
}

const block = (spot, size) => ({ id: blockIdOf(spot), type: "block", size, content: { mod: MOD, props: { spot } } });

function leftSidebar(root) {
  const named = find(root, (n) => n.id === "sidebar" && n.type === "column");
  if (named) return named.node;
  const first = root?.type === "row" ? root.children?.[0] : null;
  return first?.type === "column" && !hasTabs(first) ? first : null;
}

function rightEdge(root) {
  return root?.type === "row" ? root.children?.[root.children.length - 1] ?? null : null;
}

const tabBar = (n) => n.type === "block" && !isAleph(n) && (modOf(n) === "tabs" || n.id === "tabs");
const statusBar = (n) => n.type === "block" && !isAleph(n) && (modOf(n) === "workspace-status" || n.id === "status");

/** Whether Aleph can go at `spot` in this layout. */
export function canPlace(root, spot) {
  if (!root || typeof root !== "object") return false;
  switch (spot) {
    case "left":
      return Boolean(leftSidebar(root)) || root.type === "row";
    case "right":
      return root.type === "row";
    case "status":
      return Boolean(find(root, statusBar));
    case "tabs":
      return Boolean(find(root, tabBar));
    case "float":
      return true;
    default:
      return false;
  }
}

function addLeft(root) {
  const col = leftSidebar(root);
  if (col) {
    // Above the footer, if the sidebar has one (Herdr keeps Settings at the bottom).
    const footer = col.children.findIndex((c) => c.id === "sidebar-footer" || c.content?.props?.footer);
    col.children.splice(footer >= 0 ? footer : col.children.length, 0, block("left", { px: SIZES.left }));
  } else {
    root.children.unshift(block("left", { px: SIZES.right }));
  }
  return root;
}

function addRight(root) {
  const edge = rightEdge(root);
  if (edge?.type === "column" && !hasTabs(edge)) {
    // A sidebar is already there: join it, sharing its height.
    edge.children.push(block("right", { weight: 1 }));
    return root;
  }
  if (edge?.type === "block" && !edge.content?.tab) {
    // A lone panel on the right edge: make a sidebar holding it and Aleph, at its width.
    const { size, min, max, ...rest } = edge;
    root.children[root.children.length - 1] = {
      id: RIGHT_SIDEBAR,
      type: "column",
      ...(size && { size }),
      ...(min !== undefined && { min }),
      ...(max !== undefined && { max }),
      divider: { width: 1, color: "border" },
      children: [{ ...rest, size: { weight: 1 } }, block("right", { weight: 1 })],
    };
    return root;
  }
  root.children.push({
    id: RIGHT_SIDEBAR,
    type: "column",
    size: { px: SIZES.right },
    min: 44,
    max: 520,
    divider: { width: 1, color: "border" },
    children: [block("right", { weight: 1 })],
  });
  return root;
}

// Next to a bar (status, tabs): wrap the bar in a row and put Aleph at its end.
function addBeside(root, spot, test) {
  const hit = find(root, test);
  if (!hit?.parent) return null;
  const { node, parent } = hit;
  const { size, min, max, hidden, ...rest } = node;
  parent.children[parent.children.indexOf(node)] = {
    id: wrapIdOf(spot),
    type: "row",
    ...(size && { size }),
    ...(min !== undefined && { min }),
    ...(max !== undefined && { max }),
    ...(hidden && { hidden }),
    resizable: false,
    children: [{ ...rest, size: { weight: 1 } }, block(spot, { px: SIZES[spot] })],
  };
  return root;
}

function addFloat(root) {
  root.floating = [
    ...(root.floating ?? []),
    { id: blockIdOf("float"), content: { mod: MOD, props: { spot: "float" } }, edge: "right", align: "end", peek: SIZES.floatPeek },
  ];
  return root;
}

/** The layout with Aleph at `spot`; unchanged if already there, null if it can't go there. */
export function addSpot(layout, spot) {
  if (!canPlace(layout, spot)) return null;
  if (spotsIn(layout).has(spot)) return layout;
  const root = copy(layout);
  switch (spot) {
    case "left":
      return addLeft(root);
    case "right":
      return addRight(root);
    case "status":
      return addBeside(root, "status", statusBar);
    case "tabs":
      return addBeside(root, "tabs", tabBar);
    case "float":
      return addFloat(root);
  }
  return null;
}

/** The layout without Aleph at `spot`, with anything made for it taken apart again. */
export function removeSpot(layout, spot) {
  if (!layout || typeof layout !== "object") return null;
  const root = copy(layout);
  if (spot === "float") {
    root.floating = (root.floating ?? []).filter((f) => !isAleph(f));
    if (!root.floating.length) delete root.floating;
    return root;
  }
  const doomed = [];
  for (const { node, parent } of walk(root)) if (parent && isAleph(node) && spotOf(node) === spot) doomed.push({ node, parent });
  for (const { node, parent } of doomed) {
    parent.children.splice(parent.children.indexOf(node), 1);
    unwrap(root, parent);
    dropEmptySidebar(root, parent);
  }
  return root;
}

// A row Aleph wrapped around a bar, now holding only the bar: put the bar back as it was.
function unwrap(root, wrapper) {
  if (!WRAPS.has(wrapper.id) || wrapper.children.length !== 1) return;
  const host = parentOf(root, wrapper);
  if (!host) return;
  const { size: _size, ...bar } = wrapper.children[0];
  for (const key of ["size", "min", "max", "hidden"]) if (wrapper[key] !== undefined) bar[key] = wrapper[key];
  host.children[host.children.indexOf(wrapper)] = bar;
}

// The right sidebar goes when its last panel goes.
function dropEmptySidebar(root, column) {
  if (column.id !== RIGHT_SIDEBAR || column.children.length) return;
  const host = parentOf(root, column);
  if (host) host.children.splice(host.children.indexOf(column), 1);
}

/** Adds Aleph at `spot` or removes it, whichever it isn't. */
export function toggleSpot(layout, spot) {
  return spotsIn(layout).has(spot) ? removeSpot(layout, spot) : addSpot(layout, spot);
}

/** A free name for a personal copy of one of Herdr's own (read-only) layouts. */
export function copyName(name, taken = []) {
  const have = new Set(taken);
  let candidate = `${name}-aleph`;
  for (let i = 2; have.has(candidate); i++) candidate = `${name}-aleph-${i}`;
  return candidate;
}
