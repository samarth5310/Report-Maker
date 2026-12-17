FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Install XeLaTeX, required packages, Tinos (fonts-croscore), DejaVu fallback (for ₹), and Node.js 22
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    fontconfig \
    fonts-croscore \
    fonts-dejavu-core \
    texlive-xetex \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-plain-generic \
    texlive-pictures \
    texlive-fonts-recommended \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && fc-cache -f -v \
    && rm -rf /var/lib/apt/lists/*

# Create non-root unprivileged runtime user
RUN groupadd -r -g 10001 appgroup \
    && useradd -r -u 10001 -g appgroup -d /home/appuser -m appuser

WORKDIR /app

# Install production report engine dependencies only
COPY engine/package*.json /app/engine/
RUN cd /app/engine && npm ci --omit=dev
COPY engine /app/engine

# Install render-service dependencies and copy service code
COPY render-service/package*.json /app/render-service/
RUN cd /app/render-service && npm install --omit=dev
COPY render-service /app/render-service

RUN chown -R appuser:appgroup /app

ENV NODE_ENV=production
ENV PORT=4000
ENV ENGINE_DIR=/app/engine
ENV HOME=/tmp

WORKDIR /app/render-service
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:4000/health || exit 1

USER appuser

CMD ["node", "src/server.js"]
