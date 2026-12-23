// Looks up store positions again before they are 30 days old (Google Maps Platform Service Specific Terms §6.3; 0046).
// The lookup runs outside any transaction. A store keeps its position when the lookup fails or points somewhere else than
// before: a restaurant doesn't move, so a jump is a wrong answer for a person to look at, not something to save.
import type { AddressQuery, GeocodedAddress } from "@maple/adapters";
import type { Clock } from "@maple/domain";
import type { Logger } from "@maple/observability";
import type { Pool } from "pg";
import { precisePoint } from "./storePlace.ts";

export interface StoreLocationDeps {
  /** app_system pool. */
  readonly pool: Pool;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly geocodeAddress: (q: AddressQuery) => Promise<GeocodedAddress | null>;
}

const REFRESH_AFTER_MS = 25 * 86_400_000;
const MAX_MOVE_M = 300;
const BATCH = 200;

interface Row { id: string; address_line1: string; city: string; province: string; postal_code: string; located_at: Date | null }

export async function refreshStoreLocations(deps: StoreLocationDeps): Promise<{ checked: number; changed: number; failed: number }> {
  const now = deps.clock.now();
  // Only positions that came from an address lookup: a postal-code centre or a reviewer's own check is not Google's point.
  const { rows } = await deps.pool.query<Row>(
    `SELECT id, address_line1, city, province, postal_code, located_at FROM stores
      WHERE status <> 'RETIRED' AND geocode_quality IN ('ROOFTOP', 'RANGE_INTERPOLATED') AND (located_at IS NULL OR located_at < $1)
      ORDER BY located_at NULLS FIRST LIMIT $2`, [new Date(now.getTime() - REFRESH_AFTER_MS), BATCH]);
  let changed = 0;
  let failed = 0;
  for (const s of rows) {
    const found = await deps.geocodeAddress({ line1: s.address_line1, city: s.city, province: s.province, postalCode: s.postal_code }).catch(() => null);
    const point = precisePoint(found, s.postal_code);
    // The address is compared again: the owner may have changed it while we were asking.
    const saved = point ? await deps.pool.query(
      `UPDATE stores SET location = ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography, geocode_quality = $4, located_at = $5, version = version + 1
        WHERE id = $1 AND address_line1 = $6 AND postal_code = $7
          AND ST_DWithin(location, ST_SetSRID(ST_MakePoint($2::float8, $3::float8), 4326)::geography, $8)`,
      [s.id, point.lng, point.lat, point.quality, now, s.address_line1, s.postal_code, MAX_MOVE_M]) : null;
    if (saved?.rowCount) changed += 1;
    else {
      failed += 1;
      deps.logger.error("stores.location.not_refreshed", { store_id: s.id, found: point !== null, last: s.located_at?.toISOString() ?? null });
    }
  }
  return { checked: rows.length, changed, failed };
}
