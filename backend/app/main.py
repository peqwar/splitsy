from contextlib import asynccontextmanager

from fastapi import FastAPI
from sqlalchemy.ext.asyncio import async_sessionmaker

from .db import create_engine
from .routers import auth, categories, expenses


def create_app(database_url: str | None = None, **engine_options) -> FastAPI:
    """Connects to DATABASE_URL unless a URL is given. The schema comes from Alembic."""
    engine = create_engine(database_url, **engine_options)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        yield
        await engine.dispose()

    app = FastAPI(title="Splitsy API", version="0.1.0", lifespan=lifespan)
    app.state.engine = engine
    app.state.sessions = async_sessionmaker(engine, expire_on_commit=False)
    for module in (auth, expenses, categories):
        app.include_router(module.router)
    return app


app = create_app()
