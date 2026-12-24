// Public surface of the Deliverect POS provider.
export { DeliverectAdapter, DELIVERECT_CAPABILITIES, type DeliverectAdapterConfig } from "./DeliverectAdapter.ts";
export { DELIVERECT_BASE_URLS, type DeliverectEnvironment } from "./deliverectHttp.ts";
export { DELIVERECT_SIGNATURE_HEADER, deliverectSignature, readDeliverectHook, type DeliverectHookConfig } from "./readDeliverectHook.ts";
export { SYNTHETIC_DELIVERECT_LINK_ID, syntheticDeliverectMenu } from "./fixtures/menuFixture.ts";
