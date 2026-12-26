// What is wrong with each field of a step, as the key of the sentence that says how to put it right. Pure, so the same
// rules run while somebody types, when they leave a field and when they press the button. null means the field is fine.
import type { MessageKey } from "@maple/i18n";
import { toE164, toGst, toPostal } from "../normalize.ts";

export type Problems<K extends string> = Readonly<Record<K, MessageKey | null>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface BusinessDraft { readonly legal: string; readonly email: string; readonly phone: string; readonly gst: string; readonly bn: string }

export function businessProblems(f: BusinessDraft): Problems<"legal" | "gst" | "bn" | "email" | "phone"> {
  const bn = f.bn.replace(/\D/g, "");
  return {
    legal: f.legal.trim().length < 2 ? "onboarding.check.legalName" : null,
    gst: toGst(f.gst) === "invalid" ? "onboarding.check.gst" : null, // blank is allowed and flagged later as a blocker
    bn: f.bn.trim() !== "" && bn.length !== 9 ? "onboarding.check.bn" : null,
    email: EMAIL.test(f.email.trim()) ? null : "onboarding.check.email",
    phone: toE164(f.phone) ? null : "onboarding.check.phone",
  };
}

export interface StoreDraft { readonly name: string; readonly street: string; readonly city: string; readonly postal: string; readonly phone: string }

export function storeProblems(f: StoreDraft, slug: string): Problems<"name" | "street" | "city" | "postal" | "phone" | "slug"> {
  return {
    name: f.name.trim().length < 2 ? "onboarding.check.storeName" : null,
    street: f.street.trim().length < 3 ? "onboarding.check.street" : null,
    city: f.city.trim().length < 2 ? "onboarding.check.city" : null,
    postal: toPostal(f.postal) ? null : "onboarding.check.postal",
    phone: toE164(f.phone) ? null : "onboarding.check.phone",
    slug: slug.length < 3 ? "onboarding.check.slug" : null,
  };
}

export interface AgreementDraft { readonly accepted: boolean; readonly name: string }

export function agreementProblems(f: AgreementDraft): Problems<"accepted" | "name"> {
  return { accepted: f.accepted ? null : "onboarding.check.accept", name: f.name.trim().length < 2 ? "onboarding.check.signature" : null };
}
