# Local dev database: official Postgres 16 + PostGIS from Debian (postgis/postgis has no arm64 build).
# CI uses postgis/postgis:16-3.5 on amd64; production is Supabase Postgres 16 with PostGIS.
FROM postgres:16-bookworm
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-16-postgis-3 \
 && rm -rf /var/lib/apt/lists/*
