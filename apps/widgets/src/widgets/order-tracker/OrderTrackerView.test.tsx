// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge, ok, sampleOrder } from "../../samples/index.ts";
import { OrderTrackerView } from "./OrderTrackerView.tsx";

afterEach(cleanup);

const ref = { cart_id: "01938f2e-7c1a-7d4e-9b2a-3c4d5e6f7a80", cart_token: "a".repeat(43) };

describe("order-tracker", () => {
  it("shows stage, route, pickup code, charge state and the test banner", () => {
    render(<OrderTrackerView outcome={ok(sampleOrder)} bridge={fakeBridge()} timeZone="America/Toronto" />);
    expect(screen.getByText("The restaurant is preparing it")).toBeTruthy();
    expect(screen.getByText("4821")).toBeTruthy();
    expect(screen.getByText("Test order, no real charge")).toBeTruthy();
    expect(screen.getByText(/Ready about 12:20/)).toBeTruthy();
    expect(screen.getByRole("list", { name: "Order progress" }).querySelector("[aria-current=step]")?.textContent).toBe("Preparing");
  });

  it("Refresh re-calls get_order_status with the order_ref from _meta", async () => {
    const bridge = fakeBridge({ get_order_status: ok({ ...sampleOrder, stage: "READY_FOR_PICKUP" }) });
    render(<OrderTrackerView outcome={ok(sampleOrder, { "maple/order_ref": ref })} bridge={bridge} timeZone={undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("Ready for pickup")).toBeTruthy();
    expect(bridge.calls[0]).toEqual({ name: "get_order_status", args: ref });
  });

  it("Cancel asks first, then calls cancel_order and shows the outcome", async () => {
    const after = { ...sampleOrder, stage: "CANCELED" as const, can_cancel: false, charged: "NOT_CHARGED" as const };
    const bridge = fakeBridge({ cancel_order: ok({ result: "CANCELED_NOT_CHARGED", stage: "CANCELED", message: "x" }, { "maple/order": after }) });
    render(<OrderTrackerView outcome={ok(sampleOrder, { "maple/order_ref": ref })} bridge={bridge} timeZone={undefined} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    expect(bridge.calls).toEqual([]);
    expect(screen.getByText("Cancel this order?")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    await waitFor(() => expect(bridge.calls[0]?.name).toBe("cancel_order"));
    expect(bridge.calls[0]?.args).toMatchObject({ ...ref, reason: "CHANGED_MIND" });
    expect(await screen.findByText(/You were not charged/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
  });

  it("no Cancel button when the order cannot be canceled; support opens the help link", async () => {
    const bridge = fakeBridge();
    render(<OrderTrackerView outcome={ok({ ...sampleOrder, can_cancel: false })} bridge={bridge} timeZone={undefined} />);
    expect(screen.queryByRole("button", { name: "Cancel order" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Get help" }));
    await waitFor(() => expect(bridge.links).toEqual([sampleOrder.support_url]));
  });
});
