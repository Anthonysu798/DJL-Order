// /help while it loads: grey shapes where the header, the topics and the search field will be. Only /help is under this
// folder (an order's own help page lives in the (pay) group), so no other page's 404 or redirect passes through it.
import { HelpSkeleton } from "@/features/shop-help/index.ts";

export default function Loading() {
  return <HelpSkeleton />;
}
