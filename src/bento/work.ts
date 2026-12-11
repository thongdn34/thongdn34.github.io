// Projects, pull request pipeline, repositories by year and the stack matrix.
import { projects, stack, type Project } from '../content';
import { data, groupOf, time, type PullRequest, type Repo } from '../data';
import {
  $, $$, activeDay, dayIndex, days, el, flip, longDate, plural, repoLit, repoName, setLens, setSpan, state,
  subscribe, toolLabel,
} from './state';

const N = days.length;
const compact = Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 0 });

/* ---------- Projects ---------- */

function lifeStrip(repo: Repo) {
  const first = time(days[0].date);
  const clamp = (date: string) => Math.max(0, Math.min(N - 1, Math.round((time(date) - first) / 86_400_000)));
  const inWindow = time(repo.pushed) >= first;
  const range: [number, number] | null = inWindow ? [clamp(repo.created), clamp(repo.pushed)] : null;

  const track = el('div', { className: 'life-track' });
  // Ticks on the first of each month of the window.
  days.forEach((day, i) => {
    if (!day.date.endsWith('-01')) return;
    const tick = el('b');
    tick.style.left = `${(i / N) * 100}%`;
    track.append(tick);
  });
  if (range) {
    const bar = el('i');
    bar.style.left = `min(${(range[0] / N) * 100}%, 100% - 4px)`;
    bar.style.width = `${((range[1] - range[0] + 1) / N) * 100}%`;
    track.append(bar);
  }
  track.setAttribute('aria-hidden', 'true');
  const dates = repo.created === repo.pushed
    ? `created and last pushed ${longDate(repo.created)}`
    : `created ${longDate(repo.created)}${time(repo.created) < first ? ' (before this strip starts)' : ''}, last push ${longDate(repo.pushed)}`;
  const node = el('div', { className: 'life' }, track, el('p', {}, `${repo.language ?? 'No language'} repository, ${dates}`));
  node.style.setProperty('--c', `var(--${groupOf(repo.language)})`);
  return { node, range };
}

function projectCard(project: Project) {
  const repo = data.repos.find((r) => r.name === repoName(project.repo));
  const life = repo && lifeStrip(repo);
  const actions = el('p', { className: 'actions' });
  if (project.live) actions.append(el('a', { className: 'btn solid', href: project.live.url }, project.live.label));
  actions.append(el('a', { className: 'btn', href: project.repo }, 'Read the code'));

  const card = el(
    'article',
    { className: 'm project' },
    el('h3', {}, project.title),
    el('p', { className: 'desc' }, project.description),
    el('ul', { className: 'tags' }, ...project.tags.map((tag) => el('li', {}, tag))),
    actions,
    ...(life ? [life.node] : []),
  );

  if (life?.range) {
    const { range } = life;
    card.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && setSpan(range));
    card.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && setSpan(null));
    card.addEventListener('focusin', () => setSpan(range));
    card.addEventListener('focusout', () => setSpan(null));
  }
  return { project, card };
}

function work() {
  const grid = $('#projects');
  const cards = projects.map(projectCard);
  grid.append(...cards.map((c) => c.card));
  $('#work-note').textContent = `Each strip is the year to ${longDate(days[N - 1].date)}, ticked by month. The block runs from a repository's creation to its last push.`;

  const matches = (project: Project) => {
    const { lens } = state;
    if (!lens) return false;
    return lens.kind === 'lang' ? project.group === lens.id : project.stack.includes(lens.id);
  };

  const render = () => {
    // Matching projects move to the front; the others keep their order behind them.
    const ordered = [...cards].sort((a, b) => Number(matches(b.project)) - Number(matches(a.project)));
    const moved = ordered.some((c, i) => grid.children[i] !== c.card);
    const apply = () => {
      for (const { project, card } of cards) {
        card.classList.toggle('match', matches(project));
        card.classList.toggle('unmatch', !!state.lens && !matches(project));
        card.querySelectorAll('.tags li').forEach((tag) => {
          tag.classList.toggle('lit', state.lens?.kind === 'tool' && tag.textContent === toolLabel(state.lens.id));
        });
      }
      if (moved) grid.append(...ordered.map((c) => c.card));
    };
    flip(cards.map((c) => c.card), apply);
  };
  subscribe((change) => change === 'lens' && render());
}

/* ---------- Pull requests ---------- */

