// Public surface of the account-prefs feature: three pages of the account settings (the approved Web-Settings-Language,
// -Security and -Notifications boards), each drawn inside SettingsFrame by its route under app/(shop)/account/.
// Only what the account really has is shown; see each file's header for what the boards drew and the backend lacks.
export { LanguagePane } from "./LanguagePane.tsx";
export { languagePreviews, type LanguagePreviews, type PreviewWords } from "./languageRows.ts";
export { NotificationsPane } from "./NotificationsPane.tsx";
export { PrefsSkeleton, type PrefsShape } from "./PrefsSkeleton.tsx";
export { SecurityPane } from "./SecurityPane.tsx";
