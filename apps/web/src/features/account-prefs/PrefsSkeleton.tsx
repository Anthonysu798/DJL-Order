// What the three settings pages show while they load: grey blocks in the shape of the real page, so nothing jumps
// when the content arrives. Read out as one "Loading…".
"use client";
import { useT } from "@maple/i18n";
import "./styles/prefs.css";

export type PrefsShape = "language" | "security" | "notifications";

const Row = () => (
  <div className="wb-row">
    <span className="sk ap-sk-ic" />
    <span className="wb-tx"><span className="sk t ap-sk-a" /><span className="sk t ap-sk-b" /></span>
  </div>
);
const Card = ({ rows }: { readonly rows: number }) => <div className="wb-card">{Array.from({ length: rows }, (_, i) => <Row key={i} />)}</div>;
const Heading = () => <><span className="sk ap-sk-h" /><span className="sk t ap-sk-l" /></>;
const SubHeading = () => <span className="sk ap-sk-h3" />;

function Blocks({ shape }: { readonly shape: PrefsShape }) {
  if (shape === "language") return <><Heading /><div className="wb-lang"><Card rows={4} /><span className="sk ap-sk-pv" /></div></>;
  if (shape === "security") return <><span className="sk ap-sk-hero" /><SubHeading /><Card rows={1} /><SubHeading /><Card rows={1} /></>;
  return <><Heading /><SubHeading /><Card rows={2} /><SubHeading /><Card rows={1} /></>;
}

export function PrefsSkeleton({ shape }: { readonly shape: PrefsShape }) {
  const t = useT();
  return (
    <section className="wb-sec ap-sk" aria-busy="true">
      <span className="cx-sr" role="status">{t("common.states.loading")}</span>
      <div aria-hidden="true"><Blocks shape={shape} /></div>
    </section>
  );
}
