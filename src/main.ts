import '@fontsource/young-serif/latin-400.css';
import '@fontsource-variable/figtree/wght.css';
import './style.css';
import { data, formatDate, GROUPS, groupOf, time, type Group } from './data';
import type { Plant, PlantItem } from './plant';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const $$ = <T extends HTMLElement = HTMLElement>(selector: string) => [...document.querySelectorAll<T>(selector)];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const total = data.days.reduce((sum, day) => sum + day.count, 0);

// Stats
$('#stat-repos').textContent = String(data.repos.length);
$('#stat-contributions').textContent = total.toLocaleString('en-GB');
$('#stat-merged').textContent = String(data.pullRequests.filter((p) => p.state === 'merged').length);
$('#stat-since').textContent = data.joined.slice(0, 4);
$('#updated').textContent = `GitHub data from ${formatDate(data.updated, { day: 'numeric', month: 'long', year: 'numeric' })}.`;

// Pull requests
if (data.pullRequests.length) {
  const ordered = [...data.pullRequests].sort((a, b) => a.state.localeCompare(b.state) || b.date.localeCompare(a.date));
  $('#pr-list').replaceChildren(
    ...ordered.map((pr) => {
      const status = pr.state === 'merged' ? 'Merged' : 'In review';
      const stars = Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 }).format(pr.stars);
      return el(
        'li',
        {},
        el(
          'a',
          { href: pr.url },
          el('span', { className: `dot ${pr.state}` }),
          el('span', { className: 'repo' }, pr.repo),
          el('span', { className: `state ${pr.state}` }, status),
          el('span', { className: 'title' }, `${pr.title} (${stars} stars)`),
        ),
      );
    }),
  );
}

// Contribution graph
{
  const offset = new Date(time(data.days[0].date)).getUTCDay();
  const weeks = Math.ceil((offset + data.days.length) / 7);
  $('.heat').style.setProperty('--weeks', String(weeks));

  const label = (date: string, count: number) =>
    `${count} ${count === 1 ? 'contribution' : 'contributions'} on ${formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' })}`;

  const grid = $('#days');
  data.days.forEach((day, i) => {
    const cell = el('i');
    cell.dataset.level = String(day.level);
    cell.dataset.label = label(day.date, day.count);
    if (i === 0) cell.style.gridRowStart = String(offset + 1);
    grid.append(cell);
  });

  const months = new Map<string, { count: number; week: number }>();
  data.days.forEach((day, i) => {
    const key = day.date.slice(0, 7);
    const month = months.get(key) ?? { count: 0, week: Math.floor((offset + i) / 7) };
    month.count += day.count;
    months.set(key, month);
  });

  let lastWeek = -4;
  for (const [key, month] of months) {
    if (month.week - lastWeek >= 3 && month.week < weeks - 1) {
      const span = el('span', {}, formatDate(`${key}-01`, { month: 'short' }));
      span.style.gridColumnStart = String(month.week + 1);
      $('#months').append(span);
      lastWeek = month.week;
    }
    $('#month-totals').append(el('li', {}, formatDate(`${key}-01`, { month: 'short', year: 'numeric' }), el('b', {}, String(month.count))));
  }

  const tip = $('#heat-tip');
  const tile = $('#activity');
  grid.addEventListener('pointerover', (event) => {
    const cell = event.target as HTMLElement;
    if (!cell.dataset.label) return;
    tip.textContent = cell.dataset.label;
    tip.hidden = false;
    const box = tile.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    const left = rect.left - box.left + rect.width / 2 - tip.offsetWidth / 2;
    tip.style.left = `${Math.max(8, Math.min(left, box.width - tip.offsetWidth - 8))}px`;
    tip.style.top = `${rect.top - box.top - tip.offsetHeight - 8}px`;
  });
  grid.addEventListener('pointerleave', () => (tip.hidden = true));

  // Show the most recent weeks first on narrow screens.
  const toLatest = () => ($('#heat-scroll').scrollLeft = $('#heat-scroll').scrollWidth);
  toLatest();
  // Safari may not have applied the stylesheet yet.
  addEventListener('load', toLatest, { once: true });
}

// Stack: pick a tool to see where it was used
{
  const notes: Record<string, string> = {
    nestjs: 'keyloop-coding-challenge, a service booking app with a NestJS REST API.',
    node: 'keyloop-coding-challenge, a service booking app whose API runs on Node.js.',
    vue: 'user-management, a Vue 3 and Pinia dashboard, and the Vue skills merged into vudovn/ag-kit.',
    prisma: 'my-restaurant-app, built with Next.js, Prisma and tRPC.',
  };
  const cards = $$('.project');
  const buttons = $$<HTMLButtonElement>('#stack button');
  let pinned: string | null = null;

  const show = (tool: string | null) => {
    const matches = cards.filter((card) => card.dataset.stack!.split(' ').includes(tool ?? ''));
    for (const card of cards) {
      card.classList.toggle('match', matches.includes(card));
      card.classList.toggle('dim', matches.length > 0 && !matches.includes(card));
    }
    const names = matches.map((card) => card.querySelector('h3')!.textContent!.trim());
    const name = buttons.find((b) => b.dataset.tool === tool)?.textContent;
    $('#stack-note').textContent = !tool ? '' : (notes[tool] ? `${name}: ${notes[tool]}` : `${name}: ${new Intl.ListFormat('en').format(names)}.`);
  };

  for (const button of buttons) {
    const tool = button.dataset.tool!;
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(tool));
    button.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && show(pinned));
    button.addEventListener('click', () => {
      pinned = pinned === tool ? null : tool;
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === pinned)));
      show(pinned);
    });
  }
}

