// A list that reads itself again while its page is visible. The reads are marked as background, so a console tab left
// open on a queue still times out (09 §1); a refresh through the server would count as someone using the console.
"use client";
import { useEffect, useState } from "react";
import { apiCall } from "../api/index.ts";
import { BACKGROUND } from "./useWaiting.ts";

const EVERY_MS = 30_000;

export function useQuietList<T>(initial: T, path: `/v1/admin/${string}`): T {
  const [list, setList] = useState(initial);
  useEffect(() => { setList(initial); }, [initial]);
  useEffect(() => {
    let open = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      // A failed read (offline, or the session ended) keeps what is shown.
      apiCall<T>("GET", path, undefined, BACKGROUND).then((next) => { if (open) setList(next); }, () => undefined);
    };
    const id = setInterval(read, EVERY_MS);
    return () => { open = false; clearInterval(id); };
  }, [path]);
  return list;
}
