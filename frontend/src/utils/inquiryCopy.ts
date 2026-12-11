/** HUC-04: copy of the pre-booking inquiry flow (texts from the ERS where it gives them). */
export const INQUIRY_COPY = {
  askButton: "Preguntar al gestor",
  formLabel: "Tu consulta para el gestor",
  formPlaceholder: "Ej.: ¿La bodega tiene acceso para camiones?",
  send: "Enviar mensaje",
  sending: "Enviando…",
  cancel: "Cancelar",
  // ERS HUC-04 S1
  sent: "Tu mensaje fue enviado. El gestor responderá pronto.",
  // ERS HUC-04 S3
  loginRequired: "Debes iniciar sesión para contactar al gestor",
  emptyError: "Escribe tu consulta antes de enviarla.",
  genericError: "No pudimos enviar tu consulta. Inténtalo de nuevo.",
  viewThread: "Ver conversación",
  alreadyAsked: "Ya le escribiste al gestor sobre esta bodega.",
  // "Mis consultas" in the chat
  myInquiries: "Mis consultas",
  allChats: "Todos",
  inquiryAbout: (title: string) => `Consulta: ${title}`,
  noInquiries: "Aún no has hecho consultas sobre bodegas.",
  // HUG-01: the manager's side of the same threads.
  managerInquiries: "Consultas",
  managerNoInquiries: "Aún no recibes consultas sobre tus bodegas.",
  pending: "Pendiente",
  answered: "Respondida",
  pendingCount: (count: number) =>
    count === 1 ? "1 consulta sin responder" : `${count} consultas sin responder`,
  allAnswered: "Todas las consultas están respondidas.",
} as const;

/** Router state reason set when a visitor presses "Preguntar al gestor". */
export const INQUIRY_LOGIN_REASON = "inquiry";

/** Query flag that reopens the inquiry form when the client comes back from /login. */
export const INQUIRY_OPEN_PARAM = "consultar";

export const INQUIRY_BODY_MAX = 2000;

/** Where a client reads their inquiry threads; `conversationId` opens one. */
export function inquiryThreadPath(conversationId?: number | null): string {
  return conversationId ? `/arrendatario/consultas?conversationId=${conversationId}` : "/arrendatario/consultas";
}
