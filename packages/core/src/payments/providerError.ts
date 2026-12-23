// Core may only type-import adapters (docs/CODEBASE.md), so provider errors are recognised by shape, not by class.
import type { PaymentsErrorKind } from "@maple/adapters";

export interface ProviderErrorLike {
  readonly kind: PaymentsErrorKind;
  readonly providerCode: string | null;
}

export function asProviderError(error: unknown): ProviderErrorLike | null {
  if (typeof error !== "object" || error === null) return null;
  const e = error as { name?: unknown; kind?: unknown; providerCode?: unknown };
  if (e.name !== "PaymentsProviderError" || typeof e.kind !== "string") return null;
  return { kind: e.kind as PaymentsErrorKind, providerCode: typeof e.providerCode === "string" ? e.providerCode : null };
}
