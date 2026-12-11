import './style.css';
import { profile } from '../content';
import { kineticName, kineticContact } from './kinetic';
import { createRing, type Ring } from './ring';
import { $, $$, el, flip, pinDay, setLens, state, still, subscribe } from './state';
import { telemetry } from './telemetry';
import { showcase } from './work';

const avatar = '/avatar.jpg';

/* ---------- Words ---------- */

$('#who').prepend(el('img', { src: avatar, width: 84, height: 84, alt: `Portrait of ${profile.name}` }));
$('#intro').textContent = profile.intro;
$('#contact-text').textContent = profile.contact;
$<HTMLAnchorElement>('#github-top').href = profile.github;
$<HTMLAnchorElement>('#github-bottom').href = profile.github;
$<HTMLAnchorElement>('#handle').href = profile.github;
$<HTMLAnchorElement>('#source').href = profile.source;

telemetry();
showcase();
kineticName($('#name'), profile.name);
kineticContact($('#contact'), $('#handle'));

/* ---------- The 3D ring, with a text version beside it ---------- */

let ring: Ring | null = null;
const textToggle = $<HTMLButtonElement>('#text-toggle');

function showText(on: boolean) {
  $('#fallback').hidden = !on;
  for (const id of ['#scene', '#ring-labels', '#core']) $(id).style.visibility = on ? 'hidden' : '';
  $('#ring-foot').hidden = on;
  textToggle.setAttribute('aria-pressed', String(on));
  textToggle.textContent = on ? 'Show the ring' : 'Show as text';
}
textToggle.addEventListener('click', () => showText(Boolean($('#fallback').hidden)));

try {
  // Probe first so that a browser without WebGL gets the text version, not a console error.
  const probe = document.createElement('canvas');
  if (!probe.getContext('webgl2')) throw new Error('no WebGL');
  ring = createRing($('#scene'), $('#ring-labels'), $('#core'));
  subscribe((change) => ring!.update(change));
} catch (error) {
  console.warn(error);
  showText(true);
  textToggle.hidden = true;
  $('#ring-title').textContent = 'One year, day by day';
  $('#expand').hidden = true;
}

/* ---------- Layout: enlarge the instrument ---------- */

const board = $('#main');
const expand = $<HTMLButtonElement>('#expand');
expand.addEventListener('click', () => {
  const modules = [...$$('.board > [data-flip]'), $('.work')];
  flip(modules, () => {
    const wide = board.classList.toggle('wide');
    expand.setAttribute('aria-pressed', String(wide));
    expand.textContent = wide ? 'Shrink' : 'Enlarge';
  });
  $('.instrument').scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
});

/* ---------- Theme ---------- */

const theme = $<HTMLButtonElement>('#theme');
function applyTheme(name: string) {
  document.documentElement.dataset.theme = name;
  theme.textContent = name === 'dark' ? 'Light' : 'Dark';
  theme.setAttribute('aria-label', `Switch to ${name === 'dark' ? 'light' : 'dark'} theme`);
  $<HTMLMetaElement>('meta[name="theme-color"]').content = name === 'dark' ? '#0b1017' : '#d8dfe8';
  ring?.refreshColors();
}
theme.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  try {
    localStorage.setItem('theme', next);
  } catch {}
});
applyTheme(document.documentElement.dataset.theme ?? 'dark');

/* ---------- Page-wide keys and links ---------- */

addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (state.lens) setLens(null);
  if (state.pin !== null) pinDay(null);
});

$('#copy').addEventListener('click', async (event) => {
  const button = event.currentTarget as HTMLButtonElement;
  try {
    await navigator.clipboard.writeText(profile.site);
    button.textContent = 'Link copied';
  } catch {
    button.textContent = profile.site.replace('https://', '');
  }
  setTimeout(() => (button.textContent = 'Copy page link'), 2400);
});

// Mark the section being read in the top bar.
const links = $$<HTMLAnchorElement>('.bar nav a');
const mark = () => {
  const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const current = end
    ? links.at(-1)
    : [...links].reverse().find((a) => $(a.hash).getBoundingClientRect().top < innerHeight * 0.35);
  links.forEach((a) => a.setAttribute('aria-current', String(a === current && scrollY > 40)));
};
addEventListener('scroll', mark, { passive: true });
mark();
