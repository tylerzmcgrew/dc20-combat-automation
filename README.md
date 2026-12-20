# DC20 Combat Automation

**0.1.0 (not released yet)** · Foundry VTT V13 / V14 · DC20 system **0.10.7.1**

A Foundry VTT module for the **DC20 RPG** system (`dc20rpg`) that takes the clicking out of combat, in the spirit of the automation modules for D&D 5e. The DC20 system already works out hits against PD and AD, Heavy and Brutal Hits, damage reduction and AP costs; this module applies the results and asks about Reactions.

## Features

- **Apply results automatically.** When a roll card has targets, the GM's client applies damage to targets that were Hit, healing, and conditions and effects, without clicking each button. The DC20 card still shows everything, and the system's HP change message keeps its **Revert** button for undo.
- **Saves.** Each target gets its Save request straight away. When the Save comes back, a failed Save applies the conditions and effects (and Failure (5) ones only when it failed by 5). Save-only spells wait for the Save before damage.
- **Dynamic Attack Saves.** Damage from the Attack lands right away; effects wait for the Save. A Miss imposes nothing.
- **Reaction prompts.** In combat, when a Reaction's trigger happens, the creature's owner gets a pop-up: **Use** or **Skip**. NPC prompts, and prompts for offline players, go to the GM. Use targets the right token and opens DC20's own roll dialog, which spends the AP. Works for:
  - Opportunity Attack (an enemy leaves your Melee Range, counting weapon Reach)
  - Spell Duel (a spell is cast with you within 5 Spaces of the caster or a target; you need as much AP as the spell costs)
  - Parry and Brace (an ally in range is attacked against PD / AD), Side Step, Protect, Endure, Absorb Elements, and any Reaction whose Trigger reads like those.
  How the timing works:
  - **Opportunity Attack:** the move waits while prompts are open, so the attack happens before the enemy leaves Reach. The prompt lets you pick which melee attack to use.
  - **Spell Duel:** DC20's Spell Duel box opens filled in with the caster's Check, Mana and AP. If a duel is fought, the spell's results are not applied; the GM gets a note to settle it.
  - **Other Reactions:** results from the triggering card wait until everyone has answered. If a Reaction was used (Parry, say), the card is worked out again first, so the higher Defense counts.
  - A Reaction counts as used only when its roll card is posted. Closing the roll dialog counts as Skip.
  A creature only gets a prompt if it can see the trigger, isn't Incapacitated and has the AP (or Reaction Points, for Epic and Legendary monsters).
- **Action bar.** A bar at the bottom of the screen for the token you control: portrait, HP, AP pips, MP / SP / Grit, and tabs for Attacks, Spells, Maneuvers, Actions, Features, Items and Reactions. Actions you can't pay for are greyed out, and hovering one says why. Click to use, Shift-click to quick-roll, right-click to open the item. It replaces Foundry's macro bar while it shows (can be switched off per computer).
- **Click to target.** Use an attack or spell with no target picked and the cursor waits for you to click targets on the map. A banner says how many to pick; hovering a token shows your chance to hit its PD or AD (and Heavy / Brutal odds) and a line to it: green in range, yellow at long range (Disadvantage), red out of range. Esc or right-click cancels. When enough targets are picked, DC20's roll dialog opens. Your targets are released after your roll card is posted and when the turn changes.
- **Sustain.** Outside of Combat a creature can only Sustain 1 effect: starting a second ends the first. (DC20 already charges 1 AP per turn and ends Sustained effects on Dazed.)

Every part can be switched off in **Configure Settings → DC20 Combat Automation**.

## Install

Not released yet. When it is, in Foundry's **Add-on Modules** tab, choose **Install Module** and paste:

```
https://github.com/tylerzmcgrew/dc20-combat-automation/releases/latest/download/module.json
```

## How it's built

The DC20 rules live in `scripts/rules/` as plain JavaScript with no Foundry code at all: hits and Heavy/Brutal Hits, damage with Resistances, Vulnerabilities and DR, Saves and degrees of failure, conditions and stacking, AP and Reaction Points, Reaction triggers, Sustain, and the planner that decides what a roll card should apply. A test checks that nothing there touches Foundry.

`scripts/foundry/dc20.mjs` is the only file that knows how the DC20 system stores its data. When DC20 0.11 arrives, that file (and maybe the hooks next to it) is what changes; the rules and their tests stay.

Rules are from DC20 0.10.5, as shipped in the dc20rpg 0.10.7.1 Rules compendium.

### Tests

```bash
./test.sh
```

Uses `node` if it's installed, otherwise Foundry's own runtime (set `FOUNDRY_BIN` to the `foundryvtt` binary if it isn't found).

## License

MIT. All code is written for this module; it ships no art.
