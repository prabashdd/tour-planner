/** A hotel can have several reservation addresses. They are kept in the one `email` column, written "a@x.com, b@y.com". */

const EMAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

/** Split what was typed (commas, semicolons, spaces or new lines between addresses) into the valid addresses, each once, and the entries that are not addresses. */
export function parseEmailList(raw: string): { emails: string[]; bad: string[] } {
  const emails: string[] = [];
  const bad: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const e = part.trim();
    if (!e) continue;
    if (!EMAIL.test(e)) bad.push(e);
    else if (!emails.some((x) => x.toLowerCase() === e.toLowerCase())) emails.push(e);
  }
  return { emails, bad };
}

/** The addresses of a hotel record, for showing or mailing. */
export function hotelEmails(stored: string | null | undefined): string[] {
  return stored ? parseEmailList(stored).emails : [];
}
