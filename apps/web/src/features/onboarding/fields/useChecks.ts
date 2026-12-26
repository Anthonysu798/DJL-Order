// When a field's problem is shown: after somebody has left the field, and for every field once they pressed the button.
// A problem goes away as soon as what they type is right. Pressing the button with something wrong moves to the first one.
"use client";
import { useT } from "@maple/i18n";
import { useState } from "react";
import type { Problems } from "./checks.ts";

export interface Problem { readonly id: string; readonly message: string }

export function useChecks<K extends string>(problems: Problems<K>, ids: Readonly<Record<K, string>>) {
  const t = useT();
  const [left, setLeft] = useState<ReadonlySet<K>>(new Set());
  const [pressed, setPressed] = useState(false);
  const keys = Object.keys(ids) as K[];
  const seen = (k: K) => pressed || left.has(k);

  return {
    /** The sentence under a field, once it may be shown. */
    error: (k: K): string | undefined => { const key = seen(k) ? problems[k] : null; return key ? t(key) : undefined; },
    /** A field that was looked at and is right gets its tick. */
    ok: (k: K): boolean => seen(k) && problems[k] === null,
    leave: (k: K) => { setLeft((prev) => (prev.has(k) ? prev : new Set(prev).add(k))); },
    /** Everything wrong, for the list above the form. Empty until the button was pressed. */
    list: pressed ? keys.flatMap((k): Problem[] => { const key = problems[k]; return key ? [{ id: ids[k], message: t(key) }] : []; }) : [],
    /** True when the step may be sent. Otherwise shows every problem and goes to the first. */
    pass: (): boolean => {
      setPressed(true);
      const first = keys.find((k) => problems[k] !== null);
      if (!first) return true;
      window.requestAnimationFrame(() => { document.getElementById(ids[first])?.focus(); });
      return false;
    },
  };
}
