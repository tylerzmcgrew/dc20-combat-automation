/**
 * Effects and conditions whose duration has run out end on their own.
 * dc20rpg works out when an effect expires (Foundry's effect registry, which it replaces), but only acts
 * if the effect's "On expiry" is set to Delete, Disable or Run Macro. Left blank (the default for effects
 * made on a sheet), an expired effect just stays. This removes those, with a chat line, on the GM's client.
 */
import { setting } from "./settings.mjs";
import { t } from "../constants.mjs";

export function initDurations() {
  // Called from the module's ready hook: dc20rpg has put its own registry refresh in place by then (at init).
  wrapRegistry();
}

function wrapRegistry() {
  const registry = foundry.documents.ActiveEffect?.registry;
  if (!registry?.refresh || registry.refresh._dc20ca) return;
  const refresh = registry.refresh;
  registry.refresh = async function (event, context) {
    const before = setting("endExpiredEffects") && game.users.activeGM?.isSelf ? [...this] : null;
    const out = await refresh.call(this, event, context);
    if (before) {
      // An effect that left the registry this time expired (or was deleted). Act on the ones the system left alone.
      const left = before.filter(e => !this.has(e) && !e.system?.duration?.expiryAction && !e.disabled
        && e.parent?.effects?.has?.(e.id) && Number.isFinite(e.duration?.remaining) && e.duration.remaining <= 0);
      for (const e of left) await endEffect(e);
    }
    return out;
  };
  registry.refresh._dc20ca = true;
}

async function endEffect(effect) {
  const actor = effect.actor ?? effect.parent;
  try { await effect.delete(); } catch (err) { return console.warn("dc20-combat-automation | could not end effect", err); }
  ChatMessage.create({
    content: `<p class="dc20ca-summary"><i class="fa-solid fa-hourglass-end"></i> ${foundry.utils.escapeHTML(t("EffectEnded", { effect: effect.name, name: actor?.name ?? "" }))}</p>`,
    speaker: ChatMessage.getSpeaker({ actor }), whisper: ChatMessage.getWhisperRecipients("GM")
  });
}
