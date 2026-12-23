import { describe, expect, it } from "vitest";
import { formatServiceTimes } from "./serviceTimes.ts";

const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");

describe("formatServiceTimes", () => {
  it("joins neighbouring days and leaves the days out when it is every day", () => {
    expect(plain(formatServiceTimes([{ days: [5, 1, 2, 3, 4], from: "07:00", to: "11:00" }], "en-CA"))).toBe("Mon–Fri, 7:00 a.m. – 11:00 a.m.");
    expect(plain(formatServiceTimes([{ days: [1, 2, 3, 4, 5, 6, 7], from: "17:00", to: "01:00" }], "en-CA"))).toBe("5:00 p.m. – 1:00 a.m.");
  });
  it("keeps two neighbours apart and lists several windows", () => {
    expect(plain(formatServiceTimes([{ days: [6, 7], from: "10:00", to: "14:00" }, { days: [3], from: "10:00", to: "12:00" }], "en-CA")))
      .toBe("Sat, Sun, 10:00 a.m. – 2:00 p.m.; Wed, 10:00 a.m. – 12:00 p.m.");
  });
  it("reads naturally in Chinese and French", () => {
    expect(plain(formatServiceTimes([{ days: [1, 2, 3], from: "07:00", to: "11:00" }], "zh-Hans"))).toBe("周一–周三 7:00 – 11:00");
    expect(plain(formatServiceTimes([{ days: [1, 2, 3], from: "07:00", to: "11:00" }], "fr-CA"))).toBe("lun.–mer., 7 h 00 – 11 h 00");
  });
});
