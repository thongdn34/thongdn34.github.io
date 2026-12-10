import * as THREE from 'three';
import { data, GROUPS, groupOf, time, type Group } from './data';

export interface PlantItem {
  title: string;
  detail: string;
  url: string;
}

export interface PlantOptions {
  reducedMotion: boolean;
  onHover: (item: PlantItem | null, x: number, y: number, touch: boolean) => void;
}

export interface Plant {
  /** 0 is the first repository, 1 is today. */
  setGrowth: (value: number) => void;
  setGroup: (group: Group | null) => void;
}

const HEIGHT = 7;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const LOTUS = 0xf29bb4;
const POLLEN = 0xe9bd63;
const DAY = 86_400_000;

/** A curved, folded blade pointing along +x with unit length. */
function bladeGeometry(width: number, droop: number, fold: number) {
  const along = 18;
  const across = 6;
  const positions: number[] = [];
  const indices: number[] = [];
  const point = (u: number, v: number) => {
    const half = width * Math.sin(Math.PI * Math.pow(u, 0.75)) * (1 - u * 0.15);
    return new THREE.Vector3(u, Math.abs(v) * half * fold - droop * u * u, v * half);
  };
  for (let i = 0; i <= along; i++) {
    for (let j = 0; j <= across; j++) {
      const p = point(i / along, (j / across) * 2 - 1);
      positions.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < along; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + across + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  surface.setIndex(indices);
  surface.computeVertexNormals();

  const veins: THREE.Vector3[] = [];
  const lift = new THREE.Vector3(0, 0.006, 0);
  const segment = (a: THREE.Vector3, b: THREE.Vector3) => veins.push(a.add(lift), b.add(lift));
  for (let i = 0; i < 12; i++) segment(point(i / 13, 0), point((i + 1) / 13, 0));
  for (const u of [0.18, 0.34, 0.5, 0.66]) {
    for (const side of [-1, 1]) segment(point(u, 0), point(u + 0.17, side * 0.72));
  }
  return { surface, veins: new THREE.BufferGeometry().setFromPoints(veins) };
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

function labelSprite(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.font = '500 28px "Figtree Variable", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#a6bdaf';
  ctx.fillText(text, 64, 24);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  sprite.scale.set(1.07, 0.4, 1);
  return sprite;
}

interface Organ {
  pivot: THREE.Group;
  born: number;
  group: Group | null;
  item: PlantItem;
  materials: (THREE.MeshStandardMaterial | THREE.LineBasicMaterial)[];
  petiole?: THREE.Object3D;
  phase: number;
  tilt: number;
  size: number;
}

export function createPlant(host: HTMLElement, options: PlantOptions): Plant {
  // Throws when WebGL is unavailable; the caller falls back to the list.
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  host.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  scene.add(new THREE.HemisphereLight(0xe3ffe9, 0x0d241a, 2.1));
  const sun = new THREE.DirectionalLight(0xfff0d0, 1.5);
  sun.position.set(4, 8, 6);
  const rim = new THREE.DirectionalLight(0x7fd8d0, 1.1);
  rim.position.set(-6, 3, -5);
  scene.add(sun, rim);

  const plant = new THREE.Group();
  scene.add(plant);

  const repos = data.repos;
  const first = time(repos[0].created);
  const last = Math.max(time(data.updated), ...data.pullRequests.map((p) => time(p.date)));
  const dates = repos.map((r) => time(r.created));

  // Height blends calendar time with repository order, so busy years get room.
  const heightAt = (t: number) => {
    const calendar = (t - first) / (last - first);
    let i = dates.findIndex((d) => d > t);
    if (i === -1) i = dates.length;
    let rank = i / dates.length;
    if (i > 0 && i < dates.length) rank += (t - dates[i - 1]) / (dates[i] - dates[i - 1]) / dates.length - 1 / dates.length;
    return HEIGHT * (0.4 * calendar + 0.6 * Math.min(1, Math.max(0, rank)));
  };

  const stemCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 9 }, (_, i) => {
      const f = i / 8;
      return new THREE.Vector3(Math.sin(f * 5.2) * 0.22 * (1 - f * 0.4), f * HEIGHT, Math.cos(f * 4.1) * 0.18 - 0.18);
    }),
  );
  const stemAt = (y: number) => stemCurve.getPoint(Math.min(1, Math.max(0, y / HEIGHT)));

  const STEM_SEGMENTS = 140;
  const STEM_SIDES = 8;
  const stemGeometry = new THREE.TubeGeometry(stemCurve, STEM_SEGMENTS, 0.075, STEM_SIDES);
  // Taper the stem towards the tip.
  const stemPositions = stemGeometry.attributes.position;
  for (let i = 0; i <= STEM_SEGMENTS; i++) {
    const centre = stemCurve.getPointAt(i / STEM_SEGMENTS);
    const scale = 1.25 - (i / STEM_SEGMENTS) * 0.85;
    for (let j = 0; j <= STEM_SIDES; j++) {
      const index = i * (STEM_SIDES + 1) + j;
      const v = new THREE.Vector3().fromBufferAttribute(stemPositions, index);
      v.sub(centre).multiplyScalar(scale).add(centre);
      stemPositions.setXYZ(index, v.x, v.y, v.z);
    }
  }
  const stemMaterial = new THREE.MeshStandardMaterial({ color: 0x5d8c66, roughness: 0.85 });
  plant.add(new THREE.Mesh(stemGeometry, stemMaterial));

  const organs: Organ[] = [];
  const hits: THREE.Mesh[] = [];
  const leaf = bladeGeometry(0.42, 0.22, 0.3);

  const petiole = (from: THREE.Vector3, to: THREE.Vector3, radius: number) => {
    const mid = from.clone().lerp(to, 0.5).add(new THREE.Vector3(0, 0.22, 0));
    const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, radius, 5), stemMaterial);
    plant.add(mesh);
    return mesh;
  };

  repos.forEach((repo, i) => {
    const born = time(repo.created);
    const y = Math.min(HEIGHT * 0.93, heightAt(born) + 0.15);
    const angle = i * GOLDEN_ANGLE;
    const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const base = stemAt(y);
    const reach = THREE.MathUtils.lerp(1.55, 0.7, y / HEIGHT) * (0.75 + ((i * 7) % 5) * 0.13);
    const tipPoint = base.clone().addScaledVector(out, reach).add(new THREE.Vector3(0, 0.2, 0));

    const lifetime = Math.max(0, (time(repo.pushed) - born) / DAY);
    const size = 0.72 + Math.min(1, Math.log1p(lifetime) / Math.log1p(1500)) * 0.75;

    const group = groupOf(repo.language);
    const color = new THREE.Color(GROUPS.find((g) => g.id === group)!.color);
    const material = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.14,
      roughness: 0.62,
      side: THREE.DoubleSide,
      transparent: true,
    });
    const veinMaterial = new THREE.LineBasicMaterial({ color: 0xe8fbe9, transparent: true, opacity: 0.35 });
    const blade = new THREE.Mesh(leaf.surface, material);
    blade.add(new THREE.LineSegments(leaf.veins, veinMaterial));

    const pivot = new THREE.Group();
    pivot.position.copy(tipPoint);
    pivot.rotation.set(0, -angle, 0);
    // Roll each blade so its face shows instead of its edge.
    blade.rotation.set((i % 2 ? 1 : -1) * (0.55 + (i % 3) * 0.18), 0, 0.08);
    pivot.add(blade);
    plant.add(pivot);

    const years = repo.created.slice(0, 4) === repo.pushed.slice(0, 4) ? repo.created.slice(0, 4) : `${repo.created.slice(0, 4)} to ${repo.pushed.slice(0, 4)}`;
    const item = { title: repo.name, detail: `${repo.language ?? 'No main language'}, ${years}`, url: repo.url };
    blade.userData.organ = organs.length;
    hits.push(blade);
    organs.push({ pivot, born, group, item, materials: [material, veinMaterial], petiole: petiole(base, tipPoint, 0.016), phase: i * 1.7, tilt: 0, size });
  });

  // Pull requests crown the plant: open lotus when merged, closed bud when in review.
  const petal = bladeGeometry(0.3, -0.28, 0.5);
  const glow = glowTexture();
  const sphere = new THREE.SphereGeometry(0.11, 16, 12);
  const crown = [...data.pullRequests].sort((a, b) => a.date.localeCompare(b.date));
  const fork = stemAt(HEIGHT * 0.9);

  crown.forEach((pr, i) => {
    const merged = pr.state === 'merged';
    const angle = (i / Math.max(1, crown.length)) * Math.PI * 2 + 0.6;
    const isTop = i === crown.length - 1;
    const spread = isTop ? 0.12 : 1.25;
    const head = new THREE.Vector3(Math.cos(angle) * spread, HEIGHT + (isTop ? 0.62 : 0.05 + (i % 2) * 0.22), Math.sin(angle) * spread);
    const color = merged ? LOTUS : POLLEN;
    const flower = new THREE.Group();
    flower.position.copy(head);
    flower.rotation.set(Math.sin(angle) * 0.42, 0, -Math.cos(angle) * 0.42);

    const material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.28, roughness: 0.5, side: THREE.DoubleSide, transparent: true });
    const veinMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28 });
    const rings = merged ? [{ count: 8, lift: 0.28, size: 0.8 }, { count: 6, lift: 0.85, size: 0.6 }] : [{ count: 5, lift: 1.22, size: 0.52 }];
    for (const ring of rings) {
      for (let p = 0; p < ring.count; p++) {
        const holder = new THREE.Group();
        holder.rotation.y = (p / ring.count) * Math.PI * 2 + ring.lift;
        const blade = new THREE.Mesh(petal.surface, material);
        blade.add(new THREE.LineSegments(petal.veins, veinMaterial));
        blade.rotation.z = ring.lift;
        blade.scale.setScalar(ring.size);
        blade.userData.organ = organs.length;
        hits.push(blade);
        holder.add(blade);
        flower.add(holder);
      }
    }
    const heartMaterial = new THREE.MeshStandardMaterial({ color: POLLEN, emissive: POLLEN, emissiveIntensity: 0.8, transparent: true });
    const heart = new THREE.Mesh(sphere, heartMaterial);
    heart.position.y = 0.09;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.scale.setScalar(merged ? 1.9 : 0.75);
    flower.add(heart, halo);
    plant.add(flower);

    organs.push({
      pivot: flower,
      born: time(pr.date),
      group: null,
      item: { title: `${pr.repo} #${pr.number}`, detail: `${merged ? 'Merged' : 'In review'}: ${pr.title}`, url: pr.url },
      materials: [material, veinMaterial, heartMaterial],
      petiole: petiole(fork, head, 0.022),
      phase: i * 2.4,
      tilt: flower.rotation.z,
      size: 1,
    });
  });

  // Ripples on the ground.
  for (const [radius, opacity] of [[0.7, 0.3], [1.35, 0.17], [2.1, 0.09]]) {
    const points = Array.from({ length: 97 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2;
      const wobble = radius * (1 + Math.sin(a * 3 + radius * 4) * 0.045);
      return new THREE.Vector3(Math.cos(a) * wobble, 0, Math.sin(a) * wobble);
    });
    plant.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x93d6a2, transparent: true, opacity })));
  }

  // Year marks stay still while the plant turns.
  const labels: { sprite: THREE.Sprite; born: number }[] = [];
  let previous = -1;
  for (let year = new Date(first).getUTCFullYear() + 1; year <= new Date(last).getUTCFullYear(); year++) {
    const born = Date.UTC(year, 0, 1);
    const y = heightAt(born);
    if (y - previous < 0.42) continue;
    previous = y;
    const sprite = labelSprite(String(year));
    sprite.position.set(0, y, 0);
    scene.add(sprite);
    labels.push({ sprite, born });
  }

  // Fireflies.
  const COUNT = 70;
  const seeds = Array.from({ length: COUNT }, (_, i) => ({
    angle: i * GOLDEN_ANGLE * 3,
    radius: 0.7 + ((i * 37) % 100) / 45,
    y: ((i * 61) % 100) / 100 * (HEIGHT + 1),
    speed: 0.05 + ((i * 17) % 10) / 120,
  }));
  const flyGeometry = new THREE.BufferGeometry();
  flyGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
  const flies = new THREE.Points(flyGeometry, new THREE.PointsMaterial({ map: glow, color: 0xd9f59a, size: 0.13, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  flies.frustumCulled = false;
  scene.add(flies);

  const placeFlies = (seconds: number) => {
    const position = flyGeometry.attributes.position;
    seeds.forEach((s, i) => {
      const a = s.angle + seconds * s.speed;
      position.setXYZ(i, Math.cos(a) * s.radius, s.y + Math.sin(seconds * 0.6 + i) * 0.16, Math.sin(a) * s.radius);
    });
    position.needsUpdate = true;
  };

  let growth = 1;
  let activeGroup: Group | null = null;
  let hovered = -1;
  let seconds = 0;

  const applyState = () => {
    const now = first + (last - first) * growth;
    const grown = growth >= 1 ? 1 : Math.max(0.02, Math.min(1, (heightAt(now) + 0.3) / HEIGHT));
    stemGeometry.setDrawRange(0, Math.ceil(grown * STEM_SEGMENTS) * STEM_SIDES * 6);
    const ramp = (last - first) * 0.05;
    organs.forEach((organ, i) => {
      const age = growth >= 1 ? 1 : THREE.MathUtils.smoothstep((now - organ.born) / ramp, 0, 1);
      const scale = organ.size * age * (i === hovered ? 1.22 : 1);
      organ.pivot.visible = age > 0.001;
      organ.pivot.scale.setScalar(Math.max(0.001, scale));
      if (organ.petiole) organ.petiole.visible = age > 0.2;
      const dimmed = activeGroup !== null && organ.group !== activeGroup;
      for (const material of organ.materials) {
        const isVein = material instanceof THREE.LineBasicMaterial;
        material.opacity = dimmed ? (isVein ? 0.04 : 0.12) : isVein ? 0.32 : 1;
        if (!isVein) {
          material.depthWrite = !dimmed;
          if (organ.group) material.emissiveIntensity = i === hovered ? 0.55 : 0.14;
        }
      }
    });
    for (const label of labels) label.sprite.visible = growth >= 1 || now >= label.born;
  };

  const draw = () => renderer.render(scene, camera);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Fit the plant's height, or its width on narrow screens.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(4.65 / half, 3 / (half * camera.aspect));
    camera.position.set(0, HEIGHT * 0.54 + distance * 0.2, distance);
    camera.lookAt(0, HEIGHT * 0.54, 0);
    camera.updateProjectionMatrix();
    for (const label of labels) label.sprite.position.x = -Math.min(2.9, distance * half * camera.aspect - 0.45);
    draw();
  };
  new ResizeObserver(resize).observe(host);

  // Pointer: drag to turn, hover or tap to inspect.
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const canvas = renderer.domElement;
  let dragging = false;
  let travelled = 0;
  let lastX = 0;
  let spin = 0.4;

  const pick = (event: PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    scene.updateMatrixWorld();
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(hits, false).find(({ object }) => {
      const organ = organs[object.userData.organ];
      return organ.pivot.visible && (activeGroup === null || organ.group === activeGroup);
    });
    return { index: hit ? (hit.object.userData.organ as number) : -1, x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const hover = (index: number, x: number, y: number, touch: boolean) => {
    hovered = index;
    canvas.style.cursor = index >= 0 ? 'pointer' : '';
    options.onHover(index >= 0 ? organs[index].item : null, x, y, touch);
    applyState();
    draw();
  };

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    travelled = 0;
    lastX = event.clientX;
  });
  canvas.addEventListener('pointermove', (event) => {
    // The button may have been released outside the canvas.
    if (event.buttons === 0) dragging = false;
    if (dragging) {
      const dx = event.clientX - lastX;
      lastX = event.clientX;
      travelled += Math.abs(dx);
      spin += dx * 0.008;
      plant.rotation.y = spin;
      if (travelled > 6) {
        canvas.setPointerCapture(event.pointerId);
        hover(-1, 0, 0, false);
      }
      return;
    }
    if (event.pointerType === 'touch') return;
    const { index, x, y } = pick(event);
    if (index !== hovered || index >= 0) hover(index, x, y, false);
  });
  canvas.addEventListener('pointerup', (event) => {
    dragging = false;
    if (travelled > 6) return;
    const { index, x, y } = pick(event);
    if (event.pointerType === 'touch') hover(index, x, y, true);
    else if (index >= 0) window.open(organs[index].item.url, '_blank', 'noopener');
  });
  canvas.addEventListener('pointercancel', () => (dragging = false));
  canvas.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') hover(-1, 0, 0, false);
  });

  let onScreen = true;
  let previousFrame = 0;
  const frame = (now: number) => {
    const delta = Math.min(0.05, (now - previousFrame) / 1000);
    previousFrame = now;
    seconds += delta;
    if (!dragging && hovered < 0) spin += delta * 0.11;
    plant.rotation.y = spin;
    organs.forEach((organ) => {
      organ.pivot.rotation.z = organ.tilt + Math.sin(seconds * 1.1 + organ.phase) * (organ.group ? 0.055 : 0.03);
    });
    placeFlies(seconds);
    draw();
  };

  const run = () => {
    if (options.reducedMotion) return;
    previousFrame = performance.now();
    renderer.setAnimationLoop(onScreen ? frame : null);
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    run();
  }).observe(host);

  plant.rotation.y = spin;
  placeFlies(0);
  applyState();
  resize();
  run();

  return {
    setGrowth(value) {
      growth = value;
      applyState();
      draw();
    },
    setGroup(group) {
      activeGroup = group;
      applyState();
      draw();
    },
  };
}
