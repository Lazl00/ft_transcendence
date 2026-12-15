FROM node:22-alpine AS builder
WORKDIR /app
COPY front-end/package*.json ./
RUN npm install
COPY front-end/ .
RUN npm run build

FROM debian:bookworm
WORKDIR /app
RUN apt-get update && apt-get install -y nginx && rm -rf /var/lib/apt/lists/*
RUN rm -rf /etc/nginx/conf.d/default.conf /etc/nginx/sites-enabled/default
RUN mkdir -p /etc/nginx/ssl

COPY monitoring/nginx/certificate/nginx.crt /etc/nginx/ssl/nginx.crt
COPY monitoring/nginx/certificate/nginx.key /etc/nginx/ssl/nginx.key
COPY --from=builder /app/dist /usr/share/nginx/html
COPY monitoring/nginx/conf/errors/ /usr/share/nginx/html/errors/
COPY monitoring/nginx/conf/default.conf /etc/nginx/conf.d/

EXPOSE 443
CMD ["nginx", "-g", "daemon off;"]