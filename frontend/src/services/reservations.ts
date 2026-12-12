import api from "../api/axios";

/**
 * HUE-05 D15: org identity read live (never snapshotted) and eager-loaded as
 * `organization:id,name,ruc` on every reservation row. Null for a personal
 * reservation.
 */
export interface OrganizationSummary {
  id: number;
  name: string;
  ruc: string;
}

export interface LandlordReservation {
  id: number;
  status: string;
  start_date: string;
  end_date: string;
  store_room_id: number;
  rent_subtotal: string | number | null;
  total_mount: string | number | null;
  cancelation_reason: string | null;
  payment_status: "paid" | "pending";
  has_refund_obligation: boolean;
  /**
   * Server-computed cancel eligibility, from the same method the cancel guard
   * enforces. Authoritative — never re-derive it client-side, or the button
   * and the endpoint will disagree across a timezone boundary.
   */
  can_be_cancelled: boolean;
  /**
   * HUG-05 escenario 3 (comprobante de pago): the most recent 'paid'
   * Payments row for this reservation, from landlordIndex(). All three are
   * null together for a reservation that was never actually paid --
   * `payment_id` is the field to check for "does a receipt exist", not
   * `payment_status`, since REEMBOLSADO is also `payment_status: 'paid'`.
   */
  payment_id: number | null;
  payment_method: "credit card" | "debit card" | "wallet" | null;
  payment_date: string | null;
  // Laravel serializes the `storeRooms()` relation snake_cased.
  store_rooms?: {
    id?: number;
    title?: string;
  };
  tenants?: {
    user?: {
      id?: number;
      name?: string;
      lastname?: string;
      email?: string;
      phone?: string;
    };
  };
  /** HUE-05 OR-12: null for a personal reservation. */
  organization?: OrganizationSummary | null;
}

export function getLandlordReservations() {
  return api.get<LandlordReservation[]>("/landlord/reservations");
}

/**
 * Since commits `338f35c`..`eae68fd`, this endpoint returns the UNION of
 * confirmed reservations, active holds and landlord date blocks in the same
 * bare `{start_date, end_date}` shape. Consumers must treat every range as an
 * opaque occupied interval and must not attempt to distinguish origin.
 *
 * The endpoint is PUBLIC (HUC-03): visitors call it without a token. The
 * request interceptor only attaches `Authorization` when a token exists, so
 * no special visitor path is needed here.
 */
export interface ReservedRange {
  start_date: string;
  end_date: string;
}

export function getReservedDates(storeRoomId: number | string) {
  return api.get<ReservedRange[]>(`/storeRooms/${storeRoomId}/reserved-dates`);
}

export function createReservation(data: {
  store_room_id: number;
  start_date: string;
  end_date: string;
}) {
  return api.post<{ message: string; reservation: LandlordReservation }>("/reservations", data);
}

export function cancelReservation(id: number | string, data: { reason: string }) {
  return api.patch<{ message: string; reservation: LandlordReservation }>(
    `/landlord/reservations/${id}/cancel`,
    data
  );
}

export function getCancellationRate() {
  return api.get<{ gestor_cancellation_penalty_rate: number }>(
    "/landlord/reservations/cancellation-rate"
  );
}

export interface Payment {
  id: number;
  reservation_id: number;
  payment_method: "credit card" | "debit card" | "wallet";
  payment_state: "paid" | "pending" | "failed";
  payment_date: string;
}

/**
 * Matches `StorePaymentRequest::rules()` on the backend (read-only
 * reference — backend unchanged). Card-only on purpose: `wallet` is written
 * server-side when an organization reservation is created, and the public
 * endpoint rejects it. No card number/holder/expiry/CVV field
 * ever belongs here: those stay in local component state and are discarded
 * after submit (REQ-PAY-6).
 */
export interface CreatePaymentInput {
  reservation_id: number;
  payment_method: "credit card" | "debit card";
  payment_state: "paid" | "pending" | "failed";
  payment_date: string;
}

export function createPayment(data: CreatePaymentInput) {
  return api.post<{ message: string; payment: Payment }>("/payments", data);
}

