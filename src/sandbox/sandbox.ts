// Figure 1: the state the reader changes, its controls, and the printed code.
import { data, formatDate, GROUPS, type Group } from '../data';
import { projects } from '../content';
import source from './layouts.ts?raw';
import { run, spiral, stacks, sunflower, type Filter, type Layout, type Params, type Place } from './layouts';
import { firstYear, lastYear, marks, years, type Mark } from './repos';
import { createScene, type ModeId, type Scene } from './scene';
import { $, el, fixed, plural, scrubber, slider, type Range } from './ui';

interface Mode {
  label: string;
  layout: Layout;
  reads: string;
  params: Record<string, { label: string; value: number; min: number; max: number; step: number }>;
}

const MODES: Record<ModeId, Mode> = {
  sunflower: {
    label: 'Sunflower',
    layout: sunflower,
    reads: 'Oldest repository in the middle, newest outside. A taller peg had its last push longer after it was created. A dot on top marks one of the four projects.',
    params: {
      angle: { label: 'Angle between neighbours, degrees', value: 137.5, min: 0, max: 180, step: 0.1 },
      spacing: { label: 'Spacing', value: 0.62, min: 0.4, max: 0.9, step: 0.01 },
    },
  },
  spiral: {
    label: 'Spiral',
    layout: spiral,
    reads: `Time runs upwards from January ${firstYear}, and each year label marks 1 January. At 360 degrees a turn is one year, so the same month lines up from year to year.`,
    params: {
      turn: { label: 'Degrees turned per year', value: 360, min: 90, max: 720, step: 5 },
      rise: { label: 'Height climbed per year', value: 0.7, min: 0.25, max: 1.1, step: 0.05 },
    },
  },
  stacks: {
    label: 'Stacks',
    layout: stacks,
    reads: 'One block per repository, stacked by the year it was created and its main language.',
    params: {
      column: { label: 'Width of a year', value: 1.15, min: 0.9, max: 1.6, step: 0.05 },
      gap: { label: 'Gap between blocks', value: 0.06, min: 0, max: 0.4, step: 0.01 },
    },
  },
};

const MODE_IDS = Object.keys(MODES) as ModeId[];
const GROUP_IDS = GROUPS.map((g) => g.id);
const featured = new Set(projects.map((p) => p.repo.split('/').pop()!));

const defaultParams = (mode: ModeId): Params =>
  Object.fromEntries(Object.entries(MODES[mode].params).map(([key, p]) => [key, p.value]));
const defaultFilter = (): Filter => ({ langs: [...GROUP_IDS], from: firstYear, to: lastYear });

const state = {
  mode: 'sunflower' as ModeId,
  params: Object.fromEntries(MODE_IDS.map((m) => [m, defaultParams(m)])) as Record<ModeId, Params>,
  filter: defaultFilter(),
  selected: 'musiverion',
  highlight: null as { query: string; names: Set<string> } | null,
};

let scene: Scene | null = null;
let syncers: (() => void)[] = [];
let codeSyncers: ((shown: Mark[], places: Place[], at: number) => void)[] = [];

// Controls -----------------------------------------------------------------------

const paramRange = (mode: ModeId, key: string): Range => ({
  ...MODES[mode].params[key],
  get: () => state.params[mode][key],
  set: (value) => {
    state.params[mode][key] = value;
    render();
  },
});

const yearRange = (end: 'from' | 'to'): Range => ({
  label: end === 'from' ? 'First year shown' : 'Last year shown',
  min: firstYear,
  max: lastYear,
  step: 1,
  get: () => state.filter[end],
  set: (value) => {
    state.filter[end] = value;
    // The two ends push each other rather than cross.
    if (end === 'from') state.filter.to = Math.max(value, state.filter.to);
    else state.filter.from = Math.min(value, state.filter.from);
    render();
  },
});

function toggleLang(lang: Group) {
  const { langs } = state.filter;
  state.filter.langs = GROUP_IDS.filter((id) => (id === lang ? !langs.includes(id) : langs.includes(id)));
  render();
}

function setMode(mode: ModeId) {
  if (mode === state.mode) return;
  state.mode = mode;
  buildParams();
  buildCode();
  render();
}

function reset() {
  for (const mode of MODE_IDS) state.params[mode] = defaultParams(mode);
  state.filter = defaultFilter();
  state.highlight = null;
  state.selected = 'musiverion';
  render();
  scene?.resetView();
}

