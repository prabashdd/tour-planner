import { and, desc, eq } from "drizzle-orm";
import { DomainError } from "@/modules/shared";
import { audit, auditLog, getDb, type DbOrTx } from "@/modules/shared/server";
import { findDefinition, SETTING_DEFINITIONS, type SettingKey, type SettingValue } from "./definitions";
import { setting } from "./schema";
import { decryptSecret, encryptSecret, secretHint, secretsAvailable, SECRET_KEY_ENV } from "./secrets";
import { parseSettingValue } from "./validate";

export type SettingRow = {
  key: string;
  /** Effective value: the saved one, or the default. */
  value: string | number | boolean;
  /** 0 until Head Office saves it for the first time. */
  version: number;
  isDefault: boolean;
  updatedAt: Date | null;
  updatedBy: string | null;
  /** Only for a secret; its `value` is always empty. */
  secret?: SecretStatus;
};

export type SettingChange = { key: string; value: unknown; version: number };

/** The current value of one setting (saved or default), typed from its definition. */
export async function getSetting<K extends SettingKey>(key: K, db: DbOrTx = getDb()): Promise<SettingValue<K>> {
  const def = findDefinition(key);
  if (!def) throw new Error(`Unknown setting: ${key}`);
  if (def.type === "secret") throw new Error(`${key} is a secret: read it with getSecret()`);
  const [row] = await db.select({ value: setting.value }).from(setting).where(eq(setting.key, key)).limit(1);
  return (row ? row.value : def.default) as SettingValue<K>;
}

type Env = Record<string, string | undefined>;

/**
 * A secret setting in plain text, for server code that calls the third party: what Head Office saved in Settings, otherwise the
 * environment variable named by the definition, otherwise null. Never pass the result to a page or a log.
 */
export async function getSecret(key: SettingKey, env: Env = process.env, db: DbOrTx = getDb()): Promise<string | null> {
  const def = findDefinition(key);
  if (!def || def.type !== "secret") throw new Error(`Unknown secret: ${key}`);
  const [row] = await db.select({ value: setting.value }).from(setting).where(eq(setting.key, key)).limit(1);
  const saved = row ? decryptSecret(row.value, env) : null;
  if (saved) return saved;
  return (def.env ? env[def.env]?.trim() : "") || null;
}

/** What the settings screen may know about a secret: whether it is set, where from, and its last four characters. */
export type SecretStatus = { set: boolean; source: "settings" | "environment" | null; hint: string | null; unreadable: boolean; available: boolean };

/** Every defined setting with its effective value and version. */
export async function listSettings(db: DbOrTx = getDb(), env: Env = process.env): Promise<SettingRow[]> {
  const saved = new Map((await db.select().from(setting)).map((r) => [r.key, r]));
  return SETTING_DEFINITIONS.map((def) => {
    const row = saved.get(def.key);
    if (def.type === "secret") {
      const plain = row ? decryptSecret(row.value, env) : null;
      const fromEnv = def.env ? env[def.env]?.trim() || null : null;
      const status: SecretStatus = {
        set: Boolean(plain || fromEnv),
        source: plain ? "settings" : fromEnv ? "environment" : null,
        hint: plain ? secretHint(plain) : fromEnv ? secretHint(fromEnv) : null,
        unreadable: Boolean(row) && !plain,
        available: secretsAvailable(env),
      };
      return { key: def.key, value: "", version: row?.version ?? 0, isDefault: !row, updatedAt: row?.updatedAt ?? null, updatedBy: row?.updatedBy ?? null, secret: status };
    }
    return {
      key: def.key,
      value: row ? (row.value as string | number | boolean) : def.default,
      version: row?.version ?? 0,
      isDefault: !row,
      updatedAt: row?.updatedAt ?? null,
      updatedBy: row?.updatedBy ?? null,
    };
  });
}

/**
 * Save several settings at once, all or nothing.
 * - Every value is validated; any problem rejects the whole save with a message per key.
 * - Each change carries the version the form was loaded with; a stale one is rejected (CONFLICT) instead of overwriting.
 * - Unchanged values are skipped. Every real change is audited in the same transaction.
 * The caller must already have checked the settings_manage_access permission.
 */
