/** WorkOS's id of one attempt, as it stands in the address (06 §11). Anything else is not passed on. */
export const externalIdOf = (raw: string | readonly string[] | undefined): string | null => (typeof raw === "string" && /^[A-Za-z0-9_-]{8,128}$/.test(raw) ? raw : null);
