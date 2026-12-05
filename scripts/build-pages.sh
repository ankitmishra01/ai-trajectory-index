#!/usr/bin/env bash
# Builds the static GitHub Pages copy into ./out, served at
#   https://ankitmishra01.github.io/ai-trajectory-index/
# Read-only API responses (scores, movers, history, template briefs, methodology CSV) are written
# as static files; server-only routes (chat, news, news signal, news cron) are left out, and the UI
# hides those panels in this build. The Vercel build (npm run build) is unaffected.
# Deploy: scripts/build-pages.sh && scripts/deploy-pages.sh
set -euo pipefail
cd "$(dirname "$0")/.."

BASE=/ai-trajectory-index
STASH=.pages-stash

restore() {
  if [ -d "$STASH/api" ]; then rm -rf app/api; mv "$STASH/api" app/api; fi
  if [ -f "$STASH/build-static-api.ts" ]; then mv "$STASH/build-static-api.ts" scripts/; fi
  rm -rf public/api "$STASH"
}
trap restore EXIT

rm -rf out public/api "$STASH"
NEXT_PUBLIC_SITE_URL="https://ankitmishra01.github.io$BASE" npx tsx scripts/build-static-api.ts public

# output: "export" cannot build request-time route handlers, so set them aside for this build
# (with the generator, which imports them and would fail the build's type check without them).
mkdir -p "$STASH" && mv app/api "$STASH/api" && mv scripts/build-static-api.ts "$STASH/"

STATIC_EXPORT=1 \
NEXT_PUBLIC_STATIC_EXPORT=1 \
NEXT_PUBLIC_BASE_PATH="$BASE" \
NEXT_PUBLIC_SITE_URL="https://ankitmishra01.github.io$BASE" \
  npx next build

touch out/.nojekyll   # GitHub Pages must serve the _next/ directory as-is.

# Only the linked pairs are pre-rendered, so send other /compare/a/b links to a pre-rendered
# compare page with ?a=&b=, which the page reads on load.
perl -0pi -e 's#<head>#<head><script>(function(){var m=location.pathname.match(/^\\/ai-trajectory-index\\/compare\\/([a-z0-9-]+)\\/([a-z0-9-]+)\\/?\$/);if(m)location.replace("/ai-trajectory-index/compare/usa/china?a="+m[1]+"&b="+m[2]);})();</script>#' out/404.html

echo "Static site ready in ./out ($(find out -type f | wc -l | tr -d ' ') files, $(du -sh out | cut -f1))"
