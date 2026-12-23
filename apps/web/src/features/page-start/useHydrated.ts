// False in the server's HTML and until React runs, then true. Until then a tap on a control does nothing, and a form
// would send itself the browser's own way, so what the server drew stays inert.
"use client";
import { useSyncExternalStore } from "react";

const never = () => () => undefined;
export const useHydrated = (): boolean => useSyncExternalStore(never, () => true, () => false);
