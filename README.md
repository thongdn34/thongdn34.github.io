# thongdn34.github.io

My portfolio: <https://thongdn34.github.io/>

A dark, dashboard-style page whose centrepiece is a Three.js plant grown from my public GitHub data. Each repository is a leaf, merged pull requests are flowers and open ones are buds.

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
| Intro, projects, stack, contact | `index.html` |
| Colours and layout | `src/style.css` |
| The 3D plant | `src/plant.ts` |
| Which data is collected | `scripts/fetch-data.mjs` |

## Deploy

Pushing to `main` builds and publishes the site with GitHub Actions. The same workflow runs every Monday to refresh the data. GitHub pauses scheduled runs after 60 days without a commit; re-enable the workflow from the Actions tab if that happens.
