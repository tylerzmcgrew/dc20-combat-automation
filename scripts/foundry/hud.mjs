/**
 * The action bar: a bar at the bottom of the screen for the token you control. Portrait, Health, AP pips
 * and other resources, then tabs (Attacks, Spells, Maneuvers, Actions, Features, Items, Reactions) of
 * actions. Actions you can't pay for are greyed out with the reason. Click uses the action (targeting
 * first when it needs targets), Shift-click quick-rolls, right-click opens the item.
 */
import { MODULE_ID, t } from "../constants.mjs";
import { affordability, hudTab } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { useItem } from "./targeting.mjs";

const TABS = ["attacks", "spells", "maneuvers", "actions", "features", "items", "reactions"];
const lastTab = new Map();   // actor id -> tab
let el = null;
let token = null;

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

function currentToken() {
  const tk = canvas.tokens?.controlled?.[0];
  return tk?.actor?.isOwner ? tk : null;
}

function groups(actor) {
  const out = Object.fromEntries(TABS.map(k => [k, []]));
  for (const item of actor.items) {
    if (!item.system?.usable) continue;
    const data = dc20.barItemOf(item);
    const tab = hudTab(data);
    if (tab) out[tab].push(data);
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.costs.ap - b.costs.ap) || a.name.localeCompare(b.name));
  return out;
}

function costLabel(costs) {
  const short = { ap: "AP", stamina: "SP", mana: "MP", grit: "Grit", health: "HP" };
  return Object.entries(costs).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${short[k]}`).join(", ");
}

function reasonFor(missing) {
  const names = { ap: "AP", stamina: "SP", mana: "MP", grit: "Grit", health: "HP", charges: t("Charges") };
  return missing.map(m => m.key === "charges" ? t("NoCharges") : t("NotEnough", { res: names[m.key], need: m.need, have: m.have })).join("<br>");
}

function pips(value, max, cls) {
  let html = "";
  for (let i = 0; i < max; i++) html += `<span class="pip ${cls} ${i < value ? "full" : ""}"></span>`;
  return html;
}

function render() {
  token = currentToken();
  if (!el) return;
  const show = setting("actionBar") && token;
  el.hidden = !show;
  document.body.classList.toggle("dc20ca-bar-on", !!show && setting("hideHotbar"));
  if (!show) return;

  const actor = token.actor;
  const res = dc20.resourcesOf(actor);
  const values = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.value]));
  const noAP = dc20.cannotSpendAP(actor);
  const g = groups(actor);
  const available = TABS.filter(k => g[k].length);
  let tab = lastTab.get(actor.id);
  if (!available.includes(tab)) tab = available[0] ?? "attacks";

  const extra = [["mana", "MP"], ["stamina", "SP"], ["grit", "Grit"]]
    .filter(([k]) => res[k].max > 0)
    .map(([k, label]) => `<span class="res ${k}" data-tooltip="${label}">${label} ${res[k].value}/${res[k].max}</span>`).join("");

  const cells = (g[tab] ?? []).map(d => {
    const pay = affordability(d.costs, values, d.charges, { noAP });
    const tip = `<strong>${esc(d.name)}</strong>${d.hasCost ? `<br>${costLabel(d.costs)}` : ""}`
      + (d.defense ? `<br>${d.bonus >= 0 ? "+" : ""}${d.bonus} vs ${d.defense === "area" ? "AD" : "PD"}` : "")
      + (pay.ok ? "" : `<br><em>${reasonFor(pay.missing)}</em>`);
    return `<button type="button" class="cell ${pay.ok ? "" : "unpayable"}" data-item-id="${d.id}" data-tooltip="${esc(tip)}">
      <img src="${esc(d.img)}" alt="">${d.costs.ap ? `<span class="ap">${d.costs.ap}</span>` : ""}
      <span class="name">${esc(d.name)}</span></button>`;
  }).join("");

  el.innerHTML = `
    <div class="who">
      <img src="${esc(token.document.texture.src)}" alt="">
      <div class="info"><strong>${esc(token.name)}</strong>
        <span class="hp">${t("HP")} ${res.health.value}/${res.health.max}</span>
        <span class="aps" data-tooltip="${t("AP")} ${res.ap.value}/${res.ap.max}${noAP ? `<br>${t("NoAP")}` : ""}">${pips(res.ap.value, res.ap.max, "ap")}</span>
        <span class="extra">${extra}</span></div>
    </div>
    <div class="main">
      <nav class="tabs">${available.map(k => `<a data-tab="${k}" class="${k === tab ? "active" : ""}">${t(`Tab.${k}`)}</a>`).join("")}</nav>
      <div class="cells">${cells || `<span class="empty">${t("NoActions")}</span>`}</div>
    </div>`;
}

const rerender = foundry.utils.debounce(render, 50);

function onClick(ev) {
  const tabEl = ev.target.closest("[data-tab]");
  if (tabEl && token) { lastTab.set(token.actor.id, tabEl.dataset.tab); return render(); }
  const cell = ev.target.closest("[data-item-id]");
  if (!cell || !token) return;
  const item = token.actor.items.get(cell.dataset.itemId);
  if (item) useItem(token, item, ev);
}

function onContext(ev) {
  const cell = ev.target.closest("[data-item-id]");
  if (!cell || !token) return;
  ev.preventDefault();
  token.actor.items.get(cell.dataset.itemId)?.sheet.render(true);
}

export function initHud() {
  el = document.createElement("section");
  el.id = "dc20ca-bar";
  el.hidden = true;
  const hotbar = document.getElementById("hotbar");
  if (hotbar?.parentElement) hotbar.parentElement.insertBefore(el, hotbar);
  else document.body.append(el);
  el.addEventListener("click", onClick);
  el.addEventListener("contextmenu", onContext);

  const mine = doc => token && (doc === token.actor || doc?.parent === token.actor || doc?.actor === token.actor);
  Hooks.on("controlToken", rerender);
  Hooks.on("canvasReady", rerender);
  for (const h of ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "deleteActiveEffect", "updateActiveEffect"]) {
    Hooks.on(h, doc => { if (mine(doc)) rerender(); });
  }
  Hooks.on("updateToken", doc => { if (token && doc.id === token.id) rerender(); });
  Hooks.on("updateCombat", rerender);
  render();
}

export const refreshHud = rerender;
