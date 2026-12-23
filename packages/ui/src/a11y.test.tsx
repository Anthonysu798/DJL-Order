// @vitest-environment jsdom
// Axe on rendered components (jsdom; colour contrast is checked in the browser e2e instead).
import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { render as rtlRender, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { useState } from "react";
import { describe, expect, it } from "vitest";

const render = (ui: ReactElement) => rtlRender(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}>{ui}</I18nProvider>);
import { Banner, Button, EmptyState, Meter, Panel, RouteStrip, SegmentedBar, Sheet, StatRow, StatTile, StatusChip, StoreStatusPill } from "./index.ts";

async function violations(container: HTMLElement) {
  const r = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`);
}

describe("ui accessibility", () => {
  it("figures, chips, meter and segmented bar have no axe violations", async () => {
    const { container } = render(
      <main>
        <StatRow>
          <StatTile label="Orders" value="128" delta={{ text: "+12%", direction: "up", period: "vs last Mon" }} />
          <RouteStrip label="Order progress" current="ready" stops={[{ key: "new", label: "New" }, { key: "ready", label: "Ready" }, { key: "done", label: "Picked up" }]} />
          <StatTile label="Refunds" value="$24.10" delta={{ text: "+2", direction: "up", upIsGood: false, period: "vs last Mon" }} />
        </StatRow>
        <Panel title="Channel mix"><SegmentedBar title="Orders by channel" valueLabel="orders" segments={[{ key: "c", label: "ChatGPT", value: 60 }, { key: "a", label: "Claude", value: 30 }, { key: "w", label: "Web", value: 10 }]} /></Panel>
        <Meter label="Acceptance" value={96} max={100} display="96%" tone="good" target={{ value: 95, label: "Target 95%" }} />
        <StatusChip tone="success">Open</StatusChip>
        <StoreStatusPill status={{ kind: "busy", minutes: 20 }} />
        <Banner tone="offline">Offline</Banner>
        <EmptyState title="No orders" body="New ones appear here." action={<Button>Refresh</Button>} />
      </main>,
    );
    expect(await violations(container)).toEqual([]);
  });

  it("closing a sheet puts focus back on what opened it (07 §9.3)", async () => {
    function Page() {
      const [open, setOpen] = useState(false);
      return <><Button onClick={() => setOpen(true)}>Edit</Button><Sheet open={open} onOpenChange={setOpen} title="Item" closeLabel="Close" /></>;
    }
    const user = userEvent.setup();
    const { getByRole } = render(<Page />);
    await user.click(getByRole("button", { name: "Edit" }));
    getByRole("dialog", { name: "Item" });
    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(getByRole("button", { name: "Edit" })));
  });

  it("busy button is disabled and announces busy", () => {
    const { getByRole } = render(<Button busy variant="primary">Accept</Button>);
    const b = getByRole("button", { name: "Accept" });
    expect(b).toHaveProperty("disabled", true);
    expect(b.getAttribute("aria-busy")).toBe("true");
  });

  it("store status pill uses words from the catalog", () => {
    const { getByText } = render(<StoreStatusPill status={{ kind: "paused", until: "7:30 pm" }} />);
    expect(getByText("Paused until 7:30 pm")).toBeTruthy();
  });
});
