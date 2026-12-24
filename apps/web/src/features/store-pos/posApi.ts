// /v1/merchant/stores/{id}/pos, and the sentence each refusal gets.
import type { DeliverectCode, FinishPosLinkBody, PosLinkFinished, PosLinkStart, PosLinkView, PosLocations, PosTaxChoices, PosTaxesView, TillProvider } from "@maple/contracts";
import type { MessageKey } from "@maple/i18n";
import { ApiFailure, apiCall } from "../api/index.ts";

const base = (storeId: string) => `/v1/merchant/stores/${storeId}/pos` as const;
export const posApi = {
  view: (storeId: string) => apiCall<PosLinkView>("GET", base(storeId)),
  connect: (storeId: string) => apiCall<PosLinkStart>("POST", `${base(storeId)}/square/connect`),
  deliverectCode: (storeId: string) => apiCall<DeliverectCode>("POST", `${base(storeId)}/deliverect/code`),
  finish: (body: FinishPosLinkBody) => apiCall<PosLinkFinished>("POST", "/v1/merchant/pos/square/finish", body),
  locations: (storeId: string) => apiCall<PosLocations>("GET", `${base(storeId)}/square/locations`),
  choose: (storeId: string, locationId: string) => apiCall<PosLinkView>("POST", `${base(storeId)}/square/location`, { location_id: locationId }),
  taxes: (storeId: string) => apiCall<PosTaxesView>("GET", `${base(storeId)}/taxes`),
  saveTaxes: (storeId: string, body: PosTaxChoices) => apiCall<PosLinkView>("PUT", `${base(storeId)}/taxes`, body),
  sync: (storeId: string) => apiCall<PosLinkView>("POST", `${base(storeId)}/sync`),
  tabletOnly: (storeId: string) => apiCall<PosLinkView>("POST", `${base(storeId)}/tablet-only`),
};

/** Company names: the same in every language. */
export const TILL_NAME = { SQUARE: "Square", DELIVERECT: "Deliverect" } as const satisfies Record<TillProvider, string>;

/** Moving where orders go needs a sign-in of the last ten minutes. */
export const needsSignIn = (e: unknown): boolean => e instanceof ApiFailure && (e.code === "STEP_UP_REQUIRED" || e.code === "UNAUTHENTICATED");

const BY_REASON: Readonly<Record<string, MessageKey>> = {
  LOCATION_TAKEN: "pos.errors.taken", ALREADY_LINKED: "pos.errors.linked", NOT_LINKED: "pos.errors.notLinked", QUEBEC_POS: "pos.errors.quebec", OTHER_ACCOUNT: "pos.errors.otherAccount",
  SWITCHED_OFF: "pos.notAvailable", NOT_SET_UP: "pos.notAvailable", NOT_CONFIRMED: "pos.finish.gone", LOCATION_UNUSABLE: "pos.location.none",
};

export function posErrorKey(e: unknown): MessageKey {
  if (!(e instanceof ApiFailure)) return "shell.errors.actionFailed";
  const reason = typeof e.details["reason"] === "string" ? BY_REASON[e.details["reason"]] : undefined;
  if (reason) return reason;
  switch (e.code) {
    case "ROLE_NOT_ALLOWED": return "pos.ownerOnly";
    case "PROVIDER_UNAVAILABLE": return "pos.errors.unavailable";
    case "RATE_LIMITED": return "pos.errors.tooMany";
    default: return "shell.errors.actionFailed";
  }
}
