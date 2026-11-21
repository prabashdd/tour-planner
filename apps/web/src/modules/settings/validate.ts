import { parseUsd, toDecimalString } from "@/modules/shared";
import type { SettingDefinition } from "./definitions";

export type ParseResult = { ok: true; value: string | number | boolean } | { ok: false; message: string };

const PHONE = /^[+0-9][0-9 ()+\-]{4,29}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function rangeMessage(def: SettingDefinition): string {
  const unit = def.unit ? ` ${def.unit}` : "";
  if (def.min !== undefined && def.max !== undefined) return `Enter a value from ${def.min} to ${def.max}${unit}.`;
  if (def.min !== undefined) return `Enter a value of ${def.min}${unit} or more.`;
  return `Enter a value of ${def.max}${unit} or less.`;
}

/**
 * Check one raw value (a form string, or an already-typed value) against its definition and return the value to store.
 * Money is typed in dollars and stored as cents. Never throws.
 */
export function parseSettingValue(def: SettingDefinition, raw: unknown): ParseResult {
  if (def.type === "boolean") {
    if (typeof raw === "boolean") return { ok: true, value: raw };
    const s = String(raw ?? "").toLowerCase();
    return { ok: true, value: s === "true" || s === "on" || s === "1" || s === "yes" };
  }

  const text = (typeof raw === "string" ? raw : raw === null || raw === undefined ? "" : String(raw)).trim();

  switch (def.type) {
    case "text":
    case "textarea":
    case "email":
    case "phone":
    case "url":
    case "select": {
      if (text === "") {
        return def.required ? { ok: false, message: "This is required." } : { ok: true, value: "" };
      }
      const max = def.maxLength ?? (def.type === "textarea" ? 5000 : 500);
      if (text.length > max) return { ok: false, message: `Use at most ${max} characters.` };
      if (def.type === "email" && !EMAIL.test(text)) return { ok: false, message: "Enter a valid email address." };
      if (def.type === "phone" && !PHONE.test(text)) return { ok: false, message: "Enter a valid phone number." };
      if (def.type === "url") {
        try {
          const u = new URL(text);
          if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("scheme");
        } catch {
          return { ok: false, message: "Enter a full web address starting with https://." };
        }
      }
      if (def.type === "select" && !def.options?.some((o) => o.value === text)) {
        return { ok: false, message: "Choose one of the listed options." };
      }
      return { ok: true, value: text };
    }

    case "secret": {
      // Blank means "leave it as it is" (the screen never shows a saved key), so it is valid and the save skips it.
      if (text === "") return { ok: true, value: "" };
      const max = def.maxLength ?? 256;
      if (text.length < 16 || text.length > max || !/^[A-Za-z0-9_\-.~+/=]+$/.test(text)) return { ok: false, message: `Paste the key exactly as Google shows it (16 to ${max} letters, digits and - _ characters, no spaces).` };
      return { ok: true, value: text };
    }

    case "integer": {
      if (!/^-?\d+$/.test(text)) return { ok: false, message: "Enter a whole number." };
      const n = Number(text);
      if (!Number.isSafeInteger(n)) return { ok: false, message: "That number is too large." };
      if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max)) {
        return { ok: false, message: rangeMessage(def) };
      }
      return { ok: true, value: n };
    }

    case "decimal":
    case "percent": {
      if (!/^-?\d+(\.\d{1,4})?$/.test(text)) return { ok: false, message: "Enter a number with at most 4 decimals." };
      const n = Number(text);
      const min = def.min ?? (def.type === "percent" ? 0 : undefined);
      const max = def.max ?? (def.type === "percent" ? 100 : undefined);
      if ((min !== undefined && n < min) || (max !== undefined && n > max)) {
        return { ok: false, message: rangeMessage({ ...def, min, max }) };
      }
      return { ok: true, value: n };
    }

    case "money_usd": {
      try {
        const cents = parseUsd(text);
        if ((def.min !== undefined && cents < def.min * 100) || (def.max !== undefined && cents > def.max * 100)) {
          return { ok: false, message: rangeMessage(def) };
        }
        return { ok: true, value: cents };
      } catch {
        return { ok: false, message: "Enter an amount in dollars, for example 12.50." };
      }
    }
  }
}

/** The text to show in a form field for a stored value. */
export function toFormValue(def: SettingDefinition, stored: string | number | boolean): string {
  if (def.type === "boolean") return stored ? "true" : "false";
  if (def.type === "money_usd") return toDecimalString(Number(stored));
  if (def.type === "secret") return ""; // a saved key is never put back in a field
  return String(stored);
}
