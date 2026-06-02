import type { FinanceBenchRecord } from '@shared/ipc'

export interface FilterState {
  company: string
  sector: string
  questionType: string
  search: string
}

export const ALL = 'all'

export const initialFilters: FilterState = {
  company: ALL,
  sector: ALL,
  questionType: ALL,
  search: ''
}

/** Sorted unique non-empty values for a derived string field. */
function uniqueSorted(values: (string | null | undefined)[]): string[] {
  const set = new Set<string>()
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) set.add(v)
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}

export function companyOptions(records: FinanceBenchRecord[]): string[] {
  return uniqueSorted(records.map((r) => r.company))
}

export function sectorOptions(records: FinanceBenchRecord[]): string[] {
  return uniqueSorted(records.map((r) => r.gics_sector))
}

export function questionTypeOptions(records: FinanceBenchRecord[]): string[] {
  return uniqueSorted(records.map((r) => r.question_type))
}

/** Count records grouped by a derived key (skips empty keys). */
export function countBy(
  records: FinanceBenchRecord[],
  key: (r: FinanceBenchRecord) => string | null
): { label: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const r of records) {
    const k = key(r)
    if (!k) continue
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

export function applyFilters(
  records: FinanceBenchRecord[],
  filters: FilterState
): FinanceBenchRecord[] {
  const search = filters.search.trim().toLowerCase()
  return records.filter((r) => {
    if (filters.company !== ALL && r.company !== filters.company) return false
    if (filters.sector !== ALL && r.gics_sector !== filters.sector) return false
    if (filters.questionType !== ALL && r.question_type !== filters.questionType) return false
    if (search && !r.question.toLowerCase().includes(search)) return false
    return true
  })
}
