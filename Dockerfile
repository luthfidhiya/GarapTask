FROM oven/bun:1.4 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY . .
RUN bun test && bun run build

FROM oven/bun:1.4-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DB_PATH=/data/tasks.db TZ=Asia/Jakarta
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production && mkdir /data && chown bun:bun /data
COPY server server
COPY shared shared
COPY scripts scripts
COPY --from=build /app/web/dist web/dist
USER bun
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s CMD ["bun", "-e", "process.exit((await fetch('http://127.0.0.1:3000/api/health')).ok ? 0 : 1)"]
CMD ["bun", "server/index.ts"]
