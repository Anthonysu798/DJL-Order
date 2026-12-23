// What every step gets from the wizard. Steps own their fields; the wizard owns saving and navigation.
import type { OnboardingNotice, OnboardingStatus } from "@maple/contracts";

export type PostKey = "business" | "store" | "hours" | "fulfillment" | "agreement" | "submit";

export interface StepProps {
  readonly status: OnboardingStatus;
  readonly busy: boolean;
  readonly error: string | null;
  readonly notices: readonly OnboardingNotice[];
  readonly post: (key: PostKey, body: unknown) => void;
  /** A check outside the step forms (phone, practice order) returned a fresh status. */
  readonly onStatus: (s: OnboardingStatus) => void;
  /** Advance without saving (info-only steps). */
  readonly next: () => void;
  readonly onBack?: () => void;
  /** Name of the store being set up, once step 3 created it. */
  readonly storeName: string;
}
