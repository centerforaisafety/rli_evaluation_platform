# syntax=docker/dockerfile:1

# Stage 1: build frontend assets and server code
FROM node:20-slim AS builder
WORKDIR /app
COPY evaluation_platform/package*.json ./
RUN npm ci --legacy-peer-deps
COPY evaluation_platform/. .
RUN npm run build

# Stage 2: production image
FROM node:20-slim AS runner
WORKDIR /app

# Install lightweight LaTeX engine (tectonic) from official release
ENV TECTONIC_VERSION=0.15.0
# URL requires '@' encoded as %40
ENV TECTONIC_RELEASE_URL="https://github.com/tectonic-typesetting/tectonic/releases/download/tectonic%40${TECTONIC_VERSION}/tectonic-${TECTONIC_VERSION}-x86_64-unknown-linux-gnu.tar.gz"
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    xz-utils \
    libgraphite2-3 \
    latexmk \
    ghostscript \
    texlive-fonts-recommended \
    texlive-fonts-extra \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-xetex \
    texlive-luatex \
  && curl -sSL "${TECTONIC_RELEASE_URL}" -o /tmp/tectonic.tar.gz \
  && mkdir -p /tmp/tectonic \
  && tar -xzf /tmp/tectonic.tar.gz -C /tmp/tectonic \
  && mv /tmp/tectonic/tectonic /usr/local/bin/tectonic \
  && chmod +x /usr/local/bin/tectonic \
  && rm -rf /tmp/tectonic* \
  && apt-get purge -y --auto-remove curl xz-utils \
  && rm -rf /var/lib/apt/lists/*

# Override tasks and data directories
ENV NODE_ENV=production
ENV TASKS_DIR=/app/dist/tasks
ENV DATA_DIR=/app/data
ENV TEXMF_CACHE=/app/.cache/latex/tectonic-cache

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/dist-server ./server
COPY --from=builder /app/dist ./dist

RUN mkdir -p /app/.cache/latex/tectonic-cache \
  && npm ci --only=production --legacy-peer-deps

EXPOSE 5001
CMD ["node", "server/index.js"]
