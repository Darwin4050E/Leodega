import React, { useEffect, useState } from "react";
import { Upload, AlertTriangle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { createReport } from "../services/reports";
import { getTenantReservations, type TenantReservation } from "../services/reservations";
import { asApiError } from "../api/errors";
import { formatReservationCode } from "../utils/reservationCode";
import { MY_REPORTS_PATH, REPORT_COPY, REPORT_DESCRIPTION_MIN } from "../utils/reportCopy";

type FieldErrors = Partial<Record<"reservation_id" | "report_type" | "title" | "description", string>>;

const dateOnly = (value: string) => value.slice(0, 10);

/**
 * HUC-08: the client reports a problem with one of their reservations.
 * `/reportIncident/:id` is the warehouse; `?reserva=` the reservation when
 * known (from "Mis reservas"). From the warehouse detail it lists the
 * client's active or finished reservations of it to choose one.
 */
export default function Report() {
  const navigate = useNavigate();
  const { id: storeId } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const givenReservation = Number(searchParams.get("reserva"));
  const hasGivenReservation = Number.isInteger(givenReservation) && givenReservation > 0;

  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState("");
  const [sent, setSent] = useState<{ message: string; caseNumber: string } | null>(null);

  // Reservations of this warehouse the client may report (only without ?reserva=).
  const [choices, setChoices] = useState<TenantReservation[] | null>(hasGivenReservation ? [] : null);
  const [reservationId, setReservationId] = useState<number | null>(hasGivenReservation ? givenReservation : null);

  const [form, setForm] = useState({
    report_type: "",
    priority: "medium",
    title: "",
    description: "",
  });

  useEffect(() => {
    if (hasGivenReservation) return;
    let cancelled = false;
    getTenantReservations()
      .then((res) => {
        if (cancelled) return;
        const eligible = (res.data as TenantReservation[]).filter(
          (r) => r.status === "confirmed" && String(r.store_room_id) === String(storeId)
        );
        setChoices(eligible);
        if (eligible.length === 1) setReservationId(eligible[0].id);
      })
      .catch(() => {
        if (!cancelled) setChoices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [hasGivenReservation, storeId]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFiles(Array.from(e.target.files));
    }
  };

  const validate = (): FieldErrors => {
    const found: FieldErrors = {};
    if (!reservationId) found.reservation_id = REPORT_COPY.reservationRequired;
    if (!form.report_type) found.report_type = REPORT_COPY.typeRequired;
    if (!form.title.trim()) found.title = REPORT_COPY.titleRequired;
    if (form.description.trim().length < REPORT_DESCRIPTION_MIN) found.description = REPORT_COPY.descriptionRequired;
    return found;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError("");

    // HUC-08 S3: blocked before any request, each field marked.
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0 || reservationId === null) return;

    const formData = new FormData();
    formData.append("reservation_id", String(reservationId));
    formData.append("report_type", form.report_type);
    formData.append("priority", form.priority);
    formData.append("title", form.title.trim());
    formData.append("description", form.description.trim());

    files.forEach((file) => {
      formData.append("files[]", file);
    });

    try {
      setLoading(true);
      const { data } = await createReport(formData);
      setSent({ message: data.message || REPORT_COPY.sent, caseNumber: data.case_number });
    } catch (error: unknown) {
      const err = asApiError(error);
      const data = err.response?.data as { message?: string; errors?: Record<string, string[]> } | undefined;
      if (data?.errors) {
        const fromServer: FieldErrors = {};
        for (const [field, messages] of Object.entries(data.errors)) {
          if (field in { reservation_id: 1, report_type: 1, title: 1, description: 1 }) {
            fromServer[field as keyof FieldErrors] = messages[0];
          }
        }
        setErrors(fromServer);
      }
      setSubmitError(data?.errors ? "" : data?.message || REPORT_COPY.genericError);
    } finally {
      setLoading(false);
    }
  };

  const inputClass = (field: keyof FieldErrors, base: string) =>
    `${base} ${errors[field] ? "border-red-500 ring-1 ring-red-500" : ""}`;

  const fieldError = (field: keyof FieldErrors) =>
    errors[field] ? (
      <p id={`${field}-error`} role="alert" className="text-xs text-red-600 mt-1">
        {errors[field]}
      </p>
    ) : null;

  if (sent) {
    return (
      <div className="min-h-screen bg-gray-50 p-6 flex justify-center">
        <div className="max-w-xl w-full bg-white p-8 rounded-xl shadow-sm text-center h-fit">
          <CheckCircle2 className="w-12 h-12 text-green-600 mx-auto mb-3" />
          <p role="status" className="text-lg font-semibold text-gray-900">
            {sent.message}
          </p>
          <p className="mt-2 text-sm text-gray-600">{REPORT_COPY.caseNumber(sent.caseNumber)}</p>
          <div className="mt-6 flex gap-3 justify-center">
            <Link to={MY_REPORTS_PATH} className="px-4 py-2 bg-purple-600 text-white rounded-lg text-sm font-semibold">
              {REPORT_COPY.goToMyReports}
            </Link>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="px-4 py-2 bg-white text-gray-700 border border-gray-300 rounded-lg text-sm font-semibold"
            >
              Volver
            </button>
          </div>
        </div>
      </div>
    );
  }

  const noReservation = choices !== null && choices.length === 0 && !hasGivenReservation;

  return (
    <div className="min-h-screen bg-gray-50 p-6 flex justify-center">
      <div className="max-w-3xl w-full bg-white p-8 rounded-xl shadow-sm">
        {/* Back */}
        <button
          onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-gray-600 mb-6">
          <ArrowLeft className="w-5 h-5" /> Volver
        </button>

        {/* Title */}
        <div className="flex items-center gap-3 mb-6">
          <AlertTriangle className="text-orange-500 w-6 h-6" />
          <div>
            <h1 className="text-xl font-semibold">Reportar Incidente</h1>
            <p className="text-gray-500 text-sm">
              Complete el formulario con toda la información y evidencia disponible
            </p>
          </div>
        </div>

        {choices === null ? (
          <p role="status" className="text-sm text-gray-500">{REPORT_COPY.loadingReservations}</p>
        ) : noReservation ? (
          <p role="alert" className="bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg p-4">
            {REPORT_COPY.noReportableReservation}
          </p>
        ) : (
          <form className="space-y-6" onSubmit={handleSubmit} noValidate>
            {/* HUC-08: which reservation, when it came from the warehouse page. */}
            {!hasGivenReservation && choices.length > 1 && (
              <div>
                <label htmlFor="report-reservation" className="font-medium">Reserva *</label>
                <select
                  id="report-reservation"
                  className={inputClass("reservation_id", "mt-1 w-full border rounded-lg px-3 py-2 bg-gray-50")}
                  value={reservationId ?? ""}
                  aria-invalid={Boolean(errors.reservation_id)}
                  aria-describedby={errors.reservation_id ? "reservation_id-error" : undefined}
                  onChange={(e) => setReservationId(e.target.value ? Number(e.target.value) : null)}
                >
                  <option value="">Seleccione la reserva</option>
                  {choices.map((r) => (
                    <option key={r.id} value={r.id}>
                      {formatReservationCode(r.id)} · {dateOnly(r.start_date)} a {dateOnly(r.end_date)}
                    </option>
                  ))}
                </select>
                {fieldError("reservation_id")}
              </div>
            )}

            {/* Tipo de incidente */}
            <div>
              <label htmlFor="report-type" className="font-medium">Tipo de incidente *</label>
              <select
                id="report-type"
                className={inputClass("report_type", "mt-1 w-full border rounded-lg px-3 py-2 bg-gray-50")}
                value={form.report_type}
                aria-invalid={Boolean(errors.report_type)}
                aria-describedby={errors.report_type ? "report_type-error" : undefined}
                onChange={e => setForm({ ...form, report_type: e.target.value })}>
                <option value="">Seleccione el tipo de incidente</option>
                <option value="Infraestructura">Infraestructura</option>
                <option value="Seguridad">Seguridad</option>
                <option value="Acceso">Acceso</option>
                <option value="Otro">Otro</option>
              </select>
              {fieldError("report_type")}
            </div>

            {/* Nivel de urgencia */}
            <div>
              <label htmlFor="report-priority" className="font-medium">Nivel de urgencia *</label>
              <select
                id="report-priority"
                className="mt-1 w-full border rounded-lg px-3 py-2 bg-gray-50"
                value={form.priority}
                onChange={e => setForm({ ...form, priority: e.target.value })}
              >
                <option value="medium">Media</option>
                <option value="high">Alta</option>
                <option value="low">Baja</option>
              </select>
            </div>

            {/* Título */}
            <div>
              <label htmlFor="report-title" className="font-medium">Título del incidente *</label>
              <input
                id="report-title"
                type="text"
                placeholder="Resumen breve del problema"
                className={inputClass("title", "mt-1 w-full border rounded-lg px-3 py-2")}
                value={form.title}
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? "title-error" : undefined}
                onChange={e => setForm({ ...form, title: e.target.value })}
              />
              {fieldError("title") ?? (
                <p className="text-xs text-gray-500 mt-1">
                  Proporcione un título claro y descriptivo
                </p>
              )}
            </div>

            {/* Descripción */}
            <div>
              <label htmlFor="report-description" className="font-medium">Descripción detallada *</label>
              <textarea
                id="report-description"
                placeholder="Describa qué sucedió, cuándo ocurrió, y cualquier información relevante..."
                className={inputClass("description", "mt-1 w-full border rounded-lg px-3 py-2 h-28")}
                value={form.description}
                aria-invalid={Boolean(errors.description)}
                aria-describedby={errors.description ? "description-error" : undefined}
                onChange={e => setForm({ ...form, description: e.target.value })}
              />
              {fieldError("description") ?? (
                <p className="text-xs text-gray-500 mt-1">
                  Incluya todos los detalles relevantes (mínimo {REPORT_DESCRIPTION_MIN} caracteres)
                </p>
              )}
            </div>

            {/* Evidencia */}
            <div className="border border-dashed rounded-xl p-6 text-center bg-gray-50">
              <input type="file" multiple className="hidden" id="fileUpload" onChange={handleFileUpload} />
              <label htmlFor="fileUpload" className="cursor-pointer flex flex-col items-center">
                <Upload className="w-10 h-10 text-gray-400" />
                <p className="mt-2 text-gray-600">Haga clic para cargar archivos o arrastre aquí</p>
                <p className="text-xs text-gray-500">Imágenes, PDF, DOC (Máximo 10MB por archivo)</p>
              </label>

              {files.length > 0 && (
                <div className="mt-4 text-left">
                  <p className="font-medium mb-1">Archivos seleccionados:</p>
                  <ul className="text-sm text-gray-600 list-disc ml-6">
                    {files.map((file, i) => (
                      <li key={i}>{file.name}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Note */}
            <div className="flex items-start gap-3 bg-yellow-50 border border-yellow-200 p-3 rounded-lg text-sm text-gray-700">
              <AlertTriangle className="w-5 h-5 text-yellow-600" />
              <p>
                Asegúrese de que toda la información sea precisa y completa. Los incidentes críticos
                requieren evidencia fotográfica.
              </p>
            </div>

            {submitError && (
              <p role="alert" className="text-sm text-red-600">{submitError}</p>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-purple-600 text-white py-3 rounded-lg font-medium disabled:opacity-60">
              {loading ? "Enviando reporte..." : "Enviar reporte"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
