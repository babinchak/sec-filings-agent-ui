// Number formatting helpers shared across the Workbench. The sidecar already
// returns a human-friendly `formatted` string for compute results; these are for
// the raw statement cells and the binding legend (group-separated integers).

/** Group-separated number (or em dash for null/non-finite). Big SEC numbers, readably. */
export function fmtCellValue(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return value.toLocaleString('en-US')
}
