import './style.css';
import { profile } from '../content';
import { initQuery } from './query';
import { initSandbox, themeChanged } from './sandbox';
import { initActivity, initCounts, initProjects, initPullRequests, initStack } from './sections';
import { $ } from './ui';

// Theme ---------------------------------------------------------------------------
const root = document.documentElement;
const themeButton = $<HTMLButtonElement>('#theme');

function setTheme(theme: string) {
  root.dataset.theme = theme;
  themeButton.textContent = theme === 'dark' ? 'Light theme' : 'Dark theme';
  $<HTMLMetaElement>('meta[name="theme-color"]').content = getComputedStyle(root).getPropertyValue('--paper').trim();
  themeChanged();
}

themeButton.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  try {
    localStorage.setItem('theme', next);
  } catch {
    // Private windows may refuse storage; the choice just is not remembered.
  }
});

// Words from src/content.ts ------------------------------------------------------
$('#name').textContent = profile.name;
$('#brand').textContent = profile.name;
$('#intro').textContent = profile.intro;
$('#contact-line').textContent = profile.contact;
for (const link of document.querySelectorAll<HTMLAnchorElement>('[data-link="github"]')) link.href = profile.github;
$<HTMLAnchorElement>('[data-link="source"]').href = profile.source;

initSandbox();
initCounts();
initProjects();
initPullRequests();
initStack();
initActivity();
initQuery();

let stored: string | null = null;
try {
  stored = localStorage.getItem('theme');
} catch {
  stored = null;
}
setTheme(stored === 'light' ? 'light' : 'dark');
