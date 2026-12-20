/**
 * Working alongside the other modules a DC20 table runs (the ones in the GM's DC20 worlds):
 * Dice So Nice, Carousel Combat Tracker, Pazindor's Token Hotbar, DC20 V0.10.5 Token Improvements,
 * Sephral's Token Tooltips. Only module ids and their public APIs are used here.
 */
export const DSN = "dice-so-nice";
export const CAROUSEL = "combat-tracker-dock";
export const TOKEN_HOTBAR = "pazindor-token-hotbar";
export const TOKEN_IMPROVEMENTS = "dc20-token-improvements";
export const TOOLTIPS = "sephrals-token-tooltips";

export const isActive = id => !!game.modules.get(id)?.active;

/** Resolves once Dice So Nice has finished showing this card's dice (at once without it; 15 s at most). */
export async function afterDice(message) {
  const wait = isActive(DSN) && game.dice3d?.waitFor3DAnimationByMessageID;
  if (!wait || !message?.id || (!message.rolls?.length && !message._dice3danimating)) return;
  try {
    await Promise.race([game.dice3d.waitFor3DAnimationByMessageID(message.id), new Promise(r => setTimeout(r, 15000))]);
  } catch { /* the dice failing to show must not stop the automation */ }
}

/** Where Sephral's Token Tooltips puts its token tooltip ("right", "above", "below"), or null. */
export function tooltipSide() {
  if (!isActive(TOOLTIPS)) return null;
  try { return game.settings.get(TOOLTIPS, "position"); } catch { return "right"; }
}
