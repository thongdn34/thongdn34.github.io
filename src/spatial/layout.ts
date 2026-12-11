// Where every solid wants to be, for each view. All positions are targets: the
// physics decides how the solids actually get there.
import { GROUPS, type Group } from '../data';

export type View = 'scattered' | 'language' | 'year';

export interface Item {
  group: Group;
  year: number;
  /** Size in world units, before any per-view scaling. */
  size: number;
  collide: number;
  base: number;
}

export interface Room {
  /** Half the visible width at depth z. */
  halfWidth: (z: number) => number;
  /** How much x to give a raised point so it stays in its column on screen. */
  lean: (y: number) => number;
  /** Clear height above the floor. */
  sky: number;
  back: number;
  front: number;
  /** Portrait or small screens group things facing the viewer instead of on the floor. */
  narrow: boolean;
}

export interface Place {
  x: number;
  y: number;
  z: number;
  float: boolean;
  scale: number;
  dim: boolean;
}

export interface Label {
  text: string;
  count: number;
  /** Set while filtering by year: how many repositories the column holds in all. */
  of?: number;
  /** A group that the filter has set aside. */
  muted?: boolean;
  x: number;
  y: number;
  z: number;
}

interface Circle {
  x: number;
  y: number;
  r: number;
}

export function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function arrange(items: Item[], view: View, filter: Group | null, room: Room) {
  const places: Place[] = items.map(() => ({ x: 0, y: 0, z: 0, float: false, scale: 1, dim: false }));
  const labels: Label[] = [];
  const bySize = items.map((_, i) => i).sort((a, b) => items[b].size - items[a].size);
  const chosen = bySize.filter((i) => !filter || items[i].group === filter);
  const others = bySize.filter((i) => filter && items[i].group !== filter);

  // Grouped views keep every solid in its own group and only grey out the rest,
  // so nothing ever sits above a label it does not belong to.
  if (view === 'scattered') scatter(items, chosen, places, room, filter !== null);
  else if (view === 'language') byLanguage(items, bySize, places, labels, room, filter);
  else byYear(items, [...chosen, ...others], places, labels, room, filter);

  if (view === 'scattered') retire(items, others, places, room);
  else for (const i of others) places[i].dim = true;
  return { places, labels };
}

/** A loose field on the floor: big solids towards the back, small ones in front. */
function scatter(items: Item[], order: number[], places: Place[], room: Room, filtered: boolean) {
  const random = seeded(7);
  const back = filtered ? room.back + 1.5 : room.back + 0.2;
  const depth = room.front - back;
  const spread = filtered ? 0.6 : room.narrow ? 0.96 : 0.9;
  const air = room.narrow ? 0.08 : 0.24;
  const placed: Circle[] = [];

  order.forEach((i, rank) => {
    const r = items[i].size * items[i].collide * (filtered ? 1.3 : 1);
    // 0 for the back of the floor, 1 for the front.
    const wanted = Math.min(1, 0.12 + (rank / order.length) * 1.05);
    let best: Circle | null = null;
    let bestScore = Infinity;
    for (let attempt = 0; attempt < 500; attempt++) {
      const z = back + random() * depth;
      const limit = Math.max(0, room.halfWidth(z) * spread - r - 0.1);
      const x = (random() * 2 - 1) * limit;
      let clear = Infinity;
      for (const other of placed) clear = Math.min(clear, Math.hypot(x - other.x, z - other.y) - r - other.r);
      const score =
        clear < air
          ? 100 - clear * 100
          : (x / room.halfWidth(z)) ** 2 * (filtered ? 4 : 0.5) + (((z - back) / depth) - wanted) ** 2 * 2.2 - Math.min(clear, 1) * 0.25 + random() * 0.35;
      if (score < bestScore) {
        bestScore = score;
        best = { x, y: z, r };
      }
    }
    placed.push(best!);
    Object.assign(places[i], { x: best!.x, z: best!.y, scale: filtered ? 1.3 : 1 });
  });
}

/** Width for grouped views, kept in line with the page's text column. */
const frame = (room: Room) => Math.min(11.8, room.halfWidth(0) * 2 * 0.92);

/** Tight spiral packing of circles around the origin. `flatten` squashes the second axis. */
function pack(radii: number[], flatten: number, gap: number): Circle[] {
  const placed: Circle[] = [];
  for (const r of radii) {
    search: for (let ring = 0; ; ring += 0.06) {
      const steps = Math.max(1, Math.ceil((ring * Math.PI * 2) / 0.12));
      for (let s = 0; s < steps; s++) {
        const angle = (s / steps) * Math.PI * 2 + placed.length * 2.4;
        const x = Math.cos(angle) * ring;
        const y = Math.sin(angle) * ring * flatten;
        if (placed.every((c) => Math.hypot(x - c.x, y - c.y) >= r + c.r + gap)) {
          placed.push({ x, y, r });
          break search;
        }
      }
    }
  }
  return placed;
}

