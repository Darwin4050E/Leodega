import api from "../api/axios";

export interface ReportListItem {
  id: number;
  /** HUC-08: "REP-000012". */
  case_number?: string;
  status: string;
  report_type: string;
  created_at: string;
  user?: {
    name?: string;
    email?: string;
  };
  store?: {
    direction?: string;
  };
}

export function getReports() {
  return api.get<ReportListItem[]>("/reports");
}

export function getReport(id: number | string) {
  return api.get(`/reports/${id}`);
}

/** HUC-08 S1: what POST /reports answers. */
export interface ReportCreated {
  message: string;
  case_number: string;
  report: { id: number };
}

/** The FormData carries `reservation_id` (HUC-08), not the warehouse. */
export function createReport(formData: FormData) {
  return api.post<ReportCreated>("/reports", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export type ReportStatus = "pending" | "in_review" | "resolved" | "canceled";

/** HUC-08 S2: one row of "Mis reportes". */
export interface MyReport {
  id: number;
  case_number: string;
  created_at: string | null;
  title: string;
  report_type: string;
  status: ReportStatus;
  store_room: { id: number; title: string | null } | null;
  reservation_id: number | null;
  /** The admin's answer (HUA-04), null until there is one. */
  admin_response: string | null;
  responded_at: string | null;
  /** The admin answered and the client has not read it yet. */
  has_new_message: boolean;
}

export function getMyReports() {
  return api.get<MyReport[]>("/tenant/reports");
}

export function markReportRead(id: number) {
  return api.post<{ has_new_message: boolean }>(`/tenant/reports/${id}/read`);
}

export function updateReportStatus(id: number | string, data: Record<string, unknown>) {
  return api.patch(`/reports/${id}/status`, data);
}
