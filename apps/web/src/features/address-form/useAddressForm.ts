// Draft, errors and "focus the first invalid field" for a street address (UX-006-5). A message stays until its field is
// edited, then goes: the field is checked again at the next save.
"use client";
import type { CheckoutAddressBody } from "@maple/contracts";
import { useRef, useState, type RefObject } from "react";
import { ADDRESS_FIELDS, emptyAddress, errorsAfter, validateAddress, type AddressDraft, type AddressErrors } from "./addressForm.ts";

export interface AddressFormState {
  readonly formRef: RefObject<HTMLFormElement | null>;
  readonly draft: AddressDraft;
  readonly errors: AddressErrors;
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
    const first = ADDRESS_FIELDS.find((f) => r.errors[f]);
    const el = first ? formRef.current?.elements.namedItem(first) : null;
    if (el instanceof HTMLInputElement) el.focus();
    return null;
  };
  const set = (patch: Partial<AddressDraft>) => {
    setDraft((x) => ({ ...x, ...patch }));
    setErrors((e) => errorsAfter(e, patch));
  };
  return { formRef, draft, errors, set, check };
}
