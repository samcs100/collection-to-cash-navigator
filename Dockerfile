FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY build.mjs ./
COPY fixtures ./fixtures
COPY src ./src
COPY lib ./lib
RUN node build.mjs

FROM node:24-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4173 SOURCE_MODE=fixture STATE_DIR=/state
WORKDIR /app
RUN mkdir /state && chown node:node /state
COPY --from=build /app/dist ./dist
COPY --from=build /app/fixtures ./fixtures
COPY --from=build /app/lib ./lib
COPY --from=build /app/src/domain.mjs ./src/domain.mjs
COPY server.mjs mock-source.mjs ./
USER node
EXPOSE 4173
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/health/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","server.mjs"]
