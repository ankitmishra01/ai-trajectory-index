// Deployment-aware URLs. The Vercel build serves from the domain root; the GitHub Pages build
// (scripts/build-pages.sh) sets NEXT_PUBLIC_STATIC_EXPORT=1, a base path and its own site URL.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://ai-trajectory-index.vercel.app").replace(/\/$/, "");
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
// True in the static GitHub Pages export: no server routes (chat, news, AI signal) are available.
export const IS_STATIC = process.env.NEXT_PUBLIC_STATIC_EXPORT === "1";
// Prefix for plain fetch()/<a href>/window.location paths (next/link and the router add basePath themselves).
export const withBase = (path: string) => `${BASE_PATH}${path}`;
