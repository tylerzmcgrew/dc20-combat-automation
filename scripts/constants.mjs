export const MODULE_ID = "dc20-combat-automation";
export const SOCKET = `module.${MODULE_ID}`;
export const log = (...a) => console.log(`${MODULE_ID} |`, ...a);
export const t = (key, data) => data ? game.i18n.format(`DC20CA.${key}`, data) : game.i18n.localize(`DC20CA.${key}`);
