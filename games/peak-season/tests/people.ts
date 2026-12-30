import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readBodies } from '../src/people/bodies';

const raw = gunzipSync(readFileSync(new URL('../src/people/people.bin', import.meta.url)));
/** The game's own bodies, read from the file. */
export const everyone = readBodies(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
