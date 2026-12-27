/**
 * Rules behind the action bar and targeting mode (no Foundry): hit chances, range bands,
 * what an action costs and whether it can be paid, and which bar tab an item belongs in.
 */
import { spacesBetween } from "./geometry.mjs";

/** Chance of each face (1..20) on the kept d20, with net Advantage (+n) or Disadvantage (-n): roll 1+|n| dice. */
export function d20Faces(net = 0) {
  const n = 1 + Math.abs(net);
  const faces = [];
  for (let f = 1; f <= 20; f++) {
    if (net >= 0) faces.push((f / 20) ** n - ((f - 1) / 20) ** n);              // highest of n
    else faces.push(((21 - f) / 20) ** n - ((20 - f) / 20) ** n);               // lowest of n
  }
  return faces;
}

/**
 * Odds of an Attack Check against a Defense. A natural 1 misses, a natural 20 hits (Critical).
 * @returns {{hit:number, heavy:number, brutal:number, crit:number}} probabilities 0..1 (heavy includes brutal)
 */
export function hitChance({ bonus = 0, defense = 10, adv = 0, dis = 0, autoFail = false, autoCrit = false }) {
  const out = { hit: 0, heavy: 0, brutal: 0, crit: 0 };
  // Both at once cancel out, as in DC20's roll.
  if (autoFail && !autoCrit) return out;
  if (autoCrit && !autoFail) {
    const over = 20 + bonus - defense;
    return { hit: 1, crit: 1, heavy: over >= 5 ? 1 : 0, brutal: over >= 10 ? 1 : 0 };
  }
  d20Faces(adv - dis).forEach((p, i) => {
    const face = i + 1;
    if (face === 1) return;
    const over = face + bonus - defense;
    if (face === 20) out.crit += p;
    if (face === 20 || over >= 0) out.hit += p;
    if (over >= 5) out.heavy += p;
    if (over >= 10) out.brutal += p;
  });
  return out;
}

/**
 * Where a target sits for an action: "in", "long" (Disadvantage) or "out" (automatic fail).
 * Melee uses the melee range (with Reach); ranged uses normal / max (no max: past normal is out).
 */
export function rangeBand({ distance, rangeType = "melee", melee = 1, normal = null, max = null }) {
  if (rangeType === "area" || rangeType === "self") return "in";
  if (rangeType === "melee") return distance <= Math.max(1, melee ?? 1) ? "in" : "out";
  if (normal == null && max == null) return "in";
  if (normal != null && distance <= normal) return "in";
  if (max != null && distance <= max) return "long";
  return "out";
}

/**
 * What the positions change about an attack, by the same rules DC20's own roll uses.
 * Boxes are {x, y, w, h} in Spaces. `foes` are the target's able enemies (the attacker included) as {id, box, prone},
 * `threats` the attacker's able enemies as {box, threat} (threat: their melee threat range).
 * @returns {{key:string, mod?:number, dis?:number}[]} one entry per thing that applies
 */
export function positionMods({ attacker, target, foes = [], threats = [], rangeType = "melee", cover = null,
  flanked = false, unwieldy = false, closeQuarters = false, penalties = 0, flankingRules = true, closeQuartersRules = true }) {
  const out = [];
  if (flankingRules && (flanked || (rangeType === "melee" && isFlanking(attacker, target, foes)))) out.push({ key: "flanked", mod: 2 });
  if (cover === "threeQuarter") out.push({ key: "threeQuarterCover", mod: -5 });
  else if (cover === "half") out.push({ key: "halfCover", mod: -2 });
  if (closeQuarters && closeQuartersRules && threats.some(f => spacesBetween(f.box, attacker.box) <= Math.max(1, f.threat || 1))) out.push({ key: "closeQuarters", dis: 1 });
  if (unwieldy && spacesBetween(attacker.box, target.box) <= 1) out.push({ key: "unwieldy", dis: 1 });
  if (penalties > 0) out.push({ key: "multipleChecks", dis: penalties });
  return out;
}

