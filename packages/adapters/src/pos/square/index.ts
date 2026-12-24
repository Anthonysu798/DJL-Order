// Public surface of the Square POS provider.
export { SquareAdapter, SQUARE_CATALOG_TYPES, type SquareAdapterConfig } from "./SquareAdapter.ts";
export { createSquareOAuth, SQUARE_SCOPES, type SquareOAuthConfig } from "./squareOAuth.ts";
export { mapSquareCatalog, OTHER_CATEGORY_KEY, OTHER_CATEGORY_NAME } from "./mapSquareCatalog.ts";
export { VARIATION_KEY } from "./mapVariations.ts";
export { SQUARE_VERSION, SQUARE_BASE_URLS, type FetchLike, type SquareEnvironment } from "./squareHttp.ts";
export { verifySquareWebhook, squareSignature, SQUARE_SIGNATURE_HEADER, SQUARE_RETRY_HEADER, type SquareWebhookSecrets } from "./verifySquareWebhook.ts";
export { SQUARE_SOURCE_NAME, PAID_NOTE } from "./buildSquareOrder.ts";
export {
  SYNTHETIC_SQUARE_CATALOG, SYNTHETIC_SQUARE_LOCATION_ID, SYNTHETIC_SQUARE_OTHER_LOCATION_ID, SYNTHETIC_SQUARE_TAX_MAPPING,
} from "./fixtures/bubbleTeaFixture.ts";
