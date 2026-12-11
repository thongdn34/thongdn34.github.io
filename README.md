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

To always show one design again, delete that script.

## Deploy

Pushing to `main` builds and publishes the site with GitHub Actions. The same workflow runs every Monday to refresh the data. GitHub pauses scheduled runs after 60 days without a commit; re-enable the workflow from the Actions tab if that happens.
