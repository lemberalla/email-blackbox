FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY packages/api/package.json packages/api/

RUN npm install --workspace=packages/shared --workspace=packages/api

COPY tsconfig.base.json ./
COPY packages/shared/ packages/shared/
COPY packages/api/ packages/api/

RUN npm run build --workspace=packages/shared && npm run build --workspace=packages/api

FROM node:20-alpine
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/
COPY packages/api/package.json packages/api/

RUN npm install --workspace=packages/shared --workspace=packages/api --omit=dev

COPY --from=builder /app/packages/shared/dist packages/shared/dist
COPY --from=builder /app/packages/api/dist packages/api/dist

RUN mkdir -p /app/logs

ENV PORT=3100
ENV LOG_DIR=/app/logs
EXPOSE 3100

CMD ["node", "packages/api/dist/index.js"]
