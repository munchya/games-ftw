/** How someone spreads their strength over a race. */
export type Plan = 'steady' | 'early' | 'late' | 'follow';

/** Racers who start on a trail together with the player. */
export const RIVALS = {
  /** How many, and what they do, from the fastest to the slowest. */
  plans: ['steady', 'follow', 'early', 'steady', 'follow', 'early', 'late', 'early'] as Plan[],
  /** Speed at parts of the way, compared with what they can do on average. Between them it changes evenly. */
  shape: {
    steady: [[0, 1], [1, 1]],
    early: [[0, 1.12], [0.3, 1.1], [0.6, 0.94], [1, 0.92]],
    late: [[0, 0.95], [0.7, 0.97], [0.85, 1.1], [1, 1.12]],
    follow: [[0, 1], [0.8, 0.98], [0.9, 1.06], [1, 1.08]],
  } satisfies Record<Plan, [number, number][]>,
  /** Meters between two rows at the start. The player stands in the last one. */
  row: 5,
  /** Followers stay `gap` meters behind the player when they are at most `reach` meters behind, as long as the player is not slower than this part of their own speed. Nobody follows on the last meters. */
  follow: { reach: 16, gap: 7.5, least: 0.88, last: 260 },
  /** Meters per second squared: how quickly they get faster, and slower. */
  faster: 2.6,
  slower: 3.5,
  /** Meters: how close they ski behind each other, how close behind the player, whose view is from there, how far ahead they look for someone slower, and how much room they need to change tracks, ahead and behind. */
  gap: 2.6,
  view: 7,
  look: 9,
  room: [3.2, 3.2] as [number, number],
  /** Meters per second to the side, and seconds until they change tracks again. */
  drift: 1.7,
  settle: 1.6,
  /** Meters behind the finish where the last one stops, and between them. */
  stop: 45,
  apart: 6,
};
