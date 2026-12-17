// The blog: Markdown files in posts/ become HTML pages in blog/, which Vite then builds like
// every other page. blog/ is generated, so it is not committed.
//
// A post is posts/<slug>.md and is served at /blog/<slug>/. Its front matter:
//   title:        required
//   date:         required, YYYY-MM-DD
//   lang:         en or vi (default en)
//   description:  one or two sentences for the list, search results and link previews
//   tags:         optional list
//   translation:  optional slug of the same post in the other language
//   draft:        true shows the post in `npm run dev` only
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { Marked, Renderer, type Tokens } from 'marked';
import { bundledLanguages, createHighlighter, type BundledLanguage, type Highlighter } from 'shiki';
import type { Plugin } from 'vite';

const root = path.resolve(import.meta.dirname, '..');
const postsDir = path.join(root, 'posts');
const outDir = path.join(root, 'blog');
const site = 'https://thongdn34.github.io';
const author = 'Dam Nhat Thong';

type Lang = 'en' | 'vi';

interface Post {
  slug: string;
  title: string;
  date: string;
  lang: Lang;
  description: string;
  tags: string[];
  translation?: string;
  draft: boolean;
  html: string;
  minutes: number;
}

const words = {
  en: {
    blog: 'Blog',
    portfolio: 'Portfolio',
    allPosts: 'All posts',
    minRead: (n: number) => `${n} min read`,
    light: 'Light',
    dark: 'Dark',
    lightLabel: 'Light theme',
    darkLabel: 'Dark theme',
    readIn: 'Read in English',
    draft: 'Draft',
    newer: 'Newer',
    older: 'Older',
    source: 'Source on GitHub',
    colophon: 'Set in Schibsted Grotesk and Newsreader on a twelve-column grid.',
  },
  vi: {
    blog: 'Blog',
    portfolio: 'Portfolio',
    allPosts: 'Tất cả bài viết',
    minRead: (n: number) => `${n} phút đọc`,
    light: 'Sáng',
    dark: 'Tối',
    lightLabel: 'Giao diện sáng',
    darkLabel: 'Giao diện tối',
    readIn: 'Đọc bằng tiếng Việt',
    draft: 'Bản nháp',
    newer: 'Mới hơn',
    older: 'Cũ hơn',
    source: 'Mã nguồn trên GitHub',
    colophon: 'Dàn trang trên lưới mười hai cột, chữ Archivo và Newsreader.',
  },
} satisfies Record<Lang, unknown>;

const langName: Record<Lang, string> = { en: 'English', vi: 'Tiếng Việt' };

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const formatDate = (date: string, lang: Lang) =>
  new Intl.DateTimeFormat(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));

/** Heading ids that survive Vietnamese: "Bắt đầu" becomes "bat-dau". */
const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/<[^>]+>/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

// ---------- Markdown ----------

let highlighter: Promise<Highlighter> | undefined;
const getHighlighter = () =>
  (highlighter ??= createHighlighter({ themes: ['min-light', 'min-dark'], langs: [] }));

