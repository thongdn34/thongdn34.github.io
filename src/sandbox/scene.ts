// Figure 1 in Three.js: one solid per repository, drawn like a technical illustration
// (flat shading, outlines, one cast shadow). It renders only when something changes.
import * as THREE from 'three';
import { GROUPS } from '../data';
import type { Params, Place } from './layouts';
import { LANES, sunflower } from './layouts';
import { firstYear, years, type Mark } from './repos';
import { el, reducedMotion } from './ui';

export type ModeId = 'sunflower' | 'spiral' | 'stacks';

export interface Frame {
  mode: ModeId;
  params: Params;
  shown: Mark[];
  places: Place[];
  /** The same layout with the default values: the camera is framed on this. */
  reference: Place[];
  selected: string | null;
  /** When a query is plotted, every other mark is faded. */
  highlight: Set<string> | null;
  featured: Set<string>;
}

interface Hooks {
  onSelect: (name: string) => void;
}

const VIEWS: Record<ModeId, { azimuth: number; elevation: number }> = {
  sunflower: { azimuth: 0.15, elevation: 0.92 },
  // the year ticks (angle 0) end up on the right, outside the coil, like an axis
  spiral: { azimuth: -1.38, elevation: 0.34 },
  stacks: { azimuth: -0.4, elevation: 0.56 },
};

const RADIUS: Record<ModeId, number> = { sunflower: 0.23, spiral: 0.25, stacks: 0.34 };

/** Something the camera must contain: a point, a margin in scene units, and one in pixels. */
interface Fit {
  at: THREE.Vector3;
  pad: number;
  left: number;
  right: number;
  half: number;
}

/** Shade each face by its normal, so colours stay exactly the palette's, only darker. */
function shaded(geometry: THREE.BufferGeometry) {
  const flat = geometry.toNonIndexed();
  flat.computeVertexNormals();
  const normal = flat.getAttribute('normal');
  const colors: number[] = [];
  for (let i = 0; i < normal.count; i++) {
    const shade = normal.getY(i) > 0.9 ? 1 : 0.5 + 0.2 * Math.max(0, normal.getZ(i)) + 0.08 * Math.max(0, -normal.getX(i));
    colors.push(shade, shade, shade);
  }
  flat.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return flat;
}

interface Solid {
  mark: Mark;
  group: THREE.Group;
  body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  edges: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  cap: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  now: { x: number; y: number; z: number; h: number; s: number };
  to: { x: number; y: number; z: number; h: number; s: number };
}

