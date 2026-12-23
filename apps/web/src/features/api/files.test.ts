import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFile } from "./files.ts";

afterEach(() => { vi.unstubAllGlobals(); });
const answering = (res: () => Response) => { vi.stubGlobal("fetch", vi.fn(async () => res())); };

describe("apiFile", () => {
  it("gives the file as it came", async () => {
    answering(() => new Response("a,b\n1,2"));
    expect(await (await apiFile("/v1/x")).text()).toBe("a,b\n1,2");
  });
  it("never hands over an error as a file", async () => {
    answering(() => Response.json({ error: { code: "UNAUTHENTICATED", message: "Sign in" } }, { status: 401 }));
    await expect(apiFile("/v1/x")).rejects.toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    answering(() => new Response("Internal Server Error", { status: 500 }));
    await expect(apiFile("/v1/x")).rejects.toMatchObject({ code: "INTERNAL", status: 500 });
  });
});
