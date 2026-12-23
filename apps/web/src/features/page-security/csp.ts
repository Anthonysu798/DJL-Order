// Content-Security-Policy for every page (10 SEC-072): inline scripts run only with this response's one-time nonce, which
// Next.js reads from the request header and puts on its own scripts (nextjs.org/docs/app/guides/content-security-policy).
// Fonts are bundled locally. Stripe origins per https://docs.stripe.com/security/guide (Stripe.js + Link for the checkout's
// Payment/Express Checkout Elements, connect-js for Connect embedded components).
const stripe = {
  script: "https://js.stripe.com https://*.js.stripe.com https://connect-js.stripe.com",
  frame: "https://js.stripe.com https://*.js.stripe.com https://hooks.stripe.com https://connect-js.stripe.com https://link.com https://*.link.com",
  connect: "https://api.stripe.com https://link.com https://*.link.com",
  img: "https://*.stripe.com https://*.link.com",
};

/** 128 random bits: a new one for every page view, never reused. */
export function newNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export function pageCsp(nonce: string, dev: boolean): string {
  return [
    "default-src 'self'",
    // Development only: React rebuilds server stacks with eval, and the dev overlay adds inline scripts of its own.
    `script-src 'self' ${dev ? "'unsafe-eval' 'unsafe-inline'" : `'nonce-${nonce}'`} ${stripe.script}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${stripe.img}`,
    "font-src 'self'",
    `connect-src 'self' ${stripe.connect}${dev ? " ws:" : ""}`,
    `frame-src ${stripe.frame}`,
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
