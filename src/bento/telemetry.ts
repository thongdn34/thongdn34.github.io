// Readouts: ring centre, text version of the ring, clock, recent windows, daily trace, languages.
import { data, formatDate, GROUPS, groupOf, time } from '../data';
import {
  $, activeDay, busiest, days, el, emit, events, hoverDay, lastDays, longDate, peak, pinDay,
  plural, repoLit, setLens, state, still, subscribe, total,
} from './state';

const SVG = 'http://www.w3.org/2000/svg';
const N = days.length;

/** Type as a gauge: the bigger the value, the wider and heavier the figure. */
function gauge(node: HTMLElement, share: number) {
  const t = Math.sqrt(Math.max(0, Math.min(1, share)));
  node.style.setProperty('--wd', String(Math.round(62 + t * 63)));
  node.style.setProperty('--wg', String(Math.round(200 + t * 700)));
}

function describeEvents(i: number) {
  const { prs, repos } = events[i];
  return [
    ...prs.map((pr) => `${pr.state === 'merged' ? 'Merged' : 'Opened'} ${pr.repo} #${pr.number}`),
    ...repos.map(({ repo, kind }) => `${repo.name} ${kind}`),
  ];
}

/* ---------- Centre of the ring ---------- */

function core() {
  const box = $('#core');
  const num = $('#core-num');
  const scene = $('#scene');
  const release = $<HTMLButtonElement>('#release');

  const render = () => {
    const i = activeDay();
    box.classList.toggle('on-day', i !== null);
    release.disabled = state.pin === null && state.window === N && !state.turned;
    if (i === null) {
      const recent = state.window < N ? lastDays(state.window) : { count: total, active: lastDays(N).active };
      num.textContent = String(recent.count);
      gauge(num, 0.62);
      $('#core-unit').textContent = 'contributions';
      $('#core-when').textContent = `in ${state.window} days to ${longDate(days[N - 1].date)}\n${recent.active} of them active`;
      $('#core-events').textContent = '';
    } else {
      const day = days[i];
      num.textContent = String(day.count);
      gauge(num, day.count / peak);
      $('#core-unit').textContent = day.count === 1 ? 'contribution' : 'contributions';
      $('#core-when').textContent = formatDate(day.date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      const list = describeEvents(i);
      $('#core-events').textContent = list.slice(0, 2).join(', ') + (list.length > 2 ? ` and ${list.length - 2} more` : '');
    }
    const at = i ?? N - 1;
    scene.setAttribute('aria-valuenow', String(at + 1));
    scene.setAttribute('aria-valuetext', [`${plural(days[at].count, 'contribution')} on ${longDate(days[at].date)}`, ...describeEvents(at)].join(', '));
  };
  subscribe((change) => (change === 'day' || change === 'window') && render());
  render();

  // Keyboard: the ring is a slider over days.
  scene.addEventListener('keydown', (event) => {
    const from = state.pin ?? N - 1;
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -7, ArrowUp: 7, PageDown: -30, PageUp: 30, Home: -N, End: N };
    if (!(event.key in step)) return;
    event.preventDefault();
    pinDay(Math.max(0, Math.min(N - 1, state.pin === null ? N - 1 : from + step[event.key])));
  });

  $('#busiest').addEventListener('click', () => pinDay(busiest));
  $('#busiest').hidden = days.every((d) => !d.count);
  $('#today').addEventListener('click', () => pinDay(N - 1));
  release.addEventListener('click', () => {
    state.window = N;
    state.turned = false;
    pinDay(null);
    emit('window');
  });
}

/* ---------- Text version of the ring ---------- */

function textVersion() {
  const months = new Map<string, { count: number; active: number }>();
  for (const day of days) {
    const key = day.date.slice(0, 7);
    const month = months.get(key) ?? { count: 0, active: 0 };
    month.count += day.count;
    month.active += day.count > 0 ? 1 : 0;
    months.set(key, month);
  }
  const table = (head: string[], rows: string[][]) =>
    el(
      'table',
      {},
      el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))),
      el('tbody', {}, ...rows.map((row) => el('tr', {}, ...row.map((cell) => el('td', {}, cell))))),
    );
  const dated = days
    .map((day, i) => ({ day, i }))
    .filter(({ day, i }) => day.count || events[i].prs.length || events[i].repos.length)
    .reverse();

  $('#fallback').append(
    el('p', {}, `${total} contributions between ${longDate(days[0].date)} and ${longDate(days[N - 1].date)}.`),
    el('h3', {}, 'By month'),
    table(
      ['Month', 'Contributions', 'Active days'],
      [...months].reverse().map(([key, m]) => [formatDate(`${key}-01`, { month: 'long', year: 'numeric' }), String(m.count), String(m.active)]),
    ),
    el('h3', {}, 'Days with something on them'),
    table(
      ['Day', 'Contributions', 'Pull requests and repositories'],
      dated.map(({ day, i }) => [longDate(day.date), String(day.count), describeEvents(i).join(', ')]),
    ),
  );
}

