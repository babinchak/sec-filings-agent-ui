"""Pydantic models for the ``/agent/*`` routes.

Field names are camelCase and mirror the ``AgentApi`` DTOs in
``src/shared/ipc.ts`` EXACTLY. The renderer consumes these JSON shapes verbatim,
so do not rename a field without updating the TypeScript contract.

``LiveFilingMeta`` is reused from ``models`` so the agent's citation anchors are
byte-identical to every other live-EDGAR filing meta the renderer already knows.
"""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional, Union

from pydantic import BaseModel, Field

from .models import LiveFilingMeta

AgentToolName = Literal[
    "resolve_filing",
    "list_tables",
    "describe_table",
    "fetch_table",
    "financials",
    "xbrl_query",
    "search_filing",
    "compute",
]

AgentStopReason = Literal["answered", "max_steps", "error"]


# --- request bodies ---------------------------------------------------------


class AgentAskRequest(BaseModel):
    question: str
    ticker: Optional[str] = None
    fiscalYear: Optional[int] = None
    form: Optional[str] = None
    maxRounds: Optional[int] = None
    model: Optional[str] = None


# --- trace steps ------------------------------------------------------------


class AgentUsage(BaseModel):
    inputTokens: int
    outputTokens: int


class AgentMessageStep(BaseModel):
    kind: Literal["message"] = "message"
    text: str


class AgentToolStep(BaseModel):
    kind: Literal["tool"] = "tool"
    callId: str
    tool: AgentToolName
    args: Dict[str, Any] = Field(default_factory=dict)
    ok: bool
    durationMs: int
    summary: str
    result: Optional[Any] = None
    error: Optional[str] = None


# Discriminated union on ``kind`` (mirrors AgentStep in the TS contract).
AgentStep = Union[AgentMessageStep, AgentToolStep]


# --- run result -------------------------------------------------------------


class AgentRunResult(BaseModel):
    question: str
    model: str
    answer: str
    steps: List[AgentStep]
    filings: List[LiveFilingMeta]
    stopReason: AgentStopReason
    rounds: int
    maxRounds: int
    usage: AgentUsage
    elapsedMs: int
    error: Optional[str] = None


# --- status -----------------------------------------------------------------


class AgentToolInfo(BaseModel):
    name: AgentToolName
    summary: str
    needsRetrieval: bool


class AgentEnvStatus(BaseModel):
    anthropicKeySet: bool
    voyageKeySet: bool
    model: str
    maxRounds: int
    tools: List[AgentToolInfo]
