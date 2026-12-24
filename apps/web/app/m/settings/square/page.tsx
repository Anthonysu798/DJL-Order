// /m/settings/square: the redirect address registered with Square (specs/02 §10.3). Reads ?code&state or ?error in the browser.
import { FinishSquare } from "@/features/store-pos/index.ts";
import { localizedTitle } from "@/features/preferences/index.ts";

export const generateMetadata = localizedTitle("pos.finish.title");

export default async function Page() {
  return <FinishSquare />;
}
