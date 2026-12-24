# One recipe for the three servers (specs/13 §5.2). From the repository root:
#   docker build -f infra/Dockerfile --build-arg APP=api --build-arg GIT_SHA=$(git rev-parse HEAD) -t maple-api .
# Node runs our TypeScript as it is, so there is no build step. Node refuses to do that for files inside node_modules,
# which is why the workspace keeps its folders here and `pnpm deploy` (it copies packages into node_modules) isn't used.
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS build
ARG APP
RUN case "$APP" in api|mcp|worker) ;; *) echo "Set --build-arg APP=api, mcp or worker"; exit 1 ;; esac
RUN npm install --global --ignore-scripts pnpm@10.34.9
WORKDIR /app
COPY . .
RUN pnpm install --frozen-lockfile --prod --filter "@maple/app-$APP..."
# Only this server and the packages; the other two servers stay behind.
RUN mkdir /out && cp -a package.json node_modules packages /out/ && mkdir /out/apps && cp -a "apps/$APP" "/out/apps/$APP" \
 && rm -rf "/out/apps/$APP/scripts" && find /out -xtype l -delete

# No shell and no package manager in what runs, and not as root.
FROM gcr.io/distroless/nodejs24-debian13:nonroot@sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe
ARG APP
ARG GIT_SHA=0000000
ENV NODE_ENV=production GIT_SHA=$GIT_SHA NODE_OPTIONS=--disable-warning=ExperimentalWarning
COPY --from=build /out /app
WORKDIR /app/apps/$APP
# The base's own "nonroot" user, said here too so a change of base can't bring root back.
USER 65532
CMD ["src/main.ts"]
