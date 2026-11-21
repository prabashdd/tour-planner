import { z } from "zod";

const schema = z.object({
  APP_ENV: z.enum(["local", "uat", "production"]).default("local"),
  /** Public address of this deployment, used in links inside emails (password reset). No trailing slash. */
  APP_URL: z
    .string()
    .url()
    .default("http://localhost:3000")
    .transform((value) => value.replace(/\/+$/, "")),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgres:// connection string"),
});

export type AppEnv = z.infer<typeof schema>["APP_ENV"];
export type Env = z.infer<typeof schema>;

let cached: Env | undefined;

/**
 * Validated environment. Read lazily (never at import time) so `next build` and tests do not need a database.
 * The error names the variables that are wrong but never prints their values (they can hold secrets).
 */
export function getEnv(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration - ${problems}`);
  }
  cached = parsed.data;
  return cached;
}

/** Tests only: forget the cached environment after changing process.env. */
export function resetEnvCache(): void {
  cached = undefined;
}
