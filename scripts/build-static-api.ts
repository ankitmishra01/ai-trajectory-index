// Writes the read-only API responses the client fetches as static files, for the GitHub Pages
// export (scripts/build-pages.sh). Same functions and route handlers as the server routes:
//   api/scores, api/movers (30 days), api/history/<ISO3>, api/narrative/<slug> (deterministic
//   template brief; no AI key is used), api/methodology.csv
// Run: npx tsx scripts/build-static-api.ts <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import staticData from "@/data/countries.json";
import policyData from "@/data/ai-policies.json";
import { getScoresResponse } from "@/lib/scoresSource";
import { buildFactPack, generateStructuredNarrative } from "@/lib/narrativeTemplate";
import { asFallbackScoredCountry } from "@/lib/provenance";
import { SLUG_TO_ISO3 } from "@/lib/slugToIso3";
import type { PolicyData } from "@/lib/scoring";
import { GET as historyGET } from "@/app/api/history/[iso3]/route";
import { GET as moversGET } from "@/app/api/movers/route";
import { GET as methodologyGET } from "@/app/api/methodology.csv/route";

const out = process.argv[2];
if (!out) throw new Error("usage: build-static-api.ts <outDir>");

const write = (rel: string, body: string) => {
  const path = join(out, rel);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, body);
};

async function main() {
  const { data, served } = await getScoresResponse();
  // Provenance links in the nightly snapshot point at the Vercel methodology page; point them at
  // this deployment's copy instead (link host only, no values change).
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  const scoresJson = JSON.stringify(data);
  write("api/scores", siteUrl ? scoresJson.split("https://ai-trajectory-index.vercel.app").join(siteUrl) : scoresJson);
  console.log(`scores: ${data.countries.length} economies (${served}, last_updated ${data.last_updated})`);

  write("api/movers", await moversGET(new Request("http://local/api/movers?days=30")).text());

  let histories = 0;
  for (const iso3 of Array.from(new Set(Object.values(SLUG_TO_ISO3)))) {
    if (!/^[A-Z]{3}$/.test(iso3)) continue;
    write(`api/history/${iso3}`, await historyGET(new Request(`http://local/api/history/${iso3}`), { params: { iso3 } }).text());
    histories++;
  }
  console.log(`history: ${histories} files`);

  const generatedAt = new Date().toISOString();
  const policies = policyData as Record<string, PolicyData>;
  for (const sc of staticData.countries) {
    const country = data.countries.find((c) => c.slug === sc.slug) ?? asFallbackScoredCountry(sc);
    const policy = policies[sc.slug] ?? { has_national_ai_strategy: false, strategy_year: null, has_ai_regulation: false, oecd_member: false };
    const sections = generateStructuredNarrative(buildFactPack(country, data.countries, policy));
    write(`api/narrative/${sc.slug}`, JSON.stringify({ sections, source: "template", generatedAt, cached: true }));
  }
  console.log(`narrative: ${staticData.countries.length} template briefs`);

  write("api/methodology.csv", await (await methodologyGET()).text());
}

main().catch((err) => { console.error(err); process.exit(1); });
