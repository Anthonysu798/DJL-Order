import { expect, it, vi } from "vitest";
import { workosAccountLinker } from "./index.ts";

const PERSON = { subject: "maple-otp|1", email: "mei@example.test", firstName: "Mei" };
const answering = (status: number, body: unknown) => {
  const fetch = vi.fn(async (...sent: [url: string, init: RequestInit]) => new Response(JSON.stringify(body), { status: sent.length ? status : 500 }));
  return { fetch, link: workosAccountLinker({ apiKey: "sk_test_x", issuer: "https://auth.maple.test", fetch: fetch as never }) };
};

it("tells the sign-in service who signed in, and returns its own address to go on to", async () => {
  const a = answering(200, { redirect_uri: "https://auth.maple.test/oauth2/continue?state=abc" });
  expect(await a.link.complete("ext_auth_1", PERSON)).toBe("https://auth.maple.test/oauth2/continue?state=abc");
  expect(JSON.parse(String(a.fetch.mock.calls[0]?.[1].body))).toEqual({ external_auth_id: "ext_auth_1", user: { id: "maple-otp|1", email: "mei@example.test", first_name: "Mei" } });
});

it("RT-213: never sends a person to any other place", async () => {
  for (const redirect_uri of ["https://evil.example/x", "http://auth.maple.test/x", "https://auth.maple.test.evil.example/", "javascript:alert(1)", null]) {
    await expect(answering(200, { redirect_uri }).link.complete("e", PERSON), String(redirect_uri)).rejects.toMatchObject({ kind: "UNAVAILABLE" });
  }
});

it("an attempt that is too old says so; trouble at the service, or a wrong key, is not the person's fault", async () => {
  await expect(answering(400, {}).link.complete("e", PERSON)).rejects.toMatchObject({ kind: "EXPIRED" });
  await expect(answering(404, {}).link.complete("e", PERSON)).rejects.toMatchObject({ kind: "EXPIRED" });
  for (const status of [401, 429, 503]) await expect(answering(status, {}).link.complete("e", PERSON), String(status)).rejects.toMatchObject({ kind: "UNAVAILABLE" });
});
