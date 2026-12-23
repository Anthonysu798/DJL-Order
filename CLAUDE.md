@AGENTS.md

## Claude-specific notes
- Start each session by reading `tasks/PLAN.md` to find your work package and lane; then the spec sections it cites.
- Use plan mode for any work package touching payments (`04`), the domain model (`01`) or the MCP server (`06`); write the plan into the PR description.
- Use subagents for read-only research (docs lookups, finding usages), not for writing overlapping files. Max 3 at a time.
- Useful skills when present: `mcp-builder` (MCP server/tool design and Inspector checks), `stripe-best-practices` (before any Stripe call), `chatgpt-apps` + OpenAI docs (widgets, ChatGPT packaging), `test-driven-development`, `verification-before-completion`, `security-review` before merging money/auth code.
- To test the MCP server locally: `pnpm dev`, then `npx @modelcontextprotocol/inspector` against `http://localhost:4100/mcp`; for Claude, add the staging URL as a custom connector; for ChatGPT, enable developer mode and add the staging URL as an app.
- Never paste real customer data, secrets or live keys into the conversation.
