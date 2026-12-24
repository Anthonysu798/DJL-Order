// The page for restaurants (/restaurants). Built one to one from the owner's design; docs/DESIGN.md, "Restaurants page".
import type { Locale } from "@maple/i18n";
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import { JsonLd } from "../search-engines/index.ts";
import { Agents } from "./agents/Agents.tsx";
import { Closing } from "./closing/Closing.tsx";
import { Dishes } from "./dishes/Dishes.tsx";
import { Handover } from "./handover/Handover.tsx";
import { Hero } from "./hero/Hero.tsx";
import { ScrollMotion } from "./motion/ScrollMotion.tsx";
import { SiteNav } from "./nav/SiteNav.tsx";
import { NewsBar } from "./news/NewsBar.tsx";
import { Numbers } from "./numbers/Numbers.tsx";
import { OpeningProvider } from "./opening/index.ts";
import { TryOrder } from "./order/TryOrder.tsx";
import { Paid } from "./paid/Paid.tsx";
import { Questions } from "./questions/Questions.tsx";
import { Savings } from "./savings/Savings.tsx";
import { Setup } from "./setup/Setup.tsx";
import { TabletMoments } from "./tablet/TabletMoments.tsx";
import type { T } from "./types.ts";
import "./styles/base.css";
import "./styles/page.css";

const ROOT = "restaurants-page";

/** `base`: "" or the language this address starts with, "/fr". `facts`: the page for machines (facts.ts). */
export function LandingPage({ t, locale, base, facts }: { readonly t: T; readonly locale: Locale; readonly base: string; readonly facts: object }) {
  return (
    <OpeningProvider base={base}>
      {/* A new language is a new page to the scroll scenes, which rewrite titles while they move. */}
      <div key={locale} id={ROOT} className="lp">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:bg-coal focus:px-4 focus:py-3 focus:text-white">{t("landing.skip")}</a>
        {/* Without scripts nothing can be opened, so every answer simply is. */}
        <noscript><style>{".lp .qa{display:block!important}.lp .qa .fold{grid-template-rows:1fr!important;visibility:visible!important}"}</style></noscript>
        <NewsBar />
        <SiteNav />
        <main id="main">
          <Hero />
          <TryOrder />
          <Savings />
          <TabletMoments />
          <Dishes />
          <Agents t={t} />
          <Handover />
          <Numbers />
          <Paid t={t} />
          <Setup t={t} />
          <Questions />
        </main>
        <Closing t={t} base={base} />
      </div>
      <JsonLd data={facts} />
      <ScrollMotion of={ROOT} />
    </OpeningProvider>
  );
}