export function createScene(host: HTMLElement, marks: Mark[], hooks: Hooks) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);
  const labels = el('div', { className: 'labels', attrs: { 'aria-hidden': 'true' } });
  const tip = el('div', { className: 'tip', hidden: true, attrs: { 'aria-hidden': 'true' } });
  host.append(labels, tip);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(-7, 16, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, far: 50 });
  sun.shadow.radius = 4;
  scene.add(sun);

  const floorMaterial = new THREE.ShadowMaterial({ opacity: 0.25 });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), floorMaterial);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.01;
  floor.receiveShadow = true;
  scene.add(floor);

  const geometries = {
    sunflower: shaded(new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0)),
    spiral: shaded(new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0)),
    stacks: shaded(new THREE.BoxGeometry(1.7, 1, 1.7).translate(0, 0.5, 0)),
  };
  const outlines = {
    sunflower: new THREE.EdgesGeometry(geometries.sunflower, 30),
    spiral: new THREE.EdgesGeometry(geometries.spiral, 30),
    stacks: new THREE.EdgesGeometry(geometries.stacks, 30),
  };
  const capGeometry = new THREE.CircleGeometry(0.42, 20).rotateX(-Math.PI / 2);

  const solids: Solid[] = marks.map((mark) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(geometries.sunflower, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true }));
    body.castShadow = true;
    body.userData.name = mark.name;
    const edges = new THREE.LineSegments(outlines.sunflower, new THREE.LineBasicMaterial({ transparent: true }));
    const cap = new THREE.Mesh(capGeometry, new THREE.MeshBasicMaterial({ transparent: true }));
    cap.visible = false;
    group.add(body, edges, cap);
    scene.add(group);
    const zero = { x: 0, y: 0, z: 0, h: 0.1, s: 0 };
    return { mark, group, body, edges, cap, now: { ...zero }, to: { ...zero } };
  });
  const byName = new Map(solids.map((s) => [s.mark.name, s]));

  // The orange ring above the chosen mark, drawn over everything so it is never lost.
  const ringMaterial = new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 1.85, 40).rotateX(-Math.PI / 2), ringMaterial);
  ring.renderOrder = 5;
  scene.add(ring);

  const guideMaterial = new THREE.LineBasicMaterial({ transparent: true });
  const guides = new THREE.LineSegments(new THREE.BufferGeometry(), guideMaterial);
  scene.add(guides);

  let frame: Frame | null = null;
  let tags: { node: HTMLElement; at: THREE.Vector3 }[] = [];
  /** Which sides of the stacks grid the words are on, so that they follow a turn. */
  let facing = '';
  const view = { ...VIEWS.sunflower };
  const viewTo = { ...VIEWS.sunflower };
  /** What the camera must contain, refreshed on every update. */
  let content: Fit[] = [];
  /** The part of the view plane on screen: its centre and half its height. */
  const lens = { x: 0, y: 0, half: 0 };

  function readTheme() {
    const css = getComputedStyle(document.documentElement);
    const color = (name: string) => css.getPropertyValue(name).trim();
    for (const solid of solids) {
      solid.body.material.color.set(color(`--lang-${solid.mark.group}`));
      solid.edges.material.color.set(color('--edge'));
      solid.cap.material.color.set(color('--cap'));
    }
    ringMaterial.color.set(color('--hand'));
    guideMaterial.color.set(color('--guide'));
    floorMaterial.opacity = Number(color('--shadow'));
    invalidate();
  }

  /** Floor lines and the words that name them, which differ with the layout. */
  function drawGuides(f: Frame) {
    const points: THREE.Vector3[] = [];
    const words: { text: string; at: THREE.Vector3; kind?: string }[] = [];
    const line = (a: THREE.Vector3, b: THREE.Vector3) => points.push(a, b);
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const circle = (radius: number, y = 0) => {
      for (let i = 0; i < 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        const b = ((i + 1) / 96) * Math.PI * 2;
        line(v(Math.cos(a) * radius, y, Math.sin(a) * radius), v(Math.cos(b) * radius, y, Math.sin(b) * radius));
      }
    };

    if (f.mode === 'sunflower') {
      for (const i of [5, 15, 30, 45]) circle(sunflower(marks[0], i - 1, f.params).r);
      const first = f.places[0];
      const last = f.places[f.places.length - 1];
      if (first) words.push({ text: `oldest, ${f.shown[0].year}`, at: v(first.x, first.h, first.z), kind: 'end' });
      if (last && f.places.length > 1) words.push({ text: `newest, ${f.shown[f.shown.length - 1].year}`, at: v(last.x, last.h, last.z), kind: 'end' });
    } else if (f.mode === 'spiral') {
      const { turn, rise } = f.params;
      const at = (age: number, radius = 3.4) => {
        const a = (age * turn * Math.PI) / 180;
        return v(radius * Math.sin(a), age * rise, radius * Math.cos(a));
      };
      const end = years.length - 0.05;
      const steps = Math.ceil((end * turn) / 5);
      for (let i = 0; i < steps; i++) line(at((i / steps) * end), at(((i + 1) / steps) * end));
      circle(3.4);
      for (const year of years) {
        const age = year - firstYear;
        line(at(age, 3.4), at(age, 4.1));
        words.push({ text: String(year), at: at(age, 4.55), kind: 'year' });
      }
    } else {
      const { column } = f.params;
      const x = (year: number) => (year - 2022) * column;
      const left = x(years[0]) - column / 2;
      const right = x(years[years.length - 1]) + column / 2;
      for (let i = 0; i <= LANES.length; i++) {
        const z = (i - 2) * 1.4;
        line(v(left, 0, z), v(right, 0, z));
      }
      for (let i = 0; i <= years.length; i++) line(v(left + i * column, 0, -2.8), v(left + i * column, 0, 2.8));
      for (const year of years) words.push({ text: `’${String(year).slice(2)}`, at: v(x(year), 0, 3.35), kind: 'year' });
      // Phones get the short names, which clear the first column.
      const short = host.clientWidth < 480;
      LANES.forEach((lane, i) => {
        const text = short && lane !== 'other' && lane !== 'vue' ? lane.toUpperCase() : GROUPS.find((g) => g.id === lane)!.label;
        words.push({ text, at: v(left - 0.2, 0, (i - 1.5) * 1.4), kind: 'lane' });
      });
    }

    guides.geometry.dispose();
    guides.geometry = new THREE.BufferGeometry().setFromPoints(points);
    tags = words.map(({ text, at, kind }) => ({ node: el('span', { className: `tag ${kind ?? ''}`, textContent: text }), at }));
    labels.replaceChildren(...tags.map((t) => t.node), selectedTag);
    facing = '';
    faceWords(viewTo.azimuth);
  }

  /** In the stacks, write the names along the two edges of the grid nearest the reader. */
  function faceWords(azimuth: number) {
    if (frame?.mode !== 'stacks') return false;
    const end = Math.sin(azimuth) <= 0 ? -1 : 1; // the end of the lanes towards the camera
    const side = Math.cos(azimuth) >= 0 ? 1 : -1; // the side of the years towards the camera
    const across = end * Math.cos(azimuth); // where that lane end lies on screen
    const align = across < -0.35 ? 'before' : across > 0.35 ? 'after' : '';
    const next = `${end} ${side} ${align}`;
    if (next === facing) return false;
    facing = next;
    const reach = (years.length * frame.params.column) / 2 + 0.2;
    for (const { node, at } of tags) {
      if (node.classList.contains('year')) at.z = side * 3.35;
      if (!node.classList.contains('lane')) continue;
      at.x = (firstYear + (years.length - 1) / 2 - 2022) * frame.params.column + end * reach;
      node.dataset.align = align;
    }
    return true;
  }

  /** How much of a label lies left of its point. */
  const lead = (node: HTMLElement) =>
    node.dataset.align === 'before' ? node.offsetWidth : node.dataset.align === 'after' ? 0 : node.offsetWidth / 2;

  const selectedTag = el('span', { className: 'tag selected' });

  function update(next: Frame) {
    const modeChanged = frame?.mode !== next.mode;
    frame = next;
    const index = new Map(next.shown.map((m, i) => [m.name, i]));

    for (const solid of solids) {
      const i = index.get(solid.mark.name);
      if (modeChanged) {
        solid.body.geometry = geometries[next.mode];
        solid.edges.geometry = outlines[next.mode];
      }
      if (i === undefined) {
        solid.to.s = 0;
      } else {
        const p = next.places[i];
        Object.assign(solid.to, { x: p.x, y: p.y, z: p.z, h: p.h, s: 1 });
        if (solid.now.s === 0) Object.assign(solid.now, { x: p.x, y: p.y, z: p.z, h: p.h });
      }
      const faded = next.highlight !== null && !next.highlight.has(solid.mark.name) && solid.mark.name !== next.selected;
      solid.body.material.opacity = faded ? 0.17 : 1;
      solid.body.material.depthWrite = !faded;
      solid.edges.material.opacity = faded ? 0.18 : 0.8;
      solid.cap.visible = next.featured.has(solid.mark.name) && !faded;
      // Shadows of marks floating on the spiral would only read as stray dots.
      solid.body.castShadow = !faded && next.mode !== 'spiral';
    }

    if (modeChanged) Object.assign(viewTo, homeView(next.mode));
    drawGuides(next);
    content = measure(next);
    invalidate();
  }

  /**
   * Everything that has to stay on screen: each solid (where it is now, and where the
   * default values would put it, so that a changed value still reads as a change),
   * the floor lines and the words.
   */
  function measure(f: Frame): Fit[] {
    // A box is wider than its radius: allow for its corners.
    const pad = RADIUS[f.mode] * (f.mode === 'stacks' ? 1.2 : 1);
    const fit = (at: THREE.Vector3, margin = 0, left = 0, right = left, half = 0): Fit => ({ at, pad: margin, left, right, half });
    const out: Fit[] = [];
    for (const p of [...f.reference, ...f.places]) out.push(fit(new THREE.Vector3(p.x, p.y, p.z), pad), fit(new THREE.Vector3(p.x, p.y + p.h, p.z), pad));
    const line = guides.geometry.getAttribute('position');
    for (let i = 0; i < (line?.count ?? 0); i++) out.push(fit(new THREE.Vector3().fromBufferAttribute(line, i)));
    for (const { node, at } of tags) {
      out.push(fit(at, 0, lead(node), node.offsetWidth - lead(node), 10));
    }
    return out;
  }

  /** A narrow figure turns the stacks further, so the long grid is drawn larger. */
  function homeView(mode: ModeId) {
    return mode === 'stacks' && host.clientWidth < 480 ? { azimuth: -0.85, elevation: 0.66 } : VIEWS[mode];
  }

  function resetView() {
    if (!frame) return;
    Object.assign(viewTo, homeView(frame.mode));
    invalidate();
  }

  // Rendering on demand ------------------------------------------------------------
  let queued = false;
  let visible = true;
  let last = 0;

  function invalidate() {
    if (queued || !visible) return;
    queued = true;
    requestAnimationFrame(tick);
  }

  const project = new THREE.Vector3();
  /** Put an HTML label over a point in the scene, keeping it inside the figure. */
  function place(node: HTMLElement, at: THREE.Vector3, lift = 0) {
    project.copy(at).project(camera);
    const w = host.clientWidth;
    const h = host.clientHeight;
    // Lane names end or start at their point; every other label is centred on it.
    const before = lead(node);
    const after = node.offsetWidth - before;
    const x = Math.min(w - after - 4, Math.max(before + 4, ((project.x + 1) / 2) * w));
    const y = Math.min(h - 10, Math.max(10, ((1 - project.y) / 2) * h - lift));
    node.style.transform = `translate(${x - before}px, ${y}px) translate(0, -50%)`;
    return { left: x - before, right: x + after, top: y - node.offsetHeight / 2, bottom: y + node.offsetHeight / 2 };
  }

  /** The view-plane rectangle that holds `content` with room for labels and the overlaid notes. */
  function frameContent(width: number, height: number) {
    const edge = { x: 14, top: frame?.highlight ? 54 : 34, bottom: 30 };
    const seen = content.map((c) => ({ ...c, v: c.at.clone().applyMatrix4(camera.matrixWorldInverse) }));
    // Scene units per pixel. Label sizes are fixed in pixels, so settle on it in a few passes.
    let unit = 0.001;
    let box = { x0: 0, x1: 0, y0: 0, y1: 0 };
    for (let pass = 0; pass < 8; pass++) {
      box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const { v, pad, left, right, half } of seen) {
        box.x0 = Math.min(box.x0, (v.x - pad) / unit - left);
        box.x1 = Math.max(box.x1, (v.x + pad) / unit + right);
        box.y0 = Math.min(box.y0, (v.y - pad) / unit - half);
        box.y1 = Math.max(box.y1, (v.y + pad) / unit + half);
      }
      const over = Math.max((box.x1 - box.x0) / Math.max(1, width - 2 * edge.x), (box.y1 - box.y0) / Math.max(1, height - edge.top - edge.bottom));
      if (pass < 7) unit *= over;
    }
    return {
      x: ((box.x0 + box.x1) / 2) * unit,
      y: ((box.y0 + box.y1) / 2 + (edge.top - edge.bottom) / 2) * unit,
      half: (height / 2) * unit,
    };
  }

  function tick(time: number) {
    queued = false;
    const dt = last && time - last < 100 ? time - last : 16;
    last = time;
    const k = reducedMotion ? 1 : 1 - Math.exp(-dt / 90);
    let moving = false;
    const ease = <T extends Record<string, number>>(now: T, to: T) => {
      for (const key in to) {
        const gap = to[key] - now[key];
        if (Math.abs(gap) < 0.002) (now as Record<string, number>)[key] = to[key];
        else {
          (now as Record<string, number>)[key] += gap * k;
          moving = true;
        }
      }
    };

    ease(view, viewTo);
    if (frame && faceWords(view.azimuth)) content = measure(frame);
    const radius = frame ? RADIUS[frame.mode] : 0.2;
    for (const solid of solids) {
      ease(solid.now, solid.to);
      const { x, y, z, h, s } = solid.now;
      solid.group.visible = s > 0.01;
      solid.group.position.set(x, y, z);
      solid.body.scale.set(radius * s, h * s, radius * s);
      solid.edges.scale.copy(solid.body.scale);
      solid.cap.position.y = h * s + 0.004;
      solid.cap.scale.setScalar(radius * s);
    }

    const chosen = frame?.selected ? byName.get(frame.selected) : undefined;
    ring.visible = !!chosen && chosen.to.s === 1;
    if (chosen) {
      ring.position.set(chosen.now.x, chosen.now.y + chosen.now.h + 0.01, chosen.now.z);
      ring.scale.setScalar(radius);
    }

    // Point the camera, then fit the orthographic view around what has to be seen.
    const cos = Math.cos(view.elevation);
    camera.position.set(Math.sin(view.azimuth) * cos * 40, Math.sin(view.elevation) * 40, Math.cos(view.azimuth) * cos * 40);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const width = Math.max(1, host.clientWidth);
    const height = Math.max(1, host.clientHeight);
    if (content.length) {
      const fitted = frameContent(width, height);
      if (!lens.half) Object.assign(lens, fitted);
      else ease(lens, fitted);
    }
    const half = lens.half || 5;
    camera.top = lens.y + half;
    camera.bottom = lens.y - half;
    camera.left = lens.x - (half * width) / height;
    camera.right = lens.x + (half * width) / height;
    camera.updateProjectionMatrix();

    renderer.render(scene, camera);

    selectedTag.hidden = !ring.visible;
    let taken: ReturnType<typeof place> | null = null;
    if (chosen && ring.visible) {
      selectedTag.textContent = chosen.mark.name;
      taken = place(selectedTag, new THREE.Vector3(chosen.now.x, chosen.now.y + chosen.now.h, chosen.now.z), 26);
    }
    for (const tag of tags) {
      const isEnd = tag.node.classList.contains('end');
      const r = place(tag.node, tag.at, isEnd ? 17 : 0);
      // "oldest" and "newest" give way to the name of the chosen mark.
      const covered = isEnd && !!taken && r.left < taken.right && r.right > taken.left && r.top < taken.bottom && r.bottom > taken.top;
      tag.node.style.visibility = covered ? 'hidden' : '';
    }

    if (moving) invalidate();
    else last = 0;
  }

  const resize = () => {
    if (!host.clientWidth) return;
    renderer.setSize(host.clientWidth, host.clientHeight);
    // The lane names shorten on narrow figures, so the words are laid out again.
    if (frame) {
      drawGuides(frame);
      content = measure(frame);
    }
    invalidate();
  };
  new ResizeObserver(resize).observe(host);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) invalidate();
    else queued = false;
  }).observe(host);
  resize();
  // Labels are measured, so measure and draw again once the fonts are in.
  document.fonts.ready.then(() => {
    if (frame) content = measure(frame);
    invalidate();
  });
  // A tooltip left behind by scrolling would point at nothing.
  window.addEventListener('scroll', () => (tip.hidden = true), { passive: true });

  // Pointer and keys --------------------------------------------------------------
  const raycaster = new THREE.Raycaster();
  function pick(event: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    const point = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, 1 - ((event.clientY - rect.top) / rect.height) * 2);
    raycaster.setFromCamera(point, camera);
    const bodies = solids.filter((s) => s.group.visible && s.body.material.opacity === 1).map((s) => s.body);
    const hit = raycaster.intersectObjects(bodies)[0];
    return hit ? byName.get(hit.object.userData.name as string)! : null;
  }

  function turn(azimuth: number, elevation: number) {
    viewTo.azimuth += azimuth;
    viewTo.elevation = Math.min(1.5, Math.max(0.08, viewTo.elevation + elevation));
    view.azimuth = viewTo.azimuth;
    view.elevation = viewTo.elevation;
    invalidate();
  }

  let drag: { x: number; y: number; moved: number } | null = null;
  canvas.addEventListener('pointerdown', (event) => {
    drag = { x: event.clientX, y: event.clientY, moved: 0 };
    canvas.setPointerCapture(event.pointerId);
    tip.hidden = true;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (drag) {
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      drag.x = event.clientX;
      drag.y = event.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      // A finger moving up or down scrolls the page; only a mouse tilts the view.
      turn(-dx * 0.008, event.pointerType === 'mouse' ? dy * 0.006 : 0);
      return;
    }
    const solid = pick(event);
    canvas.classList.toggle('over', !!solid);
    tip.hidden = !solid;
    if (solid) {
      const rect = host.getBoundingClientRect();
      tip.textContent = `${solid.mark.name}, ${solid.mark.language ?? 'no language'}, ${solid.mark.year}`;
      const x = event.clientX - rect.left;
      tip.style.left = `${Math.max(4, Math.min(x - tip.offsetWidth / 2, rect.width - tip.offsetWidth - 4))}px`;
      tip.style.top = `${Math.max(4, event.clientY - rect.top - tip.offsetHeight - 12)}px`;
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (drag && drag.moved < 8) {
      const solid = pick(event);
      if (solid) hooks.onSelect(solid.mark.name);
    }
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => (drag = null));
  canvas.addEventListener('pointerleave', () => (tip.hidden = true));

  host.addEventListener('keydown', (event) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1],
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    turn(...moves[event.key]);
  });

  readTheme();
  return { update, resetView, readTheme };
}

export type Scene = ReturnType<typeof createScene>;
