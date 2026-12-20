/**
 * Sustain rules dc20rpg doesn't do itself. It already asks for 1 AP each turn and ends everything when
 * a creature becomes Dazed; this adds "outside of Combat you can only Sustain 1 effect at a time".
 */
import { sustainEndedByNew } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { t } from "../constants.mjs";

export function initSustain() {
  Hooks.on("updateActor", async (actor, changes) => {
    if (!game.users.activeGM?.isSelf || !setting("oneSustainOutOfCombat")) return;
    const added = Object.keys(changes?.system?.sustain ?? {}).filter(k => !k.startsWith("-="));
    if (!added.length) return;
    const inCombat = !!game.combats.find(c => c.started && c.combatants.some(cb => cb.actor === actor || cb.actorId === actor.id));
    const newest = added.at(-1);
    const others = dc20.sustainedOf(actor).map(s => s.key).filter(k => k !== newest);
    for (const key of sustainEndedByNew(others, inCombat)) await dc20.dropSustain(actor, key, t("SustainOneOutOfCombat"));
  });
}
