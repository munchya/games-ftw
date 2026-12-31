import type { RecipeId } from '../data/recipes';

/** Drawings for the recipe cards, 120 by 84, all with the same ink. */
const flame = (x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y}) scale(${size})"><path fill="#f4691e" d="M0 0C-13-2-13-15-6-22c0 5 3 6 4 4 1-6-2-10 3-17 1 9 12 14 11 25C12-3 7 0 0 0Z"/><path fill="#ffd34d" stroke="none" d="M1-2C-5-3-5-9-1-13c1 3 5 5 5 8 0 2-1 3-3 3Z"/></g>`;
const ant = (x: number, y: number) =>
  `<g transform="translate(${x} ${y})"><path fill="none" d="M-5 5l-4 6M0 5v7M5 5l4 6M10-5l5-6"/><circle fill="#6a3a5c" cx="-8" r="7"/><circle fill="#6a3a5c" cx="2" r="4.5"/><circle fill="#6a3a5c" cx="11" cy="-1" r="6"/><circle fill="#fff" cx="13" cy="-2" r="1.6" stroke="none"/></g>`;
const coin = (x: number, y: number) => `<circle fill="#ffc83d" cx="${x}" cy="${y}" r="7"/><path fill="none" stroke-width="2" d="M${x - 2.5} ${y}h5"/>`;
const knife = `<path fill="#dfe6ee" d="M-5 6V-34C2-32 6-20 6 6Z"/><rect fill="#b4552d" x="-6" y="6" width="13" height="25" rx="4"/><path fill="none" stroke-width="2" d="M.5 13v2M.5 21v2"/>`;

