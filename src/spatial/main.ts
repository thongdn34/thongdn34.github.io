import './style.css';
import { profile, projects, stack } from '../content';
import { data, formatDate, GROUPS, groupOf, time, type Group, type Repo } from '../data';
import { createPlanes, springEasing } from './planes';
import { createStudio, type Studio, type Theme } from './scene';
import { SOLIDS } from './shapes';
import type { View } from './layout';

const avatar = '/avatar.jpg';

const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector(selector) as unknown as T;
const $$ = <T extends Element = HTMLElement>(selector: string) => [...document.querySelectorAll(selector)] as unknown as T[];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** The solid that stands for a language group, drawn flat. */
function icon(group: Group) {
  const span = el('span', { className: `solid-icon ${group}` });
  span.innerHTML = SOLIDS[group].icon;
  return span;
}

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const phone = matchMedia('(max-width: 899px)');
const list = new Intl.ListFormat('en-GB');
const number = new Intl.NumberFormat('en-GB');
const short = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
const long = (date: string) => formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
const plural = (n: number, word: string, many = `${word}s`) => `${number.format(n)} ${n === 1 ? word : many}`;
/** Days between creation and last push. A few repositories were pushed before GitHub created them. */
const lifetime = (repo: Repo) => Math.max(0, Math.round((time(repo.pushed) - time(repo.created)) / 86_400_000));

document.documentElement.style.setProperty('--spring', springEasing(210, 19, 0.7));

// Words
$('#name').textContent = profile.name;
$('#intro').textContent = profile.intro;
$('#who').prepend(el('img', { src: avatar, alt: `Portrait of ${profile.name}`, width: 64, height: 64 }));
$<HTMLAnchorElement>('#github').href = profile.github;
$<HTMLAnchorElement>('#contact-github').href = profile.github;
$<HTMLAnchorElement>('#source').href = profile.source;
$('#contact-text').textContent = profile.contact;
$('#updated').textContent = `GitHub data from ${long(data.updated)}.`;

const repos = [...data.repos].sort((a, b) => a.created.localeCompare(b.created));
const indexOfRepo = new Map(repos.map((repo, i) => [repo.url, i]));

// The list view of the studio
$('#index-note').textContent = `${repos.length} repositories, newest first. Forks, my profile page and this site are left out.`;
$('#rows').append(
  ...[...repos].reverse().map((repo) => {
    const days = lifetime(repo);
    const span = el('td', {}, number.format(days));
    // Phones hide the column headings, so the cell carries its own unit.
    span.dataset.unit = days === 1 ? ' day to last push' : ' days to last push';
    return el(
      'tr',
      {},
      el('th', { scope: 'row' }, icon(groupOf(repo.language)), el('a', { href: repo.url }, repo.name)),
      el('td', {}, repo.language ?? 'None listed'),
      el('td', {}, short(repo.created)),
      span,
    );
  }),
);

// Selected work
$('#projects').append(
  ...projects.map((project) => {
    const links = el('p', { className: 'links' });
    if (project.live) links.append(el('a', { className: 'button solid', href: project.live.url }, project.live.label));
    links.append(el('a', { className: 'button', href: project.repo }, 'Read the code'));
    const index = indexOfRepo.get(project.repo);
    if (index !== undefined) {
      const find = el('button', { type: 'button', className: 'quiet find' }, 'Find its solid');
      find.dataset.index = String(index);
      links.append(find);
    }
    const article = el(
      'article',
      { id: `project-${project.id}`, className: 'project' },
      el('h3', {}, icon(project.group), project.title),
      el('div', { className: 'about' }, el('p', {}, project.description), el('ul', { className: 'tags' }, ...project.tags.map((tag) => el('li', {}, tag)))),
      links,
    );
    article.tabIndex = -1;
    return article;
  }),
);

// Open source
$('#pulls').append(
  ...[...data.pullRequests]
    .sort((a, b) => a.state.localeCompare(b.state) || b.date.localeCompare(a.date))
    .map((pr) => {
      const merged = pr.state === 'merged';
      return el(
        'li',
        { className: pr.state },
        el('a', { href: pr.url }, el('span', { className: 'repo' }, pr.repo), el('span', { className: 'title' }, pr.title)),
        el('p', {}, el('strong', {}, merged ? 'Merged' : 'In review'), ` ${merged ? '' : 'since '}${short(pr.date)}`),
        el('p', {}, `${number.format(pr.stars)} stars`),
      );
    }),
);

