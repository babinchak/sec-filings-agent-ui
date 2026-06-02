"""The ``POST /compute/*`` routes for the deterministic table-math evaluator.

``evaluate`` already reports user-input errors in-band (``ComputeResult.error``),
so the routes only need a last-resort guard for unexpected failures, mirroring
``routes_edgar``.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from . import compute_service as svc
from . import compute_models as models

router = APIRouter(prefix="/compute", tags=["compute"])


@router.post("/evaluate", response_model=models.ComputeResult)
def evaluate(req: models.ComputeEvaluateRequest) -> models.ComputeResult:
    try:
        return svc.evaluate(req.expression, req.bindings)
    except Exception as exc:  # noqa: BLE001 - last-resort clean error
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/functions", response_model=list[models.ComputeFunctionDoc])
def functions() -> list[models.ComputeFunctionDoc]:
    try:
        return svc.functions()
    except Exception as exc:  # noqa: BLE001 - last-resort clean error
        raise HTTPException(status_code=400, detail=str(exc)) from exc
