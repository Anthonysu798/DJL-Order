// Opening and closing places (09 §3.4, EC-242): the province switch, a city's own switch, and the checklist a province
// needs before it opens. The rule itself is SQL place_open (access/place.ts), read inside each request's transaction, so
// a change here works on the next request. OPS may only make fewer places sell; only an ADMIN opens. Every change needs
// a fresh proof of the person and is audited; opening and closing also emails every ADMIN.
import {
  areaChecksFor, AppError, type AreaChange, type AreaCheckChange, type AreaCityChange, type AreaImpact, type AreaImpactQuery, type AreaList, type PlaceStatus,
} from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import type { PoolClient } from "pg";
import { enqueueEffect } from "../outbox/index.ts";
import { inSystemTx } from "../payments/index.ts";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "./adminAccess.ts";
import { identifyCity, readAreas, readImpact, type AreaDbRow } from "./areaRows.ts";

const STAFF = ["OPS", "ADMIN"] as const;

export async function listAreas(deps: AdminDeps, actor: AdminActor): Promise<AreaList> {
  allowRoles(actor, STAFF);
  return { areas: await inSystemTx(deps.pool, (tx) => readAreas(tx, deps.clock.now())), may_open: actor.role === "ADMIN" };
}

export async function areaImpact(deps: AdminDeps, actor: AdminActor, q: AreaImpactQuery): Promise<AreaImpact> {
  allowRoles(actor, STAFF);
  return inSystemTx(deps.pool, (tx) => readImpact(tx, q, deps.clock.now()));
}

/** Every change to a province or its cities waits for this row, so two people can't each act on what the other changed. */
async function lockProvince(tx: PoolClient, province: string): Promise<AreaDbRow> {
  const { rows } = await tx.query<AreaDbRow>(
    "SELECT province, city_key, city_name, status, city_rule, checklist, reason, changed_by, changed_at, version FROM service_areas WHERE province = $1 AND city_key = '' FOR UPDATE", [province]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "Place not found");
  return rows[0];
}

function assertVersion(current: number, expected: number): void {
  if (current !== expected) throw new AppError("REVISION_CONFLICT", "This place changed. Reload and try again.");
}

/** ADM-008: the same email as a switch. `key` names the page, `scope` the place. */
async function tellAdmins(tx: PoolClient, actor: AdminActor, opened: boolean, scope: string, now: Date): Promise<void> {
  await enqueueEffect(tx, {
    topic: "admin.alert", aggregateId: actor.userId, effectKey: `area:${scope}:${now.getTime()}`,
    payload: { template: opened ? "admin.switch_on" : "admin.switch_off", key: "/admin/areas", scope },
  });
}

async function change(deps: AdminDeps, actor: AdminActor, work: (tx: PoolClient, now: Date) => Promise<void>): Promise<AreaList> {
  allowRoles(actor, STAFF);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  return inSystemTx(deps.pool, async (tx) => {
    await work(tx, now);
    return { areas: await readAreas(tx, now), may_open: actor.role === "ADMIN" };
  });
}

export async function setProvince(deps: AdminDeps, actor: AdminActor, province: string, input: AreaChange): Promise<AreaList> {
  return change(deps, actor, async (tx, now) => {
    const was = await lockProvince(tx, province);
    const rule = input.city_rule ?? was.city_rule ?? "ALL";
    const opening = was.status === "CLOSED" && input.status === "OPEN";
    if (opening || (was.city_rule === "LISTED" && rule === "ALL")) allowRoles(actor, ["ADMIN"]);
    assertVersion(was.version, input.expected_version);
    const missing = areaChecksFor(province).filter((k) => !was.checklist[k]);
    if (opening && missing.length > 0) throw new AppError("INVALID_TRANSITION", "Finish this province's checklist first.", { reason: "CHECKLIST", missing });
    await tx.query("UPDATE service_areas SET status = $2, city_rule = $3, reason = $4, changed_by = $5, changed_at = $6, version = version + 1 WHERE province = $1 AND city_key = ''",
      [province, input.status, rule, input.reason, actor.userId, now]);
    await writeAudit(tx, actor, {
      action: "area.province", targetKind: "area", targetId: province, before: { status: was.status, city_rule: was.city_rule }, after: { status: input.status, city_rule: rule }, reason: input.reason, now,
    });
    const open = input.status === "OPEN";
    if (was.status === input.status && !(open && was.city_rule !== rule)) return; // nothing sells that didn't, or the other way round
    await tellAdmins(tx, actor, opening || (open && rule === "ALL"), `PROVINCE ${province}${open && rule === "LISTED" ? " (LISTED)" : ""}`, now);
  });
}

/** A restaurant may have typed this name: no dots or slashes, so it can't become a link in the email. */
const plain = (name: string) => name.replace(/[^\p{L}\p{M}\p{N}'’-]+/gu, " ").trim();

/** A city's own switch. Opening one in a closed province is allowed: it sells only once the province opens too. */
export async function setCity(deps: AdminDeps, actor: AdminActor, province: string, input: AreaCityChange): Promise<AreaList> {
  return change(deps, actor, async (tx, now) => {
    if (input.status === "OPEN") allowRoles(actor, ["ADMIN"]);
    await lockProvince(tx, province);
    const city = await identifyCity(tx, province, input.city);
    assertVersion(city.version, input.expected_version);
    const before = (await tx.query<{ status: PlaceStatus }>("SELECT status FROM service_areas WHERE province = $1 AND city_key = $2", [province, city.key])).rows[0] ?? null;
    await tx.query(
      `INSERT INTO service_areas (id, province, city_key, city_name, status, reason, changed_by, changed_at, version) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 1)
       ON CONFLICT (province, city_key) DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, changed_by = EXCLUDED.changed_by, changed_at = EXCLUDED.changed_at, version = service_areas.version + 1`,
      [uuidv7(now.getTime()), province, city.key, city.name, input.status, input.reason, actor.userId, now]);
    await writeAudit(tx, actor, { action: "area.city", targetKind: "area", targetId: `${province}:${city.key}`, before, after: { status: input.status }, reason: input.reason, now });
    await tellAdmins(tx, actor, input.status === "OPEN", `CITY ${plain(city.name)}, ${province}`, now);
  });
}

/** A tick stands for a sign-off that is on paper, so it is an ADMIN's, with a note saying where. An open province keeps
 *  all its ticks: close it first to take one back. */
export async function setAreaCheck(deps: AdminDeps, actor: AdminActor, province: string, input: AreaCheckChange): Promise<AreaList> {
  return change(deps, actor, async (tx, now) => {
    allowRoles(actor, ["ADMIN"]);
    const was = await lockProvince(tx, province);
    assertVersion(was.version, input.expected_version);
    if (!areaChecksFor(province).includes(input.key)) throw new AppError("VALIDATION_FAILED", "This check isn't part of that province's list", { fields: [{ path: "key", code: "invalid" }] });
    if (was.status === "OPEN" && !input.done) throw new AppError("INVALID_TRANSITION", "Close this province before taking a check back.", { reason: "PLACE_OPEN" });
    const { [input.key]: old, ...others } = was.checklist;
    const checklist = input.done ? { ...others, [input.key]: { by: actor.userId, at: now.toISOString() } } : others;
    await tx.query("UPDATE service_areas SET checklist = $2, version = version + 1 WHERE province = $1 AND city_key = ''", [province, JSON.stringify(checklist)]);
    await writeAudit(tx, actor, {
      action: "area.check", targetKind: "area", targetId: province, before: { [input.key]: old !== undefined }, after: { [input.key]: input.done }, reason: input.reason, now,
    });
  });
}
