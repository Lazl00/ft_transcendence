#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

NGINX_DIR="$ROOT_DIR/srcs/monitoring/nginx/certificate"
GRAFANA_DIR="$ROOT_DIR/srcs/monitoring/grafana/certs"
PROM_DIR="$ROOT_DIR/srcs/monitoring/prometheus/certs"

mkdir -p "$NGINX_DIR" "$GRAFANA_DIR" "$PROM_DIR"

generate_cert() {
  local name="$1"
  local out_dir="$2"

  if [ -f "$out_dir/${name}.crt" ] && [ -f "$out_dir/${name}.key" ]; then
    echo "Certificat déjà présent pour $name, rien à faire."
    return
  fi
  
  openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
    -keyout "$out_dir/${name}.key" \
    -out "$out_dir/${name}.crt" \
    -subj "/C=FR/ST=France/L=Paris/O=42/CN=${name}" \
    -addext "subjectAltName=DNS:${name},DNS:localhost,IP:127.0.0.1"

  chmod 644 "$out_dir/${name}.key" "$out_dir/${name}.crt"
}

generate_cert "nginx" "$NGINX_DIR"
generate_cert "grafana" "$GRAFANA_DIR"
generate_cert "prometheus" "$PROM_DIR"

echo "Certificats générés pour nginx, grafana et prometheus."