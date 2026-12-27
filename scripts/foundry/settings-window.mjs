/** All of the module's settings in one window with tabs, opened from Foundry's settings. */
import { MODULE_ID, t } from "../constants.mjs";
import { SETTINGS_TABS } from "../rules/index.mjs";

/** Foundry's own form field for a setting, like its settings window makes them. */
function fieldOf(s) {
  const f = foundry.data.fields, common = { required: true, initial: s.default, choices: s.choices };
  const field = s.type === Boolean ? new f.BooleanField({ initial: s.default })
    : s.type === Number ? new f.NumberField({ ...common, ...s.range })
    : new f.StringField(common);
  field.name = s.key;
  field.label = game.i18n.localize(s.name);
  field.hint = game.i18n.localize(s.hint);
  return field;
}

export function settingsWindow() {
  return class CombatSettings extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "dc20ca-settings", tag: "form", classes: ["dc20ca-settings", "standard-form"],
      window: { title: "DC20CA.Settings.Title", icon: "fa-solid fa-swords", resizable: true, contentClasses: ["standard-form"] },
      position: { width: 640, height: 620 },
      form: { handler: CombatSettings.#save, closeOnSubmit: true },
      actions: { defaults: CombatSettings.#defaults }
    };

    tabGroups = { main: null };

    /** The tabs with something this user may change: world settings only for those who can edit them. */
    #tabs() {
      const world = game.user.can("SETTINGS_MODIFY");
      return Object.entries(SETTINGS_TABS).map(([id, { icon, keys }]) => ({ id, icon,
        settings: keys.map(k => game.settings.settings.get(`${MODULE_ID}.${k}`)).filter(s => s && (world || s.scope !== "world") && (game.user.isGM || s.key !== "gmTurnFocus")) }))
        .filter(tab => tab.settings.length);
    }

    async _renderHTML() {
      const tabs = this.#tabs();
      const active = this.tabGroups.main ??= tabs[0]?.id;
      const nav = document.createElement("nav");
      nav.className = "sheet-tabs tabs";
      nav.innerHTML = tabs.map(({ id, icon }) => `<a data-action="tab" data-group="main" data-tab="${id}" class="${id === active ? "active" : ""}">
        <i class="${icon}" inert></i> <span>${t(`Settings.Tab.${id}`)}</span></a>`).join("");
      const sections = tabs.map(({ id, settings }) => {
        const el = document.createElement("section");
        el.className = `tab scrollable ${id === active ? "active" : ""}`;
        el.dataset.group = "main";
        el.dataset.tab = id;
        for (const s of settings) {
          const field = fieldOf(s);
          el.append(field.toFormGroup({ localize: true }, { name: s.key, value: game.settings.get(MODULE_ID, s.key), localize: true }));
        }
        return el;
      });
      const foot = document.createElement("footer");
      foot.className = "form-footer";
      foot.innerHTML = `<button type="button" data-action="defaults"><i class="fa-solid fa-arrow-rotate-left" inert></i> ${t("Settings.Defaults")}</button>
        <button type="submit"><i class="fa-solid fa-floppy-disk" inert></i> ${t("Settings.Save")}</button>`;
      return [nav, ...sections, foot];
    }

    _replaceHTML(result, content) { content.replaceChildren(...result); }

    /** Only what changed is written. */
    static async #save(_event, _form, data) {
      for (const [key, value] of Object.entries(data.object)) {
        if (game.settings.settings.has(`${MODULE_ID}.${key}`) && game.settings.get(MODULE_ID, key) !== value) await game.settings.set(MODULE_ID, key, value);
      }
    }

    /** Puts the defaults in the open tab's fields; nothing is saved until Save. */
    static #defaults() {
      for (const key of SETTINGS_TABS[this.tabGroups.main].keys) {
        const input = this.element.elements[key], s = game.settings.settings.get(`${MODULE_ID}.${key}`);
        if (!input || !s) continue;
        if (input.type === "checkbox") input.checked = s.default; else input.value = s.default;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      ui.notifications.info(t("Settings.DefaultsInfo"));
    }
  };
}
