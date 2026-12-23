// Draft, errors and "focus the first invalid field" for a street address (UX-006-5).
"use client";
import type { CheckoutAddressBody } from "@maple/contracts";
import { useRef, useState, type RefObject } from "react";
import { emptyAddress, validateAddress, type AddressDraft, type AddressErrorKey, type AddressField } from "./addressForm.ts";

const ORDER: readonly AddressField[] = ["line1", "city", "postal"];

export interface AddressFormState {
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly draft: AddressDraft;
  readonly errors: Partial<Record<AddressField, AddressErrorKey>>;
  readonly set: (patch: Partial<AddressDraft>) => void;
  /** The cleaned body, or null after marking what is wrong. */
  readonly check: () => CheckoutAddressBody | null;
}

export function useAddressForm(initial?: AddressDraft): AddressFormState {
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<AddressDraft>(() => initial ?? emptyAddress());
  const [errors, setErrors] = useState<AddressFormState["errors"]>({});
  const check = () => {
    const r = validateAddress(draft);
    setErrors(r.ok ? {} : r.errors);
    if (r.ok) return r.body;
    const first = ORDER.find((f) => r.errors[f]);
    const el = first ? formRef.current?.elements.namedItem(first) : null;
    if (el instanceof HTMLInputElement) el.focus();
    return null;
  };
  return { formRef, draft, errors, set: (patch) => setDraft((x) => ({ ...x, ...patch })), check };
}
