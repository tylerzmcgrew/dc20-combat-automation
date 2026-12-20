import { test } from "node:test";
import assert from "node:assert/strict";
import { maxAP, canSpendAP, payFor, regainAtTurnEnd, reactionPointsFor, parseTrigger, findReactions,
  leftMeleeRange, sustainUpkeep, sustainEndedByCondition, sustainEndedByNew } from "../scripts/rules/index.mjs";

test("AP: 4 max, Surprised -2, Incapacitated can't spend", () => {
  assert.equal(maxAP([]), 4);
  assert.equal(maxAP(["surprised"]), 2);
  assert.equal(canSpendAP(["paralyzed"]), false);
  assert.equal(canSpendAP(["prone"]), true);
});

test("paying: RP first for monsters, never more than 4 on one action", () => {
  assert.deepEqual(payFor({ cost: 2, ap: 4 }), { ok: true, ap: 2, rp: 0 });
  assert.deepEqual(payFor({ cost: 2, ap: 4, rp: 1, useRP: true }), { ok: true, ap: 1, rp: 1 });
  assert.equal(payFor({ cost: 2, ap: 1 }).ok, false);
  assert.equal(payFor({ cost: 5, ap: 9 }).ok, false);
  assert.equal(payFor({ cost: 1, ap: 4, conditions: ["unconscious"] }).ok, false);
});

test("AP and RP come back at the end of your own turn, in combat only", () => {
  assert.deepEqual(regainAtTurnEnd({ isOwnTurn: true, inCombat: true, apMax: 4, rpMax: 3 }), { ap: 4, rp: 3 });
  assert.deepEqual(regainAtTurnEnd({ isOwnTurn: false, inCombat: true, apMax: 4 }), { ap: null, rp: null });
  assert.deepEqual(regainAtTurnEnd({ isOwnTurn: true, inCombat: false, apMax: 4 }), { ap: null, rp: null });
  assert.deepEqual([reactionPointsFor("epic"), reactionPointsFor("legendary"), reactionPointsFor("")], [3, 6, 0]);
});

// Trigger sentences as written in dc20rpg 0.10.7.1's compendiums.
const T = {
  oa: "<p><strong>Trigger:</strong> A creature you can see within your Melee Range uses its movement to leave your Melee Range, draws a Weapon or Spell Focus, picks an item up off the ground, or takes the Object Action.</p><p><strong>Reaction:</strong> You can spend 1 AP</p>",
  duel: "Trigger: You see an MP Effect being cast, provided the Caster or a target is within 5 Spaces of you. Reaction: You can spend",
  parry: "Trigger: A target you can see within range (including yourself) is targeted by an Attack against its PD. Reaction: ...",
  brace: "Trigger: A target you can see within range (including yourself) is targeted by an Attack against its AD.",
  protect: "Trigger: A target you can see within range is Hit by an Attack.",
  sidestep: "Trigger: You’re targeted by an Attack.",
  absorb: "Trigger: When you take Elemental Damage.",
  mockery: "Trigger: A target within range fails a Check.",
  inertia: "You reduce the inertia of up to 2 targets within range for the duration."
};

test("parse the system's Reaction triggers", () => {
  assert.deepEqual(parseTrigger(T.oa), { kind: "leavesMelee", who: "enemy" });
  assert.deepEqual(parseTrigger(T.duel), { kind: "mpEffectCast", who: "any", range: 5 });
  assert.deepEqual(parseTrigger(T.parry), { kind: "targetedByAttack", who: "selfOrOther", defense: "pd" });
  assert.deepEqual(parseTrigger(T.brace), { kind: "targetedByAttack", who: "selfOrOther", defense: "ad" });
  assert.deepEqual(parseTrigger(T.protect), { kind: "hitByAttack", who: "other" });
  assert.deepEqual(parseTrigger(T.sidestep), { kind: "targetedByAttack", who: "self", defense: "any" });
  assert.deepEqual(parseTrigger(T.absorb), { kind: "takesDamage", who: "self", category: "elemental" });
  assert.deepEqual(parseTrigger(T.mockery), { kind: "failsCheck", who: "other" });
  assert.equal(parseTrigger(T.inertia), null);
});

const side = { orc: "enemy", ogre: "enemy", hero: "pc", ally: "pc", mage: "pc" };
const cand = (id, reactions, o = {}) => ({
  id, ap: 4, conditions: [], reactions, distanceTo: () => 1, canSee: () => true,
  hostileTo: other => side[other] !== side[id], ...o
});
const R = (name, text, cost = 1, range) => ({ itemId: name, name, trigger: { ...parseTrigger(text), ...(range ? { range } : {}) }, cost });

test("Parry: an ally within range targeted vs PD; not vs AD; not for enemies", () => {
  const parry = R("Parry", T.parry, 1, 1);
  const ev = { kind: "targetedByAttack", id: "m1", sourceId: "orc", subjectIds: ["ally"], defense: "pd" };
  assert.deepEqual(findReactions(ev, [cand("hero", [parry])]).map(r => [r.reactorId, r.subjectId]), [["hero", "ally"]]);
  assert.equal(findReactions({ ...ev, defense: "ad" }, [cand("hero", [parry])]).length, 0);
  assert.equal(findReactions(ev, [cand("ogre", [parry])]).length, 0, "ogre won't parry for the hero's ally");
  assert.equal(findReactions(ev, [cand("hero", [parry], { distanceTo: () => 3 })]).length, 0, "out of range");
});

