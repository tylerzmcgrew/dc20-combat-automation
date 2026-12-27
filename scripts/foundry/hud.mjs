/**
 * The action bar, BG3 / DAS style, for the token you control: a round portrait with Health, the AP pips
 * and other resources above a two-row grid of actions, pill tabs below, and an End Turn button.
 * Actions you can't take are greyed out with the reason in the tooltip (not enough AP, not your turn...).
 * Click uses the action (targeting first when it needs targets), Shift-click quick-rolls,
 * right-click opens the item, Shift-right-click puts it on (or takes it off) the Custom tab, keys 1-0 use the first ten actions of the tab.
 */
import { MODULE_ID, t } from "../constants.mjs";
import { affordability, hudTab, toggleFavorite, favoritesOf } from "../rules/index.mjs";
import { setting } from "./settings.mjs";
import * as dc20 from "./dc20.mjs";
import { useItem, isTargeting } from "./targeting.mjs";
import { isActive, TOKEN_IMPROVEMENTS } from "./compat.mjs";
import { applyScale } from "./ui-scale.mjs";
import { adjustHP } from "./hp-adjust.mjs";
import { weaponSetsOf, swapTo, editSets } from "./weapon-sets.mjs";

const TABS = ["custom", "attacks", "spells", "maneuvers", "actions", "features", "items", "reactions"];
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
// The basic actions row: DC20's own basic action items, always on the bar whatever the tab.
const BASIC = ["dodge", "disengage", "hide", "help", "grapple", "shove", "disarm", "object"];
const FULL = { dodge: "fullDodge", disengage: "fullDisengage" };   // Alt-click
const lastTab = new Map();   // actor id -> tab
let el = null;
let token = null;
let shown = [];              // item ids in the current tab, in order
const FAVORITES = "favorites";   // actor flag: item ids on the Custom tab, in the order they were added

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));

function currentToken() {
  const tk = canvas.tokens?.controlled?.[0];
  return tk?.actor?.isOwner ? tk : null;
}

/** Is it this token's turn? null when there is no started combat. */
export function isTokensTurn(tk) {
  const c = game.combat;
  if (!c?.started) return null;
  return c.combatant?.tokenId === tk?.id;
}

function groups(actor) {
  const out = Object.fromEntries(TABS.map(k => [k, []]));
  for (const item of actor.items) {
    if (!item.system?.usable) continue;
    const data = dc20.barItemOf(item);
    const tab = hudTab(data);
    if (tab) out[tab].push({ ...data, item, tab });
  }
  for (const list of Object.values(out)) list.sort((a, b) => (a.costs.ap - b.costs.ap) || a.name.localeCompare(b.name));
  out.custom = favoritesOf(actor.getFlag(MODULE_ID, FAVORITES), Object.values(out).flat());
  return out;
}