/* ---------- Clock ---------- */

function clock() {
  const zone = 'Asia/Ho_Chi_Minh';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const node = $<HTMLTimeElement>('#time');

  // UTC+7 all year; the visitor's offset comes from their own clock.
  const hours = 7 + new Date().getTimezoneOffset() / 60;
  const apart = `${plural(Math.abs(hours), 'hour')} ${hours > 0 ? 'ahead of' : 'behind'} you`;
  $('#offset').textContent = hours === 0 ? 'UTC+7, the same time as yours.' : `UTC+7, ${apart}.`;

  const tick = () => {
    const now = new Date();
    const text = parts.format(now);
    const [h, m, s] = text.split(':');
    // With reduced motion the seconds are left out and the clock only changes once a minute.
    node.replaceChildren(`${h}:${m}`, ...(still ? [] : [el('small', {}, `:${s}`)]));
    node.dateTime = `${h}:${m}`;
    $('#now-mark').style.left = `${((Number(h) + Number(m) / 60) / 24) * 100}%`;
    setTimeout(tick, still ? 60_000 : 1000 - now.getMilliseconds() + 5);
  };
  tick();
}

/* ---------- Recent windows ---------- */

function windows() {
  const sizes = [7, 30, 90, N];
  const buttons = sizes.map((size) => {
    const { count, active } = lastDays(size);
    const button = el(
      'button',
      { type: 'button' },
      el('b', {}, String(count)),
      el('span', {}, `${size} days`),
      el('small', {}, `${active} active`),
    );
    button.setAttribute('aria-label', `Last ${size} days: ${plural(count, 'contribution')} on ${plural(active, 'day')}`);
    button.addEventListener('click', () => {
      state.window = size;
      pinDay(null);
      emit('window');
    });
    return button;
  });
  $('#windows').append(...buttons);
  // The windows end where the data ends, not on the day the page is read.
  $('#windows-title').textContent = `Contributions to ${longDate(days[N - 1].date)}`;
  const render = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(sizes[i] === state.window)));
  subscribe((change) => change === 'window' && render());
  render();
}

/* ---------- Daily trace ---------- */

