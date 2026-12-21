# Site image: Astro build, then the static files served by Caddy (plain HTTP on :8080).
# HTTPS and the domain are handled by the Caddy on the server, which proxies to this container.
FROM node:24-slim AS build
WORKDIR /app
# The share image (src/pages/og) is drawn by librsvg, which needs system fonts: the slim image has none.
RUN apt-get update \
  && apt-get install -y --no-install-recommends fontconfig fonts-liberation \
  && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG PUBLIC_UMAMI_WEBSITE_ID=675f782c-4618-436d-9b96-9fdd370f1c14
RUN npm run build

# Newsletter sign-up service, published as its own image (`--target signup`). Node runs the TypeScript
# files as they are.
FROM node:24-alpine AS signup
WORKDIR /app
COPY services/inscription/ ./
USER node
EXPOSE 3000
CMD ["node", "main.ts"]

FROM caddy:2-alpine
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
EXPOSE 8080
