import * as THREE from 'three';
import { BOARDS, GOGGLES, HELMETS, JACKETS as MAKERS, SKIS } from '../data/brands';
import type { BodyName } from './bodies';

/** What someone wears for skiing. In winter clothes the jacket is a coat, and the helmet a hat. */
export interface Clothes {
  jacket: THREE.Color;
  /** The other color of the jacket. */
  second: THREE.Color;
  trousers: THREE.Color;
  helmet: THREE.Color;
  boot: THREE.Color;
  pole: THREE.Color;
  /** How the two colors of the jacket are cut: 0, 1 or 2. */
  style: number;
  /** Which design each thing has, counted in its list of brands. */
  ski: number;
  board: number;
  goggles: number;
  shell: number;
  maker: number;
  /** Which of the race numbers they wear over the jacket. */
  bib?: number;
  /** Meters of ski, if it isn't an everyday one. */
  long?: number;
}
/** Everything that can be seen of a person apart from how they move. */
export interface Look extends Clothes {
  id: number;
  body: BodyName;
  /** Counted in the lists below. */
  skin: number;
  hair: number;
  /** How large they are next to the player; children are much smaller. */
  size: number;
  /** Clothes of real gold, for celebrities. */
  gold?: boolean;
  /** In a suit for cross-country trails, with the skis for it. The jacket and the trousers are the two halves of the suit. */
  nordic?: boolean;
  /** In a tight race suit, which `putOn` paints. A `style` of 10 covers the helmet in small mirrors. */
  race?: boolean;
  /** In a ski jacket, a hat and winter boots, without skis. */
  crew?: boolean;
  /** The player, who has the most detail. */
  you?: boolean;
}

const colors = (...hex: number[]) => hex.map(c => new THREE.Color(c));
export const SKINS = colors(0xd9a07f, 0xc98a6b, 0xb37450, 0x8d5638, 0x5e3826, 0xe3b294);
export const HAIR = colors(0x2a1c14, 0x4c3220, 0x8a6238, 0xb98f55, 0x14110f, 0x7a3b20);
const JACKETS = colors(0xc22a5c, 0xe09a0c, 0x33318f, 0x187c6d, 0xc4441f, 0x2a68b8, 0x628f1c, 0xdcd8cd, 0x742a6c, 0x1d3150, 0xcf7a9b, 0x2f8fae);
const SECOND = colors(0x23262e, 0x23262e, 0xd9dbe0, 0x1d3150, 0x23262e, 0x8d929c);
const TROUSERS = colors(0x2b3247, 0x20242e, 0x4b5468, 0x7a6b55, 0x39513f, 0x5a343a, 0xb9bfc9, 0x23395d);
const HARD = colors(0xf4f6fa, 0x2f343f, 0xc83828, 0x2a68b8, 0xd8ab10, 0x2f8a49, 0xc4681b, 0x7d4ea0);
const pick = <T>(list: readonly T[], n: number): T => list[((n % list.length) + list.length) % list.length];

/** The same person looks the same every time. */
export function lookFor(id: number): Look {
  const [eights, twelves] = [Math.floor(id / 8), Math.floor(id / 12)];
  const body: BodyName = (id * 5 + eights) % 9 < 4 ? 'woman' : 'man';
  return {
    id, body,
    skin: [0, 1, 5, 0, 2, 1, 5, 3, 0, 4, 1][(id * 7 + twelves) % 11],
    hair: (id * 5 + eights) % HAIR.length,
    size: (body === 'woman' ? 0.955 : 1) * (1 + ((id * 0.618034) % 1 - 0.5) * 0.06),
    jacket: pick(JACKETS, id * 7 + twelves),
    second: pick(SECOND, id * 5 + twelves),
    style: (id + eights) % 3,
    trousers: pick(TROUSERS, id * 5 + eights),
    helmet: pick(HARD, id * 3 + eights),
    boot: pick(HARD, id * 5 + 2 + eights),
    pole: pick(HARD, id * 7 + 1),
    ski: (id * 3 + eights) % SKIS.length,
    board: (id + Math.floor(id / 4)) % BOARDS.length,
    goggles: (id * 3 + 1) % GOGGLES.length,
    shell: (id + 2) % HELMETS.length,
    maker: (id * 5 + 3) % MAKERS.length,
  };
}
const SUITS = colors(0xc8202c, 0x1b4fa8, 0x12806a, 0xe0a010, 0x7a2a86, 0x1f9ac0, 0xd8572a, 0xe8e9ec, 0xb52f6b, 0x4e8f2a);
const TIGHTS = colors(0x14161c, 0x1a2338, 0x14161c, 0x23262e, 0x2b1a2e);
/** The same person, dressed for a cross-country trail. */
export const nordic = (look: Look): Look => ({ ...look, nordic: true, bib: undefined, long: undefined, jacket: pick(SUITS, look.id * 7 + 3), trousers: pick(TIGHTS, look.id * 3), second: pick(TIGHTS, look.id * 3), helmet: pick(SUITS, look.id * 3 + 5) });
/** What the player wears, with the equipment they chose. */
export const player = (more: Pick<Look, 'ski' | 'board' | 'bib' | 'long' | 'nordic' | 'race'> & Partial<Pick<Look, 'helmet' | 'style' | 'pole'>>): Look => ({
  id: -1, body: 'man', skin: 1, hair: 1, size: 1, you: true, style: 0,
  jacket: new THREE.Color(0xf4511e), second: new THREE.Color(0x23262e), trousers: new THREE.Color(0x1f2a44), helmet: new THREE.Color(0xf7f9fc), boot: new THREE.Color(0xe9ecf2), pole: new THREE.Color(0xf4511e), goggles: 0, shell: 0, maker: 1, ...more,
});

const COATS = colors(0x3f5a6b, 0x7a3f32, 0x3c5a45, 0x5f3a58, 0xa98a55, 0x2c3f63, 0x8f2f38, 0x4d535e, 0x23262e, 0x8d8272);
const JEANS = colors(0x2a3a56, 0x23262e, 0x4a4238, 0x35404f, 0x5a4a3a, 0x1d2430, 0x4f5561);
const LEATHER = colors(0x4a3020, 0x1b1b1e, 0x6b4a30, 0x33363d, 0x8a6a48);
const WOOL = colors(0xe6e2d8, 0x2f343f, 0xa8323a, 0x2c4a78, 0xc79a3a, 0x3f6b4d, 0x8a8f99, 0x6d4560);
/** Someone in winter clothes in the village. `luck` (0 to 1) is their own, and guests have the color of their kind on the coat. */
export function wrapped(luck: number, child: boolean, color?: number | null): Look {
  const id = Math.floor(luck * 99991);
  const usual = lookFor(id);
  const tone = (color == null ? pick(COATS, id) : new THREE.Color(color)).clone().offsetHSL((part(id * 0.37) - 0.5) * 0.04, color == null ? 0 : -0.12, (part(id * 0.71) - 0.5) * 0.08);
  return { ...usual, size: usual.size * (child ? 0.68 : 1), jacket: tone, trousers: pick(JEANS, id * 3), second: pick(WOOL, id + 3).clone().multiplyScalar(0.6), helmet: pick(WOOL, id * 3 + 1), pole: pick(WOOL, id * 5 + 2), boot: pick(LEATHER, id * 7) };
}
const part = (n: number) => n - Math.floor(n);
