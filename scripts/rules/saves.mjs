/**
 * Checks, Saves and contests, with Degrees of Success and Failure.
 *
 * Rules: a Check or Save succeeds if it is equal to or higher than the DC (or the opposing roll).
 * Success (5) / (10) / (each 5) and Failure (5) / (10) / (each 5) give more for every full 5 over or under.
 * Check vs Save (Effect Only): the effect lands if the Check is greater than the target's Save,
 * so in a contest the target's Save wins ties.
 * Repeated Saves are made at the end of each of the creature's turns against the Save DC.
 */

/**
 * A Save or Check against a fixed DC.
 * @param {number} total
 * @param {number} dc
 * @param {{natural20?:boolean, natural1?:boolean, autoFail?:boolean}} [o]
 *   autoFail: e.g. Paralyzed and Unconscious creatures automatically fail Physical Saves.
 * @returns {{success:boolean, margin:number, degree:number, crit:boolean, critFail:boolean}}
 *   degree: full 5s over (success) or under (failure), 0 for a plain result.
 */
export function rollAgainstDC(total, dc, o = {}) {
  const margin = total - dc;
  const success = !o.autoFail && margin >= 0;
  const degree = success ? Math.floor(margin / 5) : (o.autoFail ? 0 : Math.floor(-margin / 5));
  return { success, margin, degree, crit: !!o.natural20, critFail: !!o.natural1 };
}

/**
 * Check vs Save: the actor's Check against the target's Save. The effect lands when Check > Save.
 * @returns {{effectLands:boolean, margin:number, failDegree:number}}
 *   failDegree: full 5s the target's Save fell short by (for Failure (5) / (each 5) statements).
 */
export function checkVsSave(checkTotal, saveTotal, o = {}) {
  const margin = checkTotal - saveTotal;
  const effectLands = !!o.autoFail || margin > 0;
  return { effectLands, margin, failDegree: effectLands ? Math.max(0, Math.floor(margin / 5)) : 0 };
}

/**
 * How many times an "each 5" bonus applies, and which "(5)", "(10)"... statements are reached.
 * @param {number} degree  full 5s over or under
 * @returns {{each5:number, thresholds:number[]}}  thresholds e.g. [5, 10] for degree 2
 */
export function degreeStatements(degree) {
  const d = Math.max(0, degree);
  return { each5: d, thresholds: Array.from({ length: d }, (_, i) => (i + 1) * 5) };
}

/**
 * A formula value with "fail value" and "each 5" parts, as dc20rpg items store them.
 * Used for damage or effects that change with the Save result.
 * @param {{value:number, failValue?:number|null, each5Value?:number|null}} f
 * @param {{success:boolean, degree:number}} result  from the roller's point of view
 */
export function valueForResult(f, result) {
  if (!result.success && f.failValue != null) return f.failValue;
  if (result.success && f.each5Value) return f.value + result.degree * f.each5Value;
  return f.value;
}

/** Save keys used by dc20rpg: the 4 attribute Saves plus the Physical and Mental Saves. */
export const SAVE_KEYS = ["mig", "agi", "int", "cha", "phy", "men"];
export const PHYSICAL_SAVES = ["mig", "agi", "phy"];

/**
 * Should this Save fail automatically? Paralyzed and Unconscious creatures fail Physical Saves,
 * except against Poisons and Diseases. Petrified creatures (which include Incapacitated) also do.
 */
export function autoFailsSave(saveKey, conditions, { againstPoisonOrDisease = false } = {}) {
  if (!PHYSICAL_SAVES.includes(saveKey) || againstPoisonOrDisease) return false;
  const c = new Set(conditions);
  return c.has("paralyzed") || c.has("unconscious") || c.has("petrified");
}
