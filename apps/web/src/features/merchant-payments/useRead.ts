// One read of the restaurant's own figures, with a retry. A late answer to an old question is dropped.
"use client";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

export type Loaded<T> = { readonly kind: "loading" } | { readonly kind: "error"; /** It isn't there, so trying again won't help. */ readonly missing: boolean } | { readonly kind: "ready"; readonly data: T };

export function useRead<T>(path: `/v1/${string}`): { readonly state: Loaded<T>; readonly retry: () => void } {
  const [state, setState] = useState<Loaded<T>>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    apiCall<T>("GET", path).then((data) => { if (live) setState({ kind: "ready", data }); },
      (e: unknown) => { if (live) setState({ kind: "error", missing: e instanceof ApiFailure && e.status === 404 }); });
    return () => { live = false; };
  }, [path, attempt]);
  const retry = useCallback(() => { setState({ kind: "loading" }); setAttempt((a) => a + 1); }, []);
  return { state, retry };
}
