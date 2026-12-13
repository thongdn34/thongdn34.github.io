// Everything the modules share: the derived numbers, the current selection,
// and the small helpers (DOM, dates, FLIP).
import { projects, stack } from '../content';
import { data, formatDate, groupOf, type Group, type PullRequest, type Repo } from '../data';

export const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- The past year ---------- */

export const days = data.days.slice(-365);
export const total = days.reduce((sum, d) => sum + d.count, 0);
export const peak = Math.max(1, ...days.map((d) => d.count));
export const busiest = days.findIndex((d) => d.count === Math.max(...days.map((day) => day.count)));

export const lastDays = (n: number) => {
  const slice = days.slice(-n);
  return { count: slice.reduce((s, d) => s + d.count, 0), active: slice.filter((d) => d.count > 0).length };
};

const indexByDate = new Map(days.map((d, i) => [d.date, i]));
export const dayIndex = (date: string) => indexByDate.get(date) ?? null;

export interface RepoEvent {
  repo: Repo;
  kind: 'created' | 'last pushed';
}

/** What else carries a date inside the window: pull requests and repositories. */
export const events: { prs: PullRequest[]; repos: RepoEvent[] }[] = days.map(() => ({ prs: [], repos: [] }));
for (const pr of data.pullRequests) {
  const i = dayIndex(pr.date);
  if (i !== null) events[i].prs.push(pr);
}
for (const repo of data.repos) {
  const created = dayIndex(repo.created);
  if (created !== null) events[created].repos.push({ repo, kind: 'created' });
  const pushed = dayIndex(repo.pushed);
  if (pushed !== null && repo.pushed !== repo.created) events[pushed].repos.push({ repo, kind: 'last pushed' });
}

/* ---------- Selection ---------- */

export type Lens = { kind: 'lang'; id: Group } | { kind: 'tool'; id: string };

export const state = {
  /** Day under the pointer. */
  hover: null as number | null,
  /** Day the visitor chose (click, keyboard, buttons). */
  pin: null as number | null,
  /** Where the last day change came from, so the ring does not turn under the pointer. */
  from: 'page' as 'page' | 'ring',
  /** The visitor has dragged the ring round, so there is a view to reset. */
  turned: false,
  window: 365,
  /** Range of days to light up, for example while a project is pointed at. */
  span: null as [number, number] | null,
  lens: null as Lens | null,
};

export type Change = 'day' | 'window' | 'span' | 'lens';
const listeners: ((change: Change) => void)[] = [];
export const subscribe = (listener: (change: Change) => void) => listeners.push(listener);
export const emit = (change: Change) => listeners.forEach((listener) => listener(change));

export const activeDay = () => state.hover ?? state.pin;

export function hoverDay(i: number | null, from: typeof state.from = 'page') {
  if (state.hover === i) return;
  state.hover = i;
  state.from = from;
  emit('day');
}

export function pinDay(i: number | null, from: typeof state.from = 'page') {
  state.pin = i;
  state.hover = null;
  state.from = from;
  emit('day');
}

export function setSpan(span: [number, number] | null) {
  state.span = span;
  emit('span');
}

/* ---------- Lens: one language or one tool, applied to the whole page ---------- */

/** Repositories named in a stack note, for tools the featured projects do not cover. */
const noteRepos: Record<string, string[]> = {
  vue: ['user-management'],
  nestjs: ['keyloop-coding-challenge'],
  node: ['keyloop-coding-challenge'],
  prisma: ['my-restaurant-app'],
};

export const repoName = (url: string) => url.split('/').pop()!;

export function toolRepos(tool: string) {
  return [...projects.filter((p) => p.stack.includes(tool)).map((p) => repoName(p.repo)), ...(noteRepos[tool] ?? [])];
}

export function repoLit(repo: Repo) {
  const { lens } = state;
  if (!lens) return true;
  return lens.kind === 'lang' ? groupOf(repo.language) === lens.id : toolRepos(lens.id).includes(repo.name);
}

export const toolLabel = (id: string) => stack.find((s) => s.id === id)?.label ?? id;

export function setLens(lens: Lens | null) {
  const same = lens && state.lens && lens.kind === state.lens.kind && lens.id === state.lens.id;
  state.lens = same ? null : lens;
  emit('lens');
}

/* ---------- Helpers ---------- */

export const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
export const $$ = <T extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export const longDate = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * FLIP: measure, change the layout, then animate each element from where it was.
 * Position is moved with a transform; growth is revealed with a clip so text never stretches.
 */
export function flip(elements: Element[], change: () => void) {
  const before = elements.map((e) => e.getBoundingClientRect());
  change();
  if (still) return;
  elements.forEach((element, i) => {
    const from = before[i];
    const to = element.getBoundingClientRect();
    const x = from.left - to.left;
    const y = from.top - to.top;
    const w = Math.max(0, to.width - from.width);
    const h = Math.max(0, to.height - from.height);
    if (!x && !y && !w && !h) return;
    element.animate(
      [
        { transform: `translate(${x}px, ${y}px)`, clipPath: `inset(0 ${w}px ${h}px 0)` },
        { transform: 'none', clipPath: 'inset(0 0 0 0)' },
      ],
      { duration: 560, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  });
}
