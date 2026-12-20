import { test } from "node:test";
import assert from "node:assert/strict";
import { rollAgainstDC, checkVsSave, degreeStatements, valueForResult, autoFailsSave, conditionsToApply,
  roundsDurationEnd, durationEnded, describeEnding } from "../scripts/rules/index.mjs";

test("Save succeeds on equal, degrees by full 5s", () => {
  assert.deepEqual(rollAgainstDC(14, 14), { success: true, margin: 0, degree: 0, crit: false, critFail: false });
  assert.equal(rollAgainstDC(24, 14).degree, 2);
  const f = rollAgainstDC(8, 14);
  assert.deepEqual([f.success, f.degree], [false, 1]);
  assert.equal(rollAgainstDC(30, 10, { autoFail: true }).success, false);
});

test("Check vs Save: the effect needs Check > Save (ties go to the Save)", () => {
  assert.equal(checkVsSave(15, 15).effectLands, false);
  assert.deepEqual(checkVsSave(21, 15), { effectLands: true, margin: 6, failDegree: 1 });
});

test("rulebook: Failure (each 5) +1 damage; Success (5)/(10) thresholds", () => {
  assert.deepEqual(degreeStatements(2), { each5: 2, thresholds: [5, 10] });
  assert.equal(valueForResult({ value: 4, each5Value: 1 }, { success: true, degree: 2 }), 6);
  assert.equal(valueForResult({ value: 4, failValue: 2 }, { success: false, degree: 0 }), 2);
});

test("Paralyzed / Unconscious / Petrified fail Physical Saves, not vs Poison", () => {
  assert.equal(autoFailsSave("agi", ["paralyzed"]), true);
  assert.equal(autoFailsSave("phy", ["unconscious"], { againstPoisonOrDisease: true }), false);
  assert.equal(autoFailsSave("men", ["paralyzed"]), false);
});

test("conditions land on a failed Save only", () => {
  const statuses = [{ id: "slowed" }, { id: "prone" }];
  assert.deepEqual(conditionsToApply({ statuses, result: "success" }).apply, []);
  assert.deepEqual(conditionsToApply({ statuses, result: "fail" }).apply, [{ id: "slowed", stacks: 1 }, { id: "prone", stacks: 1 }]);
  assert.deepEqual(conditionsToApply({ statuses, result: "miss" }).skipped[0], { id: "slowed", reason: "missed" });
});

test("Failure (5) conditions, immunity, Petrified, unique and stacking", () => {
  const r = conditionsToApply({
    statuses: [{ id: "stunned", failBy: 5 }, { id: "frightened" }, { id: "prone" }, { id: "bleeding", stacks: 2 }],
    result: "fail", failDegree: 0, statusResistances: { frightened: { immunity: true } }, current: { prone: 1, bleeding: 1 }
  });
  assert.deepEqual(r.apply, [{ id: "bleeding", stacks: 2 }]);
  assert.deepEqual(r.skipped.map(s => s.reason), ["needs failure by 5", "immune", "already has it"]);
  assert.deepEqual(conditionsToApply({ statuses: [{ id: "dazed" }], result: "fail", current: { petrified: 1 } }).skipped[0].reason, "petrified");
  assert.deepEqual(conditionsToApply({ statuses: [{ id: "exhaustion", stacks: 3 }], result: "fail", current: { exhaustion: 5 } }).apply, [{ id: "exhaustion", stacks: 1 }]);
});

test("rulebook: 1 Round lasts to the start of the same creature's next turn", () => {
  const end = roundsDurationEnd({ round: 2, turnOf: "A" }, 1);
  assert.deepEqual(end, { round: 3, at: "turnStart", of: "A" });
  assert.equal(durationEnded(end, { round: 3, combatantId: "B", phase: "turnStart" }), false);
  assert.equal(durationEnded(end, { round: 3, combatantId: "A", phase: "turnStart" }), true);
  assert.equal(durationEnded(end, { round: 4, combatantId: "B", phase: "turnStart" }), true);
});

test("describe how a status ends", () => {
  assert.equal(describeEnding({ repeatedSave: true, forOneMinute: true }), "1 minute (5 Rounds), or a Repeated Save at the end of each of its turns");
  assert.equal(describeEnding({}), "until removed");
});
