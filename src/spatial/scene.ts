// The studio: one solid per public repository, lit softly, with hand-drawn
// contact shadows. The loop only runs while something is moving.
import {
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Frustum,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { Body, STEP, World } from './physics';
import { arrange, seeded, type Item, type Label, type Room, type View } from './layout';
import { SOLIDS } from './shapes';
import type { Group } from '../data';

export interface Specimen {
  name: string;
  group: Group;
  year: number;
  /** Days between creation and the last push. */
  days: number;
}

export type Theme = 'dark' | 'light';

interface Options {
  reducedMotion: boolean;
  theme: Theme;
  labels: HTMLElement;
  /** Pixels from the top of the stage that text covers. */
  clearTop: () => number;
  /** Pixels at the bottom of the stage that controls cover. */
  clearBottom: () => number;
  /** Where a picked solid should hover, in stage pixels. */
  spot: () => { x: number; y: number; radius: number };
  onPick: (index: number | null) => void;
  onHover: (index: number | null, x: number, y: number) => void;
}

const LOOK = {
  dark: {
    colors: { ts: '#3d93e8', js: '#eba92b', vue: '#31bd8a', other: '#c0b9de' },
    haze: '#181530',
    shadow: '#03020b',
    shadowStrength: 0.72,
    pool: '#6f62c9',
    poolStrength: 0.2,
    roughness: 0.3,
    sky: '#9d94e8',
    ground: '#120f26',
    key: 1.7,
    env: 0.85,
  },
  light: {
    colors: { ts: '#2f82da', js: '#e3a21f', vue: '#27a578', other: '#b4aec9' },
    haze: '#eceaf1',
    shadow: '#4b4376',
    shadowStrength: 0.4,
    pool: '#ffffff',
    poolStrength: 0.75,
    roughness: 0.38,
    sky: '#ffffff',
    ground: '#b9b3cf',
    key: 1.35,
    env: 0.95,
  },
};

const FOV = 26;

export function createStudio(host: HTMLElement, specimens: Specimen[], options: Options) {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', `${specimens.length} repositories as solid objects. Left and right arrow keys move through them, Escape puts one back. The same information is in the list view.`);
  host.prepend(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.5, 200);
  const hemisphere = new HemisphereLight();
  const key = new DirectionalLight('#ffffff', 1.6);
  key.position.set(-5, 8, 6);
  const rim = new DirectionalLight('#b7a8ff', 1.1);
  rim.position.set(7, 3, -6);
  scene.add(hemisphere, key, rim);
  const fog = new Fog('#000000', 10, 30);
  scene.fog = fog;

  const environment = studioEnvironment(renderer);
  scene.environment = environment;

  const softDisc = radialTexture();
  const floorPlane = new PlaneGeometry(1, 1);
  floorPlane.rotateX(-Math.PI / 2);

  const pool = new Mesh(floorPlane, new MeshBasicMaterial({ map: softDisc, transparent: true, depthWrite: false, fog: false }));
  pool.renderOrder = -2;
  scene.add(pool);

  // Solids
  const random = seeded(11);
  const longest = Math.max(...specimens.map((s) => s.days));
  const geometries = new Map(Object.entries(SOLIDS).map(([group, solid]) => [group, solid.geometry()]));
  const bodies: Body[] = [];
  const parts = specimens.map((specimen) => {
    const solid = SOLIDS[specimen.group];
    const body = new Body(solid.collide, solid.base, solid.faces);
    if (solid.faces.length) {
      const face = solid.faces[Math.floor(random() * solid.faces.length)];
      body.q.setFromUnitVectors(face, new Vector3(0, 1, 0));
      body.q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (random() - 0.5) * 1.3));
    }
    bodies.push(body);
    const material = new MeshPhysicalMaterial({ clearcoat: 0.55, clearcoatRoughness: 0.22 });
    const mesh = new Mesh(geometries.get(specimen.group), material);
    const shadow = new Mesh(floorPlane, new MeshBasicMaterial({ map: softDisc, transparent: true, depthWrite: false }));
    shadow.renderOrder = -1;
    scene.add(mesh, shadow);
    // Volume grows with lifetime, with a floor so one-day repositories stay grabbable.
    const natural = 0.17 + 0.47 * (specimen.days / longest) ** 0.5;
    const shade = (random() - 0.5) * 0.09;
    return { specimen, body, mesh, material, shadow, natural, shade, dim: 0, dimTarget: 0, glow: 0 };
  });

  const world = new World(bodies);

  let width = 0;
  let height = 0;
  /** How far the camera looks down: steeper on narrow screens, to show more floor. */
  let tilt = 0.3;
  let unitScale = 1;
  let distance = 10;
  let lookY = 0;
  const lookAt = new Vector3();
  const room: Room = { halfWidth: () => 5, lean: () => 1, sky: 4, back: -3, front: 1.4, narrow: false };

  let view: View = 'scattered';
  let filter: Group | null = null;
  let picked: number | null = null;
  let hovered: number | null = null;
  let labels: { data: Label; node: HTMLElement }[] = [];
  let places = arrange([], view, null, room).places;
  let look = LOOK[options.theme];

  const camAngle = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };

  function aimCamera() {
    const pitch = tilt + camAngle.y;
    lookAt.set(0, lookY, 0);
    camera.position.set(
      Math.sin(camAngle.x) * Math.cos(pitch) * distance,
      lookY + Math.sin(pitch) * distance,
      Math.cos(camAngle.x) * Math.cos(pitch) * distance,
    );
    camera.lookAt(lookAt);
    camera.updateMatrixWorld();
  }

  /** World units are chosen so that 100px is one unit at the middle of the stage. */
  function measure() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return false;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();

    room.narrow = width < 900;
    const floorPx = height - options.clearBottom();
    const air = Math.max(1.6, (floorPx - options.clearTop()) / 100);
    // Tall screens leave more open air, so look down a little more and use more floor.
    const spare = room.narrow ? 0 : Math.min(1.2, Math.max(0, air - 2.9));
    tilt = (((room.narrow ? 32 : 19) + spare * 5) * Math.PI) / 180;
    // Looking down shortens heights on screen, so small stages have more height to give.
    room.sky = room.narrow ? air / Math.cos(tilt) : air;
    const tall = height / 100;
    distance = tall / 2 / Math.tan((FOV * Math.PI) / 360);
    const offset = (floorPx - height / 2) / 100;
    lookY = (offset * distance) / (distance * Math.cos(tilt) - offset * Math.sin(tilt));

    room.back = room.narrow ? -5.4 : -3.5 - spare * 1.4;
    room.front = room.narrow ? 0.6 : 0.9;
    const depthAt = (z: number) => distance + lookY * Math.sin(tilt) - z * Math.cos(tilt);
    room.halfWidth = (z) => ((width / 200) * depthAt(z)) / distance;
    room.lean = (y) => 1 - (y * Math.sin(tilt)) / depthAt(0);
    unitScale = Math.min(1.3, Math.max(room.narrow ? 0.6 : 0.52, Math.sqrt(width * Math.min(height, 900)) / (room.narrow ? 880 : 1060)));

    camAngle.x = camAngle.y = camAngle.vx = camAngle.vy = 0;
    aimCamera();
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    // Right, left and top edges of the frame.
    world.walls = [0, 1, 3].map((i) => new Plane().copy(frustum.planes[i]));
    world.back = room.back;
    world.front = room.front;

    fog.near = distance + 0.5;
    fog.far = distance + 14;
    pool.scale.set(room.halfWidth(0) * 2.4, 1, 7);
    pool.position.set(0, -0.01, -1.9);
    return true;
  }

  function items(): Item[] {
    return parts.map((p) => ({
      group: p.specimen.group,
      year: p.specimen.year,
      size: p.natural * unitScale,
      collide: SOLIDS[p.specimen.group].collide,
      base: SOLIDS[p.specimen.group].base,
    }));
  }

  /** Give every body its target for the current view and filter. */
  function direct(jump: boolean) {
    const list = items();
    const result = arrange(list, view, filter, room);
    places = result.places;
    parts.forEach((part, i) => {
      if (i === picked) return;
      send(i, list[i].size, jump);
    });
    buildLabels(result.labels);
  }

  function send(i: number, size: number, jump: boolean) {
    const part = parts[i];
    const { body } = part;
    const place = places[i];
    const travel = Math.hypot(place.x - body.target.x, place.z - body.target.z);
    body.sizeTarget = size * place.scale;
    body.float = place.float;
    body.target.set(place.x, place.float ? place.y : 0, place.z);
    body.heavy = false;
    body.hops = 0;
    body.flight = 0;
    body.ghost = 0;
    // Scattered solids have a lazy spring, so a thrown one drifts back; sorting is brisk.
    const lazy = view === 'scattered' && !filter;
    body.stiffness = place.float ? 36 : lazy ? 16 : 30;
    body.damping = place.float ? 9.8 : lazy ? 6.4 : 9;
    part.dimTarget = place.dim ? 1 : picked === null ? 0 : 0.3;
    if (jump) return;
    if (travel > 0.5 && body.grounded) {
      body.v.y += 3.2 + Math.min(travel, 7) * 0.55;
      body.w.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(9);
    }
  }

  function regroup() {
    const still = options.reducedMotion;
    direct(still);
    if (still) {
      for (const part of parts) {
        part.body.place();
        part.dim = part.dimTarget;
      }
      if (picked !== null) present(picked);
      world.asleep = true;
    } else {
      world.wake();
    }
    request();
  }

  function present(i: number) {
    const part = parts[i];
    const { body } = part;
    const spot = options.spot();
    const z = room.front - 0.1;
    const ray = rayAt(spot.x, spot.y);
    const hit = ray.ray.intersectPlane(new Plane(new Vector3(0, 0, 1), -z), new Vector3()) ?? new Vector3(0, 2, z);
    const solid = SOLIDS[part.specimen.group];
    body.sizeTarget = spot.radius / 100 / 1.08;
    hit.y = Math.max(hit.y, body.sizeTarget * solid.base);
    body.target.copy(hit);
    body.float = true;
    body.heavy = true;
    body.flight = 0;
    body.stiffness = 46;
    body.damping = 11.5;
    part.dimTarget = 0;
    if (options.reducedMotion) {
      body.place();
      part.dim = 0;
    }
  }

  function pick(next: number | null) {
    if (next === picked) return;
    const previous = picked;
    picked = next;
    hovered = null;
    canvas.style.cursor = '';
    options.onHover(null, 0, 0);
    if (previous !== null) {
      send(previous, parts[previous].natural * unitScale, true);
      parts[previous].body.hops = 0;
      if (options.reducedMotion) parts[previous].body.place();
    }
    parts.forEach((part, i) => {
      part.dimTarget = places[i].dim ? 1 : picked === null || i === picked ? 0 : 0.3;
      if (options.reducedMotion) part.dim = part.dimTarget;
    });
    options.onPick(picked);
    if (picked !== null) present(picked);
    if (!options.reducedMotion) world.wake();
    request();
  }

  // Labels are ordinary HTML so the type stays sharp.
  function buildLabels(list: Label[]) {
    labels = list.map((data) => {
      const node = document.createElement('div');
      node.className = 'pin';
      const name = document.createElement('b');
      name.textContent = data.text;
      const count = document.createElement('span');
      count.textContent = data.of === undefined ? String(data.count) : `${data.count} of ${data.of}`;
      node.classList.toggle('muted', Boolean(data.muted));
      node.append(name, count);
      return { data, node };
    });
    options.labels.replaceChildren(...labels.map((l) => l.node));
  }

  const projected = new Vector3();
  function toScreen(x: number, y: number, z: number) {
    projected.set(x, y, z).project(camera);
    return { x: ((projected.x + 1) / 2) * width, y: ((1 - projected.y) / 2) * height };
  }

  function placeLabels() {
    for (const { data, node } of labels) {
      const at = toScreen(data.x, data.y, data.z);
      node.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px) translateX(-50%)`;
    }
  }

  const base = new Color();
  const haze = new Color();
  const grey = new Color();
  function draw() {
    haze.set(look.haze);
    parts.forEach((part, i) => {
      const { body, mesh, material, shadow, specimen } = part;
      mesh.position.copy(body.p);
      mesh.quaternion.copy(body.q);
      mesh.scale.setScalar(Math.max(0.01, body.size) * (1 + part.glow * 0.08));
      base.set(look.colors[specimen.group]).offsetHSL(0, 0, part.shade);
      // Filtered-out solids lose their colour first, then sink into the haze.
      const light = base.r * 0.21 + base.g * 0.72 + base.b * 0.07;
      grey.setRGB(light, light, light).lerp(haze, 0.45);
      material.color.copy(base).lerp(grey, part.dim * 0.9);
      material.roughness = look.roughness;
      material.clearcoat = 0.55 * (1 - part.dim);
      material.envMapIntensity = look.env * (1 - part.dim * 0.6);

      const lift = Math.max(0, body.p.y - body.floorY);
      const spread = body.size * (3.1 + lift * 0.9);
      shadow.position.set(body.p.x + lift * 0.16 + body.size * 0.18, 0.002 + i * 0.00012, body.p.z - lift * 0.06);
      shadow.scale.set(spread, 1, spread * 0.82);
      const smaterial = shadow.material as MeshBasicMaterial;
      // Stacked columns would pile their shadows into a bar, so floating solids cast
      // less, and none at all once they are well off the floor.
      const stacked = body.float && !body.heavy ? 0.55 * Math.max(0, 1 - lift / 0.7) : 1;
      smaterial.opacity = (look.shadowStrength * (1 - part.dim * 0.6) * stacked) / (1 + lift * lift * 0.9);
    });
    renderer.render(scene, camera);
    placeLabels();
  }

  // The loop
  let frame = 0;
  let last = 0;
  let owed = 0;
  let visible = true;

  function request() {
    if (frame || !visible || !width) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  }

  function tick(now: number) {
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : STEP * 2;
    last = now;
    owed += dt;
    while (owed >= STEP) {
      world.step(STEP);
      owed -= STEP;
    }

    let busy = !world.asleep;
    const ease = options.reducedMotion ? 1 : 1 - Math.exp(-dt * 9);
    parts.forEach((part, i) => {
      const glow = i === hovered && i !== picked ? 1 : 0;
      for (const [name, goal] of [['dim', part.dimTarget], ['glow', glow]] as const) {
        if (Math.abs(part[name] - goal) > 0.004) {
          part[name] += (goal - part[name]) * ease;
          busy = true;
        } else part[name] = goal;
      }
    });

    // The camera leans after the pointer, with a little weight.
    camAngle.vx += (60 * (camAngle.tx - camAngle.x) - 13 * camAngle.vx) * dt;
    camAngle.vy += (60 * (camAngle.ty - camAngle.y) - 13 * camAngle.vy) * dt;
    camAngle.x += camAngle.vx * dt;
    camAngle.y += camAngle.vy * dt;
    if (Math.abs(camAngle.tx - camAngle.x) + Math.abs(camAngle.ty - camAngle.y) + Math.abs(camAngle.vx) + Math.abs(camAngle.vy) > 0.0004) busy = true;
    aimCamera();

    draw();
    host.dataset.state = busy ? 'moving' : 'still';
    frame = busy ? requestAnimationFrame(tick) : 0;
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else request();
  }).observe(host);

  // Pointer
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  function rayAt(x: number, y: number) {
    pointer.set((x / width) * 2 - 1, 1 - (y / height) * 2);
    raycaster.setFromCamera(pointer, camera);
    return raycaster;
  }

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  function under(x: number, y: number, slack: number) {
    const { ray } = rayAt(x, y);
    let best: number | null = null;
    let nearest = Infinity;
    parts.forEach(({ body }, i) => {
      const reach = body.radius + slack;
      if (ray.distanceSqToPoint(body.p) > reach * reach) return;
      const along = ray.origin.distanceToSquared(body.p);
      if (along < nearest) {
        nearest = along;
        best = i;
      }
    });
    return best as number | null;
  }

  interface Grab {
    id: number;
    index: number | null;
    startX: number;
    startY: number;
    dragging: boolean;
    touch: boolean;
    timer: number;
    plane: Plane;
    offset: Vector3;
    trail: { at: number; p: Vector3 }[];
  }
  let grab: Grab | null = null;

  function setHover(index: number | null) {
    if (index !== hovered) {
      hovered = index;
      canvas.style.cursor = index === null ? '' : 'grab';
      request();
    }
    // The picked solid already has its name on the panel.
    if (index === null || index === picked) return options.onHover(null, 0, 0);
    const { body } = parts[index];
    const at = toScreen(body.p.x, body.p.y + body.radius, body.p.z);
    options.onHover(index, at.x, at.y);
  }

  function startDrag() {
    if (!grab || grab.index === null) return;
    grab.dragging = true;
    const index = grab.index;
    if (picked === index) pick(null);
    const { body } = parts[index];
    const forward = camera.getWorldDirection(new Vector3());
    grab.plane.setFromNormalAndCoplanarPoint(forward, body.p);
    const hit = rayAt(grab.startX, grab.startY).ray.intersectPlane(grab.plane, new Vector3());
    if (hit) grab.offset.subVectors(body.p, hit);
    body.held = true;
    body.target.copy(body.p);
    setHover(null);
    canvas.style.cursor = 'grabbing';
    world.wake();
    request();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.button > 0 || grab) return;
    const { x, y } = local(event);
    const touch = event.pointerType !== 'mouse';
    const index = under(x, y, touch ? 0.12 : 0);
    grab = { id: event.pointerId, index, startX: x, startY: y, dragging: false, touch, timer: 0, plane: new Plane(), offset: new Vector3(), trail: [] };
    if (index === null) return;
    canvas.setPointerCapture(event.pointerId);
    // On touch, a short hold picks a solid up; a vertical swipe still scrolls the page.
    if (touch) grab.timer = window.setTimeout(startDrag, 220);
  });

  canvas.addEventListener('pointermove', (event) => {
    const { x, y } = local(event);
    if (!grab) {
      if (event.pointerType === 'mouse') {
        setHover(under(x, y, 0));
        if (!options.reducedMotion) {
          camAngle.tx = -(x / width - 0.5) * 0.07;
          camAngle.ty = (y / height - 0.5) * 0.025;
          request();
        }
      }
      return;
    }
    if (event.pointerId !== grab.id || grab.index === null) return;
    const dx = Math.abs(x - grab.startX);
    const dy = Math.abs(y - grab.startY);
    if (!grab.dragging && Math.hypot(dx, dy) > (grab.touch ? 8 : 5)) {
      clearTimeout(grab.timer);
      // A finger moving mostly up or down is scrolling the page, not grabbing.
      if (grab.touch && dy > dx) grab.index = null;
      else startDrag();
    }
    if (!grab.dragging || grab.index === null) return;
    const hit = rayAt(x, y).ray.intersectPlane(grab.plane, new Vector3());
    if (!hit) return;
    const { body } = parts[grab.index];
    body.target.copy(hit.add(grab.offset));
    body.target.y = Math.max(body.floorY, body.target.y);
    grab.trail.push({ at: event.timeStamp, p: body.target.clone() });
    if (grab.trail.length > 12) grab.trail.shift();
    if (options.reducedMotion) {
      body.p.copy(body.target);
      draw();
    } else {
      world.wake();
      request();
    }
  });

  function release(event: PointerEvent, cancelled: boolean) {
    if (!grab || event.pointerId !== grab.id) return;
    clearTimeout(grab.timer);
    const done = grab;
    grab = null;
    canvas.style.cursor = '';
    if (done.dragging && done.index !== null) {
      const { body } = parts[done.index];
      body.held = false;
      body.hops = 0;
      // Throw with the speed the hand had in its last moments.
      const recent = done.trail.filter((s) => event.timeStamp - s.at < 110);
      if (recent.length > 1) {
        const a = recent[0];
        const b = recent[recent.length - 1];
        body.v.subVectors(b.p, a.p).multiplyScalar(1000 / Math.max(16, b.at - a.at)).clampLength(0, 20);
      } else body.v.multiplyScalar(0.3);
      body.flight = 0.9;
      body.w.set(body.v.z, -body.v.x * 0.4, -body.v.x).multiplyScalar(0.8);
      const place = places[done.index];
      body.float = place.float;
      body.target.set(place.x, place.float ? place.y : 0, place.z);
      if (options.reducedMotion) {
        body.place();
        world.asleep = true;
        draw();
      } else {
        world.wake();
        request();
      }
      return;
    }
    if (cancelled) return;
    const { x, y } = local(event);
    if (Math.hypot(x - done.startX, y - done.startY) > 8) return;
    pick(done.index === picked ? null : done.index);
  }

  canvas.addEventListener('pointerup', (event) => release(event, false));
  canvas.addEventListener('pointercancel', (event) => release(event, true));
  canvas.addEventListener('pointerleave', () => {
    if (grab) return;
    setHover(null);
    camAngle.tx = camAngle.ty = 0;
    request();
  });
  canvas.addEventListener(
    'touchmove',
    (event) => {
      if (grab?.dragging) event.preventDefault();
    },
    { passive: false },
  );
  canvas.addEventListener('contextmenu', (event) => grab && event.preventDefault());

  // Keyboard: step through the repositories from oldest to newest.
  canvas.addEventListener('keydown', (event) => {
    // Up and down are left to the page, so a focused stage never holds on to scrolling.
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (event.key === 'Escape') pick(null);
    if (!step) return;
    event.preventDefault();
    const order = parts.map((_, i) => i).filter((i) => !places[i].dim);
    const at = picked === null ? (step > 0 ? -1 : 0) : order.indexOf(picked);
    pick(order[(at + step + order.length) % order.length]);
  });

  function setTheme(theme: Theme) {
    look = LOOK[theme];
    fog.color.set(look.haze);
    hemisphere.color.set(look.sky);
    hemisphere.groundColor.set(look.ground);
    hemisphere.intensity = 0.8;
    key.intensity = look.key;
    rim.intensity = theme === 'dark' ? 1.2 : 0.5;
    rim.color.set(theme === 'dark' ? '#b7a8ff' : '#ffffff');
    const poolMaterial = pool.material as MeshBasicMaterial;
    poolMaterial.color.set(look.pool);
    poolMaterial.opacity = look.poolStrength;
    for (const part of parts) (part.shadow.material as MeshBasicMaterial).color.set(look.shadow);
    if (width) draw();
  }

  let sized = '';
  function resize() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    const signature = `${w}x${h}:${options.clearTop()}:${options.clearBottom()}`;
    if (signature === sized || !w || !h) return;
    const first = !sized;
    sized = signature;
    measure();
    direct(true);
    if (picked !== null) present(picked);
    if (first && !options.reducedMotion) {
      // The one entrance: everything is let go from a little above the floor.
      parts.forEach(({ body }) => {
        body.place();
        body.p.y = body.floorY + 0.4 + random() * Math.min(3.4, room.sky);
        if (body.faces.length) body.w.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(4);
      });
      world.wake();
    } else {
      for (const part of parts) {
        part.body.place();
        part.dim = part.dimTarget;
      }
      if (options.reducedMotion) world.asleep = true;
      else world.wake();
    }
    draw();
    request();
  }

  setTheme(options.theme);
  resize();
  new ResizeObserver(resize).observe(host);

  return {
    setTheme,
    pick,
    setView(next: View) {
      view = next;
      if (picked !== null) pick(null);
      regroup();
    },
    setFilter(next: Group | null) {
      filter = next;
      if (picked !== null) pick(null);
      regroup();
    },
  };
}

export type Studio = ReturnType<typeof createStudio>;

/** A few softboxes in a dark box, baked into an environment map for the glaze. */
function studioEnvironment(renderer: WebGLRenderer): Texture {
  const room = new Scene();
  room.add(new Mesh(new SphereGeometry(30, 24, 16), new MeshBasicMaterial({ color: new Color('#4a4566'), side: BackSide })));
  const panel = (color: string, strength: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new Mesh(new BoxGeometry(w, h, 0.1), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(strength), side: DoubleSide }));
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  panel('#ffffff', 5, 9, 6, -9, 10, 8);
  panel('#d9d2ff', 2.4, 4, 12, 13, 3, -2);
  panel('#ffffff', 1.6, 18, 3, 0, 14, -6);
  panel('#ffe9d2', 0.9, 8, 4, -12, 0, -6);
  const generator = new PMREMGenerator(renderer);
  const texture = generator.fromScene(room, 0.03).texture;
  generator.dispose();
  return texture;
}

/** A soft round falloff, used for contact shadows and the pool of light. */
function radialTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    gradient.addColorStop(t, `rgba(255,255,255,${(1 - t * t) ** 2})`);
  }
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}