// Stack: pick a tool to see where it was used
{
  const buttons = stack.map((tool) => {
    const button = el('button', { type: 'button' }, tool.label);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => choose(button.getAttribute('aria-pressed') === 'true' ? null : tool.id));
    return { tool, button };
  });
  $('#tools').append(...buttons.map((b) => b.button));

  function choose(id: string | null) {
    const tool = stack.find((t) => t.id === id);
    for (const { button, tool: t } of buttons) button.setAttribute('aria-pressed', String(t.id === id));
    const used = projects.filter((p) => id && p.stack.includes(id));
    for (const project of projects) {
      const node = $(`#project-${project.id}`);
      // Only mark rows when the tool sets some projects apart from others.
      const sorted = used.length > 0 && used.length < projects.length;
      node.classList.toggle('match', sorted && used.includes(project));
      node.classList.toggle('dim', sorted && !used.includes(project));
    }
    const out = $('#used');
    if (!tool) return out.replaceChildren();
    if (tool.note) return out.replaceChildren(el('strong', {}, `${tool.label}: `), tool.note);
    out.replaceChildren(el('strong', {}, `${tool.label}: `));
    for (const part of list.formatToParts(used.map((p) => p.title))) {
      const project = used.find((p) => p.title === part.value);
      out.append(project ? el('a', { href: `#project-${project.id}` }, part.value) : part.value);
    }
    out.append('.');
  }
  choose('typescript');
}

// Contributions: one bead per day, raised higher the busier the day
{
  const offset = new Date(time(data.days[0].date)).getUTCDay();
  const weeks = Math.ceil((offset + data.days.length) / 7);
  $('#calendar').style.setProperty('--weeks', String(weeks));
  const total = data.days.reduce((sum, day) => sum + day.count, 0);
  const active = data.days.filter((d) => d.count > 0).length;
  $('#total').textContent = `${plural(total, 'contribution')} on ${plural(active, 'day')}, ${long(data.days[0].date)} to ${long(data.days[data.days.length - 1].date)}.`;

  const busiest = data.days.reduce((a, b) => (b.count > a.count ? b : a));
  const describe = (count: number, date: string) => `${count ? plural(count, 'contribution') : 'No contributions'} on ${long(date)}.`;
  const resting = busiest.count ? `Busiest day: ${describe(busiest.count, busiest.date)}` : '';
  $('#readout').textContent = resting;

  const grid = $('#days');
  data.days.forEach((day, i) => {
    const bead = el('i');
    bead.dataset.level = String(day.level);
    bead.dataset.label = describe(day.count, day.date);
    if (i === 0) bead.style.gridRowStart = String(offset + 1);
    grid.append(bead);
  });
  const read = (event: Event) => {
    const label = (event.target as HTMLElement).dataset.label;
    if (label) $('#readout').textContent = label;
  };
  grid.addEventListener('pointerover', read);
  grid.addEventListener('click', read);
  grid.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && ($('#readout').textContent = resting));

  const months = new Map<string, { count: number; week: number }>();
  data.days.forEach((day, i) => {
    const key = day.date.slice(0, 7);
    const month = months.get(key) ?? { count: 0, week: Math.floor((offset + i) / 7) };
    month.count += day.count;
    months.set(key, month);
  });
  let lastWeek = -4;
  for (const [key, month] of months) {
    if (month.week - lastWeek >= 3 && month.week < weeks - 2) {
      const span = el('span', {}, formatDate(`${key}-01`, { month: 'short' }));
      span.style.gridColumnStart = String(month.week + 1);
      $('#months').append(span);
      lastWeek = month.week;
    }
    $('#month-totals').append(el('li', {}, formatDate(`${key}-01`, { month: 'short', year: 'numeric' }), el('b', {}, String(month.count))));
  }
  // Narrow screens open on the most recent weeks.
  requestAnimationFrame(() => ($('#calendar').scrollLeft = $('#calendar').scrollWidth));
}

createPlanes(reducedMotion ? [] : $$('.plane'));

// The studio
let studio: Studio | null = null;
let theme = document.documentElement.dataset.theme as Theme;
const hero = $('.hero');
const stage = $('.stage');
const detail = $('#detail');
const index = $('#repositories');

function showDetail(i: number | null) {
  detail.hidden = i === null;
  if (i === null) return;
  const repo = repos[i];
  const days = lifetime(repo);
  // Long names may wrap, but only between their words.
  $('#detail-name').replaceChildren(...repo.name.split(/(?<=[-_])|(?<=[a-z])(?=[A-Z])/).flatMap((word, n) => (n ? [el('wbr'), word] : [word])));
  $('#detail-kind').replaceChildren(icon(groupOf(repo.language)), repo.language ?? 'No main language');
  $('#detail-text').textContent = repo.description ?? 'No description on GitHub.';
  $('#detail-created').textContent = short(repo.created);
  $('#detail-pushed').textContent = short(repo.pushed);
  $('#detail-days').textContent = days ? plural(days, 'day') : 'Same day';
  $<HTMLAnchorElement>('#detail-link').href = repo.url;
  $('#status').textContent = `Picked ${repo.name}.`;
}