const ART: Record<RecipeId, string> = {
  butter: `${flame(38, 82, 0.75)}${flame(60, 84, 0.9)}${flame(82, 82, 0.75)}<path fill="#4b5163" d="M20 42h80l-6 15a8 8 0 0 1-7 4H33a8 8 0 0 1-7-4Z"/><path fill="none" stroke-width="7" d="M100 45l15-7"/><path fill="#ffe08a" d="M36 42c0-6 10-5 12-9h27c2 5 12 3 12 9Z"/><path fill="#fff1b8" d="M46 18l22-5 10 8v14l-22 4-10-7Z"/><path fill="none" d="M46 18l10 7 22-4M56 25v14"/>`,
  split: `<path fill="none" stroke="#d8443a" stroke-dasharray="3 6" d="M60 42 88 23M60 42 88 62"/><path fill="#f3cd88" d="M6 38h48l8 4-8 4H6Z"/><path fill="#f3cd88" d="M58 38 80 21l6-1-4 6-20 15ZM58 46l22 17 6 1-4-6-20-15Z"/>${ant(101, 20)}${ant(101, 64)}`,
  brittle: `<path fill="#a9ddf7" d="M34 24 62 12l28 12v36L62 74 34 60Z"/><path fill="#d8f2ff" d="M34 24 62 12l28 12-28 12Z"/><path fill="none" d="M62 36v38"/><path fill="none" stroke="#fff" stroke-width="4" d="M48 33l7 11-9 6 8 14"/><path fill="none" stroke-width="2" d="M48 33l7 11-9 6 8 14M72 36l5 10-6 7"/><path fill="#d8f2ff" d="M14 60l8-6 6 8-7 7ZM98 64l9-5 5 9-9 5ZM100 22l8-4 3 8-7 3Z"/>`,
  burn: `${flame(28, 54, 0.95)}${flame(52, 46, 1.1)}${flame(78, 44, 0.9)}<path fill="#e8301c" d="M18 58c14 14 44 16 66-4 6-6 13-8 18-6-2 24-28 36-52 32C32 77 20 68 18 58Z"/><path fill="none" stroke="#ff9a86" d="M36 69c14 5 32 2 44-7"/><path fill="#4f9a2c" d="M92 46c2-7 14-6 15 3-4 5-12 5-15-3Z"/><path fill="none" stroke-width="5" d="M104 43c2-6 5-9 10-10"/>`,
  kettle: `<path fill="none" stroke="#7fb4d8" d="M20 14c-5 5 5 8 0 14M10 18c-4 4 4 6 0 10"/><path fill="none" stroke-width="6" d="M44 32c0-26 40-26 40 0"/><path fill="#2f8fa0" d="M34 44 18 32l-6 4 20 27Z"/><path fill="#36a7b8" d="M34 72c-6-22 4-42 30-42s36 20 30 42Z"/><path fill="none" stroke="#a7e8f0" d="M44 56c0-9 4-15 11-17"/><rect fill="#2f8fa0" x="30" y="70" width="68" height="7" rx="3.500"/><circle fill="#ffc83d" cx="64" cy="27" r="5"/>`,
  tooth: `<path fill="none" stroke-width="6" stroke="#3b2416" d="M60 44v36"/><path fill="none" stroke-width="2.500" stroke="#fff6e4" d="M60 60v19"/><circle fill="#ff7ab8" cx="60" cy="32" r="25"/><path fill="none" stroke="#fff" stroke-width="5" d="M60 32c0-6 9-5 9 2 0 10-17 10-18-2-1-14 20-18 27-5"/><path fill="none" stroke="#f0459a" d="M20 24h-10M24 40l-9 4M26 10l-7-5M100 24h10M96 40l9 4M94 10l7-5"/>`,
  tips: `<path fill="#d8eef5" d="M40 26h40v6c8 4 10 10 10 18v22a8 8 0 0 1-8 8H38a8 8 0 0 1-8-8V50c0-8 2-14 10-18Z"/>${coin(44, 70)}${coin(60, 71)}${coin(76, 70)}${coin(51, 60)}${coin(68, 60)}${coin(60, 50)}<rect fill="none" x="36" y="22" width="48" height="8" rx="4"/>${coin(60, 9)}<path fill="none" stroke="#c98a10" stroke-width="2.500" d="M44 6l-5-3M76 6l5-3M46 15h-6M74 15h6"/>`,
  slice: `<ellipse fill="#cfe0f2" cx="60" cy="72" rx="50" ry="9"/><path fill="#7a4128" d="M20 42 98 34v34L20 70Z"/><path fill="#fff3df" stroke="none" d="M21 53l76-6v5l-76 6Z"/><path fill="#ff9cc2" d="M20 44C34 26 66 14 88 18c6 2 10 8 10 18l-8 1c-2 8-9 8-10 1l-14 2c-1 9-10 9-11 1l-13 1c-2 7-9 6-10 1Z"/><circle fill="#e0202c" cx="74" cy="14" r="8"/><path fill="none" d="M75 7c0-4 3-6 7-6"/>`,
  arms: `<circle fill="#ffe3a8" cx="60" cy="42" r="39" stroke-dasharray="5 6"/><circle fill="#fff3d0" stroke-width="2" cx="60" cy="42" r="23"/><path fill="none" stroke="#d8443a" d="M60 14V5M56 9l4-5 4 5M60 70v9M56 75l4 5 4-5M32 42h-9M27 38l-5 4 5 4M88 42h9M93 38l5 4-5 4"/><path fill="#c8201a" d="M49 38h22v16H49Z"/><path fill="#ffc83d" d="M46 54h28v6H46ZM49 38l3-8h16l3 8Z"/>`,
  knives: `<g transform="translate(60 48) rotate(-38)">${knife}</g><g transform="translate(60 48) rotate(38) scale(-1 1)">${knife}</g><path fill="#ffc83d" stroke-width="2" d="M60 1l2.500 6.500L69 10l-6.500 2.500L60 19l-2.500-6.500L51 10l6.500-2.500ZM16 28l2 4 4 2-4 2-2 4-2-4-4-2 4-2ZM104 28l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z"/>`,
};

export function recipeArt(id: RecipeId): HTMLElement {
  const box = document.createElement('span');
  box.className = 'art';
  box.innerHTML = `<svg viewBox="0 0 120 84" aria-hidden="true" stroke="#3b2416" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${ART[id]}</svg>`;
  return box;
}
