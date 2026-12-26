// 404 in the reader's language. Unknown ids and links someone cannot open land here too, so it never says whether
// the thing exists (AGENTS §5: 404, not 403). Every area of the site shows this file, outside any frame; only on the
// customer site does it also point to the person's orders.
import { headers } from "next/headers";
import { AREA_HEADER, localizedTitle } from "@/features/preferences/index.ts";
import { NotFoundView } from "@/features/shop-states/index.ts";

export const generateMetadata = localizedTitle("common.notFound.title");

export default async function NotFound() {
  const onCustomerSite = (await headers()).get(AREA_HEADER) === "customer";
  return <NotFoundView standalone orders={onCustomerSite} />;
}
