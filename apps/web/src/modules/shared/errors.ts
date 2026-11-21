import type { ZodError } from "zod";

/**
 * An expected failure that the user can act on (bad input, no permission, a conflict). Modules throw these;
 * the app layer turns them into form messages. Anything else is a bug and is allowed to surface as an error.
 */
export class DomainError extends Error {
  readonly code: string;
  /** Field name -> message, bound straight onto form fields. */
  readonly fieldErrors?: Record<string, string>;

  constructor(code: string, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function isDomainError(error: unknown): error is DomainError {
  return error instanceof DomainError;
}

/** First message per field from a zod error, keyed by the dotted field path. */
export function zodFieldErrors(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