// -- sdd/tenant-reservations-screen ---------------------------------------

/**
 * Built server-side by ReservationReceipt::build() and nested in each
 * tenantIndex() row; null for any reservation that is not confirmed and paid.
 * `paid_at_label` is already formatted in America/Guayaquil: print it verbatim,
 * never parse or convert it.
 */
export interface TenantReceipt {
  code: string;
  status_label: string;
  store_room_title: string | null;
  gestor_name: string | null;
  start_date: string;
  end_date: string;
  total_paid: string;
  payment_id: number;
  payment_method: "credit card" | "debit card" | "wallet" | null;
  payment_method_label: string | null;
  paid_at: string;
  paid_at_label: string;
  /** HUE-05 OR-10: present only for an org reservation's receipt. */
  organization_name?: string | null;
  organization_ruc?: string | null;
}

/**
 * Shape of a row from GET /tenant/reservations (tenantIndex()). Mirrors
 * LandlordReservation's `can_be_cancelled` idiom: server-computed, never
 * re-derived client-side (design decision #2). `photo_url` is already a
 * directly-usable asset() URL, never a bare storage-relative path.
 */
export interface TenantReservation {
  id: number;
  status: string;
  start_date: string;
  end_date: string;
  store_room_id: number;
  total_mount: string | number | null;
  can_be_cancelled: boolean;
  photo_url: string | null;
  /**
   * Set only once the reservation is canceled (ReservationService::
   * cancelByTenant()'s recorded amount). Spec "Post-cancel outcome": the
   * card MUST display this exact figure, never a re-derived one.
   */
  refund_amount?: string | number | null;
  receipt?: TenantReceipt | null;
  store_rooms?: {
    id?: number;
    title?: string;
    direction?: string;
    city?: string;
    size?: number;
  };
  /**
   * HUE-05 OR-8/OR-9/D15: present (and non-null) only for an org
   * reservation; absent in personal context, where every row is trivially
   * the caller's own. `organization_id` mirrors the plain column.
   */
  organization?: OrganizationSummary | null;
  organization_id?: number | null;
  /** Org-context rows only — absent for personal rows. */
  is_creator?: boolean;
  creator_name?: string | null;
  /**
   * HUE-06 OR-18: true on an eligible org row when the caller is not an org
   * admin. Authoritative: the web never derives it from `activeOrganization.role`.
   */
  cancel_requires_admin?: boolean;
  /**
   * HUC-09: true when the caller booked it, it is finished and has no review
   * yet. Server-authoritative: the card never derives it from the dates.
   */
  can_review?: boolean;
  /** HUC-09: the review the caller already sent for it, read-only. */
  review?: ReservationReview | null;
  /**
   * HUC-07 S3: confirmed and running today ("en curso"). Server-authoritative,
   * like `can_be_cancelled`: the card never derives it from the dates.
   */
  in_progress?: boolean;
}

/** HUC-09: a review the client sent for one of their reservations. */
export interface ReservationReview {
  id: number;
  stars: number;
  comment: string;
  created_at: string | null;
}

export function getTenantReservations() {
  return api.get<TenantReservation[]>("/tenant/reservations");
}

/**
 * Response shape of GET /tenant/reservations/:id/cancellation-preview.
 * Fetched by the cancel modal on open (design decision #1) — the amount it
 * carries MUST equal what the confirm action actually records.
 */
export interface CancellationPreview {
  can_be_cancelled: boolean;
  total_amount: string;
  refund_amount: string;
  penalty_amount: string;
}

export function getCancellationPreview(id: number | string) {
  return api.get<CancellationPreview>(`/tenant/reservations/${id}/cancellation-preview`);
}

/** `reason` is required by the server for org reservations only; personal cancels send `{}`. */
export function cancelReservationAsTenant(id: number | string, reason?: string) {
  return api.patch<{ message: string; reservation: TenantReservation }>(
    `/tenant/reservations/${id}/cancel`,
    reason === undefined ? {} : { reason }
  );
}

export function getReservationReceiptPdf(id: number | string) {
  return api.get<Blob>(`/tenant/reservations/${id}/receipt`, { responseType: "blob" });
}
