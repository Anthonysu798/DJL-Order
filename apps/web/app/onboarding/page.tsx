// /onboarding — self-serve store setup (specs/08 §3). Signed-in users only; resumes the first store still in setup.
import type { MeResponse, OnboardingStatus } from "@maple/contracts";
import { getTranslator } from "@maple/i18n/server";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/features/onboarding/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("onboarding.title") };
}

const IN_SETUP = new Set(["DRAFT", "READY_FOR_REVIEW"]);

export default async function OnboardingPage() {
  const me = await serverGet<MeResponse>("/v1/merchant/me");
  if (!me.ok) {
    if (me.status === 401) redirect("/sign-in?next=/onboarding");
    throw new Error(`merchant/me failed: ${me.code}`);
  }
  const setup = me.data.stores.find((s) => IN_SETUP.has(s.status) && s.role === "OWNER");
  const status = await serverGet<OnboardingStatus>(setup ? `/v1/merchant/onboarding?store_id=${setup.id}` : "/v1/merchant/onboarding");
  if (!status.ok) throw new Error(`onboarding read failed: ${status.code}`);
  const storeNames = Object.fromEntries(me.data.stores.map((s) => [s.id, s.name]));
  return <div className="m-sky min-h-dvh"><OnboardingWizard initial={status.data} storeNames={storeNames} /></div>;
}
