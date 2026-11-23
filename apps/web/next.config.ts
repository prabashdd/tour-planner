import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The agent portal is internal: no framework banner header.
  poweredByHeader: false,
  // Dynamic data (database, session) must sit inside <Suspense>; see docs/adr/0001.
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // An uploaded picture (up to 4 MB, ADR 0024) is sent through a server action; the default limit is 1 MB.
    serverActions: { bodySizeLimit: "5mb" },
    // Nearly every signed-in page depends on the session, so "instant navigation" validation (a dev-only warning
    // for every page) is switched to opt-in. Pages still stream behind <Suspense> and loading.tsx; the production
    // build still fails if dynamic data is read outside a boundary.
    instantInsights: { validationLevel: "manual-warning" },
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
