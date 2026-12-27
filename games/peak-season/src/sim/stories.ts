import type { Guest } from './resort';

/** Something a guest will tell at home. */
export interface Memory {
  text: string;
  feel: 1 | 0 | -1;
}

/** Most memories kept for each guest. */
export const MEMORIES = 7;

const NAMES = [
  'Ana', 'Luka', 'Mia', 'Marko', 'Jana', 'Nikola', 'Lena', 'Stefan', 'Sara', 'Milan', 'Emma', 'Jonas', 'Lea', 'Noah', 'Nina', 'Felix', 'Giulia', 'Matteo', 'Chiara', 'Luca',
  'Yuki', 'Haruto', 'Sakura', 'Ren', 'Aoi', 'Kenji', 'Olivia', 'Jack', 'Sophie', 'Tom', 'Freya', 'Oscar', 'Ingrid', 'Lars', 'Camille', 'Hugo', 'Petra', 'Ivan', 'Vera', 'Tomas',
];
const LAST = 'ABCDFGHJKLMNPRSTVWZ';

export const nameOf = (id: number): string => `${NAMES[(id * 7) % NAMES.length]} ${LAST[(id * 11) % LAST.length]}.`;

/** Adds to what a guest remembers. The same thing is only told once. */
export function remember(guest: Pick<Guest, 'diary'>, text: string, feel: Memory['feel']): void {
  if (guest.diary.some(m => m.text === text)) return;
  guest.diary.push({ text, feel });
  // How they came stays first; the rest makes room for what is new.
  if (guest.diary.length > MEMORIES) guest.diary.splice(1, 1);
}
