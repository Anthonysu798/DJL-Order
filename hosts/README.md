# Host packaging kits (specs/06 §12) — prepared, not submitted

One MCP server, one tool surface; each host gets its own listing. Nothing here is deployed or uploaded. Every
`maple.example` URL is a placeholder until the production domain exists (H1). Docs read 2026-12-21:
OpenAI — developers.openai.com/plugins/build/plugins.md, /plugins/deploy/submission.md, /plugins/deploy/app-review.md,
/plugins/plugin-guidelines.md, /plugins/build/chatgpt-ui.md · Anthropic — claude.com/docs/directory/publish.md,
/docs/connectors/building/submission.md, /review-criteria.md, /testing.md, /mcp-apps/getting-started.md.

| | ChatGPT | Claude |
|---|---|---|
| What we ship | ZIP of `openai/` (plugin.json + mcp.json + assets; no secrets, no server code) | Portal form at claude.ai/directory/manage → "MCP connector" (no manifest file) |
| Auth | `mixed` (guest + OAuth, DCR) | OAuth; redirect `https://claude.ai/api/mcp/auth_callback` must be allowed |
| Review account | `reviewer@test.maple` (review_mode, password, no MFA) — entered in the dashboard secure form, never in the ZIP | Only if a Verified review asks; same account |
| Test cases | 5 positive + 3 negative in `plugin.json` (checked by `apps/mcp/src/hostKit.test.ts`) | Confirm every tool was run (Inspector / custom connector) |
| Media | Icons (square PNG ≥ 48 px) + demo video URL | 3–5 PNG widget screenshots ≥ 1000 px wide, prompt text separately |
| Country | `publication.countries = ["CA"]` | — |

## Blocking before submission (owner in brackets)
1. ~~Widget `_meta.ui.domain`~~ **done**: one server, two URLs (`apps/mcp/src/http/endpoints.ts`). `/mcp` sends our website
   origin, as ChatGPT requires for plugins with UI; `/claude/mcp` sends `sha256(exact URL)[0:32].claudemcpcontent.com`,
   as Claude checks. Always give Claude the `/claude/mcp` URL. Each URL is its own OAuth resource, so register **both**
   as audiences with the auth provider: a token for one is refused at the other.
2. Production origin `mcp.<domain>` — permanent after ChatGPT publish [H1].
3. Domain verification file `/.well-known/openai-apps-challenge` (plain-text token from the portal) [H1].
4. Verified OpenAI organization and a paid Claude org Owner to submit [product].
5. Claude screenshots from a real session on staging [design]. Icon and logo are in `hosts/openai/assets/` (512 px, the site's mark).
6. Demo video URL, category, legal pages (privacy draft in `privacy-policy-draft.md`) [product, legal].
7. Agent evals ≥ 95 % deterministic pass on staging (06 §13) [eng].
8. Seed the `review` profile on staging [eng]. The review script itself passes against the test kitchen, with its 20 s
   auto-accept, in `packages/testing/test/hostReview.int.test.ts`. Reviewer accounts see only the test kitchen.
