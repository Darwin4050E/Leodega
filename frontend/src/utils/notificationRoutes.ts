/** Notification `type` strings sent by the backend that the dropdown can navigate for. */
export const NOTIFICATION_TYPE = {
  STORE_REPORTED: "store_reported",
  RESERVATION_BOOKED_AND_PAID: "reservation_booked_and_paid",
  RESERVATION_EXPIRED: "reservation_expired",
  ORGANIZATION_INVITATION: "organization_invitation",
  ORGANIZATION_INVITATION_ACCEPTED: "organization_invitation_accepted",
  ORGANIZATION_INVITATION_REJECTED: "organization_invitation_rejected",
  STORE_ROOM_INQUIRY: "store_room_inquiry",
  RATING_RECEIVED: "rating_received",
  REPORT_ANSWERED: "report_answered",
} as const;

const NOTIFICATION_ROUTES: ReadonlyMap<string, string> = new Map([
  [NOTIFICATION_TYPE.STORE_REPORTED, "/admin/solicitudes"],
  [NOTIFICATION_TYPE.RESERVATION_BOOKED_AND_PAID, "/arrendador/solicitudes"],
  [NOTIFICATION_TYPE.RESERVATION_EXPIRED, "/arrendador/solicitudes"],
  [NOTIFICATION_TYPE.ORGANIZATION_INVITATION, "/mi-cuenta/invitaciones"],
  [NOTIFICATION_TYPE.ORGANIZATION_INVITATION_ACCEPTED, "/organizacion/miembros"],
  [NOTIFICATION_TYPE.ORGANIZATION_INVITATION_REJECTED, "/organizacion/miembros"],
  // HUC-04: only the manager receives this one; it opens their chat.
  [NOTIFICATION_TYPE.STORE_ROOM_INQUIRY, "/arrendador/mensajes"],
  // HUC-09: the manager's warehouses, where the average shows.
  [NOTIFICATION_TYPE.RATING_RECEIVED, "/arrendador/bodegas"],
  // HUA-04: the admin resolved or rejected the client's report.
  [NOTIFICATION_TYPE.REPORT_ANSWERED, "/arrendatario/reportes"],
]);

/**
 * Where a click on a notification of this type goes, or null when the type has
 * no destination (an unknown future type keeps the title-and-body fallback).
 * It reads the type only: the notification payload never decides the route.
 */
export function resolveNotificationRoute(type: string): string | null {
  return NOTIFICATION_ROUTES.get(type) ?? null;
}

/**
 * HUG-01 S1: like resolveNotificationRoute, but an inquiry notification opens
 * its own thread. The page still comes from the type alone; the payload can
 * only add a positive integer `conversationId`, so it never picks the route.
 */
export function resolveNotificationLink(
  type: string,
  data?: Record<string, unknown> | null,
): string | null {
  const path = resolveNotificationRoute(type);
  if (path === null || type !== NOTIFICATION_TYPE.STORE_ROOM_INQUIRY) return path;

  const id = data?.conversation_id;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0
    ? `${path}?conversationId=${id}`
    : path;
}
