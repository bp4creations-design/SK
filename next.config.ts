import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here is per-user (session cookie), so we use plain dynamic
  // rendering instead of Cache Components.
  cacheComponents: false,
  experimental: {
    serverActions: {
      // Win posts can include a screenshot.
      bodySizeLimit: "6mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
