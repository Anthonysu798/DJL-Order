// Uber Direct on one restaurant's own account (M11 plan §4.6, 05 §4). One create call = one request: a lost answer is
// UNKNOWN_OUTCOME and is looked up, never sent again from here (EC-261).
// Docs: https://github.com/uber/uber-direct-sdk/blob/main/src/deliveries/openapi.yaml (Uber's own OpenAPI file: paths,
// fields, error codes). The reference page https://developer.uber.com/docs/deliveries/api-reference/daas could not be read
// without a browser: compare the two before going live.
import { createHasSettled } from "../courierFacts.ts";
import { asLookup, CALL_TIMEOUT_MS, courierFetch, exchange, isOk, readReply, replyError, type CourierFetch, type CourierHttpOptions, type CourierReply } from "../courierHttp.ts";
import {
  DeliveryAdapterError, type CourierAdapterFactory, type DeliveryAdapter, type DeliveryCreateRequest, type DeliveryLookupHint, type DeliveryQuote,
  type DeliveryQuoteRequest, type DeliverySnapshot, type UberDirectAccountRef,
} from "../types.ts";
import { UBER_DELIVERY_ID, uberDeliverySchema, uberListModeSchema, uberQuoteSchema, uberSnapshot, type UberDelivery } from "./uberDelivery.ts";
import { searchUberDelivery } from "./uberLookup.ts";
import { uberCreateBody, uberQuoteBody } from "./uberRequests.ts";
import { createUberTokenCache, type UberTokenCache } from "./uberToken.ts";

const API = "https://api.uber.com/v1/customers";
const LIST_MAX_BYTES = 4 * 1024 * 1024;
/** Sent with a 400, but the delivery may exist: Uber gave up waiting, or this quote already became a delivery. */
const MAYBE_BOOKED = new Set(["request_timeout", "used_quote"]);

interface Deps { readonly fetch: CourierFetch; readonly now: () => Date; readonly timeoutMs: number; readonly tokens: UberTokenCache }
interface Call { readonly method: "GET" | "POST"; readonly path: string; readonly body?: unknown; readonly effect: boolean; readonly signal: AbortSignal; readonly maxBytes?: number }

const unknown = (code: string) => new DeliveryAdapterError("UNKNOWN_OUTCOME", code);

class UberDirectAdapter implements DeliveryAdapter {
  readonly provider = "UBER_DIRECT" as const;
  readonly #account: UberDirectAccountRef; // private field: never printed with the adapter
  readonly #deps: Deps;

  constructor(account: UberDirectAccountRef, deps: Deps) {
    this.#account = account;
    this.#deps = deps;
  }