function buildModes() {
  const host = $('#modes');
  for (const mode of MODE_IDS) {
    const input = el('input', { type: 'radio', name: 'mode', value: mode, checked: mode === state.mode });
    input.addEventListener('change', () => setMode(mode));
    host.append(el('label', {}, input, el('span', {}, MODES[mode].label)));
    syncers.push(() => (input.checked = state.mode === mode));
  }
  $('#reset').addEventListener('click', reset);
}

let paramSyncers: (() => void)[] = [];
function buildParams() {
  paramSyncers = [];
  $('#params').replaceChildren(
    ...Object.entries(MODES[state.mode].params).map(([key, param]) => {
      const range = paramRange(state.mode, key);
      const input = slider(range);
      const output = el('output', { className: 'value' });
      paramSyncers.push(() => {
        input.update();
        output.textContent = fixed(range.get(), param.step);
      });
      return el('div', { className: 'param' }, el('span', { className: 'param-name' }, param.label), output, input.node);
    }),
  );
}

function buildFilters() {
  $('#langs').replaceChildren(
    ...GROUPS.map((group) => {
      const count = marks.filter((m) => m.group === group.id).length;
      const button = el(
        'button',
        { type: 'button', className: 'lang' },
        el('i', { className: `swatch ${group.id}` }),
        group.label,
        el('span', { className: 'value' }, String(count)),
      );
      button.addEventListener('click', () => toggleLang(group.id));
      syncers.push(() => button.setAttribute('aria-pressed', String(state.filter.langs.includes(group.id))));
      return button;
    }),
  );

  const most = Math.max(...years.map((y) => marks.filter((m) => m.year === y).length));
  const bars = years.map((year) => {
    const count = marks.filter((m) => m.year === year).length;
    const bar = el('i');
    bar.style.height = `${(count / most) * 100}%`;
    const column = el('span', { title: `${year}: ${plural(count, 'repository', 'repositories')}` }, bar);
    syncers.push(() => column.classList.toggle('off', year < state.filter.from || year > state.filter.to));
    return column;
  });
  const from = slider(yearRange('from'));
  const to = slider(yearRange('to'));
  const output = el('output', { className: 'value' });
  syncers.push(() => {
    from.update();
    to.update();
    const { filter } = state;
    output.textContent = filter.from === filter.to ? String(filter.from) : `${filter.from} to ${filter.to}`;
  });
  $('#years').replaceChildren(
    el('div', { className: 'param-name' }, 'Created in'),
    output,
    el('div', { className: 'histogram', attrs: { 'aria-hidden': 'true' } }, ...bars),
    el('label', {}, el('span', {}, 'From'), from.node),
    el('label', {}, el('span', {}, 'To'), to.node),
  );
}

// The printed code ---------------------------------------------------------------

/** The text between `// #region name` and `// #endregion` in layouts.ts. */
function region(name: string) {
  const match = source.match(new RegExp(`// #region ${name}\\r?\\n([\\s\\S]*?)\\r?\\n// #endregion`));
  return match ? match[1].split('\n') : [];
}

function highlightLine(line: string, params: string[]) {
  const nodes: (Node | string)[] = [];
  const token = /(\/\/.*$)|('[^']*')|\b(export|function|const|return)\b|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|([^A-Za-z_0-9'/]+|.)/g;
  for (const [text, comment, string, keyword, number, name] of line.matchAll(token)) {
    const kind = comment ? 'c' : string ? 's' : keyword ? 'k' : number ? 'n' : name && params.includes(name) ? 'p' : '';
    nodes.push(kind ? el('span', { className: kind }, text) : text);
  }
  return nodes;
}

const codeLine = (...children: (Node | string)[]) => el('span', { className: 'line' }, el('span', { className: 'src' }, ...children));

const format = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2));

function sourceLines(name: string, params: string[]) {
  return region(name).map((text) => {
    const line = codeLine(...highlightLine(text, params));
    // `select` has no `const` to report, so its `return` says how many it kept.
    if (name === 'select' && /^\s*return /.test(text)) {
      const result = el('span', { className: 'result' });
      line.append(result);
      codeSyncers.push((shown) => (result.textContent = `${shown.length} of ${marks.length}`));
    }
    const variable = name === 'constants' ? undefined : text.match(/^\s*const (\w+) =/)?.[1];
    if (variable) {
      const result = el('span', { className: 'result' });
      line.append(result);
      codeSyncers.push((shown, places, at) => {
        const value =
          variable === 'shown' ? plural(shown.length, 'repo') :
          variable === 'places' ? plural(places.length, 'place') :
          places[at]?.[variable] !== undefined ? format(places[at][variable]) : '';
        result.textContent = value;
      });
    }
    return line;
  });
}

