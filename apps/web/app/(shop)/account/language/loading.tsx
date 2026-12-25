// /account/language while it loads: the settings frame with the page's shape in grey.
import { PrefsSkeleton } from "@/features/account-prefs/index.ts";
import { SettingsFrame } from "@/features/account-settings/index.ts";

export default function Loading() {
  return <SettingsFrame current="language"><PrefsSkeleton shape="language" /></SettingsFrame>;
}
