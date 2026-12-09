COMPOSE = docker compose
MONITORING_CONTAINER = --profile monitoring	

.PHONY: all up down re build logs clean mon mon-up mon-down mon-re mon-logs mon-clean

all: up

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
	$(COMPOSE) down --remove-orphans -v --rmi local

# -- La Partie Monitoring pour que je puisse la lancer seulement de mon cote

mon : mon-up

mon-up:
	$(COMPOSE) $(MONITORING_CONTAINER) up -d --build

mon-down:
	$(COMPOSE) $(MONITORING_CONTAINER) down --remove-orphans

mon-re: mon-down mon-clean
	$(MAKE) mon -up

mon-logs:
	$(COMPOSE) $(MONITORING_CONTAINER) logs -f

mon-clean:
	$(COMPOSE) $(MONITORING_CONTAINER) down --rmi --remove-orphans -v --rmi local