// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GroundLight } from "./GroundLight.tsx";

const media = (matches: boolean) => vi.stubGlobal("matchMedia", () => ({ matches }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("GroundLight", () => {
  it("is decoration: hidden from assistive technology and dark until the pointer moves", () => {
    media(true);
    const { container } = render(<GroundLight />);
    const light = container.querySelector(".m-light");
    expect(light?.getAttribute("aria-hidden")).toBe("true");
    expect(light?.hasAttribute("data-on")).toBe(false);
  });

  it("follows the pointer, each layer at its own speed", () => {
    media(true);
    vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => { run(0); return 0; });
    const { container } = render(<GroundLight />);
    fireEvent.pointerMove(window, { clientX: 900, clientY: 100 });
    const style = (name: string) => container.querySelector<HTMLElement>(`.m-light-${name}`)?.style.transform ?? "";
    expect(container.querySelector(".m-light")?.hasAttribute("data-on")).toBe(true);
    expect(style("near")).toContain("translate3d(");
    expect(new Set([style("near"), style("far"), style("grid")]).size).toBe(3);
  });

  it("stays still for touch screens and for people who asked for less motion", () => {
    media(false);
    const { container } = render(<GroundLight />);
    fireEvent.pointerMove(window, { clientX: 900, clientY: 100 });
    expect(container.querySelector(".m-light")?.hasAttribute("data-on")).toBe(false);
    expect(container.querySelector<HTMLElement>(".m-light-near")?.style.transform).toBe("");
  });
});