function pullRequests() {
  const merged = data.pullRequests.filter((p) => p.state === 'merged');
  const open = data.pullRequests.filter((p) => p.state === 'open');
  $('#prs-total').textContent = `${merged.length} merged, ${open.length} in review`;

  const mostStars = Math.max(...data.pullRequests.map((p) => p.stars));
  const items: { pr: PullRequest; link: HTMLAnchorElement }[] = [];
  const column = (state: 'open' | 'merged', title: string, list: PullRequest[]) =>
    el(
      'div',
      { className: `stage-col ${state}` },
      el('h3', { className: 'stage-head' }, title, el('span', {}, String(list.length))),
      el(
        'ol',
        {},
        ...[...list]
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((pr) => {
            const stars = el('b', {}, compact.format(pr.stars));
            // The figure widens with the size of the project the pull request went to.
            const share = Math.sqrt(pr.stars / mostStars);
            stars.style.setProperty('--wd', String(Math.round(62 + share * 56)));
            stars.style.setProperty('--wg', String(Math.round(250 + share * 600)));
            const link = el(
              'a',
              { className: 'pr-card', href: pr.url },
              el('strong', {}, pr.repo),
              el('span', { className: 'title' }, pr.title),
              el('span', { className: 'stars' }, stars, 'stars on the project'),
              el('span', { className: 'meta' }, `#${pr.number}, ${pr.state === 'merged' ? 'merged' : 'opened'} ${longDate(pr.date)}`),
            );
            const i = dayIndex(pr.date);
            if (i !== null) {
              link.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && setSpan([i, i]));
              link.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && setSpan(null));
              link.addEventListener('focus', () => setSpan([i, i]));
              link.addEventListener('blur', () => setSpan(null));
            }
            items.push({ pr, link });
            return el('li', {}, link);
          }),
      ),
    );
  $('#pipeline').append(column('open', 'In review', open), column('merged', 'Merged', merged));

  // Scrubbing onto the day of a pull request lights it up.
  subscribe((change) => {
    if (change !== 'day') return;
    const i = activeDay();
    for (const { pr, link } of items) link.classList.toggle('on', i !== null && days[i].date === pr.date);
  });
}

/* ---------- Repositories by year ---------- */

function years() {
  const chart = $('#year-chart');
  const info = $('#repo-info');
  const first = Number(data.repos.reduce((min, r) => (r.created < min ? r.created : min), data.updated).slice(0, 4));
  const list = Array.from({ length: Number(data.updated.slice(0, 4)) - first + 1 }, (_, i) => first + i);

  const columns = list.map((year) => {
    const count = el('b');
    const column = el('div', { className: 'year-stack' });
    chart.append(el('div', { className: 'year-col' }, count, column, el('small', {}, `'${String(year).slice(2)}`)));
    return { year, column, count };
  });

  const squares = data.repos.map((repo) => {
    const link = el('a', { href: repo.url, tabIndex: -1 });
    link.style.setProperty('--c', `var(--${groupOf(repo.language)})`);
    link.setAttribute('aria-label', `${repo.name}, ${repo.language ?? 'no language'}, created ${longDate(repo.created)}, last push ${longDate(repo.pushed)}`);
    return { repo, link };
  });
  squares[squares.length - 1].link.tabIndex = 0;

  const idle = () => {
    info.textContent = 'One block per repository, coloured by main language. Point at a block for its name.';
  };
  idle();

  const show = ({ repo, link }: (typeof squares)[number]) => {
    squares.forEach((s) => s.link.classList.toggle('on', s.link === link));
    info.replaceChildren(
      el('a', { href: repo.url }, repo.name),
      ` ${repo.language ?? 'No language'}. Created ${longDate(repo.created)}, last push ${longDate(repo.pushed)}.`,
    );
    const i = dayIndex(repo.pushed) ?? dayIndex(repo.created);
    setSpan(i === null ? null : [i, i]);
  };

  let by: 'created' | 'pushed' = 'created';
  const place = () => {
    for (const { year, column, count } of columns) {
      const members = squares
        .filter((s) => s.repo[by].startsWith(String(year)))
        .sort((a, b) => a.repo[by].localeCompare(b.repo[by]));
      column.append(...members.map((s) => s.link));
      count.textContent = members.length ? String(members.length) : '';
    }
  };
  place();

  for (const button of $$<HTMLButtonElement>('.years [data-by]')) {
    button.addEventListener('click', () => {
      by = button.dataset.by as typeof by;
      $$('.years [data-by]').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      // Each block flies from its old year to its new one.
      flip(squares.map((s) => s.link), place);
    });
  }

  for (const square of squares) {
    const { link } = square;
    // On touch the first tap reads the block; the name below is the link.
    let touched = false;
    link.addEventListener('pointerdown', (e) => (touched = e.pointerType !== 'mouse'));
    link.addEventListener('click', (e) => {
      if (!touched) return;
      e.preventDefault();
      show(square);
    });
    link.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && show(square));
    link.addEventListener('focus', () => show(square));
    link.addEventListener('blur', () => setSpan(null));
  }
  chart.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    squares.forEach((s) => s.link.classList.remove('on'));
    setSpan(null);
  });

  // One tab stop for the whole chart; arrow keys walk the blocks.
  chart.addEventListener('keydown', (event) => {
    const order = [...chart.querySelectorAll('a')];
    const index = order.indexOf(event.target as HTMLAnchorElement);
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key];
    if (index < 0 || !step) return;
    event.preventDefault();
    const next = order[(index + step + order.length) % order.length];
    order.forEach((a) => (a.tabIndex = a === next ? 0 : -1));
    next.focus();
  });

  subscribe((change) => {
    if (change !== 'lens') return;
    for (const { repo, link } of squares) link.classList.toggle('off', !repoLit(repo));
  });
}

