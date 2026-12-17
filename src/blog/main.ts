// The blog's pages are written by scripts/blog.ts. This adds the theme switch and the language filter.
import '@fontsource-variable/schibsted-grotesk/wght.css';
import '@fontsource-variable/archivo/wght.css';
import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/jetbrains-mono/wght.css';
import './style.css';

const root = document.documentElement;

// Theme, shared with the Swiss design through localStorage.
const button = document.querySelector<HTMLButtonElement>('#theme')!;
const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!;
const apply = (theme: string) => {
  root.dataset.theme = theme;
  const next = theme === 'dark' ? 'light' : 'dark';
  button.textContent = button.dataset[next]!;
  button.setAttribute('aria-label', button.dataset[`${next}Label`]!);
  meta.content = theme === 'dark' ? '#0d0d0d' : '#ffffff';
};
apply(root.dataset.theme!);
button.addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  apply(next);
  try {
    localStorage.setItem('theme', next);
  } catch {}
});

// Language filter on the list of posts, remembered in the address: /blog/?lang=vi
const filter = document.querySelector<HTMLElement>('.filter');
if (filter) {
  const buttons = [...filter.querySelectorAll<HTMLButtonElement>('button')];
  const show = (lang: string) => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.lang === lang));
    for (const entry of document.querySelectorAll<HTMLElement>('.entry')) {
      entry.hidden = !!lang && entry.dataset.lang !== lang;
    }
    for (const year of document.querySelectorAll<HTMLElement>('.year')) {
      year.hidden = !year.querySelector('.entry:not([hidden])');
    }
  };
  const asked = new URLSearchParams(location.search).get('lang') ?? '';
  show(buttons.some((b) => b.dataset.lang === asked) ? asked : '');
  filter.hidden = false;
  filter.addEventListener('click', (event) => {
    const b = (event.target as HTMLElement).closest('button');
    if (!b) return;
    const lang = b.dataset.lang!;
    show(lang);
    history.replaceState(null, '', lang ? `?lang=${lang}` : location.pathname);
  });
}
