import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanPhoto } from "./cleanPhoto.ts";

const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#b5532a" } });

describe("cleanPhoto (SEC-073)", () => {
  it("drops where and when it was taken, and anything after the picture", async () => {
    const taken = await picture(400, 200).withExif({ IFD0: { Make: "SecretPhone", Software: "home address" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "43/1 39/1 0/1" } }).jpeg().toBuffer();
    expect(taken.includes("SecretPhone")).toBe(true);
    const clean = Buffer.from(await cleanPhoto(Buffer.concat([taken, Buffer.from("<script>alert(1)</script>")])) ?? []);
    const meta = await sharp(clean).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 400, height: 200 });
    expect(meta.exif).toBeUndefined();
    expect(clean.includes("SecretPhone") || clean.includes("script")).toBe(false);
  });

  it("turns it upright and makes a big one smaller", async () => {
    const sideways = await picture(3000, 2000).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await sharp(await cleanPhoto(sideways) ?? undefined).metadata()).toMatchObject({ width: 1067, height: 1600 });
  });

  it("reads PNG and WebP", async () => {
    for (const bytes of [await picture(50, 50).png().toBuffer(), await picture(50, 50).webp().toBuffer()]) expect(await cleanPhoto(bytes)).not.toBeNull();
  });

  it("refuses everything else: SVG, GIF, HTML, a broken file and a picture that unpacks too big", async () => {
    const huge = await sharp({ create: { width: 9_000, height: 9_000, channels: 3, background: "#fff" } }).png({ compressionLevel: 1 }).toBuffer();
    const half = (await picture(800, 800).png().toBuffer()).subarray(0, 200);
    const others = [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), await picture(9, 9).gif().toBuffer(), Buffer.from("<html>"), Buffer.alloc(0), Buffer.from([0xff, 0xd8, 0xff, 0, 1, 2]), half, huge];
    for (const bytes of others) expect(await cleanPhoto(bytes)).toBeNull();
  }, 20_000); // drawing the 81-megapixel picture is slow on a busy CI machine

  it("many at once all finish", async () => {
    const one = await picture(600, 600).jpeg().toBuffer();
    expect((await Promise.all(Array.from({ length: 9 }, () => cleanPhoto(one)))).every(Boolean)).toBe(true);
  });
});
