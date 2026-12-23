// Postgres returns constraints in no fixed order, so drizzle-kit writes the same schema differently on each machine.
// These put its output in one order; without them CI's drift check fails when nothing changed.

/** Groups lines into entries: a line indented by exactly one tab starts one, deeper lines and its closing line belong to it. */
function sortEntries(lines) {
  const entries = [];
  for (const line of lines) {
    const startsEntry = /^\t[^\t}\])]/.test(line);
    if (startsEntry || entries.length === 0) entries.push([line]);
    else entries.at(-1).push(line);
  }
  return entries.map((entry) => entry.join("\n")).sort();
}

function sortBetween(text, opens, closes) {
  const out = [];
  let held = null;
  for (const line of text.split("\n")) {
    if (held && closes.test(line)) {
      out.push(...sortEntries(held), line);
      held = null;
    } else if (held) held.push(line);
    else {
      out.push(line);
      if (opens.test(line)) held = [];
    }
  }
  if (held) throw new Error("pull-schema: a generated block has no end; drizzle-kit's output changed.");
  return out.join("\n");
}

/** Splits a file into what comes before its first export and its exports, sorted. Nothing in them needs another one first. */
function sortExports(text) {
  const start = text.indexOf("export const ");
  const blocks = text.slice(start).trimEnd().split(/\n+(?=export const )/).map((block) => block.trimEnd()).sort();
  return { head: text.slice(0, start), blocks: `${blocks.join("\n\n")}\n` };
}

const NAMES = /import \{ ([^}]+) \} from "(drizzle-orm\/pg-core|\.\/schema(?:\.ts)?)"/;
const sortNames = (head) => head.replace(NAMES, (_, names, from) => `import { ${names.split(", ").sort().join(", ")} } from "${from}"`);

/** Tables, and each table's list of indexes, unique keys and checks. Columns keep their order in the database. */
export function sortSchema(text) {
  const { head, blocks } = sortExports(sortBetween(text, /^\}, \(table\) => \[$/, /^\]\);$/));
  return sortNames(head) + blocks;
}

/** Tables, and the relations of each. */
export function sortRelations(text) {
  const inner = sortBetween(text, /^export const \w+Relations = relations\(.*\(\{$/, /^\}\)\);$/);
  const { head, blocks } = sortExports(inner);
  return sortNames(head) + blocks;
}
