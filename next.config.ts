import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here is per-user (session cookie), so we use plain dynamic
  // rendering instead of Cache Components.
  cacheComponents: false,
  // PGlite (local dev database) loads its own WebAssembly files at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  // Groups were renamed to Team Rivalry; keep old links working.
  async redirects() {
    return [
      { source: "/groups", destination: "/rivalry", permanent: true },
      { source: "/groups/:path*", destination: "/rivalry/:path*", permanent: true },
    ];
  },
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
