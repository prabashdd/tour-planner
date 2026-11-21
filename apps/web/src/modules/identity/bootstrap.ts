import { eq, or } from "drizzle-orm";
import { zodFieldErrors } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import { minPasswordLength } from "./auth";
import { IdentityError } from "./errors";
import { createUserInputSchema } from "./inputs";
import { checkPasswordPolicy, hashPassword } from "./password";
import { users } from "./schema";

/**
 * Create a Head Office user without an acting user - for command-line scripts only (the first admin of a new environment,
 * the local demo data). Returns created=false when the username or email already exists.
 * Never call this from a page or a server action.
 */
export async function bootstrapAdmin(rawInput: unknown): Promise<{ created: boolean; id: string }> {
  const parsed = createUserInputSchema.safeParse({ ...(rawInput as object), role: "ADMIN" });
  if (!parsed.success) {
    throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  }
  const input = parsed.data;
  const db = getDb();
  const policy = checkPasswordPolicy(input.password, {
    minLength: await minPasswordLength(db),
    username: input.username,
    email: input.email,
  });
  if (policy) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", { password: policy });
  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(or(eq(users.username, input.username), eq(users.email, input.email)))
      .limit(1);
    if (existing) return { created: false, id: existing.id };
    const [created] = await tx
      .insert(users)
      .values({
        username: input.username,
        email: input.email,
        firstName: input.firstName,
        lastName: input.lastName,
        phone: input.phone,
        passwordHash,
        role: "ADMIN",
        verified: true,
        active: true,
      })
      .returning({ id: users.id });
    await audit(tx, { actor: "system:bootstrap", action: "user.bootstrapped", subjectType: "user", subjectId: created!.id });
    return { created: true, id: created!.id };
  });
}
