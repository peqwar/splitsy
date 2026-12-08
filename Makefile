.PHONY: help install dev backend web mock db-setup db-up db-down docker-up test test-backend test-postgres test-web lint
.DEFAULT_GOAL := help

help:
	@echo make install - install backend and frontend dependencies
	@echo make dev     - run the API and the app together, open http://localhost:5173
	@echo make backend - run only the API on http://localhost:8000
	@echo make web     - run only the app, pointed at the API
	@echo make mock    - run the app with the in-browser mock, no API needed
	@echo make db-setup - create or update the tables in DATABASE_URL and add demo data
	@echo make db-up   - start a local PostgreSQL in Docker, make db-down stops it
	@echo make docker-up - build and run the production image on http://localhost:8080
	@echo make test    - run all tests and the typecheck
	@echo make lint    - lint and format check for the backend

install:
	cd backend && uv sync
	cd web && npm install

# The server uses DATABASE_URL; without it, the SQLite file backend/splitsy.db.
db-setup:
	cd backend && uv run python -m alembic upgrade head
	cd backend && uv run python -m app.seed

db-up:
	docker compose up -d --wait postgres

db-down:
	docker compose down

# The production image with PostgreSQL and demo data. make db-down stops it.
docker-up:
	docker compose up -d --build --wait
	docker compose exec -T -e SPLITSY_SEED_PASSWORD=splitsy-dev app python -m app.seed

# Both servers in one terminal; Ctrl+C stops them.
dev: db-setup
	$(MAKE) -j2 backend web

backend: db-setup
	cd backend && uv run python -m uvicorn app.main:app --reload

web:
	cd web && npm run dev:http

mock:
	cd web && npm run dev

test: test-backend test-web

# "python -m pytest": Windows Application Control blocks the pytest launcher.
test-backend:
	cd backend && uv run python -m pytest

# Needs make db-up. The tests drop and recreate every table, so they get their own database.
test-postgres: export TEST_DATABASE_URL = postgresql://splitsy:splitsy@127.0.0.1:5432/splitsy_test
test-postgres:
	-docker compose exec -T postgres createdb -U splitsy splitsy_test
	cd backend && uv run python -m pytest

test-web:
	cd web && npm run typecheck && npm test

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
