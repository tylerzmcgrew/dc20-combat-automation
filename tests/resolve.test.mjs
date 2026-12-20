import { test } from "node:test";
import assert from "node:assert/strict";
import { planResolution, summarizeSteps } from "../scripts/rules/index.mjs";

const ALL = { damage: "auto", healing: "auto", saves: "auto", conditions: "auto" };
const target = (o = {}) => ({ id: "t", hit: true, saves: [], saveResult: null, damage: [], healing: [], statuses: [], effects: [], ...o });
const ops = plan => plan.steps.map(s => s.key);

test("attack hit: damage and on-hit conditions right away", () => {
  const p = planResolution({ actionType: "attack", targets: [target({ damage: [{ index: 0, value: 5 }], statuses: [{ index: 0, id: "prone" }] })] }, ALL);
  assert.deepEqual(ops(p), ["applyDamage:t:0", "applyStatus:t:0"]);
});

test("attack miss: nothing, not even a Save request", () => {
  const p = planResolution({ actionType: "attack", targets: [target({ hit: false, saves: [{ key: "phy" }], damage: [{ index: 0, value: 0 }], statuses: [{ index: 0, id: "prone" }] })] }, ALL);
  assert.deepEqual(p, { steps: [], waiting: [] });
});

test("Dynamic Attack Save: damage now, Save requested, effect waits", () => {
  const t = target({ saves: [{ key: "phy", dc: 14 }], damage: [{ index: 0, value: 4 }], statuses: [{ index: 0, id: "restrained" }] });
  const p = planResolution({ actionType: "attack", targets: [t] }, ALL);
  assert.deepEqual(ops(p), ["requestSave:t:phy", "applyDamage:t:0"]);
  assert.deepEqual(p.waiting, [{ targetId: "t", for: "save" }]);

  const failed = planResolution({ actionType: "attack", targets: [{ ...t, saveResult: { success: false, degree: 0 } }] }, ALL, ["requestSave:t:phy", "applyDamage:t:0"]);
  assert.deepEqual(ops(failed), ["applyStatus:t:0"]);
  const saved = planResolution({ actionType: "attack", targets: [{ ...t, saveResult: { success: true, degree: 1 } }] }, ALL, ["requestSave:t:phy", "applyDamage:t:0"]);
  assert.deepEqual(ops(saved), []);
});

test("Save-only spell: damage waits for the Save", () => {
  const t = target({ hit: null, saves: [{ key: "agi", dc: 13 }], damage: [{ index: 0, value: 6 }] });
  const p = planResolution({ actionType: "check", targets: [t] }, ALL);
  assert.deepEqual(ops(p), ["requestSave:t:agi"]);
  assert.deepEqual(p.waiting.map(w => w.for), ["save", "save before damage"]);
  assert.deepEqual(ops(planResolution({ actionType: "check", targets: [{ ...t, saveResult: { success: true, degree: 0 } }] }, ALL, ["requestSave:t:agi"])), ["applyDamage:t:0"]);
});

test("Failure (5) statuses need the Save to fail by 5", () => {
  const t = target({ hit: null, saves: [{ key: "men" }], statuses: [{ index: 0, id: "dazed" }, { index: 1, id: "stunned", failBy: 5 }] });
  assert.deepEqual(ops(planResolution({ actionType: "check", targets: [{ ...t, saveResult: { success: false, degree: 0 } }] }, ALL)), ["applyStatus:t:0"]);
  assert.deepEqual(ops(planResolution({ actionType: "check", targets: [{ ...t, saveResult: { success: false, degree: 1 } }] }, ALL)), ["applyStatus:t:0", "applyStatus:t:1"]);
});

test("several Save requests: wait, don't guess", () => {
  const p = planResolution({ actionType: "check", targets: [target({ hit: null, saves: [{ key: "men" }, { key: "cha" }] })] }, ALL);
  assert.deepEqual(ops(p), []);
  assert.deepEqual(p.waiting, [{ targetId: "t", for: "save" }]);
});

test("healing and buffs apply with no roll; settings switch each part off; done steps skipped", () => {
  const t = target({ hit: null, healing: [{ index: 0, value: 3 }], effects: [{ index: 0 }] });
  assert.deepEqual(ops(planResolution({ actionType: "other", targets: [t] }, ALL)), ["applyHealing:t:0", "applyEffect:t:0"]);
  assert.deepEqual(ops(planResolution({ actionType: "other", targets: [t] }, { ...ALL, healing: "off" })), ["applyEffect:t:0"]);
  assert.deepEqual(ops(planResolution({ actionType: "other", targets: [t] }, ALL, ["applyHealing:t:0", "applyEffect:t:0"])), []);
});

test("summary line", () => {
  const p = planResolution({ actionType: "attack", targets: [target({ id: "a", damage: [{ index: 0, value: 2 }, { index: 1, value: 1 }] })] }, ALL);
  assert.equal(summarizeSteps(p.steps, id => id.toUpperCase()), "A: damage");
});

test("a failed Check against a DC imposes nothing", () => {
  const t = target({ hit: null, checkFailed: true, saves: [{ key: "men" }], damage: [{ index: 0, value: 3 }], statuses: [{ index: 0, id: "dazed" }] });
  assert.deepEqual(planResolution({ actionType: "check", targets: [t] }, ALL), { steps: [], waiting: [] });
});
