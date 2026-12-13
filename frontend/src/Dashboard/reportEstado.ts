import type { Solicitud } from "./Interfaces/SolicitudesData";

/**
 * HUA-04: the admin labels of a report status (ERS: pendiente, en revisión,
 * resuelto; plus the admin's rejection). One place for the list, the legacy
 * /reportes list and the detail.
 */
export function reportEstado(status: string | null | undefined): Solicitud["estado"] {
  switch (status) {
    case "in_review":
      return "En revisión";
    case "resolved":
      return "Completada";
    case "canceled":
      return "Rechazada";
    default:
      return "Pendiente";
  }
}

/** Resolved and rejected reports are closed: no more decisions on them. */
export const isClosedEstado = (estado: Solicitud["estado"]): boolean =>
  estado === "Completada" || estado === "Rechazada";

export const REPORT_ESTADOS: Solicitud["estado"][] = ["Pendiente", "En revisión", "Completada", "Rechazada"];

/** Tailwind classes of each status badge. */
export const ESTADO_CLASSES: Record<Solicitud["estado"], string> = {
  Pendiente: "bg-yellow-100 text-yellow-700",
  "En revisión": "bg-blue-100 text-blue-700",
  Completada: "bg-green-100 text-green-700",
  Rechazada: "bg-red-100 text-red-700",
};
