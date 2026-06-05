"""The ``POST /agent/*`` routes — the e2e finance agent loop.

``status`` reports the environment snapshot (key presence, default model/rounds,
the tool catalog); ``ask`` runs the multi-round Anthropic tool-use loop and
returns the full inspectable transcript. Mirrors ``routes_retrieval`` — a
missing-key ``ValueError`` from the loop becomes an ``HTTPException`` carrying the
human-readable "set ANTHROPIC_API_KEY" message the renderer surfaces.
"""

from __future__ import annotations

import os

from fastapi import APIRouter, HTTPException

from . import agent_models as am
from .agent import loop as agent_loop
from .agent.tools import TOOL_CATALOG
from .retrieval.judge import anthropic_key_set

router = APIRouter(prefix="/agent", tags=["agent"])


def _voyage_key_set() -> bool:
    return bool(os.environ.get("VOYAGE_API_KEY", ""))


@router.post("/status", response_model=am.AgentEnvStatus)
def status() -> am.AgentEnvStatus:
    try:
        return am.AgentEnvStatus(
            anthropicKeySet=anthropic_key_set(),
            voyageKeySet=_voyage_key_set(),
            model=agent_loop.agent_model(),
            maxRounds=agent_loop.DEFAULT_MAX_ROUNDS,
            tools=[am.AgentToolInfo(**t) for t in TOOL_CATALOG],
        )
    except Exception as exc:  # noqa: BLE001 - last-resort clean error
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/ask", response_model=am.AgentRunResult)
def ask(req: am.AgentAskRequest) -> am.AgentRunResult:
    try:
        out = agent_loop.run_agent(
            req.question,
            req.ticker,
            req.fiscalYear,
            req.form,
            req.maxRounds,
            req.model,
        )
    except ValueError as exc:
        # A missing ANTHROPIC_API_KEY (or other clear precondition failure)
        # surfaces as a clean message the renderer shows the user.
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - last-resort clean error
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return am.AgentRunResult.model_validate(out)
