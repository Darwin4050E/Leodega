import api from "../api/axios";

/** HUC-06 / HUG-03: what POST /reservations/{id}/chat answers. */
export interface ReservationChatOpened {
  conversation_id: number;
  chat_open: boolean;
  /** Read-only notice for the caller, null while the chat is open. */
  closed_message: string | null;
}

/** Finds or opens the chat of a reservation (idempotent). */
export function openReservationChat(reservationId: number | string) {
  return api.post<ReservationChatOpened>(`/reservations/${reservationId}/chat`);
}
