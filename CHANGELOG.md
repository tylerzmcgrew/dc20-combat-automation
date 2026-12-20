# Changelog

## Unreleased
- First version: automatic damage, healing, Save requests, conditions and effects from roll cards; Reaction prompts (Opportunity Attack, Spell Duel, Parry, Brace, Side Step, Protect, Endure, Absorb Elements and similar); one Sustained effect outside combat.
- Reaction timing: moves are held for Opportunity Attacks (with an attack picker), Spell Duel opens pre-filled and stops the spell's results, and a card's results wait for Reactions and are worked out again if one was used.
- Action bar for the controlled token (tabs, resources, greyed-out actions with reasons) and click-to-target mode with hit chance, range line and banner; targets released after the roll and at turn change.
- DAS-style interface: restyled action bar (Health ring, AP pips, number keys, End Turn, reasons in tooltips), initiative strip, party portraits, floating text over tokens, click an enemy to attack.
- DAS-style Reaction windows: one window per creature with a button per option, countdown, one at a time, hourglass for everyone else; Reactions roll straight away.
- Opportunity Attack hold uses Foundry 14's preMoveToken hook (fixes a stuck move) and refunds DC20 Move Points, so a held move is charged once.
- DC20 rules as a separate, tested layer with no Foundry code.
