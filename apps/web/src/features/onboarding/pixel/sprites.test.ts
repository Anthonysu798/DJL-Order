// The pixel crew: every sprite is a clean rectangle of known cells, and both steps of a character line up.
import { describe, expect, it } from "vitest";
import { CARS, CREW, FOOD, outlined, RIDE, STAND } from "./sprites.ts";

const CELLS = /^[YKWGO.]+$/;

describe("pixel sprites", () => {
  it("draws D, J and L standing and driving, two steps each, on one size of grid", () => {
    expect(CREW).toHaveLength(3);
    expect(CARS).toHaveLength(3);
    for (const [sprites, box] of [[CREW, STAND], [CARS, RIDE]] as const) {
      for (const sprite of sprites) {
        for (const step of sprite.steps) {
          expect(step).toHaveLength(box.h);
          for (const row of step) { expect(row).toHaveLength(box.w); expect(row).toMatch(CELLS); }
        }
        expect(sprite.steps[0]).not.toEqual(sprite.steps[1]);
      }
    }
  });
  it("puts each eye on white cells, so a blink has something to cover", () => {
    for (const sprite of [...CREW, ...CARS]) {
      for (const eye of sprite.eyes) expect(sprite.steps[0][sprite.eyeRow]?.slice(eye, eye + 2)).toBe("WW");
    }
  });
  it("draws food as rectangles too", () => {
    for (const grid of Object.values(FOOD)) {
      const width = grid[0]?.length ?? 0;
      for (const row of grid) { expect(row).toHaveLength(width); expect(row).toMatch(CELLS); }
    }
  });
  it("edges only what is solid", () => {
    expect(outlined([[".", ".", "."], [".", "Y", "."], [".", ".", "G"]])).toEqual([".O.", "OYO", ".OG"]);
  });
});
