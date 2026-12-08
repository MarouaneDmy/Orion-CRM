# syntax=docker/dockerfile:1

# ---------- Étape 1, build Vite ----------
# Image officielle Node.js, branche 22 LTS, variante Alpine (minimale)
FROM node:22.23-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# URL de l'API figée au build. /api est relative, Nginx la redirige vers le back-end
ARG VITE_API_URL=/api
ENV VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ---------- Étape 2, service des fichiers statiques ----------
# Image officielle Nginx, branche stable 1.30, variante Alpine
FROM nginx:1.30-alpine-slim AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

RUN apk upgrade --no-cache \
 && sed -i -e '/^user /d' -e 's|^pid .*;|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /var/cache/nginx

# Exécution sans root, avec le fichier PID dans /tmp et le cache appartenant à l'utilisateur nginx
RUN sed -i -e '/^user /d' -e 's|^pid .*;|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf \
 && chown -R nginx:nginx /var/cache/nginx
USER nginx

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
