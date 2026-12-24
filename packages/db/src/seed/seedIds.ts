// Fixed seed ids so `pnpm db:seed` is idempotent (ON CONFLICT DO NOTHING) and tests can refer to them.
export const seedId = (n: number): string => `00000000-0000-7000-8000-${String(n).padStart(12, "0")}`;

export const SEED = {
  alice: seedId(1), bob: seedId(2), owner: seedId(3), staff: seedId(4), admin: seedId(5), ops: seedId(6),
  support: seedId(7), manager: seedId(8), reviewer: seedId(9), phoOwner: seedId(12), sliceOwner: seedId(13),
  chatime: seedId(100), bobaLab: seedId(101), bobaMenu: seedId(102), defaultFee: seedId(103),
} as const;