function trace() {
  const svg = $<SVGSVGElement>('#trace-svg');
  const plot = $('#plot');
  const scrub = $<HTMLInputElement>('#scrub');
  const out = $<HTMLOutputElement>('#trace-out');

  // One unit per day across; the height is the busiest day, with a little headroom.
  const H = 100;
  const y = (count: number) => H - (count / peak) * (H - 12);
  svg.setAttribute('viewBox', `0 0 ${N} ${H}`);
  const shape = (tag: string, attributes: Record<string, string | number>) => {
    const node = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    svg.append(node);
    return node;
  };

  const windowRect = shape('rect', { class: 't-window', y: 0, height: H });
  const spanRect = shape('rect', { class: 't-span', y: 0, height: H });
  for (const count of [0, peak / 2, peak]) shape('line', { class: 't-grid', x1: 0, x2: N, y1: y(count), y2: y(count) });
  // A step trace: each day holds its value for its own width.
  const steps = days.map((d, i) => `L${i} ${y(d.count)}H${i + 1}`).join('');
  shape('path', { class: 't-area', d: `M0 ${H}${steps}V${H}Z` });
  shape('path', { class: 't-line', d: `M0 ${y(days[0].count)}${steps}` });
  const cursor = shape('line', { class: 't-cursor', y1: 0, y2: H });

  plot.append(el('span', { className: 'y-max' }, `${peak} a day at most`));

  const dots = events.flatMap(({ prs, repos }, i) => {
    const left = `${((i + 0.5) / N) * 100}%`;
    for (const pr of prs) {
      const mark = el('i', { className: `event pr ${pr.state}` });
      mark.style.left = left;
      plot.append(mark);
    }
    return repos.map(({ repo }) => {
      const mark = el('i', { className: 'event' });
      mark.style.left = left;
      mark.style.setProperty('--c', `var(--${groupOf(repo.language)})`);
      plot.append(mark);
      return { mark, repo };
    });
  });

  const months = $('#months');
  days.forEach((day, i) => {
    if (!day.date.endsWith('-01')) return;
    const span = el('span', {}, formatDate(day.date, { month: 'short' }).slice(0, 3));
    span.style.left = `${(i / N) * 100}%`;
    months.append(span);
  });
  // On narrow screens name every second or third month, evenly, and none that would stick out.
  new ResizeObserver(() => {
    const stride = Math.max(1, Math.ceil(34 / (months.clientWidth / 12)));
    months.querySelectorAll('span').forEach((span, i) => {
      span.hidden = false;
      span.hidden = i % stride !== 0 || span.offsetLeft + span.offsetWidth > months.clientWidth;
    });
  }).observe(months);

  const render = () => {
    const i = activeDay();
    const at = i ?? N - 1;
    cursor.setAttribute('x1', String(at + 0.5));
    cursor.setAttribute('x2', String(at + 0.5));
    cursor.style.display = i === null ? 'none' : '';
    scrub.value = String(at);
    const text = `${plural(days[at].count, 'contribution')}, ${longDate(days[at].date)}`;
    scrub.setAttribute('aria-valuetext', text);
    out.value = i === null ? 'Drag across to read a day' : text;

    const size = state.window < N ? state.window : 0;
    windowRect.setAttribute('x', String(N - size));
    windowRect.setAttribute('width', String(size));
    spanRect.setAttribute('x', String(state.span?.[0] ?? 0));
    spanRect.setAttribute('width', String(state.span ? state.span[1] - state.span[0] + 1 : 0));
    for (const { mark, repo } of dots) mark.classList.toggle('off', !repoLit(repo));
  };
  subscribe(render);
  render();

  const read = (event: PointerEvent) => {
    const rect = plot.getBoundingClientRect();
    return Math.max(0, Math.min(N - 1, Math.floor(((event.clientX - rect.left) / rect.width) * N)));
  };
  let down: { x: number; y: number } | null = null;
  plot.addEventListener('pointerdown', (event) => {
    down = { x: event.clientX, y: event.clientY };
  });
  plot.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse' || down) hoverDay(read(event));
  });
  plot.addEventListener('pointerup', (event) => {
    // A tap or the end of a drag keeps the day; a mouse click on the pinned day releases it.
    const i = read(event);
    if (down) pinDay(event.pointerType === 'mouse' && i === state.pin ? null : i);
    down = null;
  });
  plot.addEventListener('pointercancel', () => {
    down = null;
    hoverDay(null);
  });
  plot.addEventListener('pointerleave', (event) => event.pointerType === 'mouse' && hoverDay(null));
  scrub.addEventListener('input', () => pinDay(Number(scrub.value)));
}

/* ---------- Languages ---------- */

function languages() {
  const repos = data.repos.length;
  $('#repo-total').textContent = `${repos} public repositories`;
  const counts = GROUPS.map((g) => data.repos.filter((r) => groupOf(r.language) === g.id).length);
  const most = Math.max(...counts);

  const buttons = GROUPS.map((group, i) => {
    const num = el('b', {}, String(counts[i]));
    gauge(num, counts[i] / most);
    const fill = el('span', { className: 'fill' });
    const track = el('span', { className: 'track' }, fill);
    const button = el(
      'button',
      { type: 'button' },
      num,
      el('span', { className: 'name' }, group.label),
      el('span', { className: 'pct' }, `${Math.round((counts[i] / repos) * 100)}% of repos`),
      track,
    );
    button.style.setProperty('--share', `${(counts[i] / repos) * 100}%`);
    button.style.setProperty('--c', `var(--${group.id})`);
    button.addEventListener('click', () => setLens({ kind: 'lang', id: group.id }));
    return button;
  });
  $('#langs').append(...buttons);

  const render = () =>
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(state.lens?.kind === 'lang' && state.lens.id === GROUPS[i].id)));
  subscribe((change) => change === 'lens' && render());
  render();
}

/* ---------- Data age ---------- */

function age() {
  const old = Math.max(0, Math.floor((Date.now() - time(data.updated)) / 86_400_000));
  const when = old === 0 ? 'today' : `${plural(old, 'day')} ago`;
  $('#age').replaceChildren('Data ', el('span', { className: 'long' }, `from ${longDate(data.updated)}, `), `fetched ${when}`);
  $('#foot-data').textContent = `Public GitHub data as of ${longDate(data.updated)}. Account opened ${longDate(data.joined)}.`;
}

export function telemetry() {
  core();
  textVersion();
  clock();
  windows();
  trace();
  languages();
  age();
}

