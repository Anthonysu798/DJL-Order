// What a failed board action means for the screen (specs/08 §10, 06 §5 error codes). 409 ORDER_CHANGED carries the
// order as the server now has it: the card is replaced with it and staff get a calm notice, never a scary error.
import { BoardOrder } from "@maple/contracts";
import { ApiFailure } from "../api/index.ts";

export type ActionOutcome =
  | { readonly kind: "changed"; readonly order: BoardOrder; readonly acceptedBy: string | null }
  | { readonly kind: "tooLarge" }
  | { readonly kind: "role" }
  | { readonly kind: "stepUp" }
  | { readonly kind: "gone" }
  | { readonly kind: "invalid" }
  /** EC-243: the store is stopped for food safety, so no food leaves the kitchen. */
  | { readonly kind: "stopped" }
  | { readonly kind: "offline" }
  | { readonly kind: "failed" };

export function outcomeOf(error: unknown): ActionOutcome {
  if (!(error instanceof ApiFailure)) return { kind: "failed" };
  switch (error.code) {
    case "ORDER_CHANGED": {
      // Server data is still validated: a malformed order never reaches the board (AGENTS §5 untrusted input).
      const parsed = BoardOrder.safeParse(error.details["order"]);
      const by = error.details["accepted_by"];
      return parsed.success ? { kind: "changed", order: parsed.data, acceptedBy: typeof by === "string" && by ? by.slice(0, 40) : null } : { kind: "invalid" };
    }
    case "CHANGES_TOO_LARGE": return { kind: "tooLarge" };
    case "ROLE_NOT_ALLOWED": return { kind: "role" };
    case "STEP_UP_REQUIRED": return { kind: "stepUp" }; // refunds need a fresh sign-in (AGENTS §5)
    case "NOT_FOUND": return { kind: "gone" };
    case "INVALID_TRANSITION": return { kind: error.details["reason"] === "SAFETY_STOP" ? "stopped" : "invalid" };
    case "OFFLINE": return { kind: "offline" };
    default: return { kind: "failed" };
  }
}
