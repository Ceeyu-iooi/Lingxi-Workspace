FROM node:24-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY server/package*.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY server/*.mjs ./
COPY server/LICENSE server/THIRD_PARTY_NOTICES.md server/THIRD_PARTY_LICENSES.txt ./
COPY ui ./ui
USER node
EXPOSE 8787
CMD ["node","main.mjs"]
