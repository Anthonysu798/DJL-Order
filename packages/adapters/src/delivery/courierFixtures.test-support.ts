// Shared by the courier adapter tests: a scripted provider behind an injected fetch, and one order. All data is made up.
import type { CourierFetch } from "./courierHttp.ts";
import { DeliveryAdapterError, type DeliveryCreateRequest, type DeliveryQuoteRequest } from "./types.ts";

export const NOW = new Date("2027-01-15T17:00:00Z");
export const EXTERNAL_ID = "mpl-0194f5a0-1111-7222-8333-444455556666-1";
export const CUSTOMER_PHONE = "+14165550123";
export const CUSTOMER_STREET = "77 Example Ave";

export interface Sent { readonly method: string; readonly url: URL; readonly headers: Headers; readonly body: string; readonly json: Record<string, unknown> }
type Answer = Response | "NETWORK" | "TIMEOUT";

export const json = (status: number, body: unknown): Response => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** Calls `answer` for every request and keeps what was sent. TIMEOUT waits for the caller to give up. */
export function fakeProvider(answer: (sent: Sent) => Answer | Promise<Answer>) {
  const sent: Sent[] = [];
  const fetch: CourierFetch = async (input, init) => {
    const body = typeof init.body === "string" ? init.body : "";
    const one: Sent = { method: init.method ?? "GET", url: new URL(input), headers: new Headers(init.headers), body, json: body.startsWith("{") ? JSON.parse(body) as Record<string, unknown> : {} };
    sent.push(one);
    const a = await answer(one);
    if (a === "NETWORK") throw new TypeError("fetch failed");
    if (a !== "TIMEOUT") return a;
    return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
  };
  return { fetch, sent };
}

export async function failure(work: Promise<unknown>): Promise<DeliveryAdapterError> {
  try {
    await work;
  } catch (error) {
    if (error instanceof DeliveryAdapterError) return error;
    throw error;
  }
  throw new Error("expected a DeliveryAdapterError");
}

export const quoteRequest: DeliveryQuoteRequest = {
  pickup: { lat: 43.6453, lng: -79.3806, province: "ON", postalCode: "M5J 1A7", addressLine1: "1 Test St", city: "Toronto" },
  dropoff: { lat: 43.66, lng: -79.39, province: "ON", postalCode: "M5S 1A1", line1: CUSTOMER_STREET, line2: "Unit 5", city: "Toronto" },
  pickupReadyAt: new Date(NOW.getTime() + 20 * 60_000), orderValueCents: 2500,
};

export const createRequest: DeliveryCreateRequest = {
  externalId: EXTERNAL_ID, quoteId: "dqt_quote1", reference: "A7K2",
  pickup: { name: "Test Noodles", addressLine1: "1 Test St", city: "Toronto", province: "ON", postalCode: "M5J 1A7", phone: "+14165550100", instructions: "Side door" },
  dropoff: {
    line1: CUSTOMER_STREET, line2: "Unit 5", city: "Toronto", province: "ON", postalCode: "M5S 1A1", lat: 43.66, lng: -79.39,
    contactName: "Maria L.", contactPhone: CUSTOMER_PHONE, notes: `Buzz 5\u200B\n${"x".repeat(400)}`, contactless: false,
  },
  pickupReadyAt: new Date(NOW.getTime() + 20 * 60_000), orderValueCents: 2500, tipCents: 300, items: [{ name: "Beef noodle soup", quantity: 2 }],
};
