/** Classes of each ski school on the slopes. */
export const SCHOOL = {
  /** With each school: one pupil and their instructor, and groups of kids with one instructor ahead and one behind. */
  alone: 2,
  groups: 2,
  kids: [5, 6],
  /** Meters per second on skis, and on foot. In the evening everybody is faster. */
  speed: { alone: 4.6, kids: 3.8 },
  walk: 3.4,
  hurry: 1.6,
  /** Slopes until they go back to the school, and seconds until the next class comes out. */
  runs: 2,
  pause: [5, 11],
  /** Seconds between the first classes of a day. */
  apart: 6,
  /** About this many meters to the next stop at the edge, and how many seconds the instructor talks there. */
  every: 260,
  talk: [6, 10],
  /** Meters that stops keep from both ends of a slope, and from anything else there. */
  ends: 75,
  clear: 90,
  /** Meters after which the last one has come in, too. */
  tail: 60,
  /** How large kids are. */
  small: 0.68,
  /** How much they like each color. They only ski where beginners can. */
  likes: { green: 1, blue: 0.25, red: 0, black: 0 },
} as const;

/** What instructors say at the edge of a slope. */
export const TALKS = {
  kids: [
    'Skis like a slice of pizza to brake, like French fries to go!', 'Everybody stays behind me, like a long train.', 'Hands on your knees, and now we turn like airplanes.',
    'Who can touch their boots while skiing?', 'We always stop at the edge, so that others can ski past.', 'Look where you want to go, not at your skis.',
  ],
  alone: [
    'Put your weight on the outer ski, and it turns by itself.', 'Bend your knees and lean toward the valley. I know, it feels wrong.', 'Your hands stay in front, as if you carry a tray.',
    'Look at the next turn, not at your skis.', 'That was much better! Now the same with less wedge.', 'We stop at the edge, where everybody can see us.',
  ],
} as const;
