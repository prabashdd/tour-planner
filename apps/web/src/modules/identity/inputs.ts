import { z } from "zod";
import { ROLES } from "./roles";

/**
 * Input shapes for the forms. Plain zod, no server imports, so a client form can use them too.
 * Server code still re-validates everything: the browser is never trusted.
 */

const required = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `Use at most ${max} characters`);

/** A field the form must fill in; a missing value (the form sent nothing) reads the same as a blank one. */
const requiredField = (label: string, max: number) => z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `Use at most ${max} characters`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .optional()
    .transform((v) => (v ? v : undefined));

const PHONE = /^[+0-9][0-9 ()+\-]{4,29}$/;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{2,39}$/, "Use 3 to 40 letters, numbers, dots, dashes or underscores");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .max(254, "That email is too long")
  .email("Enter a valid email address");

export const phoneSchema = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined))
  .refine((v) => v === undefined || PHONE.test(v), "Enter a valid phone number");

export const passwordFieldSchema = z.string().min(1, "Password is required").max(128, "Use at most 128 characters");

export const companyInputSchema = z.object({
  name: required("Company name", 120),
  // An Agent's company is a business Head Office verifies and invoices: its address and registration number are required (ADR 0038).
  address: requiredField("Address", 300),
  registrationNumber: requiredField("Business registration number", 60),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .optional()
    .transform((v) => (v ? v : undefined))
    .refine((v) => v === undefined || z.string().email().safeParse(v).success, "Enter a valid email address"),
});
export type CompanyInput = z.infer<typeof companyInputSchema>;

/** Head Office editing a company: one registered before the rule may stay without the address or number, but one that has them cannot lose them (checked where the old values are known). */
export const companyEditSchema = companyInputSchema.extend({ address: optionalText(300), registrationNumber: optionalText(60) });

/** Agent self-registration. Exactly one of companyId (an existing company) or company (a new one) is required. */
export const registerInputSchema = z.object({
  firstName: required("First name", 60),
  lastName: required("Last name", 60),
  username: usernameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordFieldSchema,
  companyId: z.string().uuid("Choose a company").optional(),
  company: companyInputSchema.optional(),
});
export type RegisterInput = z.infer<typeof registerInputSchema>;

/** Head Office creates a user directly: verified at once. AGENT users must have a company; ADMIN and MANAGER must not. */
export const createUserInputSchema = z.object({
  firstName: required("First name", 60),
  lastName: required("Last name", 60),
  username: usernameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordFieldSchema,
  role: z.enum(ROLES, { message: "Choose a role" }),
  companyId: z.string().uuid("Choose a company").optional(),
});
export type CreateUserInput = z.infer<typeof createUserInputSchema>;

export const profileInputSchema = z.object({
  firstName: required("First name", 60),
  lastName: required("Last name", 60),
  email: emailSchema,
  phone: phoneSchema,
});
export type ProfileInput = z.infer<typeof profileInputSchema>;
