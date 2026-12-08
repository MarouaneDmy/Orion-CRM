# syntax=docker/dockerfile:1

# Image officielle Node.js, branche 22 LTS, variante Alpine (minimale)
ARG NODE_IMAGE=node:22.23-alpine

# ---------- Étape 1, compilation ----------
FROM ${NODE_IMAGE} AS build
# OpenSSL est requis par les moteurs Prisma sous Alpine
RUN apk add --no-cache openssl
WORKDIR /app

# Dépendances d'abord, pour profiter du cache Docker tant que le lockfile ne change pas
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

# Code source puis compilation TypeScript vers dist/
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# ---------- Étape 2, exécution ----------
FROM ${NODE_IMAGE} AS runtime
RUN apk upgrade --no-cache && apk add --no-cache openssl
ENV NODE_ENV=production
WORKDIR /app

# Dépendances de production uniquement, génération du client Prisma,
# puis suppression de npm, npx et yarn, inutiles à l'exécution
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev \
 && ./node_modules/.bin/prisma generate \
 && npm cache clean --force \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
           /opt/yarn-* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Seul le code compilé est copié depuis l'étape de build
COPY --from=build /app/dist ./dist

# Dossier de la base SQLite, monté en volume, appartenant à l'utilisateur non root
RUN mkdir -p /app/data && chown node:node /app/data
USER node

EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health || exit 1

# Applique les migrations Prisma puis démarre l'API
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && exec node dist/index.js"]
