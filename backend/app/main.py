from fastapi import FastAPI

from .routers import auth, categories, expenses
from .seed import create_seeded_store
from .store import MemoryStore


def create_app(store: MemoryStore | None = None) -> FastAPI:
    app = FastAPI(title="Splitsy API", version="0.1.0")
    app.state.store = store or create_seeded_store()
    for module in (auth, expenses, categories):
        app.include_router(module.router)
    return app


app = create_app()
