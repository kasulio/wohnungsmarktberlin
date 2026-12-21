# use the official Bun image
# see all versions at https://hub.docker.com/r/oven/bun/tags
FROM oven/bun:1.5.0-slim
WORKDIR /usr/src/app
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends curl build-essential libjemalloc2 \
    && ln -s /usr/lib/*-linux-gnu/libjemalloc.so.2 /usr/local/lib/libjemalloc.so.2 \
    && rm -rf /var/lib/apt/lists/*

COPY package.json ./
COPY bun.lock ./

RUN bun install


COPY . .
RUN bun run build \
    && bun build --compile --aot --compile-in-place --no-compile-runtime \
       --outfile=.output/server/server.aot .output/server/index.mjs

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/api/health || exit 1

# Preload jemalloc at runtime so sharp/libvips native allocations don't fragment glibc arenas.
ENV LD_PRELOAD=/usr/local/lib/libjemalloc.so.2

# Exec form so bun is PID 1 and receives Coolify/Docker SIGTERM directly.
STOPSIGNAL SIGTERM
ENTRYPOINT ["bun", "--aot-program-file", ".output/server/server.aot"]
