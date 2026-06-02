"""One ``POST /retrieval/<method>`` route per RetrievalApi method.

Each route accepts the args object as a pydantic request body and returns the
matching DTO model. Service-layer ``RetrievalError``s become ``HTTPException``s
with the human-readable message the renderer surfaces (mirrors routes_edgar.py).
The GET-style methods (``status`` / ``listIndexes``) are POST with an empty body.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from . import retrieval_models as rm
from .retrieval import service as svc

router = APIRouter(prefix="/retrieval", tags=["retrieval"])


def _guard(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except svc.RetrievalError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - last-resort clean error
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/status", response_model=rm.RetrievalEnvStatus)
def status() -> rm.RetrievalEnvStatus:
    return _guard(svc.status)


@router.post("/listIndexes", response_model=list[rm.RetrievalIndexInfo])
def list_indexes() -> list[rm.RetrievalIndexInfo]:
    return _guard(svc.list_indexes)


@router.post("/buildIndex", response_model=rm.RetrievalBuildResult)
def build_index(req: rm.BuildIndexRequest) -> rm.RetrievalBuildResult:
    return _guard(svc.build_index, req.ticker, req.fiscalYear, req.form, req.rebuild)


@router.post("/deleteIndex", response_model=rm.DeleteResult)
def delete_index(req: rm.RetrievalRef) -> rm.DeleteResult:
    return _guard(svc.delete_index, req.ticker, req.fiscalYear, req.form)


@router.post("/search", response_model=rm.RetrievalSearchResult)
def search(req: rm.SearchRequest) -> rm.RetrievalSearchResult:
    return _guard(
        svc.search,
        req.ticker,
        req.fiscalYear,
        req.form,
        req.query,
        req.topK,
        req.candidateK,
        req.rrfK,
        req.denseWeight,
        req.lexicalWeight,
        req.queryMode,
        req.rerank,
        req.rerankModel,
    )


@router.post("/transformQuery", response_model=rm.RetrievalTransform)
def transform_query(req: rm.TransformQueryRequest) -> rm.RetrievalTransform:
    return _guard(svc.transform_query, req.query, req.mode)


@router.post("/judge", response_model=rm.RetrievalJudgment)
def judge(req: rm.JudgeRequest) -> rm.RetrievalJudgment:
    return _guard(
        svc.judge, req.query, req.mode, req.rewritten, req.hydeDoc, req.hits, req.model
    )


@router.post("/chunks", response_model=rm.ChunksResult)
def chunks(req: rm.ChunksRequest) -> rm.ChunksResult:
    return _guard(
        svc.chunks, req.ticker, req.fiscalYear, req.form, req.item, req.limit, req.offset
    )


@router.post("/embedQuery", response_model=rm.RetrievalQueryEmbedding)
def embed_query(req: rm.EmbedQueryRequest) -> rm.RetrievalQueryEmbedding:
    return _guard(svc.embed_query, req.query)
