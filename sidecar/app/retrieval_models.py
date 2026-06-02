"""Pydantic models for the ``/retrieval/*`` routes.

Field names are camelCase and mirror the ``RetrievalApi`` DTOs in
``src/shared/ipc.ts`` EXACTLY. The renderer consumes these JSON shapes verbatim,
so do not rename a field without updating the TypeScript contract.
"""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel


# --- request bodies ---------------------------------------------------------


class RetrievalRef(BaseModel):
    ticker: str
    fiscalYear: int
    form: Optional[str] = None


class BuildIndexRequest(RetrievalRef):
    rebuild: Optional[bool] = None


class SearchRequest(RetrievalRef):
    query: str
    topK: Optional[int] = None
    candidateK: Optional[int] = None
    rrfK: Optional[int] = None
    denseWeight: Optional[float] = None
    lexicalWeight: Optional[float] = None


class ChunksRequest(RetrievalRef):
    item: Optional[str] = None
    limit: Optional[int] = None
    offset: Optional[int] = None


class EmbedQueryRequest(BaseModel):
    query: str


# --- response models --------------------------------------------------------


class RetrievalChunk(BaseModel):
    chunkId: str
    item: str
    sectionPath: List[str]
    text: str
    tokenCount: int
    charStart: int
    charEnd: int
    containsTable: bool


class RetrievalIndexInfo(BaseModel):
    ticker: str
    fiscalYear: int
    form: str
    accessionNo: Optional[str] = None
    company: Optional[str] = None
    chunkCount: int
    tableChunkCount: int
    embedModel: str
    embedDim: int
    builtAt: Optional[str] = None
    sizeBytes: Optional[int] = None


class RetrievalBuildResult(BaseModel):
    index: RetrievalIndexInfo
    rebuilt: bool
    ingestMs: int
    chunkMs: int
    embedMs: int


class RetrievalQueryEmbedding(BaseModel):
    dim: int
    norm: float
    preview: List[float]


class RetrievalHit(BaseModel):
    rank: int
    fusedScore: float
    denseRank: Optional[int] = None
    denseScore: Optional[float] = None
    lexicalRank: Optional[int] = None
    lexicalScore: Optional[float] = None
    chunk: RetrievalChunk


class RetrievalSearchResult(BaseModel):
    query: str
    topK: int
    candidateK: int
    rrfK: int
    denseWeight: float
    lexicalWeight: float
    denseCandidates: int
    lexicalCandidates: int
    queryEmbedding: RetrievalQueryEmbedding
    hits: List[RetrievalHit]


class RetrievalEnvStatus(BaseModel):
    voyageKeySet: bool
    embedModel: str
    embedDim: int
    indexDir: str
    indexes: List[RetrievalIndexInfo]


class ChunksResult(BaseModel):
    total: int
    chunks: List[RetrievalChunk]


class DeleteResult(BaseModel):
    deleted: bool
