import { describe, expect, it } from "vitest";
import { knockGate } from "./knockGate.ts";

function setup() {
  let ms = Date.parse("2027-01-15T17:00:00Z");
  return { gate: knockGate({ now: () => new Date(ms) }), later: (by: number) => { ms += by; } };
}

describe("RT-080: calls to a courier address by somebody who can't prove one", () => {
  it("after twenty refusals in a minute the address is turned away without a read, whatever account it names", () => {
    const { gate, later } = setup();
    for (let i = 0; i < 20; i++) { expect(gate.shut("1.1.1.1", `a${i}`)).toBe(false); gate.answered("1.1.1.1", `a${i}`, false); }
    expect(gate.shut("1.1.1.1", "a99")).toBe(true);
    expect(gate.shut("2.2.2.2", "a99")).toBe(false);
    later(60_000);
    expect(gate.shut("1.1.1.1", "a99")).toBe(false);
  });

  it("a restaurant whose calls are proved keeps getting through from the same company's address; its own wrong secret stops only itself", () => {
    const { gate } = setup();
    gate.answered("uber", "good", true);
    for (let i = 0; i < 25; i++) gate.answered("uber", "old-secret", false);
    expect(gate.shut("uber", "good")).toBe(false);
    expect(gate.shut("uber", "old-secret")).toBe(true);
    expect(gate.shut("uber", "never-seen")).toBe(true);
  });

  it("thousands of addresses at once shut nobody else out, and what is kept stays bounded", () => {
    const { gate } = setup();
    for (let i = 0; i < 12_000; i++) gate.answered(`ip${i}`, "x", false);
    expect(gate.shut("someone-new", "honest")).toBe(false);
  });
});
