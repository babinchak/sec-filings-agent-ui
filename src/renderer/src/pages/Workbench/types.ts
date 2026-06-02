// Shared local types for the Workbench. A `CellBinding` ties a selected
// statement row to the single-letter identifier the expression evaluator uses.

/** One bound statement cell: its letter, its source label, and its numeric value. */
export interface CellBinding {
  /** Stable statement-row key (label#index) this binding came from. */
  rowKey: string
  /** The single-letter identifier (a, b, c, …) used inside the expression. */
  letter: string
  /** The statement row label, for the legend (e.g. "Net income"). */
  label: string
  /** The cell's numeric value. */
  value: number
}
