/**
 * Which conditions an action imposes on a target, and how they stack and end.
 *
 * Rules: an effect from Check vs Save lands when the target fails its Save. Conditions with a
 * Repeated Save let the target Save again at the end of each of its turns against the Save DC.
 * Durations in Rounds run from the start of the turn they were made until the start of that same
 * creature's turn that many Rounds later ("1 minute" is 5 Rounds in dc20rpg).
 * Condition Immunity stops the condition; a Petrified creature can't gain new conditions.
 */
import { STACKABLE_CONDITIONS, CONDITION_STACK_CAP } from "./constants.mjs";

/**
 * Decide what to apply to one target.
 * @param {object} a
 * @param {{id:string, stacks?:number, failBy?:number}[]} a.statuses  statuses the action imposes.
 *   failBy: only when the Save fails by at least this much (a "Failure (5)" statement).
 * @param {"fail"|"success"|"none"|"hit"|"miss"} a.result  the target's Save result, or the attack result
 *   when the action has no Save ("none" = no roll at all, so the status applies).
 * @param {number} [a.failDegree=0]  full 5s the Save failed by
 * @param {Object<string,{immunity?:boolean}>} [a.statusResistances] actor.system.statusResistances
 * @param {Object<string,number>} [a.current]  conditions the target has now, id -> stack count
 * @returns {{apply:{id:string, stacks:number}[], skipped:{id:string, reason:string}[]}}
 */
export function conditionsToApply({ statuses, result, failDegree = 0, statusResistances = {}, current = {} }) {
  const apply = [], skipped = [];
  const lands = result === "fail" || result === "none" || result === "hit";
  for (const s of statuses) {
    if (!lands) { skipped.push({ id: s.id, reason: result === "miss" ? "missed" : "saved" }); continue; }
    if (s.failBy && failDegree * 5 < s.failBy) { skipped.push({ id: s.id, reason: `needs failure by ${s.failBy}` }); continue; }
    if (statusResistances[s.id]?.immunity) { skipped.push({ id: s.id, reason: "immune" }); continue; }
    if (current.petrified && s.id !== "petrified") { skipped.push({ id: s.id, reason: "petrified" }); continue; }
    const have = current[s.id] ?? 0;
    const stackable = STACKABLE_CONDITIONS.includes(s.id);
    if (!stackable && have > 0) { skipped.push({ id: s.id, reason: "already has it" }); continue; }
    let stacks = stackable ? Math.max(1, s.stacks ?? 1) : 1;
    const cap = CONDITION_STACK_CAP[s.id];
    if (cap != null) stacks = Math.min(stacks, cap - have);
    if (stacks <= 0) { skipped.push({ id: s.id, reason: "at maximum" }); continue; }
    apply.push({ id: s.id, stacks });
  }
  return { apply, skipped };
}

/**
 * When a duration in Rounds ends.
 * @param {{round:number, turnOf:string}} start  the round it began and whose turn it was
 * @param {number} rounds
 * @returns {{round:number, at:"turnStart", of:string}} ends at the start of that creature's turn
 */
export function roundsDurationEnd(start, rounds) {
  return { round: start.round + rounds, at: "turnStart", of: start.turnOf };
}

/**
 * Has a duration ended, given where combat is now?
 * @param {{round:number, at:"turnStart"|"turnEnd", of:string}} end
 * @param {{round:number, combatantId:string, phase:"turnStart"|"turnEnd"}} now
 */
export function durationEnded(end, now) {
  if (now.round > end.round) return true;
  if (now.round < end.round) return false;
  return now.combatantId === end.of && (end.at === "turnStart" || now.phase === "turnEnd");
}

/**
 * The ways a status can be set to end, as dc20rpg's "extras" for toggleStatusEffect.
 * Kept here so the names live in one place if 0.11 renames them.
 */
export const END_KINDS = {
  untilFirstTimeTriggered: "the first time it triggers",
  untilTargetNextTurnStart: "the start of the target's next turn",
  untilTargetNextTurnEnd: "the end of the target's next turn",
  untilYourNextTurnStart: "the start of your next turn",
  untilYourNextTurnEnd: "the end of your next turn",
  forOneMinute: "1 minute (5 Rounds)",
  repeatedSave: "a Repeated Save at the end of each of its turns"
};

/** A short description of how a status ends, for chat cards. */
export function describeEnding(status) {
  const parts = Object.entries(END_KINDS).filter(([k]) => status[k]).map(([, v]) => v);
  if (status.forXRounds) parts.push(`${status.forXRounds} Round${status.forXRounds === 1 ? "" : "s"}`);
  return parts.length ? parts.join(", or ") : "until removed";
}
