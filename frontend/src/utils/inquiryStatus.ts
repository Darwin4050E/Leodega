/**
 * HUG-01: helpers for the manager's view of pre-booking inquiries. The backend
 * sends `inquiry_status` ("pending" | "answered", null on a general chat) and
 * `pending_since` (the oldest client message still unanswered).
 */

export type InquiryStatus = "pending" | "answered";

export interface InquiryStatusFields {
  inquiry_status?: InquiryStatus | null;
  pending_since?: string | null;
}

/**
 * Parses a backend timestamp. The API stores UTC and a raw subquery value
 * comes without a zone ("2026-12-01 09:00:00"), so a zone-less string is read
 * as UTC, not as local time. Returns null when it cannot be parsed.
 */
export function parseServerDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const iso = value.includes("T") ? value : value.replace(" ", "T");
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/.test(iso);
  const date = new Date(hasZone ? iso : `${iso}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** "Esperando hace 5 min / 3 h / 2 días" for a pending inquiry, or null. */
export function waitingLabel(pendingSince: string | null | undefined, now: Date = new Date()): string | null {
  const since = parseServerDate(pendingSince);
  if (!since) return null;

  const minutes = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 60000));
  if (minutes < 1) return "Esperando hace un momento";
  if (minutes < 60) return `Esperando hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Esperando hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Esperando hace 1 día" : `Esperando hace ${days} días`;
}

/**
 * Scenario 3 order: pending inquiries first, oldest wait first; then the rest
 * in the order received (the API sorts by latest activity). Stable, and it
 * never mutates the input.
 */
export function sortForManager<T extends InquiryStatusFields>(conversations: readonly T[]): T[] {
  const pending = conversations
    .map((conversation, index) => ({ conversation, index }))
    .filter(({ conversation }) => conversation.inquiry_status === "pending")
    .sort((a, b) => {
      const aTime = parseServerDate(a.conversation.pending_since)?.getTime() ?? Number.POSITIVE_INFINITY;
      const bTime = parseServerDate(b.conversation.pending_since)?.getTime() ?? Number.POSITIVE_INFINITY;
      return aTime - bTime || a.index - b.index;
    })
    .map(({ conversation }) => conversation);
  const rest = conversations.filter((conversation) => conversation.inquiry_status !== "pending");
  return [...pending, ...rest];
}

export function countPending(conversations: readonly InquiryStatusFields[]): number {
  return conversations.filter((conversation) => conversation.inquiry_status === "pending").length;
}
