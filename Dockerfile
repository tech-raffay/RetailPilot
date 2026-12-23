FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173 RETAILPILOT_DATA_DIR=/data
RUN mkdir /data && chown node:node /data
COPY package.json ./
COPY public/ public/
COPY src/ src/
COPY drizzle/ drizzle/
COPY scripts/ scripts/
USER node
EXPOSE 4173
HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4173/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node", "scripts/dev.mjs"]
