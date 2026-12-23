// What counts as personal or secret data in logs, traces and error reports (AGENTS §5 Privacy, specs/10).
// Two layers: keys whose values are always dropped, and value patterns scrubbed out of any string.

/** Field names (lower-cased, without `_`/`-`) whose values are never logged. */
export const SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  "phone", "phonenumber", "mobile", "email", "emailaddress",
  "name", "firstname", "lastname", "fullname", "customername", "recipientname", "contactname",
  "address", "addressline1", "addressline2", "line1", "line2", "street", "streetaddress", "unit", "buzzer",
  "dropoffnotes", "dropoffinstructions", "notes", "instructions", "specialinstructions",
  "lat", "lng", "latitude", "longitude", "location", "geo", "ip", "ipaddress", "useragent",
  "password", "secret", "token", "accesstoken", "refreshtoken", "idtoken", "guesttoken", "cartToken".toLowerCase(),
  "authorization", "cookie", "setcookie", "apikey", "clientsecret", "webhooksecret", "signature", "stripesignature",
  "card", "cardnumber", "pan", "cvc", "cvv", "sin", "dob", "dateofbirth",
]);

export function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_\-\s]/g, "");
}

interface ValuePattern {
  readonly label: string;
  readonly re: RegExp;
  readonly replace: string | ((match: string) => string);
}

// Order matters: secrets first (a JWT contains dots that could look like other things), then contact data.
export const VALUE_PATTERNS: readonly ValuePattern[] = [
  { label: "bearer", re: /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, replace: "Bearer [SECRET]" },
  { label: "jwt", re: /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, replace: "[SECRET]" },
  { label: "provider-key", re: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{8,}|\bwhsec_[A-Za-z0-9]{8,}/g, replace: "[SECRET]" },
  { label: "checkout-key", re: /#k=[A-Za-z0-9_-]+/g, replace: "#k=[SECRET]" },
  { label: "email", re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, replace: "[EMAIL]" },
  // North American numbers in common shapes: +1 416 555 0123, (416) 555-0123, 416.555.0123, 4165550123.
  { label: "phone", re: /(?<!\d)(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{4}(?!\d)/g, replace: "[PHONE]" },
  {
    label: "street",
    re: /\b\d{1,6}[A-Za-z]?\s+(?:[A-Z][A-Za-z'.-]*\s+){1,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Cres|Crescent|Ct|Court|Way|Lane|Ln|Pl|Place|Terr?|Terrace|Pkwy|Parkway|Hwy|Highway|Sq|Square|Cir|Circle|Trail|Gate)\b\.?/g,
    replace: "[ADDRESS]",
  },
  // Canadian postal code: keep the coarse FSA (allowed, 06 §7), drop the precise last three characters.
  { label: "postal", re: /\b([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])[\s-]?\d[ABCEGHJ-NPRSTV-Z]\d\b/gi, replace: (m) => `${m.slice(0, 3).toUpperCase()} ***` },
];
