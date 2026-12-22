import { test } from "node:test";
import assert from "node:assert/strict";
import { partOfDay, greeting } from "../mods/herdr-aleph/greeting.js";

const at = (h) => new Date(2026, 0, 1, h, 0);

test("the part of the day follows the hour", () => {
  assert.equal(partOfDay(at(3)), "night");
  assert.equal(partOfDay(at(9)), "morning");
  assert.equal(partOfDay(at(14)), "afternoon");
  assert.equal(partOfDay(at(20)), "evening");
});

test("greets by the part of the day", () => {
  assert.equal(greeting(at(9)), "Good morning.");
  assert.equal(greeting(at(20), "Sam"), "Good evening, Sam.");
  assert.equal(greeting(at(2)), "Working late?");
});

test("the clock is hours and minutes", async () => {
  const { clock } = await import("../mods/herdr-aleph/greeting.js");
  assert.equal(clock(new Date(2026, 0, 1, 9, 5, 42)), "09:05");
});
