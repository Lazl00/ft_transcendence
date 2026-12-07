all: up

up:
	docker compose up -d --build

down:
	docker compose down --remove-orphans

re: down clean
	$(MAKE) up

build:
	docker compose build

logs:
	docker compose logs -f

clean:
	docker compose down --remove-orphans -v --rmi local