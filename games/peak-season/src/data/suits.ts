/** Race suits for the player. All of the patterns are our own. */
export interface Suit {
  name: string;
  /** Which pattern is printed on it, and its colors: the cloth, a second one for the legs or the sides, and the bright ones. */
  look: 'neon' | 'ice' | 'race' | 'carbon' | 'peaks' | 'tiger';
  base: string;
  second: string;
  bright: [string, string, string];
  /** On the back. */
  words: [string, string];
}
export const SUITS: Suit[] = [
  { name: 'Neon Night', look: 'neon', base: '#1f1147', second: '#f0208f', bright: ['#3fe0ff', '#ff4fb4', '#ffb02e'], words: ['PEAK', '88'] },
  { name: 'Glacier', look: 'ice', base: '#e9f2fa', second: '#1467c4', bright: ['#39b6f2', '#0c2f6b', '#9adcf7'], words: ['GLACIER', '3 000'] },
  { name: 'Red Line', look: 'race', base: '#d3131f', second: '#17171c', bright: ['#ffffff', '#ff5a3c', '#f4c022'], words: ['RED', 'LINE'] },
  { name: 'Carbon', look: 'carbon', base: '#17191e', second: '#0c0d10', bright: ['#c4f02a', '#7d8590', '#ffffff'], words: ['CARBON', '01'] },
  { name: 'Alpenglow', look: 'peaks', base: '#1c2a63', second: '#ff7a3d', bright: ['#ffd36a', '#f2487a', '#7a3fa8'], words: ['ALPEN', 'GLOW'] },
  { name: 'Snow Tiger', look: 'tiger', base: '#ff7a12', second: '#14110f', bright: ['#fff3e0', '#ffb13d', '#14110f'], words: ['SNOW', 'TIGER'] },
];

export interface Shell {
  name: string;
  color: string;
  /** Covered in small mirrors. */
  glitter?: boolean;
}
export const SHELLS: Shell[] = [
  { name: 'Gold glitter', color: '#f2b52c', glitter: true },
  { name: 'White', color: '#f7f9fc' },
  { name: 'Black', color: '#17181c' },
  { name: 'Red', color: '#c81a26' },
  { name: 'Silver glitter', color: '#d5dbe4', glitter: true },
  { name: 'Pink glitter', color: '#ff3f9e', glitter: true },
  { name: 'Lime', color: '#b5e61d' },
  { name: 'Blue', color: '#1450b8' },
];