test("Side Step only for yourself; Protect only for others", () => {
  const ev = { kind: "targetedByAttack", id: "m2", sourceId: "orc", subjectIds: ["hero"], defense: "pd" };
  assert.equal(findReactions(ev, [cand("hero", [R("Side Step", T.sidestep)])]).length, 1);
  assert.equal(findReactions(ev, [cand("ally", [R("Side Step", T.sidestep)])]).length, 0);
  const hit = { kind: "hitByAttack", id: "m3", sourceId: "orc", subjectIds: ["hero"] };
  assert.equal(findReactions(hit, [cand("hero", [R("Protect", T.protect, 1, 1)])]).length, 0);
  assert.equal(findReactions(hit, [cand("ally", [R("Protect", T.protect, 1, 1)])]).length, 1);
});

test("Opportunity Attack: hostile, saw it leave reach, has AP, once per trigger", () => {
  const oa = R("Opportunity Attack", T.oa);
  const ev = { kind: "leavesMelee", id: "move1", sourceId: "orc" };
  const c = cand("hero", [oa], { leftMeleeOf: true });
  assert.equal(findReactions(ev, [c]).length, 1);
  assert.equal(findReactions(ev, [{ ...c, leftMeleeOf: false }]).length, 0);
  assert.equal(findReactions(ev, [{ ...c, ap: 0 }]).length, 0);
  assert.equal(findReactions(ev, [{ ...c, conditions: ["incapacitated"] }]).length, 0);
  assert.equal(findReactions(ev, [{ ...c, reactedTo: ["move1"] }]).length, 0);
  assert.equal(findReactions(ev, [{ ...c, canSee: () => false }]).length, 0);
  assert.equal(findReactions(ev, [cand("ally", [oa], { leftMeleeOf: true, hostileTo: () => false })]).length, 0);
  assert.ok(leftMeleeRange(1, 2) && !leftMeleeRange(1, 1) && !leftMeleeRange(2, 3) && leftMeleeRange(2, 3, 2));
});

test("Spell Duel: within 5 Spaces of the caster or a target; cost matches the spell's AP", () => {
  const duel = R("Spell Duel", T.duel, "matchCaster");
  const ev = { kind: "mpEffectCast", id: "c1", sourceId: "orc", subjectIds: ["hero"], apCost: 2 };
  const near = cand("mage", [duel], { distanceTo: id => (id === "hero" ? 4 : 9) });
  assert.deepEqual(findReactions(ev, [near])[0].pay, { ap: 2, rp: 0 });
  assert.equal(findReactions(ev, [cand("mage", [duel], { distanceTo: () => 6 })]).length, 0);
  assert.equal(findReactions(ev, [cand("mage", [duel], { ap: 1 })]).length, 0);
});

test("monsters with Reaction Points pay with them", () => {
  const oa = R("Opportunity Attack", T.oa);
  const r = findReactions({ kind: "leavesMelee", id: "x", sourceId: "hero" }, [cand("ogre", [oa], { leftMeleeOf: true, ap: 0, rp: 3, isMonster: true })]);
  assert.deepEqual(r[0].pay, { ap: 0, rp: 1 });
});

test("Absorb Elements: when you take elemental damage", () => {
  const ab = R("Absorb Elements", T.absorb);
  const ev = { kind: "takesDamage", id: "d1", sourceId: "orc", subjectIds: ["mage"], damageCategories: ["elemental"] };
  assert.equal(findReactions(ev, [cand("mage", [ab])]).length, 1);
  assert.equal(findReactions({ ...ev, damageCategories: ["physical"] }, [cand("mage", [ab])]).length, 0);
});

test("Sustain: 1 AP each at turn start, Dazed ends all, one at a time outside combat", () => {
  const sustained = [{ key: "a", name: "A" }, { key: "b", name: "B" }, { key: "c", name: "C", free: true }];
  assert.deepEqual(sustainUpkeep({ sustained, ap: 1 }), { keep: ["c", "a"], drop: [{ key: "b", reason: "not enough AP" }], apCost: 1 });
  assert.equal(sustainUpkeep({ sustained, ap: 4, conditions: ["dazed"] }).drop.length, 3);
  assert.deepEqual(sustainUpkeep({ sustained: sustained.slice(0, 2), ap: 4, keep: ["b"] }).drop, [{ key: "a", reason: "chose to end it" }]);
  assert.deepEqual(sustainEndedByCondition("dazed", ["a", "b"]), ["a", "b"]);
  assert.deepEqual(sustainEndedByCondition("prone", ["a"]), []);
  assert.deepEqual(sustainEndedByNew(["a"], false), ["a"]);
  assert.deepEqual(sustainEndedByNew(["a"], true), []);
});
