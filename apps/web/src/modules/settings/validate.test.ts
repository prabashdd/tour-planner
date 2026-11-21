import { describe, expect, it } from "vitest";
import { SETTING_DEFINITIONS, SETTING_GROUPS, findDefinition } from "./definitions";
import { parseSettingValue, toFormValue } from "./validate";

function def(key: string) {
  const d = findDefinition(key);
  if (!d) throw new Error(`no setting ${key}`);
  return d;
}

describe("setting definitions", () => {
  it("have unique keys, a known group, and a default that passes its own validation", () => {
    const keys = new Set<string>();
    const groups = new Set(SETTING_GROUPS.map((g) => g.id));
    for (const d of SETTING_DEFINITIONS) {
      expect(keys.has(d.key)).toBe(false);
      keys.add(d.key);
      expect(groups.has(d.group)).toBe(true);
      const result = parseSettingValue(d, toFormValue(d, d.default));
      expect(result, `${d.key} default`).toEqual({ ok: true, value: d.default });
    }
  });

  it("carries the business values from the FRS", () => {
    expect(def("pricing.guest_entry_tax_percent").default).toBe(18);
    expect(def("pricing.outside_meal_extra_km").default).toBe(15);
    expect(def("pricing.markup_review_threshold_percent").default).toBe(8);
  });
});

describe("parseSettingValue", () => {
  it("validates whole numbers and ranges", () => {
    const d = def("pricing.outside_meal_extra_km");
    expect(parseSettingValue(d, "20")).toEqual({ ok: true, value: 20 });
    expect(parseSettingValue(d, "2.5")).toMatchObject({ ok: false });
    expect(parseSettingValue(d, "-1")).toMatchObject({ ok: false });
    expect(parseSettingValue(d, "9999")).toMatchObject({ ok: false });
    expect(parseSettingValue(d, "abc")).toMatchObject({ ok: false });
  });

  it("validates percentages (0 to 100) and decimals with at most 4 places", () => {
    const tax = def("pricing.guest_entry_tax_percent");
    expect(parseSettingValue(tax, "18")).toEqual({ ok: true, value: 18 });
    expect(parseSettingValue(tax, "7.5")).toEqual({ ok: true, value: 7.5 });
    expect(parseSettingValue(tax, "101")).toMatchObject({ ok: false });
    const fx = def("pricing.usd_to_lkr");
    expect(parseSettingValue(fx, "331.2567")).toEqual({ ok: true, value: 331.2567 });
    expect(parseSettingValue(fx, "331.25678")).toMatchObject({ ok: false });
    expect(parseSettingValue(fx, "0")).toMatchObject({ ok: false });
  });

  it("requires required text and allows empty optional text", () => {
    expect(parseSettingValue(def("company.name"), "   ")).toMatchObject({ ok: false });
    expect(parseSettingValue(def("company.name"), " Serene ")).toEqual({ ok: true, value: "Serene" });
    expect(parseSettingValue(def("company.address"), "")).toEqual({ ok: true, value: "" });
  });

  it("checks emails, phone numbers and web addresses", () => {
    expect(parseSettingValue(def("company.email"), "info@serene.lk")).toEqual({ ok: true, value: "info@serene.lk" });
    expect(parseSettingValue(def("company.email"), "nope")).toMatchObject({ ok: false });
    expect(parseSettingValue(def("company.phone"), "+94 11 234 5678")).toMatchObject({ ok: true });
    expect(parseSettingValue(def("company.phone"), "call me")).toMatchObject({ ok: false });
    expect(parseSettingValue(def("company.website"), "https://serene.lk")).toMatchObject({ ok: true });
    expect(parseSettingValue(def("company.website"), "javascript:alert(1)")).toMatchObject({ ok: false });
    expect(parseSettingValue(def("company.website"), "serene.lk")).toMatchObject({ ok: false });
  });

  it("parses booleans from form values", () => {
    const d = def("notifications.email_enabled");
    expect(parseSettingValue(d, "true")).toEqual({ ok: true, value: true });
    expect(parseSettingValue(d, "on")).toEqual({ ok: true, value: true });
    expect(parseSettingValue(d, "false")).toEqual({ ok: true, value: false });
    expect(parseSettingValue(d, undefined)).toEqual({ ok: true, value: false });
    expect(parseSettingValue(d, true)).toEqual({ ok: true, value: true });
  });
});
