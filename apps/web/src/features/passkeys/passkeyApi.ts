// The browser's passkey dialogs, through @simplewebauthn/browser (https://simplewebauthn.dev/docs/packages/browser). Loaded
// only when someone uses one. The device keeps the secret; only a signed answer to our challenge leaves it.
import type { PasskeyOptions } from "@maple/contracts";
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from "@simplewebauthn/browser";
import { ApiFailure, apiCall } from "../api/index.ts";

type Path = `/v1/${string}`;
export type PasskeyProblem = "canceled" | "exists" | "refused" | "stepUp" | "limit" | "last" | "failed";

export async function createPasskey(paths: { readonly options: Path; readonly create: Path }, label: string): Promise<void> {
  const { startRegistration } = await import("@simplewebauthn/browser");
  const { options } = await apiCall<PasskeyOptions>("POST", paths.options);
  // The server built these; the browser checks them again.
  const credential = await startRegistration({ optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON });
  await apiCall("POST", paths.create, { label, credential });
}

export async function answerPasskey(paths: { readonly options: Path; readonly check: Path }): Promise<void> {
  const { startAuthentication } = await import("@simplewebauthn/browser");
  const { options } = await apiCall<PasskeyOptions>("POST", paths.options);
  const credential = await startAuthentication({ optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON });
  await apiCall("POST", paths.check, { credential });
}

/** Closing the dialog is not an error, and browsers give the same name to "timed out" and "no passkey here". */
export function passkeyProblem(e: unknown): PasskeyProblem {
  if (e instanceof ApiFailure) {
    if (e.code === "STEP_UP_REQUIRED") return "stepUp";
    if (e.code === "OTP_INVALID") return "refused";
    if (e.details["reason"] === "PASSKEY_LIMIT") return "limit";
    if (e.details["reason"] === "LAST_FACTOR") return "last";
    return "failed";
  }
  const name = e instanceof Error ? e.name : "";
  return name === "NotAllowedError" || name === "AbortError" ? "canceled" : name === "InvalidStateError" ? "exists" : "failed";
}