  /** A token, then one entry of the account's own list: proves the keys, the customer id and that the account is open. */
  async check(): Promise<void> {
    const reply = await this.#call({ method: "GET", path: "/deliveries?limit=1", effect: false, signal: this.#signal(), maxBytes: LIST_MAX_BYTES });
    if (!isOk(reply)) throw replyError(reply, false);
    // Test keys on the live site book nobody; live keys on a test server send a real courier (RT-210). An empty list tells nothing.
    const listed = uberListModeSchema.safeParse(reply.json);
    if (listed.success && listed.data.data.some((d) => typeof d.live_mode === "boolean" && d.live_mode !== this.#account.livemode)) throw new DeliveryAdapterError("REJECTED", "livemode_mismatch");
  }

  async quote(req: DeliveryQuoteRequest): Promise<DeliveryQuote> {
    const now = this.#deps.now();
    const body = uberQuoteBody(req, this.#account, now);
    const reply = await this.#call({ method: "POST", path: "/delivery_quotes", body, effect: false, signal: this.#signal() });
    if (!isOk(reply)) throw replyError(reply, false);
    const q = readReply(uberQuoteSchema, reply, false);
    if ((q.currency_type ?? q.currency)?.toUpperCase() !== "CAD") throw new DeliveryAdapterError("REJECTED", "currency_not_cad");
    return { externalQuoteId: q.id, feeCents: q.fee, pickupEta: new Date(now.getTime() + q.pickup_duration * 60_000), dropoffEta: q.dropoff_eta, expiresAt: q.expires };
  }

  async create(req: DeliveryCreateRequest): Promise<DeliverySnapshot> {
    const signal = this.#signal();
    const body = uberCreateBody(req, this.#account, this.#deps.now());
    const reply = await this.#call({ method: "POST", path: "/deliveries", body, effect: true, signal });
    if (reply.status === 409) return this.#adopt(reply, req.externalId, signal);
    if (!isOk(reply)) throw replyError(reply, true, MAYBE_BOOKED);
    const d = readReply(uberDeliverySchema, reply, true);
    if (d.external_id && d.external_id !== req.externalId) throw unknown("other_delivery");
    this.#checkMode(d);
    return uberSnapshot(d, req.externalId, req.tipCents);
  }

  async get(externalId: string, known?: DeliveryLookupHint): Promise<DeliverySnapshot | null> {
    return asLookup(async () => {
      const signal = this.#signal();
      let d: UberDelivery;
      if (known?.providerDeliveryId) {
        d = await this.#read(known.providerDeliveryId, signal);
        if (d.external_id && d.external_id !== externalId) throw unknown("other_delivery");
      } else {
        const search = await this.#search(externalId, signal);
        if (!search.found) {
          if (search.readToTheEnd && createHasSettled(known?.requestedAt, this.#deps.now())) return null;
          throw unknown("not_found_yet");
        }
        d = readReply(uberDeliverySchema, { status: 200, json: search.found }, true);
      }
      this.#checkMode(d);
      return uberSnapshot(d, externalId);
    });
  }

  /** Uber's cancel takes no reason. */
  async cancel(externalId: string, _reason: string, known?: DeliveryLookupHint): Promise<DeliverySnapshot> {
    const signal = this.#signal();
    const id = known?.providerDeliveryId ?? await this.#findId(externalId, signal);
    const reply = await this.#call({ method: "POST", path: `/deliveries/${checkedId(id)}/cancel`, effect: true, signal });
    if (!isOk(reply)) throw replyError(reply, true, MAYBE_BOOKED);
    const snap = uberSnapshot(readReply(uberDeliverySchema, reply, true), externalId);
    if (snap.status !== "CANCELED") throw unknown("cancel_not_confirmed"); // the caller looks again
    return snap;
  }

  /** 409 duplicate_delivery names the delivery that is already there. Ours → use it. Somebody else's → ours was refused. */
  async #adopt(reply: CourierReply, externalId: string, signal: AbortSignal): Promise<DeliverySnapshot> {
    const id = (reply.json as { metadata?: { delivery_id?: unknown } } | undefined)?.metadata?.delivery_id;
    if (typeof id !== "string") throw unknown("duplicate_delivery");
    let d: UberDelivery;
    try {
      d = await this.#read(id, signal);
    } catch {
      throw unknown("duplicate_delivery");
    }
    if (!d.external_id) throw unknown("duplicate_delivery");
    if (d.external_id !== externalId) throw new DeliveryAdapterError("REJECTED", "duplicate_delivery");
    this.#checkMode(d);
    return uberSnapshot(d, externalId);
  }

  async #findId(externalId: string, signal: AbortSignal): Promise<string> {
    const search = await asLookup(() => this.#search(externalId, signal));
    if (!search.found) throw search.readToTheEnd ? new DeliveryAdapterError("REJECTED", "not_found") : unknown("not_found_yet");
    return readReply(uberDeliverySchema, { status: 200, json: search.found }, true).id;
  }

  #search(externalId: string, signal: AbortSignal) {
    return searchUberDelivery(async (query) => {
      const reply = await this.#call({ method: "GET", path: `/deliveries?${new URLSearchParams(query).toString()}`, effect: false, signal, maxBytes: LIST_MAX_BYTES });
      if (!isOk(reply)) throw replyError(reply, false);
      return reply.json;
    }, externalId);
  }

  async #read(id: string, signal: AbortSignal): Promise<UberDelivery> {
    const reply = await this.#call({ method: "GET", path: `/deliveries/${checkedId(id)}`, effect: false, signal });
    if (!isOk(reply)) throw replyError(reply, false);
    return readReply(uberDeliverySchema, reply, false);
  }

  /** A live account answering with a test delivery means no courier will come; the other way round a real one will. */
  #checkMode(d: UberDelivery): void {
    if (typeof d.live_mode === "boolean" && d.live_mode !== this.#account.livemode) throw unknown("livemode_mismatch");
  }

  #signal(): AbortSignal {
    return AbortSignal.timeout(this.#deps.timeoutMs);
  }

  async #call(c: Call): Promise<CourierReply> {
    const { credentials, externalCustomerId } = this.#account;
    const token = await this.#deps.tokens.get(credentials);
    const reply = await exchange(this.#deps.fetch, {
      method: c.method, url: `${API}/${externalCustomerId}${c.path}`, effect: c.effect, signal: c.signal, maxBytes: c.maxBytes,
      headers: { authorization: `Bearer ${token}`, ...(c.body === undefined ? {} : { "content-type": "application/json" }) },
      body: c.body === undefined ? undefined : JSON.stringify(c.body),
    });
    if (reply.status === 401) this.#deps.tokens.forget(credentials, token);
    return reply;
  }
}

function checkedId(id: string): string {
  if (!UBER_DELIVERY_ID.test(id)) throw unknown("invalid_delivery_id");
  return id;
}

/** Call once per process; the returned function gives an adapter for one restaurant's account. */
export function uberDirectFactory(options: CourierHttpOptions = {}): CourierAdapterFactory<UberDirectAccountRef> {
  const doFetch: CourierFetch = options.fetch ?? courierFetch;
  const now = options.now ?? (() => new Date());
  const deps: Deps = { fetch: doFetch, now, timeoutMs: options.timeoutMs ?? CALL_TIMEOUT_MS, tokens: createUberTokenCache(doFetch, now) };
  return (account) => {
    // The id becomes part of the address we send the token to.
    if (account.provider !== "UBER_DIRECT" || !/^[A-Za-z0-9_-]{1,100}$/.test(account.externalCustomerId)) throw new DeliveryAdapterError("REJECTED", "invalid_account");
    return new UberDirectAdapter(account, deps);
  };
}
