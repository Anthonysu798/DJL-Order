// /m/hours (specs/08 §7). Store hours come from the shell's StoreView; "today" is the store-local date for the min date.
import { currentStore, storeLocalDay } from "@/features/merchant-context/index.ts";
import { HoursEditor } from "@/features/hours-editor/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("shell.nav.hours");

export default async function Page() {
  const ctx = await currentStore("/m/hours");
  if (ctx.kind !== "ready") return null;
  return <HoursEditor todayLocal={storeLocalDay(new Date(), ctx.store.timezone).date} />;
}