// Plant and its list view
{
  let plant: Plant | null = null;
  let group: Group | null = null;

  const list = $('#plant-list');
  const renderList = () => {
    const prs = group ? [] : data.pullRequests.map((pr) => ({ dot: pr.state, name: `${pr.repo} #${pr.number}`, url: pr.url, meta: pr.state === 'merged' ? 'Merged' : 'In review' }));
    const repos = [...data.repos]
      .reverse()
      .filter((r) => !group || groupOf(r.language) === group)
      .map((r) => ({ dot: groupOf(r.language), name: r.name, url: r.url, meta: `${r.language ?? 'Other'}, ${r.created.slice(0, 4)}` }));
    list.replaceChildren(...[...prs, ...repos].map((row) => el('li', {}, el('span', { className: `dot ${row.dot}` }), el('a', { href: row.url }, row.name), el('span', {}, row.meta))));
  };
  renderList();

  const legend = $('#legend');
  for (const { id, label } of GROUPS) {
    const count = data.repos.filter((r) => groupOf(r.language) === id).length;
    const button = el('button', { type: 'button' }, el('span', { className: `dot ${id}` }), `${label} ${count}`);
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      group = group === id ? null : id;
      [...legend.children].forEach((b) => b.setAttribute('aria-pressed', String(b === button && group !== null)));
      plant?.setGroup(group);
      renderList();
    });
    legend.append(button);
  }

  const toggle = $<HTMLButtonElement>('#plant-toggle');
  const showList = (on: boolean) => {
    list.hidden = !on;
    $('#plant-canvas').style.visibility = on ? 'hidden' : '';
    $('#plant-tip').hidden = true;
    $('.grow').style.visibility = on ? 'hidden' : '';
    toggle.setAttribute('aria-pressed', String(on));
    toggle.textContent = on ? 'Show plant' : 'Show as list';
  };
  toggle.addEventListener('click', () => showList(Boolean(list.hidden)));

  const tip = $('#plant-tip');
  const onHover = (item: PlantItem | null, x: number, y: number, touch: boolean) => {
    tip.hidden = !item;
    if (!item) return;
    tip.replaceChildren(el('strong', {}, item.title), el('span', {}, item.detail));
    if (touch) tip.append(el('a', { href: item.url }, 'Open on GitHub'));
    const stage = $('.plant-stage');
    tip.style.left = `${Math.max(0, Math.min(x + 14, stage.clientWidth - tip.offsetWidth))}px`;
    tip.style.top = `${Math.max(0, Math.min(y + 14, stage.clientHeight - tip.offsetHeight))}px`;
  };

  const slider = $<HTMLInputElement>('#year');
  const output = $('#year-out');
  const first = time(data.repos[0].created);
  const last = time(data.updated);
  const setGrowth = (value: number) => {
    slider.value = String(Math.round(value * 1000));
    const label = new Date(first + (last - first) * value).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    output.textContent = label;
    slider.setAttribute('aria-valuetext', label);
    plant?.setGrowth(value);
  };

  let animation = 0;
  const regrow = () => {
    cancelAnimationFrame(animation);
    if (reducedMotion) return setGrowth(1);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 3200));
      setGrowth(1 - Math.pow(1 - t, 2));
      if (t < 1) animation = requestAnimationFrame(step);
    };
    setGrowth(0);
    animation = requestAnimationFrame(step);
  };
  slider.addEventListener('input', () => {
    cancelAnimationFrame(animation);
    setGrowth(Number(slider.value) / 1000);
  });
  $('#replay').addEventListener('click', regrow);
  setGrowth(1);

  // Three.js loads after the text is on screen.
  Promise.all([import('./plant'), document.fonts.ready])
    .then(([{ createPlant }]) => {
      plant = createPlant($('#plant-canvas'), { reducedMotion, onHover });
      plant.setGroup(group);
      $('#plant-status').hidden = true;
      regrow();
    })
    .catch((error) => {
      console.warn(error);
      $('#plant-status').hidden = true;
      showList(true);
      toggle.hidden = true;
      $('.grow').hidden = true;
    });
}

// Pointer light on tiles
for (const tile of $$('.tile')) {
  tile.addEventListener('pointermove', (event) => {
    const rect = tile.getBoundingClientRect();
    tile.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    tile.style.setProperty('--my', `${event.clientY - rect.top}px`);
  });
}

// Current section in the top bar
{
  const links = $$<HTMLAnchorElement>('.bar li a');
  const sections = links.map((link) => $(link.hash));
  const update = () => {
    const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    const current = atEnd ? sections.at(-1) : [...sections].reverse().find((s) => s.getBoundingClientRect().top < window.innerHeight * 0.4);
    links.forEach((link) => link.setAttribute('aria-current', String(current !== undefined && link.hash === `#${current.id}`)));
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
}

// Copy link
{
  const button = $<HTMLButtonElement>('#copy');
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('https://thongdn34.github.io/');
      button.textContent = 'Link copied';
    } catch {
      button.textContent = 'thongdn34.github.io';
    }
    setTimeout(() => (button.textContent = 'Copy page link'), 2200);
  });
}
