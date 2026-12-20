import { test } from "node:test";
import assert from "node:assert/strict";
import { spacesBetween, meleeReach } from "../scripts/rules/index.mjs";

test("adjacent and diagonal creatures are 1 Space apart", () => {
  const a = { x: 0, y: 0, w: 1, h: 1 };
  assert.equal(spacesBetween(a, { x: 1, y: 0, w: 1, h: 1 }), 1);
  assert.equal(spacesBetween(a, { x: 1, y: 1, w: 1, h: 1 }), 1);
  assert.equal(spacesBetween(a, { x: 3, y: 1, w: 1, h: 1 }), 3);
});

test("large creatures measure from their edge", () => {
  const ogre = { x: 2, y: 2, w: 2, h: 2 };
  assert.equal(spacesBetween({ x: 4, y: 3, w: 1, h: 1 }, ogre), 1);
  assert.equal(spacesBetween({ x: 6, y: 3, w: 1, h: 1 }, ogre), 3);
  assert.equal(spacesBetween(ogre, ogre), 1);
});

test("melee reach", () => {
  assert.equal(meleeReach(), 1);
  assert.equal(meleeReach({ weaponReach: 1 }), 2);
});
