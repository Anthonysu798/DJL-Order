// Merchant sign-in. Left: the form. Right (≥768px): two order tickets, as they arrive in the kitchen.
import type { Metadata } from "next";
import { getTranslator } from "@maple/i18n/server";
import { Brand, CodeDisplay, RouteStrip } from "@maple/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PasskeySignIn } from "@/features/passkeys/index.ts";
import { SignInForm, SignUpForm } from "@/features/sign-in/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { LanguagePicker } from "@/features/language-picker/index.ts";

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("auth.signUp.signIn") };
}

function safeNext(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  // Only same-site dashboard paths: never an absolute or protocol-relative URL (open redirect).
  return v && /^\/(m|onboarding|admin)(\/[\w/-]*)?$/.test(v) ? v : "/m";
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await readPreferences();
  const t = getTranslator(locale);
  const params = await searchParams;
  const next = safeNext(params["next"]);
  const signUp = params["mode"] === "signup";
  if (signUp) {
    // Closed sign-ups go to the waitlist (09 §3). If the check itself fails, the form still opens: the API decides again.
    const state = await serverGet<{ open: boolean }>("/v1/restaurant-sign-up").catch(() => null);
    if (state?.ok && !state.data.open) redirect("/waitlist?for=restaurant");
  }
  const dev = process.env.NODE_ENV !== "production";
  return (
    <main className="m-sky grid min-h-dvh min-[768px]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="flex flex-col px-6 py-8 sm:px-12 min-[768px]:px-8 lg:px-12">
        <div className="flex items-center justify-between gap-3"><Brand /><LanguagePicker /></div>
        <div className="my-auto w-full max-w-[400px] py-12">
          <h1 className="font-display text-[44px] leading-[1.02] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[60px] min-[768px]:text-[48px] lg:text-[60px]">{signUp ? t("auth.signUp.title") : t("auth.title")}</h1>
          <p className="mt-3 mb-8 text-[15px] text-ink-muted">{signUp ? t("auth.signUp.lead") : t("auth.lead")}</p>
          {signUp ? <SignUpForm showDevMailbox={dev} /> : <><SignInForm next={next} showDevMailbox={dev} /><PasskeySignIn next={next} /></>}
          <p className="mt-8 text-sm text-ink-muted">
            {signUp ? t("auth.signUp.haveAccount") : t("auth.signUp.newHere")}{" "}
            <Link className="font-medium text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink" href={signUp ? "/sign-in" : "/sign-in?mode=signup"}>
              {signUp ? t("auth.signUp.signIn") : t("auth.signUp.cta")}
            </Link>
          </p>
        </div>
      </div>
      <aside aria-hidden className="m-card m-ember m-3 hidden overflow-hidden px-5 min-[768px]:block lg:px-10"><SampleTickets t={t} /></aside>
    </main>
  );
}

/** Two orders as the restaurant sees them. Sample codes, decorative (aria-hidden). */
function SampleTickets({ t }: { readonly t: ReturnType<typeof getTranslator> }) {
  const samples = [
    { code: "K7P-2QX", time: "12:41", way: "pickup", current: "ready", stops: ["new", "preparing", "ready", "pickedUp"] },
    { code: "H3D-9MA", time: "12:47", way: "delivery", current: "preparing", stops: ["new", "preparing", "ready", "onTheWay", "delivered"] },
  ] as const;
  return (
    <div className="mx-auto flex h-full w-full max-w-[460px] flex-col justify-center gap-6">
      {samples.map((s) => (
        <div key={s.code} className="m-arrive rounded-[26px] bg-[#fff4e8] px-5 pt-6 pb-7 shadow-pop odd:-rotate-3 even:rotate-2 lg:px-7 lg:even:ml-10">
          <p className="m-tnum flex justify-between text-sm text-ink-muted"><span>{t(`orders.fulfillment.${s.way}`)}</span><span>{s.time}</span></p>
          <CodeDisplay code={s.code} size="lg" className="mt-4 mb-8 block" />
          <RouteStrip current={s.current} label={t("orders.route.label")} stops={s.stops.map((k) => ({ key: k, label: t(`orders.route.${k}`) }))} />
        </div>
      ))}
    </div>
  );
}
