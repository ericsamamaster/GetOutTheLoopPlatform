FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build && mkdir -p outbox && chown node:node outbox
ENV HOST=0.0.0.0 NODE_ENV=production
USER node
CMD ["npm","start"]
