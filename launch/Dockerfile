FROM node:22-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    texlive-latex-base texlive-latex-recommended texlive-latex-extra texlive-bibtex-extra \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --ignore-scripts

# The owner uploads their own documents after signing in.
COPY server.js latex_split.html manuscript_word.html manuscript_*.mjs manuscript_shell.css ./
COPY server/ ./server/
COPY manuscript_harper/ ./manuscript_harper/
COPY manuscript_wordnet/ ./manuscript_wordnet/
COPY launch/ ./launch/
RUN mkdir -p editing-qa-review manuscript_projects && cp launch/blank.tex editing-qa-review/main.tex

ENV NODE_ENV=production BIND_HOST=0.0.0.0 PORT=18764 GEMINI_EDITOR_DIR=/app
EXPOSE 18764
CMD ["node", "launch/start.mjs"]
