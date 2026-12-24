# Copyright (c) 2026 Christopher Brown. All rights reserved.
# Proprietary and confidential. Unauthorized copying, reproduction,
# modification, distribution, public display, or commercial use of this
# software, in whole or in part, is strictly prohibited without the
# express prior written permission of Christopher Brown.

# Node 24 LTS (node:24-alpine) ships built-in node:sqlite without needing
# --experimental-sqlite (unlike early Node 22 releases) and matches local v24 verification.
FROM node:24-alpine

WORKDIR /app

COPY package.json server.js ./

RUN mkdir -p /data && chown -R node:node /app /data

USER node

VOLUME ["/data"]

ENV NODE_ENV=production \
    DATA_DIR=/data \
    PORT=8080 \
    HOST=0.0.0.0 \
    NODE_OPTIONS=--no-warnings

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "server.js"]
