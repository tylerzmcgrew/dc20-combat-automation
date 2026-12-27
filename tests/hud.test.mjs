import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { d20Faces, hitChance, rangeBand, affordability, targetsNeeded, hudTab, positionMods, effectMods, plainModifier, toggleFavorite, favoritesOf, SETTINGS_TABS, enhancementChips } from "../scripts/rules/index.mjs";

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

const at = (id, x, y, more = {}) => ({ id, box: { x, y, w: 1, h: 1 }, ...more });
const keys = o => positionMods(o).map(m => m.key);

test("flanking: two able enemies next to the target but not to each other, melee only", () => {
  const attacker = at("a", 0, 1), target = at("t", 1, 1), across = at("b", 2, 1), beside = at("c", 0, 2);
  assert.deepEqual(positionMods({ attacker, target, foes: [attacker, across] }), [{ key: "flanked", mod: 2 }]);
  assert.deepEqual(keys({ attacker, target, foes: [attacker, beside] }), [], "side by side is no flank");
  assert.deepEqual(keys({ attacker, target, foes: [attacker] }), [], "alone");
  assert.deepEqual(keys({ attacker, target, foes: [attacker, { ...across, prone: true }] }), [], "a prone ally doesn't count");
  assert.deepEqual(keys({ attacker, target, foes: [attacker, across], rangeType: "ranged" }), []);
  assert.deepEqual(keys({ attacker, target, foes: [attacker, across], flankingRules: false }), []);
  const far = at("a", -1, 1);   // Reach, not adjacent
  assert.deepEqual(keys({ attacker: far, target, foes: [far, across] }), []);
});

test("cover, Close Quarters, Unwieldy and the Multiple Check Penalty", () => {
  const attacker = at("a", 0, 0), target = at("t", 5, 0);
  assert.deepEqual(positionMods({ attacker, target, cover: "half" }), [{ key: "halfCover", mod: -2 }]);
  assert.deepEqual(positionMods({ attacker, target, cover: "threeQuarter" }), [{ key: "threeQuarterCover", mod: -5 }]);
  const shot = { attacker, target, rangeType: "ranged", closeQuarters: true };
  assert.deepEqual(keys({ ...shot, threats: [at("e", 1, 1)] }), ["closeQuarters"]);
  assert.deepEqual(keys({ ...shot, threats: [at("e", 2, 0)] }), []);
  assert.deepEqual(keys({ ...shot, threats: [at("e", 2, 0, { threat: 2 })] }), ["closeQuarters"], "longer threat range");
  assert.deepEqual(keys({ ...shot, threats: [at("e", 1, 1)], closeQuartersRules: false }), []);
  assert.deepEqual(keys({ attacker, target: at("t", 1, 0), unwieldy: true }), ["unwieldy"]);
  assert.deepEqual(positionMods({ attacker, target, penalties: 2 }), [{ key: "multipleChecks", dis: 2 }]);
});

test("weapon sets: swapping remembers what is held, keeps shared items, forgets lost ones", async () => {
  const { swapPlan } = await import("../scripts/rules/index.mjs");
  assert.deepEqual(swapPlan({ sets: [["old"], ["bow"]], active: 0, to: 1, held: ["sword", "shield"], owned: ["sword", "shield", "bow"] }),
    { off: ["sword", "shield"], on: ["bow"], sets: [["sword", "shield"], ["bow"]] });
  assert.deepEqual(swapPlan({ sets: [[], ["axe", "shield", "gone"]], active: 0, to: 1, held: ["sword", "shield"], owned: ["sword", "shield", "axe"] }),
    { off: ["sword"], on: ["axe"], sets: [["sword", "shield"], ["axe", "shield"]] });
  // Edited in the picker: the set in hand becomes what was ticked.
  assert.deepEqual(swapPlan({ sets: [["axe"], ["bow"]], to: 0, held: ["sword"], owned: ["sword", "axe", "bow"] }),
    { off: ["sword"], on: ["axe"], sets: [["axe"], ["bow"]] });
});

test("effects: ADV, DisADV and bonuses from both sides, only when they fit the attack", () => {
  const own = [{ label: "Exposed", type: "adv", value: 1 }, { label: "Vicious", modifier: "+ 2", attackType: "spell" }, { label: "Bless", modifier: "+ 1" }];
  const against = [{ label: "Prone", type: "dis", value: 1, rangeType: "ranged" }, { label: "Marked", type: "adv", value: 2, applyOnlyForId: "me" }];
  const melee = { own, against, attackType: "martial", rangeType: "melee" };
  assert.deepEqual(effectMods({ ...melee, attackerId: "me" }), [{ label: "Exposed", adv: 1 }, { label: "Bless", mod: 1 }, { label: "Marked", adv: 2 }]);
  assert.deepEqual(effectMods({ ...melee, attackerId: "other" }).map(m => m.label), ["Exposed", "Bless"]);
  assert.deepEqual(effectMods({ own, against, attackType: "spell", rangeType: "ranged" }).map(m => m.label), ["Exposed", "Vicious", "Bless", "Prone"]);
});

