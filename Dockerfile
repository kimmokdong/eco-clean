# 1단계: 화면과 서버를 빌드한다
FROM node:24-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm run server:build

# 2단계: 실행에 필요한 것만 담는다
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY --from=build /src/dist ./dist
COPY --from=build /src/dist-server/main.js ./dist-server/main.js
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production PORT=5190 LAKE_DATA=/data
USER node
EXPOSE 5190
CMD ["node", "dist-server/main.js"]
