/**
 * Two weapon sets, like Baldur's Gate 3: each remembers which Weapons, Shields and Spell Focuses are in hand,
 * and one click (or X) puts one set away and takes out the other through dc20rpg's own equip and unequip, so
 * slots, item macros, Cumbersome's AP and Reload's unloading work as they do on the sheet.
 */
import { MODULE_ID, t } from "../constants.mjs";
import { swapPlan } from "../rules/index.mjs";
import * as dc20 from "./dc20.mjs";

const FLAG = "weaponSets";
const busy = new Set();   // actor uuids mid-swap

const stored = actor => {
  const f = actor.getFlag(MODULE_ID, FLAG) ?? {};
  return { active: f.active === 1 ? 1 : 0, sets: [f.sets?.[0] ?? [], f.sets?.[1] ?? []] };
};
const heldIds = items => items.filter(i => i.system.statuses?.equipped).map(i => i.id);

/** What the bar shows: both sets as items, the one in hand taken from what is really equipped. Null = no sets to show. */
export function weaponSetsOf(actor) {
  if (actor?.type !== "character") return null;
  const items = dc20.handItemsOf(actor);
  const { active, sets } = stored(actor);
  if (items.length < 2 && !sets[1 - active].length) return null;
  const lists = sets.map((ids, i) => i === active ? items.filter(x => x.system.statuses?.equipped)
    : ids.map(id => items.find(x => x.id === id)).filter(Boolean));
  return { active, lists };
}

async function apply(actor, sets, active, to) {
  if (busy.has(actor.uuid)) return false;
  busy.add(actor.uuid);
  try {
    const items = dc20.handItemsOf(actor), byId = new Map(items.map(i => [i.id, i]));
    const plan = swapPlan({ sets, active, to, held: heldIds(items), owned: items.map(i => i.id) });
    const moving = [...plan.off, ...plan.on].map(id => byId.get(id));
    // Cumbersome costs 1 AP to draw or stow: checked for the whole swap first, so it never stops half way.
    const need = moving.filter(i => i.system.properties?.cumbersome?.active).length;
    const have = dc20.cannotSpendAP(actor) ? 0 : dc20.resourcesOf(actor).ap.value;
    if (need > have) { ui.notifications.warn(t("NotEnough", { res: "AP", need, have })); return false; }
    // Together, each to its own slot, so a swap is quick; one by one when AP is spent more than once.
    const run = async jobs => { if (need > 1) for (const j of jobs) await j(); else await Promise.all(jobs.map(j => j())); };
    await run(plan.off.map(id => () => dc20.setEquipped(byId.get(id), false)));
    const free = dc20.freeWeaponSlots(actor);
    await run(plan.on.map(id => byId.get(id)).map(item => {
      const slot = item.system.statuses?.slotLink?.predefined === "weapon" ? free.shift() : null;
      return () => dc20.setEquipped(item, true, slot);
    }));
    await actor.setFlag(MODULE_ID, FLAG, { active: to, sets: plan.sets });
    return true;
  } finally { busy.delete(actor.uuid); }
}

/** Take out set `to` (0 or 1), or the other one. An empty set opens the picker instead of leaving you unarmed. */
export async function swapTo(actor, to = null) {
  const now = weaponSetsOf(actor);
  if (!now || !actor.isOwner) return;
  to ??= 1 - now.active;
  if (to === now.active || !now.lists[to].length) return editSets(actor);
  return apply(actor, stored(actor).sets, now.active, to);
}

/** Choose what goes in each set. */
export async function editSets(actor) {
  const now = weaponSetsOf(actor);
  if (!now || !actor.isOwner) return;
  const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
  const has = now.lists.map(l => new Set(l.map(i => i.id)));
  const box = (i, n) => `<td><input type="checkbox" name="s${n}" value="${i.id}" ${has[n].has(i.id) ? "checked" : ""} aria-label="${esc(i.name)}: ${t("Sets.Set", { n: n + 1 })}"></td>`;
  const picked = await foundry.applications.api.DialogV2.wait({
    window: { title: t("Sets.Title", { name: actor.name }), icon: "fa-solid fa-swords" },
    classes: ["dc20ca-sets"],
    position: { width: 380 },
    content: `<table><thead><tr><th></th>${[0, 1].map(n => `<th>${t("Sets.Set", { n: n + 1 })}${n === now.active ? `<br><small>${t("Sets.InHand")}</small>` : ""}</th>`).join("")}</tr></thead>
      <tbody>${dc20.handItemsOf(actor).map(i => `<tr><th><img src="${esc(i.img)}" alt=""> ${esc(i.name)}</th>${box(i, 0)}${box(i, 1)}</tr>`).join("")}</tbody></table>`,
    buttons: [{ action: "save", label: t("Sets.Save"), icon: "fa-solid fa-check", default: true,
      callback: (_e, b) => [0, 1].map(n => [...b.form.querySelectorAll(`[name=s${n}]:checked`)].map(x => x.value)) }],
    rejectClose: false
  }).catch(() => null);
  if (!Array.isArray(picked)) return;
  const max = dc20.weaponSlotCount(actor);
  if (picked.some(l => l.length > max)) return ui.notifications.warn(t("Sets.TooMany", { max }));
  // Same set in hand, with what was ticked for it: whatever changed is put away or taken out.
  return apply(actor, picked, null, now.active);
}
