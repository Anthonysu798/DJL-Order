# apps/worker

Background jobs (pg-boss): outbox dispatch, timers, reconciliation, notifications. Thin edge: validate with a contract, call one core use case, return.

```
src/jobs/<job>.ts
src/schedule.ts
src/container.ts
```

Build order and owner lane: tasks/PLAN.md. Import rules: docs/CODEBASE.md §3.
