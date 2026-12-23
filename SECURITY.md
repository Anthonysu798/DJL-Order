# Security policy

## Reporting a vulnerability
Email **security@<domain>** <!-- TODO(product): real address and PGP key; publish the same in /.well-known/security.txt -->
with steps to reproduce. Please do not open a public issue.

- We acknowledge within 2 business days and give a fix timeline after triage.
- Safe harbour: good-faith research within scope is authorised; we will not pursue legal action.
- Do not access other people's data, run denial-of-service tests, social-engineer restaurant staff or use real payment cards. Use Stripe test cards on staging.

## Scope
`*.<domain>` web, API, MCP server, merchant dashboard, widgets. Out of scope: third-party platforms (Stripe, Uber, DoorDash, Square, OpenAI, Anthropic) — report to them directly.

How we test ourselves: `specs/14-security-redteam.md`.
