// The instrument: 365 daily bars on a ring, counter-clockwise so time reads
// left to right along the front edge, like the flat trace below it.
// Inside the ring: pull request pins and repository dots on the days they happened.
// It renders only when something changes, and not at all while off screen.
import * as THREE from 'three';
import { formatDate, groupOf } from '../data';
import { activeDay, days, emit, events, hoverDay, peak, pinDay, repoLit, state, still, type Change } from './state';

const N = days.length;
const STEP = (Math.PI * 2) / N;
const INNER = 9.1;
const OUTER = 10.8;
const MID = (INNER + OUTER) / 2;
const TALLEST = 4.6;
/** Screen angle (0 = back, PI = front) where the latest day rests. */
const HOME = Math.PI * 1.12;

const barHeight = (count: number) => (count ? 0.5 + Math.sqrt(count / peak) * (TALLEST - 0.5) : 0.09);

/** A point on the ring: angle a in radians, radius r. */
const at = (a: number, r: number, y = 0) => new THREE.Vector3(-Math.sin(a) * r, y, -Math.cos(a) * r);

export interface Ring {
  refreshColors(): void;
  update(change: Change): void;
}

export function createRing(host: HTMLElement, labels: HTMLElement, core: HTMLElement): Ring {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 1, 400);
  const ring = new THREE.Group();
  scene.add(ring);

  const css = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());

  /* ---------- Bars ---------- */

  // Flat colours with fixed shading per face: crisp like a printed scale, still reads as solid.
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  box.translate(0, 0.5, 0);
  const normals = box.getAttribute('normal');
  const shade = new Float32Array(normals.count * 3);
  for (let i = 0; i < normals.count; i++) {
    const v = normals.getY(i) > 0.5 ? 1 : Math.abs(normals.getZ(i)) > 0.5 ? 0.8 : 0.56;
    shade.set([v, v, v], i * 3);
  }
  box.setAttribute('color', new THREE.BufferAttribute(shade, 3));

  const bars = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ vertexColors: true }), N);
  ring.add(bars);
  const dummy = new THREE.Object3D();
  const heights = new Float32Array(N);
  const targets = new Float32Array(N);

  function placeBar(i: number) {
    const a = i * STEP;
    const wide = i === activeDay() ? 2 : 1;
    const long = i === activeDay() ? OUTER - INNER + 0.7 : OUTER - INNER;
    dummy.position.copy(at(a, MID));
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(MID * STEP * 0.66 * wide, Math.max(0.001, heights[i]), long);
    dummy.updateMatrix();
    bars.setMatrixAt(i, dummy.matrix);
  }

  /* ---------- Graduations ---------- */

  const lineMaterial = new THREE.LineBasicMaterial();
  const points: THREE.Vector3[] = [];
  for (const r of [OUTER + 0.35, INNER - 0.35, 5.9]) {
    for (let i = 0; i < 240; i++) {
      points.push(at((i / 240) * Math.PI * 2, r), at(((i + 1) / 240) * Math.PI * 2, r));
    }
  }
  const monthStarts = days.map((d, i) => ({ d, i })).filter(({ d, i }) => i === 0 || d.date.endsWith('-01'));
  for (const { i } of monthStarts) points.push(at(i * STEP, INNER - 0.35), at(i * STEP, OUTER + 0.9));
  for (let i = 0; i < N; i += 7) points.push(at(i * STEP, OUTER + 0.35), at(i * STEP, OUTER + 0.6));
  ring.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), lineMaterial));

  /* ---------- Lit arc for a window or a span ---------- */

  const arcMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
  const arc = new THREE.Mesh(new THREE.BufferGeometry(), arcMaterial);
  arc.position.y = -0.02;
  ring.add(arc);
  let arcKey = '';

  function setArc(range: [number, number] | null) {
    const key = String(range);
    if (key === arcKey) return;
    arcKey = key;
    arc.geometry.dispose();
    arc.visible = !!range;
    if (!range) return;
    const from = (range[0] - 0.5) * STEP;
    const to = (range[1] + 0.5) * STEP;
    const steps = Math.max(2, Math.ceil((to - from) / 0.04));
    const vertices: THREE.Vector3[] = [];
    for (let s = 0; s < steps; s++) {
      const a = from + ((to - from) * s) / steps;
      const b = from + ((to - from) * (s + 1)) / steps;
      vertices.push(at(a, 5.9), at(a, OUTER + 0.35), at(b, OUTER + 0.35), at(a, 5.9), at(b, OUTER + 0.35), at(b, 5.9));
    }
    arc.geometry = new THREE.BufferGeometry().setFromPoints(vertices);
  }

  /* ---------- Event markers ---------- */

  const signal = new THREE.MeshBasicMaterial();
  const signalWire = new THREE.MeshBasicMaterial({ wireframe: true });
  const stemMaterial = new THREE.LineBasicMaterial();
  const gem = new THREE.OctahedronGeometry(0.38);
  const pins: { text: string; position: THREE.Vector3 }[] = [];
  events.forEach((event, i) => {
    event.prs.forEach((pr) => {
      // Neighbouring pins take turns at two heights so their names stay apart.
      const y = pins.length % 2 ? 2.4 : 1.1;
      pins.push({ text: pr.repo.split('/')[1], position: at(i * STEP, 7.2, y) });
      const head = new THREE.Mesh(gem, pr.state === 'merged' ? signal : signalWire);
      head.position.copy(at(i * STEP, 7.2, y));
      ring.add(head);
      ring.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([at(i * STEP, 7.2), at(i * STEP, 7.2, y)]), stemMaterial));
    });
  });

  const dot = new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12);
  const dots = events.flatMap((event, i) =>
    event.repos.map(({ repo }, n) => {
      const mesh = new THREE.Mesh(dot, new THREE.MeshBasicMaterial());
      // Several repositories on one day step inwards.
      mesh.position.copy(at(i * STEP, 7.75 - n * 0.42, 0.06));
      ring.add(mesh);
      return { mesh, repo };
    }),
  );

  /* ---------- Needle ---------- */

  const needle = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1), signal);
  ring.add(needle);

  /* ---------- Labels ---------- */

  const tags = monthStarts
    .filter(({ i }) => i > 0)
    .map(({ d, i }) => ({ a: (i + 14) * STEP, text: formatDate(d.date, { month: 'short' }).slice(0, 3) }))
    // A month that has only just begun has no room for its name.
    .filter(({ a }) => a < (N - 4) * STEP)
    .map(({ a, text }) => {
      const span = document.createElement('span');
      span.textContent = text;
      labels.append(span);
      return { span, position: at(a, OUTER + 1.75) };
    });
  const latestTags: typeof tags = [];
  const latest = document.createElement('span');
  latest.className = 'latest';
  latest.textContent = formatDate(days[N - 1].date, { day: 'numeric', month: 'short' });
  labels.append(latest);
  latestTags.push({ span: latest, position: at((N - 1) * STEP, OUTER + 1.75) });
  for (const { text, position } of pins) {
    const span = document.createElement('span');
    span.className = 'pin';
    span.textContent = text;
    labels.append(span);
    latestTags.push({ span, position });
  }
  // Placed in this order: a later label that finds no room is hidden.
  const ordered = [...latestTags, ...tags];

  /* ---------- Colours ---------- */

  let palette = readPalette();
  function readPalette() {
    return {
      zero: css('--ring-zero'),
      levels: [css('--ring-l1'), css('--ring-l2'), css('--ring-l3'), css('--ring-l4')],
      outside: css('--ring-outside'),
      line: css('--ring-line'),
      signal: css('--signal'),
      dim: css('--dim'),
      ts: css('--ts'),
      js: css('--js'),
      vue: css('--vue'),
      other: css('--other'),
    };
  }

  function paint() {
    const selected = activeDay();
    const range: [number, number] | null = state.span ?? (state.window < N ? [N - state.window, N - 1] : null);
    days.forEach((day, i) => {
      const inside = !range || (i >= range[0] && i <= range[1]);
      let color = day.count ? palette.levels[Math.max(0, day.level - 1)] : palette.zero;
      if (!inside) color = palette.outside;
      if (state.span && inside) color = day.count ? palette.signal : color;
      if (i === selected) color = palette.signal;
      bars.setColorAt(i, color);
    });
    bars.instanceColor!.needsUpdate = true;

    for (const { mesh, repo } of dots) {
      const lit = repoLit(repo);
      mesh.material.color.copy(lit ? palette[groupOf(repo.language)] : palette.dim);
      mesh.scale.setScalar(state.lens && lit ? 1.7 : 1);
    }
    setArc(range);

    needle.visible = selected !== null;
    if (selected !== null) {
      const a = selected * STEP;
      needle.position.copy(at(a, (5.9 + INNER) / 2, 0.08));
      needle.rotation.y = a;
      needle.scale.z = INNER - 5.9;
    }
  }

  function refreshColors() {
    palette = readPalette();
    lineMaterial.color.copy(palette.line);
    arcMaterial.color.copy(palette.signal);
    signal.color.copy(palette.signal);
    signalWire.color.copy(palette.signal);
    stemMaterial.color.copy(palette.signal);
    paint();
    request();
  }

  /* ---------- Camera ---------- */

  let width = 0;
  let height = 0;

  /** Place the camera so the whole ring fits the panel, whatever its shape. */
  function fit() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.clearViewOffset();

    // A narrow panel is looked at from higher up: a rounder ring leaves room for the readout.
    const elevation = THREE.MathUtils.degToRad(width < 520 ? 66 : width / height > 1.15 ? 44 : 54);
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      rim.push(at(a, OUTER + 2.1), at(a, OUTER, TALLEST * 0.6));
    }
    let distance = 60;
    let minY = 0;
    let maxY = 0;
    for (let pass = 0; pass < 6; pass++) {
      camera.position.set(0, Math.sin(elevation) * distance, Math.cos(elevation) * distance);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const seen = rim.map((p) => p.clone().project(camera));
      const maxX = Math.max(...seen.map((p) => Math.abs(p.x)));
      minY = Math.min(...seen.map((p) => p.y));
      maxY = Math.max(...seen.map((p) => p.y));
      distance *= Math.max(maxX / 0.97, (maxY - minY) / 1.92);
    }
    // Centre the drawing vertically (the near edge of a tilted ring looks bigger than the far one).
    camera.setViewOffset(width, height, 0, (-(maxY + minY) / 2) * (height / 2), width, height);
    camera.updateProjectionMatrix();

    // On a small stage the readout sits a little high, clear of the pull request names.
    const centre = new THREE.Vector3(0, 0.6, 0).project(camera);
    core.style.top = `${((1 - centre.y) / 2) * height - (width < 520 ? height * 0.035 : 0)}px`;
    request();
  }

  /* ---------- Turning and rendering ---------- */

  let rotation = HOME - (N - 1) * STEP;
  let goal = rotation;
  let intro = still ? 1 : 0;
  let introStart = 0;
  let visible = true;
  let frame = 0;
  let last = 0;

  function request() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  function render(now: number) {
    frame = 0;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    let busy = false;
    const ease = still ? 1 : 1 - Math.exp(-dt * 9);

    if (intro < 1) {
      introStart ||= now;
      intro = Math.min(1, (now - introStart) / 1500);
      busy = true;
    }
    days.forEach((_, i) => {
      // One sweep on load, oldest day first.
      const reveal = THREE.MathUtils.clamp(intro * 1.8 - (i / N) * 0.8, 0, 1);
      const goalHeight = targets[i] * (1 - (1 - reveal) ** 3);
      const gap = goalHeight - heights[i];
      if (Math.abs(gap) > 0.004) busy = true;
      heights[i] += intro < 1 || Math.abs(gap) <= 0.004 ? gap : gap * ease;
      placeBar(i);
    });
    bars.instanceMatrix.needsUpdate = true;
    bars.computeBoundingSphere();

    const turn = goal - rotation;
    if (Math.abs(turn) > 0.0008) busy = true;
    rotation += Math.abs(turn) > 0.0008 ? turn * (still ? 1 : 1 - Math.exp(-dt * 7)) : turn;
    ring.rotation.y = rotation;
    ring.updateMatrixWorld();

    placeLabels();

    renderer.render(scene, camera);
    last = busy ? now : 0;
    if (busy) request();
  }

  type Rect = { x: number; y: number; w: number; h: number };
  const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3 && a.y < b.y + b.h + 1 && b.y < a.y + a.h + 1;

  /** The space the readout in the middle takes up, line by line. */
  function readoutRects(): Rect[] {
    const origin = host.getBoundingClientRect();
    return [...core.children]
      .filter((line) => line.textContent)
      .map((line) => line.getBoundingClientRect())
      .map((r) => ({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }));
  }

  /** Move the HTML labels with the ring. No label may sit on the readout or on another label. */
  function placeLabels() {
    const screen = (position: THREE.Vector3) => {
      const p = position.clone().applyMatrix4(ring.matrixWorld).project(camera);
      return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
    };
    const markers = pins.map(({ position }) => screen(position)).map((p) => ({ x: p.x - 6, y: p.y - 6, w: 12, h: 12 }));
    const taken = [...readoutRects(), ...markers];
    for (const { span, position } of ordered) {
      const point = screen(position);
      const w = span.offsetWidth;
      const place = (dx: number, dy: number) => ({ x: THREE.MathUtils.clamp(point.x + dx, 2, width - w - 2), y: point.y + dy, w, h: 11 });
      // A month is centred on its spot. A pull request name stays beside its marker:
      // above it, else to the right, left, below or one line higher.
      const spots =
        span.className === 'pin'
          ? [place(-w / 2, -20), place(9, -5), place(-w - 9, -5), place(-w / 2, 10), place(-w / 2, -33)]
          : [place(-w / 2, -6)];
      const rect = spots.find((r) => !taken.some((t) => overlaps(r, t)));
      span.style.visibility = rect ? '' : 'hidden';
      if (!rect) continue;
      taken.push(rect);
      span.style.transform = `translate(${rect.x}px, ${rect.y}px)`;
    }
  }

  function setTargets() {
    const selected = activeDay();
    days.forEach((day, i) => (targets[i] = barHeight(day.count) + (i === selected ? 0.7 : 0)));
  }

  /** Turn the short way round to a rotation. */
  function turnTo(wanted: number) {
    goal = rotation + Math.atan2(Math.sin(wanted - rotation), Math.cos(wanted - rotation));
  }
  /** Turn so that day i sits near the front. */
  const face = (i: number) => turnTo(Math.PI - i * STEP);

  /** Where the visitor left the ring by dragging it. */
  let dragged = rotation;

  function update(change: Change) {
    const selected = activeDay();
    if (change === 'day' && state.from === 'page') {
      if (selected !== null) face(selected);
      else turnTo(state.turned ? dragged : HOME - (N - 1) * STEP);
    } else if (change === 'span') {
      // Pointing at a project or pull request turns to it; letting go turns back.
      if (state.span) face((state.span[0] + state.span[1]) / 2);
      else if (state.pin !== null) face(state.pin);
      else turnTo(state.turned ? dragged : HOME - (N - 1) * STEP);
    }
    setTargets();
    paint();
    request();
  }

  /* ---------- Pointer ---------- */

  const raycaster = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hit = new THREE.Vector3();

  function pick(event: PointerEvent): number | null {
    const rect = host.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    // A tall bar under the pointer wins; otherwise use the angle on the floor of the ring.
    const bar = raycaster.intersectObject(bars)[0];
    if (bar?.instanceId !== undefined) return bar.instanceId;
    if (!raycaster.ray.intersectPlane(ground, hit)) return null;
    const radius = Math.hypot(hit.x, hit.z);
    if (radius < 5.4 || radius > OUTER + 1.6) return null;
    const a = Math.atan2(-hit.x, -hit.z) - rotation;
    return Math.round((((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / STEP) % N;
  }

  let drag: { x: number; rotation: number; moved: boolean } | null = null;

  host.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag = { x: event.clientX, rotation, moved: false };
  });
  host.addEventListener('pointermove', (event) => {
    if (drag) {
      const dx = event.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 6) {
        drag.moved = true;
        host.setPointerCapture(event.pointerId);
        host.classList.add('dragging');
        hoverDay(null, 'ring');
      }
      if (drag.moved) {
        // Dragging right pulls the front of the ring to the right.
        rotation = goal = drag.rotation + (dx / width) * Math.PI * 1.6;
        request();
        return;
      }
    }
    if (event.pointerType === 'mouse') hoverDay(pick(event), 'ring');
  });
  const release = () => {
    if (drag?.moved) {
      dragged = rotation;
      state.turned = true;
      // From the ring, so a pinned day does not pull the view back.
      state.from = 'ring';
      emit('day');
    }
    drag = null;
    host.classList.remove('dragging');
  };
  host.addEventListener('pointerup', (event) => {
    if (drag && !drag.moved) {
      const i = pick(event);
      pinDay(i === state.pin ? null : i, 'ring');
    }
    release();
  });
  host.addEventListener('pointercancel', release);
  host.addEventListener('pointerleave', () => hoverDay(null, 'ring'));

  /* ---------- Lifecycle ---------- */

  new ResizeObserver(fit).observe(host);
  core.addEventListener('transitionend', request);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) request();
    else {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    }
  }).observe(host);

  fit();
  setTargets();
  if (still) heights.set(targets);
  refreshColors();

  return {
    refreshColors,
    update,
  };
}
