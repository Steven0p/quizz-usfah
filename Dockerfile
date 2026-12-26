FROM node:24-alpine AS site
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/src ./src
COPY backend/sql ./sql
COPY backend/scripts ./scripts
COPY --from=site /app/frontend/dist /app/frontend/dist
RUN chmod -R a+rX /app
USER node
CMD ["sh", "-c", "node scripts/migrate.js && node src/server.js"]
