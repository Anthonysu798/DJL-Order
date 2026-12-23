// The landing page's one task: say where you are, go to the restaurants. The place is kept in this tab, not in the link.
"use client";
import { useRouter } from "next/navigation";
import { PlaceForm, savePlace } from "../shop-place/index.ts";

export function StartSearch() {
  const router = useRouter();
  return <PlaceForm onPlace={(place) => { savePlace(place); router.push("/search"); }} />;
}
