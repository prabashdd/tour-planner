import { isDomainError } from "@/modules/shared";

/** What a server action returns to its form (see useActionState). */
export type FormState = {
  ok?: boolean;
  /** A message for the whole form: success or a problem not tied to one field. */
  message?: string;
  /** Field name -> message. */
  fieldErrors?: Record<string, string>;
  /** Values to put back in the fields after an error (never passwords). */
  values?: Record<string, string>;
};

export const EMPTY_FORM: FormState = {};

/** Plain string values of a submitted form, minus the fields named in `omit` (passwords). */
export function formValues(formData: FormData, omit: readonly string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !omit.includes(key) && !key.startsWith("$ACTION")) out[key] = value;
  }
  return out;
}

export function text(formData: FormData, name: string): string {
  const v = formData.get(name);
  return typeof v === "string" ? v : "";
}

/** Same as text() but an empty field becomes undefined. */
export function optionalText(formData: FormData, name: string): string | undefined {
  const v = text(formData, name).trim();
  return v === "" ? undefined : v;
}

/**
 * Turn a thrown error into form state. Expected failures (bad input, no permission, a conflict) become messages;
 * anything else is logged and shown as a generic message, never as a stack trace.
 */
export function toFormState(error: unknown, formData?: FormData, omit: readonly string[] = ["password", "confirmPassword", "currentPassword", "newPassword"]): FormState {
  const values = formData ? formValues(formData, omit) : undefined;
  if (isDomainError(error)) {
    return { ok: false, message: error.message, fieldErrors: error.fieldErrors, values };
  }
  console.error("Unexpected error in a server action", error);
  return { ok: false, message: "Something went wrong on our side. Please try again.", values };
}

/** Only relative paths inside this app are allowed as a post-login destination (no open redirects). */
export function safeNext(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (value.startsWith("/login") || value.startsWith("/register")) return "/";
  return value;
}
