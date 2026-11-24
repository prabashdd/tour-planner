# ADR 0039: A welcome screen before sign-in

Status: accepted and built (2026-11-24). The product owner chose to have all four sketched designs, with a setting to change between them.

## Decision

- Four welcome screens, from the sketches, using the owner's photo of the Nine Arches Bridge (`public/brand/splash-bridge.webp`) and the Serene logo: **Full bleed**, **The arch**, **Postcard** and **The journey**. Each adapts to a phone (the arch and the postcard stack; the journey keeps its track).
- A Setting, **Welcome screen before sign-in** (Settings > System, `system.splash_design`): the four designs, or **None**. The starting value is Full bleed. Head Office previews any design without changing the setting by opening `/login?splash=ARCH` (or `FULL_BLEED`, `POSTCARD`, `JOURNEY`).
- It shows on the **sign-in page** for a visitor who is not signed in, **once per browser session** (a session cookie `splash_seen`, set when it shows, gone when the browser closes). It fades away by itself after about 3 seconds, by CSS alone, so it also goes where scripts do not run; **Skip**, a click or any key ends it at once. A signed-in user never sees it (the sign-in page redirects). With "reduce motion" set, nothing animates and it simply disappears after the same time.
- The photo is served through the framework's image optimizer, sized to the screen. The serif headline font (Cormorant Garamond, the weights 500 and 500 italic) is added from `@fontsource`, self-hosted like the app's own font.
- The screens keep their own palette (a night forest, the brand red, cream) and do not follow the light and dark theme: the photo and the postcard are what the eye is on. Text sits on a dark scrim, the red panel or cream with dark ink.

## Trade-offs

- A new first-party session cookie, with no personal data, only to avoid showing the splash twice in a session. Blocking cookies only means the splash shows on each visit to the sign-in page.
- The screens delay the sign-in form by up to 3 seconds for a first-time visitor; **Skip** and **None** are the escapes.
- Some copy on the screens ("Every journey begins with a good plan", "Greetings from Sri Lanka" and so on) is a first draft for the owner to change in `components/splash/splash.tsx`.
- Only the sign-in page shows it: the registration and password pages do not.
