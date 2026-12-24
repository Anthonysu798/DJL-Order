// Public surface of the POS module (specs/00 §6, 02 §10).
export type {
  AvailabilitySnapshot, Capability, DeliverectEvent, DeliverectHook, PosCancelRequest, PosCancelResult, PosSoldOut, PosTicketStep, CatalogMappingContext, CatalogMappingResult, CatalogPage, ExternalMapping, MappingEntity,
  MappingWarning, PosAdapter, PosConnectionRef, PosFulfillment, PosFulfillmentState, PosLookupHint, PosOrderDTO, PosOrderLine,
  PosLocation, PosOAuth, PosOrderModifier, PosOrderRead, PosOrderState, PosOrderStatus, PosOrderValidation, PosProvider, PosSubmitResult, PosTax, PosTokens, PosWebhookEvent, VariationTarget,
} from "./types.ts";
export { PosAdapterError, isPosAdapterError, type PosErrorKind, type PosAdapterErrorInit } from "./posAdapterError.ts";
export {
  SquareAdapter, createSquareOAuth, SQUARE_SCOPES, mapSquareCatalog, verifySquareWebhook, squareSignature, SQUARE_VERSION, SQUARE_BASE_URLS, SQUARE_CATALOG_TYPES,
  SQUARE_SIGNATURE_HEADER, SQUARE_SOURCE_NAME, SYNTHETIC_SQUARE_CATALOG, SYNTHETIC_SQUARE_LOCATION_ID, SYNTHETIC_SQUARE_TAX_MAPPING,
  type SquareAdapterConfig, type SquareOAuthConfig, type SquareEnvironment, type FetchLike, type SquareWebhookSecrets,
} from "./square/index.ts";
export {
  DeliverectAdapter, DELIVERECT_BASE_URLS, DELIVERECT_CAPABILITIES, DELIVERECT_SIGNATURE_HEADER, deliverectSignature, readDeliverectHook, SYNTHETIC_DELIVERECT_LINK_ID, syntheticDeliverectMenu,
  type DeliverectAdapterConfig, type DeliverectEnvironment, type DeliverectHookConfig,
} from "./deliverect/index.ts";
export { MockPosAdapter, MOCK_WEBHOOK_SECRETS, MockPosOAuth, type MockPosAdapterOptions, type MockFailureMode, type MockSubmitCall } from "./mock/index.ts";