const extent = (circles: Circle[]) => ({
  left: Math.min(...circles.map((c) => c.x - c.r)),
  right: Math.max(...circles.map((c) => c.x + c.r)),
  bottom: Math.min(...circles.map((c) => c.y - c.r)),
  top: Math.max(...circles.map((c) => c.y + c.r)),
});

/** Column widths (or row heights) in proportion to what each one has to hold. */
function share(needs: number[], total: number) {
  const sum = needs.reduce((a, b) => a + b, 0) || 1;
  return needs.map((need) => (need / sum) * total);
}

const before = (sizes: number[], n: number) => sizes.slice(0, n).reduce((a, b) => a + b, 0);

function byLanguage(items: Item[], order: number[], places: Place[], labels: Label[], room: Room, filter: Group | null) {
  const groups = GROUPS.map((group) => ({ ...group, members: order.filter((i) => items[i].group === group.id) })).filter((g) => g.members.length);
  const width = frame(room);

  if (!room.narrow) {
    // Patches on the floor, side by side. Each fills from the back, biggest first,
    // so the small solids end up in front where they can be seen.
    const depth = room.front - room.back - 0.2;
    for (let scale = 1; ; scale *= 0.94) {
      const patches = groups.map((group) => {
        const radii = group.members.map((i) => items[i].size * items[i].collide * scale);
        const area = radii.reduce((sum, r) => sum + (2 * r + 0.1) ** 2, 0);
        const span = Math.max(1.3, Math.max(...radii) * 2 + 0.1, Math.sqrt(area * 1.5));
        const circles = stack(radii.map((r) => ({ r, rest: r })), span, 0.07);
        return { group, circles, span, deep: Math.max(...circles.map((c) => c.y + c.r)) };
      });
      const used = patches.reduce((sum, p) => sum + p.span, 0);
      const deepest = Math.max(...patches.map((p) => p.deep));
      if ((used + 0.5 * (patches.length - 1) > width || deepest > depth) && scale > 0.35) continue;

      const gap = patches.length > 1 ? Math.min(1.4, (width - used) / (patches.length - 1)) : 0;
      let x = -(used + gap * (patches.length - 1)) / 2;
      // Centre the deepest patch on the floor; the others share its front edge.
      const front = (room.front + room.back + deepest) / 2;
      for (const { group, circles, span, deep } of patches) {
        const centre = x + span / 2;
        group.members.forEach((i, n) => {
          Object.assign(places[i], { x: centre + circles[n].x, z: front - deep + circles[n].y, scale });
        });
        labels.push({ text: group.label, count: group.members.length, muted: filter !== null && group.id !== filter, x: centre, y: 0, z: Math.min(room.front, front) + 0.25 });
        x += span + gap;
      }
      return;
    }
  }

  // Narrow screens: clusters in a grid, facing the viewer. Busy groups get more of it.
  const columns = Math.min(2, groups.length);
  const rows = Math.ceil(groups.length / columns);
  for (let scale = 1.2; ; scale *= 0.94) {
    const clusters = groups.map((group) => {
      const circles = pack(group.members.map((i) => items[i].size * items[i].collide * scale), 1, 0.04);
      return { group, circles, box: extent(circles) };
    });
    // The least a column can be is the width of its label.
    const wide = Array.from({ length: columns }, (_, c) => Math.max(1.2, ...clusters.filter((_, n) => n % columns === c).map((k) => k.box.right - k.box.left + 0.12)));
    const tall = Array.from({ length: rows }, (_, r) => Math.max(...clusters.filter((_, n) => Math.floor(n / columns) === r).map((k) => k.box.top - k.box.bottom)) + 0.5);
    const used = before(wide, columns);
    if ((used > width || before(tall, rows) > room.sky) && scale > 0.35) continue;

    const widths = share(wide, width);
    const spare = Math.max(0, room.sky - before(tall, rows)) / rows;
    clusters.forEach(({ group, circles, box }, n) => {
      const column = n % columns;
      const row = Math.floor(n / columns);
      const centre = -width / 2 + before(widths, column) + widths[column] / 2;
      const floor = before(tall.slice(row + 1), rows) + spare * (rows - 1 - row);
      const offset = (box.left + box.right) / 2;
      group.members.forEach((i, m) => {
        const y = floor + circles[m].y - box.bottom + (floor ? 0.12 : 0);
        // Only the middle of the cluster leans, so neighbours keep their spacing.
        Object.assign(places[i], { x: centre * room.lean(y) + circles[m].x - offset, y, scale, float: true });
      });
      labels.push({ text: group.label, count: group.members.length, muted: filter !== null && group.id !== filter, x: centre * room.lean(floor - 0.2), y: floor - 0.2, z: 0 });
    });
    return;
  }
}

