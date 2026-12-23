// Enforces docs/CODEBASE.md §3 (who may import whom), §3.1 (module boundaries, no module cycles) and §4 (file sizes).
// Usage: node scripts/check-architecture.mjs   — exits 1 and lists every violation.
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url)); // fileURLToPath decodes spaces (%20) in paths
const SOURCE = /\.(ts|tsx|mjs)$/;
const TEST = /\.test\.(ts|tsx)$/;
const LIMIT = { source: 300, test: 500 };
const SKIP_DIRS = new Set(["node_modules", "dist", ".next", ".turbo", "generated", "migrations", "coverage"]);
const BANNED_DIR_NAMES = new Set(["utils", "helpers", "misc", "common"]);

// Allowed @maple/* imports per workspace. "adapters:types" = type-only imports.
const ALLOWED = {
  domain: [],
  contracts: [],
  db: ["contracts"],
  adapters: ["contracts", "domain", "observability"],
  core: ["domain", "contracts", "db", "adapters:types", "observability"],
  auth: ["contracts"],
  observability: ["contracts"],
  i18n: ["contracts"],
  ui: ["i18n"],
  testing: ["*"],
  app: ["core", "contracts", "auth", "observability", "i18n", "ui"],
};
const APP_COMPOSITION_ROOT = /(^|\/)container\.ts$/; // apps may wire db/adapters only here
const NODE_BUILTIN = /^node:|^(fs|path|http|https|crypto|os|child_process|net)$/;

const violations = [];
const fail = (file, msg) => violations.push(`${relative(ROOT, file)}: ${msg}`);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name) || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (BANNED_DIR_NAMES.has(name)) fail(full, `folder name "${name}" is not allowed; name the thing it holds`);
      walk(full, out);
    } else if (SOURCE.test(name)) out.push(full);
  }
  return out;
}

function countLines(text) {
  let inBlock = false;
  let count = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (inBlock) { if (line.includes("*/")) inBlock = false; continue; }
    if (line === "" || line.startsWith("//")) continue;
    if (line.startsWith("/*")) { if (!line.includes("*/")) inBlock = true; continue; }
    count++;
  }
  return count;
}

function imports(text) {
  const found = [];
  const re = /^\s*(import|export)\s+(type\s+)?[^'"]*?from\s+["']([^"']+)["']|^\s*import\s+["']([^"']+)["']/gm;
  for (const m of text.matchAll(re)) found.push({ spec: m[3] ?? m[4], typeOnly: Boolean(m[2]) });
  return found;
}

function checkImports(file, kind, name, text) {
  const allowed = ALLOWED[kind === "app" ? "app" : name] ?? [];
  for (const { spec, typeOnly } of imports(text)) {
    if (name === "domain" && NODE_BUILTIN.test(spec)) fail(file, `domain must not import "${spec}" (pure code only)`);
    if (spec.startsWith("../") && spec.split("/").filter((p) => p === "..").length >= 3) fail(file, `relative import "${spec}" reaches outside its package; import "@maple/<pkg>" instead`);
    if (!spec.startsWith("@maple/")) continue;
    const target = spec.slice("@maple/".length).split("/")[0];
    if (kind === "app" && (target === "db" || target === "adapters") && APP_COMPOSITION_ROOT.test(file)) continue;
    if (kind === "app" && ["web", "api", "mcp", "widgets", "worker"].includes(target)) { fail(file, `apps must not import another app (${spec})`); continue; }
    const ok = allowed.includes("*") || allowed.includes(target) || (typeOnly && allowed.includes(`${target}:types`));
    if (!ok) fail(file, `${kind === "app" ? "app " + name : name} may not import ${spec}${allowed.includes(`${target}:types`) ? " except with `import type`" : ""}`);
  }
}

// Module boundaries (docs/CODEBASE.md §3.1). A module is a top-level folder under a module root:
// packages/<pkg>/src/<module>/ and apps/<app>/src/features/<module>/. Other modules are reached only via <module>/index.ts.
const moduleEdges = new Map(); // root -> Map(module -> Set(module))

function moduleRootOf(file, kind, pkgDir) {
  const root = kind === "apps" ? join(pkgDir, "src", "features") : join(pkgDir, "src");
  return file.startsWith(root + sep) ? root : null;
}

function moduleOf(root, file) {
  const parts = relative(root, file).split(sep);
  return parts.length > 1 ? parts[0] : null; // files directly in the root (index.ts, errors.ts) are shared, not a module
}

function checkModuleImports(file, root, text) {
  const from = moduleOf(root, file);
  for (const { spec } of imports(text)) {
    if (!spec.startsWith(".")) continue;
    const target = resolve(dirname(file), spec);
    if (!target.startsWith(root + sep)) continue;
    const to = moduleOf(root, target);
    if (!to || to === from) continue;
    if (target !== join(root, to, "index.ts")) {
      fail(file, `imports "${spec}" inside module "${to}"; import "${to}/index.ts" instead (module boundary)`);
    }
    if (from) {
      if (!moduleEdges.has(root)) moduleEdges.set(root, new Map());
      const edges = moduleEdges.get(root);
      if (!edges.has(from)) edges.set(from, new Set());
      edges.get(from).add(to);
    }
  }
}

function findCycle(edges) {
  const state = new Map(); // 1 = visiting, 2 = done
  const stack = [];
  const visit = (node) => {
    if (state.get(node) === 2) return null;
    if (state.get(node) === 1) return [...stack.slice(stack.indexOf(node)), node];
    state.set(node, 1);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    state.set(node, 2);
    return null;
  };
  for (const node of edges.keys()) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return null;
}

let scanned = 0;
for (const kind of ["packages", "apps"]) {
  const base = join(ROOT, kind);
  if (!existsSync(base)) { console.error(`Architecture check: missing folder ${base}`); process.exit(1); }
  for (const name of readdirSync(base)) {
    const pkgDir = join(base, name);
    if (!statSync(pkgDir).isDirectory()) continue;
    for (const file of walk(pkgDir)) {
      scanned++;
      const text = readFileSync(file, "utf8");
      const limit = TEST.test(file) ? LIMIT.test : LIMIT.source;
      const lines = countLines(text);
      if (lines > limit) fail(file, `${lines} lines > ${limit}; split it by responsibility`);
      checkImports(file.split(sep).join("/"), kind === "apps" ? "app" : "package", name, text);
      const root = moduleRootOf(file, kind, pkgDir);
      if (root) checkModuleImports(file, root, text);
    }
  }
}

for (const [root, edges] of moduleEdges) {
  const cycle = findCycle(edges);
  if (cycle) fail(root, `module cycle ${cycle.join(" → ")}; break it with an event or move shared code down a layer`);
}

if (scanned === 0) { console.error("Architecture check scanned no files; refusing to pass."); process.exit(1); }
if (violations.length) {
  console.error(`Architecture check failed (${violations.length}):\n- ` + violations.join("\n- "));
  process.exit(1);
}
console.log(`Architecture check passed: ${scanned} files, import rules, module boundaries and file sizes OK.`);
