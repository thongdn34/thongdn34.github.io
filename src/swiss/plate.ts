// Figure 1: every public repository as a block, seen through an orthographic camera.
// It only renders while something is changing and it is on screen.
import {
  BoxGeometry,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { formatDate, type Repo } from '../data';
import { DEPTH, HEIGHT, LANES, layout, ROW, STEP, YEAR, type Mark } from './marks';

export interface Plate {
  setView(view: 'axo' | 'plan'): void;
  setHighlight(urls: Set<string> | null): void;
  /** Read the colours again after a theme change, or redraw labels after fonts load. */
  refresh(): void;
}

interface Options {
  repos: Repo[];
  featured: Map<string, { title: string; anchor: string }>;
  /** Other repositories that get a name only while a tool marks them. */
  extra: Map<string, { title: string; anchor: string }>;
  end: string;
  motion: MediaQueryList;
}

const rad = (degrees: number) => (degrees * Math.PI) / 180;
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const VIEWS = { axo: { yaw: rad(26), pitch: rad(34) }, plan: { yaw: 0, pitch: rad(90) } };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
// How far the angled view can be turned by hand. Outside this the names run into the blocks.
const YAW = { min: rad(6), max: rad(46) };

type State = 'ink' | 'red' | 'quiet';
const SVG = 'http://www.w3.org/2000/svg';

export function createPlate(stage: HTMLElement, tip: HTMLElement, options: Options): Plate {
  // Throws when WebGL is unavailable; the caller then shows the table.
  const renderer = new WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  stage.append(renderer.domElement);

  const { marks, years, width, x, laneZ, top, edge, plan } = layout(options.repos, options.end);
  const scene = new Scene();
  const model = new Group();
  scene.add(model);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 400);

  // One material per face direction: ends, top and front read as three flat tones.
  const faces = () => {
    const side = new MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const upper = side.clone();
    const front = side.clone();
    return { side, upper, front, list: [side, side, upper, upper, front, front] };
  };
  const fills: Record<State, ReturnType<typeof faces>> = { ink: faces(), red: faces(), quiet: faces() };
  const edges: Record<State, LineBasicMaterial> = { ink: new LineBasicMaterial(), red: new LineBasicMaterial(), quiet: new LineBasicMaterial() };
  const hoverEdge = new LineBasicMaterial({ depthTest: false });
  const floorMaterial = new LineBasicMaterial();

  const box = new BoxGeometry(1, 1, 1);
  const outline = new EdgesGeometry(box);
  const blocks = marks.map((mark) => {
    const mesh = new Mesh(box, fills.ink.list);
    const lines = new LineSegments(outline, edges.ink);
    mesh.add(lines);
    model.add(mesh);
    return { mark, mesh, lines };
  });

  const hoverBox = new LineSegments(outline, hoverEdge);
  hoverBox.visible = false;
  hoverBox.renderOrder = 2;
  model.add(hoverBox);

  // Floor: a line for each lane (a divider between lanes once unfolded) and one at each new year.
  const half = width / 2;
  const floor = new BufferGeometry().setFromPoints(Array.from({ length: (LANES.length + 1 + years.length + 1) * 2 }, () => new Vector3()));
  const floorLines = new LineSegments(floor, floorMaterial);
  floorLines.frustumCulled = false;
  model.add(floorLines);

  /** 0 while the levels are stacked, 1 once they have unfolded into rows for the plan. */
  let flat = 0;
  const depthEdge = () => lerp(edge, plan.edge, flat);
  const laneMiddle = (lane: number) => lerp(laneZ(lane), plan.middle(lane), flat);
  const spot = (mark: Mark) => ({
    y: lerp(mark.level * STEP, 0, flat),
    z: lerp(laneZ(mark.lane), plan.rowZ(mark.lane, mark.level), flat),
    depth: lerp(DEPTH, ROW * 0.74, flat),
  });

  function placeFloor() {
    const points = floor.getAttribute('position');
    const far = depthEdge();
    let n = 0;
    const line = (x0: number, z0: number, x1: number, z1: number) => {
      points.setXYZ(n++, x0, -0.01, z0);
      points.setXYZ(n++, x1, -0.01, z1);
    };
    for (let i = 0; i <= LANES.length; i++) {
      const z = i < LANES.length ? lerp(laneZ(i), plan.divider(i), flat) : lerp(laneZ(i - 1), plan.edge, flat);
      line(-half, z, half, z);
    }
    for (let i = 0; i <= years.length; i++) line(-half + i * YEAR, -far, -half + i * YEAR, far);
    points.needsUpdate = true;
  }

  // Labels are HTML so they stay sharp and follow the page's type.
  const layer = document.createElement('div');
  layer.className = 'labels';
  const leaders = document.createElementNS(SVG, 'svg');
  leaders.setAttribute('aria-hidden', 'true');
  layer.append(leaders);
  stage.append(layer);

  const label = (className: string, text: string) => {
    const node = document.createElement('span');
    node.className = className;
    node.textContent = text;
    node.setAttribute('aria-hidden', 'true');
    layer.append(node);
    return node;
  };
  const yearLabels = years.map((year) => label('year-label', String(year)));
  const laneLabels = LANES.map((lane) => label('lane-label', lane.label));
  const callouts = blocks
    .filter((b) => options.featured.has(b.mark.repo.url) || options.extra.has(b.mark.repo.url))
    .map((block) => {
      const url = block.mark.repo.url;
      const named = options.featured.get(url) ?? options.extra.get(url)!;
      const node = document.createElement('a');
      node.className = 'callout off';
      node.href = named.anchor;
      node.textContent = named.title;
      const path = document.createElementNS(SVG, 'path');
      path.classList.add('off');
      leaders.append(path);
      layer.append(node);
      return { block, node, path };
    });

  // View state. `target` is what was asked for, `current` is what is drawn.
  const target = { ...VIEWS.axo };
  const current = { ...VIEWS.axo };
  let view: 'axo' | 'plan' = 'axo';
  let turned = false;
  let highlight: Set<string> | null = null;
  let hovered: Mark | null = null;
  let size = { w: 1, h: 1 };
  let portrait = false;
  let visible = false;
  let frame = 0;
  let plotted = options.motion.matches ? 1 : 0; // how much of the history has been drawn
  let plotStart = 0;
  let screen = { left: 0, top: 0, scale: 1, yaw: 0, pitch: 0 };
  /** Lowest point of the drawn figure, in stage pixels. */
  let foot = 0;

  function project(px: number, py: number, pz: number) {
    const { yaw, pitch } = screen;
    const rx = px * Math.cos(yaw) + pz * Math.sin(yaw);
    const rz = -px * Math.sin(yaw) + pz * Math.cos(yaw);
    const v = py * Math.cos(pitch) - rz * Math.sin(pitch);
    return { x: (rx - screen.left) * screen.scale, y: (screen.top - v) * screen.scale };
  }

  const widestName = () => Math.max(...callouts.map((c) => c.node.offsetWidth));

  /** Fit the floor and every block into the stage, leaving exactly the room the names need. */
  function frameCamera(yaw: number, pitch: number) {
    // With scale 1 and no offset, project() gives x = u and y = -v.
    screen = { left: 0, top: 0, scale: 1, yaw, pitch };
    const points = [];
    for (const px of [-half, half]) {
      for (const pz of [-depthEdge(), depthEdge()]) points.push(project(px, 0, pz));
    }
    for (const { mark } of blocks) {
      const { y, z, depth } = spot(mark);
      for (const px of [mark.x0, mark.x1]) {
        for (const pz of [z - depth / 2, z + depth / 2]) points.push(project(px, y, pz), project(px, y + HEIGHT, pz));
      }
    }
    const us = points.map((c) => c.x);
    const vs = points.map((c) => -c.y);
    const [uMin, uMax, vMin, vMax] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];

    const pad = portrait ? { l: 40, r: 10, t: 34, b: 96 } : { l: 0, r: widestName() + 32, t: 10, b: 40 };
    const innerH = size.h - pad.t - pad.b;
    const fit = () => Math.min((size.w - pad.l - pad.r) / (uMax - uMin), innerH / (vMax - vMin));
    let scale = fit();
    if (!portrait) {
      // The longest language name starts on the column's left edge.
      const names = laneLabels.map((node, i) => ({ wide: node.offsetWidth, u: project(-half - 0.35, 0, laneMiddle(i)).x }));
      for (let pass = 0; pass < 3; pass++) {
        pad.l = Math.max(0, ...names.map((n) => n.wide - (n.u - uMin) * scale));
        scale = fit();
      }
    }
    const spareW = size.w - pad.l - pad.r - (uMax - uMin) * scale;
    const left = uMin - (pad.l + (portrait ? spareW / 2 : 0)) / scale;
    // Spare height goes mostly underneath, so the figure sits close to its controls.
    const spare = innerH - (vMax - vMin) * scale;
    const upper = vMax + (pad.t + spare * 0.2) / scale;
    screen = { left, top: upper, scale, yaw, pitch };
    foot = (upper - vMin) * scale;

    camera.left = left;
    camera.right = left + size.w / scale;
    camera.top = upper;
    camera.bottom = upper - size.h / scale;
    camera.position.set(0, Math.sin(pitch) * 100, Math.cos(pitch) * 100);
    camera.up.set(0, Math.cos(pitch), -Math.sin(pitch));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    model.rotation.y = yaw;
  }

  function placeBlocks() {
    const until = -half + (x(options.end) + half + 0.4) * plotted;
    for (const { mark, mesh } of blocks) {
      const x1 = Math.min(mark.x1, until);
      mesh.visible = x1 > mark.x0 + 0.01;
      const { y, z, depth } = spot(mark);
      mesh.scale.set(Math.max(0.01, x1 - mark.x0), HEIGHT, depth);
      mesh.position.set((mark.x0 + x1) / 2, y + HEIGHT / 2, z);
    }
  }

  function placeLabels() {
    const place = (node: HTMLElement, at: { x: number; y: number }) => {
      node.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
    };
    years.forEach((year, i) => {
      place(yearLabels[i], project(-half + (i + 0.5) * YEAR, 0, depthEdge() + (portrait ? 0.45 : 0.6)));
      yearLabels[i].textContent = portrait || size.w > 620 ? String(year) : `’${String(year).slice(2)}`;
    });
    LANES.forEach((lane, i) => {
      laneLabels[i].textContent = portrait ? lane.short : lane.label;
      place(laneLabels[i], project(-half - (portrait ? lerp(1.1, 0.5, flat) : 0.35), 0, laneMiddle(i)));
    });

    placeCallouts(place);
  }

  // Each project name is joined to its block by a leader. A wide figure keeps the names in a
  // column at the right; a tall one puts them underneath.
  function placeCallouts(place: (node: HTMLElement, at: { x: number; y: number }) => void) {
    const items = callouts.flatMap((c) => {
      const { mark } = c.block;
      const shown = plotted >= 1 && (highlight ? highlight.has(mark.repo.url) : options.featured.has(mark.repo.url));
      c.node.classList.toggle('off', !shown);
      c.path.classList.toggle('off', !shown);
      if (!shown) return [];
      const { y, z } = spot(mark);
      return [{ ...c, at: project((mark.x0 + mark.x1) / 2, y + HEIGHT, z), wide: c.node.offsetWidth }];
    });
    type Item = (typeof items)[number];
    const join = (item: Item, label: { x: number; y: number }, d: string, endsAtX = false) => {
      item.node.classList.toggle('ends', endsAtX);
      place(item.node, label);
      item.path.setAttribute('d', `M${item.at.x.toFixed(1)} ${item.at.y.toFixed(1)}${d}`);
    };
    layer.classList.toggle('below', portrait);
    if (!items.length) return;

    if (!portrait && flat > 0.99) {
      // Plan: level leaders. Names that share a row step upwards.
      const x = Math.min(size.w - widestName(), project(half, 0, 0).x + 32);
      items.sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x);
      let below = Infinity;
      for (const item of items.reverse()) {
        const y = Math.min(item.at.y, below - 20);
        below = y;
        join(item, { x, y }, `V${y.toFixed(1)}H${(x - 6).toFixed(1)}`);
      }
      return;
    }

    if (!portrait) {
      items.sort((a, b) => a.at.y - b.at.y);
      const gap = 26;
      const x = size.w - widestName();
      const middle = items.reduce((sum, i) => sum + i.at.y, 0) / items.length;
      const first = clamp(middle - (gap * (items.length - 1)) / 2, 12, size.h - 12 - gap * (items.length - 1));
      const elbow = Math.min(x - 14, Math.max(...items.map((i) => i.at.x)) + 14);
      items.forEach((item, i) => {
        const y = first + i * gap;
        join(item, { x, y }, `L${elbow.toFixed(1)} ${y.toFixed(1)}H${(x - 6).toFixed(1)}`);
      });
      return;
    }

    // Tall figure: names go under the blocks, each on a level or L-shaped leader, ordered so
    // that no leader runs through a name.
    const lefts = items.filter((i) => i.at.x < size.w / 2).sort((a, b) => a.at.x - b.at.x);
    const rights = items.filter((i) => i.at.x >= size.w / 2).sort((a, b) => a.at.x - b.at.x);
    // The left names read outwards where there is room, otherwise inwards.
    const outward = lefts.every((i) => i.at.x - 10 - i.wide >= 0);
    if (!outward) lefts.reverse();
    // How far right the left side reaches, with its leaders or its names.
    const reach = Math.max(...lefts.map((i) => (outward ? i.at.x : i.at.x + 10 + i.wide)));
    const collide = reach + 8 > Math.min(...rights.map((i) => i.at.x - 10 - i.wide));
    // When the two sides need separate rows, the upper side is the one the other's leaders miss.
    const leftOnTop = reach + 4 < Math.min(...rights.map((i) => i.at.x));
    const rows = collide ? items.length : Math.max(lefts.length, rights.length);
    const bottom = Math.min(size.h - 12, foot + 26 + rows * 19);
    [lefts, rights].forEach((group, side) => {
      const toward = side === 0 && !outward ? 1 : -1;
      const isUpper = collide && (side === 0) === leftOnTop;
      const under = isUpper ? [lefts, rights][1 - side].length : 0;
      group.forEach((item, n) => {
        const y = bottom - (group.length - 1 - n + under) * 19;
        const x = item.at.x + toward * 10;
        join(item, { x, y }, `V${y.toFixed(1)}H${(x - toward * 3).toFixed(1)}`, toward === -1);
      });
    });
  }

  function paint() {
    for (const block of blocks) {
      const url = block.mark.repo.url;
      const state: State = highlight ? (highlight.has(url) ? 'red' : 'quiet') : options.featured.has(url) ? 'red' : 'ink';
      block.mesh.material = fills[state].list;
      block.lines.material = edges[state];
    }
  }

  function readColours() {
    const style = getComputedStyle(document.documentElement);
    const value = (name: string) => style.getPropertyValue(name).trim();
    fills.ink.upper.color.set(value('--block-top'));
    fills.ink.front.color.set(value('--block-front'));
    fills.ink.side.color.set(value('--block-side'));
    fills.red.upper.color.set(value('--red-top'));
    fills.red.front.color.set(value('--red-front'));
    fills.red.side.color.set(value('--red-side'));
    fills.quiet.upper.color.set(value('--quiet-top'));
    fills.quiet.front.color.set(value('--quiet-front'));
    fills.quiet.side.color.set(value('--quiet-side'));
    edges.ink.color.set(value('--bg'));
    edges.red.color.set(value('--bg'));
    edges.quiet.color.set(value('--quiet-line'));
    hoverEdge.color.set(value('--hover-line'));
    floorMaterial.color.set(value('--floor'));
  }

  /** Scrolling turns the axonometric view a little, until the viewer takes over. */
  function drift() {
    if (options.motion.matches || turned || view !== 'axo') return 0;
    const rect = stage.getBoundingClientRect();
    const progress = clamp((rect.top + rect.height / 2) / innerHeight, 0, 1);
    return rad(clamp((0.55 - progress) * 30, -12, 12));
  }

  function render() {
    const turn = portrait ? -Math.PI / 2 : 0;
    // A tall figure turns less and looks down more, so time keeps running down the page.
    const angled = view === 'axo' && portrait;
    const yaw = angled ? current.yaw * 0.55 : current.yaw;
    const pitch = angled ? Math.min(rad(90), current.pitch + rad(14)) : current.pitch;
    const t = clamp((current.pitch - rad(48)) / rad(40), 0, 1);
    flat = t * t * (3 - 2 * t);

    placeBlocks();
    placeFloor();
    if (hovered) {
      const { y, z, depth } = spot(hovered);
      hoverBox.scale.set(hovered.x1 - hovered.x0, HEIGHT, depth);
      hoverBox.position.set((hovered.x0 + hovered.x1) / 2, y + HEIGHT / 2, z);
    }
    frameCamera(yaw + turn, pitch);
    placeLabels();
    renderer.render(scene, camera);
    layer.classList.add('ready');
  }

  function draw(now: number) {
    frame = 0;
    const wantedYaw = target.yaw + drift();
    const ease = options.motion.matches ? 1 : 0.14;
    current.yaw += (wantedYaw - current.yaw) * ease;
    current.pitch += (target.pitch - current.pitch) * ease;

    if (plotted < 1) {
      plotStart ||= now;
      const t = clamp((now - plotStart) / 2200, 0, 1);
      plotted = t === 1 ? 1 : 1 - (1 - t) ** 2;
    }
    const moving = Math.abs(wantedYaw - current.yaw) > 0.001 || Math.abs(target.pitch - current.pitch) > 0.001;
    if (!moving) Object.assign(current, { yaw: wantedYaw, pitch: target.pitch });
    render();

    if (moving || plotted < 1) request();
  }

  function request() {
    if (!frame && visible) frame = requestAnimationFrame(draw);
  }

  /** Off screen, draw one finished frame so the figure is never blank (printing, page captures). */
  function still() {
    if (visible) return request();
    const progress = plotted;
    plotted = 1;
    render();
    plotted = progress;
  }

  function resize() {
    size = { w: stage.clientWidth, h: stage.clientHeight };
    if (!size.w || !size.h) return;
    portrait = size.w < 560;
    renderer.setSize(size.w, size.h, false);
    leaders.setAttribute('viewBox', `0 0 ${size.w} ${size.h}`);
    // Resizing clears the canvas, so draw straight away instead of waiting a frame.
    if (visible) render();
    still();
  }

  // Reading a block: pointer or tap picks the nearest one on screen.
  function nearest(px: number, py: number, reach: number) {
    let best: Mark | null = null;
    let bestDistance = reach;
    for (const { mark } of blocks) {
      const { y, z } = spot(mark);
      const a = project(mark.x0, y + HEIGHT, z);
      const b = project(mark.x1, y + HEIGHT, z);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = clamp(((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const distance = Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = mark;
      }
    }
    return best;
  }

  function read(mark: Mark | null, px = 0, py = 0, touch = false) {
    hovered = mark;
    hoverBox.visible = Boolean(mark);
    stage.classList.toggle('pointing', Boolean(mark) && !touch);
    tip.hidden = !mark;
    if (mark) {
      const { repo } = mark;
      const date = (d: string) => formatDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
      const lines = [repo.language ?? 'No language detected', `Created ${date(repo.created)}`, `Last push ${date(repo.pushed)}`];
      const name = document.createElement('strong');
      name.textContent = repo.name;
      tip.replaceChildren(
        name,
        ...lines.map((line) => {
          const span = document.createElement('span');
          span.textContent = line;
          return span;
        }),
      );
      if (touch) {
        const link = document.createElement('a');
        link.href = repo.url;
        link.textContent = 'Open on GitHub';
        tip.append(link);
      }
      tip.classList.toggle('touch', touch);
      tip.style.left = `${clamp(px + 16, 0, size.w - tip.offsetWidth)}px`;
      tip.style.top = `${py + 18 + tip.offsetHeight > size.h ? Math.max(0, py - tip.offsetHeight - 14) : py + 18}px`;
    }
    request();
  }

  let drag: { x: number; y: number; yaw: number; moved: boolean } | null = null;
  const at = (event: PointerEvent) => {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || (event.target as Element).closest('a')) return;
    drag = { x: event.clientX, y: event.clientY, yaw: current.yaw, moved: false };
  });
  stage.addEventListener('pointermove', (event) => {
    if (drag) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      // A finger moving up or down is scrolling the page, and the flat plan has nothing to turn.
      const starts =
        view === 'axo' &&
        (event.pointerType === 'mouse' ? Math.hypot(dx, dy) > 5 : Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy));
      if (!drag.moved && starts) {
        drag.moved = true;
        turned = true;
        stage.setPointerCapture(event.pointerId);
        stage.classList.add('dragging');
        read(null);
      }
      if (drag.moved) {
        target.yaw = clamp(drag.yaw + dx * 0.004, YAW.min, YAW.max);
        current.yaw = target.yaw;
        request();
      }
      return;
    }
    if (event.pointerType !== 'mouse') return;
    if ((event.target as Element).closest('a')) return read(null);
    const p = at(event);
    read(nearest(p.x, p.y, 14), p.x, p.y);
  });
  stage.addEventListener('pointerup', (event) => {
    const was = drag;
    drag = null;
    stage.classList.remove('dragging');
    // A press that travelled is not a click, even where there is nothing to turn.
    if (!was || was.moved || Math.hypot(event.clientX - was.x, event.clientY - was.y) > 8) return;
    const p = at(event);
    if (event.pointerType === 'mouse') {
      const mark = nearest(p.x, p.y, 14);
      if (mark) location.href = mark.repo.url;
    } else {
      read(nearest(p.x, p.y, 24), p.x, p.y, true);
    }
  });
  stage.addEventListener('pointercancel', () => {
    drag = null;
    stage.classList.remove('dragging');
  });
  stage.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse' && hovered) read(null);
  });
  document.addEventListener('pointerdown', (event) => {
    const node = event.target as Node;
    if (hovered && !stage.contains(node) && !tip.contains(node)) read(null);
  });
  stage.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return read(null);
    if (view !== 'axo' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
    event.preventDefault();
    const from = turned ? target.yaw : current.yaw;
    turned = true;
    target.yaw = clamp(from + rad(event.key === 'ArrowRight' ? 8 : -8), YAW.min, YAW.max);
    request();
  });

  addEventListener('scroll', () => drift() !== 0 && request(), { passive: true });
  renderer.domElement.addEventListener('webglcontextrestored', () => still());
  options.motion.addEventListener('change', () => {
    plotted = 1;
    request();
  });
  new ResizeObserver(resize).observe(stage);
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting;
      if (visible) request();
      else if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    },
    { threshold: 0.05 },
  ).observe(stage);

  readColours();
  paint();
  resize();

  return {
    setView(next) {
      view = next;
      turned = false;
      stage.classList.toggle('plan', next === 'plan');
      Object.assign(target, VIEWS[next]);
      read(null);
      request();
    },
    setHighlight(urls) {
      highlight = urls;
      paint();
      still();
    },
    refresh() {
      readColours();
      paint();
      still();
    },
  };
}
