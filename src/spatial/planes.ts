// Floating planes. Only the slab behind the words tilts in 3D; the words stay
// flat and shift by whole pixels, so the type never blurs.

interface Panel {
  node: HTMLElement;
  slab: HTMLElement;
  face: HTMLElement;
  /** Degrees about x and y, their velocities, and where they are heading. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  tx: number;
  ty: number;
  limit: number;
  visible: boolean;
}

const STIFFNESS = 110;
const DAMPING = 11;

export function createPlanes(nodes: HTMLElement[]) {
  const panels: Panel[] = nodes.map((node) => ({
    node,
    slab: node.querySelector<HTMLElement>(':scope > .slab')!,
    face: node.querySelector<HTMLElement>(':scope > .face')!,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    tx: 0,
    ty: 0,
    limit: 2,
    visible: false,
  }));

  let frame = 0;
  let last = 0;

  const run = () => {
    if (!frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    }
  };

  function tick(now: number) {
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
    last = now;
    let busy = false;
    for (const panel of panels) {
      panel.vx += (STIFFNESS * (panel.tx - panel.x) - DAMPING * panel.vx) * dt;
      panel.vy += (STIFFNESS * (panel.ty - panel.y) - DAMPING * panel.vy) * dt;
      panel.x += panel.vx * dt;
      panel.y += panel.vy * dt;
      const moving = Math.abs(panel.tx - panel.x) + Math.abs(panel.ty - panel.y) > 0.01 || Math.abs(panel.vx) + Math.abs(panel.vy) > 0.05;
      if (moving) busy = true;
      else {
        panel.x = panel.tx;
        panel.y = panel.ty;
        panel.vx = panel.vy = 0;
      }
      apply(panel);
    }
    frame = busy ? requestAnimationFrame(tick) : 0;
  }

  /** Transforms only, so a moving plane never has to be repainted. */
  function apply({ slab, face, x, y }: Panel) {
    if (x === 0 && y === 0) {
      slab.style.transform = face.style.transform = '';
      return;
    }
    slab.style.transform = `perspective(1600px) rotateX(${x.toFixed(3)}deg) rotateY(${y.toFixed(3)}deg)`;
    face.style.transform = `translate(${Math.round(y * 1.8)}px, ${Math.round(-x * 1.8)}px)`;
  }

  for (const panel of panels) {
    // Wide planes tilt less, so every plane's edge travels about as far.
    const measure = () => (panel.limit = Math.min(4.5, 3000 / Math.max(300, panel.node.offsetWidth)));
    new ResizeObserver(measure).observe(panel.node);
    panel.node.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse') return;
      const rect = panel.node.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      // The plane gives way under the pointer.
      panel.tx = y * -panel.limit;
      panel.ty = x * panel.limit;
      run();
    });
    panel.node.addEventListener('pointerleave', () => {
      panel.tx = panel.ty = 0;
      run();
    });
    new IntersectionObserver(([entry]) => (panel.visible = entry.isIntersecting)).observe(panel.node);
  }

  // Scrolling nudges the planes, which have weight and swing back to rest.
  let scrolled = window.scrollY;
  window.addEventListener(
    'scroll',
    () => {
      const delta = window.scrollY - scrolled;
      scrolled = window.scrollY;
      const kick = Math.max(-5, Math.min(5, delta * 0.09));
      for (const panel of panels) if (panel.visible) panel.vx = Math.max(-14, Math.min(14, panel.vx + kick * (panel.limit / 2)));
      run();
    },
    { passive: true },
  );
}

/** A spring from 0 to 1 sampled into a CSS linear() easing. */
export function springEasing(stiffness: number, damping: number, seconds: number) {
  let x = 0;
  let v = 0;
  const points: number[] = [];
  const dt = seconds / 600;
  for (let i = 0; i <= 600; i++) {
    if (i % 15 === 0) points.push(Math.round(x * 1000) / 1000);
    v += (stiffness * (1 - x) - damping * v) * dt;
    x += v * dt;
  }
  points[points.length - 1] = 1;
  return `linear(${points.join(', ')})`;
}
