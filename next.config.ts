import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_STANDALONE === "true" ? { output: "standalone" as const } : {}),
  serverExternalPackages: ["pg", "sharp", "pdf-lib"],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
