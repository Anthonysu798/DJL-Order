# @maple/contracts

Zod schemas shared by REST, MCP, web forms and events. One file per feature.

```
src/<feature>.ts  cart, quote, order, merchant …
src/errors.ts     every error code + retryable flag
src/money.ts      cents at JSON edges
```

Import rules: docs/CODEBASE.md §3.
