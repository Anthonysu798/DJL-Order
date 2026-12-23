// A passkey device in software (WebAuthn level 3), for tests only: makes a P-256 key, answers the server's options the way
// a browser would, and can be told to misbehave. CBOR is written by hand: only maps, byte strings, text and small ints.
import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";

type Cbor = number | string | Buffer | Map<number | string, Cbor>;
function head(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  return n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]);
}
function cbor(v: Cbor): Buffer {
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
}

const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest();
const USER_PRESENT = 1;
const USER_VERIFIED = 4;
const HAS_KEY = 64;

export interface SoftPasskeyOptions { readonly origin: string; readonly rpId?: string; readonly verified?: boolean; readonly count?: number }

export class SoftPasskey {
  readonly id = randomBytes(32);
  count = 0;
  private readonly key: KeyObject;
  private readonly x: Buffer;
  private readonly y: Buffer;
  constructor() {
    const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.key = pair.privateKey;
    const jwk = pair.publicKey.export({ format: "jwk" });
    this.x = Buffer.from(jwk.x ?? "", "base64url");
    this.y = Buffer.from(jwk.y ?? "", "base64url");
  }
  private data(type: string, challenge: unknown, o: SoftPasskeyOptions, extra: Buffer, flags: number): { client: Buffer; auth: Buffer } {
    const client = Buffer.from(JSON.stringify({ type, challenge, origin: o.origin, crossOrigin: false }));
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(o.count ?? ++this.count);
    const auth = Buffer.concat([sha256(o.rpId ?? new URL(o.origin).hostname), Buffer.from([flags | USER_PRESENT | (o.verified === false ? 0 : USER_VERIFIED)]), counter, extra]);
    return { client, auth };
  }
  private wrap(response: Record<string, unknown>) {
    const id = this.id.toString("base64url");
    return { id, rawId: id, type: "public-key", authenticatorAttachment: "platform", clientExtensionResults: {}, response };
  }
  create(options: Record<string, unknown>, o: SoftPasskeyOptions) {
    const cose = cbor(new Map<number, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, this.x], [-3, this.y]]));
    const size = Buffer.from([this.id.length >> 8, this.id.length & 255]);
    const { client, auth } = this.data("webauthn.create", options["challenge"], o, Buffer.concat([Buffer.alloc(16), size, this.id, cose]), HAS_KEY);
    const attestation = cbor(new Map<string, Cbor>([["fmt", "none"], ["attStmt", new Map()], ["authData", auth]]));
    return this.wrap({ clientDataJSON: client.toString("base64url"), attestationObject: attestation.toString("base64url"), transports: ["internal"] });
  }
  get(options: Record<string, unknown>, o: SoftPasskeyOptions) {
    const { client, auth } = this.data("webauthn.get", options["challenge"], o, Buffer.alloc(0), 0);
    const signature = sign("sha256", Buffer.concat([auth, sha256(client)]), this.key);
    return this.wrap({ clientDataJSON: client.toString("base64url"), authenticatorData: auth.toString("base64url"), signature: signature.toString("base64url"), userHandle: null });
  }
}
