# ADR 0039: A welcome screen before sign-in

Status: accepted and built (2026-11-24). The product owner chose to have all four sketched designs, with a setting to change between them.

## Decision

- Four welcome screens, from the sketches, using the owner's photo of the Nine Arches Bridge (`public/brand/splash-bridge.webp`) and the Serene logo: **Full bleed**, **The arch**, **Postcard** and **The journey**. Each adapts to a phone (the arch and the postcard stack; the journey keeps its track).
- A Setting, **Welcome screen before sign-in** (Settings > System, `system.splash_design`): the four designs, or **None**. The starting value is Full bleed. Head Office previews any design without changing the setting by opening `/login?splash=ARCH` (or `FULL_BLEED`, `POSTCARD`, `JOURNEY`).
- It shows on the **sign-in page** for a visitor who is not signed in (a signed-in user is redirected away from it). A second Setting, **How often to show the welcome screen** (`system.splash_frequency`), chooses **every visit to the sign-in page** (the starting value, the product owner's choice) or **once per browser session** (a session cookie `splash_seen`, gone when the browser closes). It is never shown straight after signing out, a password reset or a registration, so the message on those screens can be read. It fades away by itself after about 3 seconds, by CSS alone, so it also goes where scripts do not run; **Skip**, a click or any key ends it at once. With "reduce motion" set, nothing animates and it simply disappears after the same time.
- The photo is served through the framework's image optimizer, sized to the screen. The serif headline font (Cormorant Garamond, the weights 500 and 500 italic) is added from `@fontsource`, self-hosted like the app's own font.
- The screens keep their own palette (a night forest, the brand red, cream) and do not follow the light and dark theme: the photo and the postcard are what the eye is on. Text sits on a dark scrim, the red panel or cream with dark ink.

## Trade-offs

- On every visit, each sign-in costs up to 3 seconds before the form can be used (Skip ends it); "once per browser session" uses a first-party session cookie with no personal data. Blocking cookies only means the splash shows on each visit.
- The screens delay the sign-in form by up to 3 seconds for a first-time visitor; **Skip** and **None** are the escapes.
- Some copy on the screens ("Every journey begins with a good plan", "Greetings from Sri Lanka" and so on) is a first draft for the owner to change in `components/splash/splash.tsx`.
- Only the sign-in page shows it: the registration and password pages do not.
