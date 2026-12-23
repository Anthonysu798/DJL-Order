## What and why

## Requirement / EC / RT IDs

## Tests run
- [ ] `pnpm check`

## Threat-model checklist (required if this touches money, auth, MCP tools, webhooks or PII — specs/14 §3.1)
1. Attacker-controlled inputs:
2. Who may do this, and where is it checked (core + RLS)? Not-owned id → 404?
3. External effect? Idempotency key / effect key / unknown-outcome path:
4. Any PII leaving the process (logs, traces, MCP output, errors, URLs)?
5. Replay / concurrency / timeout-after-send behaviour:
6. RT test(s) that prove 1–5:

## Screens, doc URLs, decision-log entries
