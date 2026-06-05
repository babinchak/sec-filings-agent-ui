// Static catalog of edgartools capabilities, derived from the engine's
// notebooks/04_edgartools_demo.ipynb tour (run against American Express FY2022).
// Each capability now carries a data-driven `liveMethod` (the EdgarLiveApi
// method that backs it on the Python sidecar) plus optional fixed `liveArgs`,
// so the page can run any card live without string-matching on the title.

import type { EdgarLiveApi, StatementKind } from '@shared/ipc'

/** The set of live sidecar methods a capability card can invoke (EdgarLiveApi). */
export type LiveMethod = keyof EdgarLiveApi

/**
 * Fixed extra args merged onto the current FilingRef when a card runs live.
 * Mirrors the optional argument shapes across EdgarLiveApi (concept/label/exact/
 * dimension for xbrlQuery, statement for financials, query for grep, the
 * query/forms/limit triplet for the cross-EDGAR search, years for listFilings).
 */
export interface LiveArgs {
  statement?: StatementKind
  concept?: string
  label?: string
  exact?: boolean
  dimension?: string
  query?: string
  forms?: string
  limit?: number
  years?: number[]
  tableId?: string
  sampleRows?: number
}

export interface Capability {
  title: string
  description: string
  codeExample: string
  sampleOutput: string
  sidecarEndpoint: string
  /** The EdgarLiveApi method this card runs live (data-driven mapping). */
  liveMethod: LiveMethod
  /** Fixed args merged with the live FilingRef for this card. */
  liveArgs?: LiveArgs
}

export interface CatalogSection {
  id: string
  title: string
  summary: string
  capabilities: Capability[]
}

export const CATALOG_INTRO =
  'A hands-on tour of edgartools, the library the engine uses to pull SEC filings, run against one real ' +
  "filing: American Express's fiscal-2022 10-K. The catalog distinguishes flat text (what the RAG pipeline " +
  'reads today) from structured data (numbers in clean tables, the fix for table-retrieval misses). The ' +
  'driving insight: structured fetch answers "what was the number," retrieval answers "tell me about the ' +
  'business" — and the geography table the agent currently fails on is recoverable as clean XBRL data.'

