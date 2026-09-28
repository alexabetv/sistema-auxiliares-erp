# Usamos la imagen oficial de Node.js con Alpine
FROM node:20-alpine

# Configurar el directorio de trabajo dentro del contenedor
WORKDIR /app

# Habilitar PNPM usando Corepack
RUN corepack enable && corepack prepare pnpm@10.12.2 --activate

# Copiar archivos esenciales
COPY package.json pnpm-lock.yaml ./

# Instalar dependencias usando lockfile
RUN pnpm install --frozen-lockfile

# Copiar el resto de la aplicación
COPY . .

# Exponer el puerto de Next.js
EXPOSE 3000

# Comando para iniciar en modo desarrollo
CMD ["pnpm", "run", "dev", "--", "-H", "0.0.0.0", "-p", "3000"]
