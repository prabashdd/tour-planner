/**
 * Module boundary rules: the equivalent of Spring Modulith's verify() for this codebase.
 * Run with `npm run check:modules`. See docs/adr/0001-modular-monolith-on-vercel.md.
 *
 * - A module's public API is src/modules/<name>/index.ts (isomorphic) and server.ts (server-only).
 *   Everything else inside a module is private.
 * - Pages and components (src/app, src/components) may use only public APIs.
 * - Modules may depend only on the modules listed below. Cross-module reactions go through
 *   domain events (module `shared`), not through imports.
 */

/** module -> modules it is allowed to depend on */
const ALLOWED = {
  shared: [],
  settings: ["shared"],
  identity: ["shared", "settings"],
  masterdata: ["shared", "settings"],
  notification: ["shared", "settings", "identity"],
  ai: ["shared", "settings"],
  messaging: ["shared", "identity"],
  citytour: ["shared", "settings", "masterdata", "ai"],
  quotation: ["shared", "settings", "identity", "masterdata", "citytour"],
  booking: ["shared", "settings", "identity", "masterdata", "quotation", "notification", "ai"],
};

const PUBLIC_API = "^src/modules/[^/]+/(index|server)\\.ts$";

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies make modules impossible to reason about or extract.",
      from: {},
      to: { circular: true },
    },
    {
      name: "module-internals-are-private",
      severity: "error",
      comment: "A module may be used by others only through its index.ts / server.ts.",
      from: { path: "^src/modules/([^/]+)/" },
      to: { path: "^src/modules/", pathNot: ["^src/modules/$1/", PUBLIC_API] },
    },
    {
      name: "app-uses-public-api-only",
      severity: "error",
      comment: "Pages and components may import only a module's public API.",
      from: { path: "^src/(app|components|lib)/" },
      to: { path: "^src/modules/", pathNot: [PUBLIC_API] },
    },
    {
      name: "modules-do-not-import-the-app",
      severity: "error",
      comment: "Modules must not depend on pages or components.",
      from: { path: "^src/modules/" },
      to: { path: "^src/(app|components)/" },
    },
    ...Object.entries(ALLOWED).map(([module, allowed]) => ({
      name: `${module}-allowed-dependencies`,
      severity: "error",
      comment: `${module} may depend on: ${allowed.length ? allowed.join(", ") : "nothing else"}.`,
      from: { path: `^src/modules/${module}/` },
      to: {
        path: "^src/modules/",
        pathNot: [`^src/modules/(${[module, ...allowed].join("|")})/`],
      },
    })),
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    includeOnly: "^src",
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    exclude: { path: "(\\.test\\.tsx?$|^src/test/)" },
  },
};
