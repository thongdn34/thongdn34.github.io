// The reading sections: projects, pull requests, stack and the past year.
import { projects, stack } from '../content';
import { data, formatDate, time } from '../data';
import { marks } from './repos';
import { selectRepo } from './sandbox';
import { $, el, list, plural } from './ui';

const long = (date: string) => formatDate(date, { day: 'numeric', month: 'long', year: 'numeric' });
const short = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });

export function initProjects() {
  $('#project-list').replaceChildren(
    ...projects.map((project) => {
      const name = project.repo.split('/').pop()!;
      const mark = marks.find((m) => m.name === name);
      const find = el('button', { type: 'button', className: 'hand' }, 'Find it in Figure 1');
      find.addEventListener('click', () => selectRepo(name));
      return el(
        'article',
        { className: 'project essay', id: `project-${project.id}` },
        el(
          'div',
          {},
          el('h3', {}, project.title),
          el('p', {}, project.description),
          el('ul', { className: 'tags', attrs: { 'aria-label': 'Built with' } }, ...project.tags.map((tag) => el('li', {}, tag))),
          el(
            'p',
            { className: 'links' },
            ...(project.live ? [el('a', { href: project.live.url }, project.live.label)] : []),
            el('a', { href: project.repo, attrs: { 'aria-label': `${project.title} source on GitHub` } }, 'Source on GitHub'),
          ),
        ),
        el(
          'aside',
          { className: 'margin' },
          ...(mark
            ? [
                el('p', {}, `Repository created ${long(mark.created)}. Last push ${long(mark.pushed)}. GitHub lists its main language as ${mark.language ?? 'none'}.`),
                find,
              ]
            : []),
        ),
      );
    }),
  );
}

export function initPullRequests() {
  const ordered = [...data.pullRequests].sort((a, b) => a.state.localeCompare(b.state) || b.date.localeCompare(a.date));
  $('#pr-list').replaceChildren(
    ...ordered.map((pr) =>
      el(
        'li',
        {},
        el('span', { className: `status ${pr.state}` }, pr.state === 'merged' ? 'Merged' : 'In review'),
        el(
          'div',
          {},
          el('h3', {}, el('a', { href: pr.url }, `${pr.repo} #${pr.number}`)),
          el('p', {}, pr.title),
          el('p', { className: 'note' }, `${long(pr.date)}. The repository has ${pr.stars.toLocaleString('en-GB')} stars.`),
        ),
      ),
    ),
  );
  const merged = ordered.filter((p) => p.state === 'merged').length;
  $('#pr-summary').textContent = `${merged} merged and ${ordered.length - merged} still in review.`;
}

/** A table of tools against projects: pick a row to read where the tool was used. */
export function initStack() {
  const table = $('#stack-table');
  const answer = $('#stack-answer');
  const rows: HTMLTableRowElement[] = [];
  const buttons: HTMLButtonElement[] = [];

  table.querySelector('thead')!.replaceChildren(
    el(
      'tr',
      {},
      el('th', { scope: 'col' }, 'Tool'),
      ...projects.map((p) => el('th', { scope: 'col' }, el('span', {}, p.title))),
      el('th', { scope: 'col' }, el('span', {}, 'Elsewhere')),
    ),
  );

  const cell = (used: boolean) => el('td', { className: used ? 'used' : '' }, el('span', { className: 'sr' }, used ? 'used' : 'not used'));

  const pick = (index: number) => {
    const tool = stack[index];
    const used = projects.filter((p) => p.stack.includes(tool.id));
    rows.forEach((row, i) => row.classList.toggle('picked', i === index));
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    const links = used.flatMap((p, i) => {
      const link = el('a', { href: `#project-${p.id}` }, p.title);
      return i === 0 ? [link] : [i === used.length - 1 ? ' and ' : ', ', link];
    });
    answer.replaceChildren(
      el('strong', {}, tool.label),
      ...(used.length ? [' is used in ', ...links, '.'] : [` is used in ${tool.note ?? 'other work'}`]),
    );
  };

  table.querySelector('tbody')!.replaceChildren(
    ...stack.map((tool, i) => {
      const button = el('button', { type: 'button' }, tool.label);
      const row = el(
        'tr',
        {},
        el('th', { scope: 'row' }, button),
        ...projects.map((p) => cell(p.stack.includes(tool.id))),
        cell(!!tool.note),
      );
      row.addEventListener('click', () => pick(i));
      rows.push(row);
      buttons.push(button);
      return row;
    }),
  );
  pick(stack.findIndex((t) => t.id === 'nextjs'));
}

type Bin = 'day' | 'week' | 'month';

interface Bar {
  label: string;
  count: number;
}

