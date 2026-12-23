# @maple/core

Use cases. One file per action; the only place that opens database transactions.

```
src/<feature>/<action>.ts  e.g. orders/acceptOrder.ts
src/tx.ts                  transaction + RLS context helper
```

Import rules: docs/CODEBASE.md §3.
