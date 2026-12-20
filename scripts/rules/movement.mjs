/** Moving on your turn: what a path costs out of DC20's Move Points and Action Points. */

const round = n => Math.round(n * 100) / 100;

/**
 * Can a creature pay for a move, and how? Works the way dc20rpg charges a move: Move Points first, and when
 * they run out (and the "spend more AP on movement" setting allows it) 1 AP buys another Speed's worth.
 * @param {object} p
 * @param {number} p.cost        what the path costs (Spaces, or the scene's units, same as Move Points)
 * @param {number} p.movePoints  Move Points left this turn
 * @param {number} p.speed       Spaces 1 AP buys (the creature's Speed for this kind of movement)
 * @param {number} p.ap          AP left
 * @param {boolean} [p.charged=true]  false when dc20rpg doesn't charge this move (not your turn, free move...)
 * @param {boolean} [p.extraAP=true]  false when the system never spends AP on movement
 * @returns {{state:"free"|"ok"|"ap"|"over", ap:number, left:number|null}}
 *   free: not charged. ok: Move Points cover it. ap: it takes `ap` more AP. over: can't be paid.
 *   left: Move Points left afterwards (when it can be paid).
 */
export function moveBudget({ cost, movePoints, speed, ap, charged = true, extraAP = true }) {
  cost = Math.max(0, Number(cost) || 0);
  movePoints = Math.max(0, Number(movePoints) || 0);
  if (!charged) return { state: "free", ap: 0, left: null };
  if (cost <= movePoints + 0.1) return { state: "ok", ap: 0, left: round(Math.max(0, movePoints - cost)) };
  const missing = cost - movePoints;
  if (!extraAP || !(speed > 0)) return { state: "over", ap: 0, left: null };
  const need = Math.ceil((missing - 0.1) / speed);
  const left = round(movePoints + need * speed - cost);
  return need <= (Number(ap) || 0) ? { state: "ap", ap: need, left } : { state: "over", ap: need, left: null };
}
