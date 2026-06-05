"""One ``POST /edgar/<method>`` route per EdgarLiveApi method.

Each route accepts the args object as a pydantic request body and returns the
matching DTO model. Service-layer ``EdgarError``s become ``HTTPException``s with
the human-readable message the renderer surfaces.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from . import edgar_service as svc
from . import models

router = APIRouter(prefix="/edgar", tags=["edgar"])


def _guard(fn, *args, **kwargs):
    try:
        return fn(*args, **kwargs)
    except svc.EdgarError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc
    except HTTPException:
        raise
    except Exception as exc:  # noqa: BLE001 - last-resort clean error
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/listFilings", response_model=list[models.LiveFilingCandidate])
def list_filings(req: models.ListFilingsRequest) -> list[models.LiveFilingCandidate]:
    return _guard(svc.list_filings, req.ticker, req.fiscalYear, req.form, req.years)


@router.post("/resolveFiling", response_model=models.LiveFilingMeta)
def resolve_filing(req: models.FilingRef) -> models.LiveFilingMeta:
    return _guard(svc.resolve_filing, req.ticker, req.fiscalYear, req.form)


@router.post("/metadata", response_model=models.LiveFilingMeta)
def metadata(req: models.FilingRef) -> models.LiveFilingMeta:
    return _guard(svc.metadata, req.ticker, req.fiscalYear, req.form)


@router.post("/renderSummary", response_model=models.LiveRenderSummary)
def render_summary(req: models.FilingRef) -> models.LiveRenderSummary:
    return _guard(svc.render_summary, req.ticker, req.fiscalYear, req.form)


@router.post("/sections", response_model=models.LiveSections)
def sections(req: models.FilingRef) -> models.LiveSections:
    return _guard(svc.sections, req.ticker, req.fiscalYear, req.form)


@router.post("/items", response_model=models.LiveItems)
def items(req: models.FilingRef) -> models.LiveItems:
    return _guard(svc.items, req.ticker, req.fiscalYear, req.form)


@router.post("/item", response_model=models.LiveItem)
def item(req: models.ItemRequest) -> models.LiveItem:
    return _guard(svc.item, req.ticker, req.fiscalYear, req.form, req.label)


@router.post("/structure", response_model=models.LiveStructure)
def structure(req: models.FilingRef) -> models.LiveStructure:
    return _guard(svc.structure, req.ticker, req.fiscalYear, req.form)


@router.post("/grep", response_model=models.LiveGrep)
def grep(req: models.GrepRequest) -> models.LiveGrep:
    return _guard(svc.grep, req.ticker, req.fiscalYear, req.form, req.query)


@router.post("/financials", response_model=models.LiveFinancialStatement)
def financials(req: models.FinancialsRequest) -> models.LiveFinancialStatement:
    return _guard(svc.financials, req.ticker, req.fiscalYear, req.form, req.statement)


@router.post("/lineItemMargin", response_model=models.LiveMargin)
def line_item_margin(req: models.FilingRef) -> models.LiveMargin:
    return _guard(svc.line_item_margin, req.ticker, req.fiscalYear, req.form)


@router.post("/totals", response_model=models.LiveTotals)
def totals(req: models.FilingRef) -> models.LiveTotals:
    return _guard(svc.totals, req.ticker, req.fiscalYear, req.form)


@router.post("/xbrlQuery", response_model=models.LiveXbrlQuery)
def xbrl_query(req: models.XbrlQueryRequest) -> models.LiveXbrlQuery:
    return _guard(
        svc.xbrl_query,
        req.ticker,
        req.fiscalYear,
        req.form,
        req.concept,
        req.label,
        req.exact,
        req.dimension,
        req.periodEnd,
    )


@router.post("/chunkStats", response_model=models.LiveChunkStats)
def chunk_stats(req: models.FilingRef) -> models.LiveChunkStats:
    return _guard(svc.chunk_stats, req.ticker, req.fiscalYear, req.form)


@router.post("/tableMarkdown", response_model=models.LiveTableMarkdown)
def table_markdown(req: models.FilingRef) -> models.LiveTableMarkdown:
    return _guard(svc.table_markdown, req.ticker, req.fiscalYear, req.form)


@router.post("/listTables", response_model=models.LiveTableCatalog)
def list_tables(req: models.FilingRef) -> models.LiveTableCatalog:
    return _guard(svc.list_tables, req.ticker, req.fiscalYear, req.form)


@router.post("/describeTable", response_model=models.LiveTableSchema)
def describe_table(req: models.DescribeTableRequest) -> models.LiveTableSchema:
    return _guard(
        svc.describe_table,
        req.ticker,
        req.fiscalYear,
        req.form,
        req.tableId,
        req.sampleRows,
    )


@router.post("/fetchTable", response_model=models.LiveTableGrid)
def fetch_table(req: models.FetchTableRequest) -> models.LiveTableGrid:
    return _guard(svc.fetch_table, req.ticker, req.fiscalYear, req.form, req.tableId)


@router.post("/context", response_model=models.LiveContext)
def context(req: models.FilingRef) -> models.LiveContext:
    return _guard(svc.context, req.ticker, req.fiscalYear, req.form)


@router.post("/search", response_model=models.LiveSearch)
def search(req: models.SearchRequest) -> models.LiveSearch:
    return _guard(svc.search, req.query, req.forms, req.limit)
