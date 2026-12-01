import type { NextConfig } from "next";

/**
 * Browser security headers (crossing 1 of the trust boundary diagram). They apply to every page and route.
 *
 * The Content-Security-Policy is a fixed list in production only (development needs eval for hot reload). It allows inline scripts and styles because the
 * pages are prerendered in part (Cache Components) and Next.js writes inline bootstrap scripts into them; a per-request nonce would make every page
 * dynamic. What it does stop: scripts, styles, fonts, images and requests from any other site, framing by another site, a changed <base>, a form posting
 * elsewhere, and plug-ins. Everything the app shows comes from its own address (place photos and pictures are served through our own routes).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const SECURITY_HEADERS = [
  // HTTPS only for two years; browsers ignore this over plain http, so local development is not affected.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  // A link out of the app (a hotel's website) gets the origin only, never the path, which on the client link holds its token.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(process.env.NODE_ENV === "production" ? [{ key: "Content-Security-Policy", value: CSP }] : []),
];

const nextConfig: NextConfig = {
  // The agent portal is internal: no framework banner header.
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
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
