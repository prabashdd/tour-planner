import { DomainError } from "@/modules/shared";

export type IdentityErrorCode =
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_PENDING"
  | "ACCOUNT_DISABLED"
  | "RATE_LIMITED"
  | "VALIDATION"
  | "NOT_FOUND"
  | "CONFLICT"
  | "FORBIDDEN"
  | "INVALID_TOKEN"
  | "REGISTRATION_CLOSED"
  | "TWO_FACTOR_REQUIRED"
  | "TWO_FACTOR_UNAVAILABLE"
  | "CHALLENGE_EXPIRED"
  | "INVALID_CODE";

export class IdentityError extends DomainError {
  declare readonly code: IdentityErrorCode;

  constructor(code: IdentityErrorCode, message: string, fieldErrors?: Record<string, string>) {
    super(code, message, fieldErrors);
    this.name = "IdentityError";
  }
}

export const forbidden = () => new IdentityError("FORBIDDEN", "You do not have permission to do that.");
export const notFound = (what: string) => new IdentityError("NOT_FOUND", `${what} was not found.`);
