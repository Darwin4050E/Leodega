import api from "../api/axios";

export interface StoreRoomDetail {
  title?: string;
  description?: string;
  direction?: string;
  city?: string;
  security?: string;
  size?: number;
  room_type?: string;
  storage_type?: string;
  photos?: string[];
  prices?: { id?: number; mode?: string; price: number; disponibility?: boolean | number }[];
  active_reservations_count?: number;
  publication_status?: "approved" | "pending" | "rejected";
  landlord?: {
    id?: number;
    user_id?: number;
    name?: string;
    lastname?: string;
    email?: string;
    /** `user.start_date`; not nullable at the DB level (default CURRENT_DATE), but kept
     * optional here defensively since older cached responses may omit it. */
    start_date?: string;
    /** HUC-09: average over every review of the manager's warehouses. */
    rating_avg?: number;
    rating_count?: number;
  };
  latitude: number | null;
  longitude: number | null;
  rating_avg: number;
  rating_count: number;
  /** HUC-09: the latest public reviews of this warehouse, newest first. */
  reviews?: PublicReview[];
  is_available_now: boolean;
}

/** HUC-09: a review as shown publicly (author abbreviated, e.g. "Ana T."). */
export interface PublicReview {
  id: number;
  stars: number;
  comment: string;
  author: string;
  created_at: string | null;
}

export interface StoreRoomSummary {
  id: number;
  title: string;
  city: string;
  size: number;
  publication_status: "approved" | "pending" | "rejected";
  landlord?: {
    id?: number;
    user?: {
      name?: string;
      email?: string;
      phone?: string;
    };
  };
  user_id?: number;
  store_prices?: { price: number }[];
  rating_avg?: number;
  rating_count?: number;
  image?: string | null;
  active_reservations_count?: number;
  direction?: string | null;
  room_type?: string | null;
  storage_type?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  monthly_price?: number | null;
  distance_km?: number | null;
}

export interface StoreRoomFilters {
  city?: string;
  min_size?: number;
  min_price?: number;
  max_price?: number;
  lat?: number;
  lng?: number;
}

export function getStoreRooms(filters?: StoreRoomFilters) {
  return api.get<StoreRoomSummary[]>("/storeRooms", { params: filters });
}

export function getStoreRoomDetail(id: number | string) {
  return api.get<StoreRoomDetail>(`/store-rooms/${id}/detail`);
}

/**
 * `ReservationPricingService::quote()`'s response shape, returned verbatim
 * by `GET /store-rooms/{id}/quote`. The frontend never recomputes any of
 * these figures — see `PriceBreakdownPanel`.
 */
export interface StoreRoomQuote {
  rent_subtotal: string;
  service_fee: string;
  deposit: string;
  total_mount: string;
}

export function getStoreRoomQuote(id: number | string, startDate?: string, endDate?: string) {
  const params = startDate && endDate ? { start_date: startDate, end_date: endDate } : undefined;
  return api.get<StoreRoomQuote>(`/store-rooms/${id}/quote`, { params });
}

export function createStoreRoom(formData: FormData) {
  return api.post("/storeRooms", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

export interface UpdateStoreRoomResponse {
  data: StoreRoomSummary & { storePrices?: { mode?: string; price: number; disponibility?: boolean | number }[] };
  message: string;
  status: number;
  /**
   * HUG-08 scenario 3: present only when the edited room has active/future
   * confirmed reservations. Absent otherwise.
   */
  notice?: string;
  /**
   * True when the edit sent an approved room back to review; `review_notice`
   * carries the explanation. Both are absent or false otherwise.
   */
  requires_review?: boolean;
  review_notice?: string;
}

export function updateStoreRoom(id: number | string, data: Record<string, unknown>) {
  return api.put<UpdateStoreRoomResponse>(`/storeRooms/${id}`, data);
}

export function getStoreRoomsByLandlord(landlordId: number | string) {
  return api.get(`landlords/${landlordId}/storeRooms`);
}

export function uploadStoreRoomPhotos(storeRoomId: number | string, formData: FormData) {
  return api.post(`/store-rooms/${storeRoomId}/photos`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

/**
 * The owning gestor replaces the fire-department permit PDF. An approved
 * room goes back to `pending`; a rejected one stays rejected until
 * resubmitStoreRoom() is called explicitly.
 */
export function replaceStoreRoomPermit(storeRoomId: number | string, file: File) {
  const formData = new FormData();
  formData.append("firefighter_permit", file);
  return api.post<{ message: string; status: number }>(`/store-rooms/${storeRoomId}/permit`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
}

/** Empty-body transition of a rejected room back to the moderation queue (409 otherwise). */
export function resubmitStoreRoom(id: number | string) {
  return api.post<{ message: string; status: number }>(`/storeRooms/${id}/resubmit`);
}

export function deleteStoreRoom(id: number | string) {
  return api.delete(`/storeRooms/${id}`);
}

export interface Landlord {
  name: string | null;
  email: string | null;
}

export interface SecurityFeatures {
  camara: boolean;
  ruido: boolean;
  control: boolean;
  acceso: boolean;
}

export const REASON_CODE = {
  FOTOS: "fotos",
  INFO: "info",
  PERMISO: "permiso",
  OTRO: "otro",
} as const;
export type ReasonCode = (typeof REASON_CODE)[keyof typeof REASON_CODE];

/** Latest rejection of a rejected room, as returned by GET /landlords/{id}/storeRooms. */
export interface StoreRoomRejection {
  reason_code: ReasonCode | null;
  reason: string | null;
}

export interface ModerationHistoryEntry {
  status: "approved" | "pending" | "rejected";
  reason_code: ReasonCode | null;
  reason_rejected: string | null;
  admin_id: number | null;
  moderation_date: string;
  permit_waived_at: string | null;
}

export interface StoreRoomModerationDetail {
  id: number;
  title: string;
  landlord: Landlord;
  submitted_at: string;
  photos: string[];
  direction: string | null;
  city: string;
  latitude: number | null;
  longitude: number | null;
  size: number;
  monthly_price: number;
  leodega_fee: number;
  landlord_share: number;
  description: string | null;
  cancellation_policy_tier: string | null;
  security: SecurityFeatures;
  permit_attached: boolean;
  permit_filename: string | null;
  moderation_history: ModerationHistoryEntry[];
  room_type: string | null;
  storage_type: string | null;
}

export function getPendingStoreRooms() {
  return api.get<StoreRoomModerationDetail[]>("/store-rooms/pending");
}

export function downloadStoreRoomPermit(id: number | string) {
  return api.get<Blob>(`/store-rooms/${id}/permit/download`, { responseType: "blob" });
}