const SHORT = { ap: "AP", stamina: "SP", mana: "MP", grit: "Grit", health: "HP" };
const costLabel = costs => Object.entries(costs).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${SHORT[k]}`).join(" · ");

function reasonsFor(d, pay, turn, tab) {
  const out = pay.missing.map(m => m.key === "charges" ? t("NoCharges") : t("NotEnough", { res: SHORT[m.key], need: m.need, have: m.have }));
  if (turn === false && tab !== "reactions") out.unshift(t("NotYourTurn"));
  return out;
}

function rangeText(d) {
  if (d.rangeType === "area") return t("Range.area");
  if (d.rangeType === "melee") return t("Range.melee", { n: d.ranges.melee });
  if (d.ranges.normal == null) return "";
  return d.ranges.max != null ? t("Range.ranged2", { n: d.ranges.normal, m: d.ranges.max }) : t("Range.ranged", { n: d.ranges.normal });
}

function tooltip(d, reasons, extra = "") {
  const lines = [`<strong>${esc(d.name)}</strong>`];
  const head = [t(`Type.${d.type}`), costLabel(d.costs), rangeText(d)].filter(Boolean).join(" · ");
  if (head) lines.push(head);
  if (d.defense) lines.push(`${d.bonus >= 0 ? "+" : ""}${d.bonus} ${t("VsDefense", { def: d.defense === "area" ? "AD" : "PD" })}`);
  const dmg = dc20.damageTextOf(d.item);
  if (dmg) lines.push(esc(dmg));
  const what = dc20.summaryOf(d.item);
  if (what) lines.push(`<span class="dc20ca-what">${esc(what)}</span>`);
  for (const r of reasons) lines.push(`<span class="dc20ca-no">${esc(r)}</span>`);
  if (extra) lines.push(`<em class="dc20ca-hint">${esc(extra)}</em>`);
  lines.push(`<em class="dc20ca-hint">${t("BarHint")}</em>`);
  return lines.join("<br>");
}

function pips(value, max) {
  let html = "";
  for (let i = 0; i < Math.max(max, value); i++) html += `<span class="pip ${i < value ? "full" : ""}"></span>`;
  return html;
}

function setsHtml(actor) {
  const s = setting("weaponSets") ? weaponSetsOf(actor) : null;
  if (!s) return "";
  return `<div class="sets" aria-label="${t("Sets.Label")}">${s.lists.map((list, n) => {
    const names = list.map(i => esc(i.name)).join(", ") || t("Sets.Empty");
    const tip = [`<strong>${t("Sets.Set", { n: n + 1 })}</strong>${n === s.active ? ` · ${t("Sets.InHand")}` : ""}`, names,
      `<em class="dc20ca-hint">${t(n === s.active || !list.length ? "Sets.HintEdit" : "Sets.HintSwap")}</em>`].join("<br>");
    return `<button type="button" class="set ${n === s.active ? "active" : ""}" data-set="${n}" aria-pressed="${n === s.active}"
      data-tooltip="${esc(tip)}" data-tooltip-direction="UP" data-tooltip-class="dc20ca-tip">
      ${list.slice(0, 2).map(i => `<img src="${esc(i.img)}" alt="">`).join("") || `<i class="fa-solid fa-plus"></i>`}<span class="n">${n ? "II" : "I"}</span></button>`;
  }).join("")}</div>`;
}

/** Swap to the other weapon set (or the one clicked), on your own turn like any other action. */
export function swapSet(to = null) {
  if (!token || !setting("weaponSets")) return;
  if (isTokensTurn(token) === false && !game.user.isGM) return ui.notifications.warn(t("NotYourTurn"));
  // The set lights up at once; the bar is drawn again as the items change hands.
  const buttons = [...el.querySelectorAll(".set")], pick = to ?? buttons.findIndex(b => !b.classList.contains("active"));
  if (buttons[pick]?.querySelector("img")) for (const [n, b] of buttons.entries()) b.classList.toggle("active", n === pick);
  return Promise.resolve(swapTo(token.actor, to)).finally(rerender);
}

function render() {
  token = currentToken();
  if (!el) return;
  const show = setting("actionBar") && token;
  el.hidden = !show;
  document.body.classList.toggle("dc20ca-bar-on", !!show && setting("hideHotbar"));
  if (!show) return;

  const actor = token.actor;
  // Fades when the mouse is elsewhere, but never on your own turn.
  el.style.setProperty("--dc20ca-fade", String((Number(setting("barFade")) || 100) / 100));
  const res = dc20.resourcesOf(actor);
  const values = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, v.value]));
  const noAP = dc20.cannotSpendAP(actor);
  const turn = isTokensTurn(token);
  el.classList.toggle("my-turn", !!turn);
  const g = groups(actor);
  const available = TABS.filter(k => g[k].length);
  let tab = lastTab.get(actor.id);
  if (!available.includes(tab)) tab = available[0] ?? "attacks";
  lastTab.set(actor.id, tab);   // so the first Custom action doesn't pull you off the tab you are on
  const list = g[tab] ?? [];
  shown = list.map(d => d.id);

  const hp = res.health, hpPct = hp.max ? Math.max(0, Math.min(1, hp.value / hp.max)) : 0;
  const chips = [["mana", "MP"], ["stamina", "SP"], ["grit", "Grit"]]
    // Token Improvements swaps Grit for Saving Throw Points: no Grit to show.
    .filter(([k]) => res[k].max > 0 && !(k === "grit" && isActive(TOKEN_IMPROVEMENTS)))
    .map(([k, label]) => `<span class="chip ${k}" data-tooltip="${t(`Res.${k}`)}">${label} <b>${res[k].value}</b>/${res[k].max}</span>`).join("");

  const cells = list.map((d, i) => {
    const pay = affordability(d.costs, values, d.charges, { noAP });
    const reasons = reasonsFor(d, pay, turn, d.tab);
    return `<button type="button" class="cell ${reasons.length ? "unavailable" : ""}" data-item-id="${d.id}"
      data-tooltip="${esc(tooltip(d, reasons))}" data-tooltip-direction="UP" data-tooltip-class="dc20ca-tip">
      <img src="${esc(d.img)}" alt="">${d.costs.ap ? `<span class="ap">${d.costs.ap}</span>` : ""}
      ${i < 10 ? `<span class="key">${KEYS[i]}</span>` : ""}</button>`;
  }).join("");
  const byKey = key => actor.items.find(i => i.type === "basicAction" && i.system?.itemKey === key);
  const basics = setting("basicActionsRow") ? BASIC.map(key => {
    const item = byKey(key);
    if (!item) return "";
    const d = { ...dc20.barItemOf(item), item };
    const pay = affordability(d.costs, values, d.charges, { noAP });
    const reasons = reasonsFor(d, pay, turn, "actions");
    const full = FULL[key] && byKey(FULL[key]);
    const extra = full ? t("AltFull", { name: full.name, ap: dc20.apCostOf(full) }) : "";
    return `<button type="button" class="cell basic ${reasons.length ? "unavailable" : ""}" data-item-id="${d.id}" data-basic="1"
      ${full ? `data-full-id="${full.id}"` : ""} data-tooltip="${esc(tooltip(d, reasons, extra))}" data-tooltip-direction="UP" data-tooltip-class="dc20ca-tip">
      <img src="${esc(d.img)}" alt="">${d.costs.ap ? `<span class="ap">${d.costs.ap}</span>` : ""}</button>`;
  }).join("") : "";
  const filler = Array.from({ length: Math.max(0, 20 - list.length) }, () => `<span class="cell empty"></span>`).join("");

  const combat = game.combat?.started ? game.combat : null;
  const current = combat?.combatant;
  let turnBtn = "";
  if (combat) {
    const mine = turn || (game.user.isGM && current);
    turnBtn = `<button type="button" class="end-turn ${turn ? "mine" : ""}" data-action="endTurn" ${mine ? "" : "disabled"}>
      ${turn ? t("EndTurn") : esc(t("TheirTurn", { name: current?.name ?? "" }))}</button>`;
  }

  el.innerHTML = `
    <div class="portrait" style="--hp:${hpPct}" data-tooltip="${t("HP")} ${hp.value}/${hp.max}<br><em>${t("HPAdjustHint")}</em>">
      <img src="${esc(token.document.texture.src)}" alt=""><span class="hp">${hp.value}/${hp.max}</span>
      <span class="name">${esc(token.name)}</span>
    </div>
    <div class="main">
      <div class="budget">
        <span class="aps ${noAP ? "blocked" : ""}" data-tooltip="${t("AP")} ${res.ap.value}/${res.ap.max}${noAP ? ` · ${t("NoAP")}` : ""}">${pips(res.ap.value, res.ap.max)}</span>
        ${chips}
      </div>
      <div class="row">${setsHtml(actor)}<div class="grid">${cells}${filler}</div>${basics ? `<div class="basics" aria-label="${t("BasicActions")}">${basics}</div>` : ""}</div>
      <nav class="tabs">${available.map(k => `<a data-tab="${k}" class="${k === tab ? "active" : ""}">${t(`Tab.${k}`)}</a>`).join("")}</nav>
    </div>
    ${turnBtn}`;
  applyScale();   // the bar's width changes with what it shows
}

const rerender = foundry.utils.debounce(render, 50);

function use(itemId, ev, basic = false) {
  if (!token) return;
  const item = token.actor.items.get(itemId);
  if (!item) return;
  const tab = basic ? "actions" : hudTab(dc20.barItemOf(item));
  if (isTokensTurn(token) === false && tab !== "reactions" && !game.user.isGM) {
    return ui.notifications.warn(t("NotYourTurn"));
  }
  useItem(token, item, ev);
}

function onClick(ev) {
  const tabEl = ev.target.closest("[data-tab]");
  if (tabEl && token) { lastTab.set(token.actor.id, tabEl.dataset.tab); return render(); }
  if (ev.target.closest("[data-action=endTurn]")) return game.combat?.nextTurn();
  const set = ev.target.closest("[data-set]");
  if (set) return swapSet(Number(set.dataset.set));
  const cell = ev.target.closest("[data-item-id]");
  if (!cell) return;
  // Alt-click on Dodge / Disengage takes the Full version.
  const id = ev.altKey && cell.dataset.fullId ? cell.dataset.fullId : cell.dataset.itemId;
  use(id, ev, !!cell.dataset.basic);
}

/** Puts an action on the character's Custom tab, or takes it off. */
function favorite(actor, id) {
  const { list, added } = toggleFavorite(actor.getFlag(MODULE_ID, FAVORITES), id, new Set(actor.items.map(i => i.id)));
  ui.notifications.info(t(added ? "Custom.Added" : "Custom.Removed", { name: actor.items.get(id)?.name ?? "" }));
  return actor.setFlag(MODULE_ID, FAVORITES, list);
}

function onContext(ev) {
  if (ev.target.closest(".portrait") && token) { ev.preventDefault(); return adjustHP(token.actor, token.name); }
  if (ev.target.closest("[data-set]") && token) { ev.preventDefault(); return editSets(token.actor); }
  const cell = ev.target.closest("[data-item-id]");
  if (!cell || !token) return;
  ev.preventDefault();
  if (ev.shiftKey) return favorite(token.actor, cell.dataset.itemId);
  token.actor.items.get(cell.dataset.itemId)?.sheet.render(true);
}

function onKey(ev) {
  if (!token || el.hidden || ev.ctrlKey || ev.metaKey || ev.altKey || isTargeting()) return;
  const tag = ev.target?.tagName;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(tag) || ev.target?.isContentEditable) return;
  const i = KEYS.indexOf(ev.key);
  if (i < 0) return;
  // The bar owns 1-0 while it shows, so a hidden bar (Pazindor's Token Hotbar) never rolls something too.
  ev.preventDefault();
  ev.stopPropagation();
  if (shown[i]) use(shown[i], ev);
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
  document.addEventListener("keydown", onKey, true);

  const mine = doc => token && (doc === token.actor || doc?.parent === token.actor || doc?.actor === token.actor);
  Hooks.on("controlToken", rerender);
  Hooks.on("canvasReady", rerender);
  for (const h of ["updateActor", "createItem", "updateItem", "deleteItem", "createActiveEffect", "deleteActiveEffect", "updateActiveEffect"]) {
    Hooks.on(h, doc => { if (mine(doc)) rerender(); });
  }
  Hooks.on("updateToken", doc => { if (token && doc.id === token.id) rerender(); });
  for (const h of ["updateCombat", "deleteCombat", "createCombat"]) Hooks.on(h, rerender);
  render();
}

export const refreshHud = rerender;
