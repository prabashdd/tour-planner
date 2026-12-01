# ADR 0080: Browser security headers

Status: accepted and built (2026-12-01). The trust boundary diagram (a local review aid, not in git; crossing 1) found that the application set none.

## Decision

- **Set in `next.config.ts` (`headers()`), on every route**, so they cannot be forgotten on a new page:
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains` (HTTPS only; browsers ignore it over plain http, so local development is unaffected; no `preload`).
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Cross-Origin-Opener-Policy: same-origin`.
  - `Referrer-Policy: strict-origin-when-cross-origin`: a link out of the app (a hotel's website) gets the origin only. The client link's token is in its path and so is never sent.
  - `Permissions-Policy` switching off camera, microphone, geolocation, payment and USB.
- **A fixed Content-Security-Policy, in production builds only** (development needs `eval` for hot reload): `default-src 'self'`; scripts and styles from `'self'` and inline; images `self data: blob:`; fonts `self data:`; `connect-src 'self'`; no frames; `frame-ancestors 'none'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`. It matches how the app is built: the font is bundled (`@fontsource`), place photos and uploaded pictures are served through our own routes, QR codes are inline SVG, and the weather, Google, OpenAI and Resend calls are made by the server.

## Trade-offs

- **The CSP allows inline scripts and styles** (`'unsafe-inline'`). Next.js writes inline bootstrap scripts into partly prerendered pages (Cache Components, ADR 0001) and the layout has one inline theme script; the nonce approach in the Next.js guide makes every page dynamic and gives up the prerendered shell. So the policy blocks other sites' scripts, framing, a changed `<base>`, forms posting elsewhere and plug-ins, but not an injected inline script. React escapes what it renders, which is the first defence against that.
- **Anything new from another site must be added to the policy.** A map, an embedded video, an analytics script or an image from a CDN is blocked until `next.config.ts` says so; the browser console names the blocked address.
- **Verified** on a production build: the headers on the sign-in page, a route handler and the client link route; the sign-in and forgot-password pages load with their font, theme script and logo and no violation; a script from another site and a frame were blocked and reported. **Not verified:** the signed-in pages in the browser (no login was used); they load nothing from other sites by the code.
