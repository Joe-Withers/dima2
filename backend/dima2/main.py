from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException

from . import db
from .origin import SameOriginOnly
from .routes import comments, dictation, fs, projects, sessions, views, worktrees


@asynccontextmanager
async def lifespan(_: FastAPI):
    db.init()
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(SameOriginOnly)
for module in (projects, worktrees, sessions, comments, views, fs, dictation):
    app.include_router(module.router, prefix="/api")

class SPAFiles(StaticFiles):
    """Serve the built frontend; unknown paths get index.html so client-side routes survive a reload."""

    async def get_response(self, path, scope):
        try:
            response = await super().get_response(path, scope)
        except HTTPException as e:
            if e.status_code != 404:
                raise
            response = await super().get_response("index.html", scope)
        # Built assets have content hashes in their names, so they can be kept forever. Everything else (index.html
        # above all) must be revalidated, or after an upgrade the browser keeps loading the old app's scripts.
        if path.startswith("assets/"):
            response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            response.headers["Cache-Control"] = "no-cache"
            # A previewed HTML file must not send its frame to another site, which would escape the file's own restrictions.
            response.headers["Content-Security-Policy"] = "frame-src 'self'"
        return response


# An installed wheel carries the frontend in dima2/static; a source checkout serves frontend/dist.
PACKAGE_DIR = Path(__file__).resolve().parent
DIST = next((d for d in (PACKAGE_DIR / "static", PACKAGE_DIR.parents[1] / "frontend" / "dist") if d.is_dir()), None)
if DIST:
    app.mount("/", SPAFiles(directory=DIST, html=True))
