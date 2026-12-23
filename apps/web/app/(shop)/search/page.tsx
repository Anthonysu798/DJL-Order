// /search — restaurants near a place (07 UX-002). The place never appears in the address, so there is nothing to index.
import type { Metadata } from "next";
import { Suspense } from "react";
import { localizedTitle } from "@/features/preferences/index.ts";
import { SearchView } from "@/features/shop-search/index.ts";
import { CartBar } from "@/features/shop-shell/index.ts";

const title = localizedTitle("shop.search.title");
export const generateMetadata = async (): Promise<Metadata> => ({ ...(await title()), robots: { index: false } });

export default function Page() {
  return <><Suspense fallback={<main id="main" className="flex-1" />}><SearchView /></Suspense><CartBar /></>;
}
