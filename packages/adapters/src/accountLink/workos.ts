// WorkOS AuthKit "Standalone Connect" (06 §11, D12): people sign in on our own page with our own codes and passkeys, and WorkOS only
// hands the tokens to ChatGPT and Claude. After sign-in we tell it who the person is and send them on to the address it answers.
// Docs: workos.com/docs/authkit/connect/standalone, /docs/reference/workos-connect/standalone/complete (read 2026-12-28).
export interface SignedInPerson { readonly subject: string; readonly email: string; readonly firstName: string | null }
/** EXPIRED: the attempt is unknown or too old, start again in the assistant. UNAVAILABLE: try once more. */
export class AccountLinkError extends Error {
  readonly kind: "EXPIRED" | "UNAVAILABLE";
  constructor(kind: "EXPIRED" | "UNAVAILABLE") { super(`account link: ${kind}`); this.name = "AccountLinkError"; this.kind = kind; }
}
export interface AccountLinker { complete(externalAuthId: string, person: SignedInPerson): Promise<string> }

export interface WorkosLinkOptions {
  readonly apiKey: string;
  /** Our AuthKit domain (OAUTH_ISSUER): the only place a person is ever sent. */
  readonly issuer: string;
  readonly fetch?: typeof fetch;
}

export function workosAccountLinker(o: WorkosLinkOptions): AccountLinker {
  const send = o.fetch ?? fetch;
  const home = new URL(o.issuer);
  return {
    async complete(externalAuthId, person) {
      let res: Response;
      try {
        res = await send("https://api.workos.com/authkit/oauth2/complete", {
          method: "POST", redirect: "error", signal: AbortSignal.timeout(8_000), headers: { "Content-Type": "application/json", Authorization: `Bearer ${o.apiKey}` },
          // `id` comes back as the token's `sub`, which finds this same account (auth_user_for_subject).
          body: JSON.stringify({ external_auth_id: externalAuthId, user: { id: person.subject, email: person.email, ...(person.firstName ? { first_name: person.firstName } : {}) } }),
        });
      } catch { throw new AccountLinkError("UNAVAILABLE"); }
      if (res.status === 429 || res.status >= 500 || res.status === 401 || res.status === 403) throw new AccountLinkError("UNAVAILABLE");
      if (!res.ok) throw new AccountLinkError("EXPIRED");
      const answer = (await res.json().catch(() => null)) as { redirect_uri?: unknown } | null;
      const to = typeof answer?.redirect_uri === "string" && URL.canParse(answer.redirect_uri) ? new URL(answer.redirect_uri) : null;
      if (!to || to.protocol !== "https:" || to.host !== home.host) throw new AccountLinkError("UNAVAILABLE"); // never anywhere else
      return to.href;
    },
  };
}
