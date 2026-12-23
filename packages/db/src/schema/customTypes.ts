// Column types drizzle-kit cannot introspect. scripts/pull-schema.mjs rewrites `unknown(...)` to these.
import { customType } from "drizzle-orm/pg-core";

/** Encrypted or hashed bytes (envelope-encrypted PII, HMACs). Never logged. */
export const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({ dataType: () => "bytea" });
/** PostGIS geography as EWKB hex/EWKT text; parse at the edge, never compute distances in JS. */
export const geography = customType<{ data: string }>({ dataType: () => "geography" });
/** Search document; written only by the database. */
export const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });
