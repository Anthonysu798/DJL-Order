// Merchant sign-in. Left: the form. Right (≥768px): two order tickets, as they arrive in the kitchen.
import type { Metadata, Viewport } from "next";
import { getTranslator } from "@maple/i18n/server";
import { Banner, Brand } from "@maple/ui";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PasskeySignIn } from "@/features/passkeys/index.ts";
import { KitchenPhoto, SignInForm, SignUpForm } from "@/features/sign-in/index.ts";
import { partnerIn, RememberPartner } from "@/features/sign-up-partner/index.ts";
import { readPreferences } from "@/features/preferences/index.ts";
import { serverGet } from "@/features/server-api/index.ts";
import { LanguagePicker } from "@/features/language-picker/index.ts";

export const viewport: Viewport = { themeColor: "#ffffff" };

export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await readPreferences();
  return { title: getTranslator(locale)("auth.signUp.signIn") };
}

const LINKS = [["/help", "help"], ["/legal/privacy", "privacy"], ["/legal/terms", "terms"]] as const;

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
  const ended = !signUp && params["ended"] === "1"; // sent here by the staff console when its session ran out (09 §1)
  const partner = signUp ? partnerIn(params["via"]) : null; // a partner's link: kept until the store is created (06 §5.1)
  if (signUp) {
    // Closed sign-ups go to the waitlist (09 §3). If the check itself fails, the form still opens: the API decides again.
    const state = await serverGet<{ open: boolean }>("/v1/restaurant-sign-up").catch(() => null);
    if (state?.ok && !state.data.open) redirect("/waitlist?for=restaurant");
  }
  const dev = process.env.NODE_ENV !== "production";
  return (
    <main className="flex min-h-dvh flex-col bg-surface text-ink min-[768px]:grid min-[768px]:grid-cols-[minmax(400px,1fr)_minmax(0,1fr)] md:grid-cols-[clamp(480px,42vw,680px)_minmax(0,1fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10 md:px-16 md:py-10">
        <div className="flex items-center justify-between gap-3"><Brand /><LanguagePicker className="-mr-3" /></div>
        <div className="my-auto w-full max-w-[384px] py-14 max-[767px]:mx-auto">
          <h1 className="text-[32px] leading-[1.15] font-bold tracking-[-0.02em] text-balance">{signUp ? t("auth.signUp.title") : t("auth.title")}</h1>
          <p className="mt-3 mb-8 text-[15px] text-pretty text-ink-muted">{signUp ? t("auth.signUp.lead") : t("auth.lead")}</p>
          {partner ? <RememberPartner partner={partner} /> : null}
          {ended ? <Banner tone="info" className="mb-6"><span className="font-medium text-ink">{t("staffSession.ended.title")}</span> {t("staffSession.ended.body")}</Banner> : null}
          {signUp ? <SignUpForm showDevMailbox={false} /> : <><SignInForm next={next} showDevMailbox={false} /><PasskeySignIn next={next} /></>}
          <p className="mt-8 text-sm text-ink-muted">
            {signUp ? t("auth.signUp.haveAccount") : t("auth.signUp.newHere")}{" "}
            <Link className="font-medium text-ink underline underline-offset-4 decoration-line-strong hover:decoration-ink" href={signUp ? "/sign-in" : "/sign-in?mode=signup"}>
              {signUp ? t("auth.signUp.signIn") : t("auth.signUp.cta")}
            </Link>
          </p>
          {dev ? <p className="mt-2 text-sm text-ink-subtle">{t("auth.devMailbox")}</p> : null}
        </div>
        <footer className="flex flex-wrap items-center gap-x-6 text-sm text-ink-muted">
          {LINKS.map(([href, key]) => <Link key={key} href={href} className="inline-flex min-h-11 items-center hover:text-ink hover:underline hover:underline-offset-4">{t(`shop.shell.${key}`)}</Link>)}
        </footer>
      </div>
      <KitchenPhoto className="min-h-[220px] flex-1" />
    </main>
  );
}
