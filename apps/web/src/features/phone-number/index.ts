// Phone numbers as people type them (03 §5.2, 08 §3): one rule for checkout, onboarding and drivers. The API checks again.
/** Canadian numbers typed any common way → E.164 (+1XXXXXXXXXX). Already-E.164 numbers pass through. */
export function toE164(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  if (digits.length === 10 && /^[2-9]/.test(digits)) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1") && /^[2-9]/.test(digits.slice(1))) return `+${digits}`;
  return null;
}
