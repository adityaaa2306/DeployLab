FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install -g pnpm@11.25.0 && pnpm install --frozen-lockfile
COPY --chown=node:node src src
USER node
CMD ["node","--import","tsx","src/server.ts"]
