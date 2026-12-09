# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Start dev server at localhost:3000
npm run build      # Production build (runs type check + ESLint)
npm run lint       # ESLint only
```

## Architecture

**Data layer:**
- `/data/countries.json`: 186 countries, static baseline scores (5 dimensions × 0–20, trajectory, evidence)
- `/data/ai-policies.json`: policy metadata keyed by slug: `has_national_ai_strategy`, `strategy_year`, `has_ai_regulation`, `oecd_member`

**Live scoring pipeline (Phase 2):**
- `lib/worldbank.ts`: fetches 17 World Bank indicators in parallel (`mrnev=2`, every page read, 200-with-error treated as failure), 24h Next.js cache; `fetchWorldBank()` also returns per-indicator status
- `lib/imf.ts`: fetches government expenditure (`G_X_G01_GDP_PT`, Fiscal Monitor) and gross debt (`GGXWDG_NGDP`, WEO) from IMF DataMapper, actual years only (projections ignored)
- `lib/oecd.ts`: fetches R&D (`.A.G.PT_B1GQ._Z._Z`) and researchers per 1 000 employment (`.A.T_RS.10P3EMP._Z._Z`) from OECD MSTI SDMX (JSON 2.0 `structures`)
- `lib/anthropic-index.ts`: reads `data/anthropic-usage.json`, built offline by `scripts/build-anthropic-usage.mjs` (Anthropic Usage Index per working-age person for the latest month, percentile rank; older weekly releases used conversations per million). The raw file is ~100 MB, too large for a serverless request
- `lib/slugToIso.ts`: maps all 186 slugs to ISO2 codes for World Bank API
- `lib/slugToIso3.ts`: maps all 186 slugs to ISO3 codes for IMF, OECD, and Anthropic data
- `lib/scoring.ts`: `calculateScores()` combines live, maintained, and static inputs; missing values fall back proportionally to the static baseline
- `lib/methodology.ts`: shared descriptive registry for component labels, official source links, point budgets, threshold copy, and the methodology CSV; it does not calculate scores
- `lib/provenance.ts`: builds complete static provenance and calculates source-availability coverage
- `lib/liveScores.ts` (`computeScoresResponse()`, also used by country page metadata) and `app/api/scores/route.ts`: combines World Bank, IMF, OECD, Anthropic, policy, and external-index inputs; each network source fails independently through `Promise.allSettled`; `revalidate: 86400`

**Nightly snapshots and history:**
- `scripts/build-scores.ts` (run by `.github/workflows/nightly-scores.yml`, 03:07 UTC + manual dispatch, `npx tsx scripts/build-scores.ts`) recomputes every score and writes `data/scores-live.json` (full `/api/scores` payload + `generated_at`, `index_version`, `snapshot_date`, `by_iso3`; only replaced when live World Bank data arrived), `data/history/YYYY-MM-DD.json` (compact ISO3-keyed snapshot incl. source failures; immutable, citable), and `data/history/series.json` (aligned history). Builders live in `lib/snapshot.ts`; history and movers in `lib/history.ts`.
- `lib/scoresSource.ts` `getScoresResponse()` serves `data/scores-live.json` while it is < 36h old (header `x-scores-source: snapshot`), otherwise computes live; used by `/api/scores` and country page metadata.
- `/api/history/[iso3]` (points, history start, snapshot permalink) feeds `components/ScoreHistory.tsx` on country pages; `/api/movers?days=30` feeds `components/RecentMovers.tsx` on the homepage. Both show an honest note while history is short. Citations include index version, snapshot date and the snapshot permalink.

**Score formula summary (v3: post-audit):**
- Infrastructure: fixed broadband (6) + internet users (3) + mobile (3) + electricity (3) + static quality (5)
- Talent: tertiary enrollment (6) + labor productivity GDP/worker PPP (6) + static talent proxy (8); OECD researchers can replace 2 static points and WIPO GII can replace 1
  - Note: R&D spend removed from Talent (was double-counted with Investment)
- Governance: Rule of Law WGI (5) + Govt Effectiveness WGI (4) + Regulatory Quality WGI (3) + AI strategy (3+2 recency) + AI regulation (1) + static (2), with Oxford Insights replacing the static component when available
  - WGI estimates normalised: `((estimate + 2.5) / 5.0) × maxPts`
- Investment: R&D spend (6) + FDI net inflows % GDP (5) + static VC proxy (9); OECD R&D takes precedence over World Bank R&D, and IMF expenditure can replace 3 static points
  - Note: GDP per capita removed from Investment (was double-counted with Econ Readiness)
- Economic Readiness: GDP per capita PPP (6) + private credit % GDP (3) + trade openness (3) + services share (3) + static (5); IMF debt above 100% of GDP reduces the static allocation by 1 point
  - Note: electricity/internet/mobile removed (was triple-counted with Infrastructure)
  - Uses PPP-adjusted GDP (NY.GDP.PCAP.PP.KD) not nominal USD
- Trajectory (-10→+10): GDP growth (20%) + R&D trend (15%) + labor productivity trend (15%) + high-tech exports trend (20%) + broadband growth (10%) + AI strategy (10%) + static (10%), plus an Anthropic usage-intensity modifier of ±0.5 before rounding and clamping
- projected_score_2028 = clamp(total + trajectory × 1.5, 0, 100)

**WB indicators fetched (17 total, all parallel, 24h cache):**
`IT.NET.USER.ZS`, `IT.CEL.SETS.P2`, `IT.NET.BBND.P2`, `SE.TER.ENRR`, `SL.GDP.PCAP.EM.KD`, `GB.XPD.RSDV.GD.ZS`, `EG.ELC.ACCS.ZS`, `GOV_WGI_GE.EST`, `GOV_WGI_RL.EST`, `GOV_WGI_RQ.EST`, `BX.KLT.DINV.WD.GD.ZS`, `NY.GDP.PCAP.PP.KD`, `NY.GDP.PCAP.CD`, `FS.AST.PRVT.GD.ZS`, `NE.TRD.GNFS.ZS`, `NV.SRV.TOTL.ZS`, `TX.VAL.TECH.MF.ZS`

**Routing:**
- `/`: filterable grid, renders all static baseline rankings immediately, then refreshes `/api/scores` without clearing interaction state
- `/adoption`: separate curated adoption lens; it does not change the Readiness score
- `/compare/[a]/[b]`: shareable comparison route, expandable to four countries in the client
- `/country/[slug]`: detail page, same pattern (static → live upgrade)
- `/api/scores`: GET, returns `{ countries, last_updated, using_live_data, sources, coverage }`; `sources.*` is true only if that source contributed data to some country, and `coverage.live_indicator_share` drives the header status
- `/api/methodology.csv`: GET, deterministic UTF-8 methodology dictionary generated from `lib/methodology.ts`
- `/api/narrative/[country]`: GET, returns `{ sections: {heading, body}[], source: "ai" | "template", generatedAt }` (see Narrative below)

**Narrative (per-country written brief):**
- `lib/narrativeTemplate.ts`: `buildFactPack()` assembles one shared fact pack per country (scores + evidence bullets, rank, trajectory, policy metadata, live World Bank `raw_indicators` when present). `generateStructuredNarrative()` deterministically stitches that fact pack into 5 headed sections (Standing & Trajectory / Infrastructure & Talent / Governance & Policy / Investment & Capital / Economic Readiness & Outlook), citing real numbers: no network call, no cost, always succeeds. `summarizeFactPack()` renders the same facts as a compact bullet list for the AI prompt.
- `lib/openrouter.ts`: `generateStructuredNarrative()` (AI version) sends `summarizeFactPack()`'s output to a chain of free OpenRouter models and asks for the same 5 `### `-headed sections, parsed back into `{heading, body}[]`. Model IDs go stale: free-tier availability changes; re-check `https://openrouter.ai/api/v1/models` (no key needed) if the chain starts 404ing.
- `app/api/narrative/[country]/route.ts`: tries the AI path first (if `OPENROUTER_API_KEY` is set); on any failure (all models down, or output doesn't parse into exactly 5 sections) it silently falls back to the deterministic template. Response is tagged `source: "ai" | "template"` so the UI can label it. 7-day in-memory cache either way.
- `components/CountryPageClient.tsx` renders the 5 sections as alternating text/`DimensionBar` rows (`.brief-section-row` in `globals.css`), regardless of which source produced them.

**Components:**
- `CountrySidebar`: persistent left country switcher on `/country/[slug]` (search + region-grouped list of all 186, auto-scrolls to the active country). Desktop: sticky column. Mobile: slide-in drawer opened via the header's ☰ button. `app/country/[slug]/page.tsx` renders `<CountryPageClient key={slug} .../>`: the `key` forces a full remount on navigation so switching countries via the sidebar (or any same-route Link) can't leak stale narrative/tab/UI state from the previous country.
- `CountryCard`: card with mini dimension bars, trajectory badge, accelerator/risk
- `CoverageBadge`: source-availability label, live count, observation-year range, and fallback allocation
- `PillarProvenance`: accessible disclosure table for each pillar's inputs and point contributions
- `ScoreGauge`: SVG semicircle gauge (arc from -210° to 30°, 240° sweep)
- `DimensionBar`: labelled progress bar, each dimension has a distinct colour
- `TrajectoryArrow`: pill badge mapping trajectory_label to ↑↑/↑/→/↓/↓↓ with colour
- `FilterBar`: search input, region pills, sort dropdown

**Types:** `lib/types.ts`: `Country`, `ScoredCountry` (including required `coverage` and `provenance`), `ScoreComponentProvenance`, `CountryCoverage`, `ScoresResponse`, `NarrativeSection`. Coverage measures source availability, not statistical confidence.

**Styling:** One editorial research system is used across every route:
- Warm ivory background `#FBF9F4`, paper surfaces, ink text, Fraunces display type, Inter Tight body, and signal-red actions (`--ed-*` and shared scale tokens in `globals.css`).
- Legacy `--dt-*`, `--bg`, `--surface`, and text variables remain as compatibility aliases, but resolve to the same light editorial palette. Do not create a separate dark page shell.
- Analytical charts may use a contained deep-ink plotting surface only when it improves data contrast. Navigation, cards, controls, spacing, radii, feedback, and page shells stay editorial.
- The five pillar colours (`--pillar-infra`, `--pillar-talent`, `--pillar-gov`, `--pillar-invest`, `--pillar-econ`) are canonical across charts, bars, tables and legends.
- Shared spacing, radius, elevation and content-width tokens live in `globals.css` and `tailwind.config.ts`; avoid one-off values when a token exists.

## Adding a country

Add to `/data/countries.json` and `/data/ai-policies.json`, and add the slug→ISO2 mapping in `lib/slugToIso.ts`. Slug must be lowercase with hyphens. `comparable_countries` must reference valid slugs.

## Deployment

Public copy (while the Vercel hobby team is paused, to 2026-12-29): static GitHub Pages export at https://ankitmishra01.github.io/ai-trajectory-index/ built by `scripts/build-pages.sh` (`STATIC_EXPORT=1`, basePath `/ai-trajectory-index`, `app/api` set aside, read-only API responses written by `scripts/build-static-api.ts`) and published to `gh-pages` by `scripts/deploy-pages.sh` / `.github/workflows/pages.yml`. Use `withBase()` from `lib/site.ts` for plain `fetch`/`<a href>`/`window.location` paths, `SITE_URL` for absolute links, and `IS_STATIC` to hide server-only features.

Also deployed to Vercel. `OPENROUTER_API_KEY` is optional: without it, `/api/narrative` serves the deterministic template directly (`source: "template"`); with it, AI-drafted briefs are tried first and fall back to the template automatically. `NEXT_PUBLIC_SITE_URL` should be set to `https://ai-trajectory-index.vercel.app` (the custom domain referenced in older docs, `ai-index.ankitmishra.ca`, is not configured: don't reintroduce it without setting up DNS first).
