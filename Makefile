COMPOSE = docker compose
MONITORING_CONTAINER = --profile monitoring
DB_NAME = database-sql

.PHONY: all up down re build logs clean mon mon-up mon-down mon-re mon-logs mon-clean

all: certs up

certs:
	@./scripts/generate-certs.sh

up:
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down --remove-orphans

re: down clean
	$(MAKE) up

build:
	$(COMPOSE) build

logs:
	$(COMPOSE) logs -f

clean:
	$(COMPOSE) down --remove-orphans --rmi local

fclean:
	$(COMPOSE) down --remove-orphans -v --rmi local

# -- La Partie Monitoring pour que je puisse la lancer seulement de mon cote

mon : mon-up

mon-up: certs
	$(COMPOSE) $(MONITORING_CONTAINER) up -d --build

mon-down:
	$(COMPOSE) $(MONITORING_CONTAINER) down --remove-orphans

mon-re: mon-down mon-clean
	$(MAKE) mon -up

mon-logs:
	$(COMPOSE) $(MONITORING_CONTAINER) logs -f

mon-clean:
	$(COMPOSE) $(MONITORING_CONTAINER) down --rmi --remove-orphans -v --rmi local

# --- pour supprimer les volumes sauf la DB

clean-keep-db: clean mon-clean
	@for vol in $$(docker volume ls -q | grep -v "^$(DB_VOLUME)$$"); do \
		docker volume rm "$$vol" 2>/dev/null || true; \
	done