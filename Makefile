# HelpDesk Cloud - common tasks. Run `make` or `make help` for the list.
# Values come from .env (created from .env.example by `make env`); override on the command line if needed.

COMPOSE       ?= docker compose
TEST_COMPOSE  ?= docker compose -f docker-compose.test.yml --env-file .env.test
MON_COMPOSE   ?= docker compose -f docker-compose.monitoring.yml -f docker-compose.monitoring.local.yml
API_REPLICAS  ?= 2
# Read a value from .env ignoring inline comments ("KEY=value   # note") and surrounding spaces.
env_value = $(shell sed -n 's/^$1=\([^#[:space:]]*\).*/\1/p' .env 2>/dev/null)
REGISTRY      ?= $(or $(call env_value,REGISTRY),helpdesk)
IMAGE_TAG     ?= $(or $(call env_value,IMAGE_TAG),dev)
WEB_PORT      ?= $(or $(call env_value,WEB_HOST_PORT),80)
K6_IMAGE      ?= grafana/k6:1.3.0

.DEFAULT_GOAL := help
.PHONY: help env up down logs migrate seed test build build-amd64 push monitoring-up monitoring-down smoke load chaos

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*## ' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-16s %s\n", $$1, $$2}'

env: ## Create .env and .env.test with generated secrets (existing files are kept)
	@sh scripts/init-env.sh
	@chmod 600 .env .env.test 2>/dev/null || true

up: env ## Build and start the whole system (web on localhost, port WEB_HOST_PORT)
	$(COMPOSE) up -d --build --scale api=$(API_REPLICAS)
	@$(COMPOSE) ps
	@echo "Open http://localhost:$(WEB_PORT)  (demo users: see README, passwords are in .env)"

down: ## Stop and remove the containers (volumes are kept)
	$(COMPOSE) down

logs: ## Follow the logs of every service
	$(COMPOSE) logs -f --tail=100

migrate: env ## Apply database migrations once (also runs automatically on `make up`)
	$(COMPOSE) run --rm migrate

seed: env ## Create the demo users and tickets (idempotent)
	$(COMPOSE) --profile tools run --rm seed

test: env ## Run every test inside containers: backend lint/types/unit/e2e and frontend lint/types/tests/build
	$(TEST_COMPOSE) build frontend-test
	$(TEST_COMPOSE) run --rm backend-test
	$(TEST_COMPOSE) down -v --remove-orphans

build: ## Build the images for the local platform
	$(COMPOSE) build

build-amd64: ## Build linux/amd64 images for Azure (loaded into the local Docker)
	docker buildx build --platform linux/amd64 -t $(REGISTRY)/helpdesk-api:$(IMAGE_TAG) --load backend
	docker buildx build --platform linux/amd64 -t $(REGISTRY)/helpdesk-web:$(IMAGE_TAG) --load frontend

push: env ## Build linux/amd64 images and push them to REGISTRY (log in first)
	docker buildx build --platform linux/amd64 -t $(REGISTRY)/helpdesk-api:$(IMAGE_TAG) --push backend
	docker buildx build --platform linux/amd64 -t $(REGISTRY)/helpdesk-web:$(IMAGE_TAG) --push frontend

monitoring-up: ## Start Prometheus, Grafana, node-exporter and cAdvisor (requires `make up` first)
	$(MON_COMPOSE) up -d

monitoring-down: ## Stop the monitoring stack
	$(MON_COMPOSE) down

smoke: ## Smoke test against the running system
	sh scripts/smoke_test.sh http://localhost:$(WEB_PORT)

load: ## Load test with k6 inside the frontend network (needs `make up`)
	docker run --rm -i --network helpdesk_frontend --env-file .env \
		-e BASE_URL=http://web:8080 \
		-e LOAD_ADMIN_EMAIL=admin@helpdesk.local \
		-e LOAD_ADMIN_PASSWORD="$(call env_value,SEED_ADMIN_PASSWORD)" \
		$(K6_IMAGE) run - < loadtest/k6-script.js

chaos: ## Failure demo: docker kill of an API replica while traffic continues (MODE=crash for /chaos/crash)
	sh scripts/chaos_demo.sh http://localhost:$(WEB_PORT)
