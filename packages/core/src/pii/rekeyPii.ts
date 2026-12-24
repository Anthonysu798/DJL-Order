// Re-encrypts every stored personal detail with the new PII key (SEC-022, runbook leaked-key). It finds the columns by
// their type and `_enc` name, so a column added later can't be forgotten. Run as the table owner while api, mcp and
// worker already hold both keys; safe to stop and run again, and safe while orders come in.
import type { Pool, PoolClient } from "pg";
import { decryptBytes, encryptBytes, isCurrent } from "./piiCipher.ts";

export interface RekeyColumn { readonly column: string; readonly changed: number; readonly current: number; /** Neither key opens these: left alone. */ readonly unreadable: number }
export interface RekeyOptions { /** Count only, change nothing. */ readonly checkOnly?: boolean; readonly batch?: number }
interface Target { readonly table: string; readonly column: string; readonly many: boolean; readonly pk: string; /** From the catalog: uuid, or bytea for the hashes some short-lived rows are found by. */ readonly pkType: string; readonly versioned: boolean; readonly writeOnce: boolean }
type Sealed = Buffer | Buffer[];

const TARGETS = `
  SELECT c.relname AS "table", a.attname AS "column", a.atttypid = 'bytea[]'::regtype AS many, k.attname AS pk, format_type(k.atttypid, k.atttypmod) AS "pkType",
    EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'version_bump') AS versioned,
    EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'append_only') AS "writeOnce"
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid AND c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace
  JOIN pg_index i ON i.indrelid = c.oid AND i.indisprimary AND i.indnkeyatts = 1
  JOIN pg_attribute k ON k.attrelid = c.oid AND k.attnum = i.indkey[0]
  WHERE a.attname LIKE '%\\_enc' AND NOT a.attisdropped AND a.atttypid IN ('bytea'::regtype, 'bytea[]'::regtype)
  ORDER BY 1, 2`;

const each = <T>(v: Sealed, fn: (b: Buffer) => T): T[] => (Array.isArray(v) ? v : [v]).map(fn);

function reseal(ring: Uint8Array, v: Sealed): Sealed | "current" | "unreadable" {
  if (each(v, (b) => isCurrent(ring, b)).every(Boolean)) return "current";
  try {
    const out = each(v, (b) => encryptBytes(ring, decryptBytes(ring, b)));
    return Array.isArray(v) ? out : (out[0] ?? "unreadable");
  } catch { return "unreadable"; }
}

/** Only the ciphertext changes, and only if nobody else changed it since it was read. */
async function store(tx: PoolClient, t: Target, id: string, next: Sealed, before: Sealed): Promise<void> {
  await tx.query(`UPDATE "${t.table}" SET "${t.column}" = $2${t.versioned ? ", version = version + 1" : ""} WHERE "${t.pk}" = $1 AND "${t.column}" = $3`, [id, next, before]);
}

async function rekeyBatch(pool: Pool, ring: Uint8Array, t: Target, after: string | null, size: number, checkOnly: boolean) {
  const tx = await pool.connect();
  try {
    await tx.query("BEGIN");
    await tx.query("SET LOCAL lock_timeout = '5s'");
    const { rows } = await tx.query<{ id: string; sealed: Sealed }>(
      `SELECT "${t.pk}"::text AS id, "${t.column}" AS sealed FROM "${t.table}" WHERE "${t.column}" IS NOT NULL AND ($1::${t.pkType} IS NULL OR "${t.pk}" > $1::${t.pkType}) ORDER BY "${t.pk}" LIMIT $2`, [after, size]);
    const tally = { changed: 0, current: 0, unreadable: 0 };
    const work = rows.flatMap((r) => {
      const next = reseal(ring, r.sealed);
      if (next === "current" || next === "unreadable") { tally[next] += 1; return []; }
      tally.changed += 1;
      return [{ id: r.id, next, before: r.sealed }];
    });
    if (work.length > 0 && !checkOnly) {
      // A quote is written once (01 §3.2) and stays so: the guard is lifted inside this transaction only, for its owner.
      if (t.writeOnce) await tx.query(`ALTER TABLE "${t.table}" DISABLE TRIGGER append_only`);
      for (const w of work) await store(tx, t, w.id, w.next, w.before);
      if (t.writeOnce) await tx.query(`ALTER TABLE "${t.table}" ENABLE TRIGGER append_only`);
    }
    await tx.query("COMMIT");
    return { ...tally, last: rows.length === size ? (rows.at(-1)?.id ?? null) : null };
  } catch (error) {
    await tx.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally { tx.release(); }
}

export async function rekeyPii(pool: Pool, ring: Uint8Array, options: RekeyOptions = {}): Promise<RekeyColumn[]> {
  if (ring.length !== 64) throw new Error("Give both keys: the new one and the one it replaces");
  const { rows: targets } = await pool.query<Target>(TARGETS);
  const report: RekeyColumn[] = [];
  for (const t of targets) {
    // Under row security a wrong login would see no rows and report success.
    const { rows } = await pool.query<{ filtered: boolean }>("SELECT row_security_active($1::regclass) AS filtered", [t.table]);
    if (rows[0]?.filtered !== false) throw new Error("Run this as the table owner (MIGRATION_DATABASE_URL)");
    const sum = { changed: 0, current: 0, unreadable: 0 };
    let after: string | null = null;
    do {
      const b = await rekeyBatch(pool, ring, t, after, options.batch ?? 200, options.checkOnly ?? false);
      sum.changed += b.changed; sum.current += b.current; sum.unreadable += b.unreadable;
      after = b.last;
    } while (after);
    report.push({ column: `${t.table}.${t.column}`, ...sum });
  }
  return report;
}
