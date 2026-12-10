import raw from './data/github.json';

export interface Repo {
  name: string;
  url: string;
  language: string | null;
  description: string | null;
  created: string;
  pushed: string;
}

export interface PullRequest {
  repo: string;
  number: number;
  title: string;
  url: string;
  state: 'merged' | 'open';
  date: string;
  stars: number;
}

export interface Day {
  date: string;
  level: number;
  count: number;
}

export const data = raw as {
  updated: string;
  joined: string;
  repos: Repo[];
  pullRequests: PullRequest[];
  days: Day[];
};

export type Group = 'ts' | 'js' | 'vue' | 'other';

export const GROUPS: { id: Group; label: string; color: string }[] = [
  { id: 'ts', label: 'TypeScript', color: '#3b8fe0' },
  { id: 'js', label: 'JavaScript', color: '#c4902a' },
  { id: 'vue', label: 'Vue', color: '#35a37a' },
  { id: 'other', label: 'Other', color: '#8b9c93' },
];

export function groupOf(language: string | null): Group {
  if (language === 'TypeScript') return 'ts';
  if (language === 'JavaScript') return 'js';
  if (language === 'Vue') return 'vue';
  return 'other';
}

export const time = (date: string) => Date.parse(`${date}T00:00:00Z`);

export const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(time(date)).toLocaleDateString('en-GB', { timeZone: 'UTC', ...options });
