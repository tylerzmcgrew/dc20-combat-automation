/**
 * Action Points and Reaction Points.
 *
 * Rules: a creature has at most 4 AP (Surprised: current and maximum AP reduced by 2).
 * In combat, spent AP comes back when your turn ends; out of combat AP isn't spent or regained.
 * Incapacitated creatures can't spend AP, so they can't take Reactions or Actions.
 * Epic and Legendary monsters have Reaction Points (3 or 6) they can spend instead of AP on
 * Reactions, and on Actions at the end of a PC turn; they come back at the end of the monster's turn.
 * At most 4 AP and Reaction Points total can be spent on one Action or Reaction.
 */
import { AP_MAX, MAX_POINTS_PER_ACTION, NO_AP_CONDITIONS } from "./constants.mjs";

/** Maximum AP with conditions. */
export function maxAP(conditions = [], base = AP_MAX) {
  return new Set(conditions).has("surprised") ? Math.max(0, base - 2) : base;
}

/** Can this creature spend AP at all? */
export function canSpendAP(conditions = []) {
  const c = new Set(conditions);
  return !NO_AP_CONDITIONS.some(id => c.has(id));
}

/**
 * Work out how to pay for an Action or Reaction.
 * @param {object} a
 * @param {number} a.cost       AP the action costs (enhancements included)
 * @param {number} a.ap         AP the creature has left
 * @param {number} [a.rp=0]     Reaction Points left (monsters only)
 * @param {boolean} [a.useRP]   allowed to use RP here (a Reaction, or an Action at the end of a PC turn)
 * @param {string[]} [a.conditions]
 * @returns {{ok:boolean, ap:number, rp:number, reason?:string}} points to spend
 */
export function payFor({ cost, ap, rp = 0, useRP = false, conditions = [] }) {
  if (!canSpendAP(conditions)) return { ok: false, ap: 0, rp: 0, reason: "can't spend AP (Incapacitated)" };
  if (cost > MAX_POINTS_PER_ACTION) return { ok: false, ap: 0, rp: 0, reason: `more than ${MAX_POINTS_PER_ACTION} points on one action` };
  if (cost <= 0) return { ok: true, ap: 0, rp: 0 };
  // Spend Reaction Points first when allowed: they exist to be spent off-turn and come back each turn.
  const fromRP = useRP ? Math.min(rp, cost) : 0;
  const fromAP = cost - fromRP;
  if (fromAP > ap) return { ok: false, ap: 0, rp: 0, reason: `needs ${cost} AP, has ${ap + (useRP ? rp : 0)}` };
  return { ok: true, ap: fromAP, rp: fromRP };
}

/**
 * What a creature regains when a turn ends.
 * @param {{isOwnTurn:boolean, inCombat:boolean, apMax:number, rpMax?:number}} a
 * @returns {{ap:number|null, rp:number|null}} new values, or null for no change
 */
export function regainAtTurnEnd({ isOwnTurn, inCombat, apMax, rpMax = 0 }) {
  if (!inCombat || !isOwnTurn) return { ap: null, rp: null };
  return { ap: apMax, rp: rpMax > 0 ? rpMax : null };
}

/** Reaction Points for a monster by trait (DC20 Monster Creator: Epic 3, Legendary 6). */
export const reactionPointsFor = trait => trait === "legendary" ? 6 : trait === "epic" ? 3 : 0;
