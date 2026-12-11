import './style.css';
import { profile, projects, stack } from '../content';
import { data, formatDate } from '../data';
import { createDays } from './days';
import { createPlate, type Plate } from './plate';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const $$ = <T extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const list = new Intl.ListFormat('en-GB');
const long = (date: string) => formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
const short = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
const monthYear = (date: string) => formatDate(date, { month: 'long', year: 'numeric' });

// Opening
$('#intro').textContent = profile.intro;
$('#contact-line').textContent = profile.contact;
$<HTMLAnchorElement>('#source').href = profile.source;
$('#updated').textContent = `GitHub data from ${long(data.updated)}.`;
$('#history-count').textContent = `${data.repos.length} public repositories. Data from ${long(data.updated)}.`;

// Work, set as an index
$('#projects').append(
  ...projects.map((project) => {
    const repo = data.repos.find((r) => r.url === project.repo);
    const links = el('p', { className: 'project-links' });
    if (project.live) links.append(el('a', { href: project.live.url }, project.live.label));
    const code = el('a', { href: project.repo }, 'Read the code');
    code.setAttribute('aria-label', `Read the code of ${project.title}`);
    links.append(code);

    return el(
      'article',
      { className: 'project', id: `project-${project.id}` },
      el('div', { className: 'project-main' }, el('h3', {}, project.title), el('p', { className: 'project-text' }, project.description)),
      el(
        'div',
        { className: 'project-meta' },
        ...(repo ? [el('p', { className: 'project-date' }, `Started ${monthYear(repo.created)}`)] : []),
        el('ul', { className: 'tags' }, ...project.tags.map((tag) => el('li', {}, tag))),
        links,
      ),
    );
  }),
);

// Open source: merged first, then newest
{
  const ordered = [...data.pullRequests].sort((a, b) => a.state.localeCompare(b.state) || b.date.localeCompare(a.date));
  const merged = ordered.filter((pr) => pr.state === 'merged').length;
  $('#oss-count').textContent = `Pull requests to other people's repositories: ${merged} merged and ${ordered.length - merged} in review.`;
  const compact = Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 });
  $('#prs').append(
    ...ordered.map((pr) =>
      el(
        'li',
        {},
        el(
          'a',
          { href: pr.url, className: `pr ${pr.state}` },
          el('span', { className: 'pr-repo' }, `${pr.repo.split('/')[0]}/`, el('wbr'), pr.repo.split('/')[1]),
          el('span', { className: 'pr-title' }, pr.title),
          el(
            'span',
            { className: 'pr-meta' },
            el('span', { className: 'pr-state' }, pr.state === 'merged' ? 'Merged' : 'In review'),
            el('span', {}, `${pr.state === 'merged' ? '' : 'Opened '}${short(pr.date)}`),
            el('span', {}, `${compact.format(pr.stars)} stars`),
          ),
        ),
      ),
    ),
  );
}

// Contributions
createDays($('#days'), $('#readout'), $('#months'), data.days);
{
  const total = data.days.reduce((sum, day) => sum + day.count, 0);
  const active = data.days.filter((day) => day.count > 0).length;
  $('#total').textContent = total.toLocaleString('en-GB');
  $('#total-note').textContent = `From ${short(data.days[0].date)} to ${short(data.days.at(-1)!.date)}, on ${active} of ${data.days.length} days.`;

  const months = new Map<string, number>();
  for (const day of data.days) months.set(day.date.slice(0, 7), (months.get(day.date.slice(0, 7)) ?? 0) + day.count);
  $('#months').append(
    ...[...months].map(([key, count]) =>
      el(
        'li',
        { className: count ? '' : 'none' },
        el('b', {}, String(count)),
        el('span', {}, formatDate(`${key}-01`, { month: 'short' })),
        el('span', { className: 'year' }, key.slice(0, 4)),
      ),
    ),
  );
}

// Repositories mentioned by name in a stack note
function noteRepos(note: string) {
  const words = note.split(/[\s,]+/);
  return data.repos.filter((r) => words.includes(r.name));
}

// Figure 1 and its table
let plate: Plate | null = null;
{
  const featured = new Map(projects.map((p) => [p.repo, p]));
  const rows = [...data.repos]
    .sort((a, b) => b.created.localeCompare(a.created))
    .map((repo) => {
      const project = featured.get(repo.url);
      const name = el('th', { scope: 'row' }, el('a', { href: repo.url }, repo.name));
      if (project) name.append(el('span', { className: 'sr' }, `, featured as ${project.title}`));
      const row = el(
        'tr',
        { className: project ? 'marked' : '' },
        name,
        el('td', {}, repo.language ?? 'Not detected'),
        el('td', {}, short(repo.created)),
        el('td', {}, short(repo.pushed)),
      );
      row.dataset.url = repo.url;
      return row;
    });
  const heads = ['Repository', 'Language', 'Created', 'Last push'].map((label) => el('th', { scope: 'col' }, label));
  $('#table').append(
    el('table', {}, el('caption', { className: 'sr' }, 'Public repositories, newest first'), el('thead', {}, el('tr', {}, ...heads)), el('tbody', {}, ...rows)),
  );

  const toggle = $<HTMLButtonElement>('#table-toggle');
  // The table takes the figure's place, so it opens where the button is.
  const showTable = (on: boolean) => {
    $('#table').hidden = !on;
    $('#stage-wrap').hidden = on;
    $('.plate').classList.toggle('tabled', on);
    toggle.setAttribute('aria-expanded', String(on));
    toggle.textContent = on ? 'Back to the figure' : 'Read as a table';
  };
  toggle.addEventListener('click', () => showTable(Boolean($('#table').hidden)));

  const views = $$<HTMLButtonElement>('[data-view]');
  for (const button of views) {
    button.addEventListener('click', () => {
      views.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      showTable(false);
      plate?.setView(button.dataset.view as 'axo' | 'plan');
    });
  }

  if (window.matchMedia('(pointer: coarse)').matches) $('#pick-verb').textContent = 'tap';

  try {
    plate = createPlate($('#stage'), $('#tip'), {
      repos: data.repos,
      featured: new Map(projects.map((p) => [p.repo, { title: p.title, anchor: `#project-${p.id}` }])),
      // Repositories that a stack note names, such as user-management for Vue.
      extra: new Map(stack.flatMap((tool) => noteRepos(tool.note ?? '')).map((r) => [r.url, { title: r.name, anchor: r.url }])),
      end: data.updated,
      motion,
    });
    // Labels are measured from the web font, so draw them again once it is ready.
    void document.fonts.ready.then(() => plate?.refresh());
  } catch (error) {
    console.warn(error);
    $('#stage-wrap').hidden = true;
    $('.plate-bar').hidden = true;
    $('#caption').textContent = 'Every public repository, newest first, with its main language, the day it was created and its last push.';
    $('#key-featured').firstChild!.textContent = 'Names in red are the four projects under ';
    $('#table').hidden = false;
  }
}

