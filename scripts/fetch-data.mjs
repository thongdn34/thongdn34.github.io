// Builds src/data/github.json from public GitHub data only.
// If any request fails, the committed snapshot is kept so a build never breaks.
import { writeFile } from 'node:fs/promises';

const USER = 'thongdn34';
const OUT = new URL('../src/data/github.json', import.meta.url);
const SKIP_REPOS = new Set([USER, `${USER}.github.io`]);
// Pull requests count as open source only for projects other people use.
const MIN_STARS = 100;

const headers = { 'User-Agent': 'portfolio-build', Accept: 'application/vnd.github+json' };
if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

async function get(url, options) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, options);
    if (res.ok) return res;
    if (res.status < 500 || attempt === 4) throw new Error(`${res.status} ${url}`);
    await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
  }
}

const api = async (path) => (await get(`https://api.github.com${path}`, { headers })).json();

async function repos() {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await api(`/users/${USER}/repos?per_page=100&type=owner&page=${page}`);
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all
    .filter((r) => !r.private && !r.fork && !SKIP_REPOS.has(r.name))
    .map((r) => ({
      name: r.name,
      url: r.html_url,
      language: r.language,
      description: r.description,
      created: r.created_at.slice(0, 10),
      pushed: r.pushed_at.slice(0, 10),
    }))
    .sort((a, b) => a.created.localeCompare(b.created));
}

async function pullRequests() {
  const q = encodeURIComponent(`author:${USER} type:pr is:public -user:${USER}`);
  const { items } = await api(`/search/issues?q=${q}&per_page=100&sort=created&order=desc`);
  const stars = new Map();
  const out = [];
  for (const item of items) {
    const repo = item.repository_url.split('/repos/')[1];
    const mergedAt = item.pull_request?.merged_at;
    if (!mergedAt && item.state !== 'open') continue;
    if (!stars.has(repo)) stars.set(repo, (await api(`/repos/${repo}`)).stargazers_count);
    if (stars.get(repo) < MIN_STARS) continue;
    out.push({
      repo,
      number: item.number,
      title: item.title,
      url: item.html_url,
      state: mergedAt ? 'merged' : 'open',
      date: (mergedAt ?? item.created_at).slice(0, 10),
      stars: stars.get(repo),
    });
  }
  return out;
}

// The public profile graph shows exactly what any visitor can see.
async function contributions() {
  const res = await get(`https://github.com/users/${USER}/contributions`, {
    headers: { 'User-Agent': 'portfolio-build', 'X-Requested-With': 'XMLHttpRequest' },
  });
  const html = await res.text();
  const counts = new Map();
  for (const [, id, text] of html.matchAll(/<tool-tip[^>]*\sfor="([^"]+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
    counts.set(id, Number(text.match(/^([\d,]+) contribution/)?.[1].replaceAll(',', '') ?? 0));
  }
  const days = [];
  for (const [tag] of html.matchAll(/<td[^>]*data-date="[^"]*"[^>]*>/g)) {
    const attr = (name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
    days.push({
      date: attr('data-date'),
      level: Number(attr('data-level')),
      count: counts.get(attr('id')) ?? 0,
    });
  }
  if (days.length < 300) throw new Error('contribution graph markup changed');
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

try {
  const [user, repoList, prs, days] = await Promise.all([
    api(`/users/${USER}`),
    repos(),
    pullRequests(),
    contributions(),
  ]);
  const data = {
    updated: new Date().toISOString().slice(0, 10),
    joined: user.created_at.slice(0, 10),
    repos: repoList,
    pullRequests: prs,
    days,
  };
  await writeFile(OUT, `${JSON.stringify(data)}\n`);
  console.log(`${repoList.length} repos, ${prs.length} pull requests, ${days.length} days`);
} catch (error) {
  console.warn(`Keeping the existing snapshot: ${error.message}`);
}
