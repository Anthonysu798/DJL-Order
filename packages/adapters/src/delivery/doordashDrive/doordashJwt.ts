// DoorDash Drive signs every request with a short-lived JWT (HS256, header dd-ver DD-JWT-V1). `iat` may not be in the
// future and `exp` at most 30 minutes after it; five minutes is what DoorDash's own example uses.
// Docs: https://developer.doordash.com/en-US/docs/drive/reference/JWTs · https://developer.doordash.com/en-US/docs/drive/how_to/JWTs
import { createHmac } from "node:crypto";
import type { DoorDashDriveCredentials } from "../types.ts";

const LIFETIME_S = 300;
const CLOCK_SKEW_S = 10;

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export function doorDashJwt(c: DoorDashDriveCredentials, now: Date): string {
  const iat = Math.floor(now.getTime() / 1000) - CLOCK_SKEW_S;
  const head = encode({ alg: "HS256", typ: "JWT", "dd-ver": "DD-JWT-V1" });
  const payload = encode({ aud: "doordash", iss: c.developerId, kid: c.keyId, iat, exp: iat + LIFETIME_S });
  const key = Buffer.from(c.signingSecret, "base64url"); // the portal shows the secret base64url-encoded
  return `${head}.${payload}.${createHmac("sha256", key).update(`${head}.${payload}`).digest("base64url")}`;
}
