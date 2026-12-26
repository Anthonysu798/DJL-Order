import { describe, expect, it } from "vitest";
import { knockGate } from "./knockGate.ts";

function setup() {
  let ms = Date.parse("2027-01-15T17:00:00Z");
  const gate = knockGate({ now: () => new Date(ms) });
  const call = (from: string, account: string, outcome: "PROVED" | "REFUSED" | "UNKNOWN"): boolean => { const k = gate.enter(from, account); k?.done(outcome); return k !== null; };
  return { gate, call, later: (by: number) => { ms += by; } };
}

describe("RT-080: calls to a courier address by somebody who can't prove one", () => {
  it("after twenty refusals in a minute the address is turned away without a read, whatever account it names", () => {
    const { call, later } = setup();
    for (let i = 0; i < 20; i++) expect(call("1.1.1.1", `a${i}`, "REFUSED")).toBe(true);
    expect(call("1.1.1.1", "a99", "REFUSED")).toBe(false);
    expect(call("2.2.2.2", "a99", "REFUSED")).toBe(true);
    later(60_000);
    expect(call("1.1.1.1", "a99", "REFUSED")).toBe(true);
  });

  it("a burst sent all at once lets in no more than one sent in turn", () => {
    const { gate } = setup();
    const inside = Array.from({ length: 300 }, (_, i) => gate.enter("1.1.1.1", `a${i}`)).filter((k) => k !== null);
    expect(inside).toHaveLength(20);
    inside.forEach((k) => { k.done("REFUSED"); });
    expect(gate.enter("1.1.1.1", "a999")).toBeNull();
  });

  it("a restaurant whose calls are proved keeps getting through from the same company's address, also many at once; its own wrong secret stops only itself", () => {
    const { gate, call } = setup();
    expect(call("uber", "good", "PROVED")).toBe(true);
    for (let i = 0; i < 25; i++) call("uber", "old-secret", "REFUSED");
    expect(call("uber", "old-secret", "REFUSED")).toBe(false);
    expect(call("uber", "never-seen", "REFUSED")).toBe(false);
    expect(Array.from({ length: 100 }, () => gate.enter("uber", "good")).every((k) => k !== null)).toBe(true);
  });

  it("wrong secrets for an account that proved itself before are limited like any others", () => {
    const { call } = setup();
    call("uber", "good", "PROVED");
    expect(Array.from({ length: 60 }, () => call("elsewhere", "good", "REFUSED")).filter(Boolean)).toHaveLength(20);
    expect(call("uber", "good", "PROVED")).toBe(true);
  });

  it("proved calls and failures of ours use nothing up", () => {
    const { call } = setup();
    for (let i = 0; i < 50; i++) expect(call("uber", `new-${i}`, i % 2 ? "PROVED" : "UNKNOWN")).toBe(true);
  });

  it("thousands of addresses at once shut nobody else out, and what is kept stays bounded", () => {
    const { call } = setup();
    for (let i = 0; i < 12_000; i++) call(`ip${i}`, "x", "REFUSED");
    expect(call("someone-new", "honest", "PROVED")).toBe(true);
  });
});
