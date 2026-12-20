/**
 * Sustained effects.
 *
 * Rules (Sustained Action, DC20 0.10.5): spend 1 AP at the start of each of your turns to Sustain an
 * effect until the start of your next turn. You can't Sustain while Dazed, and becoming Dazed ends
 * every effect you're Sustaining. You can end it any time for free. Outside of Combat you can only
 * Sustain 1 effect at a time: starting a second ends the first.
 * (There is no Save for Sustaining when you take damage in these rules.)
 */
import { canSpendAP } from "./action-points.mjs";

/** Conditions that end all Sustained effects at once. */
export const ENDS_SUSTAIN = ["dazed"];

/**
 * A condition was just added. Which sustained effects end?
 * @param {string} conditionId
 * @param {string[]} sustainedKeys
 */
export function sustainEndedByCondition(conditionId, sustainedKeys) {
  return ENDS_SUSTAIN.includes(conditionId) ? [...sustainedKeys] : [];
}

/**
 * A new effect starts being Sustained. Which old ones end?
 * @param {string[]} sustainedKeys  keys already Sustained (the new one not included)
 * @param {boolean} inCombat
 */
export function sustainEndedByNew(sustainedKeys, inCombat) {
  return inCombat ? [] : [...sustainedKeys];
}

/**
 * Start-of-turn upkeep for every Sustained effect.
 * @param {object} a
 * @param {{key:string, name:string, free?:boolean}[]} a.sustained
 * @param {number} a.ap
 * @param {string[]} [a.conditions]
 * @param {string[]} [a.keep]  keys the creature wants to keep (default: all, cheapest first)
 * @returns {{keep:string[], drop:{key:string, reason:string}[], apCost:number}}
 */
export function sustainUpkeep({ sustained, ap, conditions = [], keep }) {
  const want = new Set(keep ?? sustained.map(s => s.key));
  const c = new Set(conditions);
  const out = { keep: [], drop: [], apCost: 0 };
  let left = ap;
  for (const s of [...sustained].sort((a, b) => Number(!!b.free) - Number(!!a.free))) {
    if (c.has("dazed")) { out.drop.push({ key: s.key, reason: "Dazed" }); continue; }
    if (!want.has(s.key)) { out.drop.push({ key: s.key, reason: "chose to end it" }); continue; }
    if (s.free) { out.keep.push(s.key); continue; }
    if (!canSpendAP(conditions)) { out.drop.push({ key: s.key, reason: "can't spend AP" }); continue; }
    if (left < 1) { out.drop.push({ key: s.key, reason: "not enough AP" }); continue; }
    left -= 1; out.apCost += 1; out.keep.push(s.key);
  }
  return out;
}