function startStudio() {
  const intro = $('.intro');
  const dock = $('#dock');
  const tip = $('#tip');
  studio = createStudio(
    stage,
    repos.map((repo) => ({ name: repo.name, group: groupOf(repo.language), year: Number(repo.created.slice(0, 4)), days: lifetime(repo) })),
    {
      reducedMotion,
      theme,
      labels: $('#pins'),
      // On wide screens the stage runs behind the words and the controls.
      clearTop: () => (phone.matches ? 12 : intro.offsetTop + intro.offsetHeight + 8),
      clearBottom: () => (phone.matches ? 52 : dock.offsetHeight + 78),
      spot: () => {
        if (phone.matches) {
          // Centred in the room left above the sheet.
          const room = stage.clientHeight - detail.offsetHeight - 8;
          return { x: stage.clientWidth / 2, y: Math.max(70, room / 2), radius: Math.max(40, Math.min(62, room / 2.6)) };
        }
        const panel = stage.clientWidth - detail.offsetWidth - Math.max(24, (stage.clientWidth - 1180) / 2);
        const words = $('#who').getBoundingClientRect().right;
        const x = panel - 150;
        // Beside the panel, dropping below the introduction if the two would collide.
        const below = x - 90 < words;
        return { x, y: intro.offsetTop + intro.offsetHeight + (below ? 70 : -10), radius: 68 };
      },
      onPick: showDetail,
      onHover: (i, x, y) => {
        tip.hidden = i === null;
        if (i === null) return;
        tip.textContent = repos[i].name;
        const left = Math.max(8, Math.min(x - tip.offsetWidth / 2, stage.clientWidth - tip.offsetWidth - 8));
        tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(8, y - tip.offsetHeight - 10))}px)`;
      },
    },
  );
}

const touch = matchMedia('(pointer: coarse)').matches;
// The last sentence swaps for the keyboard version while the stage has keyboard focus.
$('#key').append(
  `Each of these ${repos.length} solids is one of my public repositories: shape and colour for the language, size for the time between creation and last push. `,
  el('span', { className: 'by-pointer' }, touch ? 'Tap one to look, or hold and throw it.' : 'Click one to look, or throw it.'),
  el('span', { className: 'by-keys' }, 'Arrow keys pick one, Escape puts it back.'),
);

// Controls
{
  const views = $$<HTMLButtonElement>('.segmented button');
  const thumb = $('.segmented .thumb');
  const slide = () => {
    const on = views.find((b) => b.getAttribute('aria-pressed') === 'true')!;
    thumb.style.width = `${on.offsetWidth}px`;
    thumb.style.transform = `translateX(${on.offsetLeft}px)`;
  };
  for (const button of views) {
    button.addEventListener('click', () => {
      for (const other of views) other.setAttribute('aria-pressed', String(other === button));
      slide();
      showList(false);
      studio?.setView(button.dataset.view as View);
    });
  }
  new ResizeObserver(slide).observe($('.segmented'));
  document.fonts.ready.then(slide);

  let filter: Group | null = null;
  const filters = $('#filters');
  for (const { id, label } of GROUPS) {
    const count = repos.filter((r) => groupOf(r.language) === id).length;
    const button = el('button', { type: 'button' }, icon(id), label, el('span', { className: 'count' }, String(count)));
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      filter = filter === id ? null : id;
      for (const other of filters.children) other.setAttribute('aria-pressed', String(other === button && filter !== null));
      showList(false);
      studio?.setFilter(filter);
      $('#status').textContent = filter ? `Showing ${plural(count, `${label} repository`, `${label} repositories`)}.` : 'Showing all repositories.';
    });
    filters.append(button);
  }
}

function showList(on: boolean) {
  if (!studio) return;
  index.hidden = !on;
  hero.classList.toggle('listing', on);
  const toggle = $('#as-list');
  toggle.setAttribute('aria-expanded', String(on));
  toggle.textContent = on ? 'Show the solids' : 'Show as list';
  if (on) studio.pick(null);
}
$('#as-list').addEventListener('click', () => {
  const on = index.hidden;
  showList(Boolean(on));
  if (on) index.focus({ preventScroll: true });
});

$('#close').addEventListener('click', () => {
  studio?.pick(null);
  stage.querySelector('canvas')?.focus({ preventScroll: true });
});
addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  studio?.pick(null);
  if (!studio || index.hidden) return;
  showList(false);
  $('#as-list').focus({ preventScroll: true });
});

for (const button of $$<HTMLButtonElement>('.find')) {
  button.addEventListener('click', () => {
    if (!studio) return;
    showList(false);
    // Far enough down that the whole stage is in view, which on small screens is not the top.
    const top = Math.max(0, window.scrollY + stage.getBoundingClientRect().bottom - window.innerHeight);
    window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    studio.pick(Number(button.dataset.index));
    $('#close').focus({ preventScroll: true });
  });
}

// Theme
const themeButton = $<HTMLButtonElement>('#theme');
const applyTheme = (next: Theme) => {
  theme = next;
  document.documentElement.dataset.theme = next;
  themeButton.setAttribute('aria-pressed', String(next === 'light'));
  studio?.setTheme(next);
};
themeButton.addEventListener('click', () => {
  applyTheme(theme === 'dark' ? 'light' : 'dark');
  try {
    localStorage.setItem('theme', theme);
  } catch {}
});
applyTheme(theme);

// Start once the font is in, so the stage knows how tall the words are.
document.fonts.ready.then(() => {
  try {
    startStudio();
  } catch (error) {
    console.warn('WebGL is not available, showing the list.', error);
    hero.classList.add('no-webgl');
    index.hidden = false;
    for (const button of $$('.find')) button.remove();
  }
});
