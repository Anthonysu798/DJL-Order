// The api limits searches, sign-ups and codes per visitor. Our calls to it come from the web server's address, so we say
// who the visitor is, with a secret that proves the word is ours (10 §9). Vercel writes x-vercel-forwarded-for itself and
// replaces whatever a visitor sends: https://vercel.com/docs/headers/request-headers
export const VISITOR_HEADER = "x-djl-visitor";
export const EDGE_HEADER = "x-djl-edge";

/** Empty off Vercel or without the secret: then the api counts by the address it sees itself. */
export function visitorHeaders(incoming: Headers): Record<string, string> {
  const secret = process.env.EDGE_PROXY_SECRET, visitor = incoming.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  return process.env.VERCEL && secret && visitor ? { [VISITOR_HEADER]: visitor, [EDGE_HEADER]: secret } : {};
}
