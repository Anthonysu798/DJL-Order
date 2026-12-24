// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { fakeBridge, ok, SAMPLE_TOKEN, sampleCart, sampleCompactMenu, sampleFullMenu, toolError } from "../../samples/index.ts";
import { MenuView } from "./MenuView.tsx";

afterEach(cleanup);

const created = ok({ ...sampleCart, lines: [], item_count: 0, subtotal_cents: 0, revision: 0, cart_token: SAMPLE_TOKEN });

describe("menu", () => {
  it("lists categories and items; sold-out items cannot be opened", () => {
    render(<MenuView menu={sampleCompactMenu} fullMenu={sampleFullMenu} bridge={fakeBridge()} />);
    expect(screen.getByRole("heading", { name: "Maple Noodle Bar" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Drinks" })).toBeTruthy();
    expect((screen.getByRole("button", { name: /Beef noodle soup/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("S4: says the service fee with the prices, before anything is added", () => {
    render(<MenuView menu={sampleCompactMenu} fullMenu={sampleFullMenu} bridge={fakeBridge()} />);
    expect(screen.getByText("+ $1.00 service fee per order")).toBeTruthy();
  });

  it("S3: a dish that says none doesn't read as none once a topping has an allergen or no answer", async () => {
    const topping = { stable_key: "peanuts", name: "Peanuts", price_delta_cents: 0, is_default: false, available: true, allergens: ["PEANUTS" as const], nested_group_key: null };
    const none = <T extends object>(x: T) => ({ ...x, allergens: [] });
    const menu = {
      ...sampleFullMenu, categories: sampleFullMenu.categories.map((c) => ({ ...c, items: c.items.map(none) })),
      groups: sampleFullMenu.groups.map((g) => (g.stable_key === "size" ? { ...g, options: g.options.map(none) }
        : { ...g, max_qty_per_option: 1, options: [topping, { ...topping, stable_key: "chili", name: "Chili oil", allergens: "UNKNOWN" as const }] })),
    };
    render(<MenuView menu={sampleCompactMenu} fullMenu={menu} bridge={fakeBridge()} />);
    await userEvent.click(screen.getByRole("button", { name: /Dan dan noodles/ }));
    expect(screen.getByRole("status").textContent).toBe("Allergens depend on your choices");
    await userEvent.click(screen.getByRole("checkbox", { name: /Peanuts/ }));
    expect(screen.getByRole("status").textContent).toBe("Contains Peanuts");
    await userEvent.click(screen.getByRole("checkbox", { name: /Chili oil/ }));
    expect(screen.getByRole("status").textContent).toBe("Contains Peanuts. For the rest, ask the restaurant");
  });

  it("search narrows the list", async () => {
    render(<MenuView menu={sampleCompactMenu} fullMenu={sampleFullMenu} bridge={fakeBridge()} />);
    await userEvent.type(screen.getByRole("searchbox"), "soy");
    expect(screen.queryByText("Dan dan noodles")).toBeNull();
    expect(screen.getByText("Soy milk")).toBeTruthy();
  });

  it("first Add creates the cart, then adds the line with its options and the server revision", async () => {
    const bridge = fakeBridge({ create_cart: created, update_cart: ok(sampleCart) });
    render(<MenuView menu={sampleCompactMenu} fullMenu={sampleFullMenu} bridge={bridge} />);
    await userEvent.click(screen.getByRole("button", { name: /Dan dan noodles/ }));
    await userEvent.click(screen.getByRole("radio", { name: /Large/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add · $17.50" }));
    await waitFor(() => expect(bridge.calls.map((c) => c.name)).toEqual(["create_cart", "update_cart"]));
    expect(bridge.calls[0]?.args).toMatchObject({ store_slug: "maple-noodle-bar" });
    expect(bridge.calls[1]?.args).toMatchObject({
      cart_id: sampleCart.cart_id, cart_token: SAMPLE_TOKEN, expected_revision: 0,
      operations: [{ op: "add", item_key: "dan-dan", quantity: 1, options: [{ group_key: "size", option_key: "large", quantity: 1 }] }],
    });
    await screen.findByText("2 items");
    expect(screen.getByText(/\$35\.00/)).toBeTruthy();
    expect(bridge.saved.at(-1)?.hidden).toEqual({ cart_token: SAMPLE_TOKEN });
    await userEvent.click(screen.getByRole("button", { name: "Review cart" }));
    expect(bridge.messages).toEqual(["Show me my cart"]);
  });

  it("a revision conflict re-reads the cart and shows catalog copy", async () => {
    const bridge = fakeBridge({ create_cart: created, update_cart: toolError("REVISION_CONFLICT", "The cart changed. Try again."), get_cart: ok(sampleCart) });
    render(<MenuView menu={sampleCompactMenu} fullMenu={sampleFullMenu} bridge={bridge} />);
    await userEvent.click(screen.getByRole("button", { name: /Soy milk/ }));
    await userEvent.click(screen.getByRole("button", { name: "Add · $3.50" }));
    expect(await screen.findByText("Your cart changed in another place. Showing the latest version.")).toBeTruthy();
    expect(bridge.calls.map((c) => c.name)).toEqual(["create_cart", "update_cart", "get_cart"]);
  });

  it("EC-239: 'the cheapest' shows that short list first, and the whole menu on request", async () => {
    const ranked = [{ item_key: "soy-milk", name: "Soy milk", price_cents: 350, available: true, has_required_options: false, category: "Drinks" }];
    render(<MenuView menu={{ ...sampleCompactMenu, ranked, ranked_by: "PRICE_LOW" }} fullMenu={sampleFullMenu} bridge={fakeBridge()} />);
    expect(screen.getByRole("heading", { name: "Cheapest first" })).toBeTruthy();
    expect(screen.queryByText("Dan dan noodles")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "See the whole menu" }));
    expect(screen.getByText("Dan dan noodles")).toBeTruthy();
  });
});
