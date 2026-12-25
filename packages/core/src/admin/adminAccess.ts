// Platform roles (09 §1). Admin reads and writes run on the system pool (no RLS) — that bypass is allowed only
// through these audited admin services (AGENTS §5). Outside local/ci a role without MFA enrolment does not count.
import { AppError } from "@maple/contracts";
import type { PoolClient } from "pg";
import type { SystemPaymentsDeps } from "../payments/index.ts";

export type PlatformRole = "SUPPORT" | "OPS" | "FINANCE" | "ADMIN";

export interface AdminActor {
  readonly userId: string;
  readonly role: PlatformRole;
  readonly requestId: string;
  readonly ip: string | null;
  /** When this session last proved the user (sign-in or step-up); money-affecting actions need it ≤ 5 min (ADM-001). */
  readonly recentAuthAt: Date | null;
}

export type SessionKindForAdmin = "CUSTOMER" | "MERCHANT" | "ADMIN" | "DEVICE";
export const ADMIN_RECENT_AUTH_MS = 5 * 60_000;

/** Outside local/ci only an ADMIN session (issued after a passkey/TOTP check, M6+) reaches admin; an email-OTP
 *  customer, merchant or device session never does, even for a user who holds a platform role (09 §1). */
export function sessionMayUseAdmin(deps: AdminDeps, kind: SessionKindForAdmin): boolean {
  return kind === "ADMIN" || (!deps.requireMfa && kind !== "DEVICE");
}

export function assertRecentAdminAuth(actor: AdminActor, now: Date): void {
  if (!actor.recentAuthAt || now.getTime() - actor.recentAuthAt.getTime() > ADMIN_RECENT_AUTH_MS) {
    throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you again first.");
  }
}

export interface AdminDeps extends SystemPaymentsDeps {
  /** True outside local/ci: `platform_roles.mfa_enrolled_at` must be set (09 §1, passkey enrolment). */
  readonly requireMfa: boolean;
}

/** The person's role and whether a second step is set up. A revoked role is no role. */
async function readRole(deps: Pick<AdminDeps, "pool">, userId: string): Promise<{ role: PlatformRole; enrolled: boolean } | null> {
  const { rows } = await deps.pool.query<{ role: PlatformRole; mfa_enrolled_at: Date | null }>(
    "SELECT role, mfa_enrolled_at FROM platform_roles WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
  return rows[0] ? { role: rows[0].role, enrolled: rows[0].mfa_enrolled_at !== null } : null;
}

export async function loadAdminRole(deps: AdminDeps, userId: string): Promise<PlatformRole | null> {
  const r = await readRole(deps, userId);
  if (!r || (deps.requireMfa && !r.enrolled)) return null;
  return r.role;
}

/** Whether the person is staff at all, before the second step counts: enough for GET /v1/admin/me and /v1/admin/mfa/*. */
export async function loadStaffRole(deps: Pick<AdminDeps, "pool">, userId: string): Promise<PlatformRole | null> {
  return (await readRole(deps, userId))?.role ?? null;
}

export function allowRoles(actor: AdminActor, roles: readonly PlatformRole[]): void {
  if (!roles.includes(actor.role)) throw new AppError("ROLE_NOT_ALLOWED", "Your role cannot do this");
}

/** Nobody decides about a business they belong to, whatever their staff role (checking its licence, lifting its stop). */
export async function assertNotOwnBusiness(tx: PoolClient, actor: AdminActor, storeId: string): Promise<void> {
  const { rowCount } = await tx.query(
    "SELECT 1 FROM merchant_members mm JOIN stores s ON s.merchant_id = mm.merchant_id WHERE s.id = $1 AND mm.user_id = $2 AND mm.revoked_at IS NULL", [storeId, actor.userId]);
  if (rowCount) throw new AppError("INVALID_TRANSITION", "You belong to this restaurant. Someone else has to decide.", { reason: "COSIGN_REQUIRED" });
}

export const ADMIN_WRITES_PER_MINUTE = 60;

/** Every admin write is audited in the same transaction as the change (09 §1). `before`/`after` hold no PII. Over the
 *  per-person write limit (09 §12) it throws, which rolls the change back too. */
export async function writeAudit(tx: PoolClient, actor: AdminActor, a: {
  action: string; targetKind: string; targetId: string; before: unknown; after: unknown; reason: string | null; now: Date;
}): Promise<void> {
  const recent = await tx.query<{ n: number }>("SELECT count(*)::int AS n FROM audit_log WHERE actor_kind = 'ADMIN' AND actor_id = $1 AND occurred_at > $2",
    [actor.userId, new Date(a.now.getTime() - 60_000)]);
  if ((recent.rows[0]?.n ?? 0) >= ADMIN_WRITES_PER_MINUTE) throw new AppError("RATE_LIMITED", "Too many changes. Wait a minute.", { retry_after_s: 60 });
  await tx.query(
    `INSERT INTO audit_log (occurred_at, actor_kind, actor_id, actor_ip, channel, action, target_kind, target_id, before, after, reason, request_id)
     VALUES ($1, 'ADMIN', $2, $3, 'admin', $4, $5, $6, $7, $8, $9, $10)`,
    [a.now, actor.userId, actor.ip, a.action, a.targetKind, a.targetId, JSON.stringify(a.before), JSON.stringify(a.after), a.reason, actor.requestId]);
}
