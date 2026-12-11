import api from "../api/axios";

/** HUC-09: the comment limits the backend enforces (ratings.comment is a string(255)). */
export const REVIEW_COMMENT_MIN = 10;
export const REVIEW_COMMENT_MAX = 255;

/** HUC-09: rates one finished reservation; the backend ties it to its warehouse. */
export function rateReservation(data: {
  reservation_id: number;
  stars: number;
  comment: string;
}) {
  return api.post("/ratings", data);
}
