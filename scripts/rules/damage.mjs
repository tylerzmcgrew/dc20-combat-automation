/**
 * Damage taken, after Resistances, Vulnerabilities, Immunities and Damage Reduction.
 *
 * Rules (Damage Modifications):
 *  1. Add and subtract: Resistance (X) lowers damage by X, Vulnerability (X) raises it by X.
 *     X values from several sources add together.
 *  2. Double and halve: Immunity makes it 0. Resistance (Half) halves it (rounded up, at least 1 less).
 *     Vulnerability (Double) doubles it (at least 1 more). Half and Double don't stack with themselves,
 *     and the same type and amount of Resistance and Vulnerability cancel out.
 *  Damage Reduction (PDR / EDR / MDR) is Resistance (Half) to that category, against normal Hits of
 *  Attacks only (not Heavy, Brutal or Critical Hits).
 *  True damage can't be reduced or mitigated in any way.
 *  Each damage type is modified on its own.
 *
 * The modifier shape matches dc20rpg's actor.system.damageReduction:
 *   { pdr:{active}, edr:{active}, mdr:{active},
 *     damageTypes: { fire: { resist, vulnerable, resistance, vulnerability, immune }, ... } }
 */
import { TRUE_DAMAGE, damageCategory, DR_FOR_CATEGORY } from "./constants.mjs";

const halve = v => { const n = Math.ceil(v / 2); return n === v ? v - 1 : n; };
const double = v => { const n = v * 2; return n === v ? v + 1 : n; };

/**
 * One instance of damage of one type.
 * @param {number} amount
 * @param {string} type  e.g. "fire", "slashing", "true"
 * @param {object} [reduction] the target's damageReduction data (see above)
 * @param {object} [opts]
 * @param {boolean} [opts.isAttack]      damage from an Attack (DR can apply)
 * @param {boolean} [opts.bypassesDR]    Heavy Hit or better, or a Critical Hit
 * @param {Set<string>|string[]} [opts.ignoreResistance] types whose Resistance is ignored
 * @param {Set<string>|string[]} [opts.ignoreImmune]     types whose Immunity is ignored
 * @param {string[]} [opts.ignoreDR]     DR keys to ignore ("pdr", "edr", "mdr")
 * @returns {{value:number, immune:boolean, steps:string[]}}
 */
export function damageTaken(amount, type, reduction = {}, opts = {}) {
  const steps = [];
  let value = Math.max(0, amount);
  if (!type || type === TRUE_DAMAGE) return { value: Math.ceil(value), immune: false, steps: ["True damage"] };

  const ignoreRes = new Set(opts.ignoreResistance ?? []);
  const ignoreImm = new Set(opts.ignoreImmune ?? []);
  const mod = { resist: 0, vulnerable: 0, resistance: false, vulnerability: false, immune: false,
    ...(reduction.damageTypes?.[type] ?? {}) };
  const resIgnored = ignoreRes.has(type);

  // Damage Reduction grants Resistance (Half) to its category against normal Hits.
  const category = damageCategory(type);
  const drKey = category && DR_FOR_CATEGORY[category];
  const drApplies = opts.isAttack && !opts.bypassesDR && drKey && reduction[drKey]?.active
    && !(opts.ignoreDR ?? []).includes(drKey);
  let half = (mod.resistance || drApplies) && !resIgnored;
  if (drApplies && !resIgnored) steps.push(`${drKey.toUpperCase()}`);

  // Step 1: add and subtract.
  if (mod.resist > 0 && !resIgnored) { value -= mod.resist; steps.push(`Resistance (${mod.resist})`); }
  if (mod.vulnerable > 0) { value += mod.vulnerable; steps.push(`Vulnerability (${mod.vulnerable})`); }

  // Step 2: immunity, then doubling and halving.
  if (mod.immune && !ignoreImm.has(type)) return { value: 0, immune: true, steps: [...steps, "Immune"] };
  if (half && mod.vulnerability) { steps.push("Half and Double cancel"); }
  else if (half && value > 0) { value = halve(value); steps.push("Resistance (Half)"); }
  else if (mod.vulnerability && value > 0) { value = double(value); steps.push("Vulnerability (Double)"); }

  return { value: Math.max(0, Math.ceil(value)), immune: false, steps };
}

/**
 * Several damage parts from one source (an Attack that deals 3 Piercing and 3 Fire, say).
 * Each part is modified for its own type, then added up.
 * @param {{amount:number, type:string}[]} parts
 * @returns {{total:number, parts:{type:string, value:number, immune:boolean, steps:string[]}[]}}
 */
export function totalDamageTaken(parts, reduction = {}, opts = {}) {
  const out = parts.map(p => ({ type: p.type, ...damageTaken(p.amount, p.type, reduction, opts) }));
  return { total: out.reduce((s, p) => s + p.value, 0), parts: out };
}

/**
 * New health after damage. dc20rpg keeps value = current + temp, and temporary HP is lost first.
 * @param {{value:number, current:number, temp:number, max:number}} health
 * @returns {{value:number, current:number, temp:number, lost:number}}
 */
export function applyDamageToHealth(health, amount) {
  const temp = Math.max(0, health.temp ?? 0);
  const current = health.current ?? (health.value - temp);
  const fromTemp = Math.min(temp, amount);
  const newTemp = temp - fromTemp;
  const newCurrent = current - (amount - fromTemp);
  return { value: newCurrent + newTemp, current: newCurrent, temp: newTemp, lost: amount };
}

/**
 * Health thresholds after a change (Bloodied at half, Well-Bloodied at a quarter, Death's Door at 0).
 * @param {number} current  current HP (not counting temporary HP)
 * @param {number} max
 * @param {{deathsDoor?:boolean, deathThreshold?:number}} [o]
 */
export function healthStatus(current, max, o = {}) {
  const deathThreshold = o.deathsDoor ? (o.deathThreshold ?? 0) : 0;
  return {
    bloodied: current <= Math.ceil(max / 2),
    wellBloodied: current <= Math.ceil(max / 4),
    deathsDoor: !!o.deathsDoor && current <= 0 && current > deathThreshold,
    dead: current <= deathThreshold
  };
}
