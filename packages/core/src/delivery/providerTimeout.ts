// Courier calls on the dispatch path are bounded (M7 review L-4). A slow provider counts as an UNKNOWN outcome: the
// attempt row stays UNKNOWN and the next run looks the delivery up by its external id before creating again (05 §4.4).
export const DISPATCH_PROVIDER_TIMEOUT_MS = 8_000;

/** Same shape deliveryErrorKind() reads from a real DeliveryAdapterError. */
function unknownOutcome(): Error {
  return Object.assign(new Error("delivery unknown_outcome (timeout)"), { name: "DeliveryAdapterError", kind: "UNKNOWN_OUTCOME", providerCode: null });
}

export async function withProviderTimeout<T>(work: Promise<T>, ms = DISPATCH_PROVIDER_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(unknownOutcome()), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}
