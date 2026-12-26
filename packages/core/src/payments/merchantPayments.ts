// "Get paid" (04 §2, MRC-010): the owner connects a Stripe account (Accounts v2, the restaurant is merchant of record),
// finishes onboarding in Connect embedded components, and we read card_payments readiness. Owner only; creating the
// account moves money later, so it needs a recent sign-in (AGENTS §5 step-up ≤ 10 min). Provider calls run outside
// any transaction; the account create uses a deterministic idempotency key so a double click makes one account.
import type { EmbeddedComponentName } from "@maple/adapters";
import { AppError, type AccountSessionResponse, type PaymentsReadinessView } from "@maple/contracts";
import { withActor } from "@maple/db";
import type { PoolClient } from "pg";
import { merchantDbContext, requireRole, type MerchantActor } from "../access/index.ts";
import type { CommerceDeps } from "../cart/index.ts";

export const PAYMENTS_RECENT_AUTH_MS = 10 * 60_000;
const READINESS_CACHE_MS = 60_000;

type Deps = Pick<CommerceDeps, "pool" | "clock" | "payments" | "env">;

interface AccountRow {
  merchant_id: string; account_id: string; provider: "stripe" | "mock"; card_payments_status: string;
  requirements_due: string[]; readiness_checked_at: Date | null;
}

async function merchantFor(tx: PoolClient, storeId: string): Promise<{ merchantId: string; name: string; email: string }> {
  const { rows } = await tx.query<{ merchant_id: string; operating_name: string; contact_email: string }>(
    "SELECT s.merchant_id, m.operating_name, m.contact_email FROM stores s JOIN merchants m ON m.id = s.merchant_id WHERE s.id = $1", [storeId]);
  const row = rows[0];
  if (!row) throw new AppError("NOT_FOUND", "Store not found");
  return { merchantId: row.merchant_id, name: row.operating_name, email: row.contact_email };
}

async function accountRow(tx: PoolClient, merchantId: string): Promise<AccountRow | null> {
  const { rows } = await tx.query<AccountRow>(
    `SELECT merchant_id, account_id, provider, card_payments_status, requirements_due, readiness_checked_at
     FROM stripe_accounts WHERE merchant_id = $1`, [merchantId]);
  return rows[0] ?? null;
}

function view(deps: Deps, row: AccountRow | null): PaymentsReadinessView {
  if (!row) return { provider: deps.payments.provider, connected: false, card_payments: "none", requirements_due: [] };
  const s = row.card_payments_status;
  return {
    provider: row.provider, connected: true,
    card_payments: s === "active" || s === "pending" ? s : "inactive",
    requirements_due: row.requirements_due.slice(0, 100).map((r) => r.slice(0, 120)),
  };
}

function ownerTx<T>(deps: Deps, actor: MerchantActor, storeId: string, fn: (tx: PoolClient) => Promise<T>): Promise<T> {
  requireRole(actor, storeId, "OWNER");
  return withActor(deps.pool, merchantDbContext(actor), fn);
}

/** Reads readiness; refreshes from the provider at most once a minute (webhooks refresh it in between). */
export async function getPaymentsReadiness(deps: Deps, actor: MerchantActor, storeId: string): Promise<PaymentsReadinessView> {
  const now = deps.clock.now();
  const { merchantId, row } = await ownerTx(deps, actor, storeId, async (tx) => {
    const m = await merchantFor(tx, storeId);
    return { merchantId: m.merchantId, row: await accountRow(tx, m.merchantId) };
  });
  if (!row || (row.readiness_checked_at && now.getTime() - row.readiness_checked_at.getTime() < READINESS_CACHE_MS)) return view(deps, row);
  if (row.provider !== deps.payments.provider) return view(deps, row); // an account from the other adapter: never call across
  const live = await deps.payments.accountReadiness(row.account_id);
  const status = live.cardPayments === "none" ? "inactive" : live.cardPayments;
  const updated = await ownerTx(deps, actor, storeId, async (tx) => {
    await tx.query(
      `UPDATE stripe_accounts SET card_payments_status = $2, requirements_due = $3, readiness_checked_at = $4, updated_at = $4 WHERE merchant_id = $1`,
      [merchantId, status, JSON.stringify(live.requirementsDue), now]);
    return accountRow(tx, merchantId);
  });
  return view(deps, updated);
}

/** Creates (or returns) the merchant's connected account. Idempotent per merchant. */
export async function connectPayments(deps: Deps, actor: MerchantActor, storeId: string, recentAuthAt: Date | null): Promise<PaymentsReadinessView> {
  const now = deps.clock.now();
  if (!recentAuthAt || now.getTime() - recentAuthAt.getTime() > PAYMENTS_RECENT_AUTH_MS) {
    throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
  }
  const m = await ownerTx(deps, actor, storeId, async (tx) => {
    const found = await merchantFor(tx, storeId);
    return { ...found, existing: await accountRow(tx, found.merchantId) };
  });
  if (m.existing) return view(deps, m.existing);
  const { accountId } = await deps.payments.createConnectedAccount(
    { merchantId: m.merchantId, displayName: m.name, contactEmail: m.email }, `acct:${m.merchantId}:${deps.payments.provider}`);
  const row = await ownerTx(deps, actor, storeId, async (tx) => {
    await tx.query(
      `INSERT INTO stripe_accounts (merchant_id, account_id, provider, livemode, card_payments_status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 'pending', $5, $5) ON CONFLICT (merchant_id) DO NOTHING`,
      [m.merchantId, accountId, deps.payments.provider, deps.payments.provider === "stripe" && deps.env === "production", now]);
    return accountRow(tx, m.merchantId);
  });
  return view(deps, row);
}

/** Components that can change where money goes (bank account, payout schedule): AGENTS §5 step-up ≤ 10 min (review L3). The
 *  onboarding form takes a bank account too (08 §10). Whether the
 *  notification banner should too is the owner's call (docs/security/redteam-2026-12-integrations.md §6). */
const MONEY_COMPONENTS: ReadonlySet<EmbeddedComponentName> = new Set(["payouts", "account_management", "account_onboarding"]);

/** A short-lived client secret for Connect embedded components (onboarding, payouts, disputes…). */
export async function createPaymentsSession(
  deps: Deps, actor: MerchantActor, storeId: string, components: readonly EmbeddedComponentName[], recentAuthAt: Date | null,
): Promise<AccountSessionResponse> {
  const now = deps.clock.now();
  const fresh = recentAuthAt !== null && now.getTime() - recentAuthAt.getTime() <= PAYMENTS_RECENT_AUTH_MS;
  if (!fresh && components.some((c) => MONEY_COMPONENTS.has(c))) {
    throw new AppError("STEP_UP_REQUIRED", "For your security, confirm it's you with a new code first.");
  }
  const row = await ownerTx(deps, actor, storeId, async (tx) => accountRow(tx, (await merchantFor(tx, storeId)).merchantId));
  if (!row) throw new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "Connect payments first.");
  if (row.provider !== deps.payments.provider) throw new AppError("MERCHANT_PAYMENTS_UNAVAILABLE", "This account belongs to another payments mode.");
  const { clientSecret } = await deps.payments.createAccountSession(row.account_id, components);
  return { provider: row.provider, client_secret: clientSecret, publishable_key: deps.payments.publishableKey };
}
