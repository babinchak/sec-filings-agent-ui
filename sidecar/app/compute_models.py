"""Pydantic models for the ``/compute/*`` routes.

Field names are camelCase and mirror the ``ComputeApi`` DTOs in
``src/shared/ipc.ts`` EXACTLY. The renderer consumes these JSON shapes verbatim,
so do not rename a field without updating the TypeScript contract.
"""

from __future__ import annotations

from typing import Dict, List, Optional

from pydantic import BaseModel, Field


# --- request bodies ---------------------------------------------------------


class ComputeEvaluateRequest(BaseModel):
    expression: str
    bindings: Dict[str, float] = Field(default_factory=dict)


# --- response models --------------------------------------------------------


class ComputeBinding(BaseModel):
    name: str
    value: float


class ComputeStep(BaseModel):
    expression: str
    value: float


class ComputeResult(BaseModel):
    expression: str
    bindings: List[ComputeBinding]
    result: Optional[float] = None
    formatted: str
    steps: List[ComputeStep]
    error: Optional[str] = None


class ComputeFunctionDoc(BaseModel):
    name: str
    signature: str
    description: str
