# CausalTwin — application code

The project overview, results, architecture and deployment notes are in the [main README](../README.md).

```bash
npm install
npm run dev
```

Open http://localhost:3000.

```bash
npx vitest run
```

```bash
npx eslint . && npx tsc --noEmit
```

```bash
npm run build
```

| Folder | What lives there |
|---|---|
| `src/engine/` | The causal engine: discovery, experiments, model, attribution, fixes, built-in systems. Pure TypeScript with no browser or React dependencies, so it runs in a worker, on the server at build time, and in tests. |
| `src/workers/` | The Web Worker that runs the engine off the main thread. |
| `src/lib/engine/` | The typed request protocol and the promise-based worker client. |
| `src/lib/copilot/` | The AI copilot: shared request spec, browser loop, server-side schema and rate limit. |
| `src/app/` | Pages, the `/api/copilot` route, and SEO files (robots, sitemap, manifest, icons, social card). |
| `src/components/` | UI: the workspace (`twin/`), the causal graph, the timeline chart, shared primitives. |

Secrets: `.env*` files are git-ignored. The only secret is `ANTHROPIC_API_KEY`, read on the server only.
