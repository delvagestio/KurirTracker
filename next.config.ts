import type { NextConfig } from "next";

const isStaticExport = process.env.NEXT_STATIC_EXPORT === "1";
const isStandalone = !isStaticExport && process.env.NEXT_STANDALONE === "1";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  poweredByHeader: false,
  ...(isStaticExport
    ? { output: "export" as const }
    : isStandalone
      ? { output: "standalone" as const }
      : {}),
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