export const CATALOG_SECTIONS: CatalogSection[] = [
  {
    id: 'fetch-metadata',
    title: 'Fetch & Metadata',
    summary:
      'Find the right 10-K, parse it into a rich TenK object, and read its basic facts. The critical gotcha ' +
      'lives here: a 10-K filed in early 2023 covers fiscal year 2022, so you must filter by period_of_report ' +
      '(what the report covers), not filing_date (when it was submitted).',
    capabilities: [
      {
        title: 'Identify yourself, then fetch filings by fiscal year',
        description:
          'SEC asks every client to identify its traffic via set_identity (a "Name <email>" string). ' +
          "Company('AXP').get_filings(form='10-K', year=[...]) returns the candidate 10-Ks. For one company " +
          'you can get multiple 10-Ks back across years — same company, different fiscal years.',
        codeExample: `from edgar import Company, set_identity
set_identity(settings.edgar_identity)   # SEC asks you to identify your traffic

# Two 10-Ks come back: the one filed in 2023 covers FY2022; the one filed in 2022 covers FY2021.
filings = Company("AXP").get_filings(form="10-K", year=[2022, 2023])
for x in filings:
    print(f"{x.form}  acc={x.accession_no}  filed={x.filing_date}  period={x.period_of_report}")`,
        sampleOutput: `10-K  acc=0000004962-23-000011  filed=2023-02-10  period=2022-12-31
10-K  acc=0000004962-22-000011  filed=2022-02-11  period=2021-12-31`,
        sidecarEndpoint: 'GET /companies/{ticker}/filings?form=10-K&year=2022,2023',
        liveMethod: 'listFilings'
      },
      {
        title: 'Pick the right report by period_of_report (the year gotcha)',
        description:
          'GOTCHA: a 10-K filed in early 2023 covers fiscal year 2022. To get "the fiscal 2022 report" you ' +
          'select the filing whose period_of_report starts with 2022, NOT the one whose filing_date is in ' +
          "2022. This rule keeps the agent from ever answering out of the wrong year's report. filing.obj() " +
          'then parses the raw filing into a rich TenK object — the gateway to everything else.',
        codeExample: `# Pick by what it COVERS, not when it was filed:
filing = next(x for x in filings if str(x.period_of_report).startswith("2022"))
tenk = filing.obj()   # parse the raw filing into a rich TenK object
print("Picked:", filing.accession_no, "->", type(tenk).__name__)`,
        sampleOutput: 'Picked: 0000004962-23-000011 -> TenK',
        sidecarEndpoint: 'POST /filings/{accession}/parse  (returns TenK handle / id)',
        liveMethod: 'resolveFiling'
      },
      {
        title: 'Read filing metadata',
        description:
          'Once you have a filing you get plain facts: company, CIK, accession number, form type, filing_date, ' +
          'period_of_report, the primary document name, and the canonical SEC URL. These are exactly the ' +
          'citation fields a grounded answer needs (company + period + URL).',
        codeExample: `print("company:", filing.company, "| cik:", filing.cik)
print("accession:", filing.accession_no, "| form:", filing.form)
print("filing_date:", filing.filing_date, "| period_of_report:", filing.period_of_report)
print("primary_document:", filing.primary_document)
print("url:", filing.url)`,
        sampleOutput: `company: AMERICAN EXPRESS CO | cik: 4962
accession: 0000004962-23-000011 | form: 10-K
filing_date: 2023-02-10 | period_of_report: 2022-12-31
primary_document: axp-20221231.htm
url: https://www.sec.gov/Archives/edgar/data/4962/000000496223000011/axp-20221231.htm`,
        sidecarEndpoint: 'GET /filings/{accession}/metadata',
        liveMethod: 'metadata'
      }
    ]
  },
  {
    id: 'raw-renderings',
    title: 'Raw Renderings (text / markdown / html)',
    summary:
      'Three ways to get the whole raw document, all as plain Python strings. text() is flat prose, html() is ' +
      'the full original markup, and markdown() preserves the heading structure — useful if you want to chunk ' +
      'by section without writing your own HTML parser.',
    capabilities: [
      {
        title: 'Get the full filing as text, markdown, or HTML',
        description:
          'filing.text() returns flat prose (what the current RAG pipeline embeds). filing.html() returns the ' +
          'full original HTML. filing.markdown() returns markdown that KEEPS the heading structure — meaning ' +
          'you can chunk by section heading without parsing HTML yourself. All three are plain strings, so ' +
          'they drop straight into any chunker/embedder.',
        codeExample: `txt = filing.text()        # plain text
mkd = filing.markdown()    # markdown, headings preserved
html = filing.html()       # full original HTML
print("text len:", len(txt), "| markdown len:", len(mkd), "| html len:", len(html))
print("markdown keeps headings ->", [ln for ln in mkd.splitlines() if ln.strip()][:2])`,
        sampleOutput: `text len: 512430 | markdown len: 548912 | html len: 1043257
markdown keeps headings -> ['# UNITED STATES SECURITIES AND EXCHANGE COMMISSION', '## FORM 10-K']`,
        sidecarEndpoint: 'GET /filings/{accession}/render?format=text|markdown|html',
        liveMethod: 'renderSummary'
      }
    ]
  },
  {
    id: 'narrative-sections',
    title: 'Narrative Sections (the prose we chunk today)',
    summary:
      'The layer the current pipeline consumes. edgartools has already split the 10-K into named Items for us ' +
      '— no HTML scraping, no "ITEM 1." regex. Big narrative sections (Business, Risk Factors, MD&A) come ' +
      'back as plain strings, any Item is addressable by label, you can print the inferred document outline, ' +
      'and you can grep the prose for keywords.',
    capabilities: [
      {
        title: 'Named prose sections as plain strings',
        description:
          'tenk.business, tenk.risk_factors, and tenk.management_discussion return the big narrative sections ' +
          'as plain strings — ready to chunk and embed. This is the prose layer that answers "tell me about ' +
          'the business" style questions and feeds the retrieval path.',
        codeExample: `print(tenk.business[:300])
print("business chars     :", len(tenk.business))
print("risk_factors chars :", len(tenk.risk_factors))
print("MD&A chars         :", len(tenk.management_discussion))`,
        sampleOutput: `business chars     : 41562
risk_factors chars : 78104
MD&A chars         : 132890
(business text begins: 'American Express Company ... is a globally integrated payments company...')`,
        sidecarEndpoint: 'GET /filings/{accession}/sections/{business|risk_factors|mdna}',
        liveMethod: 'sections'
      },
      {
        title: 'Address any Item by its label',
        description:
          'tenk.items lists which Items the filing actually contains (the raw list has dupes, so sort+set it). ' +
          "tenk['Item 1A'] returns that Item's text by label — no regex over the flattened document. Lets the " +
          'agent jump straight to, say, Risk Factors or Properties.',
        codeExample: `# Which Items does this filing contain? (sorted+unique)
print("Items present:", sorted(set(tenk.items)))
# Grab any Item by its label:
print(tenk["Item 1A"][:220])`,
        sampleOutput: `Items present: ['Item 1', 'Item 1A', 'Item 1B', 'Item 2', 'Item 3', 'Item 5', 'Item 6', 'Item 7', 'Item 7A', 'Item 8', 'Item 9', 'Item 9A', ...]
(Item 1A text begins: 'The following risk factors and other information ... could materially affect our business...')`,
        sidecarEndpoint:
          'GET /filings/{accession}/items  and  GET /filings/{accession}/items/{label}',
        liveMethod: 'items'
      },
      {
        title: 'Inspect the inferred document outline (get_structure)',
        description:
          'tenk.get_structure() returns the Parts -> Items outline edgartools inferred for the filing. It is a ' +
          'rich renderable, so to capture it as text you render it through a rich Console into a string ' +
          'buffer. Useful for showing the user (or the agent) the table of contents before drilling into a ' +
          'section.',
        codeExample: `import io
from rich.console import Console
buf = io.StringIO()
Console(file=buf, width=78, no_color=True).print(tenk.get_structure())
print(buf.getvalue())`,
        sampleOutput: `TenK Structure
Part I
  Item 1   Business
  Item 1A  Risk Factors
  Item 1B  Unresolved Staff Comments
  Item 2   Properties
Part II
  Item 7   Management's Discussion and Analysis
  Item 8   Financial Statements ...`,
        sidecarEndpoint: 'GET /filings/{accession}/structure',
        liveMethod: 'structure'
      },
      {
        title: "Keyword search within the filing's prose (grep)",
        description:
          "tenk.grep('phrase') does a keyword search inside this one filing's prose and returns a result whose " +
          '.matches list holds the hits. Each match stringifies to a snippet with surrounding context. Handy ' +
          "for locating a table's lead-in caption or any phrase to embed alongside structured numbers.",
        codeExample: `res = tenk.grep("Membership Rewards")
print("matches:", len(res.matches))
print(str(res.matches[0])[:160])`,
        sampleOutput: `matches: 23
(first match snippet, ~160 chars, e.g. '...the Membership Rewards program, our flagship rewards program, allows enrolled Card Members to earn points...')`,
        sidecarEndpoint: 'GET /filings/{accession}/grep?q={phrase}',
        liveMethod: 'grep',
        liveArgs: { query: 'Membership Rewards' }
      }
    ]
  },
  {
    id: 'structured-financials',
    title: 'Structured Financials (DataFrame tables)',
    summary:
      'The big upgrade. Instead of a wall of text, each financial statement comes back as a pandas DataFrame: ' +
      'one row per line item with a clean label, a value per fiscal year, and metadata. A question like "what ' +
      'was the net profit margin?" becomes an exact cell lookup, not a guess over flattened text. Convenience ' +
      'getters return common totals as plain floats.',
    capabilities: [
      {
        title: 'Financial statements as DataFrames',
        description:
          'tenk.financials exposes income_statement(), balance_sheet(), etc. as METHODS; chain ' +
          ".to_dataframe() to get a pandas DataFrame. Columns include a 'label' (the row name) and a per-year " +
          "value column like '2022-12-31 (FY)'. This is the structured-data layer that fixes table-retrieval " +
          'misses — numbers are addressable, not shredded into text.',
        codeExample: `fin = tenk.financials
inc = fin.income_statement().to_dataframe()   # income_statement() is a METHOD; .to_dataframe() -> pandas
print(type(inc).__name__, inc.shape)
print(inc[["label", "2022-12-31 (FY)"]].dropna().head(6).to_string(index=False))`,
        sampleOutput: `DataFrame (40, 9)
          label  2022-12-31 (FY)
 Discount revenue      30739000000
 Net card fees          6070000000
 Service fees ...        ...
 Total revenues net of interest expense  52862000000
 Net income              7514000000`,
        sidecarEndpoint:
          'GET /filings/{accession}/financials/{income_statement|balance_sheet|cash_flow}',
        liveMethod: 'financials',
        liveArgs: { statement: 'income_statement' }
      },
      {
        title: 'Line-item lookup + derived metrics (the dimension==False rule)',
        description:
          'To pull an exact line item, filter the DataFrame by label and crucially by dimension == False — ' +
          'that keeps the top-line TOTAL rather than a segment break-out of it. Then you can compute exact ' +
          'ratios (e.g. net profit margin) instead of hallucinating them. This is how "what was the net ' +
          'profit margin?" becomes arithmetic over two grounded cells.',
        codeExample: `def get_line(df, text, col="2022-12-31 (FY)"):
    # dimension==False keeps the top-line total, not a segment break-out of it
    rows = df[(df["label"].str.contains(text, case=False, na=False)) & (df["dimension"] == False)]
    rows = rows[rows[col].notna()]
    return None if rows.empty else float(rows.iloc[0][col])

total_rev = get_line(inc, "^Total revenues net of interest expense$")
net_inc = get_line(inc, "^Net income$")
print(f"Net profit margin: {net_inc / total_rev:.1%}")`,
        sampleOutput: `Total revenues net of interest expense: 52,862,000,000
Net income:                             7,514,000,000
Net profit margin: 14.2%`,
        sidecarEndpoint:
          'GET /filings/{accession}/financials/line-item?statement=income_statement&label=Net income&period=2022-12-31',
        liveMethod: 'lineItemMargin'
      },
      {
        title: 'Convenience getters for common totals (bank gotcha)',
        description:
          'fin.get_net_income(), get_total_assets(), get_total_liabilities(), get_stockholders_equity(), ' +
          'get_operating_cash_flow() return common totals as plain floats — no DataFrame wrangling. GOTCHA: ' +
          "for a bank like AXP, get_revenue() returns the 'Discount revenue' SUB-LINE (30.7B), NOT the 52.86B " +
          'headline total. For banks, pull the explicit total label from the DataFrame instead of trusting ' +
          'get_revenue().',
        codeExample: `print("net_income       :", fin.get_net_income())
print("total_assets     :", fin.get_total_assets())
print("total_liabilities:", fin.get_total_liabilities())
print("equity           :", fin.get_stockholders_equity())
print("op_cash_flow     :", fin.get_operating_cash_flow())
# GOTCHA: get_revenue() returns the 'Discount revenue' sub-line, NOT the headline total
print("get_revenue (careful — sub-line, not the headline):", fin.get_revenue())`,
        sampleOutput: `net_income       : 7514000000.0
total_assets     : 228349000000.0
total_liabilities: 203772000000.0
equity           : 24577000000.0
op_cash_flow     : 22515000000.0
get_revenue (careful — sub-line, not the headline): 30739000000.0`,
        sidecarEndpoint: 'GET /filings/{accession}/financials/totals',
        liveMethod: 'totals'
      }
    ]
  },
  {
    id: 'xbrl-facts',
    title: 'XBRL Facts (every number, tagged & machine-readable)',
    summary:
      "Underneath the tables is XBRL: every reported number is a 'fact' carrying a standard concept tag, " +
      'period, value, and unit. This is how you get an exact figure WITH a citation — far beyond the FMP tool ' +
      'which only knew revenue + R&D. Query by exact tag, by human label when you do not know the tag, or ' +
      'along a dimension axis to recover segment break-outs like the geographic revenue table the agent ' +
      'currently fails on.',
    capabilities: [
      {
        title: 'Query a concept by tag (with period + unit)',
        description:
          'filing.xbrl() returns the XBRL layer of this filing (covers multiple periods). ' +
          ".query().by_concept('us-gaap:RevenuesNetOfInterestExpense').to_dataframe(...) returns one row per " +
          'period with value, unit_ref, and is_dimensioned. Filter is_dimensioned == False to get the company ' +
          'TOTAL (undimensioned). This yields an exact figure plus its citation metadata.',
        codeExample: `xb = filing.xbrl()   # the XBRL layer of THIS filing (covers 2020-2022)
df = (xb.query()
        .by_concept("us-gaap:RevenuesNetOfInterestExpense")
        .to_dataframe("concept", "label", "value", "period_end", "unit_ref", "is_dimensioned"))
total = df[~df["is_dimensioned"]]
for _, r in total.iterrows():
    print(f"{r['period_end']}  {int(r['value']) / 1e9:6.2f}B {r['unit_ref']}  {r['label']}")`,
        sampleOutput: `2020-12-31   36.09B usd  Total revenues net of interest expense
2021-12-31   43.66B usd  Total revenues net of interest expense
2022-12-31   52.86B usd  Total revenues net of interest expense`,
        sidecarEndpoint:
          'GET /filings/{accession}/xbrl/query?concept=us-gaap:RevenuesNetOfInterestExpense',
        liveMethod: 'xbrlQuery',
        liveArgs: { concept: 'us-gaap:RevenuesNetOfInterestExpense' }
      },
      {
        title: 'Discover the tag from a human label (by_label)',
        description:
          "When you don't know the exact concept tag, query .by_label('Net income', exact=False) instead of " +
          'guessing. Filter to undimensioned rows and drop duplicate (concept, period) pairs to see which ' +
          'concept tag(s) back that label. Bridges plain-English questions to precise XBRL concepts.',
        codeExample: `d = (xb.query()
       .by_label("Net income", exact=False)
       .to_dataframe("concept", "label", "value", "period_end", "is_dimensioned"))
d = d[~d["is_dimensioned"]].drop_duplicates(["concept", "period_end"])
print(d[d["period_end"] == "2022-12-31"][["concept", "label", "value"]].head(3).to_string(index=False))`,
        sampleOutput: `          concept       label       value
 us-gaap:NetIncomeLoss  Net income  7514000000`,
        sidecarEndpoint: 'GET /filings/{accession}/xbrl/query?label=Net income&exact=false',
        liveMethod: 'xbrlQuery',
        liveArgs: { label: 'Net income', exact: false }
      },
      {
        title: 'Segment break-outs along a dimension axis (the geography table)',
        description:
          'The payoff: the agent can\'t answer "what geographies does AmEx operate in?" because that table ' +
          'gets shredded when flattened to text. But the filing TAGGED it in XBRL — the value is ' +
          'RevenuesNetOfInterestExpense and each region is a member on the geographic axis. ' +
          ".by_concept(...).by_dimension('srt_StatementGeographicalAxis') gives a clean region -> revenue " +
          'mapping, and the consolidated TOTAL is the SAME concept with NO dimension. Six numbers that match ' +
          'the filing exactly, with citations for free.',
        codeExample: `geo = (xb.query()
         .by_concept("us-gaap:RevenuesNetOfInterestExpense")
         .by_dimension("srt_StatementGeographicalAxis")
         .to_dataframe())
geo = geo[geo["period_end"] == "2022-12-31"]   # FY2022 only
for r in geo.itertuples():
    print(f"{r.dimension_member_label:18s} {int(r.numeric_value) // 1_000_000:>8,}")
# Consolidated TOTAL = same concept, NO dimension:
tot = xb.query().by_concept("us-gaap:RevenuesNetOfInterestExpense").to_dataframe()
tot = tot[(tot["period_end"] == "2022-12-31") & (~tot["is_dimensioned"])]`,
        sampleOutput: `Region              $millions
------------------------------
United States        40,287
EMEA                  5,633
APAC                  4,224
LACC                  2,718
Consolidated         52,862`,
        sidecarEndpoint:
          'GET /filings/{accession}/xbrl/query?concept=us-gaap:RevenuesNetOfInterestExpense&dimension=srt_StatementGeographicalAxis',
        liveMethod: 'xbrlQuery',
        liveArgs: {
          concept: 'us-gaap:RevenuesNetOfInterestExpense',
          dimension: 'srt_StatementGeographicalAxis'
        }
      },
      {
        title: "Retrieve a table's lead-in caption for embedding (grep pairing)",
        description:
          "The structured numbers are the grounded answer; the table's prose caption is what you embed so a " +
          "search for 'geographic regions' finds the table. tenk.grep on the caption phrase returns matches; " +
          "the 'primary:' match holds the lead-in text. Both halves of the idea confirmed: embed the caption " +
          'for retrieval, serve the XBRL numbers as the answer.',
        codeExample: `hits = tenk.grep("following table presents our total revenues net of interest expense")
primary = next(m for m in hits.matches if str(m).startswith("primary:"))
caption = str(primary).split("GEOGRAPHIC OPERATIONS", 1)[-1].strip()
print(caption[:220])`,
        sampleOutput: `(caption text, ~220 chars: 'The following table presents our total revenues net of interest expense by geographic region ... allocated based on the location in which the Card Member is domiciled...')`,
        sidecarEndpoint: 'GET /filings/{accession}/grep?q={caption phrase}',
        liveMethod: 'grep',
        liveArgs: { query: 'following table presents our total revenues net of interest expense' }
      }
    ]
  },
  {
    id: 'rag-extras',
    title: 'RAG Extras (table-aware chunker, summary, cross-EDGAR search)',
    summary:
      'edgartools ships pieces that overlap with the pipeline. The important one: chunked_document is its OWN ' +
      'chunker and it is table-aware — it keeps each table whole as one chunk instead of slicing it into ' +
      'half-rows the way a sentence-based chunker does. Plus a short LLM-ready summary header and a live ' +
      'full-text search across all of EDGAR.',
    capabilities: [
      {
        title: 'Table-aware chunker (chunked_document)',
        description:
          "tenk.chunked_document is edgartools' own chunker, and it is table-aware: it keeps each table whole " +
          'as a single chunk (116 tables here) instead of slicing tables into half-rows the way a ' +
          'sentence-based chunker does. A chunk is a list of "blocks"; you count chunks containing a Table ' +
          'block. This is the fix for the prose path — a question whose answer lives in a smaller, non-XBRL ' +
          'table still retrieves cleanly.',
        codeExample: `cd = tenk.chunked_document
# A chunk is a list of "blocks"; count chunks that contain a table block:
n_tables = sum(any("Table" in type(b).__name__ for b in ch) for ch in cd.chunks)
print(f"chunks={len(cd.chunks)}  avg_chars={cd.average_chunk_size()}  table_chunks={n_tables}")`,
        sampleOutput: 'chunks=842  avg_chars=611  table_chunks=116',
        sidecarEndpoint: 'GET /filings/{accession}/chunks?table_aware=true',
        liveMethod: 'chunkStats'
      },
      {
        title: 'Render a table chunk to markdown (numbers survive)',
        description:
          'cd.tables() is a generator of table blocks (list it). Each block has .to_markdown() that renders ' +
          'the table with numbers intact — alignment is rough, but the figures survive. Lets you serve a ' +
          'retrieved table chunk to the LLM as readable markdown rather than shredded text.',
        codeExample: `table_blocks = list(cd.tables())   # .tables() is a generator -> list it
fin_tbl = next(t for t in table_blocks if "$" in t.to_markdown() and "2022" in t.to_markdown())
print("\\n".join(fin_tbl.to_markdown().splitlines()[:6]))`,
        sampleOutput: `| | 2022 | 2021 |
| --- | --- | --- |
| Discount revenue | $30,739 | $24,563 |
| Net card fees | $6,070 | $5,195 |
| Total revenues net of interest expense | $52,862 | $43,663 |`,
        sidecarEndpoint: 'GET /filings/{accession}/chunks/tables?format=markdown',
        liveMethod: 'tableMarkdown'
      },
      {
        title: 'Short LLM-ready summary header (to_context)',
        description:
          "tenk.to_context(detail='standard') returns a short (~900 char) LLM-ready SUMMARY header for the " +
          'filing. GOTCHA: it is NOT full text and NOT a chunker — it is a compact orientation blurb you can ' +
          'prepend to a prompt so the model knows which filing it is reasoning about.',
        codeExample: `print(tenk.to_context(detail="standard")[:300])`,
        sampleOutput: `(~300 chars: 'American Express Company 10-K for fiscal year ended 2022-12-31 (filed 2023-02-10). A globally integrated payments company ... Total revenues net of interest expense $52.9B, net income $7.5B...')`,
        sidecarEndpoint: 'GET /filings/{accession}/context?detail=standard',
        liveMethod: 'context'
      },
      {
        title: 'Live full-text search across all of EDGAR (search_filings)',
        description:
          "search_filings('\"phrase\"', forms='10-K', limit=N) does a LIVE full-text search ACROSS all of EDGAR " +
          '— not just the loaded filing. Returns a total count plus scored results (form, company, filing ' +
          "date). Useful for discovery: finding which companies' filings mention a phrase before you fetch " +
          'any single one.',
        codeExample: `from edgar import search_filings
res = search_filings('"net interest margin"', forms="10-K", limit=5)
print("total filings:", res.total)
for h in res.results[:3]:
    print(f"  {h.score:>6.2f} {h.form} {h.company[:38]} {h.filed}")`,
        sampleOutput: `total filings: 1287
   12.41 10-K JPMORGAN CHASE & CO              2023-02-21
   11.88 10-K BANK OF AMERICA CORP             2023-02-22
   11.02 10-K WELLS FARGO & COMPANY            2023-02-21`,
        sidecarEndpoint: 'GET /edgar/search?q={phrase}&forms=10-K&limit=5',
        liveMethod: 'search',
        liveArgs: { query: '"net interest margin"', forms: '10-K', limit: 5 }
      }
    ]
  },
  {
    id: 'structured-tables',
    title: 'Structured Tables (catalog -> describe -> fetch)',
    summary:
      'A progressive-disclosure ladder over EVERY table in the filing — the bridge from "tell me about the ' +
      'business" prose to "what was the number" arithmetic. Step 1 enumerates the filing\'s tables as cheap ' +
      'descriptors (shape + a row-label preview, NO cell values) so the agent can pick the right one without ' +
      'paying to materialize them all. Step 2 inspects ONE table\'s schema — its period columns and the full ' +
      'addressable vocabulary of row labels — plus a few sample rows. Step 3 fetches that table as a fully ' +
      'addressable multi-period grid (every cell carries both the as-rendered text and a parsed number) — the ' +
      'clean, structured surface the agent runs math on, instead of guessing over flattened text.',
    capabilities: [
      {
        title: 'Enumerate the filing\'s tables (list_tables — catalog, no cell values)',
        description:
          'list_tables walks the parsed filing and returns one cheap descriptor per table: a stable tableId, ' +
          'title, source (statement vs block), section, the period column headers, the row/col shape, the ' +
          'first few row labels, and numericDensity (what fraction of data cells parse to a number). It ' +
          'deliberately carries NO cell values — it is the table of contents the agent scans to choose which ' +
          'table to drill into, the same way it scans Items before reading a section.',
        codeExample: `# Statements get stable ids; block tables are 'block:{i}' by parse order.
catalog = svc.list_tables("AXP", 2022, "10-K")
print("tables:", catalog.tableCount)
for d in catalog.tables[:4]:
    print(f"{d.tableId:28s} {d.rowCount}x{d.colCount}  num={d.numericDensity:.0%}  {d.title}")`,
        sampleOutput: `tables: 84
statement:income_statement   40x3   num=86%  Consolidated Statements of Income
statement:balance_sheet      58x2   num=91%  Consolidated Balance Sheets
statement:cash_flow          51x3   num=88%  Consolidated Statements of Cash Flows
block:0                       6x3   num=78%  Total revenues net of interest expense by region`,
        sidecarEndpoint: 'POST /edgar/listTables  body=FilingRef  -> LiveTableCatalog',
        liveMethod: 'listTables'
      },
      {
        title: 'Inspect one table\'s schema (describe_table — columns + every row label)',
        description:
          'describe_table takes a tableId and returns that table\'s schema: the period columns (colId + label), ' +
          'the COMPLETE list of row labels (the addressable vocabulary the agent matches a question against), ' +
          'the row/col shape, and a few full sample rows so you can see the data\'s shape before fetching it ' +
          'all. For block tables it also returns the faithful to_markdown(); for statements markdown is null. ' +
          'unit is null in v1 — we do not claim to know the scale.',
        codeExample: `schema = svc.describe_table("AXP", 2022, "10-K", "statement:income_statement", sample_rows=3)
print("periods:", schema.periods)            # column header labels
print("rows:", schema.rowCount, "labels:", schema.rowLabels[:4])
for r in schema.sampleRows:                   # first N FULL rows (label + cells)
    print(r.label, "->", [c.text for c in r.cells])`,
        sampleOutput: `periods: ['2022', '2021', '2020']
rows: 40 labels: ['Discount revenue', 'Net card fees', 'Service fees and other revenue', 'Total revenues net of interest expense']
Discount revenue -> ['$30,739', '$24,563', '$19,435']
Net card fees -> ['$6,070', '$5,195', '$4,664']
Total revenues net of interest expense -> ['$52,862', '$43,663', '$36,087']`,
        sidecarEndpoint: 'POST /edgar/describeTable  body=DescribeTableRequest  -> LiveTableSchema',
        liveMethod: 'describeTable',
        liveArgs: { tableId: 'statement:income_statement' }
      },
      {
        title: 'Fetch the addressable grid (fetch_table — the multi-period grid the agent computes on)',
        description:
          'fetch_table materializes the whole table as a fully addressable multi-period grid: every row has a ' +
          'stable rowId + label, every cell carries its colId, period, as-rendered text, and a parsed numeric ' +
          'value (or null). This is the clean structured surface a question like "net profit margin" becomes ' +
          'exact arithmetic over — two grounded cells by (rowId, colId) — rather than a guess over shredded ' +
          'text. truncated flags when the row/col caps clipped the table.',
        codeExample: `grid = svc.fetch_table("AXP", 2022, "10-K", "statement:income_statement")
print("shape:", grid.rowCount, "x", grid.colCount, "truncated:", grid.truncated)
# Every cell is addressable: text is faithful, value is the parsed number.
cell = grid.rows[0].cells[0]
print(cell.colId, cell.period, repr(cell.text), cell.value)`,
        sampleOutput: `shape: 40 x 3 truncated: False
c0 2022 '$30,739' 30739
# margin = NetIncome / TotalRevenues over grounded cells, not a hallucinated ratio.`,
        sidecarEndpoint: 'POST /edgar/fetchTable  body=FetchTableRequest  -> LiveTableGrid',
        liveMethod: 'fetchTable',
        liveArgs: { tableId: 'statement:income_statement' }
      }
    ]
  }
]

