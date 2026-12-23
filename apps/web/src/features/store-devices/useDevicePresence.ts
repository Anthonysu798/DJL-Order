// Tells DJL Order this screen has the orders open (MRC-013): a heartbeat every 15 s, and whether a shift is running. When
// no screen of a store is heard from, the store gets a text instead.
"use client";
import { DEVICE_HEARTBEAT_MS, type DeviceRegistered } from "@maple/contracts";
import { useCallback, useEffect, useState } from "react";
import { ApiFailure, apiCall } from "../api/index.ts";
import { rememberDevice, rememberedDevice, rememberedShift, rememberShift, thisDevice } from "./deviceMemory.ts";
import { useWakeLock } from "./useWakeLock.ts";

export interface Shift { readonly on: boolean; readonly start: () => void; readonly end: () => void }

async function beat(storeId: string, onShift: boolean): Promise<void> {
  const base = `/v1/merchant/stores/${storeId}/devices` as const;
  const known = rememberedDevice(storeId);
  if (known) {
    try { return await apiCall("POST", `${base}/${known}/heartbeat`, { on_shift: onShift }); }
    catch (e) {
      if (!(e instanceof ApiFailure) || e.status !== 404) return; // offline or busy: the next beat tries again
      rememberDevice(storeId, null); // removed in Settings: this screen counts again only as a new one
    }
  }
  await apiCall<DeviceRegistered>("POST", base, { label: thisDevice() }).then((d) => rememberDevice(storeId, d.device_id), () => undefined);
}

export function useDevicePresence(storeId: string): Shift {
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => { setOn(rememberedShift(storeId)); setReady(true); }, [storeId]);
  useWakeLock(on);

  useEffect(() => {
    if (!ready) return;
    void beat(storeId, on);
    const id = window.setInterval(() => void beat(storeId, on), DEVICE_HEARTBEAT_MS);
    return () => window.clearInterval(id);
  }, [storeId, on, ready]);

  const start = useCallback(() => { rememberShift(storeId, true); setOn(true); }, [storeId]);
  const end = useCallback(() => { rememberShift(storeId, false); setOn(false); }, [storeId]);
  return { on, start, end };
}
