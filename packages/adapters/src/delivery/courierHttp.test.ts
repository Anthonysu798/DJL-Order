// The real fetch against a local server: time limit, size limit and redirects.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { failure } from "./courierFixtures.test-support.ts";
import { courierFetch, exchange } from "./courierHttp.ts";

let server: Server;
let base = "";
const seen: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    seen.push(req.url ?? "");
    if (req.url === "/ok") res.end('{"a":1}');
    else if (req.url === "/big") res.end(JSON.stringify("x".repeat(5_000)));
    else if (req.url === "/big-refusal") { res.statusCode = 400; res.end("x".repeat(5_000)); }
    else if (req.url === "/moved") { res.writeHead(307, { location: "/ok" }); res.end(); }
    else if (req.url === "/slow-body") { res.writeHead(200); res.write('{"a":'); }
    else if (req.url === "/drop") req.socket.destroy();
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.closeAllConnections(); server.close(); });

const go = (path: string, effect: boolean, signal = AbortSignal.timeout(5_000)) => exchange((u, i) => fetch(u, i), { method: "POST", url: `${base}${path}`, headers: {}, body: "{}", effect, signal, maxBytes: 1_000 });

describe("courier HTTP", () => {
  it("SEC-041: keys and addresses go to the courier companies' own hosts and nowhere else", async () => {
    const before = seen.length;
    for (const url of [`${base}/ok`, "https://api.uber.com.evil.example/v1", "http://api.uber.com/v1", "https://169.254.169.254/latest"]) {
      await expect(courierFetch(url, {}), url).rejects.toMatchObject({ kind: "REJECTED", providerCode: "address_not_allowed" });
    }
    expect(seen.length).toBe(before);
  });

  it("reads JSON; follows no redirect", async () => {
    expect(await go("/ok", true)).toEqual({ status: 200, json: { a: 1 } });
    seen.length = 0;
    expect((await go("/moved", true)).status).toBe(307);
    expect(seen).toEqual(["/moved"]);
  });

  it.each(["/never", "/slow-body", "/drop", "/big"])("%s: a lost create is UNKNOWN_OUTCOME, a lost read TRANSIENT", async (path) => {
    const short = () => AbortSignal.timeout(300); // these must run out; the others get time on a busy machine
    expect((await failure(go(path, true, short()))).kind).toBe("UNKNOWN_OUTCOME");
    expect((await failure(go(path, false, short()))).kind).toBe("TRANSIENT");
  });

  it("a refusal stays a refusal when its text is too long", async () => {
    expect(await go("/big-refusal", true)).toEqual({ status: 400, json: undefined });
  });

  it("sends nothing once the time is up", async () => {
    seen.length = 0;
    expect(await failure(go("/ok", true, AbortSignal.abort()))).toMatchObject({ kind: "TRANSIENT", providerCode: "not_sent" });
    expect(seen).toEqual([]);
  });
});
