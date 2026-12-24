// What the navigation points at. Sections are anchors on this page.
import { SIGN_IN, SIGN_UP } from "../destinations.ts";

export type PanelKey = "how" | "owners";
type Item = "try" | "tablet" | "handover" | "paid" | "dishes" | "agents" | "numbers" | "questions" | "keep" | "pos" | "setup" | "delivery" | "common";
type Noted = "try" | "tablet" | "handover" | "paid" | "keep" | "pos" | "setup" | "delivery";
export interface NotedLink { readonly item: Noted; readonly href: string }
export interface PlainLink { readonly item: Item | "add" | "signIn"; readonly href: string }

/** Two columns with a line of explanation, one without. `height` is what the panel needs, so moving between them is one motion. */
export const PANELS: Readonly<Record<PanelKey, { readonly noted: readonly (readonly NotedLink[])[]; readonly plain: readonly PlainLink[]; readonly height: number }>> = {
  how: {
    noted: [[{ item: "try", href: "#try" }, { item: "tablet", href: "#tablet" }], [{ item: "handover", href: "#handover" }, { item: "paid", href: "#paid" }]],
    plain: [{ item: "dishes", href: "#dishes" }, { item: "agents", href: "#agents" }, { item: "numbers", href: "#numbers" }, { item: "questions", href: "#questions" }], height: 290,
  },
  owners: {
    noted: [[{ item: "keep", href: "#keep" }, { item: "pos", href: "#tablet" }], [{ item: "setup", href: "#setup" }, { item: "delivery", href: "#handover" }]],
    plain: [{ item: "add", href: SIGN_UP }, { item: "signIn", href: SIGN_IN }, { item: "common", href: "#questions" }], height: 234,
  },
};

export const PHONE_GROUPS: readonly { readonly title: "how" | "owners" | "more"; readonly links: readonly PlainLink[] }[] = [
  { title: "how", links: [{ item: "try", href: "#try" }, { item: "tablet", href: "#tablet" }, { item: "dishes", href: "#dishes" }, { item: "handover", href: "#handover" }] },
  { title: "owners", links: [{ item: "keep", href: "#keep" }, { item: "paid", href: "#paid" }, { item: "setup", href: "#setup" }, { item: "questions", href: "#questions" }] },
  { title: "more", links: [{ item: "agents", href: "#agents" }, { item: "numbers", href: "#numbers" }, { item: "signIn", href: SIGN_IN }] },
];

export const labelOf = (item: PlainLink["item"]) => (item === "add" || item === "signIn" ? `landing.${item}` as const : `landing.nav.item.${item}` as const);
