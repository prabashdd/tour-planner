# ADR 0010: Third-party API keys as encrypted, write-only settings

Status: accepted (2026-11-21). Changes the rule "secrets only in environment variables" for this one kind of secret.

## Context

The Google Places key (photos) and Routes key (live distances) were environment variables, so changing one meant a developer editing
Vercel and redeploying. The product owner asked to manage the key in Settings, with the switches already there.

## Decision

- **A new setting type, `secret`**, on the existing Settings framework: the Google keys live under Settings > Google services beside
  the on/off switches (`google.places_api_key`, `google.routes_api_key`). Only the **administrator role** (Head Office) can open the group, and set, replace
  and remove the keys: the group is marked admin-only, so another role given settings access later still cannot see it; the audit trail and optimistic locking work as for every setting.
- **Encrypted at rest.** The value is stored as AES-256-GCM ("v1.<iv>.<tag>.<ciphertext>") under a master key,
  `SETTINGS_ENCRYPTION_KEY` (32 random bytes, base64), the one secret that stays in the environment. A copy of the database alone
  does not reveal a key. Without the master key, keys cannot be saved or read and the screen says so.
- **Write-only.** A saved key is never sent to a page or put in a field again: the screen shows only its last four characters and
  where it comes from. A blank field leaves the key as it is; "Remove the saved key" deletes it. `getSetting` refuses secrets; server
  code reads them with `getSecret`.
- **Never in the history.** The audit record says "not set" / "set", never the value.
- **The environment variable is the fallback.** `getSecret` returns the saved key, else the variable named in the definition
  (`GOOGLE_PLACES_API_KEY`, `GOOGLE_ROUTES_API_KEY`), so local development, tests and a first deploy keep working, and a key saved in
  Settings takes over from it.
- **The service account and the master key stay in the environment** (the Google Sheet sync's `GOOGLE_SERVICE_ACCOUNT_*`, database
  and session secrets). Only API keys that Head Office has a reason to rotate are settings.

## Trade-offs

- Anyone with Head Office access can replace a key (and so can anyone who can run code with the master key and database access).
  A key leaked in Settings is the same exposure as one leaked in the Vercel dashboard, but reachable by more people: keep Head Office
  accounts few, and restrict each key in Google Cloud to its one API (and to our server's address where possible).
- Losing or changing the master key makes the saved keys unreadable; they must be pasted again (the screen says so). Back it up
  with the other secrets.
- One more environment variable to set before the first key is saved.
