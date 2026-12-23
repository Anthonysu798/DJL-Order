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

/** Each table's list of indexes, unique keys and checks. Tables and columns keep the order drizzle-kit gives them. */
export const sortSchema = (text) => sortBetween(text, /^\}, \(table\) => \[$/, /^\]\);$/);

/** The import list, the relations of each table, and the tables themselves. */
export function sortRelations(text) {
  const inner = sortBetween(text, /^export const \w+Relations = relations\(.*\(\{$/, /^\}\)\);$/);
  const start = inner.indexOf("export const ");
  const head = inner.slice(0, start).replace(/import \{ ([^}]+) \} from "\.\/schema/, (_, names) => `import { ${names.split(", ").sort().join(", ")} } from "./schema`);
  const blocks = inner.slice(start).trimEnd().split(/\n\n(?=export const )/).sort();
  return `${head}${blocks.join("\n\n")}\n`;
}
