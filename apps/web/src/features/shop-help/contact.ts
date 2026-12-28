// Where customers write to. Set SUPPORT_EMAIL / PRIVACY_EMAIL per environment; the fallbacks are placeholders that reach
// nobody, so a missing setting is visible rather than sending mail to a stranger.
export const supportEmail = () => process.env.SUPPORT_EMAIL || "support@djl-order.example";
export const privacyEmail = () => process.env.PRIVACY_EMAIL || "privacy@djl-order.example";
/** Who runs DJL Order (LEGAL-002). Null until both are set: the address is never written in our public repository. */
export function companyDetails(): { readonly company: string; readonly address: string } | null {
  const company = process.env.COMPANY_LEGAL_NAME?.trim();
  const address = process.env.COMPANY_ADDRESS?.trim();
  return company && address ? { company, address } : null;
}
