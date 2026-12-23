// Typed errors thrown by pure domain code. Edges map `code` to the contracts error envelope.
export type DomainErrorCode =
  | "INVALID_AMOUNT"
  | "INVALID_QUANTITY"
  | "INVALID_TIP"
  | "CATEGORY_NOT_ALLOWED"
  | "UNSUPPORTED_PROVINCE"
  | "INVALID_TRANSITION"
  | "CAPTURE_EXCEEDS_AUTHORIZED"
  | "REFUND_NOT_ALLOWED"
  | "REFUND_EXCEEDS_CAPTURED"
  | "AUTHORIZATION_MISMATCH"
  | "CART_NOT_EDITABLE"
  | "INVALID_HOURS"
  | "MENU_UNKNOWN_KEY"
  | "MENU_KEY_EXISTS"
  | "MENU_REORDER_MISMATCH"
  | "TAX_RULES_MISSING"
  | "ITEM_UNAVAILABLE"
  | "INVALID_OPTION"
  | "REQUIRED_OPTIONS_MISSING"
  | "CART_LIMIT"
  | "LINE_NOT_FOUND"
  | "LINE_ITEMS_MISMATCH"
  | "CHANGES_TOO_LARGE"
  | "INVALID_ADDRESS";

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details: Readonly<Record<string, unknown>>;

  constructor(code: DomainErrorCode, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }
}
