// Which notices this browser has already shown as read. Kept on the device: it is a reading aid, not a record.
"use client";
import { useCallback, useEffect, useState } from "react";

const KEY = "maple.console.read";
const MOST = 300;

function load(): readonly string[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch { return []; }
}

export function useRead(): { readonly read: ReadonlySet<string>; readonly mark: (ids: readonly string[]) => void } {
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => { setRead(new Set(load())); }, []);
  const mark = useCallback((ids: readonly string[]) => {
    setRead((before) => {
      const next = [...new Set([...before, ...ids])].slice(-MOST);
      try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: read for this visit only */ }
      return new Set(next);
    });
  }, []);
  return { read, mark };
}