/** Drop circles into a column of the given width, each as low as it will go. */
function stack(circles: { r: number; rest: number }[], width: number, gap = 0.015) {
  const placed: Circle[] = [];
  for (const { r, rest } of circles) {
    const limit = Math.max(0, width / 2 - r);
    let best: Circle = { x: 0, y: Infinity, r };
    for (let n = 0; n <= 40; n++) {
      const x = -limit + (2 * limit * n) / 40;
      let y = rest;
      for (const c of placed) {
        const dx = Math.abs(x - c.x);
        const reach = r + c.r + gap;
        if (dx < reach) y = Math.max(y, c.y + Math.sqrt(reach * reach - dx * dx));
      }
      if (y < best.y - 0.01 || (y < best.y + 0.01 && Math.abs(x) < Math.abs(best.x))) best = { x, y, r };
    }
    placed.push(best);
  }
  return placed;
}

/** One column per year, including years with nothing in them. */
function byYear(items: Item[], order: number[], places: Place[], labels: Label[], room: Room, filter: Group | null) {
  const first = Math.min(...items.map((i) => i.year));
  const last = Math.max(...items.map((i) => i.year));
  const years = Array.from({ length: last - first + 1 }, (_, n) => ({ year: first + n, members: order.filter((i) => items[i].year === first + n) }));

  const width = frame(room);
  const columns = !room.narrow ? years.length : width > 5.4 ? 5 : 3;
  const rows = Math.ceil(years.length / columns);

  // Busy years get more room: a wider column and, in a grid, a taller row.
  const weights = years.map((y) => y.members.reduce((sum, i) => sum + items[i].size ** 2, 0) ** (rows > 1 ? 0.5 : 0.85));
  const byColumn = Array.from({ length: columns }, (_, c) => Math.max(0, ...weights.filter((_, n) => n % columns === c)));
  // The least a column can be is the width of its label, "2023 0 of 1".
  const least = Math.min(0.94, width / columns);
  const widths = share(byColumn, width - least * columns).map((extra) => least + extra);

  for (let scale = rows > 1 ? 1.2 : 1; ; scale *= 0.94) {
    const piles = years.map((y, n) =>
      stack(
        y.members.map((i) => ({ r: items[i].size * items[i].collide * scale, rest: items[i].size * items[i].base * scale })),
        widths[n % columns] - 0.16,
      ),
    );
    // Each row is as tall as its tallest pile, plus room for the labels under it.
    const tall = Array.from({ length: rows }, (_, r) =>
      Math.max(0.3, ...piles.slice(r * columns, (r + 1) * columns).flatMap((pile) => pile.map((c) => c.y + c.r))) + (rows > 1 ? 0.52 : 0),
    );
    const fits = before(tall, rows) <= room.sky && piles.every((pile, n) => pile.every((c) => c.r * 2 <= widths[n % columns] - 0.1));
    if (!fits && scale > 0.35) continue;

    const spare = Math.max(0, room.sky - before(tall, rows)) / rows;
    years.forEach((y, n) => {
      const column = n % columns;
      const row = Math.floor(n / columns);
      const centre = -width / 2 + before(widths, column) + widths[column] / 2;
      const floor = before(tall.slice(row + 1), rows) + spare * (rows - 1 - row);
      y.members.forEach((i, m) => {
        const height = floor + piles[n][m].y;
        // The camera looks down, so raised things draw nearer and spread outwards. Lean
        // the column back, as a whole, so that neighbours keep their spacing.
        Object.assign(places[i], { x: centre * room.lean(height) + piles[n][m].x, y: height, scale, float: true });
      });
      const shown = filter ? y.members.filter((i) => items[i].group === filter).length : y.members.length;
      labels.push({ text: String(y.year), count: shown, of: filter && y.members.length ? y.members.length : undefined, x: centre * room.lean(floor), y: floor - (rows > 1 ? 0.1 : 0.18), z: rows > 1 ? 0 : 0.2 });
    });
    return;
  }
}

/** On the open floor, solids filtered out step back to the far side. */
function retire(items: Item[], order: number[], places: Place[], room: Room) {
  const random = seeded(23);
  const scale = 0.46;
  const z = room.back + 0.1;
  const half = room.halfWidth(z) * 0.92;
  const rows = room.narrow ? 4 : 3;
  const perRow = Math.ceil(order.length / rows);
  // Mixed up, so the crowd at the back does not read as a ranking.
  const mixed = order.map((i) => [random(), i]).sort((a, b) => a[0] - b[0]);
  mixed.forEach(([, i], n) => {
    const row = n % rows;
    const column = Math.floor(n / rows);
    const x = -half + (2 * half * (column + 0.25 + row * 0.22 + random() * 0.2)) / perRow;
    Object.assign(places[i], { x, z: z + row * 0.5 + random() * 0.2, y: 0, float: false, scale: scale * Math.min(1, 0.5 / items[i].size + 0.35), dim: true });
  });
}
