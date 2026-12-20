import { test } from "node:test";
import assert from "node:assert/strict";
import { d20Faces, hitChance, rangeBand, affordability, targetsNeeded, hudTab } from "../scripts/rules/index.mjs";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const sum = a => a.reduce((s, x) => s + x, 0);

test("d20 face odds add up to 1 with and without Advantage", () => {
  for (const n of [-2, -1, 0, 1, 3]) near(sum(d20Faces(n)), 1);
  near(d20Faces(0)[19], 0.05);
  near(d20Faces(1)[19], 1 - (19 / 20) ** 2);
});

test("hit chance: straight roll, nat 1 misses, nat 20 hits", () => {
  const c = hitChance({ bonus: 0, defense: 11 });   // faces 11..20 hit
  near(c.hit, 0.5); near(c.crit, 0.05); near(c.heavy, 0.25); near(c.brutal, 0);
  near(hitChance({ bonus: 30, defense: 10 }).hit, 0.95);   // only nat 1 misses
  near(hitChance({ bonus: -30, defense: 10 }).hit, 0.05);  // only nat 20 hits
  near(hitChance({ bonus: 5, defense: 10, autoFail: true }).hit, 0);
});

test("Advantage raises and Disadvantage lowers the chance", () => {
  const base = hitChance({ bonus: 0, defense: 11 }).hit;
  assert.ok(hitChance({ bonus: 0, defense: 11, adv: 1 }).hit > base);
  assert.ok(hitChance({ bonus: 0, defense: 11, dis: 1 }).hit < base);
  near(hitChance({ bonus: 0, defense: 11, adv: 1, dis: 1 }).hit, base);
});

test("range bands", () => {
  assert.equal(rangeBand({ distance: 1, rangeType: "melee" }), "in");
  assert.equal(rangeBand({ distance: 2, rangeType: "melee" }), "out");
  assert.equal(rangeBand({ distance: 2, rangeType: "melee", melee: 2 }), "in");
  assert.equal(rangeBand({ distance: 30, rangeType: "ranged", normal: 30, max: 90 }), "in");
  assert.equal(rangeBand({ distance: 31, rangeType: "ranged", normal: 30, max: 90 }), "long");
  assert.equal(rangeBand({ distance: 91, rangeType: "ranged", normal: 30, max: 90 }), "out");
  assert.equal(rangeBand({ distance: 16, rangeType: "ranged", normal: 15 }), "out");
});

test("affordability lists what is missing", () => {
  assert.deepEqual(affordability({ ap: 1, stamina: 1 }, { ap: 3, stamina: 2 }), { ok: true, missing: [] });
  const r = affordability({ ap: 2, mana: 3 }, { ap: 1, mana: 0 });
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing.map(m => m.key), ["ap", "mana"]);
  assert.equal(affordability({ ap: 1 }, { ap: 4 }, null, { noAP: true }).ok, false);
  assert.equal(affordability({}, {}, { current: 0, max: 3 }).ok, false);
});

test("targets needed and bar tabs", () => {
  assert.equal(targetsNeeded({ actionType: "attack" }), 1);
  assert.equal(targetsNeeded({ actionType: "attack", rangeType: "area", areaCount: 1 }), 0);
  assert.equal(targetsNeeded({ actionType: "other", targetCount: 1, targetType: "creature" }), 1);
  assert.equal(targetsNeeded({ actionType: "other" }), 0);
  assert.equal(hudTab({ type: "weapon", actionType: "attack", hasCost: true, equipped: true }), "attacks");
  assert.equal(hudTab({ type: "maneuver", actionType: "other", isReaction: true }), "reactions");
  assert.equal(hudTab({ type: "basicAction", actionType: "check", hasCost: true }), "actions");
  assert.equal(hudTab({ type: "feature" }), null);
  assert.equal(hudTab({ type: "feature", actionType: "other", hasCost: true }), "features");
  assert.equal(hudTab({ type: "spell", actionType: "attack", hasCost: true }), "spells");
});

test("health tier follows DC20's Bloodied and Well-Bloodied thresholds", async () => {
  const { healthTier } = await import("../scripts/rules/index.mjs");
  assert.equal(healthTier(10, 10), "unhurt");
  assert.equal(healthTier(9, 10), "hurt");
  assert.equal(healthTier(6, 10), "hurt");
  assert.equal(healthTier(5, 10), "bloodied");   // half
  assert.equal(healthTier(6, 9), "hurt");        // ceil(9/2) = 5
  assert.equal(healthTier(5, 9), "bloodied");
  assert.equal(healthTier(3, 10), "wellBloodied"); // ceil(10/4) = 3
  assert.equal(healthTier(0, 10), "down");
  assert.equal(healthTier(-2, 10), "down");
  assert.equal(healthTier(5, 0), "unhurt");
});
