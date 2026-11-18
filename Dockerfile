# Pro Workflow UI: build the app, then serve it with the zero-dependency Node server.
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4319
COPY --from=build /app/dist ./dist
COPY server ./server
EXPOSE 4319
CMD ["node", "--no-warnings", "server/ui-server.mjs"]
