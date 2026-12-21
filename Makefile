COMPOSE = docker compose
MONITORING_CONTAINER = --profile monitoring
ENV_FILE = .env

NGINX_CERT = srcs/monitoring/nginx/certificate/nginx.crt
GRAFANA_CERT = srcs/monitoring/grafana/certs/grafana.crt
PROM_CERT = srcs/monitoring/prometheus/certs/prometheus.crt

all: up

certs:
	@if [ ! -f $(NGINX_CERT) ] || [ ! -f $(GRAFANA_CERT) ] || [ ! -f $(PROM_CERT) ]; then \
		bash scripts/generate-certs.sh; \
	fi

up: $(ENV_FILE) certs
	$(COMPOSE) up -d

down:
	$(COMPOSE) down --remove-orphans

re: clean
	$(COMPOSE) up -d --build

build: $(ENV_FILE) certs
	$(COMPOSE) build

logs:
	$(COMPOSE) logs -f

clean:
	$(COMPOSE) down --remove-orphans --rmi local

fclean:
	$(COMPOSE) down --remove-orphans -v --rmi local

# -- La Partie Monitoring pour que je puisse la lancer seulement de mon cote

mon: mon-up

mon-up: $(ENV_FILE) certs
	$(COMPOSE) $(MONITORING_CONTAINER) up -d --build

mon-down:
	$(COMPOSE) $(MONITORING_CONTAINER) down --remove-orphans

mon-re: mon-down mon-clean
	$(MAKE) mon-up

mon-logs:
	$(COMPOSE) $(MONITORING_CONTAINER) logs -f

mon-clean:
	$(COMPOSE) $(MONITORING_CONTAINER) down --remove-orphans -v --rmi local

$(ENV_FILE):
	@echo "Erreur : fichier .env manquant. Copie .env.example vers .env."
	@exit 1
.PHONY: all up down re build logs clean fclean mon mon-up mon-down mon-re mon-logs mon-clean certs