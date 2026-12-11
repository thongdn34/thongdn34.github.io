// Type that reacts to the visitor, using Archivo's width and weight axes.
// Nothing here loops: letters only move when the pointer or the page does.
import { still } from './state';

/** Resting width of each word of the name, so the three lines step in like a gauge. */
const REST = [125, 108, 96];

export function kineticName(heading: HTMLElement, name: string) {
  const lines = name.split(' ').map((word, line) => {
    const node = document.createElement('span');
    node.className = 'line';
    node.setAttribute('aria-hidden', 'true');
    const letters = [...word].map((char) => {
      const letter = document.createElement('span');
      letter.className = 'ch';
      letter.textContent = char;
      node.append(letter);
      return letter;
    });
    return { node, letters, rest: REST[line] ?? 100 };
  });
  // Spaces between the lines keep the text readable as one name.
  heading.replaceChildren(...lines.flatMap(({ node }, i) => (i ? [' ', node] : [node])));

  const set = (letter: HTMLElement, width: number, weight: number) => {
    letter.style.setProperty('--wd', String(Math.round(Math.max(62, Math.min(125, width)))));
    letter.style.setProperty('--wg', String(Math.round(Math.max(100, Math.min(900, weight)))));
  };

  const rest = () => {
    for (const line of lines) {
      for (const letter of line.letters) {
        set(letter, line.rest, 800);
        letter.classList.remove('hot');
      }
    }
  };

  // The letter nearest the pointer swells; its neighbours give up width so the line keeps its length.
  // Far from the name nothing changes, so reaching for the buttons below does not thin it out.
  const react = (x: number, y: number) => {
    const reach = parseFloat(getComputedStyle(heading).fontSize) * 0.7;
    const measured = lines.map((line) => ({
      line,
      near: line.letters.map((letter) => {
        const box = letter.getBoundingClientRect();
        const d = Math.hypot(x - (box.left + box.width / 2), (y - (box.top + box.height / 2)) * 1.2);
        return Math.exp(-((d / reach) ** 2));
      }),
    }));
    const heat = Math.max(...measured.flatMap((m) => m.near));
    for (const { line, near } of measured) {
      const mean = near.reduce((a, b) => a + b, 0) / near.length;
      line.letters.forEach((letter, i) => {
        set(letter, line.rest + (near[i] - mean) * 70, 800 - heat * 470 + near[i] * 570);
        letter.classList.toggle('hot', near[i] === heat && heat > 0.45);
      });
    }
  };

  const module = heading.parentElement!;
  module.addEventListener('pointermove', (event) => react(event.clientX, event.clientY));
  module.addEventListener('pointerleave', rest);
  module.addEventListener('pointerup', (event) => event.pointerType !== 'mouse' && setTimeout(rest, 900));
  module.addEventListener('pointercancel', rest);

  rest();
  if (still) return;
  // One entrance: the name opens from its narrowest to its resting width.
  for (const line of lines) for (const letter of line.letters) set(letter, 62, 200);
  document.fonts.ready.then(() => {
    void heading.offsetWidth;
    heading.classList.add('live');
    lines.forEach((line) => line.letters.forEach((letter, i) => setTimeout(() => set(letter, line.rest, 800), 80 + i * 55)));
  });
}

/** The GitHub handle widens as the pointer travels across the contact module. */
export function kineticContact(module: HTMLElement, handle: HTMLElement) {
  module.addEventListener('pointermove', (event) => {
    const box = module.getBoundingClientRect();
    handle.style.setProperty('--wd', String(Math.round(62 + ((event.clientX - box.left) / box.width) * 56)));
  });
  module.addEventListener('pointerleave', () => handle.style.removeProperty('--wd'));
}
