// Small DOM helpers.

export const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { attrs?: Record<string, string> } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const { attrs, ...rest } = props;
  const node = document.createElement(tag);
  Object.assign(node, rest);
  for (const [name, value] of Object.entries(attrs ?? {})) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "a, b and c" */
export const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

export interface Range {
  label: string;
  min: number;
  max: number;
  step: number;
  get: () => number;
  set: (value: number) => void;
}

const decimals = (step: number) => String(step).split('.')[1]?.length ?? 0;
export const fixed = (value: number, step: number) => value.toFixed(decimals(step));
const snap = (value: number, { min, max, step }: Range) =>
  Number(fixed(Math.min(max, Math.max(min, Math.round(value / step) * step)), step));

/** A number in running text or code that the reader drags sideways, or nudges with the arrow keys. */
export function scrubber(range: Range) {
  const node = el('span', { className: 'scrub', tabIndex: 0, attrs: { role: 'slider', 'aria-label': range.label } });
  node.setAttribute('aria-valuemin', String(range.min));
  node.setAttribute('aria-valuemax', String(range.max));
  node.title = `${range.label}: drag sideways or use the arrow keys`;

  const update = () => {
    const text = fixed(range.get(), range.step);
    node.textContent = text;
    node.setAttribute('aria-valuenow', text);
  };

  let start: { x: number; value: number } | null = null;
  node.addEventListener('pointerdown', (event) => {
    start = { x: event.clientX, value: range.get() };
    node.setPointerCapture(event.pointerId);
    node.classList.add('dragging');
  });
  node.addEventListener('pointermove', (event) => {
    if (!start) return;
    // About 400px of travel covers the whole range.
    const next = snap(start.value + ((event.clientX - start.x) * (range.max - range.min)) / 400, range);
    if (next !== range.get()) range.set(next);
  });
  const end = () => {
    start = null;
    node.classList.remove('dragging');
  };
  node.addEventListener('pointerup', end);
  node.addEventListener('pointercancel', end);

  node.addEventListener('keydown', (event) => {
    const big = Math.max(range.step, (range.max - range.min) / 10);
    const moves: Record<string, number> = {
      ArrowRight: range.step, ArrowUp: range.step, ArrowLeft: -range.step, ArrowDown: -range.step,
      PageUp: big, PageDown: -big,
    };
    let next: number;
    if (event.key in moves) next = range.get() + moves[event.key];
    else if (event.key === 'Home') next = range.min;
    else if (event.key === 'End') next = range.max;
    else return;
    event.preventDefault();
    range.set(snap(next, range));
  });

  update();
  return { node, update };
}

/** A native slider bound to the same value as a scrubber. */
export function slider(range: Range) {
  const node = el('input', { type: 'range', min: String(range.min), max: String(range.max), step: String(range.step) });
  node.setAttribute('aria-label', range.label);
  node.addEventListener('input', () => range.set(Number(node.value)));
  const update = () => (node.value = String(range.get()));
  update();
  return { node, update };
}
