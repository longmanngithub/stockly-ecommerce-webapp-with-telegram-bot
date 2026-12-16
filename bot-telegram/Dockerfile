FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc

FROM node:22-alpine AS dev
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
EXPOSE 8090
CMD ["sh", "-c", "h=$(sha256sum package-lock.json 2>/dev/null | cut -d' ' -f1); if [ ! -d node_modules/tsx ] || [ \"$(cat node_modules/.pkg_hash 2>/dev/null)\" != \"$h\" ]; then (npm ci || npm install) && echo \"$h\" > node_modules/.pkg_hash; fi; exec npx tsx watch src/index.ts"]

FROM node:22-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/dist ./dist
EXPOSE 8090
CMD ["node", "dist/index.js"]
