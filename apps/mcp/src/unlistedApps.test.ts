import { describe, expect, it } from "vitest";
import { reportUnlistedApps } from "./unlistedApps.ts";

describe("an assistant that is not on the saved-card list (06 §5.9b)", () => {
  it("is named once, on one line, whatever its id contains", () => {
    const lines: string[] = [];
    const report = reportUnlistedApps((l) => { lines.push(l); });
    report("CLAUDE", "client_01ABC");
    report("CLAUDE", "client_01ABC");
    report("CHATGPT", "https://chatgpt.com/app.json\nforged: line");
    expect(lines).toEqual(["saved_pay.app_not_listed: CLAUDE client_id=client_01ABC", "saved_pay.app_not_listed: CHATGPT client_id=https://chatgpt.com/app.jsonforged:line"]);
  });
  it("stops after fifty", () => {
    let n = 0;
    const report = reportUnlistedApps(() => { n++; });
    for (let i = 0; i < 200; i++) report("CLAUDE", `c${i}`);
    expect(n).toBe(50);
  });
});
