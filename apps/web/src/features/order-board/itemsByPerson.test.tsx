import { I18nProvider } from "@maple/i18n";
import { messagesFor } from "@maple/i18n/server";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CardItems } from "./CardItems.tsx";
import { itemsByPerson } from "./itemsByPerson.ts";
import { Ticket } from "./KitchenTicket.tsx";
import { testOrder } from "./testOrder.ts";

const [plain] = testOrder().items;
if (!plain) throw new Error("the sample order has no dish");
const item = (n: number, for_person: string | null, name = "Tea") => ({ ...plain, order_item_id: `00000000-0000-7000-8000-00000000000${n}`, name, for_person });
const order = testOrder({ customer_label: "Wei L.", items: [item(1, "Mei"), item(2, null), item(3, "Sam"), item(4, "mei", "Rice")] });

describe("a group order for the kitchen (CART-015)", () => {
  it("puts each person's dishes together; unnamed ones go to who ordered", () => {
    expect(itemsByPerson(order).map((b) => [b.name, b.items.map((i) => i.name)])).toEqual([["Mei", ["Tea", "Rice"]], ["Wei L.", ["Tea"]], ["Sam", ["Tea"]]]);
  });
  it("an order without names is one list without headings", () => {
    expect(itemsByPerson({ ...order, items: [item(1, null), item(2, null)] })).toEqual([{ name: null, items: [item(1, null), item(2, null)] }]);
  });
  it.each([["ticket", <Ticket key="t" order={order} timeZone="America/Toronto" />], ["board card", <CardItems key="c" order={order} />]])("the %s names each person once", (_, node) => {
    const html = renderToStaticMarkup(<I18nProvider locale="en-CA" messages={messagesFor("en-CA")}>{node}</I18nProvider>);
    expect(html.match(/For Mei/gi)).toHaveLength(1);
    expect(html.match(/For Sam/g)).toHaveLength(1);
    expect(html.indexOf("For Mei")).toBeLessThan(html.indexOf("Rice"));
    expect(html.indexOf("Rice")).toBeLessThan(html.indexOf("For Sam"));
  });
});
