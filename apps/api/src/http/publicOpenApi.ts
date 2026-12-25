// What /v1/openapi.json shows. The staff console is meant to look absent (specs/09 §1), so its paths are left out by
// their address, however a route was registered, and so is every named schema or parameter only they used.
const HIDDEN = /^\/v1\/admin(\/|$)/;
const PRUNED = ["schemas", "parameters"] as const;
type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === "object" && v !== null && !Array.isArray(v);

function collectRefs(node: unknown, into: Set<string>): void {
  if (Array.isArray(node)) for (const item of node) collectRefs(item, into);
  else if (isNode(node)) {
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref" && typeof value === "string") into.add(value);
      else collectRefs(value, into);
    }
  }
}

/** Every `#/components/...` the public paths reach, directly or through another component. */
function reachable(paths: Node, components: Node): Set<string> {
  const seen = new Set<string>();
  collectRefs(paths, seen);
  const queue = [...seen];
  for (let ref = queue.pop(); ref !== undefined; ref = queue.pop()) {
    const [, , section = "", name = ""] = ref.split("/");
    const items = components[section];
    const found = new Set<string>();
    collectRefs(isNode(items) ? items[name] : null, found);
    for (const next of found) if (!seen.has(next)) { seen.add(next); queue.push(next); }
  }
  return seen;
}

export function publicOpenApi<T extends object>(doc: T): T {
  const whole: Node = Object.fromEntries(Object.entries(doc));
  const all = isNode(whole["paths"]) ? whole["paths"] : {};
  const paths = Object.fromEntries(Object.entries(all).filter(([path]) => !HIDDEN.test(path)));
  if (!isNode(whole["components"])) return { ...doc, paths };
  const components: Node = { ...whole["components"] };
  const used = reachable(paths, components);
  for (const section of PRUNED) {
    const items = components[section];
    if (isNode(items)) components[section] = Object.fromEntries(Object.entries(items).filter(([name]) => used.has(`#/components/${section}/${name}`)));
  }
  return { ...doc, paths, components };
}
