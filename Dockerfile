FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
# Railway fills in the second by itself. Either gives shared links their picture.
ARG SITE_DOMAIN RAILWAY_PUBLIC_DOMAIN
RUN npx vite build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4310
COPY package.json ./
# The other dependencies are bundled into dist. The server only loads ws, which needs nothing else.
COPY --from=build /app/node_modules/ws ./node_modules/ws
COPY src/shared ./src/shared
COPY server ./server
COPY --from=build /app/dist ./dist
USER node
EXPOSE 4310
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null "http://127.0.0.1:$PORT/healthz"
CMD ["node", "server/index.ts"]
