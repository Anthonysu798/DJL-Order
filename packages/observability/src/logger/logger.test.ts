import { describe, expect, it } from "vitest";
import { memoryLogger } from "./logger.ts";

describe("logger", () => {
  it("never writes phone, email or address — in fields, messages, bindings or errors (W0.6 done-when)", () => {
    const log = memoryLogger("api");
    const req = log.child({ request_id: "req_1", email: "a@b.co" });
    req.info("order placed for 416-555-0123", { order_id: "ord_1", customer: { phone: "4165550123", address: "9 Bay St" } });
    req.error("notify failed", { err: new Error("Twilio rejected +1 647 555 0199 for jane@example.com at 77 Spadina Ave") });
    const text = JSON.stringify(log.lines);
    expect(text).not.toMatch(/555[\s.-]?0123|4165550123|647 555 0199|a@b\.co|jane@example\.com|9 Bay St|77 Spadina/);
    expect(log.lines[0]).toMatchObject({ level: "info", service: "api", request_id: "req_1", order_id: "ord_1", msg: "order placed for [PHONE]" });
  });

  it("filters by level and keeps reserved keys from being spoofed", () => {
    const log = memoryLogger();
    log.debug("d", { level: "error", ts: "1999", msg: "spoof" });
    expect(log.lines[0]).toMatchObject({ level: "debug", ts: "2026-12-21T18:00:00.000Z", msg: "d" });
  });
});
