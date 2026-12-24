// What the till routes need (02 §10). Square needs a credentials key as well; Deliverect holds no key per restaurant.
import type { DeliverectLinkDeps, PosDeps, PosLinkDeps, TillMessage, TillMessageKind } from "@maple/core";

export interface DeliverectServices {
  readonly link: DeliverectLinkDeps;
  /** Checks the signature on the exact bytes, then reads the message. Throws a PosAdapterError. */
  readonly read: (kind: TillMessageKind, raw: Uint8Array, headers: Headers) => TillMessage;
  /** Our public origin, for the addresses Deliverect is given. */
  readonly webhookBase: string;
}

export interface TillServices {
  readonly till: PosDeps;
  readonly square: PosLinkDeps | null;
  readonly deliverect: DeliverectServices | null;
  readonly livemode: boolean;
}
