import { and, asc, count, eq, ilike, inArray, sql, type SQL } from "drizzle-orm";
import { zodFieldErrors } from "@/modules/shared";
import { audit, getDb } from "@/modules/shared/server";
import { forbidden, IdentityError, notFound } from "./errors";
import { companyEditSchema, companyInputSchema } from "./inputs";
import { PERMISSIONS } from "./permissions";
import { company } from "./schema";
import { hasPermission, type CompanyView, type Page, type SessionUser } from "./types";

function assertCompaniesManage(actor: SessionUser): void {
  if (!hasPermission(actor, PERMISSIONS.COMPANIES_MANAGE)) throw forbidden();
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// Qualified by hand: inside a one-table select Drizzle leaves column names bare, and a bare "id" would mean the inner table.
const agentCount = sql<number>`(select count(*)::int from identity.users u where u.company_id = identity.company.id)`;

type Row = {
  id: string; name: string; address: string | null; registrationNumber: string | null; phone: string | null; email: string | null;
  verified: boolean; createdAt: Date; agents: number;
};

function toView(row: Row): CompanyView {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    registrationNumber: row.registrationNumber,
    phone: row.phone,
    email: row.email,
    verified: row.verified,
    agentCount: Number(row.agents),
    createdAt: row.createdAt,
  };
}

const columns = {
  id: company.id,
  name: company.name,
  address: company.address,
  registrationNumber: company.registrationNumber,
  phone: company.phone,
  email: company.email,
  verified: company.verified,
  createdAt: company.createdAt,
  agents: agentCount,
};

/** The list shown on the public registration form: names only, including not-yet-verified companies. */
export async function listCompanyLookup(): Promise<{ id: string; name: string }[]> {
  // Unverified companies are included on purpose: a second agent from the same new employer should pick it,
  // instead of registering a duplicate company.
  return getDb().select({ id: company.id, name: company.name }).from(company).orderBy(asc(company.name));
}

/**
 * The verified partner companies, for a Manager or Head Office user who starts a quotation on an Agent's behalf (ADR 0068): they choose the company it is for.
 * Anyone who may start a quotation can read the names.
 */
export async function listCompanyChoices(actor: SessionUser): Promise<{ id: string; name: string }[]> {
  if (!hasPermission(actor, PERMISSIONS.QUOTATION_CREATE)) throw forbidden();
  return getDb().select({ id: company.id, name: company.name }).from(company).where(eq(company.verified, true)).orderBy(asc(company.name));
}

/** Name and address of companies by id, for the quotation module (the people on a quotation it is about to show or invoice). Unknown ids are left out. */
export async function companyDetailsFor(ids: readonly string[]): Promise<Map<string, { name: string; address: string | null; verified: boolean }>> {
  const unique = [...new Set(ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)))];
  if (unique.length === 0) return new Map();
  const rows = await getDb().select({ id: company.id, name: company.name, address: company.address, verified: company.verified }).from(company).where(inArray(company.id, unique));
  return new Map(rows.map((r) => [r.id, { name: r.name, address: r.address, verified: r.verified }]));
}

export async function listCompanies(
  actor: SessionUser,
  filters: { q?: string; verified?: boolean; page?: number; pageSize?: number } = {},
): Promise<Page<CompanyView>> {
  assertCompaniesManage(actor);
  const db = getDb();
  const pageSize = Math.min(Math.max(filters.pageSize ?? 20, 1), 100);
  const page = Math.max(filters.page ?? 1, 1);
  const conditions: SQL[] = [];
  if (filters.q?.trim()) conditions.push(ilike(company.name, `%${escapeLike(filters.q.trim())}%`));
  if (filters.verified !== undefined) conditions.push(eq(company.verified, filters.verified));
  const where = conditions.length ? and(...conditions) : undefined;
  const [{ total } = { total: 0 }] = await db.select({ total: count() }).from(company).where(where);
  const rows = await db
    .select(columns)
    .from(company)
    .where(where)
    .orderBy(asc(company.verified), asc(company.name))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { items: rows.map(toView), total: Number(total), page, pageSize };
}

export async function getCompany(actor: SessionUser, id: string): Promise<CompanyView> {
  assertCompaniesManage(actor);
  const [row] = await getDb().select(columns).from(company).where(eq(company.id, id)).limit(1);
  if (!row) throw notFound("That company");
  return toView(row);
}

/** Head Office creates a company: verified at once, because Head Office has already vetted it. */
export async function createCompany(actor: SessionUser, rawInput: unknown): Promise<CompanyView> {
  assertCompaniesManage(actor);
  const parsed = companyInputSchema.safeParse(rawInput);
  if (!parsed.success) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const input = parsed.data;
  const id = await getDb().transaction(async (tx) => {
    const [created] = await tx
      .insert(company)
      .values({ name: input.name, address: input.address, registrationNumber: input.registrationNumber, phone: input.phone, email: input.email, verified: true })
      .returning({ id: company.id });
    await audit(tx, { actor: actor.id, action: "company.created", subjectType: "company", subjectId: created!.id });
    return created!.id;
  });
  return getCompany(actor, id);
}

export async function updateCompany(actor: SessionUser, id: string, rawInput: unknown): Promise<CompanyView> {
  assertCompaniesManage(actor);
  const parsed = companyEditSchema.safeParse(rawInput);
  if (!parsed.success) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", zodFieldErrors(parsed.error));
  const input = parsed.data;
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select({ address: company.address, registrationNumber: company.registrationNumber }).from(company).where(eq(company.id, id)).limit(1);
    if (!current) throw notFound("That company");
    const errors: Record<string, string> = {};
    if (current.address && !input.address) errors.address = "Address is required";
    if (current.registrationNumber && !input.registrationNumber) errors.registrationNumber = "Business registration number is required";
    if (Object.keys(errors).length) throw new IdentityError("VALIDATION", "Please correct the highlighted fields.", errors);
    const updated = await tx
      .update(company)
      .set({
        name: input.name,
        address: input.address ?? null,
        registrationNumber: input.registrationNumber ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        updatedAt: new Date(),
      })
      .where(eq(company.id, id))
      .returning({ id: company.id });
    if (updated.length === 0) throw notFound("That company");
    await audit(tx, { actor: actor.id, action: "company.updated", subjectType: "company", subjectId: id });
  });
  return getCompany(actor, id);
}

/** Verify a company. Agents who were verified but waiting only on their company can sign in from now on. */
export async function verifyCompany(actor: SessionUser, id: string): Promise<CompanyView> {
  assertCompaniesManage(actor);
  await getDb().transaction(async (tx) => {
    const updated = await tx.update(company).set({ verified: true, updatedAt: new Date() }).where(eq(company.id, id)).returning({ id: company.id });
    if (updated.length === 0) throw notFound("That company");
    await audit(tx, { actor: actor.id, action: "company.verified", subjectType: "company", subjectId: id });
  });
  // Nothing else to update: the sign-in check reads the company's flag on every request.
  return getCompany(actor, id);
}
