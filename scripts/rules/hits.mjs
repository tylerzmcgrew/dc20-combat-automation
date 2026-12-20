/**
 * Attack Checks against a Defense (PD or AD).
 *
 * Rules: an Attack Hits if the Check is equal to or greater than the Defense. Each 5 over the Defense
 * deals +1 damage; 5 over is a Heavy Hit, 10 over a Brutal Hit (also counts as Heavy), 15+ "Beyond Brutal".
 * A natural 20 is a Critical Hit: it always Hits, bypasses Damage Reduction and deals +2 damage.
 * A natural 1 is a Critical Miss. Damage Reduction only works against normal Hits (not Heavy or Critical).
 */

/**
 * @param {object} a
 * @param {number} a.total        the Attack Check result
 * @param {number} a.defense      the target's PD or AD
 * @param {boolean} [a.natural20] the d20 showed 20
 * @param {boolean} [a.natural1]  the d20 showed 1
 * @param {boolean} [a.canCrit=true]     false when something prevents Critical Hits on this target
 * @param {boolean} [a.canCritFail=true] false when a natural 1 doesn't miss automatically
 * @param {boolean} [a.skipHeavy]  the attack gets no Heavy Hit bonus at all
 * @param {boolean} [a.skipBrutal] the attack stops at Heavy Hit
 * @returns {{hit:boolean, crit:boolean, critMiss:boolean, over:number, steps:number,
 *   degree:"miss"|"hit"|"heavy"|"brutal", beyondBrutal:boolean, bonusDamage:number, bypassesDR:boolean, label:string}}
 */
export function attackOutcome({ total, defense, natural20 = false, natural1 = false, canCrit = true,
  canCritFail = true, skipHeavy = false, skipBrutal = false }) {
  const over = total - defense;
  const crit = natural20 && canCrit;
  const critMiss = natural1 && canCritFail && !crit;
  const hit = !critMiss && (over >= 0 || crit);

  let steps = hit && !skipHeavy ? Math.max(0, Math.floor(over / 5)) : 0;
  if (skipBrutal) steps = Math.min(steps, 1);

  const degree = !hit ? "miss" : steps >= 2 ? "brutal" : steps === 1 ? "heavy" : "hit";
  const bonusDamage = hit ? steps + (crit ? 2 : 0) : 0;
  const beyondBrutal = steps >= 3;

  // Same labels as the dc20rpg chat card: "Brutal Hit(+)", "Critical Heavy", "Critical Hit"...
  const names = { miss: "Miss", hit: "Hit", heavy: "Heavy Hit", brutal: "Brutal Hit" };
  let label;
  if (critMiss) label = "Critical Miss";
  else if (crit && hit) label = degree === "hit" ? "Critical Hit" : `Critical ${degree === "heavy" ? "Heavy" : "Brutal"}`;
  else label = names[degree];
  if (beyondBrutal) label += "(+)";

  return { hit, crit: crit && hit, critMiss, over, steps, degree, beyondBrutal, bonusDamage,
    bypassesDR: hit && (crit || steps >= 1), label };
}

/** True for Heavy Hits and higher (Brutal Hits count as Heavy for triggers). */
export const isHeavyOrBetter = outcome => outcome.hit && outcome.steps >= 1;
