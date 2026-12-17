# thongdn34.github.io

My portfolio: <https://thongdn34.github.io/>

Five designs of the same content. Each visit to the front page picks one at random, never the same one twice running. A reload picks again.

| Design | Link | What its Three.js scene shows |
| --- | --- | --- |
| Garden | [/?design=garden](https://thongdn34.github.io/?design=garden) | A plant: repositories are leaves, merged pull requests flowers, open ones buds |
| Swiss | [/swiss/](https://thongdn34.github.io/swiss/) | Repository history plotted over time |
| Sandbox | [/sandbox/](https://thongdn34.github.io/sandbox/) | Repositories placed by code you can change |
| Bento | [/bento/](https://thongdn34.github.io/bento/) | A year of contributions, one bar per day |
| Spatial | [/spatial/](https://thongdn34.github.io/spatial/) | Repositories as solids you can pick up |

## Blog

<https://thongdn34.github.io/blog/>, in the Swiss design's type and colours. Every design's menu links to it.

To write a post, add a Markdown file to `posts/`. Its file name becomes its address: `posts/my-first-post.md` is served at `/blog/my-first-post/`.

```markdown
---
title: My first post
date: 2026-12-17
lang: en                 # en or vi
description: One or two sentences for the list, search results and link previews.
tags: [react, nextjs]    # optional
translation: bai-dau-tien  # optional: the same post in the other language
draft: true              # optional: shows in `npm run dev` only
---

The post, in Markdown.
```

- Run `npm run dev` and open <http://localhost:5173/blog/>. The page reloads each time you save a post.
- Pictures go in `posts/images/`, linked as `![Alt text](./images/name.png "Optional caption")`.
- Code blocks with a language (` ```ts `) are highlighted at build time.
- Remove `draft: true` and push to `main` to publish. The feed is at `/blog/feed.xml`.
- `posts/how-posts-work.md` and `posts/cach-viet-bai.md` are drafts that show every kind of formatting.

The pages are written into `blog/` by `scripts/blog.ts` when Vite starts, so `blog/` is not committed. Styles and the theme switch are in `src/blog/`.

## Run it

```bash
npm install
npm run dev     # local server
npm run data    # refresh src/data/github.json from public GitHub data
npm run build   # type-check and build into dist/
```

## Edit it

| To change | Edit |
| --- | --- |
| Intro, projects, stack, contact | `src/content.ts` **and** `index.html` (Garden has its words in HTML) |
| One design | `<name>/index.html` and `src/<name>/` (Garden: `index.html`, `src/main.ts`, `src/plant.ts`, `src/style.css`) |
| Which designs are in the draw | the list in the script at the top of `index.html` |
| Which data is collected | `scripts/fetch-data.mjs` |
| The blog's pages, feed and words | `scripts/blog.ts`, `src/blog/` |

To always show one design again, delete that script.

## Deploy

Pushing to `main` builds and publishes the site with GitHub Actions. The same workflow runs every Monday to refresh the data. GitHub pauses scheduled runs after 60 days without a commit; re-enable the workflow from the Actions tab if that happens.
