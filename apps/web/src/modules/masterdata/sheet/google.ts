/**
 * Read-only access to a Google Sheet with a service account, on Node's own crypto and fetch (no Google SDK).
 * The sheet is shared (Viewer) with the service account's email. Credentials come from the environment:
 *
 *   GOOGLE_SERVICE_ACCOUNT_EMAIL   the service account's client_email
 *   GOOGLE_SERVICE_ACCOUNT_KEY     its private_key (the PEM text; "\n" escapes are accepted)
 *
 * Scope: spreadsheets.readonly. Nothing is ever written to the sheet.
 */
import { createSign } from "node:crypto";
import { DomainError } from "@/modules/shared";
import type { RawTabs } from "./parse";

const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export type SheetSource = { describe: string; fetchTabs(): Promise<RawTabs> };

const b64url = (input: Buffer | string) => Buffer.from(input).toString("base64url");

export function googleCredentials(env: NodeJS.ProcessEnv = process.env): { email: string; key: string } | null {
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const key = env.GOOGLE_SERVICE_ACCOUNT_KEY?.replace(/\\n/g, "\n").trim();
  return email && key ? { email, key } : null;
}

/** A signed JWT assertion for the token endpoint (RS256). */
export function signAssertion(email: string, privateKey: string, nowSeconds = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: nowSeconds, exp: nowSeconds + 3000 }));
  const signature = createSign("RSA-SHA256").update(`${header}.${claims}`).sign(privateKey);
  return `${header}.${claims}.${b64url(signature)}`;
}

async function accessToken(creds: { email: string; key: string }): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signAssertion(creds.email, creds.key) }),
  });
  if (!res.ok) throw new DomainError("google_auth", `Google refused the service account (${res.status}). Check the email and key.`);
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new DomainError("google_auth", "Google did not return an access token.");
  return json.access_token;
}

/** Every tab of the spreadsheet as rows of text, exactly as the cells display. */
export function googleSheetSource(sheetId: string, creds = googleCredentials()): SheetSource {
  return {
    describe: `Google Sheet ${sheetId}`,
    async fetchTabs() {
      if (!creds) throw new DomainError("google_not_configured", "The Google service account is not configured (GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_SERVICE_ACCOUNT_KEY).");
      const token = await accessToken(creds);
      const auth = { authorization: `Bearer ${token}` };
      const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}`;
      const meta = await fetch(`${base}?fields=sheets.properties.title`, { headers: auth });
      if (meta.status === 403 || meta.status === 404) {
        throw new DomainError("google_no_access", `The sheet cannot be read. Share it (Viewer) with ${creds.email} and check the sheet ID.`);
      }
      if (!meta.ok) throw new DomainError("google_error", `Google Sheets answered ${meta.status}.`);
      const titles = ((await meta.json()) as { sheets: { properties: { title: string } }[] }).sheets.map((s) => s.properties.title);
      const query = titles.map((title) => `ranges=${encodeURIComponent(title)}`).join("&");
      const values = await fetch(`${base}/values:batchGet?${query}&majorDimension=ROWS&valueRenderOption=FORMATTED_VALUE`, { headers: auth });
      if (!values.ok) throw new DomainError("google_error", `Google Sheets answered ${values.status} when reading the tabs.`);
      const body = (await values.json()) as { valueRanges: { range: string; values?: string[][] }[] };
      const tabs: RawTabs = {};
      body.valueRanges.forEach((vr, i) => {
        tabs[titles[i]!] = (vr.values ?? []).map((row) => row.map((c) => String(c ?? "")));
      });
      return tabs;
    },
  };
}

/** A source from tabs already in memory (tests, and the "load from a file" path). */
export function memorySource(tabs: RawTabs, describe = "uploaded data"): SheetSource {
  return { describe, fetchTabs: async () => tabs };
}
