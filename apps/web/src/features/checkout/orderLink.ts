// Where the checkout lands once the order exists (07 UX-007). The tracking capability goes in the fragment
// (`#t=`), never the query string: fragments are not sent to servers, logs or Referer. The tracking page reads it,
// keeps it in sessionStorage and strips it from the address bar.
export function orderHref(orderId: string, trackingToken: string | null | undefined): string {
  const path = `/o/${encodeURIComponent(orderId)}`;
  return trackingToken ? `${path}#t=${encodeURIComponent(trackingToken)}` : path;
}
