/** Real makers of ski equipment. Their names are written in plain letters and the patterns are our own; no logos are copied. */
export interface Design {
  brand: string;
  model: string;
  /** The top of it, its pattern and the letters. */
  base: string;
  second: string;
  letters: string;
  look: 'block' | 'stripes' | 'arrow' | 'split' | 'clean';
}

export const SKIS: Design[] = [
  { brand: 'ATOMIC', model: 'REDSTER', base: '#d8161f', second: '#15161a', letters: '#ffffff', look: 'block' },
  { brand: 'HEAD', model: 'REBELS', base: '#f4f5f7', second: '#101116', letters: '#e23a1d', look: 'split' },
  { brand: 'ROSSIGNOL', model: 'HERO', base: '#c8102e', second: '#ffffff', letters: '#ffffff', look: 'arrow' },
  { brand: 'SALOMON', model: 'S/RACE', base: '#16181d', second: '#e8e34a', letters: '#ffffff', look: 'stripes' },
  { brand: 'FISCHER', model: 'RC4', base: '#f3d515', second: '#14151a', letters: '#14151a', look: 'block' },
  { brand: 'VÖLKL', model: 'RACETIGER', base: '#15161b', second: '#f2731c', letters: '#f5f6f8', look: 'arrow' },
  { brand: 'STÖCKLI', model: 'LASER', base: '#e9ebee', second: '#c5161d', letters: '#1a1b20', look: 'stripes' },
  { brand: 'NORDICA', model: 'DOBERMANN', base: '#1b1c21', second: '#cf1f2b', letters: '#f4f5f7', look: 'split' },
];
/** Skis for cross-country trails. */
export const NORDIC_SKIS: Design[] = [
  { brand: 'FISCHER', model: 'SPEEDMAX', base: '#15161a', second: '#f3d515', letters: '#f3d515', look: 'block' },
  { brand: 'MADSHUS', model: 'REDLINE', base: '#c9151f', second: '#15161a', letters: '#ffffff', look: 'split' },
  { brand: 'SALOMON', model: 'S/LAB', base: '#17181d', second: '#d8232a', letters: '#ffffff', look: 'stripes' },
  { brand: 'ROSSIGNOL', model: 'X-IUM', base: '#f2f3f5', second: '#c8102e', letters: '#c8102e', look: 'arrow' },
  { brand: 'ATOMIC', model: 'REDSTER', base: '#d8161f', second: '#f4f5f7', letters: '#ffffff', look: 'clean' },
  { brand: 'PELTONEN', model: 'SUPRA', base: '#1d3f8f', second: '#eceff4', letters: '#ffffff', look: 'stripes' },
];
export const BOARDS: Design[] = [
  { brand: 'BURTON', model: 'CUSTOM', base: '#1f2a44', second: '#f2a33a', letters: '#ffffff', look: 'split' },
  { brand: 'NITRO', model: 'TEAM', base: '#e9e4d8', second: '#d2452f', letters: '#1d1e22', look: 'stripes' },
  { brand: 'JONES', model: 'FLAGSHIP', base: '#2f6f73', second: '#efe7d3', letters: '#efe7d3', look: 'arrow' },
  { brand: 'CAPITA', model: 'D.O.A.', base: '#15161a', second: '#5fc3c9', letters: '#f6d44b', look: 'block' },
];

/** Names on straps of goggles, on helmets, and on the backs of jackets. */
export const GOGGLES = ['UVEX', 'OAKLEY', 'SMITH', 'GIRO'];
export const HELMETS = ['POC', 'UVEX', 'SWEET', 'SALOMON'];
export const JACKETS = ['SPYDER', 'KJUS', 'DESCENTE', 'PHENIX'];

export const fullName = ({ brand, model }: Design): string =>
  `${brand[0]}${brand.slice(1).toLowerCase()} ${/[^A-Z]/.test(model) || model.length < 4 ? model : `${model[0]}${model.slice(1).toLowerCase()}`}`;
