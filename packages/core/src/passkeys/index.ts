// Public surface of the passkeys module (SEC-014, SEC-015).
export { insertPasskey, listPasskeyRows, passkeyRefused, spendChallenge, toWire, touchPasskey, type PasskeyDbRow } from "./passkeyRows.ts";
export { addPasskey, listPasskeys, removePasskey, startPasskey, sweepPasskeyChallenges, type PasskeyDeps, type PasskeyOwner } from "./managePasskeys.ts";
export { passkeySignInOptions, signInWithPasskey } from "./signInWithPasskey.ts";
export type { KnownPasskey, NewPasskey, PasskeyCrypto, PasskeyScope } from "./ports.ts";
