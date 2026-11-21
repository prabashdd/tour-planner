import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The agent portal is internal: no framework banner header.
  poweredByHeader: false,
  // Dynamic data (database, session) must sit inside <Suspense>; see docs/adr/0001.
  cacheComponents: true,
  partialPrefetching: true,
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
