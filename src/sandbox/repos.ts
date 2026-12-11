// One record per public repository, with the few derived values the page uses.
import { data, groupOf, time, type Group, type Repo } from '../data';

export interface Mark extends Repo {
  group: Group;
  /** Year the repository was created. */
  year: number;
  /** Years between 1 January of the first year and the creation date. */
  age: number;
  /** Days from creation to last push (0 if the last push is older than the repository). */
  days: number;
}

const DAY = 86_400_000;

export const firstYear = Math.min(...data.repos.map((r) => Number(r.created.slice(0, 4))));
export const lastYear = Number(data.updated.slice(0, 4));
export const years = Array.from({ length: lastYear - firstYear + 1 }, (_, i) => firstYear + i);

/** Oldest first, so that index 0 is the first repository. */
export const marks: Mark[] = data.repos
  .map((repo) => ({
    ...repo,
    group: groupOf(repo.language),
    year: Number(repo.created.slice(0, 4)),
    age: (time(repo.created) - time(`${firstYear}-01-01`)) / (365.25 * DAY),
    days: Math.max(0, Math.round((time(repo.pushed) - time(repo.created)) / DAY)),
  }))
  .sort((a, b) => a.created.localeCompare(b.created) || a.name.localeCompare(b.name));
