---
title: How posts work on this blog
date: 2026-12-17
lang: en
description: A draft that shows every kind of formatting a post can use. It is visible in npm run dev only.
tags: [meta]
translation: cach-viet-bai
draft: true
---

Every post is one Markdown file in `posts/`. Its file name becomes its address, so `posts/how-posts-work.md` is served at `/blog/how-posts-work/`. This one is a **draft**: it shows in `npm run dev` and never reaches the live site.

## Headings

Use `##` for sections and `###` below that. Each gets an anchor you can link to, like [this one](#headings).

### Lists

- Plain lists get a red marker.
- Nested lists work too:
  - one level down
1. Numbered lists
2. count in the margin

## Code

Inline code looks like `npm run dev`. Fenced blocks are highlighted at build time, in both themes:

```ts
export function readingTime(words: number): number {
  return Math.max(1, Math.round(words / 220));
}
```

```bash
git add posts/my-post.md
git commit -m "Post: my post"
git push
```

## Quotes, tables and rules

> A quote sits on a red rule and is set in italic.

| Command | What it does |
| --- | --- |
| `npm run dev` | Local server, drafts included |
| `npm run build` | The site as it goes live, without drafts |

---

## Pictures

Put images in `posts/images/` and link them as `![Alt text](./images/name.png "Optional caption")`. They are bundled with the site.
