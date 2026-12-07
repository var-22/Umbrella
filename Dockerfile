ARG NODE_IMAGE=node:22-alpine

# ---- 1. build the React client ----
FROM ${NODE_IMAGE} AS client
WORKDIR /app/client
COPY client/package.json client/package-lock.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# ---- 2. install server production deps ----
FROM ${NODE_IMAGE} AS server-deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev

# ---- 3. runtime ----
FROM ${NODE_IMAGE}
ENV NODE_ENV=production \
    PORT=4000 \
    DATA_DIR=/app/data
# ffmpeg lets WhatsApp video messages include a preview frame
RUN apk add --no-cache ffmpeg
WORKDIR /app/server

COPY --from=server-deps /app/server/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY --from=client /app/client/dist /app/client/dist

RUN mkdir -p /app/data && chown -R node:node /app/data
USER node

VOLUME ["/app/data"]
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1

CMD ["node", "--no-warnings=ExperimentalWarning", "src/index.js"]
