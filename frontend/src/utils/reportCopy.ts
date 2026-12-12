/** HUC-08: copy and links of the client's report flow (ERS texts where it gives them). */
export const REPORT_COPY = {
  // ERS HUC-08 S1 (the backend sends the same text).
  sent: "Tu reporte fue enviado. Te notificaremos sobre su resolución.",
  caseNumber: (code: string) => `Número de caso: ${code}`,
  // ERS HUC-08 S3.
  descriptionRequired: "La descripción del problema es obligatoria y debe tener al menos 20 caracteres",
  typeRequired: "Selecciona el tipo de problema.",
  titleRequired: "Escribe un título para el reporte.",
  reservationRequired: "Elige la reserva sobre la que quieres reportar.",
  noReportableReservation:
    "Solo puedes reportar una bodega que tengas reservada (activa o finalizada). Si tienes un problema, contáctanos desde Mensajes.",
  loadingReservations: "Cargando tus reservas…",
  genericError: "No pudimos enviar tu reporte. Inténtalo de nuevo.",
  goToMyReports: "Ver mis reportes",
  // "Mis reportes"
  myReports: "Mis reportes",
  myReportsSubtitle: "Sigue el estado de los problemas que reportaste.",
  noReports: "Aún no has enviado reportes.",
  loadError: "No pudimos cargar tus reportes.",
  retry: "Reintentar",
  newMessage: "Mensaje nuevo",
  adminResponse: "Respuesta del administrador",
  noResponseYet: "El administrador aún no ha respondido.",
  showDetail: "Ver detalle",
  hideDetail: "Ocultar detalle",
} as const;

export const REPORT_DESCRIPTION_MIN = 20;

/** Labels of the report states (ERS: pendiente, en revisión, resuelto). */
export const REPORT_STATUS_LABEL: Record<string, { label: string; bg: string; color: string }> = {
  pending: { label: "Pendiente", bg: "#FEF3C7", color: "#B45309" },
  in_review: { label: "En revisión", bg: "#DBEAFE", color: "#1D4ED8" },
  resolved: { label: "Resuelto", bg: "#DCFCE7", color: "#15803D" },
  canceled: { label: "Cancelado", bg: "#F3F4F6", color: "#6B7280" },
};

export const MY_REPORTS_PATH = "/arrendatario/reportes";

/** The report form for a warehouse, optionally about one known reservation. */
export function reportFormPath(storeRoomId: number | string, reservationId?: number | null): string {
  return reservationId ? `/reportIncident/${storeRoomId}?reserva=${reservationId}` : `/reportIncident/${storeRoomId}`;
}