function bins(size: Bin): Bar[] {
  const { days } = data;
  if (size === 'day') return days.map((d) => ({ label: short(d.date), count: d.count }));
  if (size === 'week') {
    const weeks: Bar[] = [];
    for (let i = 0; i < days.length; i += 7) {
      const week = days.slice(i, i + 7);
      weeks.push({ label: `${short(week[0].date)} to ${short(week[week.length - 1].date)}`, count: week.reduce((s, d) => s + d.count, 0) });
    }
    return weeks;
  }
  const months = new Map<string, number>();
  for (const d of days) months.set(d.date.slice(0, 7), (months.get(d.date.slice(0, 7)) ?? 0) + d.count);
  return [...months].map(([key, count]) => ({ label: formatDate(`${key}-01`, { month: 'long', year: 'numeric' }), count }));
}

export function initActivity() {
  const { days } = data;
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const active = days.filter((d) => d.count > 0).length;
  const busiest = days.reduce((a, b) => (b.count > a.count ? b : a));
  $('#activity-summary').textContent =
    `${total} contributions on ${plural(active, 'day')} between ${long(days[0].date)} and ${long(days[days.length - 1].date)}. ` +
    (busiest.count ? `The busiest day was ${long(busiest.date)}, with ${busiest.count}.` : '');

  const plot = $('#bars');
  const readout = $('#bar-readout');
  let bars = bins('week');
  let cursor = -1;

  const describe = (i: number) => `${bars[i].label}: ${plural(bars[i].count, 'contribution')}`;

  function point(i: number) {
    cursor = i;
    [...plot.children].forEach((node, n) => node.classList.toggle('at', n === i));
    readout.textContent = i < 0 ? 'Point at a bar, or focus the chart and use the arrow keys.' : describe(i);
  }

  function draw(size: Bin) {
    bars = bins(size);
    // An even ceiling, so that the middle gridline is a whole number.
    const max = Math.ceil(Math.max(...bars.map((b) => b.count)) / 2) * 2;
    plot.dataset.bin = size;
    plot.replaceChildren(
      ...bars.map((bar) => {
        const fill = el('i');
        fill.style.height = `${(bar.count / max) * 100}%`;
        return el('span', {}, fill);
      }),
    );
    $('#bar-max').textContent = String(max);
    $('#bar-half').textContent = String(max / 2);
    point(-1);
  }

  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="bin"]'))
    input.addEventListener('change', () => draw(input.value as Bin));

  // The whole column is the target, not just the bar.
  const hover = (event: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    point(Math.max(0, Math.min(bars.length - 1, Math.floor(((event.clientX - box.left) / box.width) * bars.length))));
  };
  plot.addEventListener('pointermove', hover);
  plot.addEventListener('pointerdown', hover);
  plot.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && point(-1));
  plot.addEventListener('keydown', (event) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    point(cursor < 0 ? bars.length - 1 : Math.max(0, Math.min(bars.length - 1, cursor + step)));
  });

  // Month names under the plot, placed by the day each month starts.
  const first = time(days[0].date);
  const span = time(days[days.length - 1].date) - first;
  const starts = days.filter((d) => d.date.endsWith('-01'));
  $('#bar-months').replaceChildren(
    ...starts.map((d) => {
      const label = el('span', {}, formatDate(d.date, { month: 'short' }));
      label.style.left = `${((time(d.date) - first) / span) * 100}%`;
      return label;
    }),
  );

  $('#month-rows').replaceChildren(
    ...bins('month').map((m) => el('tr', {}, el('th', { scope: 'row' }, m.label), el('td', { className: 'value' }, String(m.count)))),
  );
  draw('week');
}

/** The sentences under Figure 1 are counted from the data, not written by hand. */
export function initCounts() {
  const inYear = (year: number) => marks.filter((m) => m.year === year);
  const firstTs = marks.find((m) => m.language === 'TypeScript');
  const empty = [];
  for (let y = marks[0].year; y <= marks[marks.length - 1].year; y++) if (!inYear(y).length) empty.push(String(y));

  for (const node of document.querySelectorAll('[data-count="repos"]')) node.textContent = String(marks.length);
  $('#count-empty').textContent = empty.length ? ` No public repository was created in ${list(empty)}.` : '';
  const early = marks.filter((m) => m.year <= 2019);
  const js = early.filter((m) => m.language === 'JavaScript').length;
  $('#count-shift').textContent =
    (early.length ? `${js} of the ${early.length} repositories from 2018 and 2019 are JavaScript.` : '') +
    (firstTs ? ` The first TypeScript one dates from ${formatDate(firstTs.created, { month: 'long', year: 'numeric' })}.` : '');
}
