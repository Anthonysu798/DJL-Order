// Which browser and which kind of machine a session was opened from, read from the name the browser gave itself
// (specs/09 §1, SEC-013). That name is untrusted text: it is only matched against fixed words here, never shown as a
// label and never trusted to prove anything. Pure, no DOM.

export type Browser = "chrome" | "safari" | "firefox" | "edge" | "other";
export type Os = "macos" | "windows" | "linux" | "ios" | "android" | "other";
/** Both null: the sign-in did not record a browser at all. */
export interface Device { readonly browser: Browser | null; readonly os: Os | null }

/** Browsers built on Chrome that carry its token and their own: they are not Chrome, and have no name of their own here. */
const OTHER_CHROMIUM = /\b(?:OPR|Opera|SamsungBrowser|YaBrowser|Vivaldi|DuckDuckGo|UCBrowser)\//;

function browserOf(ua: string): Browser {
  // Order matters: Edge names Chrome and Safari too, Chrome names Safari, and on iOS each has a token of its own.
  if (/\bEdg(?:e|A|iOS)?\//.test(ua)) return "edge";
  if (OTHER_CHROMIUM.test(ua)) return "other";
  if (/\b(?:Firefox|FxiOS)\//.test(ua)) return "firefox";
  if (/\b(?:Chrome|CriOS|Chromium)\//.test(ua)) return "chrome";
  if (/\bSafari\//.test(ua) && /\bVersion\//.test(ua)) return "safari";
  return "other";
}

function osOf(ua: string): Os {
  // An iPhone says "like Mac OS X" and Android says "Linux": the narrower name is asked first.
  if (/\b(?:iPhone|iPad|iPod)\b/.test(ua)) return "ios";
  if (/\bAndroid\b/.test(ua)) return "android";
  if (/\bWindows\b/.test(ua)) return "windows";
  if (/\b(?:Macintosh|Mac OS X)\b/.test(ua)) return "macos";
  if (/\b(?:Linux|X11)\b/.test(ua) && !/\bCrOS\b/.test(ua)) return "linux";
  return "other";
}

export function describeDevice(userAgent: string | null): Device {
  const ua = userAgent?.trim() ?? "";
  if (ua === "") return { browser: null, os: null };
  return { browser: browserOf(ua), os: osOf(ua) };
}
