// Finds a delivery by our external id. Uber documents no such lookup (get takes only its own `del_…` id, and the list
// takes only filter, limit and offset), so the list is read and compared here. Unfinished deliveries first: they are
// few, and an active courier must win over an old canceled one with the same id.
// "Not there" is claimed only after reading to an empty page. A full page budget, a repeated page (offset ignored) or
// an entry we cannot read leaves it open.
// Docs: https://github.com/uber/uber-direct-sdk/blob/main/src/deliveries/openapi.yaml (List Deliveries)
import { z } from "zod";

export const PAGE_SIZE = 100;
export const MAX_PAGES = 20;

const pageSchema = z.object({ data: z.array(z.unknown()).max(1_000) });
const entrySchema = z.object({ id: z.string().min(1).max(200), external_id: z.string().max(300).nullish() });

export interface UberSearch {
  /** The list entry as Uber sent it, null when there was none. */
  readonly found: unknown;
  /** Every delivery of the account was read and compared. */
  readonly readToTheEnd: boolean;
}
export type ListPage = (query: Readonly<Record<string, string>>) => Promise<unknown>;

async function searchList(list: ListPage, externalId: string, filter: string | null): Promise<UberSearch> {
  const seen = new Set<string>();
  let clear = true;
  let offset = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const parsed = pageSchema.safeParse(await list({ ...(filter ? { filter } : {}), limit: String(PAGE_SIZE), offset: String(offset) }));
    if (!parsed.success) return { found: null, readToTheEnd: false };
    const { data } = parsed.data;
    if (data.length === 0) return { found: null, readToTheEnd: clear };
    const before = seen.size;
    for (const raw of data) {
      const entry = entrySchema.safeParse(raw);
      if (!entry.success) { clear = false; continue; }
      if (entry.data.external_id === externalId && !entry.data.id.startsWith("ret_")) return { found: raw, readToTheEnd: false };
      seen.add(entry.data.id);
    }
    if (seen.size === before) return { found: null, readToTheEnd: false };
    offset += data.length;
  }
  return { found: null, readToTheEnd: false };
}

export async function searchUberDelivery(list: ListPage, externalId: string): Promise<UberSearch> {
  const active = await searchList(list, externalId, "ongoing");
  return active.found ? active : searchList(list, externalId, null);
}
