// Where customers write to. Set SUPPORT_EMAIL / PRIVACY_EMAIL per environment; the fallbacks are placeholders that reach
// nobody, so a missing setting is visible rather than sending mail to a stranger.
export const supportEmail = () => process.env.SUPPORT_EMAIL || "support@djl-order.example";
export const privacyEmail = () => process.env.PRIVACY_EMAIL || "privacy@djl-order.example";
