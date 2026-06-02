import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import type { CompanyMatch, FilingDocument, FilingRow } from '@shared/ipc'

export function useEdgarIdentity(): UseQueryResult<string> {
  return useQuery({
    queryKey: ['app', 'edgarIdentity'],
    queryFn: () => window.api.app.getEdgarIdentity()
  })
}

export function useCompanySearch(query: string): UseQueryResult<CompanyMatch[]> {
  return useQuery({
    queryKey: ['edgar', 'search', query],
    queryFn: () => window.api.edgar.searchCompanies(query),
    enabled: query.trim().length >= 2
  })
}

export function useFilings(cik: string, forms: string[]): UseQueryResult<FilingRow[]> {
  return useQuery({
    queryKey: ['edgar', 'filings', cik, forms],
    queryFn: () => window.api.edgar.listFilings({ cik, forms }),
    enabled: Boolean(cik)
  })
}

export function useFilingDocuments(
  cik: string,
  accession: string
): UseQueryResult<FilingDocument[]> {
  return useQuery({
    queryKey: ['edgar', 'filingDocs', cik, accession],
    queryFn: () => window.api.edgar.getFilingDocuments({ cik, accession }),
    enabled: Boolean(cik) && Boolean(accession)
  })
}
