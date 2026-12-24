// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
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
    await userEvent.click(await screen.findByRole("button", { name: "I've paid" }));
    await waitFor(() => expect(bridge.messages).toEqual(["I've paid. How is my order?"]));
  });

  it("an app that refuses to open the page: the link can be copied, and the person can still say they paid", async () => {
    const bridge = { ...fakeBridge(), openLink: async () => false };
    const user = userEvent.setup(); // brings a clipboard
    render(<CheckoutCardView data={sampleCheckout} bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /Pay securely on DJL Order/ }));
    expect(await screen.findByText(/didn't open the page/)).toBeTruthy();
    expect(screen.queryByText("Something went wrong. Try again.")).toBeNull();
    expect((screen.getByRole("textbox", { name: "Link to the page" }) as HTMLInputElement).value).toBe(sampleCheckout.checkout_url);
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText(/Link copied/)).toBeTruthy();
    expect(await navigator.clipboard.readText()).toBe(sampleCheckout.checkout_url);
    expect(screen.getByRole("button", { name: "I've paid" })).toBeTruthy();
  });

  it("no clipboard either: the link is selected, and the card says so", async () => {
    const bridge = { ...fakeBridge(), openLink: async () => false };
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("NotAllowedError"));
    render(<CheckoutCardView data={sampleCheckout} bridge={bridge} />);
    await user.click(screen.getByRole("button", { name: /Pay securely on DJL Order/ }));
    await user.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(await screen.findByText(/The link is selected/)).toBeTruthy();
    const field = screen.getByRole("textbox", { name: "Link to the page" }) as HTMLInputElement;
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, sampleCheckout.checkout_url.length]);
  });

  it("a link that ran out cannot be opened; a new one is one tap away", async () => {
    const bridge = fakeBridge();
    render(<CheckoutCardView data={{ ...sampleCheckout, expires_at: "2020-01-01T00:00:00Z" }} bridge={bridge} />);
    expect(screen.getByText("The payment link ran out. Nothing was charged.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Pay securely/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Get a new link" }));
    await waitFor(() => expect(bridge.messages).toHaveLength(1));
    expect(bridge.links).toEqual([]);
  });
});
