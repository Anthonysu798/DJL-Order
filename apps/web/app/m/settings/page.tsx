// /m/settings (specs/08 §7). Reads the store from the shell context; writes via PATCH settings.
import { StoreSettings } from "@/features/store-settings/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("shell.nav.settings");

export default async function Page() {
  return <StoreSettings />;
}
