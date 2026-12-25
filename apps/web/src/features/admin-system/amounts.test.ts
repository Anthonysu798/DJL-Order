import { describe, expect, it } from "vitest";
import { formatBytes, formatSpan, share } from "./amounts.ts";

describe("machine figures", () => {
  it("writes sizes in the largest unit that fits", () => {
    expect(formatBytes(1.5 * 1024 ** 3, "en-CA")).toBe("1.5 GB");
    expect(formatBytes(512 * 1024 ** 2, "en-CA")).toBe("512 MB");
    expect(formatBytes(0, "en-CA")).toBe("0 kB");
  });
  it("writes a span as its two largest parts", () => {
    expect(formatSpan(3 * 86_400 + 4 * 3_600 + 59, "en-CA")).toBe("3 days 4 hrs");
    expect(formatSpan(2 * 3_600 + 5 * 60, "en-CA")).toBe("2 hrs 5 mins");
    expect(formatSpan(45, "en-CA")).toBe("0 mins");
  });
  it("keeps a share between nothing and all", () => {
    expect(share(5, 10)).toBe(0.5);
    expect(share(20, 10)).toBe(1);
    expect(share(1, 0)).toBe(0);
  });
});
