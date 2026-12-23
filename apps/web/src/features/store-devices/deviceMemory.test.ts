import { describe, expect, it } from "vitest";
import { deviceName } from "./deviceMemory.ts";

describe("deviceName", () => {
  it("tells an iPad from a Mac by its touch screen, and a tablet from a phone", () => {
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15";
    expect(deviceName(mac, 5)).toBe("iPad");
    expect(deviceName(mac, 0)).toBe("Mac");
    expect(deviceName("Mozilla/5.0 (Linux; Android 15; SM-X210) Chrome/140 Safari/537.36", 5)).toBe("Android tablet");
    expect(deviceName("Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile Safari/537.36", 5)).toBe("Android phone");
    expect(deviceName("something else", 0)).toBe("Browser");
  });
});
