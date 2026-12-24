// Three made-up orders for the demo. Amounts are fixed samples in cents; nothing here computes a price.
export interface SampleOrder {
  readonly key: "milk" | "sushi" | "pizza";
  readonly assistant: string;
  readonly store: string;
  readonly code: string;
  readonly name: string;
  readonly pin: string;
  readonly totalCents: number;
  readonly taxCents: number;
  readonly items: readonly { readonly part: "first" | "second"; readonly quantity: number; readonly cents: number }[];
  readonly side: { readonly code: string; readonly quantity: number };
  readonly sideReady: { readonly code: string; readonly quantity: number };
}
export const FEE_CENTS = 100;
export const SAMPLE_ORDERS: readonly SampleOrder[] = [
  { key: "milk", assistant: "ChatGPT", store: "Boba Lab King St", code: "YM2-69C", name: "Wei L", pin: "4821", totalCents: 1526, taxCents: 176, items: [{ part: "first", quantity: 2, cents: 1250 }], side: { code: "R4T-8KD", quantity: 1 }, sideReady: { code: "M2C-5WJ", quantity: 3 } },
  { key: "sushi", assistant: "Claude", store: "Harbour Sushi Bar", code: "K7P-2QX", name: "Nadia M", pin: "9036", totalCents: 2921, taxCents: 336, items: [{ part: "first", quantity: 2, cents: 1790 }, { part: "second", quantity: 1, cents: 695 }], side: { code: "H9V-3LN", quantity: 2 }, sideReady: { code: "T6B-7QE", quantity: 1 } },
  { key: "pizza", assistant: "ChatGPT", store: "Slice House Queen West", code: "EWK-855", name: "Ana R", pin: "2750", totalCents: 2373, taxCents: 273, items: [{ part: "first", quantity: 1, cents: 2000 }], side: { code: "W8F-2XA", quantity: 1 }, sideReady: { code: "C3N-9PG", quantity: 2 } },
];
/** What the phone's bill lists: the dishes, our fee, the tax. */
export const lineCount = (o: SampleOrder) => o.items.length + 2;
/** The name of a dish in the messages. Only the sushi order has a second one. */
export const itemKey = (o: SampleOrder, part: "first" | "second") => (part === "second" ? "landing.sample.sushi.second" as const : `landing.sample.${o.key}.first` as const);
