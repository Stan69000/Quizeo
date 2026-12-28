# Build from the repository root: docker build -f game-server/Dockerfile .

FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY index.html tsconfig.json tsconfig.node.json vite.config.ts ./
COPY src ./src
COPY game-server/public/fonts ./game-server/public/fonts
COPY game-server/public/result-image.js game-server/public/instruments.js ./game-server/public/
RUN npm run build

FROM node:22-alpine
WORKDIR /app/game-server
# Install exactly what the lockfile pins: a build never resolves a newer,
# unreviewed version of a dependency.
COPY game-server/package.json game-server/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY game-server/server.js ./
COPY game-server/lib ./lib
COPY game-server/public ./public
COPY --from=web /app/dist /app/dist

ENV NODE_ENV=production PORT=3010 DATA_DIR=/data
RUN mkdir /data && chown node:node /data
VOLUME /data
EXPOSE 3010
USER node
CMD ["node", "server.js"]
