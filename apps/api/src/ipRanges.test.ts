// ADMIN_IP_ALLOWLIST (specs/09 §1): which callers a list lets in, and which lists are refused at start.
import { describe, expect, it } from "vitest";
import { ipAllowed, parseIp, parseIpRanges } from "./ipRanges.ts";

const allowed = (list: string, ip: string | null) => ipAllowed(parseIpRanges(list), ip);

describe("parseIp", () => {
  it("reads both families, and an IPv4 address in IPv6 form as IPv4", () => {
    expect(parseIp("203.0.113.7")).toEqual({ family: 4, value: 0xcb007107n });
    expect(parseIp("::ffff:203.0.113.7")).toEqual({ family: 4, value: 0xcb007107n });
    expect(parseIp("::ffff:cb00:7107")).toEqual({ family: 4, value: 0xcb007107n });
    expect(parseIp("2001:db8::1")).toEqual({ family: 6, value: 0x20010db8000000000000000000000001n });
    expect(parseIp("2001:DB8:0:0:0:0:0:1")).toEqual(parseIp("2001:db8::1"));
    expect(parseIp("fe80::1%en0")).toEqual({ family: 6, value: 0xfe800000000000000000000000000001n });
    expect(parseIp("::")).toEqual({ family: 6, value: 0n });
  });
  it.each(["", "localhost", "203.0.113", "203.0.113.256", "203.0.113.7, 10.0.0.1", "2001:db8::g", "1.2.3.4/32", "::ffff:1.2.3"])("%j is not an address", (text) => {
    expect(parseIp(text)).toBeNull();
  });
});

describe("ipAllowed", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7", true], ["203.0.113.7", "203.0.113.8", false], ["203.0.113.7/32", "203.0.113.7", true],
    ["203.0.113.0/24", "203.0.113.255", true], ["203.0.113.0/24", "203.0.114.0", false], ["10.0.0.0/8", "10.255.1.2", true], ["10.0.0.0/8", "11.0.0.1", false],
    ["0.0.0.0/0", "198.51.100.9", true], ["0.0.0.0/0", "2001:db8::1", false], ["203.0.113.128/25", "203.0.113.127", false], ["203.0.113.128/25", "203.0.113.128", true],
    ["2001:db8:1::/48", "2001:db8:1:ffff::9", true], ["2001:db8:1::/48", "2001:db8:2::9", false], ["2001:db8::1", "2001:0db8:0:0:0:0:0:1", true], ["2001:db8::1", "2001:db8::2", false],
    ["::/0", "2001:db8::1", true], ["::/0", "203.0.113.7", false], ["2001:db8::/127", "2001:db8::1", true], ["2001:db8::/127", "2001:db8::2", false],
    ["203.0.113.0/24", "::ffff:203.0.113.9", true], ["::ffff:203.0.113.0/120", "203.0.113.9", true], ["::ffff:203.0.113.0/120", "203.0.114.9", false], ["::ffff:0:0/96", "198.51.100.9", true],
    ["198.51.100.4, 203.0.113.0/24 ,2001:db8::/32", "2001:db8:5::1", true], ["198.51.100.4, 203.0.113.0/24 ,2001:db8::/32", "198.51.100.5", false],
  ])("%s lets %s in: %s", (list, ip, expected) => { expect(allowed(list, ip)).toBe(expected); });

  it("lets nobody in whose address is unknown or unreadable", () => {
    expect(allowed("0.0.0.0/0, ::/0", null)).toBe(false);
    expect(allowed("0.0.0.0/0, ::/0", "203.0.113.7, 10.0.0.1")).toBe(false);
    expect(allowed("0.0.0.0/0, ::/0", "")).toBe(false);
  });
});

describe("parseIpRanges", () => {
  it("an empty list is no list", () => {
    expect(parseIpRanges("")).toEqual([]);
    expect(parseIpRanges(" , ")).toEqual([]);
  });
  it.each([
    "office", "203.0.113.7/33", "203.0.113.7/-1", "203.0.113.7/", "203.0.113.7/24", "203.0.113.0/24/8", "203.0.113.0/2x", "2001:db8::/129", "2001:db8::1/64", "::ffff:203.0.113.0/90",
    "203.0.113.0/24;198.51.100.4", "203.0.113.0-203.0.113.9", "*.example.ca",
  ])("%j stops the start", (entry) => {
    expect(() => parseIpRanges(`198.51.100.4,${entry}`)).toThrow(/ADMIN_IP_ALLOWLIST/);
  });
});
