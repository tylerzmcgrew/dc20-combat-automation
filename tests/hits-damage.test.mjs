import { test } from "node:test";
import assert from "node:assert/strict";
import { attackOutcome, isHeavyOrBetter, damageTaken, totalDamageTaken, applyDamageToHealth, healthStatus } from "../scripts/rules/index.mjs";

test("hit when the Check equals the Defense, miss below", () => {
  assert.equal(attackOutcome({ total: 15, defense: 15 }).hit, true);
  assert.equal(attackOutcome({ total: 14, defense: 15 }).hit, false);
  assert.equal(attackOutcome({ total: 14, defense: 15 }).bonusDamage, 0);
});

test("Heavy at 5 over, Brutal at 10, +1 per 5 beyond", () => {
  const heavy = attackOutcome({ total: 15, defense: 10 });
  assert.deepEqual([heavy.degree, heavy.bonusDamage, heavy.label], ["heavy", 1, "Heavy Hit"]);
  const brutal = attackOutcome({ total: 20, defense: 10 });
  assert.deepEqual([brutal.degree, brutal.bonusDamage, brutal.label], ["brutal", 2, "Brutal Hit"]);
  const beyond = attackOutcome({ total: 26, defense: 10 });
  assert.deepEqual([beyond.degree, beyond.bonusDamage, beyond.label, beyond.beyondBrutal], ["brutal", 3, "Brutal Hit(+)", true]);
  assert.ok(isHeavyOrBetter(brutal));
  assert.ok(!isHeavyOrBetter(attackOutcome({ total: 12, defense: 10 })));
});

test("Critical Hit always hits, +2 damage, bypasses DR", () => {
  const low = attackOutcome({ total: 8, defense: 15, natural20: true });
  assert.deepEqual([low.hit, low.bonusDamage, low.bypassesDR, low.label], [true, 2, true, "Critical Hit"]);
  const heavy = attackOutcome({ total: 21, defense: 15, natural20: true });
  assert.deepEqual([heavy.bonusDamage, heavy.label], [3, "Critical Heavy"]);
  // Rulebook example: a Brutal Hit crit gets +2 and +2 (base 1 -> 5 is "1 + 2" for brutal, plus 2 crit).
  assert.equal(attackOutcome({ total: 25, defense: 15, natural20: true }).bonusDamage, 4);
});

test("natural 1 is a Critical Miss; no crit when prevented", () => {
  const m = attackOutcome({ total: 30, defense: 10, natural1: true });
  assert.deepEqual([m.hit, m.critMiss, m.label], [false, true, "Critical Miss"]);
  assert.equal(attackOutcome({ total: 8, defense: 15, natural20: true, canCrit: false }).hit, false);
});

test("skip Heavy / Brutal options", () => {
  assert.equal(attackOutcome({ total: 30, defense: 10, skipHeavy: true }).bonusDamage, 0);
  assert.equal(attackOutcome({ total: 30, defense: 10, skipBrutal: true }).bonusDamage, 1);
});

const dr = (types = {}, extra = {}) => ({ pdr: { active: false }, edr: { active: false }, mdr: { active: false }, damageTypes: types, ...extra });

test("rulebook: Cold Resistance (1) then Cold Vulnerability (Double): 4 -> 3 -> 6", () => {
  assert.equal(damageTaken(4, "cold", dr({ cold: { resist: 1, vulnerability: true } })).value, 6);
});

test("rulebook: Fire Vulnerability (1) then EDR: 5 -> 6 -> 3", () => {
  const r = damageTaken(5, "fire", dr({ fire: { vulnerable: 1 } }, { edr: { active: true } }), { isAttack: true });
  assert.equal(r.value, 3);
});

test("rulebook: Fire Resistance (Half) on 7 is 4; halving always takes at least 1", () => {
  assert.equal(damageTaken(7, "fire", dr({ fire: { resistance: true } })).value, 4);
  assert.equal(damageTaken(1, "fire", dr({ fire: { resistance: true } })).value, 0);
});

test("rulebook: Poison Vulnerability (2) on 3 is 5; Double on 5 is 10", () => {
  assert.equal(damageTaken(3, "poison", dr({ poison: { vulnerable: 2 } })).value, 5);
  assert.equal(damageTaken(5, "slashing", dr({ slashing: { vulnerability: true } })).value, 10);
});

test("Half and Double cancel; immunity is 0; True damage is never changed", () => {
  assert.equal(damageTaken(5, "cold", dr({ cold: { resistance: true, vulnerability: true } })).value, 5);
  const imm = damageTaken(9, "psychic", dr({ psychic: { immune: true, vulnerable: 3 } }));
  assert.deepEqual([imm.value, imm.immune], [0, true]);
  assert.equal(damageTaken(5, "true", dr({}, { pdr: { active: true } }), { isAttack: true }).value, 5);
});

test("DR only against normal Hits of Attacks", () => {
  const r = dr({}, { pdr: { active: true } });
  assert.equal(damageTaken(6, "slashing", r, { isAttack: true }).value, 3);
  assert.equal(damageTaken(6, "slashing", r, { isAttack: true, bypassesDR: true }).value, 6);
  assert.equal(damageTaken(6, "slashing", r, { isAttack: false }).value, 6, "not from a Save effect");
  assert.equal(damageTaken(6, "fire", r, { isAttack: true }).value, 6, "PDR doesn't cover fire");
  assert.equal(damageTaken(6, "slashing", r, { isAttack: true, ignoreDR: ["pdr"] }).value, 6);
});

test("DR and Resistance (Half) don't stack", () => {
  const r = dr({ piercing: { resistance: true } }, { pdr: { active: true } });
  assert.equal(damageTaken(8, "piercing", r, { isAttack: true }).value, 4);
});

test("rulebook: each damage type modified on its own (PDR vs 3 Piercing + 3 Slashing)", () => {
  const r = dr({}, { pdr: { active: true } });
  const out = totalDamageTaken([{ amount: 3, type: "piercing" }, { amount: 3, type: "slashing" }], r, { isAttack: true });
  assert.equal(out.total, 4);
});

test("ignore Resistance / Immunity flags", () => {
  assert.equal(damageTaken(8, "fire", dr({ fire: { resistance: true, resist: 2 } }), { ignoreResistance: ["fire"] }).value, 8);
  assert.equal(damageTaken(8, "fire", dr({ fire: { immune: true } }), { ignoreImmune: new Set(["fire"]) }).value, 8);
});

test("temporary HP goes first", () => {
  assert.deepEqual(applyDamageToHealth({ value: 13, current: 10, temp: 3, max: 10 }, 5), { value: 8, current: 8, temp: 0, lost: 5 });
  assert.deepEqual(applyDamageToHealth({ value: 13, current: 10, temp: 3, max: 10 }, 2), { value: 11, current: 10, temp: 1, lost: 2 });
});

test("health thresholds", () => {
  assert.deepEqual(healthStatus(5, 10), { bloodied: true, wellBloodied: false, deathsDoor: false, dead: false });
  assert.deepEqual(healthStatus(-2, 10, { deathsDoor: true, deathThreshold: -4 }), { bloodied: true, wellBloodied: true, deathsDoor: true, dead: false });
  assert.equal(healthStatus(0, 10).dead, true);
});