test("effects: what DC20 asks about is named but not counted, except distance, which is known", () => {
  const unseen = { label: "Unseen", type: "dis", value: 1, confirmation: true, customMessage: "Is '#TARGET#' unseen to you?" };
  assert.deepEqual(effectMods({ against: [unseen] }), [{ label: "Unseen", dis: 1, ask: true }]);
  assert.deepEqual(effectMods({ against: [{ label: "Die", modifier: "+ 1d4" }] }), [{ label: "Die", formula: "+ 1d4", ask: true }]);
  assert.deepEqual(effectMods({ against: [{ label: "Macro", type: "dis", value: 1, runMacro: true }] })[0].ask, true);
  const paralyzed = { label: "Paralyzed", autoCrit: true, confirmation: true, customMessage: "Are you within 1 Space of '#TARGET#'" };
  assert.deepEqual(effectMods({ against: [paralyzed], distance: 1 }), [{ label: "Paralyzed", autoCrit: true }]);
  assert.deepEqual(effectMods({ against: [paralyzed], distance: 2 }), []);
  assert.equal(effectMods({ against: [paralyzed] })[0].ask, true, "distance unknown");
  assert.deepEqual(effectMods({ own: [{ label: "Nothing" }, null] }), []);
});

test("plain modifiers and automatic results", () => {
  assert.equal(plainModifier("+ 2"), 2);
  assert.equal(plainModifier("- 1 + 3"), 2);
  assert.equal(plainModifier("5"), 5);
  assert.equal(plainModifier("+ 1d4"), null);
  assert.deepEqual(hitChance({ bonus: 0, defense: 12, autoCrit: true }), { hit: 1, crit: 1, heavy: 1, brutal: 0 });
  assert.equal(hitChance({ bonus: 0, defense: 12, autoFail: true }).hit, 0);
  near(hitChance({ bonus: 0, defense: 11, autoFail: true, autoCrit: true }).hit, 0.5);
});

test("custom tab: an action goes on at the end, comes off again, and gone items are dropped", () => {
  const has = new Set(["a", "b", "c"]);
  assert.deepEqual(toggleFavorite(undefined, "b", has), { list: ["b"], added: true });
  assert.deepEqual(toggleFavorite(["b"], "a", has), { list: ["b", "a"], added: true });
  assert.deepEqual(toggleFavorite(["b", "a"], "b", has), { list: ["a"], added: false });
  assert.deepEqual(toggleFavorite(["gone", "a", "a"], "c", has), { list: ["a", "c"], added: true });
});

test("custom tab: shows its actions in the order added, without ones that aren't on the bar", () => {
  const bar = [{ id: "a", tab: "attacks" }, { id: "b", tab: "reactions" }, { id: "c", tab: "spells" }];
  assert.deepEqual(favoritesOf(["b", "x", "a", "b"], bar).map(d => d.id), ["b", "a"]);
  assert.equal(favoritesOf(["b"], bar)[0].tab, "reactions");
  assert.deepEqual(favoritesOf(undefined, bar), []);
});

test("settings window: every setting is on exactly one tab", async () => {
  const src = await readFile(new URL("../scripts/foundry/settings.mjs", import.meta.url), "utf8");
  const registered = [...src.matchAll(/^\s+(?:world|client)\("(\w+)"/gm)].map(m => m[1]).sort();
  const onTabs = Object.values(SETTINGS_TABS).flatMap(tab => tab.keys).sort();
  assert.deepEqual(onTabs, registered);
});

test("maneuver chips: what can still be paid for on top of the attack and what is already on", () => {
  const list = [{ key: "power", number: 1, repeatable: true, costs: { stamina: 1 } }, { key: "extend", number: 0, repeatable: false, costs: { ap: 1 } },
    { key: "free", number: 0, repeatable: false, costs: {} }, { key: "once", number: 1, repeatable: false, costs: {} }];
  const add = (res, opt) => enhancementChips(list, { ap: 1 }, res, opt).map(c => c.canAdd);
  assert.deepEqual(add({ ap: 2, stamina: 2 }), [true, true, true, false]);
  assert.deepEqual(add({ ap: 1, stamina: 1 }), [false, false, true, false]);
  assert.deepEqual(add({ ap: 4, stamina: 2 }, { noAP: true }), [true, false, true, false]);
  assert.deepEqual(enhancementChips(list, {}, {}).map(c => c.on), [true, false, false, true]);
  // A cost paid once ("1!" in DC20), and one that pays AP with MP.
  const once = n => ({ key: "m", number: n, repeatable: true, costs: { ap: 1, mana: 1 }, once: ["ap"] });
  assert.equal(enhancementChips([once(1)], { ap: 1 }, { ap: 2, mana: 2 })[0].canAdd, true);
  assert.equal(enhancementChips([once(0)], { ap: 1 }, { ap: 1, mana: 2 })[0].canAdd, false);
  assert.equal(enhancementChips([once(0), { key: "s", number: 1, repeatable: true, costs: { ap: -2, mana: 1 } }], { ap: 1 }, { ap: 1, mana: 2 })[0].canAdd, true);
});
