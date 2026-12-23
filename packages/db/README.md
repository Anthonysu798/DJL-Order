# @maple/db

SQL migrations, row-level security, migration runner, typed Drizzle schema and seed. Authoritative model: specs/01-domain-model.md.

```
migrations/0001–0008       generated from specs/01 (pnpm db:extract); never edit by hand
migrations/0009+           roles + RLS, triggers, public_catalog view (hand-written)
src/migrate/               forward-only runner (checksums, advisory lock)
src/rls/withActor.ts       transaction + actor context; app code reaches tables only through this
src/schema/generated/      Drizzle types (pnpm db:pull; CI fails on drift)
src/seed/                  pnpm db:seed --profile=dev
test/                      pnpm test:int: RT-021 cross-tenant on every table, triggers, invariants
```

Roles: `app_rw` (api, mcp; RLS enforced), `app_system` (worker, audited admin), `app_catalog_ro` (public catalog view). Migrations run as the table owner.

Changing the schema: docs/CODEBASE.md §6.1. Import rules: docs/CODEBASE.md §3.
