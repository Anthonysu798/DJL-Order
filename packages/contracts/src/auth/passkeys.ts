// Passkeys (WebAuthn): what the browser sends back, as JSON (https://www.w3.org/TR/webauthn-3/#sctn-parseCreationOptionsFromJSON).
// Shape and size are checked here; the cryptography is checked by @maple/auth.
import { z } from "zod";

const B64 = (max: number) => z.string().min(1).max(max).regex(/^[A-Za-z0-9_-]+$/);
const CredentialId = B64(1400).min(16);
const Extensions = z.record(z.string().max(60), z.unknown()).refine((r) => Object.keys(r).length <= 20, "Too many extensions");
const Attachment = z.enum(["platform", "cross-platform"]).nullish();

export const PasskeyCreated = z.strictObject({
  id: CredentialId, rawId: CredentialId, type: z.literal("public-key"), authenticatorAttachment: Attachment, clientExtensionResults: Extensions,
  response: z.strictObject({
    clientDataJSON: B64(4_000), attestationObject: B64(20_000), authenticatorData: B64(8_000).optional(), publicKey: B64(6_000).nullish(),
    publicKeyAlgorithm: z.number().int().optional(), transports: z.array(z.string().max(30)).max(10).optional(),
  }),
}).refine((c) => c.id === c.rawId, "id and rawId differ");
export type PasskeyCreated = z.infer<typeof PasskeyCreated>;

export const PasskeyUsed = z.strictObject({
  id: CredentialId, rawId: CredentialId, type: z.literal("public-key"), authenticatorAttachment: Attachment, clientExtensionResults: Extensions,
  response: z.strictObject({ clientDataJSON: B64(4_000), authenticatorData: B64(4_000), signature: B64(4_000), userHandle: B64(100).nullish() }),
}).refine((c) => c.id === c.rawId, "id and rawId differ");
export type PasskeyUsed = z.infer<typeof PasskeyUsed>;

/** Passed as is to the browser: PublicKeyCredentialCreationOptionsJSON or PublicKeyCredentialRequestOptionsJSON. */
export const PasskeyOptions = z.strictObject({ options: z.record(z.string(), z.unknown()) });
export type PasskeyOptions = z.infer<typeof PasskeyOptions>;
/** The person's own name for it ("Work laptop"). Shown only to them. */
export const PasskeyLabel = z.string().trim().min(1).max(40);
export const PasskeyAdd = z.strictObject({ label: PasskeyLabel, credential: PasskeyCreated });
export const PasskeyCheck = z.strictObject({ credential: PasskeyUsed });
export const PasskeyRow = z.strictObject({ id: z.uuid(), label: z.string(), created_at: z.iso.datetime({ offset: true }), last_used_at: z.iso.datetime({ offset: true }).nullable() });
export type PasskeyRow = z.infer<typeof PasskeyRow>;
export const PasskeyList = z.strictObject({ passkeys: z.array(PasskeyRow) });
export type PasskeyList = z.infer<typeof PasskeyList>;
