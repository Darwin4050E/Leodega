/** HUC-06 / HUG-03: copy and links of the reservation chat. */
export const RESERVATION_CHAT_COPY = {
  // Tenant card (HUC-06) and manager detail (HUG-03).
  openAsClient: "Chat con el gestor",
  openAsManager: "Chat de la reserva",
  opening: "Abriendo chat…",
  openError: "No pudimos abrir el chat de la reserva. Inténtalo de nuevo.",
  // The chat list and header.
  about: (title: string) => `Reserva: ${title}`,
  // Shown when the server refuses a message without its own text.
  sendError: "No pudimos enviar tu mensaje. Inténtalo de nuevo.",
} as const;

export type ChatSide = "tenant" | "landlord";

/** The inbox that opens a conversation for each side. */
export function reservationChatPath(side: ChatSide, conversationId: number): string {
  const base = side === "tenant" ? "/arrendatario/mensajes" : "/arrendador/mensajes";
  return `${base}?conversationId=${conversationId}`;
}
