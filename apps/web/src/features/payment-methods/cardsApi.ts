// Browser calls for /account/payment-methods (apps/api routes/savedCards.ts).
import type { CardForm, SaveCardBody, SavedCards, SetCardChatBody } from "@maple/contracts";
import type { ReactNode } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

const one = (id: string) => `/v1/me/cards/${encodeURIComponent(id)}` as const;

export const cardsApi = {
  form: () => apiCall<CardForm>("POST", "/v1/me/cards/form"),
  save: (body: SaveCardBody) => apiCall<SavedCards>("POST", "/v1/me/cards", body),
  setChat: (id: string, body: SetCardChatBody) => apiCall<SavedCards>("PUT", `${one(id)}/chat`, body),
  remove: (id: string) => apiCall<SavedCards>("DELETE", one(id)),
};

export type CardProblem = "again" | "limited" | "full" | "notYet" | "failed";

export function problemOf(e: unknown): CardProblem {
  if (!(e instanceof ApiFailure)) return "failed";
  if (e.code === "STEP_UP_REQUIRED" || e.code === "SIGN_IN_REQUIRED") return "again";
  if (e.code === "RATE_LIMITED") return "limited";
  if (e.code === "CHANNEL_PAUSED") return "notYet";
  return e.details["reason"] === "TOO_MANY_CARDS" ? "full" : "failed";
}

/** The bank's answer about the card itself; the form stays open so another card can be typed. */
export type CardRefusal = "refused" | "needsBank";
export interface CardFormProps {
  readonly describedBy: string;
  readonly onToken: (cardToken: string) => Promise<CardRefusal | null>;
  readonly onCancel: () => void;
  readonly children: ReactNode;
}

export function refusalOf(e: unknown): CardRefusal | null {
  if (!(e instanceof ApiFailure)) return null;
  const reason = e.details["reason"];
  return reason === "CARD_REFUSED" ? "refused" : reason === "CARD_NEEDS_BANK" ? "needsBank" : null;
}
