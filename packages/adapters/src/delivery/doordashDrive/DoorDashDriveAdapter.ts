// DoorDash Drive behind the same port (M11 plan §4.6). DoorDash knows a delivery only by the id we choose, refuses a
// second one with the same id (409) and finds it by that id, which is what makes a lost answer safe.
//
// Deliveries are created directly, not by accepting a quote. Accepting books under the id the quote was made with, and
// a price is asked for before the order (and our `mpl-…` id) exists. A lookup by our id would then find nothing and a
// second courier could be booked. So a quote is only a price check: `quoteId` is not used, and the price that counts
// is `costCents` of the created delivery.
// Docs: https://developer.doordash.com/en-US/api/drive/ · https://developer.doordash.com/en-US/docs/drive/reference/errors ·
// https://developer.doordash.com/en-US/docs/drive/how_to/quote_deliveries (a quote holds for 5 minutes)
import { randomUUID } from "node:crypto";
import { createHasSettled } from "../courierFacts.ts";
import { asLookup, CALL_TIMEOUT_MS, exchange, isOk, readReply, replyError, type CourierFetch, type CourierHttpOptions, type CourierReply } from "../courierHttp.ts";
import {
  DeliveryAdapterError, type CourierAdapterFactory, type DeliveryAdapter, type DeliveryCreateRequest, type DeliveryLookupHint, type DeliveryQuote,
  type DeliveryQuoteRequest, type DeliverySnapshot, type DoorDashDriveAccountRef,
} from "../types.ts";
import { doorDashDeliverySchema, doorDashQuoteSchema, doorDashSnapshot } from "./doordashDelivery.ts";
import { doorDashJwt } from "./doordashJwt.ts";
import { doorDashCreateBody, doorDashQuoteBody } from "./doordashRequests.ts";

const API = "https://openapi.doordash.com/drive/v2";
const QUOTE_TTL_MS = 5 * 60_000;

interface Deps { readonly fetch: CourierFetch; readonly now: () => Date; readonly timeoutMs: number }
interface Call { readonly method: "GET" | "POST" | "PUT"; readonly path: string; readonly body?: unknown; readonly effect: boolean; readonly signal: AbortSignal }

const unknown = (code: string) => new DeliveryAdapterError("UNKNOWN_OUTCOME", code);

class DoorDashDriveAdapter implements DeliveryAdapter {
  readonly provider = "DOORDASH_DRIVE" as const;
  readonly #account: DoorDashDriveAccountRef; // private field: never printed with the adapter
  readonly #deps: Deps;

  constructor(account: DoorDashDriveAccountRef, deps: Deps) {
    this.#account = account;
    this.#deps = deps;
  }

  /** Asks for a delivery that can't exist: "not found" proves DoorDash knows the keys. */
  async check(): Promise<void> {
    await this.#read(`mplc-${randomUUID()}`, this.#signal());
  }

  async quote(req: DeliveryQuoteRequest): Promise<DeliveryQuote> {
    const now = this.#deps.now();
    const id = `mplq-${randomUUID()}`; // never an id that `create` or `get` will use
    const reply = await this.#call({ method: "POST", path: "/quotes", body: doorDashQuoteBody(req, id, this.#account, now), effect: false, signal: this.#signal() });
    if (!isOk(reply)) throw replyError(reply, false);
    const q = readReply(doorDashQuoteSchema, reply, false);
    if (q.currency.toUpperCase() !== "CAD") throw new DeliveryAdapterError("REJECTED", "currency_not_cad");
    return { externalQuoteId: id, feeCents: q.fee, pickupEta: q.pickup_time_estimated, dropoffEta: q.dropoff_time_estimated, expiresAt: new Date(now.getTime() + QUOTE_TTL_MS) };
  }

