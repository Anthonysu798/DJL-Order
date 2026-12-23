// Keeps typed-but-unsaved step data across reloads (08 §11 "never lose typed data"). sessionStorage, not
// localStorage: business contact details shouldn't outlive the tab on a shared restaurant tablet.
"use client";
import { useEffect, useState } from "react";

export function useStepDraft<T extends object>(key: string, initial: T): [T, (patch: Partial<T>) => void, () => void] {
  const storageKey = `maple.onboarding.${key}`;
  const [value, setValue] = useState<T>(() => {
    if (typeof window === "undefined") return initial;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      return raw ? { ...initial, ...(JSON.parse(raw) as Partial<T>) } : initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    const id = window.setTimeout(() => {
      try { window.sessionStorage.setItem(storageKey, JSON.stringify(value)); } catch { /* storage full or blocked: typing still works */ }
    }, 400);
    return () => window.clearTimeout(id);
  }, [storageKey, value]);
  const patch = (p: Partial<T>) => setValue((v) => ({ ...v, ...p }));
  const clear = () => { try { window.sessionStorage.removeItem(storageKey); } catch { /* ignore */ } };
  return [value, patch, clear];
}
