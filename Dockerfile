# One image: the built frontend, served by the FastAPI backend.

FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
# Without this the build would use the in-browser mock instead of the API.
ENV VITE_BACKEND=http VITE_API_URL=/api
RUN npm run build

FROM python:3.12-slim AS deps
WORKDIR /app
RUN pip install --no-cache-dir uv==0.13.13
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --locked --no-dev --no-install-project

FROM python:3.12-slim
WORKDIR /app
RUN useradd --system --no-create-home splitsy
COPY --from=deps /app/.venv ./.venv
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini ./
COPY --from=web /web/dist ./static
ENV PATH=/app/.venv/bin:$PATH STATIC_DIR=/app/static PYTHONUNBUFFERED=1
USER splitsy
EXPOSE 8000
HEALTHCHECK --interval=10s --start-period=20s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/')"]
# Migrations run on every start, so a new version updates its own tables.
CMD ["sh", "-c", ": \"${DATABASE_URL:?Set DATABASE_URL}\" && alembic upgrade head && exec uvicorn --factory app.site:create_site --host 0.0.0.0 --port 8000"]
