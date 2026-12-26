# Two images from one build: `api` (Node) and `web` (Caddy with the console and the phone app).
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/console/package.json apps/console/
COPY apps/phone/package.json apps/phone/
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
RUN COREPACK_ENABLE_DOWNLOAD_PROMPT=0 pnpm install --frozen-lockfile

FROM deps AS build
COPY packages packages
COPY apps apps
RUN pnpm --filter @barrow/console build && pnpm --filter @barrow/phone build

FROM deps AS api
# ffmpeg reads what phones record and writes it as plain MP3.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN mkdir -p apps/api/.data && chown node:node apps/api/.data
USER node
WORKDIR /app/apps/api
CMD ["sh", "-c", "node_modules/.bin/tsx src/cli/migrate.ts && exec node_modules/.bin/tsx src/server.ts"]

FROM caddy:2.10.2-alpine AS web
COPY infra/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/apps/console/dist /srv/console
COPY --from=build /app/apps/phone/dist /srv/phone
