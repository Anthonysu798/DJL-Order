// Plain names for the rows people ask about most: who is staff, sessions, the second step, the assistant (09 §1, §9a).
// The stored action is always shown too; one without a name here is shown by itself.
const NAMED = ["staff.grant", "staff.role", "staff.revoke", "session.revoke", "session.revoke_others", "auth.admin_session", "auth.sign_out", "mfa.code_wrong", "mfa.locked", "assistant.ask"] as const;
export type NamedAction = (typeof NAMED)[number];

export const namedAction = (action: string): NamedAction | null => NAMED.find((a) => a === action) ?? null;
