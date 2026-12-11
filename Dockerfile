FROM node:22-slim

ARG INSTALL_TEXLIVE=true
RUN apt-get update && apt-get install -y --no-install-recommends chromium poppler-utils libreoffice-writer && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN if [ "$INSTALL_TEXLIVE" = "true" ]; then \
      apt-get update && apt-get install -y --no-install-recommends \
        texlive-latex-base \
        texlive-latex-recommended \
        texlive-latex-extra \
        texlive-publishers \
        texlive-science \
        texlive-fonts-recommended \
        texlive-fonts-extra \
        cm-super-minimal \
        texlive-bibtex-extra \
        texlive-plain-generic \
        texlive-font-utils \
        texlive-xetex \
        texlive-luatex \
        texlive-lang-german \
        biber \
        latexmk \
        ghostscript \
      && rm -rf /var/lib/apt/lists/*; \
    fi

COPY package.json bun.lock* package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY . .
COPY container-welcome.tex editing-qa-review/main.tex
COPY editing-qa-review/Figures editing-qa-review/Figures
RUN cd latex-publisher-packages && sha256sum --strict --quiet -c SHA256SUMS
RUN cd starting-page && npm ci && npm run build

ARG GIT_COMMIT=
ENV GIT_COMMIT=$GIT_COMMIT
ENV NODE_ENV=production
ENV STANDALONE=1
ENV HOST=0.0.0.0

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.APP_PORT || process.env.PORT || 3000) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
