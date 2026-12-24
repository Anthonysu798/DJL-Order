// Canonical error codes (AGENTS §7, specs/00 §5 step 7). Every edge (REST, MCP, worker logs) uses these.
// http = REST status; retryable = whether the same request may succeed later without changes.
export const ERROR_CODES = {
  VALIDATION_FAILED: { http: 400, retryable: false },
  UNAUTHENTICATED: { http: 401, retryable: false },
  SIGN_IN_REQUIRED: { http: 401, retryable: false },
  STEP_UP_REQUIRED: { http: 401, retryable: false },
  CSRF_FAILED: { http: 403, retryable: false },
  ROLE_NOT_ALLOWED: { http: 403, retryable: false }, // member of this store, but the role may not do this (08 §2)
  NOT_FOUND: { http: 404, retryable: false }, // also for "exists but not yours" (no existence oracle)
  INVALID_TRANSITION: { http: 409, retryable: false },
  REVISION_CONFLICT: { http: 409, retryable: true },
  ORDER_CHANGED: { http: 409, retryable: true }, // stale expected_version on a board action; body carries the current order (08 §10)
  IDEMPOTENCY_CONFLICT: { http: 409, retryable: false },
  CART_LOCKED: { http: 409, retryable: false },
  CART_EXISTS_OTHER_STORE: { http: 409, retryable: false },
  CART_STORE_MISMATCH: { http: 409, retryable: false }, // CART-001: item from another store
  CHECKOUT_LINK_USED: { http: 409, retryable: false }, // 03 §5.1: one-time key already exchanged on another device
  CHECKOUT_EXPIRED: { http: 409, retryable: false },
  QUOTE_EXPIRED: { http: 409, retryable: false },
  QUOTE_MISMATCH: { http: 409, retryable: false },
  VERSION_IMMUTABLE: { http: 409, retryable: false },
  PRICE_JUMP_UNCONFIRMED: { http: 409, retryable: false }, // CAT-013: details.stable_keys need a second confirmation
  MENU_INVALID: { http: 422, retryable: false }, // 02 §7 blocking errors in details.errors
  STORE_CLOSED: { http: 422, retryable: false },
  STORE_PAUSED: { http: 422, retryable: true },
  STORE_NOT_ORDERABLE: { http: 422, retryable: false },
  ITEM_UNAVAILABLE: { http: 422, retryable: false },
  REQUIRED_OPTIONS_MISSING: { http: 422, retryable: false },
  INVALID_OPTION: { http: 422, retryable: false },
  OUT_OF_ZONE: { http: 422, retryable: false },
  NO_COURIERS: { http: 422, retryable: true }, // EC-120: every courier provider declined or failed; pickup still works
  DELIVERY_OPTION_EXPIRED: { http: 409, retryable: true }, // 06 §5.8: get_fulfillment_options again
  ADDRESS_NOT_FOUND: { http: 422, retryable: false }, // 05 §3.2: the geocoder could not place it
  ADDRESS_NOT_PRECISE: { http: 422, retryable: false }, // 05 §3.2: approximate result; ask for the civic number / unit
  ADDRESS_REQUIRED: { http: 422, retryable: false }, // a delivery checkout cannot be paid before the address is set
  LOCATION_NOT_FOUND: { http: 422, retryable: false }, // search: place could not be resolved; ask for a postal code
  OTP_INVALID: { http: 422, retryable: false },
  BELOW_MINIMUM: { http: 422, retryable: false },
  CART_LIMIT: { http: 422, retryable: false }, // CART-013: details.limit = lines | quantity | max_order
  FULFILLMENT_UNAVAILABLE: { http: 422, retryable: false }, // e.g. delivery before a delivery provider is enabled
  PAYMENT_MISMATCH: { http: 422, retryable: false }, // CHK-006: authorization did not match the quote; PI canceled
  UNSAFE_TEXT: { http: 422, retryable: false },
  CANCEL_NOT_ALLOWED: { http: 422, retryable: false },
  CHANGES_TOO_LARGE: { http: 422, retryable: false }, // accept-with-changes over 50 % of food (04 §6)
  PICKUP_LOCKED: { http: 423, retryable: true }, // five wrong pickup codes (08 §4.5)
  REFUND_EXCEEDS_CAPTURED: { http: 422, retryable: false },
  REFUND_NOT_ALLOWED: { http: 422, retryable: false },
  PAYLOAD_TOO_LARGE: { http: 413, retryable: false },
  RATE_LIMITED: { http: 429, retryable: true },
  CHANNEL_PAUSED: { http: 503, retryable: true },
  ORDERING_PAUSED: { http: 503, retryable: true },
  MERCHANT_PAYMENTS_UNAVAILABLE: { http: 503, retryable: true },
  PROVIDER_UNAVAILABLE: { http: 503, retryable: true },
  /** DLV-010: an earlier courier request may have worked; asking again could send two. */
  DELIVERY_OUTCOME_UNKNOWN: { http: 409, retryable: true },
  /** EC-002: a place we cannot use, e.g. a US ZIP code. */
  INVALID_LOCATION: { http: 422, retryable: false },
  /** AT-102: a saved card is charged only with the one-time code from the Pay button the person tapped. */
  CONFIRMATION_REQUIRED: { http: 409, retryable: false },
  /** 06 §5.9b: this order can't use the saved card (limit, old card, address); details.reason says why. The link works. */
  REQUIRES_CHECKOUT_PAGE: { http: 422, retryable: false },
  /** EC-223: our database is out of reach for a moment; the same request may work shortly. */
  RETRYABLE: { http: 503, retryable: true },
  INTERNAL: { http: 500, retryable: true },
  /** EC-044: the charge lines don't add up to the total. Nobody is charged; a person must fix the price. */
  INTERNAL_PRICING_ERROR: { http: 500, retryable: false },
} as const satisfies Record<string, { http: number; retryable: boolean }>;

export type ErrorCode = keyof typeof ERROR_CODES;
export const ERROR_CODE_LIST = Object.keys(ERROR_CODES) as ErrorCode[];
