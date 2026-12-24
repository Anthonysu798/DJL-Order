// Public surface of the credentials module (M11 plan §4.6–4.7).
export { openCredentials, revokeCredentials, rotateCredentials, sealCredentials, type CredentialsProvider, type SealInput } from "./credentials.ts";
export { credentialsRing } from "./credentialsKey.ts";
