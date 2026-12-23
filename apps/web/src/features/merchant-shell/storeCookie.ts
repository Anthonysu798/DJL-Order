// Plain module (not "use client"): a constant exported from a client module becomes a client reference in
// server components, so the server would never match the cookie name.
export const STORE_COOKIE = "maple_store";
