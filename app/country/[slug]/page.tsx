import { Metadata } from "next";
import { notFound } from "next/navigation";
import staticData from "@/data/countries.json";
import CountryPageClient from "@/components/CountryPageClient";
import type { ScoredCountry } from "@/lib/types";
import { asFallbackScoredCountry } from "@/lib/provenance";
import { getScoresResponse } from "@/lib/scoresSource";

import { SITE_URL, IS_STATIC } from "@/lib/site";

function scoreBandLabel(score: number): string {
  if (score >= 80) return "Leading";
  if (score >= 60) return "Advanced";
  if (score >= 40) return "Developing";
  return "Nascent";
}

// Static GitHub Pages export: pre-render every economy. The Vercel build renders on demand, as before.
export function generateStaticParams() {
  return IS_STATIC ? staticData.countries.map((c) => ({ slug: c.slug })) : [];
}

export async function generateMetadata(
  { params }: { params: { slug: string } }
): Promise<Metadata> {
  const staticCountry = staticData.countries.find((c) => c.slug === params.slug);
  if (!staticCountry) {
    return { title: "Country Not Found — AI Trajectory Index" };
  }

  // Use the same live scores the page body shows; fall back to the static baseline if sources fail.
  let pool: { slug: string; total_score: number }[] = staticData.countries;
  let country: { name: string; total_score: number; projected_score_2028: number; trajectory_label: string } = staticCountry;
  try {
    const { data: live } = await getScoresResponse();
    const match = live.countries.find((c) => c.slug === params.slug);
    if (match) { country = match; pool = live.countries; }
  } catch {
    /* keep static baseline */
  }

  const tier    = scoreBandLabel(country.total_score);
  const delta   = country.projected_score_2028 - country.total_score;
  const deltaStr = delta > 0 ? `+${delta}` : String(delta);

  const ranked  = [...pool].sort((a, b) => b.total_score - a.total_score);
  const rank    = ranked.findIndex((c) => c.slug === params.slug) + 1;

  const title       = `${country.name} — AI Trajectory Index | ${country.total_score}/100 (#${rank} Global)`;
  const description = `${tier} · ${country.trajectory_label} trajectory · Projected ${country.projected_score_2028}/100 by 2028 (${deltaStr} pts). See how 186 economies rank on AI readiness across Infrastructure, Talent, Governance, Investment and Economic Readiness.`;
  const url         = `${SITE_URL}/country/${params.slug}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url,
      siteName: "AI Trajectory Index",
      type: "article",
      images: [
        {
          url: `${SITE_URL}/og-default.png`,
          width: 1200,
          height: 630,
          alt: `${country.name} AI Trajectory Index`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${SITE_URL}/og-default.png`],
    },
    alternates: {
      canonical: url,
    },
  };
}

export default async function CountryPage({ params }: { params: { slug: string } }) {
  const staticCountry = staticData.countries.find((c) => c.slug === params.slug);
  if (!staticCountry) notFound();

  const initialCountry: ScoredCountry = asFallbackScoredCountry(staticCountry);

  // Live score and rank for structured data (same numbers as the title); static baseline on failure.
  let pool: { slug: string; total_score: number }[] = staticData.countries;
  let liveScore = staticCountry.total_score;
  try {
    const { data: live } = await getScoresResponse();
    const match = live.countries.find((c) => c.slug === params.slug);
    if (match) { liveScore = match.total_score; pool = live.countries; }
  } catch {
    /* keep static baseline */
  }
  const ranked = [...pool].sort((a, b) => b.total_score - a.total_score);
  const rank   = ranked.findIndex((c) => c.slug === params.slug) + 1;
  const url    = `${SITE_URL}/country/${params.slug}`;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: `${staticCountry.name} — AI Readiness Score`,
    description: `AI Readiness Score: ${liveScore}/100. Ranked #${rank} globally across 186 economies.`,
    url,
    creator: { "@type": "Person", name: "Ankit Mishra", url: "https://ankitmishra.ca" },
    keywords: ["artificial intelligence", "AI readiness", staticCountry.name, staticCountry.region],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      {/* key={params.slug} forces a full remount on navigation between country
          pages (e.g. clicking another country in the sidebar or "Most Similar
          Countries") so every piece of client state — narrative, active tab,
          expanded pillar — resets for the new country instead of carrying
          over stale state from the previous one. */}
      <CountryPageClient key={params.slug} slug={params.slug} initialCountry={initialCountry} />
    </>
  );
}
