import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

// The rules layer must never touch Foundry or dc20rpg, so a system update can't break it.
test("scripts/rules uses no Foundry globals", () => {
  const dir = new URL("../scripts/rules/", import.meta.url);
  for (const f of readdirSync(dir)) {
    const code = readFileSync(new URL(f, dir), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(code, /\b(game|CONFIG|Hooks|canvas|ui|foundry|ChatMessage|fromUuid\w*)\s*[.(]/, f);
    assert.doesNotMatch(code, /from\s+["']\.\.\//, `${f} imports from outside the rules layer`);
  }
});
