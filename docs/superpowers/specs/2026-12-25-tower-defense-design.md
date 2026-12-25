# Tower Defense: Design

Status: approved in conversation, 2026-12-25. Items marked (call) are the builder's choices, not the user's.

## Intent
A small, polished tower defense game that runs in the browser and can be played from a link.
The user has not said who it is for or whether it will be published; "browser for now" means
other platforms may follow.

## Goals
- **Map:** one screen, top-down, fixed winding path; build on open tiles beside it.
- **Goal of play:** survive 20 waves with 20 lives. A leaked enemy costs 1 life, a boss 5.
- **Towers:** Arrow (cheap, fast), Cannon (hits groups), Frost (slows), Sniper (long range,
  strong against armor). Each has two upgrades.
- **Enemies:** normal, fast, armored, swarm, and a boss every 10 waves (waves 10 and 20).
- **Money:** gold from kills, a bonus for starting a wave early, 70% back when selling.
- **Controls:** click a tile, pick a tower, see its range before buying. Pause and 2x speed.
- **Look and sound:** clean colorful shapes, punchy hit effects, sound; no artwork files.
- **Saving:** best result kept in the browser.

## Non-goals (first version)
Accounts, multiplayer, story, level editor, extra maps, desktop or phone packaging.

## Anti-goals
- A game that works but is not fun: one tower that always wins, or waves that never threaten.
- Game rules tangled with drawing code, which would make other platforms or maps a rewrite.

## Approaches
1. **TypeScript + Canvas 2D, built with Vite (chosen, call).** Small, loads fast, rules testable
   without a browser. We write our own loop and effects.
2. **Phaser.** Ready-made scenes, input and audio, but a large dependency for one screen of shapes.
3. **Godot web export.** Good editor and native exports, but a heavier download and a separate toolchain.

The user approved the browser game; the technology is the builder's call.

## Constraints
- Rules live in a simulation module with no browser APIs, advanced in fixed time steps.
- Randomness, if any, is seeded so tests are repeatable.
- Tower, enemy, wave and map numbers live in data files, so balancing needs no logic changes.

## Left to the builder
Exact numbers, map shape, colors, sounds, and layout of the side panel.
