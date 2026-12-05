import staticData from "@/data/countries.json";
import { IS_STATIC } from "@/lib/site";
import CompareClient from "./CompareClient";

// The static GitHub Pages export pre-renders every pair the site links to (each country against
// the USA, both orders, plus the header's USA vs China). Other pairs are reached via ?a=&b= on
// a pre-rendered page (public/404.html redirects unknown /compare/a/b paths there). The Vercel
// build renders any pair on demand, as before.
export function generateStaticParams() {
  if (!IS_STATIC) return [];
  const pairs = new Set<string>(["usa/china"]);
  for (const c of staticData.countries) {
    if (c.slug === "usa") continue;
    pairs.add(`${c.slug}/usa`);
    pairs.add(`usa/${c.slug}`);
  }
  return Array.from(pairs).map((p) => { const [a, b] = p.split("/"); return { a, b }; });
}

export default function ComparePage({ params }: { params: { a: string; b: string } }) {
  return <CompareClient params={params} />;
}
