import { request } from './client'
import type { Report, ReportPayload, ReportReason } from './types'

export async function listReportReasons(): Promise<ReportReason[]> {
  const response = await request<{ items: ReportReason[] }>('/report-reasons')
  return response.items
}

export function createReport(payload: ReportPayload): Promise<Report> {
  return request<Report>('/reports', { method: 'POST', body: JSON.stringify(payload) })
}
