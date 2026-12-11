// Figure 2: a year of contributions, one square per active day.
import { formatDate, time, type Day } from '../data';

const SVG = 'http://www.w3.org/2000/svg';

export function createDays(host: HTMLElement, readout: HTMLElement, months: HTMLElement, days: Day[]) {
  const offset = new Date(time(days[0].date)).getUTCDay();
  const weeks = Math.ceil((offset + days.length) / 7);
  const most = Math.max(...days.map((d) => d.count));
  const busiest = days.find((d) => d.count === most)!;

  const sentence = (day: Day) =>
    `${day.count} ${day.count === 1 ? 'contribution' : 'contributions'} on ${formatDate(day.date, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const rest = most ? `Busiest day: ${sentence(busiest)}.` : 'No contributions in this year.';
  readout.textContent = rest;

  const node = (name: string, attributes: Record<string, string | number>) => {
    const element = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
    return element;
  };

  // The week in which each month begins.
  const starts = days.flatMap((day, i) => (i === 0 || day.date.endsWith('-01') ? [Math.floor((offset + i) / 7)] : []));
  const spans = starts.map((week, i) => (starts[i + 1] ?? weeks) - week);

  let drawn = 0;
  const draw = () => {
    const width = host.clientWidth;
    if (!width || width === drawn) return;
    drawn = width;

    // A narrow page gets the year in two rows, so the squares stay legible.
    const perRow = width < 620 ? Math.ceil(weeks / 2) : weeks;
    const rows = Math.ceil(weeks / perRow);
    const cell = width / perRow;
    // With the year in one row, each monthly total starts under its month.
    months.style.gridTemplateColumns = rows === 1 ? spans.map((n) => `minmax(2.75rem, ${n}fr)`).join(' ') : '';
    const label = 24;
    const rowHeight = cell * 7 + label + 16;
    const svg = node('svg', { width, height: rows * rowHeight - 16, viewBox: `0 0 ${width} ${rows * rowHeight - 16}`, role: 'img' });
    svg.setAttribute('aria-label', `Daily contributions over the past year. ${rest}`);

    let month = '';
    let labelled = -9;
    days.forEach((day, i) => {
      const week = Math.floor((offset + i) / 7);
      const row = Math.floor(week / perRow);
      const left = (week % perRow) * cell;
      const topY = row * rowHeight + label + ((offset + i) % 7) * cell;

      const key = day.date.slice(0, 7);
      if (key !== month) {
        month = key;
        // Skip a month name that would collide with the previous one or run off the end.
        if (week - labelled >= 3 && (week % perRow) * cell < width - 28) {
          const text = node('text', { x: left, y: row * rowHeight + 12 });
          text.textContent = formatDate(day.date, { month: 'short' });
          svg.append(text);
          labelled = week;
        }
      }

      const side = day.count ? Math.sqrt(day.count / most) * (cell - 1) : 2;
      const square = node('rect', {
        x: left + (day.count ? 0 : (cell - side) / 2 - 0.5),
        y: topY + (day.count ? 0 : (cell - side) / 2 - 0.5),
        width: side,
        height: side,
        class: most && day === busiest ? 'most' : day.count ? 'some' : 'zero',
      });
      const hit = node('rect', { x: left, y: topY, width: cell, height: cell, class: 'hit' });
      hit.addEventListener('pointerenter', () => (readout.textContent = `${sentence(day)}.`));
      svg.append(square, hit);
    });

    svg.addEventListener('pointerleave', (event) => (event as PointerEvent).pointerType === 'mouse' && (readout.textContent = rest));
    host.replaceChildren(svg);
  };

  new ResizeObserver(draw).observe(host);
  draw();
}
