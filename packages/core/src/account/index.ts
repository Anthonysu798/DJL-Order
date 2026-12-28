// Public surface of the account module (07 UX-008).
export { ACCOUNT_RECENT_AUTH_MS, assertRecent as assertRecentSignIn, DELETION_DAYS, exportAccount, getAccount, requestDeletion } from "./account.ts";
export { personalCopy, type PersonalCopyDeps } from "./personalCopy.ts";
export { recordCheckoutConsent, setMarketingConsent } from "./marketingConsent.ts";
