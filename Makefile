.PHONY: help install dev backend web mock test test-backend test-web lint
.DEFAULT_GOAL := help

help:
	@echo make install - install backend and frontend dependencies
	@echo make dev     - run the API and the app together, open http://localhost:5173
	@echo make backend - run only the API on http://localhost:8000
	@echo make web     - run only the app, pointed at the API
	@echo make mock    - run the app with the in-browser mock, no API needed
	@echo make test    - run all tests and the typecheck
	@echo make lint    - lint and format check for the backend

install:
	cd backend && uv sync
	cd web && npm install

# Both servers in one terminal; Ctrl+C stops them.
dev:
	$(MAKE) -j2 backend web

backend:
	cd backend && uv run python -m uvicorn app.main:app --reload

web:
	cd web && npm run dev:http

mock:
	cd web && npm run dev

test: test-backend test-web

# "python -m pytest": Windows Application Control blocks the pytest launcher.
test-backend:
	cd backend && uv run python -m pytest

test-web:
	cd web && npm run typecheck && npm test

lint:
	cd backend && uv run ruff check . && uv run ruff format --check .
