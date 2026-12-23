// Shell contracts. The UI kit stays framework-free: the app passes its router Link in.
import type { ComponentType, ReactNode } from "react";
import type { IconGlyph } from "../icons/index.ts";

export interface NavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: IconGlyph;
  /** Shown as a count beside the label, e.g. new orders waiting. */
  readonly badge?: number;
  /** Included in the phone bottom bar. More than five scroll sideways. */
  readonly primary?: boolean;
}

export interface LinkProps {
  readonly href: string;
  readonly className?: string;
  readonly children: ReactNode;
  readonly "aria-current"?: "page" | undefined;
  readonly "aria-label"?: string;
  readonly title?: string;
}

export type LinkComponent = ComponentType<LinkProps>;

export type StoreStatus =
  | { readonly kind: "open" }
  | { readonly kind: "busy"; readonly minutes: number }
  /** `until` null: until someone resumes. */
  | { readonly kind: "paused"; readonly until: string | null }
  | { readonly kind: "closed"; readonly opensAt: string }
  | { readonly kind: "offline" }
  /** Not taking orders because the store isn't live: being set up, in review, or suspended/retired. */
  | { readonly kind: "notLive"; readonly stage: "setup" | "review" | "stopped" };

export type Connection = "live" | "stale" | "down";
