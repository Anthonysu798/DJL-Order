// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge, sampleCheckout } from "../../samples/index.ts";
import { CheckoutCardView } from "./CheckoutCardView.tsx";

afterEach(cleanup);

describe("checkout-card", () => {
  it("shows store, total and not-charged note; Pay opens the checkout link", async () => {
    const bridge = fakeBridge();
    render(<CheckoutCardView data={sampleCheckout} bridge={bridge} />);
    expect(screen.getByText("Maple Noodle Bar")).toBeTruthy();
    expect(screen.getByText("$40.67")).toBeTruthy();
    expect(screen.getByText("Not charged yet")).toBeTruthy();
    expect(screen.getByText(/Link expires in/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Pay securely on DJL Order/ }));
    await waitFor(() => expect(bridge.links).toEqual([sampleCheckout.checkout_url]));
  });

  it("an expired link cannot be opened", () => {
    render(<CheckoutCardView data={{ ...sampleCheckout, expires_at: "2020-01-01T00:00:00Z" }} bridge={fakeBridge()} />);
    expect(screen.getByText("This link has expired. Ask for a new one.")).toBeTruthy();
    expect((screen.getByRole("button", { name: /Pay securely/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
