# =============================================================================
# Dockerfile de PRODUCCION (lo usa Railway automaticamente)
#
# Antes este Dockerfile levantaba "next dev" y nunca compilaba la app, por lo
# que el comando de inicio "next start" de Railway fallaba. Ahora:
#   1. instala dependencias      3. compila Next.js (next build)
#   2. genera el cliente Prisma  4. al arrancar: migraciones + seed + next start
# =============================================================================
FROM node:20-alpine

# openssl: requerido por los binarios del CLI de Prisma en Alpine
RUN apk add --no-cache openssl libc6-compat \
 && corepack enable && corepack prepare pnpm@10.12.2 --activate

WORKDIR /app

COPY package.json pnpm-lock.yaml* ./
# --no-frozen-lockfile: package.json agrego dependencias de Prisma 7
# (@prisma/adapter-pg, pg, dotenv). Si regeneras el lockfile con
# "pnpm install" en tu computador puedes volver a --frozen-lockfile.
RUN pnpm install --no-frozen-lockfile

COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm prisma generate && pnpm exec next build

ENV NODE_ENV=production
EXPOSE 3000

# Railway define la variable PORT; en local se usa 3000.
CMD ["sh", "-c", "pnpm prisma migrate deploy && pnpm prisma db seed && pnpm exec next start -H 0.0.0.0 -p ${PORT:-3000}"]
