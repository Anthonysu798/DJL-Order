// Passkeys (WebAuthn level 3) with @simplewebauthn/server: https://simplewebauthn.dev/docs/packages/server
// User verification (face, fingerprint or device PIN) is always required, so one passkey is two factors: having the device
// and unlocking it. The browser binds every answer to our web address, which is what makes it safe against phishing.
import { createHmac } from "node:crypto";
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { challengeIsOurs, issueChallenge } from "./challenge.ts";

export { PASSKEY_CHALLENGE_TTL_MS } from "./challenge.ts";

/** SIGN_IN: a restaurant person's own sign-in. STAFF: the second step into DJL Order's console. Never interchangeable. */
export type PasskeyScope = "SIGN_IN" | "STAFF";
export interface RelyingParty { readonly origin: string; readonly name: string }
export interface KnownPasskey { readonly credentialId: string; readonly publicKey: Uint8Array; readonly signCount: number; readonly transports: readonly string[] }
export interface NewPasskey extends KnownPasskey { readonly challenge: string }
type Existing = readonly Pick<KnownPasskey, "credentialId" | "transports">[];
type Options = Record<string, unknown>;

export interface Passkeys {
  creationOptions(i: { scope: PasskeyScope; userId: string; userName: string; existing: Existing; now: Date }): Promise<Options>;
  /** `userId` null: whoever holds a passkey for this site. */
  requestOptions(i: { scope: PasskeyScope; userId: string | null; allow: Existing; now: Date }): Promise<Options>;
  /** null when anything about the answer is wrong; the reason never reaches the caller. */
  verifyCreation(i: { scope: PasskeyScope; userId: string; response: unknown; now: Date }): Promise<NewPasskey | null>;
  verifyAssertion(i: { scope: PasskeyScope; userId: string | null; response: unknown; passkey: KnownPasskey; now: Date }): Promise<{ signCount: number; challenge: string } | null>;
}

const TIMEOUT_MS = 120_000;
const ES256 = -7;
const EDDSA = -8;
const RS256 = -257;
const ALGORITHMS = [EDDSA, ES256, RS256];

const refs = (list: Existing) => list.map((p) => ({ id: p.credentialId, transports: [...p.transports] as AuthenticatorTransport[] }));

/** The library throws on every mismatch (origin, site, signature, counter). For us each is the same "no". */
async function orNull<T>(work: () => Promise<T | null>): Promise<T | null> {
  try { return await work(); } catch { return null; }
}

export function createPasskeys(pepper: Uint8Array, sites: Readonly<Record<PasskeyScope, RelyingParty>>): Passkeys {
  const rpId = (s: PasskeyScope) => new URL(sites[s].origin).hostname;
  const origin = (s: PasskeyScope) => new URL(sites[s].origin).origin;
  const binding = (scope: PasskeyScope, purpose: "create" | "use", userId: string | null) => `${scope}|${purpose}|${userId ?? "anyone"}`;
  /** What the device stores to tell accounts apart. Ours, opaque, and different per scope. */
  const handle = (scope: PasskeyScope, userId: string) => new Uint8Array(createHmac("sha256", pepper).update(`passkey-user\u0000${scope}\u0000${userId}`).digest());

  return {
    creationOptions: async ({ scope, userId, userName, existing, now }) => ({ ...await generateRegistrationOptions({
      rpName: sites[scope].name, rpID: rpId(scope), userID: handle(scope, userId), userName, userDisplayName: userName, timeout: TIMEOUT_MS, attestationType: "none",
      challenge: issueChallenge(pepper, binding(scope, "create", userId), now), excludeCredentials: refs(existing), supportedAlgorithmIDs: ALGORITHMS,
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
    }) }),
    requestOptions: async ({ scope, userId, allow, now }) => ({ ...await generateAuthenticationOptions({
      rpID: rpId(scope), timeout: TIMEOUT_MS, userVerification: "required", challenge: issueChallenge(pepper, binding(scope, "use", userId), now),
      ...(allow.length > 0 ? { allowCredentials: refs(allow) } : {}),
    }) }),
    verifyCreation: ({ scope, userId, response, now }) => orNull(async () => {
      let seen = "";
      const r = await verifyRegistrationResponse({
        response: response as RegistrationResponseJSON, expectedOrigin: origin(scope), expectedRPID: rpId(scope), requireUserVerification: true, supportedAlgorithmIDs: ALGORITHMS,
        expectedChallenge: (c) => { seen = c; return challengeIsOurs(pepper, binding(scope, "create", userId), c, now); },
      });
      if (!r.verified) return null;
      const { id, publicKey, counter, transports } = r.registrationInfo.credential;
      return { credentialId: id, publicKey, signCount: counter, transports: transports ?? [], challenge: seen };
    }),
    verifyAssertion: ({ scope, userId, response, passkey, now }) => orNull(async () => {
      let seen = "";
      const r = await verifyAuthenticationResponse({
        response: response as AuthenticationResponseJSON, expectedOrigin: origin(scope), expectedRPID: rpId(scope), requireUserVerification: true,
        credential: { id: passkey.credentialId, publicKey: new Uint8Array(passkey.publicKey), counter: passkey.signCount, transports: [...passkey.transports] as AuthenticatorTransport[] },
        expectedChallenge: (c) => { seen = c; return challengeIsOurs(pepper, binding(scope, "use", userId), c, now); },
      });
      return r.verified ? { signCount: r.authenticationInfo.newCounter, challenge: seen } : null;
    }),
  };
}
