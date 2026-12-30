/** Drawn on a square of 24, in lines, so they take the color of the words next to them. */
const SHAPES = {
  money: 'M3 7.5h18v9H3zM12 9.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4M6 12h.01M18 12h.01',
  resort: 'M4 17a8 8 0 1 1 16 0M12 17l4-5.5M4 20h16',
  bus: 'M4 5.5h16v11H4zM4 11.5h16M12 5.5v6M7.5 16.5v2.5M16.5 16.5v2.5',
  car: 'M4 16.5v-4l2-5.5h12l2 5.5v4zM4 12.5h16M7 16.5V19M17 16.5V19',
  train: 'M6 4h12v12H6zM6 10h12M8.5 16 6 20M15.5 16l2.5 4M9 13h.01M15 13h.01',
  plane: 'M12 3v18M12 9l9 5v-2.5L12 6M12 9l-9 5v-2.5L12 6M12 18l3.5 2.5M12 18l-3.5 2.5',
  stats: 'M5 20v-6M10 20V9M15 20v-8M20 20V4',
  heights: 'M2.5 19 9 7l4 7 2.5-4 6 9zM6.8 11h4.4',
  view: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 11.5v1M11.5 12h1',
  sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  silent: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  music: 'M9 17.5V5.5l10-2v12M9 17.5a2.6 2.6 0 1 1-5.200 0 2.6 2.6 0 0 1 5.200 0M19 15.500a2.6 2.6 0 1 1-5.200 0 2.6 2.6 0 0 1 5.200 0',
  noMusic: 'M9 17.5V5.5l10-2v12M9 17.5a2.6 2.6 0 1 1-5.200 0 2.6 2.6 0 0 1 5.200 0M19 15.500a2.6 2.6 0 1 1-5.200 0 2.6 2.6 0 0 1 5.200 0M3 3l18 18',
  menu: 'M4 6.5h16M4 12h16M4 17.5h16',
  pause: 'M8.5 5v14M15.5 5v14',
  play: 'M7.5 4.8v14.4L19 12z',
  help: 'M8.8 9.2a3.3 3.3 0 1 1 5 2.8c-1.2.7-1.8 1.300-1.800 2.500M12 18.200h.01',
  close: 'M6 6l12 12M18 6 6 18',
  people: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11M3 19.5c0-3.5 2.6-5.7 6-5.7s6 2.2 6 5.7M16 5a3 3 0 0 1 0 5.7M17.5 14.2c2.2.7 3.5 2.6 3.5 5.3',
  star: 'M12 3.5l2.6 5.5 6 .8-4.4 4.2 1.1 6-5.3-2.9L6.700 20l1.100-6L3.400 9.800l6-.8z',
  flag: 'M6 21V4M6 4.500h12l-3 4 3 4H6',
  event: 'M4 6h16v14H4zM4 10.500h16M8.500 3.500V7M15.500 3.500V7',
  sunny: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400',
  cloudy: 'M7 18.500a4 4 0 0 1-.3-8A5.500 5.500 0 0 1 17.300 10a4.300 4.300 0 0 1 .2 8.500z',
  snow: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500',
  storm: 'M3 9h11a2.800 2.800 0 1 0-2.700-3.500M3 13h15.500a2.800 2.800 0 1 1-2.700 3.500M3 17h7.500',
  warm: 'M12 3.500c3.500 4.300 5.500 7.300 5.500 10.200a5.500 5.500 0 0 1-11 0C6.500 10.800 8.500 7.800 12 3.500z',
} as const;
export type Icon = keyof typeof SHAPES;

const SVG = 'http://www.w3.org/2000/svg';
export function icon(name: Icon): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(document.createElementNS(SVG, 'path'));
  setIcon(svg, name);
  return svg;
}

/** Only touches the page when something changed. */
export function setIcon(svg: SVGSVGElement, name: Icon): void {
  if (svg.dataset.icon === name) return;
  svg.dataset.icon = name;
  svg.firstElementChild!.setAttribute('d', SHAPES[name]);
}
