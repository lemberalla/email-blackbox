FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY packages/admin-ui/package.json packages/admin-ui/

RUN npm install --workspace=packages/admin-ui

COPY packages/admin-ui/ packages/admin-ui/

RUN npm run build --workspace=packages/admin-ui

FROM nginx:alpine
COPY packages/admin-ui/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/packages/admin-ui/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
