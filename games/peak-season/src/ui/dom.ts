export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** Only touches the page when something changed. */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

export function button(text: string, click: () => void, className = ''): HTMLButtonElement {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', event => {
    click();
    // After a mouse click the keyboard goes back to the map; keyboard users keep their place.
    if (event.detail > 0) node.blur();
  });
  return node;
}

/** Short amounts, like €1.25M, €84k or -€900. */
export function euros(amount: number): string {
  const size = Math.abs(amount);
  const sign = amount <= -0.5 ? '-' : '';
  if (size >= 999_500) return `${sign}€${(size / 1e6).toFixed(size >= 9_995_000 ? 1 : 2)}M`;
  if (size >= 1000) return `${sign}€${Math.round(size / 1000)}k`;
  return `${sign}€${Math.round(size)}`;
}
