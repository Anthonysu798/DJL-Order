// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createDetachedBridge, type HostSnapshot } from "../host/index.ts";
import { ok, toolError } from "../samples/index.ts";
import { WidgetFrame } from "./WidgetFrame.tsx";

afterEach(cleanup);

const base: HostSnapshot = { phase: "waiting", result: null, locale: "en-CA", theme: null, timeZone: undefined, bridge: createDetachedBridge() };

describe("widget frame", () => {
  it("shows the skeleton until a tool result arrives (and outside a host)", () => {
    render(<WidgetFrame snapshot={{ ...base, phase: "detached" }} render={() => <p>body</p>} />);
    expect(screen.getByRole("status").textContent).toBe("Loading");
    expect(screen.queryByText("body")).toBeNull();
  });

  it("shows catalog copy for the error code, never the server's English message (M8 A3)", () => {
    render(<WidgetFrame snapshot={{ ...base, phase: "ready", result: toolError("NOT_FOUND", "Store gone (agent text)") }} render={() => <p>body</p>} />);
    expect(screen.getByRole("alert").textContent).toBe("We couldn't find that. It may have been removed.");
  });

  it("shows the error in the host's language and falls back to the generic line for unknown codes", () => {
    render(<WidgetFrame snapshot={{ ...base, phase: "ready", locale: "zh-Hant", result: toolError("STORE_CLOSED", "closed") }} render={() => <p>body</p>} />);
    expect(screen.getByRole("alert").textContent).toBe("餐廳現在已打烊。");
  });

  it("an unknown or malformed code gets the generic line", () => {
    render(<WidgetFrame snapshot={{ ...base, phase: "ready", result: toolError("__proto__", "x") }} render={() => <p>body</p>} />);
    expect(screen.getByRole("alert").textContent).toBe("Something went wrong. Try again.");
  });

  it("renders the widget in the host's locale and theme", () => {
    render(<WidgetFrame snapshot={{ ...base, phase: "ready", result: ok({}), locale: "zh-Hans", theme: "dark" }} render={({ locale }) => <p>{locale}</p>} />);
    expect(screen.getByText("zh-Hans")).toBeTruthy();
    expect(document.documentElement.lang).toBe("zh-Hans");
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});
