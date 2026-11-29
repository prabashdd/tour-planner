# ADR 0060: Sign out after 15 minutes without use

Status: accepted and built (2026-11-30). The product owner asked to sign people out of the system automatically after 15 minutes of not using it.

## Decision

- **The idle limit is a setting in minutes, 15 by default** (Settings > Sign-in and access, "Sign out after inactivity", 5 to 720). It replaces `auth.session_idle_hours` (12 hours by default); a value stored under the old key is ignored, so Head Office should check the new setting in each environment.
- **The server enforces it.** A session's idle expiry moves forward only while requests arrive, at most once a minute (`SESSION_TOUCH_MINUTES`, was ten), so a session with no request for the limit is gone whatever the browser does: a closed lid, a sleeping laptop, a closed tab. A session still never lives longer than seven days.
- **The page enforces it for the person in front of it.** Any pointer move, key, scroll or touch counts as use, in any tab of the same browser (`localStorage`). A minute before the limit a notice appears ("Still there?") with a countdown and **Stay signed in**; moving the mouse also dismisses it. At the limit the page signs out and the sign-in page says why (`?idle=1`) and, once the person signs in again, brings them back to the page they were on.
- **Busy people are not signed out.** Typing in a long form makes no request of its own, so while the page sees use it calls `GET /api/session` every four minutes, which reads (and so extends) the session. A 401 from it, or a redirect to the sign-in page, signs the page out at once.
- The rule itself (`idleStatus`) is a pure function with its own test.

## Trade-offs

- **Fifteen minutes is short for people who read a long document or take a phone call with the page open;** they get the warning and a minute to answer. Head Office can raise the limit in Settings.
- The page's timer is the person's own clock: a page whose clock is set wrong warns at the wrong moment, but the server's limit still applies.
- **A tab left in the background is counted from the other tabs' use** (the shared timestamp), so using one tab keeps the others signed in; two different browsers are separate sessions.
- The sign-in page itself, the client link pages and the public pages are not covered: there is no session there to end.
- Unsaved work in a form is lost when the page signs out (Drafts of a plan are saved at each step, other forms are not); the warning is the only protection.
