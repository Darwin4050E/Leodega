import { useEffect, useState } from "react";
import { FileWarning } from "lucide-react";

import HeaderTendant from "../../Components/HeaderTendant";
import { getMyReports, markReportRead, type MyReport } from "../../services/reports";
import { REPORT_COPY, REPORT_STATUS_LABEL } from "../../utils/reportCopy";

const formatDate = (iso: string | null): string => {
  if (!iso) return "—";
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" });
};

/**
 * HUC-08 S2: "Mis reportes". Each report with its case number, date,
 * warehouse and state (pendiente, en revisión, resuelto), and a "mensaje
 * nuevo" mark when the admin answered. Opening one shows the answer and marks
 * it read, so the mark goes away.
 */
const MisReportes = () => {
  const [reports, setReports] = useState<MyReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const load = () => {
    setLoading(true);
    setLoadError("");
    getMyReports()
      .then((res) => setReports(res.data))
      .catch(() => setLoadError(REPORT_COPY.loadError))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, []);

  const toggle = (report: MyReport) => {
    const opening = openId !== report.id;
    setOpenId(opening ? report.id : null);
    if (opening && report.has_new_message) {
      // Optimistic: the mark goes away at once; the server confirms it.
      setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, has_new_message: false } : r)));
      markReportRead(report.id).catch(() => {
        setReports((prev) => prev.map((r) => (r.id === report.id ? { ...r, has_new_message: true } : r)));
      });
    }
  };

  return (
    <>
      <HeaderTendant />
      <div className="px-8 py-7 bg-[#F5F6FA] min-h-screen">
        <div className="mb-5">
          <h1 className="text-2xl font-bold text-gray-900 m-0 mb-1">{REPORT_COPY.myReports}</h1>
          <p className="text-sm text-gray-500 m-0">{REPORT_COPY.myReportsSubtitle}</p>
        </div>

        {loading ? (
          <div role="status" className="text-center py-10 text-gray-500">Cargando reportes...</div>
        ) : loadError ? (
          <div className="text-center py-10">
            <p className="text-red-600 mb-3">{loadError}</p>
            <button onClick={load} className="px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-semibold">
              {REPORT_COPY.retry}
            </button>
          </div>
        ) : reports.length === 0 ? (
          <div className="bg-white rounded-2xl border border-dashed border-gray-300 px-6 py-14 text-center max-w-lg mx-auto">
            <FileWarning size={28} color="#7551E9" className="mx-auto mb-3" />
            <p className="text-gray-700 m-0">{REPORT_COPY.noReports}</p>
          </div>
        ) : (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden max-w-4xl">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Caso</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Fecha</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Bodega</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
                  <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => {
                  const status = REPORT_STATUS_LABEL[report.status] ?? REPORT_STATUS_LABEL.pending;
                  const open = openId === report.id;
                  return [
                    <tr key={report.id} data-testid={`report-${report.id}`} className="border-t border-gray-100 align-top">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900 m-0">{report.case_number}</p>
                        <p className="text-xs text-gray-500 m-0">{report.title}</p>
                      </td>
                      <td className="px-4 py-3 text-gray-700">{formatDate(report.created_at)}</td>
                      <td className="px-4 py-3 text-gray-700">{report.store_room?.title ?? "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className="inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold"
                          style={{ background: status.bg, color: status.color }}
                        >
                          {status.label}
                        </span>
                        {report.has_new_message && (
                          <span className="ml-2 inline-flex items-center gap-1 text-xs font-semibold text-[#7551E9]">
                            <span className="w-2 h-2 rounded-full bg-[#7551E9]" aria-hidden="true" />
                            {REPORT_COPY.newMessage}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          aria-expanded={open}
                          aria-controls={`report-detail-${report.id}`}
                          onClick={() => toggle(report)}
                          className="text-xs font-semibold text-[#7551E9]"
                        >
                          {open ? REPORT_COPY.hideDetail : REPORT_COPY.showDetail}
                        </button>
                      </td>
                    </tr>,
                    open && (
                      <tr key={`${report.id}-detail`} id={`report-detail-${report.id}`} className="bg-gray-50">
                        <td colSpan={5} className="px-4 py-3">
                          <p className="text-xs font-semibold text-gray-700 m-0 mb-1">{REPORT_COPY.adminResponse}</p>
                          <p className="text-sm text-gray-800 m-0 whitespace-pre-line">
                            {report.admin_response ?? REPORT_COPY.noResponseYet}
                          </p>
                          {report.responded_at && (
                            <p className="text-xs text-gray-500 mt-1 mb-0">{formatDate(report.responded_at)}</p>
                          )}
                        </td>
                      </tr>
                    ),
                  ];
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
};

export default MisReportes;
