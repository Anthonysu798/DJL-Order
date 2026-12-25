// While /v1/me/cards answers: the settings frame with the shapes of the cards (or nothing yet, for somebody signed out).
import { CardsLoading } from "@/features/payment-methods/index.ts";

export default function Loading() {
  return <CardsLoading />;
}
