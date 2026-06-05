// The frozen contract for the Tool Bench: a typed registry that lets a human
// invoke EVERY tool the agent has access to with arbitrary arguments — the
// agent's-eye view of the tool surface (fill a schema, get the raw result back).
//
// A `ToolDef` is a descriptor (display metadata + a list of `ToolField`s) plus a
// hand-written, fully-typed `run` closure that calls the matching window.api
// method. The descriptor drives a generated form; the closure keeps types honest
// (no `any` leaks across the renderer boundary). Argument values are collected
// into a `ToolArgs` bag and validated/coerced by the extractors in registry.ts.

import type { LiveMethod } from '../EdgarTools/catalog'

/**
 * How a tool reaches its backend. 'sidecar' tools (edgarLive / compute /
 * retrieval) require the Python sidecar to be ready; 'main' tools (edgar.*) go
 * renderer -> IPC -> main -> SEC directly and work without the sidecar.
 */
export type ToolTransport = 'sidecar' | 'main'

/** The display group a tool belongs to (drives the left-rail grouping + order). */
export type ToolNamespace = 'edgarLive' | 'compute' | 'retrieval' | 'edgar'

/**
 * The kind of input a field renders. Most map to a plain control; the three
 * "smart" kinds earn bespoke UX: `tableId` (a live loader fed by list_tables
 * against the shared target) and the enum kinds (dropdowns). `ticker` lives on
 * the shared target, not in a tool's own fields, so it is not a field kind here.
 */
export type FieldKind =
  | 'text'
  | 'longtext'
  | 'number'
  | 'bool'
  | 'numberList'
  | 'stringList'
  | 'json'
  | 'form'
  | 'statement'
  | 'queryMode'
  | 'transformMode'
  | 'tableId'

/** One choice for an enum-ish field (overrides the kind's default options). */
export interface SelectOption {
  value: string
  label: string
}

/** A single argument input beyond the shared filing target. */
export interface ToolField {
  name: string
  kind: FieldKind
  label: string
  required?: boolean
  placeholder?: string
  /** A short hint rendered under the input. */
  help?: string
  /** Initial value for the args bag (string for most kinds, boolean for `bool`). */
  default?: string | boolean
  /** Override the option set for an enum-ish kind. */
  options?: SelectOption[]
}

/**
 * Which renderer the result pane uses. 'live' delegates to the existing
 * LiveResultView (keyed by EdgarLiveApi method); 'compute' to ComputeResultView;
 * 'json' to the pretty-printed fallback. Every kind can also show raw JSON.
 */
export type ResultRender =
  | { kind: 'live'; method: LiveMethod }
  | { kind: 'compute' }
  | { kind: 'json' }

/** The collected form values, keyed by field name (plus the merged filing ref). */
export type ToolArgs = Record<string, unknown>

/** One invokable tool: descriptor + a typed closure that performs the call. */
export interface ToolDef {
  /** Stable unique id, e.g. 'edgarLive.fetchTable'. */
  id: string
  ns: ToolNamespace
  /** The window.api method name (also the LiveMethod for edgarLive tools). */
  name: string
  /** One-line description of what the tool does. */
  summary: string
  transport: ToolTransport
  /** When true, the runner merges the shared {ticker, fiscalYear, form} target. */
  usesFilingRef: boolean
  /** Extra arguments beyond the filing ref. */
  fields: ToolField[]
  result: ResultRender
  /** Performs the call. Reads + validates `args`; returns the raw DTO. */
  run: (args: ToolArgs) => Promise<unknown>
  /** A soft note when the tool needs a secret key (e.g. 'VOYAGE_API_KEY'). */
  needsKeyHint?: string
}

/** One recorded invocation, for the call-history rail. */
export interface CallRecord {
  /** Monotonic id within the session (assigned by the page). */
  id: number
  toolId: string
  toolName: string
  ns: ToolNamespace
  /** A snapshot of the args bag, so the call can be restored/re-run. */
  args: ToolArgs
  ok: boolean
  /** Wall-clock duration of the call, milliseconds. */
  ms: number
  /** Error message when !ok. */
  error?: string
}
