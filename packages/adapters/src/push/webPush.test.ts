// RFC 8291 worked example, the VAPID token, and what each answer of a push service means (EC-234, EC-235).
import { createECDH, createPublicKey, verify } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { encryptPush, PUSH_MAX_BYTES } from "./encryptPush.ts";
import { webPushSender } from "./webPushSender.ts";

const b = (s: string) => Buffer.from(s, "base64url");
const RECEIVER = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
const AUTH = b("BTBZMqHH6r4Tts7J_aSIgg");
const pair = createECDH("prime256v1");
pair.generateKeys();
const vapid = { publicKey: pair.getPublicKey("base64url"), privateKey: Buffer.from(pair.getPrivateKey("hex").padStart(64, "0"), "hex").toString("base64url"), subject: "mailto:ops@maple.test" };
const target = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: RECEIVER, auth: AUTH };
const message = { payload: "{}", topic: "t", ttlSeconds: 60 };

describe("web push", () => {
  it("encrypts exactly like the example in RFC 8291", () => {
    const out = encryptPush(target, Buffer.from("When I grow up, I want to be a watermelon"),
      { privateKey: b("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"), salt: b("DGv6ra1nlYgDCS1FRnbzlw") });
    expect(out.toString("base64url")).toBe("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
  });

  it("never sends the same bytes twice, and refuses broken keys and long messages", () => {
    const one = encryptPush(target, Buffer.from("x"));
    expect(encryptPush(target, Buffer.from("x")).equals(one)).toBe(false);
    expect(() => encryptPush({ ...target, auth: AUTH.subarray(1) }, Buffer.from("x"))).toThrow(/malformed/);
    expect(() => encryptPush({ ...target, p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url") }, Buffer.from("x"))).toThrow();
    expect(() => encryptPush(target, Buffer.alloc(PUSH_MAX_BYTES + 1))).toThrow(/too long/);
  });

  it("signs a token for that push service only, valid for half a day", async () => {
    const call = vi.fn<typeof fetch>(async () => new Response(null, { status: 201 }));
    await webPushSender(vapid, { fetchImpl: call, now: () => new Date("2026-12-22T12:00:00Z") }).send(target, message);
    const init = call.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(headers.get("authorization") ?? "");
    expect(JSON.parse(b(m?.[2] ?? "").toString())).toEqual({ aud: "https://fcm.googleapis.com", exp: Date.parse("2026-12-23T00:00:00Z") / 1000, sub: "mailto:ops@maple.test" });
    const pub = pair.getPublicKey();
    const key = createPublicKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: pub.subarray(1, 33).toString("base64url"), y: pub.subarray(33).toString("base64url") } });
    expect(verify("sha256", Buffer.from(`${m?.[1]}.${m?.[2]}`), { key, dsaEncoding: "ieee-p1363" }, b(m?.[3] ?? ""))).toBe(true);
    expect(m?.[4]).toBe(vapid.publicKey);
    expect([headers.get("ttl"), headers.get("content-encoding"), headers.get("topic"), init?.redirect]).toEqual(["60", "aes128gcm", "t", "manual"]);
  });

  it.each([[404, "GONE"], [410, "GONE"], [429, "UNKNOWN"], [503, "UNKNOWN"], [403, "REJECTED"], [413, "REJECTED"], [302, "REJECTED"]])("EC-234: answer %i means %s", async (status, kind) => {
    const sender = webPushSender(vapid, { fetchImpl: async () => new Response(null, { status }) });
    await expect(sender.send(target, message)).rejects.toMatchObject({ name: "NotifyProviderError", kind });
  });

  it("EC-235: never calls a host that is not a push service", async () => {
    const call = vi.fn<typeof fetch>();
    const sender = webPushSender(vapid, { fetchImpl: call });
    for (const endpoint of ["https://169.254.169.254/latest", "http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "https://evilpush.apple.com/x"]) {
      await expect(sender.send({ ...target, endpoint }, message)).rejects.toMatchObject({ kind: "GONE" });
    }
    expect(call).not.toHaveBeenCalled();
  });

  it("refuses to start with keys that don't belong together", () => {
    expect(() => webPushSender({ ...vapid, publicKey: RECEIVER })).toThrow(/does not belong/);
  });
});