/* ---------- Stack ---------- */

function stackMatrix() {
  const columns = [...projects.map((p) => ({ label: p.title, uses: (id: string) => p.stack.includes(id) })), { label: 'Elsewhere', uses: (id: string) => !!stack.find((s) => s.id === id)?.note }];

  const heads = columns.map((c) => el('th', { scope: 'col' }, c.label));
  const rows = stack.map((tool) => {
    const button = el('button', { type: 'button' }, tool.label);
    button.addEventListener('click', () => setLens({ kind: 'tool', id: tool.id }));
    const cells = columns.map((c) => {
      const used = c.uses(tool.id);
      const cell = el('td', { className: used ? 'used' : '' }, el('i'));
      if (used) cell.append(el('span', { className: 'sr' }, 'Used'));
      return cell;
    });
    const row = el('tr', {}, el('th', { scope: 'row' }, button), ...cells);
    // The whole row is a target for the pointer; the button stays the keyboard control.
    row.addEventListener('click', (e) => !button.contains(e.target as Node) && button.click());
    return { tool, button, row };
  });

  $('#matrix').append(
    el(
      'table',
      {},
      el('caption', { className: 'sr' }, 'Which projects use each tool'),
      // WebKit ignores widths on the rotated header cells, so the columns are sized here.
      el('colgroup', {}, ...Array.from({ length: heads.length + 1 }, () => el('col'))),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, el('span', { className: 'sr' }, 'Tool')), ...heads)),
      el('tbody', {}, ...rows.map((r) => r.row)),
    ),
  );

  const names = (list: Project[]) => new Intl.ListFormat('en').format(list.map((p) => p.title));
  const sentence = (id: string) => {
    const tool = stack.find((s) => s.id === id)!;
    return `${tool.label}: ${tool.note ?? `${names(projects.filter((p) => p.stack.includes(id)))}.`}`;
  };

  const render = () => {
    const { lens } = state;
    // A language picked elsewhere also marks its row, where the stack has one.
    const row = !lens ? null : lens.kind === 'tool' ? lens.id : ({ ts: 'typescript', vue: 'vue' } as Record<string, string>)[lens.id] ?? null;
    for (const { tool, button, row: node } of rows) {
      button.setAttribute('aria-pressed', String(lens?.kind === 'tool' && lens.id === tool.id));
      node.classList.toggle('lit', tool.id === row);
    }
    // A tool lights every project that uses it. A language lights the projects written
    // mainly in it, so that this table agrees with the project cards.
    const main = lens?.kind === 'lang' ? projects.filter((p) => p.group === lens.id) : null;
    heads.forEach((head, i) => {
      const project = projects[i];
      const lit = !!row && (main && project ? main.includes(project) : columns[i].uses(row));
      head.classList.toggle('col-lit', lit);
    });
    let note = 'Pick a tool to light up the work that used it.';
    if (row) note = sentence(row);
    if (row && main?.length) {
      const used = projects.filter((p) => p.stack.includes(row));
      const where = used.length === projects.length ? `all ${used.length} projects here` : names(used);
      note = `${toolLabel(row)} is used in ${where}. It is the main language of ${names(main)}.`;
    }
    $('#stack-note').textContent = note;
  };
  subscribe((change) => change === 'lens' && render());
}

/* ---------- The bar that says what is highlighted ---------- */

function lensBar() {
  const bar = $('#lens-bar');
  let opener: HTMLElement | null = null;
  subscribe((change) => {
    if (change !== 'lens') return;
    const { lens } = state;
    if (lens && !bar.contains(document.activeElement)) opener = document.activeElement as HTMLElement;
    bar.hidden = !lens;
    if (!lens) return;
    const featured = projects.filter((p) => (lens.kind === 'lang' ? p.group === lens.id : p.stack.includes(lens.id))).length;
    const repos = data.repos.filter(repoLit).length;
    const name = lens.kind === 'tool' ? toolLabel(lens.id) : { ts: 'TypeScript', js: 'JavaScript', vue: 'Vue', other: 'Other languages' }[lens.id];
    const shown = featured ? plural(featured, 'featured project') : 'no featured project';
    const how = lens.kind === 'tool' ? 'highlighted' : 'by main language';
    $('#lens-text').textContent = `${name}: ${shown}, ${plural(repos, 'repository', 'repositories')} ${how}`;
  });
  $('#lens-clear').addEventListener('click', () => {
    setLens(null);
    // The bar goes away, so give focus back to what opened it.
    opener?.focus({ preventScroll: true });
  });
}

export function showcase() {
  work();
  pullRequests();
  years();
  stackMatrix();
  lensBar();
}
