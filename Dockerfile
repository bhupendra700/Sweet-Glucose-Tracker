FROM node:22-bookworm-slim AS frontend
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/index.html client/vite.config.js ./
COPY client/src/ ./src/
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/db/ ./db/
COPY server/scripts/ ./scripts/
COPY server/src/ ./src/
COPY --from=frontend /app/client/dist /app/client/dist
USER node
EXPOSE 3000
CMD ["sh", "-c", "npm run db:setup && exec node src/server.js"]
