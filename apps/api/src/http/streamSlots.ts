// Concurrent-stream caps for SSE (M5 security review M1). Each open stream polls the database, so one credential must
// not be able to open hundreds of them and starve checkout. Counts are per API instance; with N instances the real
// cap is N × the limit, which is still bounded (the Redis limiter in M6 can make it global).
export interface StreamSlots {
  /** Takes a slot for (user, store); returns a release function, or null when a cap is reached. */
  acquire(userId: string, storeId: string): (() => void) | null;
}

export function createStreamSlots(limits: { perUser: number; perStore: number }): StreamSlots {
  const byUser = new Map<string, number>();
  const byStore = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string, d: number) => {
    const v = (m.get(k) ?? 0) + d;
    if (v <= 0) m.delete(k);
    else m.set(k, v);
  };
  return {
    acquire(userId, storeId) {
      if ((byUser.get(userId) ?? 0) >= limits.perUser || (byStore.get(storeId) ?? 0) >= limits.perStore) return null;
      bump(byUser, userId, 1);
      bump(byStore, storeId, 1);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        bump(byUser, userId, -1);
        bump(byStore, storeId, -1);
      };
    },
  };
}
