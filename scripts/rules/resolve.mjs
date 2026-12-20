/**
 * Plan what to do with a rolled action's results, target by target.
 *
 * The Foundry layer turns a dc20rpg roll card into the plain "card" below; this decides which damage,
 * healing, Save requests, conditions and effects to apply, and which must wait for a Save.
 * Each step has a key so a card is never applied twice.
 *
 * Rules used: Check vs Defense decides damage (a Miss deals none). Check vs Save decides effects:
 * they land when the target fails its Save. A Dynamic Attack Save (attack + save) applies damage from
 * the Attack right away and effects only after a failed Save. Actions with only a Save (no Attack)
 * may change their damage with the Save, so their damage waits for the Save too.
 */

/**
 * @typedef {object} CardTarget
 * @property {string} id
 * @property {boolean|null} hit           attack result; null when the action has no Attack
 * @property {boolean} [critMiss]
 * @property {boolean} [checkFailed]  the actor failed the Check against a DC (the action fails)
 * @property {{key:string, dc?:number}[]} saves   Save or contest requests for this target
 * @property {{success:boolean, degree:number}|null} saveResult  once the target has rolled
 * @property {{index:number, value:number}[]} damage
 * @property {{index:number, value:number}[]} healing
 * @property {{index:number, id:string, stacks?:number, failBy?:number}[]} statuses
 * @property {{index:number}[]} effects
 * @property {boolean} [friendly]  same side as the actor (for healing/buffs vs harm)
 */

/**
 * @param {object} card
 * @param {"attack"|"check"|"other"} card.actionType
 * @param {CardTarget[]} card.targets
 * @param {object} settings  each "auto" | "off" (anything else counts as off)
 * @param {string} settings.damage
 * @param {string} settings.healing
 * @param {string} settings.saves       send Save requests
 * @param {string} settings.conditions  conditions and item effects
 * @param {Set<string>|string[]} [done] keys already applied
 * @returns {{steps:{key:string, op:string, targetId:string, index?:number, saveKey?:string}[],
 *   waiting:{targetId:string, for:string}[]}}
 */
export function planResolution(card, settings, done = []) {
  const doneSet = new Set(done);
  const steps = [], waiting = [];
  const add = (op, targetId, extra = {}) => {
    const key = [op, targetId, extra.index ?? extra.saveKey ?? ""].join(":");
    if (!doneSet.has(key)) steps.push({ key, op, targetId, ...extra });
  };
  const on = s => s === "auto";

  for (const t of card.targets) {
    const hasAttack = card.actionType === "attack" && t.hit !== null && t.hit !== undefined;
    const missed = (hasAttack && (!t.hit || t.critMiss)) || !!t.checkFailed;
    const hasSave = (t.saves?.length ?? 0) > 0;
    const saveRolled = !!t.saveResult;
    const failedSave = saveRolled && !t.saveResult.success;

    // Save requests go out first, unless the attack missed (a Miss imposes nothing).
    if (hasSave && !saveRolled && !missed && on(settings.saves)) {
      // Only one request can be sent without asking which; dc20rpg refuses several at once too.
      if (t.saves.length === 1) add("requestSave", t.id, { saveKey: t.saves[0].key });
      waiting.push({ targetId: t.id, for: "save" });
    }

    // Damage: from an Attack right away; from a Save-only action after the Save.
    const damageWaits = !hasAttack && hasSave && !saveRolled;
    if (on(settings.damage) && !missed) {
      if (damageWaits) { if (t.damage.some(d => d.value > 0)) waiting.push({ targetId: t.id, for: "save before damage" }); }
      else for (const d of t.damage) if (d.value > 0) add("applyDamage", t.id, { index: d.index });
    }

    // Healing never needs a Save; a missed healing attack doesn't happen in practice.
    if (on(settings.healing) && !missed) for (const h of t.healing) if (h.value > 0) add("applyHealing", t.id, { index: h.index });

    // Conditions and effects: after a failed Save, on a Hit when there's no Save, or straight away
    // when the action has neither (a buff, say).
    if (on(settings.conditions)) {
      const lands = hasSave ? failedSave : !missed;
      if (lands) {
        const failDegree = failedSave ? t.saveResult.degree : 0;
        for (const s of t.statuses ?? []) {
          if (s.failBy && failDegree * 5 < s.failBy) continue;
          add("applyStatus", t.id, { index: s.index });
        }
        for (const e of t.effects ?? []) add("applyEffect", t.id, { index: e.index });
      }
    }
  }
  return { steps, waiting };
}

/** A short line for the chat log about what was applied. */
export function summarizeSteps(steps, nameOf = id => id) {
  const by = {};
  for (const s of steps) (by[s.targetId] ??= []).push(s.op);
  const words = { applyDamage: "damage", applyHealing: "healing", requestSave: "Save requested",
    applyStatus: "condition", applyEffect: "effect" };
  return Object.entries(by).map(([id, ops]) =>
    `${nameOf(id)}: ${[...new Set(ops)].map(o => words[o] ?? o).join(", ")}`).join("; ");
}
