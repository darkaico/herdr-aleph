import { test } from "node:test";
import assert from "node:assert/strict";
import { SPOTS, spotsIn, canPlace, addSpot, removeSpot, toggleSpot, copyName, find } from "../mods/herdr-aleph/placement.js";
import { mainLayout } from "./fixtures-layout.mjs";

test("every spot fits in the main layout", () => {
  for (const s of SPOTS) assert.ok(canPlace(mainLayout(), s.id), s.id);
});

test("adding then removing any spot gives back the same layout", () => {
  for (const s of SPOTS) {
    const added = addSpot(mainLayout(), s.id);
    assert.deepEqual([...spotsIn(added)], [s.id]);
    assert.deepEqual(removeSpot(added, s.id), mainLayout(), s.id);
  }
});

test("the input layout is never changed", () => {
  const tree = mainLayout();
  addSpot(tree, "status");
  assert.deepEqual(tree, mainLayout());
});

test("left goes above the sidebar footer", () => {
  const ids = find(addSpot(mainLayout(), "left"), (n) => n.id === "sidebar").node.children.map((c) => c.id);
  assert.deepEqual(ids, ["brand", "spaces", "aleph-left", "sidebar-footer"]);
});

test("right starts a sidebar-right column, and joins one that's there", () => {
  const tree = addSpot(mainLayout(), "right");
  const col = tree.children.at(-1);
  assert.equal(col.id, "sidebar-right");
  assert.deepEqual(col.children.map((c) => c.id), ["aleph-right"]);

  const shared = mainLayout();
  shared.children.push({ id: "sidebar-right", type: "column", children: [{ id: "prs", type: "block", content: { mod: "prs" } }] });
  const joined = addSpot(shared, "right");
  assert.deepEqual(joined.children.at(-1).children.map((c) => c.id), ["prs", "aleph-right"]);
  // Taking Aleph out leaves the other panel's sidebar alone.
  assert.deepEqual(removeSpot(joined, "right"), shared);
});

test("the status bar is wrapped in a row with Aleph at its end", () => {
  const wrap = find(addSpot(mainLayout(), "status"), (n) => n.id === "aleph-wrap-status").node;
  assert.deepEqual(wrap.children.map((c) => c.id), ["status", "aleph-status"]);
  assert.deepEqual(wrap.size, { px: 28 });
});

test("several spots at once, and toggling flips one", () => {
  let tree = mainLayout();
  for (const id of ["left", "tabs", "float"]) tree = toggleSpot(tree, id);
  assert.deepEqual([...spotsIn(tree)].sort(), ["float", "left", "tabs"]);
  tree = toggleSpot(tree, "tabs");
  assert.deepEqual([...spotsIn(tree)].sort(), ["float", "left"]);
});

test("a layout without bars can't take the status or tab spots", () => {
  const bare = { id: "root", type: "row", children: [{ id: "main", type: "block", content: { tab: "main" } }] };
  assert.equal(canPlace(bare, "status"), false);
  assert.equal(addSpot(bare, "tabs"), null);
});

test("copies of Herdr's layouts get a free name", () => {
  assert.equal(copyName("main", ["main"]), "main-aleph");
  assert.equal(copyName("main", ["main", "main-aleph"]), "main-aleph-2");
});
