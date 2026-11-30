# stanwood.dev

## Architecture
- Astro + Vercel + React + Tailwind v4
- Shared layout: `src/layouts/BaseLayout.astro`
- Shared sports engine: `src/lib/sportsCore.ts` + `src/styles/sports.css`
- ESPN API integration for MLB GameRank
- Mix of apps, games, and tools across pages
- Retro zine homepage: cream bg, pixel borders, Space Mono / Cabin / Permanent Marker fonts
- Private LinkedIn tracker: `/li`, gated by `LI_PASSWORD`, with state in
  `LINKEDIN_TRACKER_DATABASE_URL`. Never commit contact exports or normalized
  person rows here; source and ingestion stay in the private `stoa.works` repo.

- `/workouts` (noindex, out of the sitemap): Bay Club Courtside + The Club at Los Gatos classes
  today first, weekdays 10 AM–1 PM and 3–5:30 PM, weekends 8 AM–noon, with shared childcare
  hours. A sticky week strip, a timetable per day by window and start time, and a club chip
  on every class (solid Courtside, outlined Club LG). Rendered per request from the clubs' own live sources
  (`src/lib/workouts/`) and CDN-cached 5 minutes; no cron, no stored data. `?at=16:40`
  previews today's live states.

- Private ScatosSwip house browsing: `/lg`, signed household profiles with
  `SCATOS_PASSWORD`, state in `SCATOS_DATABASE_URL` (`scatosswip` schema).
  School-first data collection and native Mini setup: `scripts/scatosswip/README.md`.
  No public tile, ExploreMore footer, analytics, or sitemap entry for this app.

## Rules
- NBA Now links to https://nbanow.app (external) — leave NBA Now page alone
- nbanow.app sync instructions: `~/.claude/projects/-Users-stephenstanwood-My-Drive-stanwood-dev--claude-worktrees-jovial-solomon/memory/nbanow-sync.md`
- Project pages get the "more from stanwood.dev" footer band via `src/components/ExploreMore.astro` (rendered by BaseLayout). New project pages: add entries to its TILES + RELATED maps.

## Scheduled jobs (run on Mac Mini)
- `dev.stanwood.scatosswip-refresh` (launchd, 4:45 AM Pacific) — official LGHS boundary first, then live listing collection and atomic publication to private Postgres. Installed at `~/.local/share/scatosswip`; verify `~/.local/state/scatosswip/latest-run.json`. No daily git commits.
- `dev.stanwood.big-inning-sync` (launchd, 11:15 AM Pacific) — checks the MLB Big Inning schedule via Puppeteer; publishes valid changes from an isolated worktree. Verified seasonal absence preserves the saved schedule. Canonical source, tests and installation: `scripts/big-inning-sync/README.md`; runtime: `~/scripts/big-inning-sync` on Mini. Receipt: `~/.local/state/big-inning-sync/latest-run.json`.

## Driverless page maintenance
- Driverless maintenance: the current page renders `src/data/driverless/guide.ts` through `src/components/driverless/DriverlessDashboard.tsx`. Maintain its concise, sourced and dated Waymo availability/safety snapshot, including comparison limits. The old `src/data/driverless/data.ts` is no longer rendered; do not restore retired dashboard panels. Any refresh should open a sourced PR for review (no auto-merge).
