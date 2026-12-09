"""Production entry point: one server for the built frontend and the API.

    uvicorn --factory app.site:create_site

The app is served at / and the API under /api, which is where the frontend calls it.
In development, Vite does this job instead (see web/vite.config.ts).
"""

import os
from contextlib import asynccontextmanager
from pathlib import PurePosixPath

from fastapi import FastAPI
from starlette.exceptions import HTTPException
from starlette.staticfiles import StaticFiles

from .main import create_app


class FrontendFiles(StaticFiles):
    """Static files, falling back to index.html so that page addresses can be reloaded."""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except HTTPException as error:
            # A missing file (it has an extension) stays a 404; anything else is a page.
            if error.status_code != 404 or PurePosixPath(path).suffix:
                raise
            path = "index.html"
            response = await super().get_response(path, scope)
        # Built assets have a hash in their name; everything else must be rechecked.
        hashed = PurePosixPath(path.replace("\\", "/")).parts[:1] == ("assets",)
        response.headers["Cache-Control"] = (
            "public, max-age=31536000, immutable" if hashed else "no-cache"
        )
        return response


def create_site(
    static_dir: str | None = None, database_url: str | None = None, **engine_options
) -> FastAPI:
    static_dir = static_dir or os.environ["STATIC_DIR"]
    api = create_app(database_url, **engine_options)

    @asynccontextmanager
    async def lifespan(_site: FastAPI):
        # Mounted apps don't get startup and shutdown events by themselves.
        async with api.router.lifespan_context(api):
            yield

    site = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    site.mount("/api", api)
    site.mount("/", FrontendFiles(directory=static_dir, html=True))
    return site
