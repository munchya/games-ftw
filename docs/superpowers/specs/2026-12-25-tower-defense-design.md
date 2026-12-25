# Midnight Kitchen (tower defense): Design

Status: base design approved 2026-12-25. Changed the same day at the user's request: 3D instead of 2D,
and the Midnight Kitchen theme. The revised document awaits their review. Items marked (call) are the builder's choices, not the user's.

## Intent
A small, polished 3D tower defense game that runs in the browser and can be played from a link.
The user has not said who it is for or whether it will be published; "browser for now" means
other platforms may follow.

## Theme
Midnight on a kitchen counter. Bugs follow a trail of spilled syrup toward the last slice of cake.
Moonlight from a window, a warm glow from the open fridge, plates and mugs as scenery. Funny, not gross.

| Role | In the game | | Role | In the game |
|---|---|---|---|---|
| Arrow | Toothpick Launcher | | Normal | Ant |
| Cannon | Popcorn Popper | | Fast | Cockroach |
| Frost | Ice Cube Tray | | Armored | Beetle |
| Sniper | Chili Blowgun | | Swarm | Fruit fly |
| | | | Boss | Rat |

Lives are bites of cake: the slice visibly shrinks as they are lost. Gold is shown as crumbs.
(Crumbs, bites and the visible shrinking are calls.)

## Goals
- **Map:** one 3D counter seen from a tilted camera the player can rotate and zoom; fixed winding
  path; build on open tiles beside it.
- **Goal of play:** survive 20 waves with 20 lives. A leaked enemy costs 1 life, a boss 5.
- **Towers:** Arrow (cheap, fast), Cannon (hits groups), Frost (slows), Sniper (long range,
  strong against armor). Each has two upgrades.
- **Enemies:** normal, fast, armored, swarm, and a boss every 10 waves (waves 10 and 20).
- **Money:** gold from kills, a bonus for starting a wave early, 70% back when selling.
- **Controls:** click a tile, pick a tower, see its range before buying. Pause and 2x speed.
- **Look and sound:** chunky low-poly models built in code, punchy hit effects, sound; no model,
  image or audio files.
- **Saving:** best result kept in the browser.

## Non-goals (first version)
Accounts, multiplayer, story, level editor, extra maps, desktop or phone packaging.

## Anti-goals
- A game that works but is not fun: one tower that always wins, or waves that never threaten.
- Game rules tangled with drawing code, which would make other platforms or maps a rewrite.
- 3D that gets in the way: unclear tiles, enemies hidden behind scenery, or a camera that gets lost.

## Approaches
1. **TypeScript + Three.js, built with Vite (chosen, call).** Light, runs in the browser, full control
   of the look. We write our own loop, effects and controls.
2. **Babylon.js.** More built in (physics, GUI, inspector), but heavier than one small map needs.
3. **Godot or Unity web export.** A visual editor and native exports, but bigger downloads and a
   separate toolchain.

The user chose 3D and the theme; the library is the builder's call.

## Constraints
- Rules live in a simulation module with no browser APIs, advanced in fixed time steps.
- Randomness, if any, is seeded so tests are repeatable.
- Tower, enemy, wave and map numbers live in data files, so balancing needs no logic changes.

## Left to the builder
Exact numbers, map shape, model details, colors, sounds, and layout of the side panel.