/**
 * What conditions and other effects change about an attack: DC20's own roll-modifier entries, already parsed
 * ({label, type:"adv"|"dis", value, modifier, autoFail, autoCrit, attackType, rangeType, applyOnlyForId, confirmation, runMacro}).
 * `own` sit on the attacker, `against` on the target. An entry DC20 asks about when rolling (or that needs a macro,
 * or a modifier that isn't a plain number) comes back with `ask: true`: named, but not to be counted.
 */
export function effectMods({ own = [], against = [], attackType = null, rangeType = null, attackerId = null, distance = null }) {
  const out = [];
  for (const e of [...own, ...against]) {
    if (!e || (e.applyOnlyForId && e.applyOnlyForId !== attackerId)) continue;
    if ((e.attackType && e.attackType !== attackType) || (e.rangeType && e.rangeType !== rangeType)) continue;
    const m = { label: String(e.label ?? "") };
    const value = Number(e.value) || 0;
    if (value && (e.type === "adv" || e.type === "dis")) m[e.type] = value;
    if (e.modifier) {
      const n = plainModifier(e.modifier);
      if (n === null) Object.assign(m, { formula: String(e.modifier).trim(), ask: true });
      else if (n) m.mod = n;
    }
    if (e.autoFail) m.autoFail = true;
    if (e.autoCrit) m.autoCrit = true;
    if (!m.adv && !m.dis && !m.mod && !m.formula && !m.autoFail && !m.autoCrit) continue;
    // "Are you within 1 Space of the target?" (Paralyzed, Unconscious) needs no asking: the distance is known.
    const near = !e.runMacro && distance != null && /within 1 space/i.test(e.customMessage ?? "");
    if (near && distance > 1) continue;
    if (!near && (e.confirmation || e.runMacro)) m.ask = true;
    out.push(m);
  }
  return out;
}

/** "+ 2", "- 1 + 3" as a number; null when it holds dice or anything else. */
export function plainModifier(text) {
  const s = String(text).replace(/\s+/g, "");
  if (!/^[+-]?\d+([+-]\d+)*$/.test(s)) return null;
  return s.match(/[+-]?\d+/g).reduce((n, v) => n + Number(v), 0);
}

/** Flanked: the attacker and another standing enemy of the target are both next to it, but not next to each other. */
export function isFlanking(attacker, target, foes) {
  const near = foes.filter(f => !f.prone && spacesBetween(f.box, target.box) <= 1);
  return near.some(f => f.id === attacker.id)
    && near.some(f => f.id !== attacker.id && spacesBetween(f.box, attacker.box) > 1);
}

const RESOURCE_KEYS = ["ap", "stamina", "mana", "grit", "health"];

/**
 * Can the actor pay for the action? costs = {ap, stamina, mana, grit, health} (null = free),
 * resources = same keys with current values; charges = {current, max} or null.
 * @returns {{ok:boolean, missing:{key:string, need:number, have:number}[]}}
 */
export function affordability(costs = {}, resources = {}, charges = null, { noAP = false } = {}) {
  const missing = [];
  for (const key of RESOURCE_KEYS) {
    const need = Number(costs[key]) || 0;
    if (need <= 0) continue;
    const have = key === "ap" && noAP ? 0 : Number(resources[key]) || 0;
    if (have < need) missing.push({ key, need, have });
  }
  if (charges && charges.max != null && (Number(charges.current) || 0) <= 0) missing.push({ key: "charges", need: 1, have: 0 });
  return { ok: !missing.length, missing };
}

/** How many targets to click before rolling: areas place a template (0), self needs none, else target.count or 1. */
export function targetsNeeded({ actionType = "", rangeType = "melee", areaCount = 0, targetType = "", targetCount = null }) {
  if (areaCount > 0 || rangeType === "area" || targetType === "self") return 0;
  if (targetCount != null && targetCount > 0) return targetCount;
  return ["attack", "check"].includes(actionType) ? 1 : 0;
}

