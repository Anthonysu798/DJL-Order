// Files a person keeps. A plain download link saves whatever comes back, so a failed request became a file with an error
// in it: the answer is checked first, and only a good one is saved.
import { ApiFailure, failureOf } from "./clientApi.ts";

export async function apiFile(path: `/v1/${string}`): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "same-origin" });
  } catch {
    throw new ApiFailure(0, "OFFLINE", "Network unavailable");
  }
  if (!res.ok) throw failureOf(res.status, await res.json().catch(() => null));
  return res.blob();
}

export function saveFile(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // some browsers start the download late
}

export const saveJson = (data: unknown, name: string): void => saveFile(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), name);
