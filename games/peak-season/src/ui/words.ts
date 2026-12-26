import type { Work } from '../sim/land';

/** What the land needs first, in a few words, like "cuts forest, 2 stream crossings". Empty if nothing. */
export function describeWork(work: Work | null): string {
  if (!work) return '';
  const count = (n: number, thing: string) => (n > 0 ? [n === 1 ? `1 ${thing}` : `${n} ${thing}s`] : []);
  return [
    ...(work.forest > 50 ? ['cuts forest'] : []),
    ...(work.scree > 50 ? ['clears loose rock'] : []),
    ...count(work.roads, 'road bridge'),
    ...count(work.streams, 'stream crossing'),
  ].join(', ');
}

/** What a slope feels like to ski. */
export const feel = (condition: number): string =>
  condition > 0.85 ? 'Fresh' : condition > 0.65 ? 'Good' : condition > 0.45 ? 'Full of tracks' : condition > 0.25 ? 'Bumpy' : 'Worn out';
