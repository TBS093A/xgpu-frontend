# Build stage: Gatsby static site
FROM node:20-bookworm-slim AS build

WORKDIR /app

ENV GATSBY_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

RUN npm run build

# Runtime stage: unprivileged nginx (uid 101) serving the static files on 8080
FROM nginxinc/nginx-unprivileged:1.31-alpine

# Pick up Alpine security fixes newer than the base image (Trivy image gate)
USER root
RUN apk upgrade --no-cache

# /api/ is proxied to the backend; the image's entrypoint renders the template into
# /etc/nginx/conf.d at start (the chart mounts an emptyDir there, the root fs is read-only).
# Only XGPU_* variables are substituted, so $uri & co. stay nginx variables.
ENV XGPU_BACKEND_UPSTREAM=http://backend:9090 \
    NGINX_ENVSUBST_FILTER=XGPU_
RUN rm -f /etc/nginx/conf.d/default.conf
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --chmod=755 nginx/16-xgpu-upstream.envsh /docker-entrypoint.d/16-xgpu-upstream.envsh
COPY --from=build /app/public /usr/share/nginx/html

USER nginx

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]