function buildCode() {
  codeSyncers = [];
  const mode = state.mode;
  const names = Object.keys(MODES[mode].params);
  const text = (value: string) => highlightLine(value, names);
  const live = (range: Range) => {
    const control = scrubber(range);
    codeSyncers.push(control.update);
    return control.node;
  };

  const langs = GROUP_IDS.flatMap((id, i) => {
    const button = el('button', { type: 'button', className: 'code-lang' }, `'${id}'`);
    button.setAttribute('aria-label', `Show ${GROUPS[i].label} repositories`);
    button.addEventListener('click', () => toggleLang(id));
    codeSyncers.push(() => button.setAttribute('aria-pressed', String(state.filter.langs.includes(id))));
    return i ? [', ', button] : [button];
  });

  $('#code-values').replaceChildren(
    codeLine(...text('const filter = {')),
    codeLine('  langs: [', ...langs, '],'),
    codeLine('  from: ', live(yearRange('from')), ', to: ', live(yearRange('to')), ','),
    codeLine('};'),
    codeLine(...text('const params = {')),
    ...names.map((name) => codeLine('  ', el('span', { className: 'p' }, name), ': ', live(paramRange(mode, name)), ',')),
    codeLine('};'),
    codeLine(...text(`run(repos, filter, ${mode}, params);`)),
  );
  $('#code-layout').replaceChildren(...sourceLines(mode, names));
  $('#code-select').replaceChildren(...sourceLines('select', names));
  $('#code-rest').replaceChildren(
    ...['run', 'constants'].flatMap((name, i) => [...(i ? [codeLine('')] : []), ...sourceLines(name, names)]),
  );
}

// Readout, table and the render pass --------------------------------------------

function buildReadout() {
  const picker = $<HTMLSelectElement>('#picker');
  picker.addEventListener('change', () => {
    state.selected = picker.value;
    render();
  });
  $('#unplot').addEventListener('click', () => {
    state.highlight = null;
    render();
  });
}

function renderReadout(shown: Mark[], mark: Mark | undefined) {
  const picker = $<HTMLSelectElement>('#picker');
  const names = shown.map((m) => m.name).join();
  if (picker.dataset.names !== names) {
    picker.dataset.names = names;
    picker.replaceChildren(...[...shown].reverse().map((m) => el('option', { value: m.name }, m.name)));
  }
  picker.disabled = !mark;
  const facts = $('#facts');
  if (!mark) {
    facts.textContent = 'No repository is selected.';
    return;
  }
  picker.value = mark.name;
  const date = (d: string) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
  facts.replaceChildren(
    `${mark.language ?? 'No language listed'}. Created ${date(mark.created)}, last push ${date(mark.pushed)}. `,
    el('a', { href: mark.url }, 'Open on GitHub'),
  );
}

/** The table says what the figure shows: the chosen repository and any marked by a query. */
function renderTable(shown: Mark[], chosen: string | undefined) {
  const date = (d: string) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
  $('#fallback-count').textContent = `${plural(shown.length, 'repository', 'repositories')} in the figure, oldest first.`;
  $('#fallback-rows').replaceChildren(
    ...shown.map((m) => {
      const found = !!state.highlight?.names.has(m.name);
      const notes = [featured.has(m.name) ? ' (project)' : '', found ? ' (found by your query)' : ''];
      return el(
        'tr',
        { className: `${m.name === chosen ? 'chosen' : ''} ${found ? 'found' : ''}`.trim() },
        el('th', { scope: 'row' }, el('a', { href: m.url }, m.name), ...notes),
        el('td', {}, m.language ?? 'None listed'),
        el('td', { className: 'value' }, date(m.created)),
        el('td', { className: 'value' }, date(m.pushed)),
      );
    }),
  );
}

/** If the table is what the reader sees, bring the row they asked about into it. */
function revealRow(selector: string) {
  const table = $('#fallback');
  const row = table.querySelector(selector);
  if (table.hidden || !row) return;
  table.scrollTop += row.getBoundingClientRect().top - table.getBoundingClientRect().top - table.clientHeight / 3;
}

let tableKey = '';

