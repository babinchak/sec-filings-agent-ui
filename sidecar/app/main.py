"""FastAPI sidecar entrypoint.

Electron main launches this with ``uvicorn app.main:app --port <port>`` and
passes two env vars:

- ``SIDECAR_TOKEN`` — a random hex string. Every ``/edgar/*`` route requires the
  request header ``X-Sidecar-Token`` to equal it (401 otherwise). When the var
  is unset (manual dev run) the check is skipped entirely.
- ``EDGAR_IDENTITY`` — the "Name <email>" string the SEC asks clients to send;
  applied once at startup via ``edgar.set_identity``.

``GET /health`` is token-exempt and is how main detects readiness.
"""

from __future__ import annotations

import hmac
import importlib.metadata
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from . import edgar_service
from .models import Health
from .routes_edgar import router as edgar_router
from .routes_compute import router as compute_router
from .routes_retrieval import router as retrieval_router
from .routes_agent import router as agent_router

# Routes that never require the token.
_TOKEN_EXEMPT_PATHS = {"/health"}


def _edgartools_version() -> str:
    try:
        return importlib.metadata.version("edgartools")
    except importlib.metadata.PackageNotFoundError:
        return "unknown"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    identity = os.environ.get("EDGAR_IDENTITY", "")
    if identity:
        edgar_service.set_edgar_identity(identity)
    yield


app = FastAPI(
    title="SEC Filings Sidecar",
    version="0.1.0",
    lifespan=lifespan,
)


@app.middleware("http")
async def token_guard(request: Request, call_next):
    """Enforce X-Sidecar-Token on all routes except /health.

    Skipped entirely when SIDECAR_TOKEN is unset (manual dev runs).
    """
    expected = os.environ.get("SIDECAR_TOKEN")
    path = request.url.path
    if expected and path not in _TOKEN_EXEMPT_PATHS:
        provided = request.headers.get("X-Sidecar-Token")
        # Constant-time compare of a secret; compare_digest needs a non-None str.
        if provided is None or not hmac.compare_digest(provided, expected):
            return JSONResponse(status_code=401, content={"detail": "Invalid or missing X-Sidecar-Token."})
    return await call_next(request)


@app.get("/health", response_model=Health)
def health() -> Health:
    return Health(
        status="ok",
        edgartoolsVersion=_edgartools_version(),
        edgarIdentity=os.environ.get("EDGAR_IDENTITY", ""),
    )


app.include_router(edgar_router)
app.include_router(compute_router)
app.include_router(retrieval_router)
app.include_router(agent_router)
