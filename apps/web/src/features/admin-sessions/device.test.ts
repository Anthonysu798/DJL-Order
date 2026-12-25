import { describe, expect, it } from "vitest";
import { describeDevice } from "./device.ts";

const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WIN_EDGE = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const MAC_SAFARI = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const LINUX_FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1";
const IPAD_SAFARI = "Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const ANDROID_EDGE = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36 EdgA/131.0.0.0";
const WIN_OPERA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0";
const CHROMEBOOK = "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe("describeDevice", () => {
  it("names the browser and the machine of the common pairs", () => {
    expect(describeDevice(MAC_CHROME)).toEqual({ browser: "chrome", os: "macos" });
    expect(describeDevice(MAC_SAFARI)).toEqual({ browser: "safari", os: "macos" });
    expect(describeDevice(LINUX_FIREFOX)).toEqual({ browser: "firefox", os: "linux" });
    expect(describeDevice(ANDROID_CHROME)).toEqual({ browser: "chrome", os: "android" });
  });

  it("asks for Edge before Chrome, on a desk and on a phone", () => {
    expect(describeDevice(WIN_EDGE)).toEqual({ browser: "edge", os: "windows" });
    expect(describeDevice(ANDROID_EDGE)).toEqual({ browser: "edge", os: "android" });
  });

  it("knows Chrome on iOS by its own token, and an iPhone or iPad from a Mac", () => {
    expect(describeDevice(IPHONE_CHROME)).toEqual({ browser: "chrome", os: "ios" });
    expect(describeDevice(IPAD_SAFARI)).toEqual({ browser: "safari", os: "ios" });
  });

  it("does not call another browser built on Chrome by Chrome's name", () => {
    expect(describeDevice(WIN_OPERA)).toEqual({ browser: "other", os: "windows" });
  });

  it("leaves a machine it has no word for as other", () => {
    expect(describeDevice(CHROMEBOOK)).toEqual({ browser: "chrome", os: "other" });
  });

  it("says other for a name it cannot read, and nothing when none was recorded", () => {
    expect(describeDevice("curl/8.7.1")).toEqual({ browser: "other", os: "other" });
    expect(describeDevice("<script>alert(1)</script>")).toEqual({ browser: "other", os: "other" });
    expect(describeDevice(null)).toEqual({ browser: null, os: null });
    expect(describeDevice("   ")).toEqual({ browser: null, os: null });
  });
});
