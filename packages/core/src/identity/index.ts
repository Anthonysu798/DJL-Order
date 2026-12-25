// Public surface of the identity module: passwordless sign-in, web sessions, merchant access.
export { startSignIn, type StartSignInInput, type StartSignInResult } from "./startSignIn.ts";
export { verifySignIn, type VerifySignInInput, type VerifySignInResult } from "./verifySignIn.ts";
export type { SignUpProfileInput } from "./signUpUser.ts";
export { openSession, type OpenedSession } from "./openSession.ts";
export { cleanIp, type SessionDevice } from "./sessionDevice.ts";
export { ADMIN_IDLE_MS, endSession, resolveSession, type ActiveSession, type ResolveOptions } from "./session.ts";
export { loadMerchantAccess, type MerchantAccess, type MerchantStoreAccess } from "./merchantAccess.ts";
export type { AuthCrypto, CodeSender, IdentityDeps, IdentityPolicy, SessionKind } from "./ports.ts";
export { resolveLinkedUser, type LinkedUser } from "./linkedUser.ts";
export { isReviewer, reviewerIn } from "./reviewer.ts";
export { setUserLocale } from "./userLocale.ts";