export const CATALOG_GOTCHAS: string[] = [
  "period_of_report vs filing_date: a 10-K filed in early 2023 covers fiscal year 2022. Always select the filing by period_of_report (what it covers), never by filing_date (when it was submitted), or the agent answers out of the wrong year's report.",
  "Bank get_revenue() trap: for a bank like AXP, fin.get_revenue() returns the 'Discount revenue' sub-line (30.7B), NOT the 52.86B headline 'Total revenues net of interest expense' total. For banks, pull the explicit total label from the DataFrame.",
  'dimension == False keeps the top-line total: when filtering a financials DataFrame by label, also filter dimension == False to get the headline total rather than a segment break-out of it.',
  'income_statement() / balance_sheet() are METHODS, not properties — call them, then chain .to_dataframe() to get pandas.',
  'XBRL is_dimensioned == False is the company total: undimensioned facts are the consolidated total; the same concept WITH a dimension (e.g. srt_StatementGeographicalAxis) gives the per-segment break-outs.',
  'The geographic revenue table the RAG agent fails on is recoverable: it is tagged in XBRL as us-gaap:RevenuesNetOfInterestExpense along the geographic axis — one query yields a clean region->revenue mapping that matches the filing exactly, with citations for free.',
  'get_structure() returns a rich renderable, not a string — render it through a rich Console into a StringIO buffer to capture text.',
  'tenk.items has duplicates — sort+set it before display.',
  "chunked_document is edgartools' OWN table-aware chunker (keeps tables whole, 116 here); .tables() is a generator (list it). to_context() is a ~900-char SUMMARY header, NOT full text and NOT a chunker.",
  "set_identity must be called before any fetch — the SEC asks every client to identify its traffic with a 'Name <email>' string.",
  "search_filings() is LIVE full-text search across ALL of EDGAR, whereas tenk.grep() searches only within the one loaded filing's prose — don't confuse the two."
]
