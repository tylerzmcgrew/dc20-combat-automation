/**
 * DAS-style turn focus: when one of your combatants' turns starts, its token is selected and the view
 * centres on it. Players: their own combatants. The GM: NPC turns, all turns, or none (setting).
 */
import { setting } from "./settings.mjs";

export function initTurnFocus() {
  Hooks.on("updateCombat", (combat, changes) => {
    if (!("turn" in changes) && !("round" in changes)) return;
    // Let the turn change land everywhere first.
    setTimeout(() => focus(combat), 150);
  });
  Hooks.on("combatStart", combat => setTimeout(() => focus(combat), 150));
}

function focus(combat) {
  if (!combat?.started || combat !== game.combat) return;
  const c = combat.combatant;
  const tk = c?.token?.object;
  if (!tk || tk.document.parent !== canvas.scene || !wants(c)) return;
  tk.control({ releaseOthers: true });
  canvas.animatePan({ x: tk.center.x, y: tk.center.y, duration: 300 });
}

function wants(c) {
  if (game.user.isGM) {
    const mode = setting("gmTurnFocus");
    if (mode === "everyTurn") return true;
    return mode === "npc" && !c.actor?.hasPlayerOwner;
  }
  return setting("turnFocus") && !!c.actor?.isOwner;
}
