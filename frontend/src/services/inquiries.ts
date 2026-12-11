import api from "../api/axios";

/** HUC-04: answer of POST /store-rooms/{id}/inquiries. */
export interface SendInquiryResponse {
  message: string;
  conversation_id: number;
  message_id: number;
}

/** HUC-04: the caller's own inquiry thread about a warehouse, or null. */
export interface MyInquiry {
  conversation_id: number | null;
}

/** Sends a pre-booking question about a warehouse to its manager (client only). */
export function sendStoreRoomInquiry(storeRoomId: number | string, body: string) {
  return api.post<SendInquiryResponse>(`/store-rooms/${storeRoomId}/inquiries`, { body });
}

/** The caller's inquiry thread about this warehouse, so the page can link to it. */
export function getMyStoreRoomInquiry(storeRoomId: number | string) {
  return api.get<MyInquiry>(`/store-rooms/${storeRoomId}/inquiry`);
}
