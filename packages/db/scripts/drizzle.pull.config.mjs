/* global process */
// drizzle-kit is used only to *introspect* (pull) typed schema from the SQL migrations, never to generate migrations.
// specs/01 SQL is the source of truth; CI re-pulls on a fresh database and fails on any diff (schema drift).
export default {
  dialect: "postgresql",
  out: "./src/schema/generated",
  dbCredentials: { url: process.env.DRIZZLE_PULL_DATABASE_URL },
  schemaFilter: ["public"],
  tablesFilter: ["!spatial_ref_sys", "!schema_migrations"],
  extensionsFilters: ["postgis"],
  introspect: { casing: "camel" },
};
