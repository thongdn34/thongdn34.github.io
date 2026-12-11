// A tiny query language over the repository list: lang:ts year:2026 -lang:js game
import { formatDate } from '../data';
import { marks, type Mark } from './repos';
import { plot } from './sandbox';
import { $, el, list, plural } from './ui';

type Test = (m: Mark) => boolean;

const LANGS: Record<string, { label: string; test: Test }> = {
  ts: { label: 'TypeScript', test: (m) => m.language === 'TypeScript' },
  js: { label: 'JavaScript', test: (m) => m.language === 'JavaScript' },
  vue: { label: 'Vue', test: (m) => m.language === 'Vue' },
  html: { label: 'HTML', test: (m) => m.language === 'HTML' },
  css: { label: 'CSS', test: (m) => m.language === 'CSS' },
  python: { label: 'Python', test: (m) => m.language === 'Python' },
  rust: { label: 'Rust', test: (m) => m.language === 'Rust' },
  none: { label: 'not listed', test: (m) => m.language === null },
  other: { label: 'in the figure’s Other group', test: (m) => m.group === 'other' },
};
const ALIASES: Record<string, string> = { typescript: 'ts', javascript: 'js', py: 'python', rs: 'rust' };

function yearTest(value: string, get: (m: Mark) => number) {
  const match = value.match(/^(\d{4})?(\.\.)?(\d{4})?$/);
  if (!match || (!match[1] && !match[3])) return null;
  const [, , dots] = match;
  let [, a, , b] = match;
  // Typed backwards, a range still means what it says.
  if (a && b && a > b) [a, b] = [b, a];
  const from = a ? Number(a) : -Infinity;
  const to = dots ? (b ? Number(b) : Infinity) : from;
  const words = !dots ? `in ${a}` : a && b ? `from ${a} to ${b}` : a ? `in ${a} or later` : `in ${b} or earlier`;
  return { words, test: (m: Mark) => get(m) >= from && get(m) <= to };
}

/** Every term must match. A leading minus turns a term around. */
export function parse(query: string) {
  const tests: Test[] = [];
  const words: string[] = [];
  const problems: string[] = [];

  for (const term of query.trim().toLowerCase().split(/\s+/).filter(Boolean)) {
    const not = term.startsWith('-') && term.length > 1;
    const body = not ? term.slice(1) : term;
    const colon = body.indexOf(':');
    const key = colon < 0 ? '' : body.slice(0, colon);
    const value = colon < 0 ? body : body.slice(colon + 1);
    let test: Test | null = null;
    let phrase = '';

    if (key === 'lang') {
      const picked = value.split(',').filter(Boolean).map((v) => LANGS[ALIASES[v] ?? v]);
      if (picked.length && picked.every(Boolean)) {
        test = (m) => picked.some((l) => l.test(m));
        phrase = `language ${not ? 'is not' : 'is'} ${picked.map((l) => l.label).join(' or ')}`;
      } else problems.push(`“${term}” is not a language here. Try ${list(Object.keys(LANGS))}.`);
    } else if (key === 'year' || key === 'pushed') {
      const year = yearTest(value, key === 'year' ? (m) => m.year : (m) => Number(m.pushed.slice(0, 4)));
      if (year) {
        test = year.test;
        phrase = `${not ? 'not ' : ''}${key === 'year' ? 'created' : 'last pushed'} ${year.words}`;
      } else problems.push(`“${term}” needs a year, such as ${key}:2026 or ${key}:2018..2019.`);
    } else if (key) {
      problems.push(`There is no “${key}” field. The fields are lang, year and pushed.`);
    } else {
      test = (m) => `${m.name} ${m.description ?? ''}`.toLowerCase().includes(value);
      phrase = `name or description ${not ? 'does not contain' : 'contains'} “${value}”`;
    }

    if (test) {
      const t = test;
      tests.push(not ? (m) => !t(m) : t);
      words.push(phrase);
    }
  }

  return { match: (m: Mark) => tests.every((t) => t(m)), words, problems };
}

const COLUMNS: { label: string; get: (m: Mark) => string }[] = [
  { label: 'Repository', get: (m) => m.name.toLowerCase() },
  { label: 'Language', get: (m) => m.language ?? '' },
  { label: 'Created', get: (m) => m.created },
  { label: 'Last push', get: (m) => m.pushed },
];

const PAGE = 8;

export function initQuery() {
  const input = $<HTMLInputElement>('#query');
  const more = $<HTMLButtonElement>('#more');
  let sort = { column: 2, down: true };
  let all = false;
  let found: Mark[] = [];

  const heads = COLUMNS.map((column, i) => {
    const button = el('button', { type: 'button' }, column.label);
    const th = el('th', { scope: 'col' }, button);
    button.addEventListener('click', () => {
      sort = { column: i, down: sort.column === i ? !sort.down : i > 1 };
      render();
    });
    return th;
  });
  $('#result-head').replaceChildren(el('tr', {}, ...heads));

  const date = (d: string) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });

  function render() {
    const { match, words, problems } = parse(input.value);
    const get = COLUMNS[sort.column].get;
    found = problems.length ? [] : marks.filter(match).sort((a, b) => get(a).localeCompare(get(b)) * (sort.down ? -1 : 1));
    heads.forEach((th, i) => {
      if (i === sort.column) th.setAttribute('aria-sort', sort.down ? 'descending' : 'ascending');
      else th.removeAttribute('aria-sort');
    });

    $('#read-as').textContent = problems.length
      ? problems[0]
      : words.length ? `Read as: ${list(words)}.` : 'An empty query matches everything.';
    $('#read-as').classList.toggle('problem', problems.length > 0);
    $('#count').textContent = `${found.length} of ${plural(marks.length, 'repository', 'repositories')}`;
    $<HTMLButtonElement>('#plot').disabled = !found.length;

    const rows = (all ? found : found.slice(0, PAGE)).map((m) =>
      el(
        'tr',
        {},
        el('th', { scope: 'row' }, el('a', { href: m.url }, m.name)),
        el('td', {}, el('i', { className: `swatch ${m.group}` }), m.language ?? 'None'),
        el('td', { className: 'value' }, date(m.created)),
        el('td', { className: 'value' }, date(m.pushed)),
      ),
    );
    if (!found.length && !problems.length)
      rows.push(el('tr', {}, el('td', { colSpan: 4 }, 'Nothing matches. Remove a term, or try one of the examples.')));
    $('#result-rows').replaceChildren(...rows);

    more.hidden = found.length <= PAGE;
    more.textContent = all ? 'Show fewer' : `Show all ${found.length}`;
  }

  input.addEventListener('input', () => {
    all = false;
    render();
  });
  more.addEventListener('click', () => {
    all = !all;
    render();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-query]')) {
    button.addEventListener('click', () => {
      input.value = button.dataset.query!;
      all = false;
      render();
    });
  }
  $('#query-form').addEventListener('submit', (event) => {
    event.preventDefault();
    render();
  });
  $('#plot').addEventListener('click', () => plot(input.value.trim(), found.map((m) => m.name)));
  render();
}
