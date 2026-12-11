// The code behind Figure 1. The page imports this file twice: once to run it, and once as
// text (`?raw`) to print each `#region` beside the figure. Keep the lines short (under
// about 44 characters) so they fit the listing, and name every value worth showing with a
// `const` that is also a key of the returned object.
import type { Group } from '../data';
import type { Mark } from './repos';

export interface Filter {
  langs: Group[];
  from: number;
  to: number;
}

export type Params = Record<string, number>;

export interface Place {
  x: number;
  y: number;
  z: number;
  /** Height of the mark. */
  h: number;
  [name: string]: number;
}

export type Layout = (repo: Mark, i: number, params: Params, shown: Mark[]) => Place;

// #region constants
const RAD = Math.PI / 180;
// lanes run back to front, so the tall
// JavaScript stacks hide nothing
export const LANES: Group[] =
  ['js', 'vue', 'other', 'ts'];
// #endregion

// #region select
export function select(repos: Mark[], f: Filter) {
  return repos.filter((r) =>
    f.langs.includes(r.group) &&
    r.year >= f.from && r.year <= f.to);
}
// #endregion

// #region sunflower
export function sunflower(
  repo: Mark, i: number,
  { angle, spacing }: Params,
) {
  const r = spacing * Math.sqrt(i + 0.5);
  const a = (i * angle) % 360;
  const x = r * Math.cos(a * RAD);
  const z = r * Math.sin(a * RAD);
  // taller: last push long after creation
  const h = 0.15 +
    Math.log10(1 + repo.days) / 2;
  return { r, a, x, y: 0, z, h };
}
// #endregion

// #region spiral
export function spiral(
  repo: Mark, i: number,
  { turn, rise }: Params,
) {
  // repo.age: years since January 2018
  const a = (repo.age * turn) % 360;
  const x = 3.4 * Math.sin(a * RAD);
  const z = 3.4 * Math.cos(a * RAD);
  const y = repo.age * rise;
  const h = 0.2;
  return { a, x, y, z, h };
}
// #endregion

// #region stacks
export function stacks(
  repo: Mark, i: number,
  { column, gap }: Params,
  shown: Mark[],
) {
  const level = shown.slice(0, i).filter((r) =>
    r.year === repo.year &&
    r.group === repo.group).length;
  const x = (repo.year - 2022) * column;
  const lane = LANES.indexOf(repo.group);
  const z = (lane - 1.5) * 1.4;
  const h = 0.32;
  const y = level * (h + gap);
  return { level, lane, x, y, z, h };
}
// #endregion

// #region run
export function run(
  repos: Mark[], filter: Filter,
  layout: Layout, params: Params,
) {
  const shown = select(repos, filter);
  const places = shown.map((repo, i) =>
    layout(repo, i, params, shown));
  return { shown, places };
}
// #endregion
