// Public surface of @maple/db (docs/CODEBASE.md §3: only core and app composition roots import this).
export { createPool } from "./pool.ts";
export { databaseUnavailable, withActor, applyActorContext, type DbActorContext, type StoreLimits } from "./rls/index.ts";
export { databaseReady, loginProblem, safeLogins, runMigrations, loadMigrations, type MigrationReport } from "./migrate/index.ts";
export { uuidv7, toPublicId, fromPublicId, type PublicIdKind } from "./ids/index.ts";
