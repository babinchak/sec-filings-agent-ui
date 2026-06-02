# SEC Filings Sidecar

A small, local FastAPI server that wraps [edgartools](https://github.com/dgunning/edgartools)
to power the **EDGAR Tools** page of the SEC Filings Agent UI. It turns live SEC
filings into the structured data the renderer needs: metadata, narrative
sections, financial statements, XBRL facts, the table-aware chunker, and live
EDGAR full-text search.

The Electron renderer never talks to this server directly. The flow is:

```
renderer  --IPC-->  Electron main  --loopback HTTP (token-guarded)-->  this sidecar  -->  edgartools  -->  SEC
```

## How Electron launches it

Electron main owns the lifecycle. It:

1. picks a free port,
2. generates a random `SIDECAR_TOKEN` (hex) and reads the user's `EDGAR_IDENTITY`,
3. spawns `uvicorn app.main:app --port <port>` with those two values in the env,
4. polls `GET /health` until it returns `200` (readiness), then
5. proxies each `edgarLive.<method>(args)` IPC call to `POST /edgar/<method>` with
   `args` as the JSON body and the header `X-Sidecar-Token: <SIDECAR_TOKEN>`.

### Environment / transport contract

- **`SIDECAR_TOKEN`** (env) — every `/edgar/*` route requires the request header
  `X-Sidecar-Token` to equal it, else `401`. When the var is **unset** (a manual
  dev run) the token check is skipped.
- **`EDGAR_IDENTITY`** (env) — the `"Name <email>"` string the SEC asks clients
  to send; applied once at startup via `edgar.set_identity(...)`.
- **port** — passed as the uvicorn `--port` CLI flag (not an env var).
- **`GET /health`** — token-exempt; returns
  `{ "status": "ok", "edgartoolsVersion": "<str>", "edgarIdentity": "<str>" }`.
- Every other route is `POST /edgar/<methodName>`; the JSON body is the args
  object and the JSON response is the matching DTO from `src/shared/ipc.ts`. All
  field names are camelCase to match those TypeScript DTOs exactly.

### Routes

`listFilings`, `resolveFiling`, `metadata`, `renderSummary`, `sections`,
`items`, `item`, `structure`, `grep`, `financials`, `lineItemMargin`, `totals`,
`xbrlQuery`, `chunkStats`, `tableMarkdown`, `context`, `search`.

A parsed filing is cached in-process keyed by `(ticker, fiscalYear, form)`, so
the first call for a filing pays the parse cost (~20-60s of SEC fetch + parse)
and every later call for the same filing is fast.

## Run it manually (dev)

From the `sidecar/` directory, using the provisioned venv:

```bash
# identity is required by the SEC; token is optional for manual runs
EDGAR_IDENTITY="Your Name <you@example.com>" \
  uv run uvicorn app.main:app --port 8787
```

Then in another shell:

```bash
curl http://127.0.0.1:8787/health

curl -X POST http://127.0.0.1:8787/edgar/resolveFiling \
  -H 'content-type: application/json' \
  -d '{"ticker":"AXP","fiscalYear":2022}'
```

(With `SIDECAR_TOKEN` set, add `-H "X-Sidecar-Token: <token>"` to the `/edgar/*`
calls.)

## Layout

```
app/
  main.py           FastAPI app, token middleware, /health, startup identity
  models.py         pydantic v2 request + response models (mirror the TS DTOs)
  edgar_service.py  edgartools wrappers + the parsed-filing cache
  routes_edgar.py   one POST /edgar/<method> per EdgarLiveApi method
```

`pyproject.toml` and `.venv/` are managed by `uv` and are not edited here.
