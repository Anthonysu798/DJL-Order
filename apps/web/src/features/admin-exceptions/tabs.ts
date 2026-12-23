// Shared by the server page (reads ?status=) and the client list, so it lives outside the client component.
export const EXCEPTION_TABS = ["OPEN", "RESOLVED", "ALL"] as const;
export type ExceptionTab = (typeof EXCEPTION_TABS)[number];
