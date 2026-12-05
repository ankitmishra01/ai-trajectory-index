/** @type {import('next').NextConfig} */
// STATIC_EXPORT=1 (scripts/build-pages.sh) builds the static GitHub Pages copy served under
// /ai-trajectory-index. Without it, the normal Vercel build is unchanged.
const isPages = process.env.STATIC_EXPORT === "1";
const basePath = isPages ? "/ai-trajectory-index" : "";

const nextConfig = isPages
  ? {
      output: "export",
      basePath,
      assetPrefix: `${basePath}/`,
      images: { unoptimized: true },
      env: { NEXT_PUBLIC_BASE_PATH: basePath, NEXT_PUBLIC_STATIC_EXPORT: "1" },
    }
  : {};

export default nextConfig;