function render() {
  const { mode, filter } = state;
  const { shown, places } = run(marks, filter, MODES[mode].layout, state.params[mode]);
  const reference = run(marks, defaultFilter(), MODES[mode].layout, defaultParams(mode)).places;
  const mark = shown.find((m) => m.name === state.selected) ?? shown[shown.length - 1];
  const at = mark ? shown.indexOf(mark) : -1;

  for (const sync of [...syncers, ...paramSyncers]) sync();
  for (const sync of codeSyncers) sync(shown, places, at);

  $('#reads').textContent = scene
    ? `${MODES[mode].reads} Colour is the main language GitHub reports.`
    : 'This browser cannot draw with WebGL, so the repositories are listed as a table. The code still computes a place for each one.';
  $('#worked').textContent = mark ? `${mark.name}, i = ${at}` : 'nothing';
  $('#empty').hidden = shown.length > 0;
  $('#plotted').hidden = !state.highlight;
  if (state.highlight) {
    const found = shown.filter((m) => state.highlight!.names.has(m.name)).length;
    $('#plotted-text').textContent = found
      ? `Marking ${found} found by “${state.highlight.query}”`
      : `The filters hide everything found by “${state.highlight.query}”`;
  }
  renderReadout(shown, mark);

  const key = [mark?.name, state.highlight?.query, ...shown.map((m) => m.name)].join();
  if (key !== tableKey) {
    tableKey = key;
    renderTable(shown, mark?.name);
  }

  scene?.update({
    mode,
    params: state.params[mode],
    shown,
    places,
    reference,
    selected: mark?.name ?? null,
    highlight: state.highlight?.names ?? null,
    featured,
  });
}

// Entry points -------------------------------------------------------------------

function buildTries() {
  const tries: Record<string, () => void> = {
    '90': () => angle(90),
    '180': () => angle(180),
    '137.5': () => angle(137.5),
    spiral: () => setMode('spiral'),
    stacks: () => setMode('stacks'),
  };
  const angle = (value: number) => {
    setMode('sunflower');
    state.params.sunflower.angle = value;
    render();
  };
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-try]')) {
    button.addEventListener('click', () => {
      tries[button.dataset.try!]();
      showFigure();
    });
  }
}

/** Scroll the stage into view if most of it is off screen. */
export function showFigure() {
  const stage = $('#stage');
  const box = stage.getBoundingClientRect();
  const seen = Math.min(box.bottom, innerHeight) - Math.max(box.top, 0);
  if (seen < box.height * 0.8) stage.scrollIntoView({ block: 'center' });
}

/** Choose a repository, widening the filter if it would be hidden. */
export function selectRepo(name: string) {
  const mark = marks.find((m) => m.name === name);
  if (!mark) return;
  state.selected = name;
  state.highlight = null;
  if (!state.filter.langs.includes(mark.group) || mark.year < state.filter.from || mark.year > state.filter.to)
    state.filter = defaultFilter();
  render();
  showFigure();
  revealRow('tr.chosen');
}

export function plot(query: string, names: string[]) {
  state.highlight = { query: query || 'everything', names: new Set(names) };
  state.filter = defaultFilter();
  if (!names.includes(state.selected)) state.selected = names[names.length - 1];
  render();
  showFigure();
  revealRow('tr.found');
}

export const themeChanged = () => scene?.readTheme();

export function initSandbox() {
  buildModes();
  buildParams();
  buildFilters();
  buildCode();
  buildReadout();
  buildTries();

  const host = $('#canvas');
  const fallback = $('#fallback');
  const toggle = $<HTMLButtonElement>('#as-table');
  try {
    scene = createScene(host, marks, {
      onSelect: (name) => {
        state.selected = name;
        render();
      },
    });
    toggle.addEventListener('click', () => {
      fallback.hidden = !fallback.hidden;
      toggle.setAttribute('aria-expanded', String(!fallback.hidden));
      toggle.textContent = fallback.hidden ? 'Read as a table' : 'Hide the table';
      if (!fallback.hidden) {
        // The table sits above this button, so take the reader to it.
        showFigure();
        fallback.focus({ preventScroll: true });
      }
    });
  } catch {
    // No WebGL: the table takes the figure's place, and the code still runs.
    $('#stage').classList.add('no-webgl');
    fallback.hidden = false;
    toggle.hidden = true;
  }

  if (matchMedia('(pointer: coarse)').matches) $('.turn').textContent = 'Swipe sideways to turn. Tap a mark.';
  $('#data-date').textContent = formatDate(data.updated, { day: 'numeric', month: 'long', year: 'numeric' });
  render();
}
