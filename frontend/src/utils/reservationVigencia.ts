/**
 * sdd/tenant-reservations-screen, design decision #5: derives which of the
 * three tenant tabs (Activas / Finalizadas / Canceladas) a reservation
 * belongs to. No backend field maps status+dates to this directly, so this
 * is a frontend-only pure function -- safe because tab membership is not
 * money-critical, unlike `can_be_cancelled` (which MUST stay
 * server-authoritative, never derived here).
 *
 * A not-yet-ended `confirmed` reservation is "activa", whether it already
 * started or not (the prototype flattens "current" and "future", decision
 * #349). HUC-07 S1: `pending` (never paid) gets its own "pendiente" tab, as
 * the ERS groups reservations by activa / pendiente / finalizada / cancelada.
 */

export type TenantTab = 'activa' | 'pendiente' | 'finalizada' | 'cancelada';

/** ERS HUC-07 S3, the same text the backend answers to a direct cancel request. */
export const IN_PROGRESS_CANCEL_MESSAGE =
  'Esta reserva ya está en curso y no se puede cancelar desde aquí. Contacta al administrador si tienes un problema.';

/** Returns today's date as a `YYYY-MM-DD` string in the local timezone. */
function todayDateOnly(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function deriveTenantTab(
  reservation: { status: string; end_date: string },
  today: string = todayDateOnly()
): TenantTab {
  if (reservation.status === 'canceled') return 'cancelada';
  if (reservation.status === 'pending') return 'pendiente';
  if (reservation.status === 'confirmed' && reservation.end_date < today) return 'finalizada';
  return 'activa';
}
