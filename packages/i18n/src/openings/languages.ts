// The restaurants page can show its opening in 28 more languages than the site has (07 §3). First drafts: a native reader must
// check each one before launch. The site's own four languages come from the catalogs, never from here.
export interface PageLanguage { readonly code: string; readonly own: string; readonly english: string }
export const PAGE_LANGUAGES: readonly PageLanguage[] = [
  { code: "en-CA", own: "English", english: "English" }, { code: "fr-CA", own: "Français", english: "French" }, { code: "zh-Hans", own: "简体中文", english: "Chinese, Simplified" },
  { code: "zh-Hant", own: "繁體中文", english: "Chinese, Traditional" }, { code: "ar", own: "العربية", english: "Arabic" }, { code: "bn", own: "বাংলা", english: "Bengali" },
  { code: "nl", own: "Nederlands", english: "Dutch" }, { code: "fil", own: "Filipino", english: "Filipino" }, { code: "de", own: "Deutsch", english: "German" },
  { code: "el", own: "Ελληνικά", english: "Greek" }, { code: "gu", own: "ગુજરાતી", english: "Gujarati" }, { code: "he", own: "עברית", english: "Hebrew" },
  { code: "hi", own: "हिन्दी", english: "Hindi" }, { code: "id", own: "Bahasa Indonesia", english: "Indonesian" }, { code: "it", own: "Italiano", english: "Italian" },
  { code: "ja", own: "日本語", english: "Japanese" }, { code: "ko", own: "한국어", english: "Korean" }, { code: "fa", own: "فارسی", english: "Persian" },
  { code: "pl", own: "Polski", english: "Polish" }, { code: "pt", own: "Português", english: "Portuguese" }, { code: "pa", own: "ਪੰਜਾਬੀ", english: "Punjabi" },
  { code: "ro", own: "Română", english: "Romanian" }, { code: "ru", own: "Русский", english: "Russian" }, { code: "es", own: "Español", english: "Spanish" },
  { code: "sw", own: "Kiswahili", english: "Swahili" }, { code: "sv", own: "Svenska", english: "Swedish" }, { code: "ta", own: "தமிழ்", english: "Tamil" },
  { code: "th", own: "ไทย", english: "Thai" }, { code: "tr", own: "Türkçe", english: "Turkish" }, { code: "uk", own: "Українська", english: "Ukrainian" },
  { code: "ur", own: "اردو", english: "Urdu" }, { code: "vi", own: "Tiếng Việt", english: "Vietnamese" },
];
