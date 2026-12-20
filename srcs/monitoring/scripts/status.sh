#!/bin/sh
OUT_FILE="/usr/share/nginx/html/status.json"
TIMESTAMP=$(date -u +"%Y-%m-%dT%H:%M:%SZ")

check_http() {
  name="$1"
  url="$2"
  if curl -k -fsS --max-time 3 "$url" > /dev/null 2>&1; then
    echo "{\"name\":\"$name\",\"status\":\"UP\"}"
  else
    echo "{\"name\":\"$name\",\"status\":\"DOWN\"}"
  fi
}

s_nginx=$(check_http "Nginx" "https://127.0.0.1/stub_status")
s_backend=$(check_http "Back-end" "http://back-end:3000/metrics")
s_grafana=$(check_http "Grafana" "https://grafana:3001/grafana/api/health")
s_prom=$(check_http "Prometheus" "https://prometheus:9090/prometheus/-/healthy")
s_loki=$(check_http "Loki" "http://loki:3100/ready")

cat <<EOF_JSON > "$OUT_FILE"
{
  "updated_at": "$TIMESTAMP",
  "services": [
    $s_nginx,
    $s_backend,
    $s_grafana,
    $s_prom,
    $s_loki
  ]
}
EOF_JSON
