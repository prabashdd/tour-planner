# ADR 0072: The Resend key and the sender address in Settings

Status: accepted and built (2026-11-30). The product owner asked to update the Resend key from the system, as the Google and OpenAI keys already can be (ADR 0010).

## Decision

- **A new Settings group, "Email service"**, for Head Office administrators only, with two settings:
  - `email.resend_api_key`: a `secret` (encrypted at rest, write-only, shown only as its last four characters, never in the history). Fallback: `RESEND_API_KEY`.
  - `email.from_address`: the address emails are sent from. Fallback: `EMAIL_FROM_ADDRESS`. It is here because a key alone cannot send: the provider needs both (ADR 0011), and the address changes with the key when the sending domain changes.
- **Settings win over the environment**, as for every other key. `resolveProvider()` reads the saved key and address on each delivery run and on the notification log page, so a key changed in Settings is used by the next run, with no deploy. `pickProvider()` stays the pure rule (both set: Resend; neither, local: Dev mailbox; otherwise none) and is still what the tests of the rule use.
- **Behaviour is otherwise unchanged:** the sender name, reply-to and the "Send emails" switch stay under Notifications; local development with nothing set still leaves mail in the Dev mailbox.
- The notification log page and the Dev mailbox page now point to Settings > Email service instead of the environment variables.

## Trade-offs

- Anyone with Head Office access can replace the key; the same exposure as the other keys (ADR 0010). Saving needs `SETTINGS_ENCRYPTION_KEY` on the server.
- A wrong key is not checked when it is saved. A bad key shows as failed emails in the notification log (Resend answers 401/403, which is not retried). A "send a test email" button would catch it sooner; not built.
- The `RESEND_BASE_URL` variable (tests only) stays an environment variable.
