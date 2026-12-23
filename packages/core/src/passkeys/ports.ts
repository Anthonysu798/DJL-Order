// What passkeys need from the outside; implemented by @maple/auth (core may not import it).
export type PasskeyScope = "SIGN_IN" | "STAFF";
export interface KnownPasskey { readonly credentialId: string; readonly publicKey: Uint8Array; readonly signCount: number; readonly transports: readonly string[] }
export interface NewPasskey extends KnownPasskey { readonly challenge: string }
type Existing = readonly Pick<KnownPasskey, "credentialId" | "transports">[];

export interface PasskeyCrypto {
  creationOptions(i: { scope: PasskeyScope; userId: string; userName: string; existing: Existing; now: Date }): Promise<Record<string, unknown>>;
  requestOptions(i: { scope: PasskeyScope; userId: string | null; allow: Existing; now: Date }): Promise<Record<string, unknown>>;
  verifyCreation(i: { scope: PasskeyScope; userId: string; response: unknown; now: Date }): Promise<NewPasskey | null>;
  verifyAssertion(i: { scope: PasskeyScope; userId: string | null; response: unknown; passkey: KnownPasskey; now: Date }): Promise<{ signCount: number; challenge: string } | null>;
}
