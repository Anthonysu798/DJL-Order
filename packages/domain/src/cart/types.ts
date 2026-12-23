// Cart as a pure value (specs/03 §1). Lines reference menu entries by stable key so they survive re-publishes (CART-009).
import type { Cents } from "../money/index.ts";
import type { MenuContent } from "../catalog/index.ts";
import type { Fulfillment } from "../pricing/index.ts";

export interface CartOptionPick {
  readonly groupKey: string;
  readonly optionKey: string;
  readonly qty: number;
}

export interface CartLine {
  readonly id: string;
  readonly itemKey: string;
  readonly qty: number;
  readonly options: readonly CartOptionPick[];
  readonly instructions: string | null;
  readonly forPerson: string | null;
}

export interface CartDraft {
  readonly lines: readonly CartLine[];
  readonly fulfillment: Fulfillment | null;
  readonly kitchenNote: string | null;
}

/** The store's active menu plus what is unavailable right now (86 overlay and closed category windows). */
export interface CartMenu {
  readonly content: MenuContent;
  readonly unavailableItems: ReadonlySet<string>;
  readonly unavailableOptions: ReadonlySet<string>;
}

export type CartOp =
  | { readonly op: "add"; readonly itemKey: string; readonly qty: number; readonly options: readonly CartOptionPick[]; readonly instructions?: string; readonly forPerson?: string }
  | { readonly op: "set_quantity"; readonly lineId: string; readonly qty: number }
  | { readonly op: "replace_options"; readonly lineId: string; readonly options: readonly CartOptionPick[] }
  | { readonly op: "remove"; readonly lineId: string }
  | { readonly op: "set_fulfillment"; readonly fulfillment: Fulfillment }
  | { readonly op: "set_kitchen_note"; readonly note: string | null };

export type CartWarningCode = "NEAR_MAX_ORDER" | "NOTE_SANITIZED";
export interface CartWarning {
  readonly code: CartWarningCode;
  readonly lineId?: string;
}

export interface CartLimits {
  /** Store max_order_cents (CART-013, default $500). */
  readonly maxOrderCents: Cents;
}

export const MAX_CART_LINES = 50;
export const MAX_LINE_QTY = 99;
export const KITCHEN_NOTE_MAX = 200;
export const LINE_INSTRUCTIONS_MAX = 140;
export const FOR_PERSON_MAX = 40;
