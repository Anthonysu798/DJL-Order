// Sends one change to who is staff (09 §1, §12). Each confirmed change has one Idempotency-Key: when the API asks for
// the second step first, or the answer is lost on the way, the same change goes again under the same key. A change that
// got its answer, or different words, takes a new one.
"use client";
import type { StaffList, StaffRow } from "@maple/contracts";
import { useRef } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";

type Send = (method: "POST" | "PUT", path: `/v1/admin/staff${string}`, body: unknown) => Promise<readonly StaffRow[]>;
const unanswered = (e: unknown) => e instanceof ApiFailure && (e.code === "STEP_UP_REQUIRED" || e.code === "OFFLINE");

export function useStaffChange(): Send {
  const held = useRef<{ readonly what: string; readonly key: string } | null>(null);
  return async (method, path, body) => {
    const what = `${method} ${path} ${JSON.stringify(body)}`;
    if (held.current?.what !== what) held.current = { what, key: crypto.randomUUID() };
    try {
      const { staff } = await apiCall<StaffList>(method, path, body, { "Idempotency-Key": held.current.key });
      held.current = null;
      return staff;
    } catch (e) {
      if (!unanswered(e)) held.current = null;
      throw e;
    }
  };
}
