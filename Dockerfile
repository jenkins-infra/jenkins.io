# syntax=docker/dockerfile:1
FROM node:24.23.0 AS builder
ENV USE_LOCAL_NODE=true
WORKDIR /usr/src/jenkinsio
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --include=dev --include=optional
COPY Makefile ./
COPY scripts scripts
RUN mkdir -p build && touch build/node && make fetch
COPY content content
COPY antora antora
COPY website website
RUN --mount=from=lts-snapshots,target=/run/lts-snapshots \
    make -j2 site-stage STAGING_INDEXABLE=1 LTS_SNAPSHOTS=/run/lts-snapshots \
    && node scripts/check-site-output.mjs build/staging/site 1 \
    && rm build/staging/site/.jenkins-site-output.json

FROM nginx:1.31
COPY --from=builder /usr/src/jenkinsio/build/staging/site/ /usr/share/nginx/html/
COPY --from=builder /usr/src/jenkinsio/build/staging/nginx/ /etc/nginx/jenkins-lts/
COPY docker/default.conf /etc/nginx/conf.d/default.conf
