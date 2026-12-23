# apps/api

REST API (Hono) and webhook receivers. Thin edge: validate with a contract, call one core use case, return.

```
src/routes/<feature>.ts
src/webhooks/<provider>.ts
src/middleware/
src/container.ts
src/server.ts
```

Build order and owner lane: tasks/PLAN.md. Import rules: docs/CODEBASE.md §3.
