// Address ranges for ADMIN_IP_ALLOWLIST (specs/09 §1): single addresses and CIDR blocks, IPv4 and IPv6. Pure: no DNS, no
// sockets. An IPv4 address written the IPv6 way (::ffff:203.0.113.7) is the IPv4 address, in a range and in a caller.
import { isIP } from "node:net";

export interface IpRange {
  readonly family: 4 | 6;
  /** The first address of the block, as a number. */
  readonly base: bigint;
  /** How many leading bits a caller must share with it. */
  readonly bits: number;
}
interface Address { readonly family: 4 | 6; readonly value: bigint }

const WIDTH = { 4: 32, 6: 128 } as const;
const MAPPED_BITS = 96; // ::ffff:0:0/96 holds every IPv4 address

const v4 = (ip: string): bigint => ip.split(".").reduce((n, part) => (n << 8n) | BigInt(Number.parseInt(part, 10)), 0n);

function v6(ip: string): bigint {
  const cut = ip.lastIndexOf(":") + 1;
  const tail = ip.includes(".") ? v4(ip.slice(cut)) : null; // a dotted tail is the last two groups
  const text = tail === null ? ip : `${ip.slice(0, cut)}${(tail >> 16n).toString(16)}:${(tail & 0xffffn).toString(16)}`;
  const [front = "", back] = text.split("::");
  const [a, b] = [front, back ?? ""].map((part) => (part === "" ? [] : part.split(":"))) as [string[], string[]];
  const groups = back === undefined ? a : [...a, ...Array<string>(8 - a.length - b.length).fill("0"), ...b];
  return groups.reduce((n, group) => (n << 16n) | BigInt(Number.parseInt(group, 16)), 0n);
}

/** Null for anything that is not one address. A zone (`fe80::1%en0`) is dropped. */
export function parseIp(text: string): Address | null {
  const ip = text.trim().split("%")[0] ?? "";
  const kind = isIP(ip);
  if (kind === 4) return { family: 4, value: v4(ip) };
  if (kind !== 6) return null;
  const value = v6(ip);
  return value >> 32n === 0xffffn ? { family: 4, value: value & 0xffff_ffffn } : { family: 6, value };
}

function parseRange(entry: string): IpRange | null {
  const [address = "", prefix, ...rest] = entry.split("/");
  const ip = parseIp(address);
  if (!ip || rest.length > 0 || (prefix !== undefined && !/^\d{1,3}$/.test(prefix))) return null;
  const mapped = ip.family === 4 && address.includes(":");
  const width = WIDTH[ip.family];
  const bits = prefix === undefined ? width : Number.parseInt(prefix, 10) - (mapped ? MAPPED_BITS : 0);
  if (bits < 0 || bits > width) return null;
  // 203.0.113.7/24 is a typing mistake more often than a wish for the whole /24, so it is refused, not rounded.
  if (ip.value & ((1n << BigInt(width - bits)) - 1n)) return null;
  return { family: ip.family, base: ip.value, bits };
}

/** Comma-separated addresses and CIDR blocks. Throws on the first entry that is neither; an empty list is no list. */
export function parseIpRanges(list: string): IpRange[] {
  return list.split(",").map((entry) => entry.trim()).filter(Boolean).map((entry) => {
    const range = parseRange(entry);
    if (!range) throw new Error(`ADMIN_IP_ALLOWLIST: "${entry}" is not an address or a CIDR block (a block must start on its first address)`);
    return range;
  });
}

/** Whether the caller's address is in one of the ranges. An unknown address is in none. */
export function ipAllowed(ranges: readonly IpRange[], ip: string | null): boolean {
  const caller = ip === null ? null : parseIp(ip);
  if (!caller) return false;
  return ranges.some((r) => {
    const shift = BigInt(WIDTH[r.family] - r.bits);
    return r.family === caller.family && caller.value >> shift === r.base >> shift;
  });
}
