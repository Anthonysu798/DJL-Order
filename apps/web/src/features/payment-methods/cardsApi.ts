// Browser calls for /account/payment-methods (apps/api routes/savedCards.ts).
import type { FinishCardSetupBody, MockCardAction, SavedCards, SetCardChatBody, StartCardSetupResult } from "@maple/contracts";
import { ApiFailure, apiCall } from "../api/index.ts";

const one = (id: string) => `/v1/me/cards/${encodeURIComponent(id)}` as const;

export const cardsApi = {
  start: () => apiCall<StartCardSetupResult>("POST", "/v1/me/cards/setup"),
  finish: (body: FinishCardSetupBody) => apiCall<SavedCards>("POST", "/v1/me/cards", body),
  setChat: (id: string, body: SetCardChatBody) => apiCall<SavedCards>("PUT", `${one(id)}/chat`, body),
  remove: (id: string) => apiCall<SavedCards>("DELETE", one(id)),
  mockCard: (body: MockCardAction) => apiCall("POST", "/v1/dev/mock-payments/card", body),
};

export type CardProblem = "again" | "limited" | "full" | "notYet" | "failed";

export function problemOf(e: unknown): CardProblem {
  if (!(e instanceof ApiFailure)) return "failed";
  if (e.code === "STEP_UP_REQUIRED" || e.code === "SIGN_IN_REQUIRED") return "again";
  if (e.code === "RATE_LIMITED") return "limited";
  if (e.code === "CHANNEL_PAUSED") return "notYet";
  return e.details["reason"] === "TOO_MANY_CARDS" ? "full" : "failed";
}