/**
 * Bar tab for an item, or null when it doesn't belong on the bar (passive features, styles, gear).
 * item = {type, actionType, isReaction, hasCost, equipped}
 */
export function hudTab({ type, actionType = "", isReaction = false, hasCost = false, equipped = null }) {
  if (isReaction) return "reactions";
  if (!actionType && !hasCost) return null;
  if (type === "spell") return "spells";
  if (type === "maneuver") return "maneuvers";
  if (type === "basicAction") return "actions";
  if (type === "weapon") return equipped === false ? null : "attacks";
  if (type === "consumable") return "items";
  if (type === "feature") return actionType === "attack" ? "attacks" : "features";
  return actionType ? "items" : null;
}

/**
 * Swap weapon sets: what to put away, what to take out, and the sets as they are remembered after.
 * The set in hand (`active`) is remembered as what is really held; pass null to keep `sets` as given.
 * Something in both sets stays in hand; things no longer owned are forgotten.
 */
export function swapPlan({ sets, active = null, to, held = [], owned = [] }) {
  const have = new Set(owned);
  const next = sets.map((ids, i) => [...new Set(i === active ? held : ids)].filter(id => have.has(id)));
  return { off: held.filter(id => !next[to].includes(id)), on: next[to].filter(id => !held.includes(id)), sets: next };
}

/**
 * How hurt a creature looks, by DC20's own thresholds: Bloodied at half HP or less, Well-Bloodied at
 * a quarter or less (both rounded up, as dc20rpg does), Down at 0.
 */
export function healthTier(value, max) {
  if (!(max > 0)) return "unhurt";
  if (value <= 0) return "down";
  if (value <= Math.ceil(max / 4)) return "wellBloodied";
  if (value <= Math.ceil(max / 2)) return "bloodied";
  if (value < max) return "hurt";
  return "unhurt";
}

/** The Custom tab's list with an action added at the end, or taken off when it is there. Ids of items that are gone are dropped. */
export function toggleFavorite(list, id, existing) {
  const kept = (Array.isArray(list) ? list : []).filter((x, i, all) => existing.has(x) && all.indexOf(x) === i);
  const added = !kept.includes(id);
  return { list: added ? [...kept, id] : kept.filter(x => x !== id), added };
}

/** The bar's actions that are on the Custom tab, in the order they were added. */
export function favoritesOf(list, actions) {
  const byId = new Map(actions.map(a => [a.id, a]));
  return [...new Set(Array.isArray(list) ? list : [])].map(id => byId.get(id)).filter(Boolean);
}

/**
 * Maneuvers and enhancements offered while targeting: how much of each is on, and whether one more can be paid for
 * on top of the action's own cost and everything already switched on.
 * list = [{key, number, repeatable, costs, once}], once = the resources it costs only once however many are on
 */
export function enhancementChips(list, baseCosts = {}, resources = {}, { noAP = false } = {}) {
  const times = (e, k) => e.once?.includes(k) ? Math.min(1, Number(e.number) || 0) : Number(e.number) || 0;
  const total = Object.fromEntries(RESOURCE_KEYS.map(k => [k, (Number(baseCosts[k]) || 0)
    + list.reduce((n, e) => n + (Number(e.costs?.[k]) || 0) * times(e, k), 0)]));
  return list.map(e => {
    const extra = RESOURCE_KEYS.filter(k => Number(e.costs?.[k]) > 0 && !(e.number && e.once?.includes(k)));
    const paid = extra.every(k => (k === "ap" && noAP ? 0 : Number(resources[k]) || 0) >= total[k] + Number(e.costs[k]));
    return { ...e, on: e.number > 0, canAdd: paid && (e.repeatable ? e.number < 9 : !e.number) };
  });
}
