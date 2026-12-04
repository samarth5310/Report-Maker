FROM debian:bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive

# Install XeLaTeX, required LaTeX packages, Tinos (fonts-croscore), Node.js, and PDF tools
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    gnupg \
    fontconfig \
    fonts-croscore \
    fonts-dejavu-core \
    poppler-utils \
    texlive-xetex \
    texlive-latex-recommended \
    texlive-latex-extra \
    texlive-pictures \
    texlive-fonts-recommended \
    && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
    && apt-get install -y --no-install-recommends nodejs \
    && fc-cache -f -v \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

ENTRYPOINT ["node", "generate.js"]
CMD ["sample.json", "out.pdf"]
