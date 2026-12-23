// Review M1: IPv6 callers are counted by /64; host user ids are bounded before use.
import { describe, expect, it } from "vitest";
import { hostSubjectOf, ipNetwork, ipSubject } from "./index.ts";

describe("rate-limit subjects", () => {
  it("groups IPv6 addresses by /64 and leaves IPv4 alone", () => {
    expect(ipNetwork("2001:db8:85a3:8d3:1319:8a2e:370:7348")).toBe("2001:db8:85a3:8d3::/64");
    expect(ipNetwork("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipNetwork("[2001:DB8:0:0:ffff::2]")).toBe("2001:db8:0:0::/64");
    expect(ipSubject("2001:db8:85a3:8d3::1")).toBe(ipSubject("2001:db8:85a3:8d3:ffff:ffff:ffff:ffff"));
    expect(ipSubject("2001:db8:85a3:8d3::1")).not.toBe(ipSubject("2001:db8:85a3:8d4::1"));
    expect(ipNetwork("203.0.113.9")).toBe("203.0.113.9");
    expect(ipNetwork("::ffff:203.0.113.9")).toBe("::ffff:203.0.113.9");
    expect(ipNetwork("unknown")).toBe("unknown");
  });
  it("accepts only bounded printable host ids and never returns them raw", () => {
    expect(hostSubjectOf("v1/abcdEFGH1234")).toMatch(/^[\w-]{22}$/);
    expect(hostSubjectOf("v1/abcdEFGH1234")).not.toContain("abcd");
    for (const bad of [undefined, 42, "short", "x".repeat(257), "has space in it"]) expect(hostSubjectOf(bad)).toBeNull();
  });
});
