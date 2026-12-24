import { describe, expect, it, vi } from "vitest";
import { friendsCanJoin } from "./friendsPage.ts";

const answering = (status: number, body: unknown) => vi.fn(async () => Response.json(body, { status })) as unknown as typeof fetch;

describe("can friends open a group order's link?", () => {
  it("yes only when the api is ready and doesn't name the switch", async () => {
    const ask = answering(200, { ok: true });
    expect(await friendsCanJoin("https://api.example.ca", ask)()).toBe(true);
    expect(String(vi.mocked(ask).mock.calls[0]?.[0])).toBe("https://api.example.ca/readyz");
    expect(await friendsCanJoin("https://api.example.ca", answering(200, { ok: true, not_working: ["growth.earn"] }))()).toBe(true);
  });
  it.each<[string, string | null, typeof fetch]>([
    ["the login is missing", "https://api.example.ca", answering(200, { ok: true, not_working: ["cart.group"] })],
    ["the api isn't ready", "https://api.example.ca", answering(503, { ok: false })],
    ["something else answers", "https://api.example.ca", answering(200, "hello")],
    ["nobody answers", "https://api.example.ca", vi.fn(async () => { throw new Error("refused"); }) as unknown as typeof fetch],
    ["no address is set", null, answering(200, { ok: true })],
  ])("no when %s", async (_, origin, ask) => { expect(await friendsCanJoin(origin, ask)()).toBe(false); });
});
