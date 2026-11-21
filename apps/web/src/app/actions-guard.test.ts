import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every server action is a public HTTP endpoint, so each one must say who may call it: either it checks the session
 * (requireUser / requirePermission) in its body, or it is marked `// @public-action` with a reason (sign-in, register...).
 * This test fails when someone adds an action without either.
 */
function actionFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return actionFiles(full);
    return /actions\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("server actions", () => {
  const files = actionFiles(__dirname);

  it("exist (so this test is not vacuous)", () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const rel = path.relative(__dirname, file).replace(/\\/g, "/");

    it(`${rel}: every exported action checks who is calling`, () => {
      expect(source.startsWith('"use server"'), "a file named actions.ts must start with 'use server'").toBe(true);
      const parts = source.split(/^export async function /m).slice(1);
      expect(parts.length).toBeGreaterThan(0);
      for (const part of parts) {
        const name = part.slice(0, part.indexOf("("));
        const guarded = /\brequire(User|Permission)\(/.test(part) || /\/\/ @public-action/.test(part);
        expect(guarded, `${rel}: ${name} has no requireUser/requirePermission and no // @public-action marker`).toBe(true);
      }
    });

    it(`${rel}: only exports async functions (anything else becomes a public endpoint or breaks the build)`, () => {
      const exported = [...source.matchAll(/^export (?!async function)(\w+)/gm)].map((m) => m[1]);
      expect(exported.filter((e) => e !== "type"), `${rel} exports a non-action`).toEqual([]);
    });
  }
});
