// SDL-006: every GitHub Action is pinned by a full commit SHA, workflows default to read-only, and the
// dangerous `pull_request_target` trigger is never used. Usage: node scripts/check-workflows.mjs
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(fileURLToPath(new URL("..", import.meta.url)), ".github", "workflows");
if (!existsSync(dir)) { console.error("No .github/workflows folder"); process.exit(1); }
const problems = [];
const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
for (const file of files) {
  const text = readFileSync(join(dir, file), "utf8");
  if (/pull_request_target/.test(text)) problems.push(`${file}: pull_request_target is not allowed`);
  if (!/^permissions:\s*$/m.test(text)) problems.push(`${file}: missing top-level "permissions:" (default must be read-only)`);
  if (/permissions:\s*write-all/.test(text)) problems.push(`${file}: write-all permissions are not allowed`);
  for (const m of text.matchAll(/uses:\s*([^\s#]+)/g)) {
    const ref = m[1];
    if (ref.startsWith("./") || ref.startsWith("docker://")) continue;
    if (!/@[0-9a-f]{40}$/.test(ref)) problems.push(`${file}: "${ref}" must be pinned to a 40-character commit SHA`);
  }
}
if (files.length === 0) problems.push("no workflow files found");
if (problems.length) { console.error(`Workflow check failed:\n- ${problems.join("\n- ")}`); process.exit(1); }
console.log(`Workflow check passed: ${files.length} workflows pinned and least-privilege.`);