async function render(markdown: string): Promise<string> {
  const hl = await getHighlighter();
  const marked = new Marked({ gfm: true });
  const tokens = marked.lexer(markdown);

  const langs = new Set<BundledLanguage>();
  marked.walkTokens(tokens, (t) => {
    if (t.type === 'code' && t.lang && t.lang in bundledLanguages) langs.add(t.lang as BundledLanguage);
  });
  await Promise.all([...langs].map((l) => hl.loadLanguage(l)));

  const used = new Map<string, number>();
  marked.use({
    renderer: {
      code({ text, lang }: Tokens.Code) {
        const known = lang && lang in bundledLanguages;
        const html = hl.codeToHtml(text, {
          lang: known ? lang : 'text',
          themes: { light: 'min-light', dark: 'min-dark' },
          defaultColor: false,
        });
        return `<figure class="code">${lang ? `<figcaption>${escape(lang)}</figcaption>` : ''}${html}</figure>\n`;
      },
      heading({ tokens, depth }: Tokens.Heading) {
        const inner = this.parser.parseInline(tokens);
        if (depth === 1 || depth > 3) return `<h${depth}>${inner}</h${depth}>\n`;
        const base = slugify(inner) || 'section';
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n}` : base;
        return `<h${depth} id="${id}"><a class="anchor" href="#${id}" aria-hidden="true" tabindex="-1">#</a>${inner}</h${depth}>\n`;
      },
      image({ href, title, text }: Tokens.Image) {
        // "./images/x.png" in a post is posts/images/x.png; Vite bundles it.
        const src = /^(https?:)?\/\//.test(href) || href.startsWith('/') ? href : `/posts/${href.replace(/^\.\//, '')}`;
        const img = `<img src="${escape(src)}" alt="${escape(text)}" loading="lazy" />`;
        return title ? `<figure class="image">${img}<figcaption>${escape(title)}</figcaption></figure>` : img;
      },
      table(token: Tokens.Table) {
        return `<div class="table">${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
    },
  });
  return marked.parser(tokens);
}

// ---------- Reading posts ----------

async function readPosts(includeDrafts: boolean): Promise<Post[]> {
  if (!fs.existsSync(postsDir)) return [];
  const files = fs.readdirSync(postsDir).filter((f) => f.endsWith('.md'));
  const posts: Post[] = [];

  for (const file of files) {
    const slug = file.slice(0, -3);
    const { data, content } = matter(fs.readFileSync(path.join(postsDir, file), 'utf8'));
    const where = `posts/${file}`;

    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      throw new Error(`${where}: use lowercase letters, digits and dashes in the file name, as it becomes the address.`);
    }
    if (typeof data.title !== 'string' || !data.title.trim()) throw new Error(`${where}: front matter needs a title.`);
    // YAML reads an unquoted 2026-12-17 as a Date.
    const date = data.date instanceof Date ? data.date.toISOString().slice(0, 10) : String(data.date ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${where}: front matter needs a date as YYYY-MM-DD.`);
    const lang = data.lang ?? 'en';
    if (lang !== 'en' && lang !== 'vi') throw new Error(`${where}: lang must be en or vi.`);

    const draft = data.draft === true;
    if (draft && !includeDrafts) continue;

    const text = content.replace(/```[\s\S]*?```/g, '').replace(/[#>*_`[\]()!-]/g, ' ');
    const wordCount = text.split(/\s+/).filter(Boolean).length;

    posts.push({
      slug,
      title: data.title.trim(),
      date,
      lang,
      description: typeof data.description === 'string' ? data.description.trim() : '',
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      translation: typeof data.translation === 'string' ? data.translation : undefined,
      draft,
      html: await render(content),
      minutes: Math.max(1, Math.round(wordCount / 220)),
    });
  }

  const slugs = new Set(posts.map((p) => p.slug));
  for (const p of posts) {
    if (p.translation && !slugs.has(p.translation)) {
      // A translation that is still a draft is simply not linked yet.
      if (!includeDrafts && fs.existsSync(path.join(postsDir, `${p.translation}.md`))) p.translation = undefined;
      else throw new Error(`posts/${p.slug}.md: translation "${p.translation}" is not a post in posts/.`);
    }
  }

  return posts.sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
}

// ---------- Pages ----------

function layout(opts: {
  lang: Lang;
  title: string;
  description: string;
  url: string;
  type: 'website' | 'article';
  head?: string;
  current: 'index' | 'post';
  body: string;
}) {
  const w = words[opts.lang];
  return `<!doctype html>
<html lang="${opts.lang}" data-theme="dark">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escape(opts.title)}</title>
    <meta name="description" content="${escape(opts.description)}" />
    <meta name="theme-color" content="#0d0d0d" />
    <meta name="author" content="${author}" />
    <meta property="og:type" content="${opts.type}" />
    <meta property="og:url" content="${opts.url}" />
    <meta property="og:title" content="${escape(opts.title)}" />
    <meta property="og:description" content="${escape(opts.description)}" />
    <meta property="og:image" content="${site}/og.png" />
    <meta property="og:locale" content="${opts.lang === 'vi' ? 'vi_VN' : 'en_GB'}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="canonical" href="${opts.url}" />
    <link rel="alternate" type="application/rss+xml" title="${author}: Blog" href="/blog/feed.xml" />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23e0231a'/%3E%3C/svg%3E" />${opts.head ?? ''}
    <script>
      // Applied before first paint so a saved light theme does not flash dark. Shared with the Swiss design.
      try {
        if (localStorage.getItem('theme') === 'light') document.documentElement.dataset.theme = 'light';
      } catch {}
    </script>
  </head>
  <body>
    <a class="skip" href="#main">Skip to content</a>

    <header class="top grid">
      <a class="top-handle" href="/">${author}</a>
      <nav class="top-nav" aria-label="Site">
        <a href="/blog/"${opts.current === 'index' ? ' aria-current="page"' : ''}>${w.blog}</a>
        <a href="/">${w.portfolio}</a>
        <a href="/blog/feed.xml">RSS</a>
      </nav>
      <button type="button" id="theme" data-light="${w.light}" data-dark="${w.dark}" data-light-label="${w.lightLabel}" data-dark-label="${w.darkLabel}">${w.light}</button>
    </header>

    <main id="main">
${opts.body}
    </main>

    <footer class="foot grid">
      <p class="foot-date">© ${new Date().getUTCFullYear()} ${author}</p>
      <p class="foot-colophon">${w.colophon}</p>
      <p class="foot-source"><a href="https://github.com/thongdn34/thongdn34.github.io">${w.source}</a></p>
    </footer>

    <script type="module" src="/src/blog/main.ts"></script>
  </body>
</html>
`;
}

function postPage(post: Post, all: Post[]) {
  const w = words[post.lang];
  const url = `${site}/blog/${post.slug}/`;
  const other = post.translation ? all.find((p) => p.slug === post.translation) : undefined;
  const sameLang = all.filter((p) => p.lang === post.lang);
  const i = sameLang.indexOf(post);
  const newer = sameLang[i - 1];
  const older = sameLang[i + 1];

  let head = `
    <meta property="article:published_time" content="${post.date}" />`;
  for (const tag of post.tags) head += `\n    <meta property="article:tag" content="${escape(tag)}" />`;
  if (other) {
    head += `
    <link rel="alternate" hreflang="${post.lang}" href="${url}" />
    <link rel="alternate" hreflang="${other.lang}" href="${site}/blog/${other.slug}/" />`;
  }
  if (post.draft) head += `\n    <meta name="robots" content="noindex" />`;

  const meta = [
    `<li><time datetime="${post.date}">${formatDate(post.date, post.lang)}</time></li>`,
    `<li>${w.minRead(post.minutes)}</li>`,
    post.draft ? `<li class="flag">${w.draft}</li>` : '',
    ...post.tags.map((t) => `<li class="tag">${escape(t)}</li>`),
  ].join('');

  const nav = (p: Post | undefined, label: string, rel: string) =>
    p
      ? `<a class="${rel}" rel="${rel}" href="/blog/${p.slug}/"><span>${label}</span>${escape(p.title)}</a>`
      : '<span></span>';

  return layout({
    lang: post.lang,
    title: `${post.title} · ${author}`,
    description: post.description || post.title,
    url,
    type: 'article',
    head,
    current: 'post',
    body: `      <article class="post grid">
        <header class="post-head">
          <ul class="post-meta">${meta}</ul>
          <h1>${escape(post.title)}</h1>
          ${post.description ? `<p class="post-dek">${escape(post.description)}</p>` : ''}
          ${other ? `<p class="post-translation"><a href="/blog/${other.slug}/" hreflang="${other.lang}" lang="${other.lang}">${words[other.lang].readIn} →</a></p>` : ''}
        </header>
        <div class="prose">
${post.html}
        </div>
      </article>

      <nav class="post-nav grid" aria-label="${w.allPosts}">
        ${nav(newer, w.newer, 'prev')}
        <a class="all" href="/blog/">${w.allPosts}</a>
        ${nav(older, w.older, 'next')}
      </nav>`,
  });
}

function indexPage(posts: Post[]) {
  const langs = [...new Set(posts.map((p) => p.lang))];
  const byYear = new Map<string, Post[]>();
  for (const p of posts) {
    const y = p.date.slice(0, 4);
    byYear.set(y, [...(byYear.get(y) ?? []), p]);
  }

  const filter =
    langs.length > 1
      ? `<div class="filter" role="group" aria-label="Language" hidden>
            <button type="button" data-lang="" aria-pressed="true">All</button>
            ${langs.map((l) => `<button type="button" data-lang="${l}" lang="${l}" aria-pressed="false">${langName[l]}</button>`).join('\n            ')}
          </div>`
      : '';

  const rows = [...byYear]
    .map(
      ([year, list]) => `          <section class="year" aria-labelledby="y${year}">
            <h2 id="y${year}">${year}</h2>
            <ol>
${list
  .map(
    (p) => `              <li class="entry" data-lang="${p.lang}" lang="${p.lang}">
                <time datetime="${p.date}">${formatDate(p.date, p.lang)}</time>
                <a href="/blog/${p.slug}/">
                  <span class="entry-title">${escape(p.title)}</span>
                  ${p.description ? `<span class="entry-dek">${escape(p.description)}</span>` : ''}
                </a>
                <span class="entry-meta">${p.draft ? `<span class="flag">${words[p.lang].draft}</span> ` : ''}${langs.length > 1 ? p.lang.toUpperCase() : ''}</span>
              </li>`,
  )
  .join('\n')}
            </ol>
          </section>`,
    )
    .join('\n');

  const description = 'Posts in English and Vietnamese.';
  return layout({
    lang: 'en',
    title: `Blog · ${author}`,
    description,
    url: `${site}/blog/`,
    type: 'website',
    current: 'index',
    body: `      <section class="blog-head grid">
        <h1>Blog</h1>
        <p class="blog-intro">${description}</p>
        ${filter}
      </section>

      <div class="list grid">
        <div class="list-body">
${rows || '          <p class="empty">No posts yet.</p>'}
        </div>
      </div>`,
  });
}

function feed(posts: Post[]) {
  const items = posts
    .slice(0, 30)
    .map(
      (p) => `    <item>
      <title>${escape(p.title)}</title>
      <link>${site}/blog/${p.slug}/</link>
      <guid isPermaLink="true">${site}/blog/${p.slug}/</guid>
      <pubDate>${new Date(`${p.date}T00:00:00Z`).toUTCString()}</pubDate>
      <dc:language>${p.lang}</dc:language>
      ${p.description ? `<description>${escape(p.description)}</description>` : ''}
      <content:encoded><![CDATA[${p.html.replaceAll(']]>', ']]]]><![CDATA[>')}]]></content:encoded>
    </item>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${author}: Blog</title>
    <link>${site}/blog/</link>
    <atom:link href="${site}/blog/feed.xml" rel="self" type="application/rss+xml" />
    <description>Posts in English and Vietnamese.</description>
${posts[0] ? `    <lastBuildDate>${new Date(`${posts[0].date}T00:00:00Z`).toUTCString()}</lastBuildDate>\n` : ''}${items}
  </channel>
</rss>
`;
}

// ---------- Writing ----------

/** Writes blog/ and returns the HTML pages, for Vite's list of inputs. */
export async function generateBlog({ drafts }: { drafts: boolean }) {
  const posts = await readPosts(drafts);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const pages = [path.join(outDir, 'index.html')];
  fs.writeFileSync(pages[0], indexPage(posts));
  for (const post of posts) {
    const file = path.join(outDir, post.slug, 'index.html');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, postPage(post, posts));
    pages.push(file);
  }
  const rss = feed(posts.filter((p) => !p.draft));
  fs.writeFileSync(path.join(outDir, 'feed.xml'), rss);
  return { pages, rss };
}

/** Rebuilds the blog when a post changes in `npm run dev`, and adds the feed to the build. */
export function blog(rss: () => string): Plugin {
  return {
    name: 'blog',
    configureServer(server) {
      server.watcher.add(postsDir);
      const regenerate = async (file: string) => {
        if (!file.startsWith(postsDir)) return;
        try {
          await generateBlog({ drafts: true });
          server.ws.send({ type: 'full-reload' });
        } catch (error) {
          server.config.logger.error(`[blog] ${(error as Error).message}`);
          server.ws.send({ type: 'error', err: { message: (error as Error).message, stack: '' } });
        }
      };
      server.watcher.on('add', regenerate);
      server.watcher.on('change', regenerate);
      server.watcher.on('unlink', regenerate);
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'blog/feed.xml', source: rss() });
    },
  };
}
