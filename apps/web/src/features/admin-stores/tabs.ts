// Shared by the server page (reads ?status=) and the client list, so it lives outside the client component.
export const STORE_TABS = ["READY_FOR_REVIEW", "LIVE", "PAUSED", "SUSPENDED"] as const;
export type StoreTab = (typeof STORE_TABS)[number];
