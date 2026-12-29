import { button, el } from './dom';
import { icon } from './icons';
import { type Pic, photo } from './pics';

export function closeButton(close: () => void): HTMLButtonElement {
  const shut = button('', close, 'close');
  shut.setAttribute('aria-label', 'Close');
  shut.append(icon('close'));
  return shut;
}

/** The top of a window: a photo with the title on it, and the way out. */
export function windowHead(title: string | HTMLElement, pic: Pic | HTMLImageElement, close: () => void): HTMLElement {
  const head = el('header', 'head');
  head.append(typeof pic === 'string' ? photo(pic) : pic, typeof title === 'string' ? el('h2', '', title) : title, closeButton(close));
  return head;
}
