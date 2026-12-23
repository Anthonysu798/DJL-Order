// Public surface of the POS module (specs/00 §6, 02 §10).
export type {
  AvailabilitySnapshot, Capability, CatalogMappingContext, CatalogMappingResult, CatalogPage, ExternalMapping, MappingEntity,
  MappingWarning, PosAdapter, PosConnectionRef, PosFulfillment, PosFulfillmentState, PosLookupHint, PosOrderDTO, PosOrderLine,
  PosOrderModifier, PosOrderState, PosOrderStatus, PosOrderValidation, PosProvider, PosSubmitResult, PosWebhookEvent, VariationTarget,
} from "./types.ts";
export { PosAdapterError, isPosAdapterError, type PosErrorKind, type PosAdapterErrorInit } from "./posAdapterError.ts";
export {
  SquareAdapter, mapSquareCatalog, verifySquareWebhook, squareSignature, SQUARE_VERSION, SQUARE_BASE_URLS, SQUARE_CATALOG_TYPES,
  SQUARE_SIGNATURE_HEADER, SQUARE_SOURCE_NAME, SYNTHETIC_SQUARE_CATALOG, SYNTHETIC_SQUARE_LOCATION_ID, SYNTHETIC_SQUARE_TAX_MAPPING,
  type SquareAdapterConfig, type SquareEnvironment, type FetchLike, type SquareWebhookSecrets,
} from "./square/index.ts";
export { MockPosAdapter, MOCK_WEBHOOK_SECRETS, type MockPosAdapterOptions, type MockFailureMode, type MockSubmitCall } from "./mock/index.ts";
