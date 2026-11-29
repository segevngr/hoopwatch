FROM node:20-bookworm-slim

WORKDIR /app

COPY package.json ./
COPY server ./server
COPY web ./web

RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]
