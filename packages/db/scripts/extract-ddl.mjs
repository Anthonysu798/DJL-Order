/* global URL, console */
// Copies the SQL of specs/01-domain-model.md §3 and §3.3 into ordered migration files, unchanged.
// 01 is authoritative: fix SQL in the spec, then re-run this script. Usage: node packages/db/scripts/extract-ddl.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const spec = readFileSync(join(root, "specs/01-domain-model.md"), "utf8");
const out = join(root, "packages/db/migrations");

// The two ```sql blocks of §3 (base DDL) and §3.3 (merged additions).
const blocks = [...spec.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]);
if (blocks.length !== 2) throw new Error(`expected 2 sql blocks in 01, found ${blocks.length}`);
const [base, additions] = blocks;

// The base DDL is already in foreign-key order; cut it at the first table of each module.
const cuts = [
  ["0001_identity", null],
  ["0002_merchants_stores", "merchants"],
  ["0003_catalog", "menu_versions"],
  ["0004_cart_quote_checkout", "carts"],
  ["0005_orders_payments", "orders"],
  ["0006_fulfillment", "deliveries"],
  ["0007_platform", "support_cases"],
];
const lines = base.split("\n");
const startOf = (table) => {
  const i = lines.findIndex((l) => l.startsWith(`CREATE TABLE ${table} (`));
  if (i < 0) throw new Error(`table ${table} not found in 01 §3`);
  // Include the section comment line directly above, if any.
  return lines[i - 1]?.startsWith("-- ") ? i - 1 : i;
};
const starts = cuts.map(([, t]) => (t ? startOf(t) : 0));
const header = (name) => `-- ${name}: generated from specs/01-domain-model.md by packages/db/scripts/extract-ddl.mjs. Do not edit; edit 01.\n`;
cuts.forEach(([name], i) => {
  const body = lines.slice(starts[i], starts[i + 1] ?? lines.length).join("\n").trim();
  writeFileSync(join(out, `${name}.sql`), header(name) + body + "\n");
});
writeFileSync(join(out, "0008_additions.sql"), header("0008_additions") + additions.trim() + "\n");
console.log(`wrote ${cuts.length + 1} migration files to packages/db/migrations`);
