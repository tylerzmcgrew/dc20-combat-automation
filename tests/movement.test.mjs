import { test } from "node:test";
import assert from "node:assert/strict";
import { moveBudget } from "../scripts/rules/index.mjs";

test("a move inside your Move Points costs no AP", () => {
  assert.deepEqual(moveBudget({ cost: 3, movePoints: 5, speed: 5, ap: 2 }), { state: "ok", ap: 0, left: 2 });
  assert.equal(moveBudget({ cost: 5, movePoints: 5, speed: 5, ap: 0 }).state, "ok");
});

test("going further spends 1 AP per Speed, like dc20rpg", () => {
  assert.deepEqual(moveBudget({ cost: 7, movePoints: 5, speed: 5, ap: 2 }), { state: "ap", ap: 1, left: 3 });
  assert.deepEqual(moveBudget({ cost: 16, movePoints: 1, speed: 5, ap: 3 }), { state: "ap", ap: 3, left: 0 });
});

test("a move you can't pay for is over", () => {
  assert.equal(moveBudget({ cost: 7, movePoints: 5, speed: 5, ap: 0 }).state, "over");
  assert.equal(moveBudget({ cost: 7, movePoints: 5, speed: 5, ap: 3, extraAP: false }).state, "over");
  assert.equal(moveBudget({ cost: 7, movePoints: 5, speed: 0, ap: 3 }).state, "over");
});

test("moves the system doesn't charge are free", () => {
  assert.equal(moveBudget({ cost: 40, movePoints: 0, speed: 5, ap: 0, charged: false }).state, "free");
});