  async create(req: DeliveryCreateRequest): Promise<DeliverySnapshot> {
    const signal = this.#signal();
    const body = doorDashCreateBody(req, this.#account, this.#deps.now());
    checkedId(req.externalId);
    const reply = await this.#call({ method: "POST", path: "/deliveries", body, effect: true, signal });
    if (reply.status === 409) return this.#adopt(req.externalId, signal);
    if (!isOk(reply)) throw replyError(reply, true);
    return this.#snapshot(reply, req.externalId);
  }

  async get(externalId: string, known?: DeliveryLookupHint): Promise<DeliverySnapshot | null> {
    return asLookup(async () => {
      const found = await this.#read(externalId, this.#signal());
      if (!found && known?.requestedAt && !createHasSettled(known.requestedAt, this.#deps.now())) throw unknown("not_found_yet");
      return found;
    });
  }

  /** Only until a Dasher is assigned; after that DoorDash answers 409 and support has to be called. */
  async cancel(externalId: string): Promise<DeliverySnapshot> {
    const reply = await this.#call({ method: "PUT", path: `/deliveries/${checkedId(externalId)}/cancel`, effect: true, signal: this.#signal() });
    if (!isOk(reply)) throw replyError(reply, true);
    const snap = this.#snapshot(reply, externalId);
    if (snap.status !== "CANCELED") throw unknown("cancel_not_confirmed"); // the caller looks again
    return snap;
  }

  /** 409 = this id is taken. Ids are ours alone, so it is our own earlier request: read it. */
  async #adopt(externalId: string, signal: AbortSignal): Promise<DeliverySnapshot> {
    const found = await this.#read(externalId, signal).catch(() => null);
    if (!found) throw unknown("duplicate_delivery");
    return found;
  }

  async #read(externalId: string, signal: AbortSignal): Promise<DeliverySnapshot | null> {
    const reply = await this.#call({ method: "GET", path: `/deliveries/${checkedId(externalId)}`, effect: false, signal });
    // DoorDash's errors always carry a `code`; a 404 without one is some other server and proves nothing.
    if (reply.status === 404) {
      if (typeof (reply.json as { code?: unknown } | null | undefined)?.code === "string") return null;
      throw unknown("http_404");
    }
    if (!isOk(reply)) throw replyError(reply, false);
    return this.#snapshot(reply, externalId);
  }

  #snapshot(reply: CourierReply, externalId: string): DeliverySnapshot {
    const d = readReply(doorDashDeliverySchema, reply, true);
    if (d.external_delivery_id !== externalId) throw unknown("other_delivery");
    return doorDashSnapshot(d);
  }

  #signal(): AbortSignal {
    return AbortSignal.timeout(this.#deps.timeoutMs);
  }

  #call(c: Call): Promise<CourierReply> {
    return exchange(this.#deps.fetch, {
      method: c.method, url: `${API}${c.path}`, effect: c.effect, signal: c.signal,
      headers: { authorization: `Bearer ${doorDashJwt(this.#account.credentials, this.#deps.now())}`, ...(c.body === undefined ? {} : { "content-type": "application/json" }) },
      body: c.body === undefined ? undefined : JSON.stringify(c.body),
    });
  }
}

/** It becomes part of the address. DoorDash allows [a-zA-Z0-9-._~]; dots are left out so it can never mean a folder. */
function checkedId(id: string): string {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) throw new DeliveryAdapterError("REJECTED", "invalid_external_id");
  return id;
}

/** Call once per process; the returned function gives an adapter for one restaurant's account. */
export function doorDashDriveFactory(options: CourierHttpOptions = {}): CourierAdapterFactory<DoorDashDriveAccountRef> {
  const deps: Deps = { fetch: options.fetch ?? ((input, init) => fetch(input, init)), now: options.now ?? (() => new Date()), timeoutMs: options.timeoutMs ?? CALL_TIMEOUT_MS };
  return (account) => {
    if (account.provider !== "DOORDASH_DRIVE" || !account.credentials.signingSecret) throw new DeliveryAdapterError("REJECTED", "invalid_account");
    return new DoorDashDriveAdapter(account, deps);
  };
}
