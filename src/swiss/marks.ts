// Where every repository sits in Figure 1. Plain numbers, no Three.js.
//   x: time, one year is YEAR units
//   z: language lane
//   level: only so that blocks of one language do not collide.
// Seen at an angle, levels are stacked upwards. Seen from above (the plan) the stacks
// unfold into separate rows, so every repository stays readable.
import { groupOf, time, type Group, type Repo } from '../data';

// Back to front in the angled view. JavaScript has the tallest stacks, so it stands behind.
export const LANES: { id: Group; label: string; short: string }[] = [
  { id: 'js', label: 'JavaScript', short: 'JS' },
  { id: 'ts', label: 'TypeScript', short: 'TS' },
  { id: 'vue', label: 'Vue', short: 'Vue' },
  { id: 'other', label: 'Other', short: 'Other' },
];

export const YEAR = 2;
const LANE = 2.1;
export const DEPTH = 1.1;
export const HEIGHT = 0.46;
export const STEP = 0.52;
export const ROW = 0.5; // one unfolded level in the plan
const ROW_GAP = 0.7; // between two languages in the plan
const SHORTEST = 0.28; // about seven weeks; a repository pushed only on its first day still needs to be visible
const GAP = 0.05;

export interface Mark {
  repo: Repo;
  x0: number;
  x1: number;
  lane: number;
  level: number;
}

export function layout(repos: Repo[], end: string) {
  const sorted = [...repos].sort((a, b) => a.created.localeCompare(b.created));
  const firstYear = Number(sorted[0].created.slice(0, 4));
  const lastYear = Number(end.slice(0, 4));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);

  const start = time(`${firstYear}-01-01`);
  const span = time(`${lastYear + 1}-01-01`) - start;
  const width = years.length * YEAR;
  const x = (date: string) => ((time(date) - start) / span) * width - width / 2;

  const levels: number[][] = LANES.map(() => []);
  const marks: Mark[] = sorted.map((repo) => {
    const lane = LANES.findIndex((l) => l.id === groupOf(repo.language));
    const x0 = x(repo.created);
    const x1 = Math.max(x(repo.pushed), x0 + SHORTEST);
    let level = levels[lane].findIndex((taken) => taken + GAP <= x0);
    if (level < 0) level = levels[lane].length;
    levels[lane][level] = x1;
    return { repo, x0, x1, lane, level };
  });

  const counts = levels.map((l) => Math.max(1, l.length));

  // Stacked (angled view): evenly spaced lanes.
  const laneZ = (lane: number) => (lane - (LANES.length - 1) / 2) * LANE;
  const top = Math.max(...counts) * STEP;
  const edge = (LANES.length / 2) * LANE;

  // Unfolded (plan view): each lane is as deep as its number of levels.
  const planDepth = counts.reduce((sum, n) => sum + n * ROW + ROW_GAP, 0);
  const planStart = (lane: number) => counts.slice(0, lane).reduce((sum, n) => sum + n * ROW + ROW_GAP, -planDepth / 2);
  const plan = {
    edge: planDepth / 2,
    /** Middle of one row. */
    rowZ: (lane: number, level: number) => planStart(lane) + ROW_GAP / 2 + (level + 0.5) * ROW,
    middle: (lane: number) => planStart(lane) + ROW_GAP / 2 + (counts[lane] * ROW) / 2,
    divider: planStart,
  };

  return { marks, years, width, x, laneZ, top, edge, plan };
}
