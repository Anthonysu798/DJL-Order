import { describe, expect, it } from "vitest";
import { addPhotos } from "./photos.ts";

const file = (type: string, size = 10) => new File([new Uint8Array(size)], "a", { type });

describe("photos on a report", () => {
  it("keeps three and says why the rest didn't fit", () => {
    const two = addPhotos([], [file("image/jpeg"), file("image/png")]);
    expect(two).toMatchObject({ problem: null });
    const more = addPhotos(two.photos, [file("image/webp"), file("image/jpeg")]);
    expect(more.photos).toHaveLength(3);
    expect(more.problem).toBe("many");
  });
  it("refuses other files, empty ones and more than 10 MB before anything is sent", () => {
    expect(addPhotos([], [file("image/svg+xml")])).toEqual({ photos: [], problem: "type" });
    expect(addPhotos([], [file("image/heic")]).problem).toBe("type");
    expect(addPhotos([], [file("image/jpeg", 0)]).problem).toBe("size");
    expect(addPhotos([], [file("image/jpeg", 10 * 1024 * 1024 + 1)]).problem).toBe("size");
  });
});
