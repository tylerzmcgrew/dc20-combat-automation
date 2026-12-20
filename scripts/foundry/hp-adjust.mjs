/**
 * DAS-style quick Health change: right-click a portrait (action bar, party, turn order strip) to damage
 * or heal it. Uses dc20rpg's own quick damage / healing, so Temp HP, max HP and dying work as usual.
 */
import { t } from "../constants.mjs";

export async function adjustHP(actor, name = actor?.name) {
  if (!actor?.isOwner) return;
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const choice = await foundry.applications.api.DialogV2.wait({
    window: { title: t("HPAdjust.Title", { name }), icon: "fa-solid fa-heart-pulse" },
    classes: ["dc20ca-hp-adjust"],
    position: { width: 320 },
    content: `<label class="amount">${t("HPAdjust.Amount")}
      <input type="number" name="amount" min="1" step="1" value="" autofocus></label>
      <p class="hint">${esc(t("HPAdjust.Hint"))}</p>`,
    buttons: [
      { action: "damage", label: t("HPAdjust.Damage"), icon: "fa-solid fa-burst", default: true,
        callback: (_e, b) => ({ kind: "damage", n: b.form.elements.amount.valueAsNumber }) },
      { action: "heal", label: t("HPAdjust.Heal"), icon: "fa-solid fa-heart",
        callback: (_e, b) => ({ kind: "heal", n: b.form.elements.amount.valueAsNumber }) }
    ],
    rejectClose: false
  }).catch(() => null);
  const n = Math.floor(Number(choice?.n));
  if (!choice || !(n > 0)) return;
  const Target = window.DC20?.DC20Target;
  if (choice.kind === "damage") await Target.quickApplyDamageFor(actor, { value: n, source: t("HPAdjust.Damage"), type: "true" });
  else await Target.quickApplyHealingFor(actor, { value: n, source: t("HPAdjust.Heal"), type: "heal" });
}