export async function saveSettings(actorId: string, changes: readonly SettingChange[], env: Env = process.env): Promise<{ changed: string[] }> {
  const errors: Record<string, string> = {};
  const parsed: { key: string; value: string | number | boolean; version: number }[] = [];

  for (const change of changes) {
    const def = findDefinition(change.key);
    if (!def) {
      errors[change.key] = "Unknown setting.";
      continue;
    }
    const result = parseSettingValue(def, change.value);
    if (!result.ok) errors[change.key] = result.message;
    else if (def.type === "secret" && result.value === "") continue; // blank: keep the saved key
    else if (def.type === "secret" && !secretsAvailable(env)) errors[change.key] = `Keys can be saved only when ${SECRET_KEY_ENV} is set on the server (see ADR 0010).`;
    else parsed.push({ key: change.key, value: result.value, version: change.version });
  }
  if (Object.keys(errors).length > 0) {
    throw new DomainError("VALIDATION", "Some settings are not valid.", errors);
  }

  const changed: string[] = [];
  await getDb().transaction(async (tx) => {
    const conflicts: Record<string, string> = {};
    for (const item of parsed) {
      const def = findDefinition(item.key)!;
      const [current] = await tx.select().from(setting).where(eq(setting.key, item.key)).for("update").limit(1);
      const currentVersion = current?.version ?? 0;
      if (currentVersion !== item.version) {
        conflicts[item.key] = "Someone else changed this since you opened the page. Reload to see the new value.";
        continue;
      }
      const isSecret = def.type === "secret";
      const before = current ? current.value : def.default;
      if (!isSecret && before === item.value) continue; // nothing to save
      if (isSecret && current && decryptSecret(current.value, env) === item.value) continue;
      // A secret is stored encrypted and audited as "set" / "not set": its value is never written to the history.
      const stored = isSecret ? encryptSecret(String(item.value), env) : item.value;

      if (current) {
        await tx
          .update(setting)
          .set({ value: stored, version: currentVersion + 1, updatedAt: new Date(), updatedBy: actorId })
          .where(eq(setting.key, item.key));
      } else {
        await tx.insert(setting).values({ key: item.key, value: stored, version: 1, updatedBy: actorId });
      }
      await audit(tx, { actor: actorId, action: "setting.changed", subjectType: "setting", subjectId: item.key, detail: isSecret ? { from: current ? "set" : "not set", to: "set" } : { from: before, to: item.value } });
      changed.push(item.key);
    }
    if (Object.keys(conflicts).length > 0) {
      // Throwing rolls back every change in this save.
      throw new DomainError("CONFLICT", "The settings changed while you were editing.", conflicts);
    }
  });
  return { changed };
}

/** Put one setting back to its default (deletes the saved value). */
export async function resetSetting(actorId: string, key: string, version: number): Promise<void> {
  const def = findDefinition(key);
  if (!def) throw new DomainError("NOT_FOUND", "Unknown setting.");
  await getDb().transaction(async (tx) => {
    const [current] = await tx.select().from(setting).where(eq(setting.key, key)).for("update").limit(1);
    if (!current) return; // already the default
    if (current.version !== version) {
      throw new DomainError("CONFLICT", "Someone else changed this since you opened the page.", { [key]: "Reload to see the new value." });
    }
    await tx.delete(setting).where(and(eq(setting.key, key), eq(setting.version, version)));
    await audit(tx, { actor: actorId, action: "setting.reset", subjectType: "setting", subjectId: key, detail: def.type === "secret" ? { from: "set", to: "not set" } : { from: current.value, to: def.default } });
  });
}

export type SettingChangeRecord = {
  at: Date;
  actor: string;
  action: string;
  key: string;
  from: unknown;
  to: unknown;
};

/** Most recent settings changes, newest first. */
export async function listSettingChanges(limit = 25, db: DbOrTx = getDb()): Promise<SettingChangeRecord[]> {
  const rows = await db
    .select()
    .from(auditLog)
    .where(eq(auditLog.subjectType, "setting"))
    .orderBy(desc(auditLog.at))
    .limit(limit);
  return rows.map((r) => {
    const detail = (r.detail ?? {}) as { from?: unknown; to?: unknown };
    return { at: r.at, actor: r.actor, action: r.action, key: r.subjectId, from: detail.from, to: detail.to };
  });
}
