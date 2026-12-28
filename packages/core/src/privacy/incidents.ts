// The register of privacy incidents (10 §5, OPS-R11). ADMIN only, with a fresh code, every step on the audit log. Nothing is ever
// deleted here: PIPEDA wants each record kept for 24 months, and closing one waits until the questions the law asks are answered.
import { AppError, type IncidentAction, type IncidentBody, type IncidentRow, type Incidents } from "@maple/contracts";
import { uuidv7 } from "@maple/db";
import { allowRoles, assertRecentAdminAuth, writeAudit, type AdminActor, type AdminDeps } from "../admin/index.ts";
import { inSystemTx } from "../payments/index.ts";

const KEEP_MONTHS = 24;
interface Row {
  id: string; detected_at: Date; severity: IncidentRow["severity"]; description: string; personal_info_involved: boolean; rrosh: boolean | null; affected_count: number | null;
  regulator_notified_at: Date | null; individuals_notified_at: Date | null; closed_at: Date | null;
}
const COLUMNS = "id, detected_at, severity, description, personal_info_involved, rrosh, affected_count, regulator_notified_at, individuals_notified_at, closed_at";
const iso = (d: Date | null) => d?.toISOString() ?? null;

function keepUntil(r: Row): string {
  const until = new Date(r.detected_at);
  until.setUTCMonth(until.getUTCMonth() + KEEP_MONTHS);
  return until.toISOString();
}

export async function listIncidents(deps: AdminDeps, actor: AdminActor): Promise<Incidents> {
  allowRoles(actor, ["ADMIN"]);
  const { rows } = await deps.pool.query<Row>(`SELECT ${COLUMNS} FROM security_incidents ORDER BY closed_at IS NOT NULL, detected_at DESC LIMIT 200`);
  return {
    incidents: rows.map((r) => ({
      id: r.id, detected_at: r.detected_at.toISOString(), severity: r.severity, description: r.description, personal_info_involved: r.personal_info_involved, harm: r.rrosh,
      affected_count: r.affected_count, regulator_told_at: iso(r.regulator_notified_at), people_told_at: iso(r.individuals_notified_at), closed_at: iso(r.closed_at), keep_until: keepUntil(r),
    })),
  };
}

export async function recordIncident(deps: AdminDeps, actor: AdminActor, body: IncidentBody): Promise<Incidents> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  if (new Date(body.detected_at) > now) throw new AppError("VALIDATION_FAILED", "It can't have been noticed in the future", { fields: [{ path: "detected_at", code: "too_late" }] });
  await inSystemTx(deps.pool, async (tx) => {
    const id = uuidv7(now.getTime());
    await tx.query("INSERT INTO security_incidents (id, detected_at, severity, personal_info_involved, description, affected_count) VALUES ($1, $2, $3, $4, $5, $6)",
      [id, body.detected_at, body.severity, body.personal_info_involved, body.description, body.affected_count]);
    await writeAudit(tx, actor, { action: "incident.record", targetKind: "security_incident", targetId: id, before: null,
      after: { severity: body.severity, personal_info_involved: body.personal_info_involved, affected_count: body.affected_count }, reason: "Recorded in the register", now });
  });
  return listIncidents(deps, actor);
}

/** What the law still asks before a record may be closed (PIPEDA s. 10.1: report and tell people where there is a real risk of harm). */
function openQuestion(r: Row): "HARM" | "REGULATOR" | "PEOPLE" | null {
  if (!r.personal_info_involved) return null;
  if (r.rrosh === null) return "HARM";
  if (!r.rrosh) return null;
  return !r.regulator_notified_at ? "REGULATOR" : !r.individuals_notified_at ? "PEOPLE" : null;
}

const SET: Readonly<Record<IncidentAction["action"], string>> = {
  harm_yes: "rrosh = true, personal_info_involved = true", harm_no: "rrosh = false", regulator_told: "regulator_notified_at = $2", people_told: "individuals_notified_at = $2", close: "closed_at = $2",
};

export async function actOnIncident(deps: AdminDeps, actor: AdminActor, id: string, a: IncidentAction): Promise<Incidents> {
  allowRoles(actor, ["ADMIN"]);
  const now = deps.clock.now();
  assertRecentAdminAuth(actor, now);
  await inSystemTx(deps.pool, async (tx) => {
    const r = (await tx.query<Row>(`SELECT ${COLUMNS} FROM security_incidents WHERE id = $1 FOR UPDATE`, [id])).rows[0];
    if (!r) throw new AppError("NOT_FOUND", "Incident not found");
    if (r.closed_at) throw new AppError("INVALID_TRANSITION", "This incident is closed", { reason: "CLOSED" });
    const missing = a.action === "close" ? openQuestion(r) : null;
    if (missing) throw new AppError("INVALID_TRANSITION", "Answer the open question first", { reason: missing });
    await tx.query(`UPDATE security_incidents SET ${SET[a.action]} WHERE id = $1 AND $2::timestamptz IS NOT NULL`, [id, now]);
    await writeAudit(tx, actor, { action: `incident.${a.action}`, targetKind: "security_incident", targetId: id, before: { harm: r.rrosh }, after: { step: a.action }, reason: a.reason, now });
  });
  return listIncidents(deps, actor);
}