// Stack: a tool against the projects that use it
{
  const table = $('#matrix');
  const usedIn = (id: string) => projects.filter((p) => p.stack.includes(id));

  const head = el('tr', {}, el('th', { scope: 'col', className: 'm-tool' }, el('span', { className: 'sr' }, 'Tool')));
  for (const project of projects) {
    head.append(el('th', { scope: 'col', className: 'm-project' }, el('a', { href: `#project-${project.id}` }, project.title)));
  }
  head.append(el('th', { scope: 'col', className: 'm-else' }, 'Elsewhere'));

  const buttons: HTMLButtonElement[] = [];
  const body = el('tbody');
  let pinned: string | null = null;

  const show = (id: string | null) => {
    const tool = stack.find((t) => t.id === id);
    const matches = tool ? usedIn(tool.id) : [];
    for (const project of projects) {
      const card = $(`#project-${project.id}`);
      card.classList.toggle('match', matches.includes(project));
      card.classList.toggle('dim', Boolean(tool) && !matches.includes(project));
    }
    for (const row of body.querySelectorAll('tr')) row.classList.toggle('on', row.dataset.tool === id);

    const places = matches.map((p) => p.title);
    const status = !tool ? '' : places.length ? `${tool.label} is used in ${list.format(places)}.` : `${tool.label} is used in ${tool.note}`;
    $('#stack-status').textContent = status;
    $('#key-featured').hidden = Boolean(tool);
    $('#key-tool').hidden = !tool;
    $('#key-tool').textContent = tool ? `Red marks now show where ${tool.label} was used.` : '';
    // The figure and its table mark the same repositories in red.
    const used = tool ? new Set([...matches.map((p) => p.repo), ...noteRepos(tool.note ?? '').map((r) => r.url)]) : null;
    plate?.setHighlight(used);
    for (const row of $$('#table tbody tr')) {
      const url = row.dataset.url!;
      row.classList.toggle('marked', used ? used.has(url) : projects.some((p) => p.repo === url));
    }
  };

  for (const tool of stack) {
    const button = el('button', { type: 'button' }, tool.label);
    button.setAttribute('aria-pressed', 'false');
    buttons.push(button);
    // A tool with a note is in none of the four projects, so on a phone the note takes their cells.
    const row = el('tr', { className: tool.note ? 'noted' : '' }, el('th', { scope: 'row', className: 'm-tool' }, button));
    if (tool.note) row.append(el('td', { className: 'm-note', colSpan: projects.length }, tool.note));
    row.dataset.tool = tool.id;
    for (const project of projects) {
      const used = project.stack.includes(tool.id);
      row.append(el('td', { className: used ? 'm-project used' : 'm-project' }, el('i'), el('span', { className: 'sr' }, used ? `Used in ${project.title}` : 'Not used')));
    }
    row.append(el('td', { className: 'm-else' }, tool.note ?? ''));
    body.append(row);

    row.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(tool.id));
    row.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && show(pinned));
    row.addEventListener('click', (event) => {
      if ((event.target as Element).closest('a')) return;
      pinned = pinned === tool.id ? null : tool.id;
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === button && pinned !== null)));
      show(pinned);
    });
  }
  table.append(el('caption', { className: 'sr' }, 'Tools and the featured projects that use them'), el('thead', {}, head), body);
}

// Theme
{
  const button = $<HTMLButtonElement>('#theme');
  const root = document.documentElement;
  const apply = (theme: string) => {
    root.dataset.theme = theme;
    button.textContent = theme === 'dark' ? 'Light' : 'Dark';
    button.setAttribute('aria-label', theme === 'dark' ? 'Light theme' : 'Dark theme');
    $<HTMLMetaElement>('meta[name="theme-color"]').content = theme === 'dark' ? '#0d0d0d' : '#ffffff';
    plate?.refresh();
  };
  apply(root.dataset.theme!);
  button.addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    apply(next);
    try {
      localStorage.setItem('theme', next);
    } catch {
      // Storage can be blocked; the choice then lasts for this visit only.
    }
  });
}

// The grid the page is set on
{
  const button = $<HTMLButtonElement>('#grid-toggle');
  $('.overlay').append(...Array.from({ length: 12 }, () => el('i')));
  button.addEventListener('click', () => {
    const on = document.body.classList.toggle('show-grid');
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'Hide the grid' : 'Show the grid';
  });
}
