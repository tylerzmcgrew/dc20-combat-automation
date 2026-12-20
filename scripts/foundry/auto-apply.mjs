/**
 * Applies roll card results automatically (the active GM's client does the work).
 * When a dc20rpg roll card renders with its targets worked out, the planner decides what to apply;
 * the card's flags remember what was done, so re-renders and reloads never apply anything twice.
 */
import { MODULE_ID, log, t } from "../constants.mjs";
import { planResolution, summarizeSteps } from "../rules/index.mjs";
import { setting, resolveSettings } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { reactToDamage, reactionGateFor } from "./reactions.mjs";
import { afterDice } from "./compat.mjs";

const running = new Map();   // message id -> promise, so one card is handled one step at a time
const gatesPassed = new Set();
const gateDone = id => gatesPassed.add(id);
let readyAt = Date.now();

export function initAutoApply() {
  readyAt = Date.now();
  Hooks.on("renderChatMessageHTML", message => {
    if (!game.users.activeGM?.isSelf || !setting("autoApply")) return;
    if (!dc20.isTargetedRollCard(message)) return;
    const flags = message.flags?.[MODULE_ID] ?? {};
    // Only cards made since this GM loaded, or ones still waiting on a Save.
    if (message.timestamp < readyAt - 2000 && !flags.pending) return;
    queue(message);
  });
}

function queue(message) {
  const prev = running.get(message.id) ?? Promise.resolve();
  const next = prev.then(() => resolveCard(message)).catch(err => console.error(`${MODULE_ID} |`, err));
  running.set(message.id, next);
  next.finally(() => { if (running.get(message.id) === next) running.delete(message.id); });
}

async function resolveCard(message) {
  let flags = message.flags?.[MODULE_ID] ?? {};
  if (flags.spellDuel) return;
  await afterDice(message);   // Dice So Nice: apply after the dice land, so the result isn't given away
  // Wait for the Reaction prompts this card started (Spell Duel, Parry, Protect...).
  const gate = gatesPassed.has(message.id) ? null : reactionGateFor(message.id);
  if (gate) {
    const r = await gate;
    gateDone(message.id);
    if (r.duel) {   // Someone duels the spell: the GM settles it and uses the card's buttons.
      await message.setFlag(MODULE_ID, "spellDuel", true);
      ChatMessage.create({ content: `<p class="dc20ca-summary"><i class="fa-solid fa-hand-sparkles"></i> ${t("SpellDuelHold", { name: message.system.name ?? "" })}</p>`,
        whisper: ChatMessage.getWhisperRecipients("GM"), speaker: { alias: "DC20 Combat Automation" } });
      return;
    }
    if (r.used) {   // A Reaction may have changed a Defense or damage: let the card work it out again.
      await new Promise(res => setTimeout(res, 1500));
      ui.chat.updateMessage(message);
      return;       // the re-render runs this again, with fresh numbers and no gate
    }
  }
  message = game.messages.get(message.id) ?? message;
  flags = message.flags?.[MODULE_ID] ?? {};
  const done = new Set(flags.done ?? []);
  const card = dc20.cardModel(message);
  const { steps, waiting } = planResolution(card, resolveSettings(), done);
  const pending = waiting.length > 0;
  if (!steps.length) {
    if (!!flags.pending !== pending) await message.setFlag(MODULE_ID, "pending", pending);
    return;
  }

  // Mark first, so a re-render while we work doesn't start the same steps again.
  for (const s of steps) done.add(s.key);
  await message.update({ [`flags.${MODULE_ID}`]: { done: [...done], pending } });

  const saveRequests = [];
  for (const s of steps) {
    try {
      switch (s.op) {
        case "applyDamage": {
          const r = await dc20.applyDamage(message, s.targetId, s.index);
          if (r?.value > 0) reactToDamage(message, s.targetId, r);
          break;
        }
        case "applyHealing": await dc20.applyHealing(message, s.targetId, s.index); break;
        case "applyStatus": await dc20.applyStatus(message, s.targetId, s.index); break;
        case "applyEffect": await dc20.applyEffect(message, s.targetId, s.index); break;
        // Save requests go out together so every player gets theirs at once.
        case "requestSave": saveRequests.push(dc20.requestSave(message, s.targetId, s.saveKey)); break;
      }
    } catch (err) {
      console.error(`${MODULE_ID} | step ${s.key} failed`, err);
    }
  }

  const applied = steps.filter(s => s.op !== "requestSave");
  if (applied.length && setting("summary")) {
    const nameOf = id => card.targets.find(x => x.id === id)?.name ?? id;
    ChatMessage.create({
      content: `<p class="dc20ca-summary"><i class="fa-solid fa-wand-magic-sparkles"></i> ${t("Summary", { name: message.system.name ?? "" })} ${summarizeSteps(applied, nameOf)}</p>`,
      whisper: ChatMessage.getWhisperRecipients("GM"), speaker: { alias: "DC20 Combat Automation" }
    });
  }
  log(`card ${message.id}:`, steps.map(s => s.key).join(", "), pending ? "(waiting on Saves)" : "");
  // Not awaited: the card re-renders when each Save comes in, and that runs the next steps.
  for (const p of saveRequests) p.catch(err => console.error(`${MODULE_ID} | save request failed`, err));
}
